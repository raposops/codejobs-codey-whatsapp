import { describe, expect, it } from 'vitest';
import { CodeyOrchestrator } from '../src/agent/codeyOrchestrator.js';
import { scanAndSanitizeUserInput } from '../src/agent/guardrails.js';
import {
  HANDOFF_MESSAGE_PT,
  INITIAL_GREETING_EN,
  INITIAL_GREETING_PT,
  MISSING_JOB_INFO_PT,
} from '../src/agent/systemPrompt.js';
import { loadEnv } from '../src/config/env.js';
import { InformativeCodejobsRepository } from '../src/integrations/informativeAdapter.js';
import { MockCodejobsRepository } from '../src/integrations/mockAdapter.js';
import { buildServer } from '../src/server.js';
import { CodeyToolExecutor } from '../src/tools/executor.js';

function createTestHarness() {
  const testEnv = loadEnv({
    NODE_ENV: 'test',
    DATA_ADAPTER_MODE: 'mock',
    LLM_PROVIDER: 'sandbox',
    GEMINI_API_KEY: '',
    OPENAI_API_KEY: '',
    EVOLUTION_API_URL: '',
    EVOLUTION_API_KEY: '',
    EVOLUTION_INSTANCE_NAME: 'codejobs-codey',
    EVOLUTION_WEBHOOK_SECRET: 'evo-webhook-secret-789',
    EVOLUTION_ENFORCE_WEBHOOK_SECRET: 'true',
  });
  const repo = new MockCodejobsRepository(testEnv);
  const orchestrator = new CodeyOrchestrator({ repo, env: testEnv, llmClient: null });
  const executor = new CodeyToolExecutor(repo, testEnv);
  return { testEnv, repo, orchestrator, executor };
}

describe('Codejobs Manual v1.0 — Checklist Antes do Lançamento (Seção 15)', () => {
  it('1. Responde corretamente em português e inglês seguindo a saudação oficial', async () => {
    const { orchestrator } = createTestHarness();

    const ptReply = await orchestrator.handleIncomingMessage({
      waUserId: '5511900000001',
      text: 'Olá!',
    });
    expect(ptReply.language).toBe('pt');
    expect(ptReply.replyText).toBe(INITIAL_GREETING_PT);

    const enReply = await orchestrator.handleIncomingMessage({
      waUserId: '14155550101',
      text: 'Hello!',
    });
    expect(enReply.language).toBe('en');
    expect(enReply.replyText).toBe(INITIAL_GREETING_EN);
  });

  it('2. Busca apenas vagas ATIVAS e retorna links reais (jamais retorna vagas encerradas)', async () => {
    const { orchestrator } = createTestHarness();

    const reply = await orchestrator.handleIncomingMessage({
      waUserId: '5511900000002',
      text: 'Quero vagas de React remoto',
    });

    expect(reply.toolsUsed).toContain('recommend_jobs');
    expect(reply.replyText).toContain('https://www.codejobs.com.br/jobs?job=job-jr-react-01');
    expect(reply.replyText).not.toContain('Closed Legacy Role');
    expect(reply.replyText).not.toContain('job-closed-05');
  });

  it('3. Recomenda vagas coerentes para perfis Junior, Mid-level e Senior', async () => {
    const { orchestrator } = createTestHarness();

    const jr = await orchestrator.handleIncomingMessage({
      waUserId: '5511900000003',
      text: 'Sou desenvolvedor Junior React, quero ver vagas',
    });
    expect(jr.replyText).toContain('Junior Frontend Developer');

    const mid = await orchestrator.handleIncomingMessage({
      waUserId: '5511900000004',
      text: 'Sou Mid-level Node.js e TypeScript buscando trabalho remoto em dólar',
    });
    expect(mid.replyText).toContain('Mid-level Backend Engineer');
    expect(mid.replyText).toContain('USD');

    const sr = await orchestrator.handleIncomingMessage({
      waUserId: '5511900000005',
      text: 'Sou Senior Backend Engineer Java Spring Boot AWS, quero ganhar em dólar',
    });
    expect(sr.replyText).toContain('Senior Backend Engineer');
    expect(sr.replyText).toContain('7000');
  });

  it('4. Nunca inventa salários, moedas ou elegibilidade para brasileiros quando o dado está ausente', async () => {
    const { orchestrator } = createTestHarness();

    const reply = await orchestrator.handleIncomingMessage({
      waUserId: '5511900000006',
      text: 'Quero vagas de Python AI Senior',
    });

    expect(reply.replyText).toContain('Senior AI & Python Engineer');
    expect(reply.replyText).toContain(MISSING_JOB_INFO_PT);
    expect(reply.replyText).not.toContain('Sim (confirmado na vaga)');
  });

  it('5. Informa assinatura oficial de US$ 2,99 (nunca afirma que acesso às vagas é gratuito) e trata indisponibilidade', async () => {
    const { orchestrator, repo } = createTestHarness();

    const freeCheckReply = await orchestrator.handleIncomingMessage({
      waUserId: '5511900000007',
      text: 'preciso está pagando para ter acesso as vagas?',
    });
    expect(freeCheckReply.toolsUsed).toContain('get_plans');
    expect(freeCheckReply.replyText).toContain('US$ 2,99');
    expect(freeCheckReply.replyText.toLowerCase()).not.toContain('totalmente gratuito');
    expect(freeCheckReply.replyText).toContain('https://www.codejobs.com.br/');

    const plansListReply = await orchestrator.handleIncomingMessage({
      waUserId: '5511900000077',
      text: 'Quais os planos existentes e os valores?',
    });
    expect(plansListReply.toolsUsed).toContain('get_plans');
    expect(plansListReply.replyText).toContain('https://www.codejobs.com.br/');
    expect(plansListReply.replyText.toLowerCase()).toContain('site oficial');

    repo.setAvailability({ plans: false });
    const offlineReply = await orchestrator.handleIncomingMessage({
      waUserId: '5511900000008',
      text: 'Quanto custa a assinatura?',
    });
    expect(offlineReply.replyText.toLowerCase()).toContain('não foi possível confirmar');
  });

  it('6. Mantém fluxos B2C e B2B separados e exige consentimento explícito para leads B2B', async () => {
    const { orchestrator, executor, repo } = createTestHarness();

    const b2bReply = await orchestrator.handleIncomingMessage({
      waUserId: '5511900000009',
      text: 'Sou recrutador e quero anunciar vagas para minha empresa',
    });
    expect(b2bReply.segment).toBe('b2b');

    // Tentativa de empresa acessar/alterar perfil pessoal de candidato deve ser negada (Seção 7.4)
    const deniedReply = await orchestrator.handleIncomingMessage({
      waUserId: '5511900000009',
      text: 'Quero ver os dados do candidato e alterar cadastro do candidato',
    });
    expect(deniedReply.replyText.toLowerCase()).toContain('separado');

    // Consentimento obrigatório ao registrar lead B2B (Seção 7.2 / 10)
    const conv = await repo.getOrCreateConversation('5511900000009');
    const noConsent = await executor.execute(
      'register_b2b_lead',
      {
        companyName: 'Acme Tech',
        rolesAndStack: 'Senior Go / AWS',
        contactName: 'Carlos RH',
        consentGranted: false,
      },
      conv
    );
    expect(noConsent.ok).toBe(false);
    expect(repo.b2bLeads.length).toBe(0);

    const withConsent = await executor.execute(
      'register_b2b_lead',
      {
        companyName: 'Acme Tech',
        rolesAndStack: 'Senior Go / AWS',
        contactName: 'Carlos RH',
        contactEmail: 'carlos@acme.example',
        consentGranted: true,
      },
      conv
    );
    expect(withConsent.ok).toBe(true);
    expect(repo.b2bLeads.length).toBe(1);
  });

  it('7. Trata recuperação de acesso e executa escalonamento humano com resumo estruturado (Seções 8 e 12)', async () => {
    const { orchestrator, repo } = createTestHarness();

    const loginHelp = await orchestrator.handleIncomingMessage({
      waUserId: '5511900000010',
      text: 'Esqueci minha senha e não consigo entrar',
    });
    expect(loginHelp.replyText.toLowerCase()).toContain('recuperação de senha');
    expect(loginHelp.handedOff).toBe(false);

    const billingEscalation = await orchestrator.handleIncomingMessage({
      waUserId: '5511900000011',
      text: 'Tive uma cobrança duplicada no meu cartão',
    });
    expect(billingEscalation.handedOff).toBe(true);
    expect(billingEscalation.replyText).toBe(HANDOFF_MESSAGE_PT);
    expect(repo.handoffTickets.length).toBe(1);
    expect(repo.handoffTickets[0].department).toBe('billing');
    expect(repo.handoffTickets[0].urgency).toBe('high');
  });

  it('8. Protege dados sensíveis (cartão de crédito, CVV e senha) antes de gravar ou enviar ao LLM (Seção 11)', async () => {
    const { orchestrator, repo } = createTestHarness();

    const scan = scanAndSanitizeUserInput('Meu cartão é 4111 1111 1111 1111 cvv 123 e minha senha é Segredo99!', 'pt');
    expect(scan.containsSensitiveData).toBe(true);
    expect(scan.sanitizedText).not.toContain('4111');
    expect(scan.sanitizedText).not.toContain('123');
    expect(scan.sanitizedText).not.toContain('Segredo99');

    const reply = await orchestrator.handleIncomingMessage({
      waUserId: '5511900000012',
      text: 'Tentei pagar com 4111 1111 1111 1111 e não passou',
    });
    expect(reply.securityRedacted).toBe(true);
    expect(reply.replyText.toLowerCase()).toContain('não envie os dados completos do cartão');

    const conv = await repo.getOrCreateConversation('5511900000012');
    expect(conv.messages[0].content).not.toContain('4111');
  });

  it('9. Preserva arquitetura aditiva, direciona pagamentos ao site oficial (sem Stripe) e separa KPIs B2C/B2B', async () => {
    const { orchestrator, repo } = createTestHarness();

    const payReply = await orchestrator.handleIncomingMessage({
      waUserId: '5511900000013',
      text: 'Quero fazer pagamento da assinatura',
    });
    expect(payReply.toolsUsed).toContain('check_subscription');
    expect(payReply.replyText).toContain('https://www.codejobs.com.br/');
    expect(payReply.replyText.toLowerCase()).toContain('site oficial da codejobs');
    expect(repo.coreMutationsAttempted.length).toBe(0);

    // Verifica KPIs separados B2C vs B2B
    await orchestrator.handleIncomingMessage({
      waUserId: '5511900000014',
      text: 'Sou empresa e quero anunciar vagas',
    });
    const kpis = await repo.getKpiSummaryBySegment();
    expect(kpis.some((k) => k.segment === 'b2b')).toBe(true);
  });

  it('10. Lida com perguntas ambíguas e indisponibilidade de fonte oficial de vagas sem alucinar', async () => {
    const { orchestrator, repo } = createTestHarness();

    const ambiguous = await orchestrator.handleIncomingMessage({
      waUserId: '5511900000015',
      text: 'Quero saber como funciona tudo isso',
    });
    expect(ambiguous.replyText).toContain('?');

    repo.setAvailability({ jobs: false });
    const unavailable = await orchestrator.handleIncomingMessage({
      waUserId: '5511900000016',
      text: 'Quero vagas de Node.js remoto',
    });
    expect(unavailable.replyText.toLowerCase()).toContain('não foi possível confirmar');
  });

  it('Webhook Evolution API v2: valida segredo, processa messages.upsert, ignora fromMe/grupos e garante idempotência', async () => {
    const { testEnv, repo } = createTestHarness();
    const { app } = buildServer(testEnv, repo);

    // Healthcheck confirma provider Evolution API v2
    const healthRes = await app.inject({ method: 'GET', url: '/health' });
    expect(healthRes.statusCode).toBe(200);
    expect(healthRes.json().whatsappProvider).toBe('evolution-api-v2');

    const validPayload = {
      event: 'messages.upsert',
      instance: 'codejobs-codey',
      data: {
        key: {
          remoteJid: '5511988887777@s.whatsapp.net',
          fromMe: false,
          id: 'BAE5EVO001',
        },
        pushName: 'Dev Teste',
        messageType: 'conversation',
        message: {
          conversation: 'Olá!',
        },
      },
    };

    // 1. Rejeita chamada sem segredo válido
    const unauthRes = await app.inject({
      method: 'POST',
      url: '/webhook/evolution',
      headers: { 'x-webhook-secret': 'segredo-errado' },
      payload: validPayload,
    });
    expect(unauthRes.statusCode).toBe(401);

    // 2. Processa mensagem privada válida 1:1
    const firstPost = await app.inject({
      method: 'POST',
      url: '/webhook/evolution',
      headers: { 'x-webhook-secret': 'evo-webhook-secret-789' },
      payload: validPayload,
    });
    expect(firstPost.statusCode).toBe(200);
    expect(firstPost.json().processed).toBe(1);

    // 3. Idempotência: reenvio do mesmo key.id é ignorado
    const duplicatePost = await app.inject({
      method: 'POST',
      url: '/webhook/evolution',
      headers: { 'x-webhook-secret': 'evo-webhook-secret-789' },
      payload: validPayload,
    });
    expect(duplicatePost.statusCode).toBe(200);
    expect(duplicatePost.json().processed).toBe(0);

    // 4. Proteção contra loop infinito: ignora fromMe = true
    const fromMeRes = await app.inject({
      method: 'POST',
      url: '/webhook/evolution',
      headers: { 'x-webhook-secret': 'evo-webhook-secret-789' },
      payload: {
        event: 'messages.upsert',
        instance: 'codejobs-codey',
        data: {
          key: {
            remoteJid: '5511988887777@s.whatsapp.net',
            fromMe: true,
            id: 'BAE5EVO002',
          },
          message: { conversation: 'Mensagem do próprio bot' },
        },
      },
    });
    expect(fromMeRes.statusCode).toBe(200);
    expect(fromMeRes.json().processed).toBe(0);
    expect(fromMeRes.json().ignored).toBe(true);

    // 5. Ignora mensagens de grupo (@g.us)
    const groupRes = await app.inject({
      method: 'POST',
      url: '/webhook/evolution',
      headers: { 'x-webhook-secret': 'evo-webhook-secret-789' },
      payload: {
        event: 'messages.upsert',
        instance: 'codejobs-codey',
        data: {
          key: {
            remoteJid: '120363040000000000@g.us',
            fromMe: false,
            id: 'BAE5EVO003',
          },
          message: { extendedTextMessage: { text: 'Olá grupo!' } },
        },
      },
    });
    expect(groupRes.statusCode).toBe(200);
    expect(groupRes.json().processed).toBe(0);
    expect(groupRes.json().ignored).toBe(true);

    // 6. Desempacota ephemeralMessage (mensagens temporárias) e resolve @lid via remoteJidAlt
    const ephemeralRes = await app.inject({
      method: 'POST',
      url: '/webhook/evolution',
      headers: { 'x-webhook-secret': 'evo-webhook-secret-789' },
      payload: {
        event: 'messages.upsert',
        instance: 'codejobs-codey',
        data: {
          key: {
            remoteJid: '123456789012345@lid',
            remoteJidAlt: '5511977776666@s.whatsapp.net',
            fromMe: false,
            id: 'BAE5EVO004',
          },
          messageType: 'ephemeralMessage',
          message: {
            ephemeralMessage: {
              message: {
                extendedTextMessage: {
                  text: 'Olá!',
                },
              },
            },
          },
        },
      },
    });
    expect(ephemeralRes.statusCode).toBe(200);
    expect(ephemeralRes.json().processed).toBe(1);

    await app.close();
  });

  it('Resiliência: nunca deixa o usuário sem resposta caso o provedor de LLM falhe com 503', async () => {
    const { testEnv, repo } = createTestHarness();
    const failingLlm = {
      async generateTurn() {
        throw new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}');
      },
    };
    const resilientOrch = new CodeyOrchestrator({ repo, env: testEnv, llmClient: failingLlm });

    const reply = await resilientOrch.handleIncomingMessage({
      waUserId: '5511966665555',
      text: 'Quero vagas de React remoto',
      externalMessageId: 'msg-503-test',
    });

    expect(reply.replyText).toContain('Junior Frontend Developer');
    expect(reply.replyText).toContain('https://www.codejobs.com.br/jobs');
  });

  it('Entrevistas simuladas em inglês: confirma que existe somente no plano pago e não recomenda concorrentes', async () => {
    const { orchestrator } = createTestHarness();

    const reply = await orchestrator.handleIncomingMessage({
      waUserId: '5511955554444',
      text: 'Tem como praticar entrevistas em inglês?',
    });

    const lower = reply.replyText.toLowerCase();
    expect(lower).toContain('entrevistas simuladas em inglês');
    expect(lower).toContain('plano pago');
    expect(lower).not.toContain('chatgpt');
    expect(lower).not.toContain('claude');
    expect(lower).not.toContain('não temos');
    expect(reply.replyText).toContain('https://www.codejobs.com.br/');
  });

  it('Modo Informativo (VPS): segue Seção 2.2 sem consultar banco e jamais retorna vagas fictícias de sandbox', async () => {
    const infoEnv = loadEnv({
      NODE_ENV: 'test',
      DATA_ADAPTER_MODE: 'informative',
      LLM_PROVIDER: 'sandbox',
      GEMINI_API_KEY: '',
      OPENAI_API_KEY: '',
      EVOLUTION_API_URL: '',
      EVOLUTION_API_KEY: '',
    });
    const infoRepo = new InformativeCodejobsRepository(infoEnv);
    const infoOrch = new CodeyOrchestrator({ repo: infoRepo, env: infoEnv, llmClient: null });

    const reply = await infoOrch.handleIncomingMessage({
      waUserId: '5511944443333',
      text: 'Quero vagas de React e TypeScript remoto em dólar',
    });

    expect(reply.replyText).toContain('https://www.codejobs.com.br/jobs');
    expect(reply.replyText.toLowerCase()).toContain('filtros');
    expect(reply.replyText).not.toContain('Sandbox');
    expect(reply.replyText).not.toContain('TechNova');
    expect(reply.replyText).not.toContain('CloudScale');
    expect(reply.replyText).not.toContain('FinCore');
  });
});
