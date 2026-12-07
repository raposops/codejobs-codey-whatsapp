# Codey — Agente Oficial de Atendimento da Codejobs no WhatsApp (Evolution API v2)

Projeto de implementação do agente oficial de Inteligência Artificial da **Codejobs** (`https://www.codejobs.com.br/`) para atendimento via WhatsApp utilizando **Evolution API v2**, construído **estritamente** dentro das especificações do *Manual Mestre do Agente de Inteligência Artificial (v1.0)*.

## Documentação Completa do Projeto

- **Ferramentas, Arquitetura e Mapeamento do Manual:** [docs/ARQUITETURA_E_FERRAMENTAS.md](docs/ARQUITETURA_E_FERRAMENTAS.md)
- **Processo de Implementação (5 Fases + Setup Evolution API + Checklist):** [docs/PLANO_DE_IMPLEMENTACAO.md](docs/PLANO_DE_IMPLEMENTACAO.md)
- **Docker Compose da Evolution API v2:** [docker-compose.evolution.yml](docker-compose.evolution.yml)
- **Migração SQL Aditiva do Supabase (Schema isolado `codey_agent`):** [supabase/migrations/001_codey_agent_additive_schema.sql](supabase/migrations/001_codey_agent_additive_schema.sql)

## Principais Garantias de Conformidade com o Manual

- **Identidade & Personalidade (Seção 1 e 14):** Prompt oficial do Codey em Português e Inglês, consultivo, progressivo (1 pergunta por vez) e transparente (nunca finge ser humano).
- **Arquitetura 100% Aditiva (Seção 10):** Todas as novas tabelas vivem no schema isolado `codey_agent` com RLS ativado; consultas ao banco core da Codejobs são estritamente **somente leitura** e todo pagamento/assinatura direciona o cliente exclusivamente ao site oficial da Codejobs (sem integração direta com Stripe no agente).
- **7 Ferramentas Oficiais (Seção 10):** `search_jobs`, `recommend_jobs`, `get_user_profile`, `get_plans`, `check_subscription`, `register_b2b_lead` (com consentimento obrigatório) e `handoff_to_human`.
- **Segurança & Privacidade LGPD/PCI (Seção 11):** Detecção e mascaramento automático de cartão de crédito (Luhn), CVV e senhas antes de persistir ou enviar ao LLM; nunca inventa vagas, salários, moedas, elegibilidade para brasileiros ou confirmações de pagamento.
- **Separação Estrita B2C vs B2B (Seção 7.4 e 13):** Jornadas, fluxos comerciais e KPIs medidos separadamente.
- **Canal WhatsApp via Evolution API v2:** Webhook `POST /webhook/evolution` (evento `messages.upsert`) com validação de segredo (`x-webhook-secret` / `apikey`), proteção contra loop infinito (`fromMe: true`), filtro de grupos (`@g.us`) e status (`status@broadcast`), idempotência por `key.id`, presença natural de digitação (`delay`) e monitoramento em `GET /health`.

## Como Executar Localmente

```powershell
# 1. Instalar dependências
npm install

# 2. Copiar variáveis de ambiente
copy .env.example .env

# 3. Rodar a suíte de testes do Checklist Pré-Lançamento (Seção 15) + Evolution API
npm test

# 4. Testar conversando com o Codey no simulador de terminal
npm run simulate

# 5. Subir a Evolution API v2 (opcional, requer Docker)
docker compose -f docker-compose.evolution.yml up -d

# 6. Subir o servidor HTTP do Codey (Webhook Evolution + Health + KPIs)
npm run dev
```

## Virada para Staging / Produção

1. Suba a Evolution API v2 com `docker-compose.evolution.yml`, crie a instância `codejobs-codey`, conecte via QR Code e configure o webhook `MESSAGES_UPSERT` para `https://<seu-dominio>/webhook/evolution` com o header `x-webhook-secret` (passo a passo em `docs/PLANO_DE_IMPLEMENTACAO.md`).
2. Aplique `supabase/migrations/001_codey_agent_additive_schema.sql` no Supabase da Codejobs e mapeie `codey_agent.active_jobs_view` (e views de perfis/planos) para as tabelas reais.
3. No `.env`, defina `DATA_ADAPTER_MODE=production`, `LLM_PROVIDER=gemini` (ou `openai`) e preencha `EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE_NAME`, `EVOLUTION_WEBHOOK_SECRET`, `SUPABASE_*` e a chave do LLM.
4. Execute os itens do **Checklist antes do lançamento** em `docs/PLANO_DE_IMPLEMENTACAO.md`.
