import type { AppEnv } from '../config/env.js';
import type {
  CodejobsDataRepository,
  ConversationState,
} from '../integrations/repositories.js';
import { CODEY_TOOL_DEFINITIONS } from '../tools/definitions.js';
import { CodeyToolExecutor } from '../tools/executor.js';
import {
  detectLanguage,
  sanitizeAssistantOutput,
  scanAndSanitizeUserInput,
} from './guardrails.js';
import { searchKnowledgeBase } from './knowledgeBase.js';
import type { LlmClient, LlmMessage } from './llmClient.js';
import {
  buildSystemPrompt,
  HANDOFF_MESSAGE_EN,
  HANDOFF_MESSAGE_PT,
  INITIAL_GREETING_EN,
  INITIAL_GREETING_PT,
  MISSING_JOB_INFO_EN,
  MISSING_JOB_INFO_PT,
  type CustomerSegment,
  type SupportedLanguage,
} from './systemPrompt.js';

export interface IncomingWhatsAppMessage {
  waUserId: string;
  text: string;
  externalMessageId?: string;
}

export interface AgentReply {
  conversationId: string;
  replyText: string;
  segment: CustomerSegment;
  language: SupportedLanguage;
  handedOff: boolean;
  securityRedacted: boolean;
  duplicateIgnored?: boolean;
  toolsUsed: string[];
  latencyMs: number;
}

/**
 * Classifica o segmento inicial da conversa (B2C vs B2B) respeitando a
 * separação rigorosa da Seção 7.4 do Manual.
 */
function inferSegment(text: string, current: CustomerSegment): CustomerSegment {
  const lower = text.toLowerCase();

  const b2bSignals = [
    'anunciar vaga',
    'anunciar vagas',
    'publicar vaga',
    'contratar desenvolvedor',
    'contratar dev',
    'sou recrutador',
    'sou da empresa',
    'minha empresa',
    'nossa empresa',
    'rh ',
    'recursos humanos',
    'b2b',
    'conta empresarial',
    'post a job',
    'hire developers',
    'hiring engineers',
    'recruiter',
    'hr manager',
    'my company',
  ];

  const b2cSignals = [
    'procuro vaga',
    'estou procurando vaga',
    'quero uma vaga',
    'vagas para',
    'sou desenvolvedor',
    'sou dev',
    'sou junior',
    'sou pleno',
    'sou senior',
    'meu currículo',
    'meu curriculo',
    'meu perfil',
    'ganhar em dólar',
    'ganhar em dolar',
    'trabalhar para os eua',
    'i am a developer',
    "i'm a developer",
    'looking for a job',
    'senior react',
    'senior backend',
    'mid-level',
    'junior developer',
  ];

  if (b2bSignals.some((s) => lower.includes(s))) return 'b2b';
  if (current === 'b2b') return 'b2b';
  if (b2cSignals.some((s) => lower.includes(s))) return 'b2c';
  return current;
}

function isSimpleGreeting(text: string): boolean {
  const cleaned = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[!.,?]/g, '')
    .trim();

  return [
    'oi',
    'ola',
    'bom dia',
    'boa tarde',
    'boa noite',
    'tudo bem',
    'opa',
    'e ai',
    'hello',
    'hi',
    'hey',
    'good morning',
    'good afternoon',
    'good evening',
  ].includes(cleaned);
}

/**
 * Orquestrador principal do Codey (WhatsApp).
 * Aplica rigorosamente todas as 16 seções do Manual Mestre v1.0.
 */
export class CodeyOrchestrator {
  private readonly repo: CodejobsDataRepository;
  private readonly env: AppEnv;
  private readonly llmClient: LlmClient | null;
  private readonly toolExecutor: CodeyToolExecutor;

  constructor(params: {
    repo: CodejobsDataRepository;
    env: AppEnv;
    llmClient: LlmClient | null;
  }) {
    this.repo = params.repo;
    this.env = params.env;
    this.llmClient = params.llmClient;
    this.toolExecutor = new CodeyToolExecutor(params.repo, params.env);
  }

  public async handleIncomingMessage(input: IncomingWhatsAppMessage): Promise<AgentReply> {
    const startedAt = Date.now();
    const toolsUsed: string[] = [];

    // 1. Idempotência de webhook da Meta (evita responder duas vezes o mesmo message.id)
    if (input.externalMessageId) {
      const alreadyProcessed = await this.repo.hasProcessedExternalMessage(
        input.externalMessageId
      );
      if (alreadyProcessed) {
        const existingConv = await this.repo.getOrCreateConversation(input.waUserId);
        return {
          conversationId: existingConv.id,
          replyText: '',
          segment: existingConv.segment,
          language: existingConv.language,
          handedOff: existingConv.status === 'handed_off',
          securityRedacted: false,
          duplicateIgnored: true,
          toolsUsed: [],
          latencyMs: Date.now() - startedAt,
        };
      }
    }

    // 2. Carrega ou cria conversa
    const conversation = await this.repo.getOrCreateConversation(input.waUserId);
    const isNewConversation = conversation.messages.length === 0;

    // 3. Detecta idioma e segmento B2C vs B2B
    const language = detectLanguage(input.text, conversation.language);
    const segment = inferSegment(input.text, conversation.segment);

    if (language !== conversation.language || segment !== conversation.segment) {
      conversation.language = language;
      conversation.segment = segment;
      await this.repo.updateConversation(conversation.id, { language, segment });
    }

    if (isNewConversation) {
      await this.repo.recordKpiEvent({
        conversationId: conversation.id,
        segment,
        eventType: 'conversation_started',
      });
    }

    // 4. Guardrail de Segurança e Privacidade (Seção 11):
    // Mascara cartão, CVV e senhas ANTES de persistir ou enviar ao LLM.
    // IMPORTANTE: não vinculamos externalMessageId ainda para não bloquear retries
    // caso o provedor de LLM falhe antes de responder.
    const scan = scanAndSanitizeUserInput(input.text, language);
    await this.repo.appendMessage(conversation.id, {
      role: 'user',
      content: scan.sanitizedText,
      redactedSensitiveData: scan.containsSensitiveData,
      createdAt: new Date().toISOString(),
    });

    if (scan.containsSensitiveData && scan.immediateSecurityReply) {
      await this.repo.recordKpiEvent({
        conversationId: conversation.id,
        segment,
        eventType: 'security_redaction_triggered',
        metadata: { detectedTypes: scan.detectedTypes },
      });

      const latencyMs = Date.now() - startedAt;
      await this.repo.appendMessage(conversation.id, {
        externalMessageId: input.externalMessageId,
        role: 'assistant',
        content: scan.immediateSecurityReply,
        latencyMs,
        createdAt: new Date().toISOString(),
      });

      return {
        conversationId: conversation.id,
        replyText: scan.immediateSecurityReply,
        segment,
        language,
        handedOff: false,
        securityRedacted: true,
        toolsUsed,
        latencyMs,
      };
    }

    // 5. Se a conversa já foi transferida para atendimento humano, não sobrescreve o atendente
    if (conversation.status === 'handed_off') {
      const waitingReply =
        language === 'en'
          ? 'Your request has already been forwarded to our specialized human team. They will follow up with you shortly.'
          : 'Sua solicitação já foi encaminhada para nossa equipe especializada, que dará continuidade ao seu atendimento em breve.';
      const latencyMs = Date.now() - startedAt;
      await this.repo.appendMessage(conversation.id, {
        externalMessageId: input.externalMessageId,
        role: 'assistant',
        content: waitingReply,
        latencyMs,
        createdAt: new Date().toISOString(),
      });
      return {
        conversationId: conversation.id,
        replyText: waitingReply,
        segment,
        language,
        handedOff: true,
        securityRedacted: false,
        toolsUsed,
        latencyMs,
      };
    }

    // 6. Saudação inicial fiel à Seção 1
    if (isNewConversation && isSimpleGreeting(scan.sanitizedText)) {
      const greeting = language === 'en' ? INITIAL_GREETING_EN : INITIAL_GREETING_PT;
      const latencyMs = Date.now() - startedAt;
      await this.repo.appendMessage(conversation.id, {
        externalMessageId: input.externalMessageId,
        role: 'assistant',
        content: greeting,
        latencyMs,
        createdAt: new Date().toISOString(),
      });
      return {
        conversationId: conversation.id,
        replyText: greeting,
        segment,
        language,
        handedOff: false,
        securityRedacted: false,
        toolsUsed,
        latencyMs,
      };
    }

    // 7. Execução via LLM real (Gemini / OpenAI) com fallback seguro em caso de 503/429 persistente
    let rawReply: string;
    if (this.llmClient) {
      try {
        rawReply = await this.runLlmAgentLoop(conversation, toolsUsed);
      } catch (err) {
        console.error(
          `[CodeyOrchestrator] LLM indisponível após retries; acionando fallback seguro do manual:`,
          err instanceof Error ? err.message : String(err)
        );
        rawReply = await this.runDeterministicSandboxFlow(
          conversation,
          scan.sanitizedText,
          toolsUsed
        );
      }
    } else {
      rawReply = await this.runDeterministicSandboxFlow(conversation, scan.sanitizedText, toolsUsed);
    }

    const finalReply = sanitizeAssistantOutput(rawReply);
    const latencyMs = Date.now() - startedAt;

    await this.repo.appendMessage(conversation.id, {
      externalMessageId: input.externalMessageId,
      role: 'assistant',
      content: finalReply,
      latencyMs,
      createdAt: new Date().toISOString(),
    });

    return {
      conversationId: conversation.id,
      replyText: finalReply,
      segment: conversation.segment,
      language: conversation.language,
      handedOff:
        toolsUsed.includes('handoff_to_human') ||
        (conversation.status as ConversationState['status']) === 'handed_off',
      securityRedacted: false,
      toolsUsed,
      latencyMs,
    };
  }

  private async runLlmAgentLoop(
    conversation: ConversationState,
    toolsUsed: string[]
  ): Promise<string> {
    const systemPrompt = buildSystemPrompt({
      env: this.env,
      segment: conversation.segment,
      language: conversation.language,
      qualificationSummary:
        Object.keys(conversation.qualificationData).length > 0
          ? JSON.stringify(conversation.qualificationData)
          : undefined,
    });

    const llmMessages: LlmMessage[] = conversation.messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-20)
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    // Loop controlado de até 4 iterações de tool calling
    for (let step = 0; step < 4; step++) {
      const turn = await this.llmClient!.generateTurn({
        systemPrompt,
        messages: llmMessages,
        tools: CODEY_TOOL_DEFINITIONS,
      });

      if (turn.toolCalls.length === 0) {
        return (
          turn.text ||
          (conversation.language === 'en'
            ? 'How can I help you with Codejobs today?'
            : 'Como posso ajudar você na Codejobs hoje?')
        );
      }

      llmMessages.push({
        role: 'assistant',
        content: turn.text ?? '',
        toolCalls: turn.toolCalls,
        rawProviderParts: turn.rawProviderParts,
      });

      for (const tc of turn.toolCalls) {
        toolsUsed.push(tc.name);
        let resultPayload: Record<string, unknown>;
        try {
          resultPayload = await this.toolExecutor.execute(tc.name, tc.arguments, conversation);
        } catch (err) {
          resultPayload = {
            ok: false,
            error: err instanceof Error ? err.message : 'Tool execution error',
          };
        }

        await this.repo.appendMessage(conversation.id, {
          role: 'tool',
          toolName: tc.name,
          toolPayload: resultPayload,
          content: JSON.stringify(resultPayload),
          createdAt: new Date().toISOString(),
        });

        llmMessages.push({
          role: 'tool',
          toolCallId: tc.id,
          toolName: tc.name,
          content: JSON.stringify(resultPayload),
        });
      }
    }

    return conversation.language === 'en'
      ? 'I checked our system, could you share one more detail so I can help you best?'
      : 'Consultei nosso sistema; pode me informar mais um detalhe para eu te ajudar melhor?';
  }

  /**
   * Motor determinístico de Sandbox estritamente aderente ao Manual (v1.0).
   * Permite rodar toda a suíte de testes do Checklist Pré-Lançamento (Seção 15)
   * e o Simulador CLI (`npm run simulate`) sem precisar de chave de LLM paga.
   */
  private async runDeterministicSandboxFlow(
    conversation: ConversationState,
    text: string,
    toolsUsed: string[]
  ): Promise<string> {
    const lower = text.toLowerCase();
    const isEn = conversation.language === 'en';

    // A. Gatilhos de transferência humana (Seção 12)
    const isDuplicateCharge =
      lower.includes('cobrança duplicada') ||
      lower.includes('cobranca duplicada') ||
      lower.includes('charged twice') ||
      lower.includes('duplicate charge');
    const isDeleteAccount =
      lower.includes('excluir minha conta') ||
      lower.includes('deletar conta') ||
      lower.includes('exclusão de dados') ||
      lower.includes('lgpd') ||
      lower.includes('delete my account');
    const isHumanRequest =
      lower.includes('falar com humano') ||
      lower.includes('atendente humano') ||
      lower.includes('reclamação formal') ||
      lower.includes('reclamacao formal') ||
      lower.includes('talk to a human') ||
      lower.includes('human support');

    if (isDuplicateCharge || isDeleteAccount || isHumanRequest) {
      const department = isDuplicateCharge
        ? 'billing'
        : isDeleteAccount
          ? 'privacy'
          : 'support';
      const urgency = isDuplicateCharge ? 'high' : 'medium';
      toolsUsed.push('handoff_to_human');
      await this.toolExecutor.execute(
        'handoff_to_human',
        {
          department,
          urgency,
          contactReason: text,
          conversationSummary: `Solicitação do usuário via WhatsApp (${conversation.segment.toUpperCase()}): ${text}`,
          attemptedSolution: 'Triagem inicial automatizada pelo Codey conforme Seções 8 e 12 do Manual.',
        },
        conversation
      );
      return isEn ? HANDOFF_MESSAGE_EN : HANDOFF_MESSAGE_PT;
    }

    // B. Recuperação de senha / acesso (Seção 8)
    if (
      lower.includes('esqueci minha senha') ||
      lower.includes('não consigo entrar') ||
      lower.includes('nao consigo entrar') ||
      lower.includes('recuperar senha') ||
      lower.includes('forgot password') ||
      lower.includes("can't log in")
    ) {
      return isEn
        ? `To recover access, please use the official Codejobs password recovery flow at ${this.env.CODEJOBS_PASSWORD_RECOVERY_URL}. For your security, never share your password in chat. If the login error persists, let me know and I will transfer your case to technical support.`
        : `Para recuperar seu acesso, utilize o fluxo oficial de recuperação de senha da Codejobs em ${this.env.CODEJOBS_PASSWORD_RECOVERY_URL}. Por segurança, nunca informe sua senha aqui no chat. Se o erro persistir após tentar a recuperação, me avise para que eu encaminhe ao suporte técnico.`;
    }

    // C. Cancelamento de assinatura (Seção 8)
    if (lower.includes('quero cancelar') || lower.includes('cancelar assinatura') || lower.includes('cancel my subscription')) {
      return isEn
        ? `To manage or cancel your subscription, visit the official Codejobs plans and subscriptions area (${this.env.CODEJOBS_PLANS_URL}) and follow the available instructions. If you face any difficulty, I can forward your request to our support team.`
        : `Para gerenciar ou cancelar sua assinatura, acesse a área oficial de planos e assinaturas da Codejobs (${this.env.CODEJOBS_PLANS_URL}) e siga as instruções disponíveis. Se encontrar dificuldade, posso encaminhar sua solicitação ao suporte.`;
    }

    // D. Pagamento / Verificação de assinatura (sem integração Stripe — direciona ao site oficial)
    if (
      lower.includes('fazer pagamento') ||
      lower.includes('quero pagar') ||
      lower.includes('como pagar') ||
      lower.includes('pagar plano') ||
      lower.includes('minha assinatura') ||
      lower.includes('meu pagamento foi confirmado') ||
      lower.includes('status da assinatura') ||
      lower.includes('check my subscription') ||
      lower.includes('make a payment') ||
      lower.includes('how to pay')
    ) {
      toolsUsed.push('check_subscription');
      const result = await this.toolExecutor.execute('check_subscription', {}, conversation);
      return String(result.message);
    }

    // E. Fluxo B2B (Seção 7 — estritamente separado do B2C)
    if (conversation.segment === 'b2b') {
      // Se empresa tentar acessar dados pessoais de candidato (Seção 7.4 & 11)
      if (lower.includes('perfil pessoal') || lower.includes('dados do candidato') || lower.includes('alterar cadastro do candidato')) {
        toolsUsed.push('get_user_profile');
        await this.toolExecutor.execute('get_user_profile', {}, conversation);
        return isEn
          ? 'The B2B business experience is kept separate from B2C candidate accounts. For privacy and security, I cannot disclose or modify personal candidate profiles. How can I assist your company with job postings or business registration?'
          : 'O atendimento empresarial B2B é mantido separado da experiência B2C. Por segurança e privacidade, não revelo dados pessoais nem oriento alterações em cadastros de candidatos. Como posso ajudar sua empresa na divulgação de vagas ou no cadastro empresarial?';
      }

      if (lower.includes('quanto custa') || lower.includes('preço') || lower.includes('preco') || lower.includes('plano') || lower.includes('pricing')) {
        toolsUsed.push('get_plans');
        const plansResult = await this.toolExecutor.execute('get_plans', { audience: 'b2b' }, conversation);
        if (!plansResult.sourceAvailable) {
          return isEn
            ? `I could not confirm current B2B pricing right now. You can review updated business conditions directly at ${this.env.CODEJOBS_B2B_URL}.`
            : `Não foi possível confirmar os valores empresariais no momento. Você pode consultar as condições atualizadas na área comercial da Codejobs: ${this.env.CODEJOBS_B2B_URL}.`;
        }
        return isEn
          ? `Business pricing depends on the currently available B2B plans and recruitment services. You can check updated conditions and start your company registration at ${this.env.CODEJOBS_B2B_URL}. How many tech roles is your company looking to fill?`
          : `Os valores dependem dos planos e serviços empresariais disponíveis no momento. Posso orientar você até a área comercial e cadastro empresarial em ${this.env.CODEJOBS_B2B_URL}. Quantas vagas de tecnologia sua empresa deseja preencher?`;
      }

      return isEn
        ? `Hello! Codejobs also serves companies looking to find technology professionals, connecting recruiters and hiring teams with developers and specialists. Available features depend on the business environment and selected plan (${this.env.CODEJOBS_B2B_URL}). Which roles, technologies, and seniority levels is your company looking to hire?`
        : `Olá! A Codejobs também atende empresas que desejam encontrar profissionais de tecnologia, aproximando recrutadores e empresas de desenvolvedores e especialistas. Os recursos disponíveis dependem do ambiente empresarial e do plano contratado (${this.env.CODEJOBS_B2B_URL}). Quais cargos, tecnologias e senioridade sua empresa busca contratar?`;
    }

    // F0. Entrevistas simuladas em inglês (recurso exclusivo do plano pago)
    if (
      (lower.includes('entrevista') || lower.includes('interview')) &&
      (lower.includes('inglês') ||
        lower.includes('ingles') ||
        lower.includes('english') ||
        lower.includes('praticar') ||
        lower.includes('simulad'))
    ) {
      return isEn
        ? `Yes! Codejobs offers simulated interviews in English, available exclusively on the paid plan (starting at ${this.env.CODEJOBS_B2C_SUBSCRIPTION_PRICE_LABEL}). You can check all plan details and subscribe directly on our official website: ${this.env.CODEJOBS_PLANS_URL}. Would you like to know what else is included in the subscription?`
        : `Sim! Na Codejobs temos entrevistas simuladas em inglês para você praticar para processos internacionais, porém esse recurso está disponível somente no plano pago (assinatura a partir de ${this.env.CODEJOBS_B2C_SUBSCRIPTION_PRICE_LABEL}). Você pode conferir os detalhes e assinar diretamente no site oficial: ${this.env.CODEJOBS_PLANS_URL}. Gostaria de saber quais outros recursos estão incluídos no plano?`;
    }

    // F. Consulta de Planos, Gratuidade e Valores B2C (Seção 6.3)
    const asksIfFree =
      lower.includes('preciso pagar') ||
      lower.includes('preciso está pagando') ||
      lower.includes('preciso estar pagando') ||
      lower.includes('gratuito') ||
      lower.includes('de graça') ||
      lower.includes('de graca') ||
      lower.includes('is it free') ||
      lower.includes('need to pay');

    const asksAboutPlansAndValues =
      lower.includes('planos') ||
      lower.includes('plano') ||
      lower.includes('valores') ||
      lower.includes('quanto custa') ||
      lower.includes('preço') ||
      lower.includes('preco') ||
      lower.includes('assinatura') ||
      lower.includes('pricing') ||
      lower.includes('plans');

    if (asksIfFree || asksAboutPlansAndValues) {
      toolsUsed.push('get_plans');
      const plansRes = await this.toolExecutor.execute('get_plans', { audience: 'b2c' }, conversation);
      if (!plansRes.sourceAvailable) {
        return isEn
          ? `I could not confirm live plan details right now. You can check all available plans, benefits, and updated prices directly on the official Codejobs website: ${this.env.CODEJOBS_PLANS_URL}`
          : `Não foi possível confirmar os valores e benefícios atualizados no momento. Você pode consultar todos os planos existentes e valores diretamente no site oficial da Codejobs: ${this.env.CODEJOBS_PLANS_URL}`;
      }

      if (asksIfFree) {
        return isEn
          ? `Yes — access to Codejobs job opportunities and platform features requires a paid subscription (starting at ${this.env.CODEJOBS_B2C_SUBSCRIPTION_PRICE_LABEL}). To check all available plans, updated prices, and subscribe, please visit our official website: ${this.env.CODEJOBS_PLANS_URL}. Would you like me to help you search active roles for your stack?`
          : `Sim! Para ter acesso às vagas e aos recursos da plataforma Codejobs, é necessária uma assinatura paga (a partir de ${this.env.CODEJOBS_B2C_SUBSCRIPTION_PRICE_LABEL}). Para consultar todos os planos existentes, valores atualizados e assinar, acesse diretamente o site oficial da Codejobs: ${this.env.CODEJOBS_PLANS_URL}. Gostaria que eu também buscasse vagas ativas compatíveis com a sua stack?`;
      }

      return isEn
        ? `To see all currently available Codejobs plans, included benefits, and updated pricing — and to complete your subscription — please visit our official website directly: ${this.env.CODEJOBS_PLANS_URL}. Can I help you with any questions about how the platform works or active tech roles?`
        : `Para consultar todos os planos existentes da Codejobs, benefícios incluídos e valores atualizados — além de fazer sua contratação com segurança — acesse diretamente o nosso site oficial: ${this.env.CODEJOBS_PLANS_URL}. Posso ajudar você com alguma dúvida sobre os recursos da plataforma ou sobre vagas para o seu perfil?`;
    }

    // G. Busca e Recomendação de Vagas (Seção 5)
    const techKeywords = ['react', 'node', 'node.js', 'typescript', 'javascript', 'python', 'java', 'spring', 'aws', 'sql', 'devops', 'ai', 'kotlin', 'swift', 'flutter', 'php', 'c#'];
    const foundTechs = techKeywords.filter((t) => lower.includes(t));
    const seniority = lower.includes('junior') || lower.includes('júnior')
      ? 'Junior'
      : lower.includes('pleno') || lower.includes('mid-level') || lower.includes('mid level')
        ? 'Mid-level'
        : lower.includes('senior') || lower.includes('sênior')
          ? 'Senior'
          : lower.includes('lead')
            ? 'Lead'
            : undefined;

    const asksAboutJobs =
      lower.includes('vaga') ||
      lower.includes('vagas') ||
      lower.includes('oportunidade') ||
      lower.includes('job') ||
      lower.includes('jobs') ||
      lower.includes('dolar') ||
      lower.includes('dólar') ||
      foundTechs.length > 0 ||
      Boolean(seniority);

    if (asksAboutJobs && !lower.includes('vale a pena') && !lower.includes('entrevista')) {
      const wantsInternational =
        lower.includes('dolar') ||
        lower.includes('dólar') ||
        lower.includes('eua') ||
        lower.includes('internacional') ||
        lower.includes('usd') ||
        lower.includes('international');

      const toolName = foundTechs.length > 0 ? 'recommend_jobs' : 'search_jobs';
      toolsUsed.push(toolName);

      const toolArgs =
        toolName === 'recommend_jobs'
          ? {
              technologies: foundTechs,
              seniority,
              modality: lower.includes('remoto') || lower.includes('remote') ? 'remote' : undefined,
              wantsInternational,
            }
          : {
              seniority,
              modality: lower.includes('remoto') || lower.includes('remote') ? 'remote' : undefined,
              acceptsBrazilOnly: wantsInternational ? true : undefined,
              limit: 3,
            };

      const res = await this.toolExecutor.execute(toolName, toolArgs, conversation);

      if (!res.sourceAvailable) {
        if (res.informativeMode) {
          const stackNote =
            foundTechs.length > 0
              ? isEn
                ? ` using filters for ${foundTechs.join(', ')}`
                : ` utilizando os filtros para ${foundTechs.join(', ')}`
              : '';
          return isEn
            ? `To find opportunities compatible with your profile, visit the Codejobs jobs area (${this.env.CODEJOBS_JOBS_URL}), search for your specialty${stackNote}, and filter by role, technology, seniority, location, modality, contract type, and salary range (when available). Read the requirements carefully and follow the application instructions in each listing. Remember that Codejobs facilitates access to opportunities, but does not guarantee interviews or hiring. Would you like tips on positioning your profile for these roles?`
            : `Para encontrar oportunidades compatíveis com o seu perfil, acesse a área de vagas da Codejobs (${this.env.CODEJOBS_JOBS_URL}), pesquise sua especialidade${stackNote} e utilize os filtros disponíveis (cargo, tecnologia, senioridade, localização, modalidade, tipo de contratação e faixa salarial, quando disponíveis). Leia os requisitos e siga as instruções de candidatura informadas em cada anúncio. Lembrando que a Codejobs facilita o acesso às oportunidades, mas não garante entrevistas ou contratação. Quer dicas para melhorar o posicionamento do seu perfil?`;
        }
        return isEn
          ? `I could not confirm active job listings right now because the official jobs database is unavailable. You can check active openings directly at ${this.env.CODEJOBS_JOBS_URL}.`
          : `Não foi possível confirmar as vagas ativas no momento porque a base oficial está indisponível. Você pode consultar diretamente na área de vagas: ${this.env.CODEJOBS_JOBS_URL}.`;
      }

      const list = ((res.recommendations ?? res.jobs) as Array<{
        title: string;
        companyName: string | null;
        seniority: string | null;
        modality: string | null;
        technologies: string[];
        salary: { min: number | null; max: number | null; currency: string | null; period: string | null } | null;
        acceptsBrazil: boolean | null;
        applicationUrl: string;
      }>) ?? [];

      if (list.length === 0) {
        return isEn
          ? `I did not find active jobs matching those exact filters right now. You can explore all active listings at ${this.env.CODEJOBS_JOBS_URL}. Would you like to broaden the stack or seniority filter?`
          : `Não encontrei vagas ativas com esses filtros exatos no momento. Você pode explorar todas as oportunidades atualizadas em ${this.env.CODEJOBS_JOBS_URL}. Deseja ampliar os filtros de tecnologia ou senioridade?`;
      }

      const formattedJobs = list.slice(0, 3).map((job) => {
        const salaryLine = job.salary
          ? `${job.salary.currency ?? ''} ${job.salary.min ?? ''}${job.salary.max ? `–${job.salary.max}` : ''} (${job.salary.period ?? ''})`.trim()
          : isEn
            ? MISSING_JOB_INFO_EN
            : MISSING_JOB_INFO_PT;

        const brazilLine =
          job.acceptsBrazil === true
            ? isEn
              ? 'Yes (confirmed in listing)'
              : 'Sim (confirmado na vaga)'
            : job.acceptsBrazil === false
              ? isEn
                ? 'No'
                : 'Não'
              : isEn
                ? MISSING_JOB_INFO_EN
                : MISSING_JOB_INFO_PT;

        return [
          `*${job.title}*`,
          `${isEn ? 'Company' : 'Empresa'}: ${job.companyName ?? (isEn ? 'Not specified' : 'Não especificada')}`,
          `${isEn ? 'Compensation' : 'Remuneração'}: ${salaryLine}`,
          `${isEn ? 'Modality / Seniority' : 'Modalidade / Senioridade'}: ${job.modality ?? '-'} | ${job.seniority ?? '-'} | ${job.technologies.join(', ')}`,
          `${isEn ? 'Accepts Brazil residents' : 'Aceita residentes no Brasil'}: ${brazilLine}`,
          `${isEn ? 'Apply' : 'Candidatura'}: ${job.applicationUrl}`,
        ].join('\n');
      });

      const outro = isEn
        ? '\n\nNote: Codejobs facilitates access to opportunities, but does not guarantee interviews or hiring. Would you like to check full requirements or refine your search?'
        : '\n\nLembrando que a Codejobs facilita o acesso às oportunidades, mas não garante entrevistas ou contratação. Quer consultar os requisitos completos ou refinar a busca para o seu perfil?';

      return `${formattedJobs.join('\n\n')}${outro}`;
    }

    // H. Consulta à Base de Conhecimento Oficial (Seções 2, 3, 4, 6, 7, 8, 9)
    toolsUsed.push('lookup_knowledge');
    const kb = searchKnowledgeBase(text, 1);
    if (kb.length > 0) {
      return isEn ? kb[0].answerEn : kb[0].answerPt;
    }

    // I. Pergunta ambígua / qualificação progressiva (1 pergunta por vez)
    return isEn
      ? 'I would be glad to help! Are you looking for developer career opportunities and jobs, or are you representing a company looking to hire tech talent?'
      : 'Fico feliz em ajudar! Você busca oportunidades e orientação de carreira como profissional de tecnologia, ou representa uma empresa interessada em contratar desenvolvedores?';
  }
}
