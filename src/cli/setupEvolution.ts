import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';
import { EvolutionApiClient } from '../whatsapp/whatsappClient.js';

/**
 * Script de diagnóstico e configuração da Fase 1:
 * 1. Valida a chave do Google Gemini (gemini-2.5-flash)
 * 2. Verifica a conexão com a instância na Evolution API v2
 * 3. Opcionalmente configura o webhook MESSAGES_UPSERT quando --webhook-url=<URL> é informado
 *
 * Uso:
 *   npm run setup:evolution
 *   npm run setup:evolution -- --webhook-url=https://seu-dominio.com/webhook/evolution
 */
async function main() {
  console.log('==============================================================');
  console.log('  CODEY — DIAGNÓSTICO E SETUP FASE 1 (GEMINI + EVOLUTION API) ');
  console.log('==============================================================\n');

  // 1. Verificar Gemini API
  console.log(`1) Verificando LLM (${env.LLM_PROVIDER} / ${env.GEMINI_MODEL})...`);
  if (env.LLM_PROVIDER === 'gemini') {
    if (!env.GEMINI_API_KEY) {
      console.error('   ❌ GEMINI_API_KEY não preenchida no arquivo .env');
    } else {
      try {
        const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
        const ping = await ai.models.generateContent({
          model: env.GEMINI_MODEL,
          contents: 'Responda apenas: OK',
        });
        console.log(`   ✅ Gemini respondeu com sucesso: "${(ping.text ?? '').trim()}"`);
      } catch (err) {
        console.error(
          `   ❌ Falha ao conectar no Gemini: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  } else {
    console.log(`   ℹ️ Modo atual: ${env.LLM_PROVIDER}`);
  }

  // 2. Verificar Evolution API
  console.log('\n2) Verificando Evolution API v2...');
  const evoClient = new EvolutionApiClient(env);
  if (!evoClient.isConfigured()) {
    console.error(
      '   ❌ Preencha EVOLUTION_API_URL, EVOLUTION_API_KEY e EVOLUTION_INSTANCE_NAME no arquivo .env'
    );
    return;
  }

  const conn = await evoClient.checkConnectionState();
  if (conn.state === 'open') {
    console.log(`   ✅ Instância "${env.EVOLUTION_INSTANCE_NAME}" conectada (state=open).`);
  } else {
    console.warn(
      `   ⚠️ Instância "${env.EVOLUTION_INSTANCE_NAME}" retornou state="${conn.state}". Verifique se o nome da instância existe e se o QR Code está pareado.`
    );
  }

  // 3. Configurar Webhook automaticamente se --webhook-url for passado
  const webhookArg = process.argv.find((arg) => arg.startsWith('--webhook-url='));
  if (!webhookArg) {
    console.log('\n3) Configuração de Webhook:');
    console.log(
      '   ℹ️ Para configurar o webhook automaticamente na Evolution API, execute:'
    );
    console.log(
      '      npm run setup:evolution -- --webhook-url=https://<SUA-URL-PUBLICA>/webhook/evolution'
    );
    return;
  }

  const webhookUrl = webhookArg.slice('--webhook-url='.length).trim();
  if (!webhookUrl.startsWith('http://') && !webhookUrl.startsWith('https://')) {
    console.error(`   ❌ URL de webhook inválida: ${webhookUrl}`);
    return;
  }

  const baseUrl = env.EVOLUTION_API_URL.replace(/\/+$/, '');
  const instance = encodeURIComponent(env.EVOLUTION_INSTANCE_NAME);
  const webhookSecret = env.EVOLUTION_WEBHOOK_SECRET || env.EVOLUTION_API_KEY;

  console.log(`\n3) Configurando webhook MESSAGES_UPSERT -> ${webhookUrl} ...`);
  try {
    const res = await fetch(`${baseUrl}/webhook/set/${instance}`, {
      method: 'POST',
      headers: {
        apikey: env.EVOLUTION_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        webhook: {
          enabled: true,
          url: webhookUrl,
          webhookByEvents: false,
          webhookBase64: false,
          headers: {
            'x-webhook-secret': webhookSecret,
            ...(webhookUrl.includes('.loca.lt') ? { 'bypass-tunnel-reminder': 'true' } : {}),
          },
          events: ['MESSAGES_UPSERT'],
        },
      }),
    });

    const bodyText = await res.text();
    if (!res.ok) {
      console.error(`   ❌ Erro ao configurar webhook (${res.status}): ${bodyText}`);
    } else {
      console.log('   ✅ Webhook configurado com sucesso na Evolution API!');
      console.log(`   ↳ Resposta: ${bodyText}`);
    }
  } catch (err) {
    console.error(
      `   ❌ Erro de rede ao configurar webhook: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

main().catch((err) => {
  console.error('Erro inesperado no setup:', err);
  process.exit(1);
});
