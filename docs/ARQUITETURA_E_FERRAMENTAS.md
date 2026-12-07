# Arquitetura e Ferramentas de Desenvolvimento — Agente Codey (Codejobs WhatsApp via Evolution API v2)

Este documento detalha **todas as ferramentas, tecnologias e decisões arquiteturais** necessárias para desenvolver, integrar e operar o **Codey**, agente oficial de atendimento via WhatsApp da **Codejobs** (`https://www.codejobs.com.br/`), construído **estritamente** segundo o *Manual Mestre do Agente de Inteligência Artificial (v1.0)* utilizando a **Evolution API v2** como gateway de WhatsApp.

---

## 1. Visão Geral da Arquitetura (Princípio Aditivo)

Seguindo a **Seção 10** do manual, a integração é **100% aditiva**: o agente opera como um novo canal de atendimento no WhatsApp **sem alterar, sobrescrever ou remover** tabelas de cadastros, vagas, autenticação ou fluxos de checkout/Stripe existentes na plataforma Codejobs.

```mermaid
flowchart LR
    U["Cliente B2C / B2B\n(WhatsApp)"] <-->|"Baileys / QR Code\n(Número Dedicado)"| EVO["Evolution API v2\n(Docker + Postgres + Redis)"]
    EVO <-->|"Webhook messages.upsert\n+ REST /message/sendText\n(x-webhook-secret / apikey)"| WH["Webhook & Evolution Adapter\n(Fastify + TypeScript)"]
    WH --> GD["Guardrails de Segurança\n(Detecção Cartão/Senha, LGPD,\nBloqueio fromMe e Grupos)"]
    GD --> ORC["Codey Orchestrator\n(Prompt Seção 14 + Estado B2C/B2B)"]
    ORC <-->|"Function Calling\n(7 Tools Oficiais)"| LLM["Motor de IA\n(Google Gemini / OpenAI)"]
    ORC --> TOOLS["Tool Executor\n(Validação Zod + Auditoria)"]
    TOOLS -->|"Leitura Autorizada\n(Read-Only / RLS)"| SB_CORE[("Supabase Codejobs\nVagas, Perfis, Planos")]
    TOOLS -->|"Pagamentos e Assinaturas"| SITE["Site Oficial Codejobs\n(https://www.codejobs.com.br/)"]
    TOOLS -->|"Escrita Isolada\n(Schema codey_agent)"| SB_AGENT[("Supabase Schema\ncodey_agent\nConversas, Leads B2B,\nHandoff, KPIs")]
    TOOLS -->|"Escalonamento"| HUM["Atendimento Humano\n(Suporte / Financeiro / B2B)"]
```

---

## 2. Ferramentas Necessárias para o Desenvolvimento e Produção

### 2.1 Canal de Atendimento (WhatsApp via Evolution API v2)
| Ferramenta | Finalidade | Por que escolher |
| :--- | :--- | :--- |
| **Evolution API v2 (`atendai/evolution-api:v2.2.3`)** | Gateway open-source de WhatsApp com REST API e Webhooks (`messages.upsert`) | Implantação rápida via Docker + QR Code, sem aprovação prévia de templates pela Meta, suporte nativo a `delay` (presença *digitando*), marcação de leitura e custo zero por conversa iniciada. |
| **PostgreSQL 15 + Redis 7 (inclusos no `docker-compose.evolution.yml`)** | Persistência das sessões/instâncias da Evolution API e cache rápido | Evita perda de sessão do WhatsApp em reinicializações e melhora estabilidade em produção. |
| **Docker & Docker Compose** | Subir a Evolution API v2 localmente ou em VPS (Hetzner, DigitalOcean, AWS EC2, Railway) | Ambiente padronizado e isolado (veja `docker-compose.evolution.yml`). |
| **Proxy Reverso com HTTPS (Traefik / Nginx / Caddy / Cloudflare Tunnel)** | Expor a Evolution API e o servidor do Codey com TLS/HTTPS em produção | Protege `apikey`, `x-webhook-secret` e tráfego de mensagens em trânsito. |

> **Boas práticas operacionais com Evolution API:** utilize sempre um **número de WhatsApp dedicado** ao atendimento da Codejobs, mantenha o `EVOLUTION_TYPING_DELAY_MS` ativo (padrão `1200ms`), responda **somente** clientes que iniciaram contato (atendimento receptivo) e mantenha os filtros de bloqueio de `fromMe: true` e grupos (`@g.us`) ativados (já implementados em `src/whatsapp/webhookHandler.ts`).

### 2.2 Inteligência Artificial (LLM & Orquestração)
| Ferramenta | Finalidade | Por que escolher |
| :--- | :--- | :--- |
| **Google Gemini API (`@google/genai` — Gemini 2.5 Flash / Pro)** *(Padrão recomendado)* ou **OpenAI API (`openai` — GPT-4.1 / GPT-4o)** | Motor conversacional bilíngue (PT/EN) e execução nativa de *Function Calling* | Excelente aderência a instruções rigorosas (Prompt da Seção 14), baixa latência para WhatsApp, suporte robusto a chamadas de ferramentas com schema estrito e custo previsível. |
| **Base de Conhecimento Estruturada (`src/agent/knowledgeBase.ts`)** | Consulta rápida a FAQs, carreira, entrevistas técnicas e respostas institucionais do manual | Garante respostas consistentes para dúvidas estáticas (Seções 2, 3, 4, 6, 7, 8 e 9), enquanto dados variáveis (vagas, preços, assinaturas) são consultados exclusivamente em tempo real via *tools*. |

### 2.3 Backend, API e Linguagem
| Ferramenta | Finalidade | Por que escolher |
| :--- | :--- | :--- |
| **Node.js 22+ & TypeScript 5** | Runtime e linguagem do serviço do agente | Tipagem estrita para contratos de ferramentas, mesma stack moderna de ecossistemas SaaS/Supabase e suporte oficial dos SDKs do Supabase, Stripe e LLMs. |
| **Fastify** | Servidor HTTP para o Webhook `/webhook/evolution`, `/health` (com `connectionState` da Evolution) e `/metrics/kpis` | Alta performance, baixo consumo de memória e logs estruturados (`pino`). |
| **Zod** | Validação estrita de variáveis de ambiente, payloads e parâmetros das 7 *tools* | Impede que o LLM envie parâmetros inválidos para consultas ao Supabase ou criação de leads B2B. |

### 2.4 Dados, Pagamentos e Integrações Existentes (Seção 10)
| Ferramenta | Finalidade | Política de Acesso |
| :--- | :--- | :--- |
| **Supabase (`@supabase/supabase-js`)** | Fonte oficial de vagas ativas, perfis de candidatos, planos e armazenamento aditivo das tabelas do agente | **Somente leitura** nas tabelas core da Codejobs (via views/RPCs com permissões restritas) + **leitura/escrita isolada** no schema `codey_agent`. |
| **Site Oficial Codejobs (`https://www.codejobs.com.br/`)** | Contratação de planos, pagamentos e gerenciamento de assinaturas | **Sem integração direta com Stripe no agente:** todo pedido de pagamento ou assinatura direciona o cliente exclusivamente para o site oficial da Codejobs. |
| **Sistema de Tickets / CRM (Chatwoot, Slack Webhook, Zendesk, HubSpot ou WhatsApp Humano)** | Receber o resumo estruturado de escalonamento humano (Seção 12) e leads B2B qualificados (Seção 7) | A Evolution API também possui integração nativa opcional com **Chatwoot** caso a equipe humana da Codejobs queira assumir o atendimento diretamente no mesmo número! |

### 2.5 Qualidade, Segurança e Observabilidade
| Ferramenta | Finalidade | Por que escolher |
| :--- | :--- | :--- |
| **Vitest** | Suíte automatizada de testes unitários e de integração | Valida automaticamente todos os 10 itens do *Checklist antes do lançamento* (Seção 15) + proteções do webhook da Evolution API (`fromMe`, grupos, autenticação e idempotência). |
| **Docker + VPS / Cloud Run / Railway** | Hospedagem do serviço Node.js do Codey junto à Evolution API | Permite comunicação interna de baixíssima latência entre a Evolution API e o backend do Codey. |
| **Views SQL de KPIs + `/metrics/kpis`** | Monitoramento de indicadores B2C vs B2B (Seção 13) | Mede conversas iniciadas/concluídas, tempo de resposta, buscas de vagas, leads B2B e escalonamentos separadamente. |

---

## 3. Mapeamento Estrito: Manual → Código do Projeto

| Seção do Manual | Requisito Principal | Onde está implementado no projeto |
| :--- | :--- | :--- |
| **Seção 1** | Identidade Codey, mensagem inicial, tom consultivo, 1 pergunta por vez, nunca afirmar ser humano | `src/agent/systemPrompt.ts` e `src/agent/codeyOrchestrator.ts` |
| **Seções 2, 3 e 4** | Conhecimento institucional, qualificação B2C progressiva, segmentação (7 perfis), base de mercado tech, entrevistas e simulação | `src/agent/knowledgeBase.ts` e `src/agent/systemPrompt.ts` |
| **Seção 5** | Consulta real de vagas ativas, filtros, links reais, modelo de resposta, política de informação ausente | `src/tools/definitions.ts`, `src/tools/executor.ts` (`search_jobs`, `recommend_jobs`), `src/integrations/supabaseAdapter.ts` |
| **Seção 6** | Funil B2C, consulta real de planos/preços, tratamento das 5 objeções, fechamento no checkout oficial | `src/tools/executor.ts` (`get_plans`), `src/agent/knowledgeBase.ts`, `src/agent/systemPrompt.ts` |
| **Seção 7** | Fluxo B2B isolado do B2C, qualificação de empresas, consentimento explícito para registro de lead | `src/tools/executor.ts` (`register_b2b_lead`), `src/agent/codeyOrchestrator.ts` |
| **Seção 8** | Suporte técnico, financeiro e operacional (10 cenários), nunca confirmar pagamento/cancelamento sem sistema | `src/tools/executor.ts` (`check_subscription`), `src/agent/knowledgeBase.ts` |
| **Seção 9** | Inteligência conversacional (genérica, específica, fora de contexto sem propaganda forçada) | `src/agent/systemPrompt.ts` |
| **Seção 10** | 7 funções oficiais, Supabase/Stripe seguros, arquitetura aditiva | `src/tools/*`, `src/integrations/*`, `supabase/migrations/001_codey_agent_additive_schema.sql` |
| **Seção 11** | Bloqueio de cartão/senha, LGPD, não inventar dados, encaminhar questões jurídicas/tributárias/migratórias | `src/agent/guardrails.ts` e `src/agent/systemPrompt.ts` |
| **Seção 12** | Gatilhos de transferência humana e resumo estruturado com departamento e urgência | `src/tools/executor.ts` (`handoff_to_human`) e `codey_agent.handoff_tickets` |
| **Seção 13** | KPIs separados para B2C e B2B | `supabase/migrations/001_codey_agent_additive_schema.sql` e `/metrics/kpis` |
| **Seção 14** | Prompt principal oficial (PT e EN) | `src/agent/systemPrompt.ts` |
| **Seção 15** | Plano em 5 fases + Checklist de 10 validações antes do lançamento | `docs/PLANO_DE_IMPLEMENTACAO.md` e `tests/prelaunch-checklist.test.ts` |
