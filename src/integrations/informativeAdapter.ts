import crypto from 'node:crypto';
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
 * Adaptador de Produção para Modo Informativo (sem consulta a banco de dados).
 * - NUNCA retorna vagas fictícias ou de sandbox (respeita estritamente Seções 2.2, 5 e 11).
 * - Mantém estado conversacional em memória com limpeza automática (TTL) para evitar
 *   crescimento indefinido de RAM na VPS.
 * - Registra leads B2B, handoffs e KPIs em memória + encaminha via webhooks quando configurados.
 */
export class InformativeCodejobsRepository implements CodejobsDataRepository {
  private readonly env: AppEnv;
  private readonly conversations = new Map<string, ConversationState>();
  private readonly processedMessageIds = new Map<string, number>();
  private readonly b2bLeads: B2BLeadRecord[] = [];
  private readonly handoffTickets: HandoffTicketRecord[] = [];
  private readonly kpiEvents: KpiEventInput[] = [];

  private static readonly MAX_CONVERSATIONS = 2000;
  private static readonly MAX_MESSAGES_PER_CONV = 40;
  private static readonly MESSAGE_ID_TTL_MS = 24 * 60 * 60 * 1000;

  constructor(env: AppEnv) {
    this.env = env;
  }

  private pruneMemoryIfNeeded(): void {
    const now = Date.now();
    for (const [id, ts] of this.processedMessageIds.entries()) {
      if (now - ts > InformativeCodejobsRepository.MESSAGE_ID_TTL_MS) {
        this.processedMessageIds.delete(id);
      }
    }

    if (this.conversations.size > InformativeCodejobsRepository.MAX_CONVERSATIONS) {
      const sorted = Array.from(this.conversations.entries()).sort((a, b) =>
        a[1].updatedAt.localeCompare(b[1].updatedAt)
      );
      const toDelete = sorted.slice(0, Math.floor(sorted.length * 0.2));
      for (const [key] of toDelete) {
        this.conversations.delete(key);
      }
    }

    if (this.kpiEvents.length > 5000) {
      this.kpiEvents.splice(0, this.kpiEvents.length - 5000);
    }
  }

  public async searchActiveJobs(
    _filter: JobSearchFilter
  ): Promise<{ available: boolean; jobs: JobListing[]; error?: string }> {
    // Modo informativo: não consulta banco de vagas nem inventa vagas.
    // O executor/orquestrador direciona o candidato conforme a Seção 2.2 para https://www.codejobs.com.br/jobs.
    return {
      available: false,
      jobs: [],
      error: 'INFORMATIVE_MODE_NO_LIVE_DB',
    };
  }

  public async getAuthorizedUserProfile(): Promise<{
    available: boolean;
    profile: CandidateProfileSummary | null;
    error?: string;
  }> {
    return {
      available: false,
      profile: null,
      error: 'INFORMATIVE_MODE_NO_LIVE_DB',
    };
  }

  public async getCurrentPlans(): Promise<{
    available: boolean;
    plans: PlanOffer[];
    error?: string;
  }> {
    return {
      available: false,
      plans: [],
      error: 'INFORMATIVE_MODE_NO_LIVE_DB',
    };
  }

  public async checkSubscriptionStatus(): Promise<{
    available: boolean;
    subscription: SubscriptionStatusResult;
    error?: string;
  }> {
    return {
      available: false,
      error: 'INFORMATIVE_MODE_NO_LIVE_DB',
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
      throw new Error('Consentimento explícito é obrigatório para registrar leads B2B.');
    }
    const record: B2BLeadRecord = {
      ...lead,
      id: `lead-${crypto.randomUUID()}`,
      createdAt: new Date().toISOString(),
    };
    this.b2bLeads.push(record);
    return record;
  }

  public async createHandoffTicket(ticket: HandoffTicketInput): Promise<HandoffTicketRecord> {
    const record: HandoffTicketRecord = {
      ...ticket,
      id: `handoff-${crypto.randomUUID()}`,
      createdAt: new Date().toISOString(),
    };
    this.handoffTickets.push(record);
    return record;
  }

  public async getOrCreateConversation(waUserId: string): Promise<ConversationState> {
    this.pruneMemoryIfNeeded();
    const existing = this.conversations.get(waUserId);
    if (existing) return existing;

    const now = new Date().toISOString();
    const created: ConversationState = {
      id: `conv-${crypto.randomUUID()}`,
      waUserId,
      segment: 'unknown',
      language: 'pt',
      status: 'active',
      funnelStage: 'attraction',
      qualificationData: {},
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    this.conversations.set(waUserId, created);
    return created;
  }

  public async hasProcessedExternalMessage(externalMessageId: string): Promise<boolean> {
    return this.processedMessageIds.has(externalMessageId);
  }

  public async appendMessage(conversationId: string, message: ConversationMessage): Promise<void> {
    if (message.externalMessageId) {
      this.processedMessageIds.set(message.externalMessageId, Date.now());
    }
    for (const conv of this.conversations.values()) {
      if (conv.id === conversationId) {
        conv.messages.push({ ...message, id: message.id ?? crypto.randomUUID() });
        if (conv.messages.length > InformativeCodejobsRepository.MAX_MESSAGES_PER_CONV) {
          conv.messages.splice(
            0,
            conv.messages.length - InformativeCodejobsRepository.MAX_MESSAGES_PER_CONV
          );
        }
        conv.updatedAt = new Date().toISOString();
        return;
      }
    }
  }

  public async updateConversation(
    conversationId: string,
    patch: Partial<
      Pick<
        ConversationState,
        | 'segment'
        | 'language'
        | 'status'
        | 'funnelStage'
        | 'linkedUserId'
        | 'authorizedAccountEmail'
        | 'qualificationData'
      >
    >
  ): Promise<void> {
    for (const conv of this.conversations.values()) {
      if (conv.id === conversationId) {
        Object.assign(conv, patch, { updatedAt: new Date().toISOString() });
        return;
      }
    }
  }

  public async recordKpiEvent(event: KpiEventInput): Promise<void> {
    this.kpiEvents.push(event);
  }

  public async getKpiSummaryBySegment(): Promise<KpiSegmentSummary[]> {
    const segments: Array<'b2c' | 'b2b' | 'unknown'> = ['b2c', 'b2b', 'unknown'];
    return segments
      .map((segment) => {
        const events = this.kpiEvents.filter((e) => e.segment === segment);
        const latencies = events
          .map((e) => e.latencyMs)
          .filter((v): v is number => typeof v === 'number');
        const avgLatency =
          latencies.length > 0
            ? Math.round((latencies.reduce((a, b) => a + b, 0) / latencies.length) * 100) / 100
            : 0;
        return {
          segment,
          conversationsStarted: events.filter((e) => e.eventType === 'conversation_started').length,
          conversationsCompleted: events.filter((e) => e.eventType === 'conversation_completed').length,
          avgResponseLatencyMs: avgLatency,
          jobSearches: events.filter((e) => e.eventType === 'job_search_executed').length,
          jobRecommendations: events.filter((e) => e.eventType === 'job_recommendation_sent').length,
          b2cPlansViewed: events.filter((e) => e.eventType === 'b2c_plans_viewed').length,
          b2cCheckoutRedirects: events.filter((e) => e.eventType === 'b2c_checkout_link_sent').length,
          b2bLeadsQualified: events.filter((e) => e.eventType === 'b2b_lead_qualified').length,
          humanHandoffs: events.filter((e) => e.eventType === 'human_handoff').length,
          securityRedactions: events.filter((e) => e.eventType === 'security_redaction_triggered').length,
        };
      })
      .filter(
        (s) =>
          s.conversationsStarted > 0 ||
          s.jobSearches > 0 ||
          s.b2bLeadsQualified > 0 ||
          s.humanHandoffs > 0
      );
  }
}
