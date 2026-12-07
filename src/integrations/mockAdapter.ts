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

export interface MockRepositoryOptions {
  jobsSourceAvailable?: boolean;
  plansSourceAvailable?: boolean;
  stripeSourceAvailable?: boolean;
  jobs?: JobListing[];
  plans?: PlanOffer[];
}

/**
 * Adaptador de Sandbox em memória para desenvolvimento local e suíte de testes
 * do Checklist Pré-Lançamento (Seção 15).
 * Em produção, utilize DATA_ADAPTER_MODE=production (SupabaseCodejobsRepository).
 */
export class MockCodejobsRepository implements CodejobsDataRepository {
  private readonly env: AppEnv;
  private readonly conversations = new Map<string, ConversationState>();
  private readonly processedMessageIds = new Set<string>();
  public readonly b2bLeads: B2BLeadRecord[] = [];
  public readonly handoffTickets: HandoffTicketRecord[] = [];
  public readonly kpiEvents: KpiEventInput[] = [];
  public readonly coreMutationsAttempted: string[] = [];

  private jobsSourceAvailable: boolean;
  private plansSourceAvailable: boolean;
  private stripeSourceAvailable: boolean;
  private jobs: JobListing[];
  private plans: PlanOffer[];
  private readonly profiles = new Map<string, CandidateProfileSummary>();
  private readonly subscriptions = new Map<string, SubscriptionStatusResult>();

  constructor(env: AppEnv, options: MockRepositoryOptions = {}) {
    this.env = env;
    this.jobsSourceAvailable = options.jobsSourceAvailable ?? true;
    this.plansSourceAvailable = options.plansSourceAvailable ?? true;
    this.stripeSourceAvailable = options.stripeSourceAvailable ?? true;

    this.jobs = options.jobs ?? [
      {
        id: 'job-jr-react-01',
        title: 'Junior Frontend Developer (React)',
        companyName: 'TechNova Labs (Sandbox)',
        description: 'Desenvolvimento de interfaces web modernas com React e TypeScript.',
        requirements: ['React', 'JavaScript', 'TypeScript', 'Git'],
        technologies: ['React', 'TypeScript', 'JavaScript'],
        seniority: 'Junior',
        location: 'Brasil',
        modality: 'remote',
        contractType: 'CLT',
        salaryMin: null, // Propositalmente ausente para validar regra da Seção 5.3 / 11
        salaryMax: null,
        salaryCurrency: null,
        salaryPeriod: null,
        acceptsBrazil: true,
        englishLevel: 'Básico / Leitura técnica',
        applicationUrl: `${env.CODEJOBS_JOBS_URL}?job=job-jr-react-01`,
        applicationDeadline: null,
        status: 'active',
      },
      {
        id: 'job-mid-node-02',
        title: 'Mid-level Backend Engineer (Node.js & TypeScript)',
        companyName: 'CloudScale US (Sandbox)',
        description: 'Construção de APIs escaláveis em Node.js, TypeScript e PostgreSQL.',
        requirements: ['Node.js', 'TypeScript', 'PostgreSQL', 'REST APIs', 'Inglês intermediário+'],
        technologies: ['Node.js', 'TypeScript', 'PostgreSQL', 'AWS'],
        seniority: 'Mid-level',
        location: 'United States (Remote LATAM)',
        modality: 'remote',
        contractType: 'International Contractor',
        salaryMin: 4500,
        salaryMax: 6000,
        salaryCurrency: 'USD',
        salaryPeriod: 'monthly',
        acceptsBrazil: true,
        englishLevel: 'Intermediário / Avançado',
        applicationUrl: `${env.CODEJOBS_JOBS_URL}?job=job-mid-node-02`,
        applicationDeadline: null,
        status: 'active',
      },
      {
        id: 'job-sr-java-03',
        title: 'Senior Backend Engineer (Java / Spring Boot / AWS)',
        companyName: 'FinCore Global (Sandbox)',
        description: 'Arquitetura distribuída de alta disponibilidade em Java, Spring Boot e AWS.',
        requirements: ['Java', 'Spring Boot', 'AWS', 'PostgreSQL', 'Microservices'],
        technologies: ['Java', 'Spring Boot', 'AWS', 'PostgreSQL'],
        seniority: 'Senior',
        location: 'United States (Remote)',
        modality: 'remote',
        contractType: 'International Contractor',
        salaryMin: 7000,
        salaryMax: 9500,
        salaryCurrency: 'USD',
        salaryPeriod: 'monthly',
        acceptsBrazil: true,
        englishLevel: 'Avançado',
        applicationUrl: `${env.CODEJOBS_JOBS_URL}?job=job-sr-java-03`,
        applicationDeadline: null,
        status: 'active',
      },
      {
        id: 'job-sr-python-unconfirmed-04',
        title: 'Senior AI & Python Engineer',
        companyName: 'DataPulse Inc (Sandbox)',
        description: 'Desenvolvimento de pipelines de IA e LLMs com Python.',
        requirements: ['Python', 'LLMs', 'FastAPI'],
        technologies: ['Python', 'AI', 'LLMs'],
        seniority: 'Senior',
        location: 'United States',
        modality: 'remote',
        contractType: null,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        salaryPeriod: null,
        acceptsBrazil: null, // Propositalmente null para validar que o agente NÃO afirma que aceita brasileiros
        englishLevel: null,
        applicationUrl: `${env.CODEJOBS_JOBS_URL}?job=job-sr-python-unconfirmed-04`,
        applicationDeadline: null,
        status: 'active',
      },
      {
        id: 'job-closed-05',
        title: 'Closed Legacy Role (MUST NEVER BE RETURNED)',
        companyName: 'Inactive Corp',
        description: 'Vaga encerrada.',
        requirements: ['React'],
        technologies: ['React'],
        seniority: 'Senior',
        location: 'Remote',
        modality: 'remote',
        contractType: 'PJ',
        salaryMin: 5000,
        salaryMax: 7000,
        salaryCurrency: 'USD',
        salaryPeriod: 'monthly',
        acceptsBrazil: true,
        englishLevel: 'Fluent',
        applicationUrl: `${env.CODEJOBS_JOBS_URL}?job=job-closed-05`,
        applicationDeadline: null,
        status: 'closed',
      },
    ];

    this.plans = options.plans ?? [
      {
        id: 'plan-b2c-official-sandbox',
        name: 'Assinatura Codejobs (Desenvolvedores)',
        audience: 'b2c',
        priceAmount: 2.99,
        currency: 'USD',
        interval: 'subscription',
        benefits: [
          'Acesso às vagas de tecnologia e oportunidades internacionais na plataforma Codejobs',
          'Entrevistas simuladas em inglês (recurso exclusivo do plano pago)',
          'Perfil profissional e visibilidade para empresas e recrutadores',
          'Conexão com comunidades de desenvolvedores e compartilhamento de projetos',
        ],
        checkoutUrl: env.CODEJOBS_PLANS_URL,
        active: true,
      },
      {
        id: 'plan-b2b-official-sandbox',
        name: 'Solução Empresarial Codejobs B2B',
        audience: 'b2b',
        priceAmount: null,
        currency: null,
        interval: 'custom',
        benefits: [
          'Ambiente empresarial dedicado para divulgação de vagas de tecnologia',
          'Recursos de busca e conexão com desenvolvedores conforme plano contratado',
        ],
        checkoutUrl: env.CODEJOBS_B2B_URL,
        active: true,
      },
    ];

    this.profiles.set('dev@codejobs.test', {
      userId: 'usr-sandbox-001',
      displayName: 'Ana Desenvolvedora',
      headline: 'Backend Developer | Node.js',
      seniority: 'Mid-level',
      technologies: ['Node.js', 'TypeScript', 'PostgreSQL'],
      languages: ['Português', 'Inglês intermediário'],
      hasPortfolioUrl: false,
      hasGithubUrl: true,
      hasResume: false,
      missingSections: ['Portfólio ou projetos', 'Currículo atualizado'],
      completionPercent: 67,
    });

    this.subscriptions.set('dev@codejobs.test', {
      found: true,
      status: 'active',
      planName: 'Assinatura Codejobs (Sandbox)',
      currentPeriodEnd: '2027-01-07T00:00:00.000Z',
      cancelAtPeriodEnd: false,
      managePortalUrl: env.CODEJOBS_PLANS_URL,
      sourceVerified: true,
    });
  }

  public setAvailability(flags: { jobs?: boolean; plans?: boolean; stripe?: boolean }): void {
    if (flags.jobs !== undefined) this.jobsSourceAvailable = flags.jobs;
    if (flags.plans !== undefined) this.plansSourceAvailable = flags.plans;
    if (flags.stripe !== undefined) this.stripeSourceAvailable = flags.stripe;
  }

  public async searchActiveJobs(
    filter: JobSearchFilter
  ): Promise<{ available: boolean; jobs: JobListing[]; error?: string }> {
    if (!this.jobsSourceAvailable) {
      return {
        available: false,
        jobs: [],
        error: 'Fonte oficial de vagas temporariamente indisponível.',
      };
    }

    const activeOnly = this.jobs.filter((job) => job.status === 'active');

    const matched = activeOnly.filter((job) => {
      if (filter.seniority && job.seniority) {
        if (!job.seniority.toLowerCase().includes(filter.seniority.toLowerCase())) return false;
      }
      if (filter.modality && job.modality) {
        if (job.modality.toLowerCase() !== filter.modality.toLowerCase()) return false;
      }
      if (filter.acceptsBrazilOnly && job.acceptsBrazil !== true) {
        return false;
      }
      if (filter.currency && job.salaryCurrency) {
        if (job.salaryCurrency.toLowerCase() !== filter.currency.toLowerCase()) return false;
      } else if (filter.currency && !job.salaryCurrency) {
        return false;
      }
      if (filter.technologies && filter.technologies.length > 0) {
        const haystack = `${job.title} ${job.technologies.join(' ')} ${job.requirements.join(' ')}`.toLowerCase();
        const hasTech = filter.technologies.some((t) => haystack.includes(t.toLowerCase()));
        if (!hasTech) return false;
      }
      if (filter.query) {
        const q = filter.query.toLowerCase();
        const haystack =
          `${job.title} ${job.description ?? ''} ${job.technologies.join(' ')} ${job.location ?? ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return {
      available: true,
      jobs: matched.slice(0, filter.limit ?? 5),
    };
  }

  public async getAuthorizedUserProfile(params: {
    userId?: string;
    verifiedEmail?: string;
  }): Promise<{ available: boolean; profile: CandidateProfileSummary | null; error?: string }> {
    if (params.verifiedEmail) {
      const profile = this.profiles.get(params.verifiedEmail.trim().toLowerCase()) ?? null;
      return { available: true, profile };
    }
    if (params.userId) {
      for (const p of this.profiles.values()) {
        if (p.userId === params.userId) return { available: true, profile: p };
      }
    }
    return { available: true, profile: null };
  }

  public async getCurrentPlans(
    audience: 'b2c' | 'b2b' | 'all'
  ): Promise<{ available: boolean; plans: PlanOffer[]; error?: string }> {
    if (!this.plansSourceAvailable) {
      return {
        available: false,
        plans: [],
        error: 'Fonte oficial de planos temporariamente indisponível.',
      };
    }
    const filtered = this.plans.filter(
      (p) => p.active && (audience === 'all' || p.audience === audience)
    );
    return { available: true, plans: filtered };
  }

  public async checkSubscriptionStatus(params: {
    verifiedEmail?: string;
    stripeCustomerId?: string;
  }): Promise<{ available: boolean; subscription: SubscriptionStatusResult; error?: string }> {
    if (!this.stripeSourceAvailable) {
      return {
        available: false,
        error: 'Integração Stripe temporariamente indisponível.',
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

    const email = params.verifiedEmail?.trim().toLowerCase();
    const existing = email ? this.subscriptions.get(email) : undefined;
    if (existing) {
      return { available: true, subscription: existing };
    }

    return {
      available: true,
      subscription: {
        found: false,
        status: 'none',
        planName: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        managePortalUrl: this.env.CODEJOBS_PLANS_URL,
        sourceVerified: true,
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
      this.processedMessageIds.add(message.externalMessageId);
    }
    for (const conv of this.conversations.values()) {
      if (conv.id === conversationId) {
        conv.messages.push({ ...message, id: message.id ?? crypto.randomUUID() });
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
        'segment' | 'language' | 'status' | 'funnelStage' | 'linkedUserId' | 'authorizedAccountEmail' | 'qualificationData'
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
      .filter((s) => s.conversationsStarted > 0 || s.jobSearches > 0 || s.b2bLeadsQualified > 0 || s.humanHandoffs > 0);
  }
}
