import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AppEnv } from '../config/env.js';
import type {
  B2BLeadInput,
  B2BLeadRecord,
  CandidateProfileSummary,
  CodejobsDataRepository,
  ConversationMessage,
  ConversationState,
  HandoffTicketInput,
  HandoffTicketRecord,
  JobListing,
  JobSearchFilter,
  KpiEventInput,
  KpiSegmentSummary,
  PlanOffer,
  SubscriptionStatusResult,
} from './repositories.js';

/**
 * Adaptador oficial Supabase (Produção — sem integração direta com Stripe).
 * - Leitura autorizada via views read-only no schema `codey_agent`.
 * - Escrita exclusivamente aditiva nas tabelas isoladas do schema `codey_agent`.
 * - Todo pagamento e gerenciamento financeiro é direcionado ao site oficial da Codejobs.
 * - NUNCA modifica ou exclui cadastros, vagas, autenticação ou assinaturas existentes.
 */
export class SupabaseCodejobsRepository implements CodejobsDataRepository {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly supabase: SupabaseClient<any, 'codey_agent'>;
  private readonly env: AppEnv;

  constructor(env: AppEnv) {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error(
        'SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são obrigatórios quando DATA_ADAPTER_MODE=production.'
      );
    }
    this.env = env;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this.supabase = createClient<any, 'codey_agent'>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      db: { schema: 'codey_agent' },
    });
  }

  private hashPhone(waUserId: string): string {
    return crypto.createHash('sha256').update(waUserId).digest('hex');
  }

  public async searchActiveJobs(
    filter: JobSearchFilter
  ): Promise<{ available: boolean; jobs: JobListing[]; error?: string }> {
    try {
      let query = this.supabase
        .from(this.env.SUPABASE_JOBS_VIEW)
        .select('*')
        .eq('status', 'active')
        .limit(filter.limit ?? 5);

      if (filter.seniority) {
        query = query.ilike('seniority', `%${filter.seniority}%`);
      }
      if (filter.modality) {
        query = query.ilike('modality', `%${filter.modality}%`);
      }
      if (filter.location) {
        query = query.ilike('location', `%${filter.location}%`);
      }
      if (filter.acceptsBrazilOnly) {
        query = query.eq('accepts_brazil', true);
      }
      if (filter.currency) {
        query = query.ilike('salary_currency', filter.currency);
      }
      if (filter.query) {
        query = query.or(`title.ilike.%${filter.query}%,description.ilike.%${filter.query}%`);
      }

      const { data, error } = await query;
      if (error) {
        return { available: false, jobs: [], error: error.message };
      }

      const jobs: JobListing[] = (data ?? [])
        .map((row: Record<string, unknown>) => ({
          id: String(row.id),
          title: String(row.title ?? ''),
          companyName: row.company_name ? String(row.company_name) : null,
          description: row.description ? String(row.description) : null,
          requirements: Array.isArray(row.requirements) ? row.requirements.map(String) : [],
          technologies: Array.isArray(row.technologies) ? row.technologies.map(String) : [],
          seniority: row.seniority ? String(row.seniority) : null,
          location: row.location ? String(row.location) : null,
          modality: row.modality ? String(row.modality) : null,
          contractType: row.contract_type ? String(row.contract_type) : null,
          salaryMin: typeof row.salary_min === 'number' ? row.salary_min : null,
          salaryMax: typeof row.salary_max === 'number' ? row.salary_max : null,
          salaryCurrency: row.salary_currency ? String(row.salary_currency) : null,
          salaryPeriod: row.salary_period ? String(row.salary_period) : null,
          acceptsBrazil: typeof row.accepts_brazil === 'boolean' ? row.accepts_brazil : null,
          englishLevel: row.english_level ? String(row.english_level) : null,
          applicationUrl: row.application_url
            ? String(row.application_url)
            : this.env.CODEJOBS_JOBS_URL,
          applicationDeadline: row.application_deadline ? String(row.application_deadline) : null,
          status: 'active' as const,
        }))
        .filter((job) => {
          if (!filter.technologies || filter.technologies.length === 0) return true;
          const haystack = `${job.title} ${job.technologies.join(' ')} ${job.requirements.join(' ')}`.toLowerCase();
          return filter.technologies.some((tech) => haystack.includes(tech.toLowerCase()));
        });

      return { available: true, jobs };
    } catch (err) {
      return {
        available: false,
        jobs: [],
        error: err instanceof Error ? err.message : 'Supabase jobs query error',
      };
    }
  }

  public async getAuthorizedUserProfile(params: {
    userId?: string;
    verifiedEmail?: string;
  }): Promise<{ available: boolean; profile: CandidateProfileSummary | null; error?: string }> {
    if (!params.userId && !params.verifiedEmail) {
      return { available: true, profile: null };
    }

    try {
      let query = this.supabase.from(this.env.SUPABASE_PROFILES_VIEW).select('*').limit(1);
      if (params.userId) {
        query = query.eq('user_id', params.userId);
      } else if (params.verifiedEmail) {
        query = query.eq('email', params.verifiedEmail.trim().toLowerCase());
      }

      const { data, error } = await query;
      if (error) {
        return { available: false, profile: null, error: error.message };
      }

      const row = (data?.[0] as Record<string, unknown> | undefined);
      if (!row) {
        return { available: true, profile: null };
      }

      const technologies = Array.isArray(row.technologies) ? row.technologies.map(String) : [];
      const languages = Array.isArray(row.languages) ? row.languages.map(String) : [];
      const hasPortfolioUrl = Boolean(row.portfolio_url);
      const hasGithubUrl = Boolean(row.github_url);
      const hasResume = Boolean(row.resume_url);

      const missingSections: string[] = [];
      if (!row.headline) missingSections.push('Resumo profissional / Headline');
      if (technologies.length === 0) missingSections.push('Tecnologias e stack principal');
      if (languages.length === 0) missingSections.push('Idiomas (ex.: nível de inglês)');
      if (!hasGithubUrl) missingSections.push('Link do GitHub');
      if (!hasPortfolioUrl) missingSections.push('Portfólio ou projetos');
      if (!hasResume) missingSections.push('Currículo atualizado');

      const totalChecks = 6;
      const completionPercent = Math.round(((totalChecks - missingSections.length) / totalChecks) * 100);

      return {
        available: true,
        profile: {
          userId: String(row.user_id),
          displayName: row.display_name ? String(row.display_name) : null,
          headline: row.headline ? String(row.headline) : null,
          seniority: row.seniority ? String(row.seniority) : null,
          technologies,
          languages,
          hasPortfolioUrl,
          hasGithubUrl,
          hasResume,
          missingSections,
          completionPercent,
        },
      };
    } catch (err) {
      return {
        available: false,
        profile: null,
        error: err instanceof Error ? err.message : 'Supabase profile query error',
      };
    }
  }

  public async getCurrentPlans(
    audience: 'b2c' | 'b2b' | 'all'
  ): Promise<{ available: boolean; plans: PlanOffer[]; error?: string }> {
    try {
      let query = this.supabase.from(this.env.SUPABASE_PLANS_VIEW).select('*').eq('active', true);
      if (audience !== 'all') {
        query = query.eq('audience', audience);
      }
      const { data, error } = await query;
      if (!error && data && data.length > 0) {
        const plans: PlanOffer[] = data.map((row: Record<string, unknown>) => ({
          id: String(row.id),
          name: String(row.name),
          audience: row.audience === 'b2b' ? 'b2b' : 'b2c',
          priceAmount: typeof row.price_amount === 'number' ? row.price_amount : null,
          currency: row.currency ? String(row.currency) : null,
          interval: row.interval ? String(row.interval) : null,
          benefits: Array.isArray(row.benefits) ? row.benefits.map(String) : [],
          checkoutUrl: row.checkout_url
            ? String(row.checkout_url)
            : row.audience === 'b2b'
              ? this.env.CODEJOBS_B2B_URL
              : this.env.CODEJOBS_PLANS_URL,
          active: true,
        }));
        return { available: true, plans };
      }

      return {
        available: false,
        plans: [],
        error: error?.message ?? 'Consulte os planos atualizados diretamente no site oficial da Codejobs.',
      };
    } catch (err) {
      return {
        available: false,
        plans: [],
        error: err instanceof Error ? err.message : 'Supabase plans query error',
      };
    }
  }

  public async checkSubscriptionStatus(): Promise<{
    available: boolean;
    subscription: SubscriptionStatusResult;
    error?: string;
  }> {
    // Sem integração direta com Stripe no agente: toda consulta financeira e
    // pagamento ocorre diretamente na área oficial do site da Codejobs.
    return {
      available: false,
      error: 'Pagamentos e assinaturas devem ser consultados e realizados diretamente no site oficial da Codejobs.',
      subscription: {
        found: false,
        status: 'unavailable',
        planName: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        managePortalUrl: this.env.CODEJOBS_PLANS_URL,
        sourceVerified: false,
      },
    };
  }

  public async registerB2BLead(lead: B2BLeadInput): Promise<B2BLeadRecord> {
    if (!lead.consentGranted) {
      throw new Error('Consentimento explícito do responsável é obrigatório para registrar leads B2B.');
    }

    const { data, error } = await this.supabase
      .from('b2b_leads')
      .insert({
        conversation_id: lead.conversationId,
        company_name: lead.companyName,
        company_segment: lead.companySegment ?? null,
        team_size: lead.teamSize ?? null,
        vacancies_count: lead.vacanciesCount ?? null,
        roles_and_stack: lead.rolesAndStack,
        seniority: lead.seniority ?? null,
        location_and_modality: lead.locationAndModality ?? null,
        contract_type: lead.contractType ?? null,
        urgency: lead.urgency ?? null,
        contact_name: lead.contactName,
        contact_email: lead.contactEmail ?? null,
        contact_phone: lead.contactPhone ?? null,
        consent_granted: true,
      })
      .select('id, created_at')
      .single();

    if (error || !data) {
      throw new Error(`Falha ao salvar lead B2B: ${error?.message ?? 'erro desconhecido'}`);
    }

    return {
      ...lead,
      id: String(data.id),
      createdAt: String(data.created_at),
    };
  }

  public async createHandoffTicket(ticket: HandoffTicketInput): Promise<HandoffTicketRecord> {
    const { data, error } = await this.supabase
      .from('handoff_tickets')
      .insert({
        conversation_id: ticket.conversationId,
        segment: ticket.segment,
        department: ticket.department,
        urgency: ticket.urgency,
        user_name: ticket.userName ?? null,
        user_email: ticket.userEmail ?? null,
        account_identifier: ticket.accountIdentifier ?? null,
        contact_reason: ticket.contactReason,
        conversation_summary: ticket.conversationSummary,
        attempted_solution: ticket.attemptedSolution,
      })
      .select('id, created_at')
      .single();

    if (error || !data) {
      throw new Error(`Falha ao criar ticket de escalonamento: ${error?.message ?? 'erro desconhecido'}`);
    }

    return {
      ...ticket,
      id: String(data.id),
      createdAt: String(data.created_at),
    };
  }

  public async getOrCreateConversation(waUserId: string): Promise<ConversationState> {
    const { data: existing } = await this.supabase
      .from('conversations')
      .select('*')
      .eq('wa_user_id', waUserId)
      .in('status', ['active', 'handed_off'])
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing) {
      const { data: msgs } = await this.supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', existing.id)
        .order('created_at', { ascending: true })
        .limit(30);

      return {
        id: String(existing.id),
        waUserId: String(existing.wa_user_id),
        segment: existing.segment,
        language: existing.language,
        status: existing.status,
        funnelStage: String(existing.funnel_stage),
        linkedUserId: existing.linked_user_id ?? undefined,
        qualificationData: (existing.qualification_data as Record<string, unknown>) ?? {},
        messages: (msgs ?? []).map((m: Record<string, unknown>) => ({
          id: String(m.id),
          externalMessageId: m.external_message_id ? String(m.external_message_id) : undefined,
          role: m.role as ConversationMessage['role'],
          content: String(m.content),
          toolName: m.tool_name ? String(m.tool_name) : undefined,
          latencyMs: typeof m.latency_ms === 'number' ? m.latency_ms : undefined,
          redactedSensitiveData: Boolean(m.redacted_sensitive_data),
          createdAt: String(m.created_at),
        })),
        createdAt: String(existing.created_at),
        updatedAt: String(existing.updated_at),
      };
    }

    const { data: created, error } = await this.supabase
      .from('conversations')
      .insert({
        wa_user_id: waUserId,
        wa_phone_hash: this.hashPhone(waUserId),
        segment: 'unknown',
        language: 'pt',
        status: 'active',
        funnel_stage: 'attraction',
      })
      .select('*')
      .single();

    if (error || !created) {
      throw new Error(`Erro ao criar conversa no Supabase: ${error?.message ?? 'desconhecido'}`);
    }

    return {
      id: String(created.id),
      waUserId: String(created.wa_user_id),
      segment: created.segment,
      language: created.language,
      status: created.status,
      funnelStage: String(created.funnel_stage),
      qualificationData: {},
      messages: [],
      createdAt: String(created.created_at),
      updatedAt: String(created.updated_at),
    };
  }

  public async hasProcessedExternalMessage(externalMessageId: string): Promise<boolean> {
    const { data } = await this.supabase
      .from('messages')
      .select('id')
      .eq('external_message_id', externalMessageId)
      .limit(1)
      .maybeSingle();
    return Boolean(data);
  }

  public async appendMessage(conversationId: string, message: ConversationMessage): Promise<void> {
    await this.supabase.from('messages').insert({
      conversation_id: conversationId,
      external_message_id: message.externalMessageId ?? null,
      role: message.role,
      content: message.content,
      tool_name: message.toolName ?? null,
      tool_payload: message.toolPayload ?? null,
      latency_ms: message.latencyMs ?? null,
      redacted_sensitive_data: Boolean(message.redactedSensitiveData),
    });
  }

  public async updateConversation(
    conversationId: string,
    patch: Partial<
      Pick<
        ConversationState,
        'segment' | 'language' | 'status' | 'funnelStage' | 'linkedUserId' | 'authorizedAccountEmail' | 'qualificationData'
      >
    >
  ): Promise<void> {
    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.segment !== undefined) updatePayload.segment = patch.segment;
    if (patch.language !== undefined) updatePayload.language = patch.language;
    if (patch.status !== undefined) updatePayload.status = patch.status;
    if (patch.funnelStage !== undefined) updatePayload.funnel_stage = patch.funnelStage;
    if (patch.linkedUserId !== undefined) updatePayload.linked_user_id = patch.linkedUserId;
    if (patch.qualificationData !== undefined) {
      updatePayload.qualification_data = patch.qualificationData;
    }

    await this.supabase.from('conversations').update(updatePayload).eq('id', conversationId);
  }

  public async recordKpiEvent(event: KpiEventInput): Promise<void> {
    await this.supabase.from('kpi_events').insert({
      conversation_id: event.conversationId,
      segment: event.segment,
      event_type: event.eventType,
      latency_ms: event.latencyMs ?? null,
      metadata: event.metadata ?? {},
    });
  }

  public async getKpiSummaryBySegment(): Promise<KpiSegmentSummary[]> {
    const { data, error } = await this.supabase.from('kpi_summary_by_segment').select('*');
    if (error || !data) return [];

    return data.map((row: Record<string, unknown>) => ({
      segment: row.segment as KpiSegmentSummary['segment'],
      conversationsStarted: Number(row.conversations_started ?? 0),
      conversationsCompleted: Number(row.conversations_completed ?? 0),
      avgResponseLatencyMs: Number(row.avg_response_latency_ms ?? 0),
      jobSearches: Number(row.job_searches ?? 0),
      jobRecommendations: Number(row.job_recommendations ?? 0),
      b2cPlansViewed: Number(row.b2c_plans_viewed ?? 0),
      b2cCheckoutRedirects: Number(row.b2c_checkout_redirects ?? 0),
      b2bLeadsQualified: Number(row.b2b_leads_qualified ?? 0),
      humanHandoffs: Number(row.human_handoffs ?? 0),
      securityRedactions: Number(row.security_redactions ?? 0),
    }));
  }
}
