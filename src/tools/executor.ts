import { z } from 'zod';
import { searchKnowledgeBase } from '../agent/knowledgeBase.js';
import {
  HANDOFF_MESSAGE_EN,
  HANDOFF_MESSAGE_PT,
  MISSING_JOB_INFO_EN,
  MISSING_JOB_INFO_PT,
} from '../agent/systemPrompt.js';
import type { AppEnv } from '../config/env.js';
import type {
  CodejobsDataRepository,
  ConversationState,
  JobListing,
} from '../integrations/repositories.js';

const searchJobsSchema = z.object({
  query: z.string().optional(),
  technologies: z.array(z.string()).optional(),
  seniority: z.string().optional(),
  modality: z.enum(['remote', 'hybrid', 'onsite']).optional(),
  location: z.string().optional(),
  acceptsBrazilOnly: z.boolean().optional(),
  currency: z.string().optional(),
  limit: z.number().int().min(1).max(5).optional(),
});

const recommendJobsSchema = z.object({
  technologies: z.array(z.string()).min(1),
  seniority: z.string().optional(),
  modality: z.enum(['remote', 'hybrid', 'onsite']).optional(),
  wantsInternational: z.boolean().optional(),
  englishLevel: z.string().optional(),
});

const getUserProfileSchema = z.object({
  verifiedEmail: z.string().email().optional(),
});

const getPlansSchema = z.object({
  audience: z.enum(['b2c', 'b2b', 'all']).default('b2c'),
});

const checkSubscriptionSchema = z.object({
  verifiedEmail: z.string().email().optional(),
});

const registerB2BLeadSchema = z.object({
  companyName: z.string().min(2),
  companySegment: z.string().optional(),
  teamSize: z.string().optional(),
  vacanciesCount: z.number().int().min(0).optional(),
  rolesAndStack: z.string().min(2),
  seniority: z.string().optional(),
  locationAndModality: z.string().optional(),
  contractType: z.string().optional(),
  urgency: z.string().optional(),
  contactName: z.string().min(2),
  contactEmail: z.string().email().optional(),
  contactPhone: z.string().optional(),
  consentGranted: z.boolean(),
});

const handoffToHumanSchema = z.object({
  department: z.enum(['support', 'billing', 'b2b_sales', 'privacy', 'technical', 'recruitment']),
  urgency: z.enum(['low', 'medium', 'high', 'critical']),
  userName: z.string().optional(),
  userEmail: z.string().email().optional(),
  accountIdentifier: z.string().optional(),
  contactReason: z.string().min(3),
  conversationSummary: z.string().min(5),
  attemptedSolution: z.string().min(3),
});

const lookupKnowledgeSchema = z.object({
  query: z.string().min(2),
});

function formatJobForToolResponse(job: JobListing, language: 'pt' | 'en') {
  const missingNotice = language === 'en' ? MISSING_JOB_INFO_EN : MISSING_JOB_INFO_PT;
  const missingFields: string[] = [];

  if (job.salaryMin === null && job.salaryMax === null) missingFields.push('salary');
  if (job.salaryCurrency === null) missingFields.push('currency');
  if (job.acceptsBrazil === null) missingFields.push('acceptsBrazil');
  if (job.contractType === null) missingFields.push('contractType');
  if (job.englishLevel === null) missingFields.push('englishLevel');
  if (job.applicationDeadline === null) missingFields.push('applicationDeadline');

  return {
    id: job.id,
    title: job.title,
    companyName: job.companyName,
    seniority: job.seniority,
    modality: job.modality,
    location: job.location,
    technologies: job.technologies,
    requirements: job.requirements,
    contractType: job.contractType,
    salary:
      job.salaryMin !== null || job.salaryMax !== null
        ? {
            min: job.salaryMin,
            max: job.salaryMax,
            currency: job.salaryCurrency,
            period: job.salaryPeriod,
          }
        : null,
    acceptsBrazil: job.acceptsBrazil,
    englishLevel: job.englishLevel,
    applicationDeadline: job.applicationDeadline,
    applicationUrl: job.applicationUrl,
    status: job.status,
    missingFields,
    missingFieldPolicy: missingNotice,
  };
}

export class CodeyToolExecutor {
  private readonly repo: CodejobsDataRepository;
  private readonly env: AppEnv;

  constructor(repo: CodejobsDataRepository, env: AppEnv) {
    this.repo = repo;
    this.env = env;
  }

  private async notifyWebhook(url: string, payload: Record<string, unknown>): Promise<void> {
    if (!url) return;
    try {
      await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.env.HANDOFF_WEBHOOK_SECRET
            ? { 'X-Codey-Secret': this.env.HANDOFF_WEBHOOK_SECRET }
            : {}),
        },
        body: JSON.stringify(payload),
      });
    } catch {
      // Não interrompe o atendimento ao usuário caso o webhook interno falhe; ticket já está salvo no Supabase.
    }
  }

  public async execute(
    toolName: string,
    rawArgs: Record<string, unknown>,
    conversation: ConversationState
  ): Promise<Record<string, unknown>> {
    switch (toolName) {
      case 'search_jobs': {
        const args = searchJobsSchema.parse(rawArgs);
        const result = await this.repo.searchActiveJobs(args);
        await this.repo.recordKpiEvent({
          conversationId: conversation.id,
          segment: conversation.segment === 'unknown' ? 'b2c' : conversation.segment,
          eventType: 'job_search_executed',
          metadata: { filter: args, found: result.jobs.length, available: result.available },
        });

        if (!result.available) {
          if (result.error === 'INFORMATIVE_MODE_NO_LIVE_DB') {
            return {
              ok: true,
              informativeMode: true,
              sourceAvailable: false,
              officialJobsUrl: this.env.CODEJOBS_JOBS_URL,
              section22Guidance:
                conversation.language === 'en'
                  ? `Informative mode (Section 2.2): Do not invent job listings. Guide the user to visit ${this.env.CODEJOBS_JOBS_URL}, search for their specialty/stack, and use the available filters (role, technology, seniority, location, modality, contract type, and salary range when available) to find compatible roles, review requirements, and follow the application instructions in each listing.`
                  : `Modo informativo (Seção 2.2): Não invente vagas nem salários. Oriente o candidato a acessar a área de vagas da Codejobs (${this.env.CODEJOBS_JOBS_URL}), pesquisar sua especialidade e utilizar os filtros disponíveis (cargo, tecnologia, senioridade, localização, modalidade, tipo de contratação e faixa salarial, quando disponíveis), ler os requisitos e seguir as instruções de candidatura de cada anúncio.`,
            };
          }
          return {
            ok: false,
            sourceAvailable: false,
            message:
              conversation.language === 'en'
                ? 'Could not confirm live job listings at the moment because the official jobs source is unavailable. Direct the user to check the official jobs page.'
                : 'Não foi possível confirmar as vagas ativas no momento pois a fonte oficial está indisponível. Oriente o usuário a consultar diretamente a área oficial de vagas.',
            officialJobsUrl: this.env.CODEJOBS_JOBS_URL,
          };
        }

        return {
          ok: true,
          sourceAvailable: true,
          count: result.jobs.length,
          jobs: result.jobs.map((j) => formatJobForToolResponse(j, conversation.language)),
          officialJobsUrl: this.env.CODEJOBS_JOBS_URL,
          strictRule:
            'Apresente apenas os dados retornados acima. Para qualquer campo null ou em missingFields, nunca invente valores nem presuma elegibilidade para brasileiros.',
        };
      }

      case 'recommend_jobs': {
        const args = recommendJobsSchema.parse(rawArgs);
        const result = await this.repo.searchActiveJobs({
          technologies: args.technologies,
          seniority: args.seniority,
          modality: args.modality ?? (args.wantsInternational ? 'remote' : undefined),
          acceptsBrazilOnly: args.wantsInternational ? true : undefined,
          limit: 5,
        });

        await this.repo.recordKpiEvent({
          conversationId: conversation.id,
          segment: 'b2c',
          eventType: 'job_recommendation_sent',
          metadata: {
            seniority: args.seniority,
            technologies: args.technologies,
            matchedCount: result.jobs.length,
          },
        });

        if (!result.available) {
          if (result.error === 'INFORMATIVE_MODE_NO_LIVE_DB') {
            return {
              ok: true,
              informativeMode: true,
              sourceAvailable: false,
              candidateCriteria: args,
              officialJobsUrl: this.env.CODEJOBS_JOBS_URL,
              section22Guidance:
                conversation.language === 'en'
                  ? `Informative mode (Section 2.2): Do not invent specific listings. Guide the candidate to visit ${this.env.CODEJOBS_JOBS_URL} and filter by their stack (${args.technologies.join(', ')}), seniority, location, and modality to find active opportunities and follow the instructions in each listing.`
                  : `Modo informativo (Seção 2.2): Não invente vagas específicas. Oriente o candidato a acessar ${this.env.CODEJOBS_JOBS_URL} e utilizar os filtros disponíveis para sua stack (${args.technologies.join(', ')}), senioridade, localização e modalidade, ler os requisitos e seguir as instruções de candidatura de cada anúncio.`,
            };
          }
          return {
            ok: false,
            sourceAvailable: false,
            message:
              conversation.language === 'en'
                ? 'Could not confirm live job recommendations because the official database is unavailable.'
                : 'Não foi possível confirmar recomendações em tempo real porque a base oficial de vagas está indisponível.',
            officialJobsUrl: this.env.CODEJOBS_JOBS_URL,
          };
        }

        return {
          ok: true,
          sourceAvailable: true,
          candidateCriteria: args,
          recommendations: result.jobs.map((j) => formatJobForToolResponse(j, conversation.language)),
          officialJobsUrl: this.env.CODEJOBS_JOBS_URL,
          profileTip:
            'Oriente completar o perfil profissional (experiência, tecnologias, idiomas e portfólio) sem prometer entrevista ou contratação.',
        };
      }

      case 'get_user_profile': {
        // Seção 7.4 & Seção 11: empresas (B2B) jamais acessam perfis pessoais de candidatos pelo agente
        if (conversation.segment === 'b2b') {
          return {
            ok: false,
            denied: true,
            reason:
              'Acesso negado: o atendimento B2B é separado do B2C e o agente nunca revela ou altera dados pessoais de candidatos a terceiros.',
          };
        }

        const args = getUserProfileSchema.parse(rawArgs);
        const authorizedEmail = conversation.authorizedAccountEmail;

        if (!conversation.linkedUserId && (!authorizedEmail || args.verifiedEmail !== authorizedEmail)) {
          return {
            ok: false,
            requiresAuthorization: true,
            message:
              conversation.language === 'en'
                ? 'For privacy and security, I can only inspect your profile after your account identity is verified. You can review and complete your profile directly in the Codejobs candidates area.'
                : 'Por segurança e privacidade, só posso consultar os dados do seu perfil mediante autorização da sua conta. Você também pode atualizar diretamente na área oficial de candidatos da Codejobs.',
            candidatesUrl: this.env.CODEJOBS_CANDIDATES_URL,
          };
        }

        const result = await this.repo.getAuthorizedUserProfile({
          userId: conversation.linkedUserId,
          verifiedEmail: authorizedEmail,
        });

        if (!result.available) {
          return {
            ok: false,
            sourceAvailable: false,
            message: 'Não foi possível confirmar os dados do perfil no momento.',
            candidatesUrl: this.env.CODEJOBS_CANDIDATES_URL,
          };
        }

        await this.repo.recordKpiEvent({
          conversationId: conversation.id,
          segment: 'b2c',
          eventType: 'profile_completed_guidance',
          metadata: { completionPercent: result.profile?.completionPercent ?? 0 },
        });

        return {
          ok: true,
          profile: result.profile,
          candidatesUrl: this.env.CODEJOBS_CANDIDATES_URL,
        };
      }

      case 'get_plans': {
        const args = getPlansSchema.parse(rawArgs);
        // Garante separação B2C vs B2B caso o segmento já esteja definido
        const effectiveAudience =
          conversation.segment === 'b2b'
            ? 'b2b'
            : conversation.segment === 'b2c' && args.audience === 'all'
              ? 'b2c'
              : args.audience;

        const result = await this.repo.getCurrentPlans(effectiveAudience);

        await this.repo.recordKpiEvent({
          conversationId: conversation.id,
          segment: effectiveAudience === 'b2b' ? 'b2b' : 'b2c',
          eventType: 'b2c_plans_viewed',
          metadata: { audience: effectiveAudience, available: result.available },
        });

        const officialPlansUrl =
          effectiveAudience === 'b2b' ? this.env.CODEJOBS_B2B_URL : this.env.CODEJOBS_PLANS_URL;

        if (!result.available) {
          return {
            ok: false,
            sourceAvailable: false,
            directToWebsiteForFullPlansAndPricing: true,
            message:
              conversation.language === 'en'
                ? `All currently available plans, included benefits, and updated prices can be checked directly on the official Codejobs website (${officialPlansUrl}). Never claim access to jobs is free and never invent plan tiers or prices.`
                : `Para consultar todos os planos existentes, benefícios incluídos e valores atualizados, direcione o usuário diretamente para o site oficial da Codejobs (${officialPlansUrl}). Nunca afirme que o acesso às vagas é gratuito e nunca invente planos ou preços.`,
            officialPlansUrl,
          };
        }

        return {
          ok: true,
          sourceAvailable: true,
          directToWebsiteForFullPlansAndPricing: true,
          officialPlansUrl,
          message:
            conversation.language === 'en'
              ? `Direct the user directly to the official Codejobs website (${officialPlansUrl}) to view all available plans, included features, and up-to-date pricing, and to subscribe there.`
              : `Direcione o usuário diretamente para o site oficial da Codejobs (${officialPlansUrl}) para consultar todos os planos existentes, benefícios incluídos e valores atualizados, e realizar a contratação por lá.`,
          strictRule:
            'Quando o usuário perguntar quais planos existem e os valores, direcione diretamente para o site oficial da Codejobs sem listar tabelas fixas ou inventar valores. Nunca afirme que o acesso às vagas é gratuito.',
        };
      }

      case 'check_subscription': {
        checkSubscriptionSchema.parse(rawArgs);
        // Sem integração direta com Stripe: orienta sempre o usuário a conferir
        // pagamentos e assinaturas diretamente no site oficial da Codejobs, ou
        // acionar o suporte financeiro humano em caso de problema.
        return {
          ok: true,
          directPaymentOnWebsiteOnly: true,
          managePortalUrl: this.env.CODEJOBS_PLANS_URL,
          message:
            conversation.language === 'en'
              ? `Payments and subscription management are handled exclusively on the official Codejobs website (${this.env.CODEJOBS_PLANS_URL}). I cannot confirm payment or cancellation status directly from WhatsApp. If you need further help or noticed a billing issue, I can forward your request to our financial support team.`
              : `Pagamentos, contratações e gerenciamento de assinaturas são feitos exclusivamente no site oficial da Codejobs (${this.env.CODEJOBS_PLANS_URL}). Não confirmo status de pagamento ou cancelamento diretamente pelo WhatsApp. Se precisar de ajuda ou houver algum problema financeiro, posso encaminhar sua solicitação ao suporte financeiro.`,
        };
      }

      case 'register_b2b_lead': {
        const args = registerB2BLeadSchema.parse(rawArgs);
        if (!args.consentGranted) {
          return {
            ok: false,
            consentRequired: true,
            message:
              'O registro do lead empresarial exige consentimento explícito do responsável antes de salvar dados de contato (Seção 7.2 e LGPD).',
          };
        }

        const record = await this.repo.registerB2BLead({
          conversationId: conversation.id,
          ...args,
        });

        await this.repo.updateConversation(conversation.id, {
          segment: 'b2b',
          funnelStage: 'b2b_lead_qualified',
        });
        conversation.segment = 'b2b';
        conversation.funnelStage = 'b2b_lead_qualified';

        await this.repo.recordKpiEvent({
          conversationId: conversation.id,
          segment: 'b2b',
          eventType: 'b2b_lead_qualified',
          metadata: { leadId: record.id, companyName: record.companyName },
        });

        await this.notifyWebhook(this.env.B2B_LEAD_WEBHOOK_URL, {
          type: 'codey_b2b_lead',
          lead: record,
        });

        return {
          ok: true,
          leadId: record.id,
          businessRegistrationUrl: this.env.CODEJOBS_B2B_URL,
          message:
            'Lead B2B registrado com consentimento no schema aditivo. Convide a empresa a iniciar o cadastro empresarial oficial.',
        };
      }

      case 'handoff_to_human': {
        const args = handoffToHumanSchema.parse(rawArgs);
        const ticket = await this.repo.createHandoffTicket({
          conversationId: conversation.id,
          segment: conversation.segment,
          ...args,
        });

        await this.repo.updateConversation(conversation.id, {
          status: 'handed_off',
          funnelStage: 'human_handoff',
        });
        conversation.status = 'handed_off';
        conversation.funnelStage = 'human_handoff';

        await this.repo.recordKpiEvent({
          conversationId: conversation.id,
          segment: conversation.segment,
          eventType: 'human_handoff',
          metadata: {
            ticketId: ticket.id,
            department: ticket.department,
            urgency: ticket.urgency,
          },
        });

        await this.notifyWebhook(this.env.HANDOFF_WEBHOOK_URL, {
          type: 'codey_human_handoff',
          ticket,
        });

        return {
          ok: true,
          ticketId: ticket.id,
          department: ticket.department,
          urgency: ticket.urgency,
          officialHandoffMessage:
            conversation.language === 'en' ? HANDOFF_MESSAGE_EN : HANDOFF_MESSAGE_PT,
        };
      }

      case 'lookup_knowledge': {
        const args = lookupKnowledgeSchema.parse(rawArgs);
        const articles = searchKnowledgeBase(args.query, 3);
        return {
          ok: true,
          count: articles.length,
          articles: articles.map((a) => ({
            section: a.section,
            category: a.category,
            content: conversation.language === 'en' ? a.answerEn : a.answerPt,
          })),
        };
      }

      default:
        return {
          ok: false,
          error: `Ferramenta não autorizada ou desconhecida: ${toolName}`,
        };
    }
  }
}
