-- ============================================================================
-- CODEJOBS — MIGRAÇÃO ADITIVA DO AGENTE CODEY (WHATSAPP)
-- Manual Mestre v1.0 — Seções 10, 11, 12 e 13
--
-- PRINCÍPIO ADITIVO (Seção 10):
-- Esta migração cria EXCLUSIVAMENTE o schema isolado `codey_agent`.
-- Nenhuma tabela existente da Codejobs (cadastros, vagas, autenticação,
-- planos ou integrações Stripe) é alterada ou removida.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS codey_agent;

-- ----------------------------------------------------------------------------
-- 1. Conversas no WhatsApp (com separação rigorosa de segmento B2C vs B2B)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS codey_agent.conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    channel TEXT NOT NULL DEFAULT 'whatsapp',
    wa_user_id TEXT NOT NULL,
    wa_phone_hash TEXT NOT NULL,
    segment TEXT NOT NULL DEFAULT 'unknown' CHECK (segment IN ('unknown', 'b2c', 'b2b')),
    language TEXT NOT NULL DEFAULT 'pt' CHECK (language IN ('pt', 'en')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'handed_off', 'closed')),
    funnel_stage TEXT NOT NULL DEFAULT 'attraction',
    linked_user_id UUID NULL, -- Referência lógica somente leitura; sem FK destrutiva
    qualification_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_codey_conversations_wa_user
    ON codey_agent.conversations (wa_user_id, status);

CREATE INDEX IF NOT EXISTS idx_codey_conversations_segment
    ON codey_agent.conversations (segment, created_at DESC);

-- ----------------------------------------------------------------------------
-- 2. Histórico de mensagens (já sanitizado — jamais armazena cartão ou senha)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS codey_agent.messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES codey_agent.conversations(id) ON DELETE CASCADE,
    external_message_id TEXT NULL, -- ID da mensagem na Evolution API (idempotência)
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
    content TEXT NOT NULL,
    tool_name TEXT NULL,
    tool_payload JSONB NULL,
    latency_ms INTEGER NULL,
    redacted_sensitive_data BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_codey_messages_external_id
    ON codey_agent.messages (external_message_id)
    WHERE external_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_codey_messages_conv
    ON codey_agent.messages (conversation_id, created_at ASC);

-- ----------------------------------------------------------------------------
-- 3. Leads Empresariais B2B (Seção 7.2 e Seção 10 — apenas com consentimento)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS codey_agent.b2b_leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NULL REFERENCES codey_agent.conversations(id) ON DELETE SET NULL,
    company_name TEXT NOT NULL,
    company_segment TEXT NULL,
    team_size TEXT NULL,
    vacancies_count INTEGER NULL CHECK (vacancies_count IS NULL OR vacancies_count >= 0),
    roles_and_stack TEXT NOT NULL,
    seniority TEXT NULL,
    location_and_modality TEXT NULL,
    contract_type TEXT NULL,
    urgency TEXT NULL,
    contact_name TEXT NOT NULL,
    contact_email TEXT NULL,
    contact_phone TEXT NULL,
    consent_granted BOOLEAN NOT NULL CHECK (consent_granted = TRUE),
    consent_recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status TEXT NOT NULL DEFAULT 'qualified' CHECK (status IN ('qualified', 'contacted', 'converted', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 4. Tickets de Transferência para Atendimento Humano (Seção 12)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS codey_agent.handoff_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NULL REFERENCES codey_agent.conversations(id) ON DELETE SET NULL,
    segment TEXT NOT NULL DEFAULT 'unknown' CHECK (segment IN ('unknown', 'b2c', 'b2b')),
    department TEXT NOT NULL CHECK (department IN ('support', 'billing', 'b2b_sales', 'privacy', 'technical', 'recruitment')),
    urgency TEXT NOT NULL CHECK (urgency IN ('low', 'medium', 'high', 'critical')),
    user_name TEXT NULL,
    user_email TEXT NULL,
    account_identifier TEXT NULL,
    contact_reason TEXT NOT NULL,
    conversation_summary TEXT NOT NULL,
    attempted_solution TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 5. Eventos de KPI (Seção 13 — medição separada B2C vs B2B)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS codey_agent.kpi_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NULL REFERENCES codey_agent.conversations(id) ON DELETE SET NULL,
    segment TEXT NOT NULL CHECK (segment IN ('unknown', 'b2c', 'b2b')),
    event_type TEXT NOT NULL CHECK (event_type IN (
        'conversation_started',
        'conversation_completed',
        'registration_link_sent',
        'profile_completed_guidance',
        'job_search_executed',
        'job_recommendation_sent',
        'b2c_plans_viewed',
        'b2c_checkout_link_sent',
        'b2b_lead_qualified',
        'human_handoff',
        'security_redaction_triggered',
        'csat_recorded'
    )),
    latency_ms INTEGER NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_codey_kpi_segment_type
    ON codey_agent.kpi_events (segment, event_type, created_at DESC);

-- ----------------------------------------------------------------------------
-- 6. Row Level Security (RLS) — Seção 10 e Seção 11
-- Nenhuma tabela do schema `codey_agent` fica exposta para `anon` ou `authenticated`.
-- Apenas a role de backend autorizada do agente acessa este schema.
-- ----------------------------------------------------------------------------
ALTER TABLE codey_agent.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE codey_agent.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE codey_agent.b2b_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE codey_agent.handoff_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE codey_agent.kpi_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON SCHEMA codey_agent FROM anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA codey_agent FROM anon, authenticated;

-- Libera acesso exclusivamente para a role de backend (service_role)
GRANT USAGE ON SCHEMA codey_agent TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA codey_agent TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA codey_agent TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA codey_agent GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA codey_agent GRANT ALL ON SEQUENCES TO service_role;

-- ----------------------------------------------------------------------------
-- 7. Views de Indicadores de Desempenho Separados por B2C e B2B (Seção 13)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW codey_agent.kpi_summary_by_segment AS
SELECT
    segment,
    COUNT(*) FILTER (WHERE event_type = 'conversation_started') AS conversations_started,
    COUNT(*) FILTER (WHERE event_type = 'conversation_completed') AS conversations_completed,
    ROUND(AVG(latency_ms) FILTER (WHERE latency_ms IS NOT NULL), 2) AS avg_response_latency_ms,
    COUNT(*) FILTER (WHERE event_type = 'job_search_executed') AS job_searches,
    COUNT(*) FILTER (WHERE event_type = 'job_recommendation_sent') AS job_recommendations,
    COUNT(*) FILTER (WHERE event_type = 'b2c_plans_viewed') AS b2c_plans_viewed,
    COUNT(*) FILTER (WHERE event_type = 'b2c_checkout_link_sent') AS b2c_checkout_redirects,
    COUNT(*) FILTER (WHERE event_type = 'b2b_lead_qualified') AS b2b_leads_qualified,
    COUNT(*) FILTER (WHERE event_type = 'human_handoff') AS human_handoffs,
    COUNT(*) FILTER (WHERE event_type = 'security_redaction_triggered') AS security_redactions
FROM codey_agent.kpi_events
GROUP BY segment;

-- ----------------------------------------------------------------------------
-- 8. MODELO DE VIEWS SOMENTE LEITURA PARA INTEGRAR AO BANCO REAL DA CODEJOBS
-- Descomente e ajuste os nomes das tabelas/colunas reais da Codejobs em staging:
-- ----------------------------------------------------------------------------
/*
CREATE OR REPLACE VIEW codey_agent.active_jobs_view AS
SELECT
    j.id,
    j.title,
    j.company_name,
    j.description,
    j.requirements,
    j.technologies,
    j.seniority,
    j.location,
    j.modality,          -- 'remote' | 'hybrid' | 'onsite'
    j.contract_type,     -- 'CLT' | 'PJ' | 'Contractor' | etc.
    j.salary_min,
    j.salary_max,
    j.salary_currency,   -- 'USD' | 'BRL' | 'EUR' | NULL
    j.salary_period,     -- 'monthly' | 'yearly' | 'hourly' | NULL
    j.accepts_brazil,    -- BOOLEAN ou NULL (nunca presumir TRUE se nulo!)
    j.english_level,
    j.application_url,
    j.application_deadline,
    j.status,
    j.updated_at
FROM public.jobs j
WHERE j.status = 'active'
  AND j.is_published = TRUE;
*/
