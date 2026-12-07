import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';

/**
 * Diagnóstico somente-leitura da Fase 2 (Supabase Aditivo).
 * Verifica:
 * 1. Credenciais SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY
 * 2. Se o schema `codey_agent` foi criado e exposto em Settings -> API -> Exposed schemas
 * 3. Se as 5 tabelas aditivas existem
 * 4. Se a view somente leitura `active_jobs_view` retorna vagas ativas reais
 *
 * Uso: npm run setup:supabase
 */
async function main() {
  console.log('==============================================================');
  console.log('  CODEY — DIAGNÓSTICO FASE 2 (SUPABASE ADITIVO / READ-ONLY)   ');
  console.log('==============================================================\n');

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('❌ Preencha SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no arquivo .env');
    process.exit(1);
  }

  console.log(`1) Conectando em ${env.SUPABASE_URL} (schema: codey_agent)...`);
  const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: 'codey_agent' },
  });

  const requiredTables = [
    'conversations',
    'messages',
    'b2b_leads',
    'handoff_tickets',
    'kpi_events',
  ];

  let allTablesOk = true;
  console.log('\n2) Verificando tabelas aditivas no schema `codey_agent`:');
  for (const table of requiredTables) {
    const { error } = await supabase.from(table).select('id').limit(1);
    if (error) {
      allTablesOk = false;
      console.error(`   ❌ codey_agent.${table}: ${error.message}`);
      if (error.message.includes('Invalid schema') || error.message.includes('schema must be one of')) {
        console.error(
          '      👉 Ação necessária no painel do Supabase: Settings -> API -> Exposed schemas -> adicione "codey_agent" e clique em Save.'
        );
        break;
      }
    } else {
      console.log(`   ✅ codey_agent.${table} OK`);
    }
  }

  console.log(`\n3) Verificando view somente leitura de vagas (codey_agent.${env.SUPABASE_JOBS_VIEW}):`);
  const { data: jobs, error: jobsError } = await supabase
    .from(env.SUPABASE_JOBS_VIEW)
    .select('id, title, company_name, seniority, modality, salary_min, salary_max, salary_currency, accepts_brazil, application_url, status')
    .limit(3);

  if (jobsError) {
    console.warn(`   ⚠️ codey_agent.${env.SUPABASE_JOBS_VIEW} ainda não mapeada ou indisponível: ${jobsError.message}`);
    console.log(
      '      👉 Próximo passo: execute a consulta de inspeção de colunas no SQL Editor do Supabase para mapear sua tabela real de vagas na view `codey_agent.active_jobs_view`.'
    );
  } else {
    console.log(`   ✅ View de vagas ativa! Amostra retornada: ${jobs?.length ?? 0} vaga(s).`);
    for (const j of jobs ?? []) {
      console.log(
        `      • [${j.id}] ${j.title} | ${j.company_name ?? 'N/I'} | ${j.seniority ?? '-'} | ${j.modality ?? '-'} | ${j.application_url ?? '-'}`
      );
    }
  }

  console.log(`\n4) Verificando view opcional de perfis (codey_agent.${env.SUPABASE_PROFILES_VIEW}):`);
  const { error: profError } = await supabase.from(env.SUPABASE_PROFILES_VIEW).select('user_id').limit(1);
  if (profError) {
    console.log(`   ℹ️ Não mapeada ainda (opcional na Fase 2): ${profError.message}`);
  } else {
    console.log(`   ✅ View de perfis autorizados OK.`);
  }

  console.log('\n5) Status para virada de modo:');
  if (allTablesOk && !jobsError) {
    console.log('   🚀 Tudo pronto! Você já pode alterar DATA_ADAPTER_MODE=production no .env.');
  } else {
    console.log('   ⏳ Conclua os passos pendentes acima e rode `npm run setup:supabase` novamente.');
  }
}

main().catch((err) => {
  console.error('Erro inesperado ao validar Supabase:', err);
  process.exit(1);
});
