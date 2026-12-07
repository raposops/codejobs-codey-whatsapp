import type { CustomerSegment, SupportedLanguage } from '../agent/systemPrompt.js';

export interface JobListing {
  id: string;
  title: string;
  companyName: string | null;
  description: string | null;
  requirements: string[];
  technologies: string[];
  seniority: 'Junior' | 'Mid-level' | 'Senior' | 'Lead' | string | null;
  location: string | null;
  modality: 'remote' | 'hybrid' | 'onsite' | string | null;
  contractType: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  salaryPeriod: 'monthly' | 'yearly' | 'hourly' | string | null;
  acceptsBrazil: boolean | null;
  englishLevel: string | null;
  applicationUrl: string;
  applicationDeadline: string | null;
  status: 'active' | 'closed' | 'paused';
}

export interface JobSearchFilter {
  query?: string;
  technologies?: string[];
  seniority?: string;
  modality?: 'remote' | 'hybrid' | 'onsite';
  location?: string;
  acceptsBrazilOnly?: boolean;
  currency?: string;
  limit?: number;
}

export interface CandidateProfileSummary {
  userId: string;
  displayName: string | null;
  headline: string | null;
  seniority: string | null;
  technologies: string[];
  languages: string[];
  hasPortfolioUrl: boolean;
  hasGithubUrl: boolean;
  hasResume: boolean;
  missingSections: string[];
  completionPercent: number;
}

export interface PlanOffer {
  id: string;
  name: string;
  audience: 'b2c' | 'b2b';
  priceAmount: number | null;
  currency: string | null;
  interval: 'month' | 'year' | 'one_time' | 'custom' | string | null;
  benefits: string[];
  checkoutUrl: string;
  active: boolean;
}

export interface SubscriptionStatusResult {
  found: boolean;
  status: 'active' | 'trialing' | 'past_due' | 'canceled' | 'incomplete' | 'none' | 'unavailable';
  planName: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  managePortalUrl: string;
  sourceVerified: boolean;
}

export interface B2BLeadInput {
  conversationId: string;
  companyName: string;
  companySegment?: string;
  teamSize?: string;
  vacanciesCount?: number;
  rolesAndStack: string;
  seniority?: string;
  locationAndModality?: string;
  contractType?: string;
  urgency?: string;
  contactName: string;
  contactEmail?: string;
  contactPhone?: string;
  consentGranted: boolean;
}

export interface B2BLeadRecord extends B2BLeadInput {
  id: string;
  createdAt: string;
}

export type HandoffDepartment =
  | 'support'
  | 'billing'
  | 'b2b_sales'
  | 'privacy'
  | 'technical'
  | 'recruitment';

export type HandoffUrgency = 'low' | 'medium' | 'high' | 'critical';

export interface HandoffTicketInput {
  conversationId: string;
  segment: CustomerSegment;
  department: HandoffDepartment;
  urgency: HandoffUrgency;
  userName?: string;
  userEmail?: string;
  accountIdentifier?: string;
  contactReason: string;
  conversationSummary: string;
  attemptedSolution: string;
}

export interface HandoffTicketRecord extends HandoffTicketInput {
  id: string;
  createdAt: string;
}

export interface ConversationMessage {
  id?: string;
  externalMessageId?: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  toolName?: string;
  toolPayload?: Record<string, unknown>;
  latencyMs?: number;
  redactedSensitiveData?: boolean;
  createdAt: string;
}

export interface ConversationState {
  id: string;
  waUserId: string;
  segment: CustomerSegment;
  language: SupportedLanguage;
  status: 'active' | 'handed_off' | 'closed';
  funnelStage: string;
  linkedUserId?: string;
  authorizedAccountEmail?: string;
  qualificationData: Record<string, unknown>;
  messages: ConversationMessage[];
  createdAt: string;
  updatedAt: string;
}

export type KpiEventType =
  | 'conversation_started'
  | 'conversation_completed'
  | 'registration_link_sent'
  | 'profile_completed_guidance'
  | 'job_search_executed'
  | 'job_recommendation_sent'
  | 'b2c_plans_viewed'
  | 'b2c_checkout_link_sent'
  | 'b2b_lead_qualified'
  | 'human_handoff'
  | 'security_redaction_triggered'
  | 'csat_recorded';

export interface KpiEventInput {
  conversationId: string;
  segment: CustomerSegment;
  eventType: KpiEventType;
  latencyMs?: number;
  metadata?: Record<string, unknown>;
}

export interface KpiSegmentSummary {
  segment: CustomerSegment;
  conversationsStarted: number;
  conversationsCompleted: number;
  avgResponseLatencyMs: number;
  jobSearches: number;
  jobRecommendations: number;
  b2cPlansViewed: number;
  b2cCheckoutRedirects: number;
  b2bLeadsQualified: number;
  humanHandoffs: number;
  securityRedactions: number;
}

export interface CodejobsDataRepository {
  /** Consulta SOMENTE LEITURA de vagas ativas e autorizadas para exibição (Seção 5) */
  searchActiveJobs(filter: JobSearchFilter): Promise<{ available: boolean; jobs: JobListing[]; error?: string }>;

  /** Consulta SOMENTE LEITURA do perfil do próprio usuário autenticado/autorizado (Seção 10) */
  getAuthorizedUserProfile(params: {
    userId?: string;
    verifiedEmail?: string;
  }): Promise<{ available: boolean; profile: CandidateProfileSummary | null; error?: string }>;

  /** Consulta SOMENTE LEITURA de planos e benefícios oficiais atuais (Seção 6.3 / 7.3) */
  getCurrentPlans(audience: 'b2c' | 'b2b' | 'all'): Promise<{ available: boolean; plans: PlanOffer[]; error?: string }>;

  /** Consulta SOMENTE LEITURA de status de assinatura (ou direcionamento ao site oficial da Codejobs) */
  checkSubscriptionStatus(params: {
    verifiedEmail?: string;
  }): Promise<{ available: boolean; subscription: SubscriptionStatusResult; error?: string }>;

  /** Escrita ADITIVA isolada no schema codey_agent para leads B2B com consentimento (Seção 7.2 / 10) */
  registerB2BLead(lead: B2BLeadInput): Promise<B2BLeadRecord>;

  /** Escrita ADITIVA isolada no schema codey_agent para escalonamento humano (Seção 12) */
  createHandoffTicket(ticket: HandoffTicketInput): Promise<HandoffTicketRecord>;

  /** Gestão de conversas (schema isolado codey_agent) */
  getOrCreateConversation(waUserId: string): Promise<ConversationState>;
  hasProcessedExternalMessage(externalMessageId: string): Promise<boolean>;
  appendMessage(conversationId: string, message: ConversationMessage): Promise<void>;
  updateConversation(
    conversationId: string,
    patch: Partial<
      Pick<
        ConversationState,
        'segment' | 'language' | 'status' | 'funnelStage' | 'linkedUserId' | 'authorizedAccountEmail' | 'qualificationData'
      >
    >
  ): Promise<void>;

  /** Telemetria KPI separada B2C vs B2B (Seção 13) */
  recordKpiEvent(event: KpiEventInput): Promise<void>;
  getKpiSummaryBySegment(): Promise<KpiSegmentSummary[]>;
}
