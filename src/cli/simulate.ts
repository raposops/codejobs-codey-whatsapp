import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { CodeyOrchestrator } from '../agent/codeyOrchestrator.js';
import { createLlmClient } from '../agent/llmClient.js';
import { env } from '../config/env.js';
import { createRepositoryForEnv } from '../server.js';

/**
 * Simulador interativo de WhatsApp no terminal.
 * Permite testar fluxos B2C, B2B, busca de vagas, suporte, inglês/português,
 * guardrails de segurança e transferência humana imediatamente.
 */
async function main() {
  const repo = createRepositoryForEnv(env);
  const llmClient = createLlmClient(env);
  const orchestrator = new CodeyOrchestrator({ repo, env, llmClient });

  const rl = readline.createInterface({ input, output });
  let waUserId = '5511999990001';

  console.log('==============================================================');
  console.log('  CODEY — SIMULADOR LOCAL DE WHATSAPP (CODEJOBS MANUAL v1.0)  ');
  console.log('==============================================================');
  console.log(`Modo de dados : ${env.DATA_ADAPTER_MODE}`);
  console.log(`Provedor LLM  : ${env.LLM_PROVIDER}`);
  console.log('Comandos úteis: /novo (nova conversa) | /kpis | /sair\n');

  while (true) {
    const line = await rl.question('Você (WhatsApp): ');
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed === '/sair' || trimmed === '/exit') {
      break;
    }

    if (trimmed === '/novo') {
      waUserId = `551199999${Math.floor(1000 + Math.random() * 9000)}`;
      console.log(`\n🔄 Nova conversa iniciada (wa_id=${waUserId}).\n`);
      continue;
    }

    if (trimmed === '/kpis') {
      const summary = await repo.getKpiSummaryBySegment();
      console.log('\n📊 KPIs separados por segmento (Seção 13):');
      console.log(JSON.stringify(summary, null, 2));
      console.log('');
      continue;
    }

    const reply = await orchestrator.handleIncomingMessage({
      waUserId,
      text: trimmed,
    });

    console.log(`\nCodey [${reply.segment.toUpperCase()} | ${reply.language.toUpperCase()} | ${reply.latencyMs}ms]:`);
    console.log(reply.replyText);
    if (reply.toolsUsed.length > 0) {
      console.log(`  ↳ Tools acionadas: ${reply.toolsUsed.join(', ')}`);
    }
    if (reply.securityRedacted) {
      console.log('  ↳ 🛡️ Guardrail de segurança acionado (dados sensíveis mascarados).');
    }
    if (reply.handedOff) {
      console.log('  ↳ 👤 Atendimento transferido para equipe humana (Seção 12).');
    }
    console.log('');
  }

  rl.close();
}

main().catch((err) => {
  console.error('Erro no simulador Codey:', err);
  process.exit(1);
});
