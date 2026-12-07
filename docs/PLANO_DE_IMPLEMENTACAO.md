# Plano e Processo de Implementação — Agente Codey no WhatsApp (Evolution API v2)

Este roteiro segue **exatamente as 5 Fases** definidas na **Seção 15** do *Manual Mestre do Agente de IA da Codejobs*, estruturadas para implantação em produção utilizando a **Evolution API v2**.

---

## Pré-requisitos e Preparação de Ambiente (Dia 0)

Antes de iniciar a Fase 1 em produção, configure os 4 pilares abaixo:

### 1. Subir e Configurar a Evolution API v2
1. **Subir a stack Docker** (localmente ou na VPS da Codejobs):
   ```powershell
   docker compose -f docker-compose.evolution.yml up -d
   ```
2. **Criar a instância `codejobs-codey`** via REST API da Evolution:
   ```http
   POST http://localhost:8080/instance/create
   apikey: <SUA_EVOLUTION_API_KEY>
   Content-Type: application/json

   {
     "instanceName": "codejobs-codey",
     "integration": "WHATSAPP-BAILEYS",
     "qrcode": true,
     "rejectCall": true,
     "groupsIgnore": true,
     "alwaysOnline": false,
     "readMessages": false
   }
   ```
3. **Parear o número oficial da Codejobs** escaneando o QR Code retornado (ou pelo Manager da Evolution API em `http://localhost:8080/manager`).
4. **Configurar o Webhook da instância** apontando para o servidor do Codey:
   ```http
   POST http://localhost:8080/webhook/set/codejobs-codey
   apikey: <SUA_EVOLUTION_API_KEY>
   Content-Type: application/json

   {
     "webhook": {
       "enabled": true,
       "url": "https://<SEU-DOMINIO-CODEY>/webhook/evolution",
       "webhookByEvents": false,
       "webhookBase64": false,
       "headers": {
         "x-webhook-secret": "<MESMO_EVOLUTION_WEBHOOK_SECRET_DO_ENV>"
       },
       "events": [
         "MESSAGES_UPSERT"
       ]
     }
   }
   ```
   *(Se o Codey estiver rodando no mesmo host Docker local durante dev, use `http://host.docker.internal:3000/webhook/evolution`.)*

### 2. Supabase (Acesso Aditivo e Seguro)
- Mapear os nomes exatos das tabelas/colunas reais da Codejobs para `jobs`, `profiles` e `plans` no ambiente de staging.
- Aplicar a migração aditiva [`supabase/migrations/001_codey_agent_additive_schema.sql`](../supabase/migrations/001_codey_agent_additive_schema.sql), que cria apenas o schema isolado `codey_agent` sem tocar em tabelas existentes.
- Criar views/RPCs somente leitura em `codey_agent` respeitando as políticas de RLS.

### 3. Pagamentos e Assinaturas (Sem integração direta com Stripe)
- O agente **não se integra ao Stripe** e não processa pagamentos via WhatsApp.
- Todo cliente que desejar assinar, pagar, alterar ou cancelar um plano é direcionado diretamente para o site oficial da Codejobs (`CODEJOBS_PLANS_URL`, padrão `https://www.codejobs.com.br/`).
- Casos de cobrança duplicada ou problemas financeiros não resolvidos são encaminhados ao suporte humano (`handoff_to_human`, departamento `billing`).

### 4. Provedor de LLM
- Configurar `GEMINI_API_KEY` (recomendado: `gemini-2.5-flash`) ou `OPENAI_API_KEY` (`gpt-4o-mini` / `gpt-4.1`).

---

## Fase 1 — Conhecimento (Personalidade, FAQ, Conteúdo Técnico e Institucional)

**Objetivo:** Garantir que o Codey fale com a identidade, tom consultivo, bilíngue (PT/EN) e segurança exigidos pelo manual.

1. **Configurar Prompt Mestre (Seção 14):**
   - Revisar `src/agent/systemPrompt.ts` com as URLs oficiais confirmadas no ambiente real da Codejobs (`https://www.codejobs.com.br/`, `/jobs`, `/candidates`, `/pt/home`, recuperação de senha, planos/assinaturas e ambiente B2B).
2. **Validar Base de Conhecimento (Seções 2, 3, 4, 6, 7, 8 e 9):**
   - Conferir `src/agent/knowledgeBase.ts` com o time de produto da Codejobs para confirmar que **apenas recursos realmente existentes** estão descritos (Seção 2.1 e Seção 16).
3. **Ativar Guardrails de Segurança (Seção 11):**
   - Validar `src/agent/guardrails.ts` (interceptação de cartão/Luhn, CVV e senhas) e os filtros da Evolution API (`fromMe: true` e grupos `@g.us` ignorados).
4. **Testar localmente no Simulador CLI e no WhatsApp de homologação:**
   - Rodar `npm run simulate` e validar com um número de teste na instância Evolution API.

---

## Fase 2 — Vagas (Consulta Real, Filtros, Recomendações e Links Reais)

**Objetivo:** Conectar o Codey à base real de vagas ativas no Supabase sem risco de inventar vagas, salários ou elegibilidade.

1. **Mapear View/RPC Somente Leitura de Vagas:**
   - Criar/ajustar `codey_agent.active_jobs_view` apontando para a tabela real de vagas filtrando estritamente `status = 'active'` e `is_published = true`.
2. **Validar `search_jobs` e `recommend_jobs`:**
   - Testar buscas por stack, senioridade (Junior, Mid-level, Senior, Lead), remoto/híbrido/presencial e elegibilidade Brasil/USD.
   - Confirmar que campos nulos retornam a resposta padrão de *Informação ausente* (Seção 5.3) e **nunca** são estimados.
3. **Testar indisponibilidade:**
   - Simular indisponibilidade do Supabase e confirmar que o agente informa claramente que não foi possível confirmar as vagas no momento (Seção 11).

---

## Fase 3 — Comercial (Planos, Checkout e Acompanhamento B2C e B2B)

**Objetivo:** Operar funis B2C e B2B completamente separados (Seção 7.4) com consulta de preços em tempo real.

1. **Integrar Consulta Real de Planos (`get_plans`):**
   - Conectar `supabaseAdapter` aos planos ativos no Supabase (quando disponíveis) e direcionar todo pagamento/contratação exclusivamente ao site oficial da Codejobs (`CODEJOBS_PLANS_URL`).
2. **Configurar Fluxo B2B e Registro de Leads (`register_b2b_lead`):**
   - Coletar os 8 itens da Seção 7.2 progressivamente e só salvar o lead em `codey_agent.b2b_leads` mediante **consentimento explícito** (`consent_granted = true`).
   - Configurar `B2B_LEAD_WEBHOOK_URL` para alertar o time comercial da Codejobs em tempo real.
3. **Rastreamento de Origem (UTM):**
   - Utilizar parâmetros UTM nos links enviados pelo WhatsApp preservando a URL oficial válida da Codejobs.

---

## Fase 4 — Suporte (Assinatura Autorizada, Acesso e Transferência Humana)

**Objetivo:** Resolver suporte nível 1 com segurança e escalonar casos sensíveis/complexos com contexto completo.

1. **Verificação Autorizada de Perfil e Assinatura (`get_user_profile`, `check_subscription`):**
   - Exigir verificação do titular antes de consultar perfil ou status Stripe.
   - Retornar apenas dados necessários e autorizados — jamais dados de cartão ou de terceiros.
2. **Transferência para Atendimento Humano (`handoff_to_human`):**
   - Conectar `HANDOFF_WEBHOOK_URL` à central de atendimento (ou integrar a Evolution API ao **Chatwoot** para atendimento humano no mesmo número).
   - Validar o envio do resumo estruturado da **Seção 12** (nome/e-mail autorizados, ID da conta, motivo, resumo, solução já tentada, urgência e departamento).
   - Confirmar que conversas em status `handed_off` pausam automaticamente as respostas da IA até conclusão do atendimento humano.

---

## Fase 5 — Otimização (Monitoramento, KPIs B2C vs B2B e Evolução Contínua)

**Objetivo:** Medir performance continuamente e melhorar a qualidade das recomendações e conversões.

1. **Painel de KPIs (Seção 13):**
   - Consumir `codey_agent.kpi_summary_by_segment` ou `GET /metrics/kpis` separando **B2C** e **B2B** (atendimento, cadastros, vendas B2C, leads B2B, carreiras e experiência).
2. **Monitoramento da Instância Evolution API:**
   - Monitorar `GET /health` (campo `evolutionState === "open"`) com alerta (UptimeRobot / BetterStack / Grafana) caso o WhatsApp desconecte e precise de reconexão.
3. **Auditoria Semanal de Qualidade:**
   - Revisar escalonamentos, perguntas sem resposta e amostras de conversas para manter zero alucinação e conformidade LGPD.

---

## Checklist Obrigatório Antes do Lançamento (Seção 15)

Todos os 10 itens abaixo + proteções da Evolution API possuem testes automatizados em `tests/prelaunch-checklist.test.ts`:

- [ ] 1. Testar respostas em português e inglês.
- [ ] 2. Validar busca de vagas ativas e links de candidatura reais.
- [ ] 3. Testar recomendações com perfis Junior, Mid-level e Senior.
- [ ] 4. Confirmar que salários e moedas não são inventados.
- [ ] 5. Validar preços e benefícios com fonte oficial em tempo real.
- [ ] 6. Testar fluxos B2C e B2B separadamente (sem misturar jornadas).
- [ ] 7. Testar recuperação de acesso e escalonamento humano com resumo completo.
- [ ] 8. Verificar permissões (RLS/Read-Only) e proteção de dados (bloqueio de cartão/senha/LGPD).
- [ ] 9. Confirmar que cadastros, vagas, autenticação e Stripe existentes não foram alterados.
- [ ] 10. Executar testes com perguntas ambíguas e informações ausentes.
- [ ] 11. Validar na Evolution API: `fromMe: true` ignorado, grupos `@g.us` ignorados, webhook autenticado (`x-webhook-secret`) e `evolutionState: "open"`.
