import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { CodeyOrchestrator } from './agent/codeyOrchestrator.js';
import { createLlmClient } from './agent/llmClient.js';
import { env, type AppEnv } from './config/env.js';
import { InformativeCodejobsRepository } from './integrations/informativeAdapter.js';
import { MockCodejobsRepository } from './integrations/mockAdapter.js';
import type { CodejobsDataRepository } from './integrations/repositories.js';
import { SupabaseCodejobsRepository } from './integrations/supabaseAdapter.js';
import {
  extractEvolutionIncomingMessages,
  processEvolutionWebhookPayload,
  verifyEvolutionWebhookAuth,
  type EvolutionWebhookPayload,
} from './whatsapp/webhookHandler.js';
import { EvolutionApiClient } from './whatsapp/whatsappClient.js';

export function createRepositoryForEnv(customEnv: AppEnv): CodejobsDataRepository {
  if (customEnv.DATA_ADAPTER_MODE === 'production') {
    return new SupabaseCodejobsRepository(customEnv);
  }
  if (customEnv.DATA_ADAPTER_MODE === 'mock') {
    return new MockCodejobsRepository(customEnv);
  }
  return new InformativeCodejobsRepository(customEnv);
}

export function buildServer(customEnv: AppEnv = env, customRepo?: CodejobsDataRepository) {
  const app = Fastify({
    logger: customEnv.NODE_ENV !== 'test',
  });

  const repo: CodejobsDataRepository = customRepo ?? createRepositoryForEnv(customEnv);
  const llmClient = createLlmClient(customEnv);
  const orchestrator = new CodeyOrchestrator({ repo, env: customEnv, llmClient });
  const evolutionClient = new EvolutionApiClient(customEnv);

  // Deduplicação em voo (evita processamento concorrente se a Evolution API reenviar antes do LLM finalizar)
  const inFlightMessageIds = new Set<string>();

  // Healthcheck operacional + status da instância Evolution API
  app.get('/health', async () => {
    const evolution = await evolutionClient.checkConnectionState();
    return {
      status: 'ok',
      agent: 'Codey — Codejobs Official WhatsApp AI Agent',
      whatsappProvider: 'evolution-api-v2',
      instance: customEnv.EVOLUTION_INSTANCE_NAME,
      evolutionState: evolution.state,
      evolutionConfigured: evolution.configured,
      dataMode: customEnv.DATA_ADAPTER_MODE,
      llmProvider: customEnv.LLM_PROVIDER,
    };
  });

  // Handler oficial do Webhook da Evolution API v2 (messages.upsert)
  const handleEvolutionWebhook = async (request: FastifyRequest, reply: FastifyReply) => {
    const payload = (request.body ?? {}) as EvolutionWebhookPayload;

    const expectedSecret =
      customEnv.EVOLUTION_WEBHOOK_SECRET || customEnv.EVOLUTION_API_KEY;

    if (customEnv.EVOLUTION_ENFORCE_WEBHOOK_SECRET && expectedSecret) {
      const valid = verifyEvolutionWebhookAuth({
        webhookSecretHeader: request.headers['x-webhook-secret'] as string | undefined,
        apiKeyHeader: request.headers['apikey'] as string | undefined,
        payloadApiKey: payload.apikey,
        expectedSecret,
      });

      if (!valid) {
        return reply.code(401).send({ error: 'Invalid Evolution API webhook authentication' });
      }
    }

    // Em testes unitários, processa de forma síncrona para validação determinística
    if (customEnv.NODE_ENV === 'test') {
      const result = await processEvolutionWebhookPayload({
        payload,
        orchestrator,
        evolutionClient,
        env: customEnv,
      });
      return reply.code(200).send({ status: 'received', ...result });
    }

    // Em desenvolvimento/produção (VPS), responde 200 OK imediatamente para evitar
    // timeouts e reenvios da Evolution API enquanto o LLM processa em background.
    const incoming = extractEvolutionIncomingMessages(payload);
    if (incoming.length === 0) {
      return reply.code(200).send({ status: 'ignored', processed: 0, ignored: true });
    }

    const freshIds = incoming
      .map((m) => m.messageId)
      .filter((id) => !inFlightMessageIds.has(id));

    if (freshIds.length === 0) {
      return reply.code(200).send({ status: 'duplicate_in_flight', processed: 0 });
    }

    for (const id of freshIds) inFlightMessageIds.add(id);

    void processEvolutionWebhookPayload({
      payload,
      orchestrator,
      evolutionClient,
      env: customEnv,
    })
      .catch((err) => {
        app.log.error({ err }, 'Erro assíncrono ao processar webhook Evolution API');
      })
      .finally(() => {
        for (const id of freshIds) inFlightMessageIds.delete(id);
      });

    return reply.code(200).send({ status: 'accepted', queued: freshIds.length });
  };

  app.post('/webhook/evolution', handleEvolutionWebhook);
  // Alias conveniente para compatibilidade caso o webhook seja apontado para /webhook/whatsapp
  app.post('/webhook/whatsapp', handleEvolutionWebhook);

  // Endpoint protegido de KPIs separados B2C vs B2B (Seção 13)
  app.get('/metrics/kpis', async (request, reply) => {
    if (customEnv.METRICS_API_KEY) {
      const provided = request.headers['x-metrics-key'];
      if (provided !== customEnv.METRICS_API_KEY) {
        return reply.code(401).send({ error: 'Unauthorized' });
      }
    }
    const summary = await repo.getKpiSummaryBySegment();
    return reply.code(200).send({
      agent: 'Codey',
      separatedBySegment: true,
      summary,
    });
  });

  return { app, orchestrator, repo, evolutionClient };
}

const isMainModule =
  process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isMainModule) {
  const { app } = buildServer();
  app
    .listen({ port: env.PORT, host: env.HOST })
    .then(() => {
      console.info(
        `🚀 Codey WhatsApp Agent (Evolution API v2 | mode=${env.DATA_ADAPTER_MODE}) rodando em http://${env.HOST}:${env.PORT}`
      );
    })
    .catch((err) => {
      console.error('Erro ao iniciar servidor Codey:', err);
      process.exit(1);
    });
}
