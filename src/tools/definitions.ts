export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

/**
 * Definição estrita das 7 ferramentas oficiais especificadas na Seção 10 do Manual
 * + ferramenta auxiliar de consulta à base de conhecimento do manual.
 */
export const CODEY_TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    name: 'search_jobs',
    description:
      'Busca vagas ATIVAS e autorizadas na base real da Codejobs (Supabase). Nunca inventar vagas, salários, moedas ou links. Use sempre que o candidato pedir vagas.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Termo livre de cargo, área ou especialidade (ex.: Backend, Frontend, DevOps, AI).',
        },
        technologies: {
          type: 'array',
          items: { type: 'string' },
          description: 'Lista de tecnologias/linguagens (ex.: ["React", "TypeScript", "Node.js"]).',
        },
        seniority: {
          type: 'string',
          description: 'Senioridade desejada: Junior, Mid-level, Senior ou Lead.',
        },
        modality: {
          type: 'string',
          enum: ['remote', 'hybrid', 'onsite'],
          description: 'Modalidade de trabalho desejada.',
        },
        location: {
          type: 'string',
          description: 'Localização ou país desejado.',
        },
        acceptsBrazilOnly: {
          type: 'boolean',
          description: 'Quando true, retorna apenas vagas que confirmadamente aceitam residentes no Brasil.',
        },
        currency: {
          type: 'string',
          description: 'Moeda desejada quando aplicável (ex.: USD, BRL).',
        },
        limit: {
          type: 'number',
          description: 'Número máximo de vagas a retornar (1 a 5).',
        },
      },
    },
  },
  {
    name: 'recommend_jobs',
    description:
      'Recomenda oportunidades ativas comparando stack, senioridade, localização, idioma e requisitos do candidato com as vagas reais da Codejobs.',
    parameters: {
      type: 'object',
      properties: {
        technologies: {
          type: 'array',
          items: { type: 'string' },
          description: 'Stack principal do desenvolvedor.',
        },
        seniority: {
          type: 'string',
          description: 'Senioridade do candidato (Junior, Mid-level, Senior, Lead).',
        },
        modality: {
          type: 'string',
          enum: ['remote', 'hybrid', 'onsite'],
          description: 'Preferência de modalidade.',
        },
        wantsInternational: {
          type: 'boolean',
          description: 'Indica se o candidato tem interesse em trabalho remoto internacional.',
        },
        englishLevel: {
          type: 'string',
          description: 'Nível de inglês informado pelo candidato.',
        },
      },
      required: ['technologies'],
    },
  },
  {
    name: 'get_user_profile',
    description:
      'Consulta SOMENTE LEITURA o perfil do próprio usuário autorizado na Codejobs para identificar informações ausentes e recomendar melhorias. Nunca usar para consultar dados de terceiros.',
    parameters: {
      type: 'object',
      properties: {
        verifiedEmail: {
          type: 'string',
          description: 'E-mail verificado pertencente ao próprio usuário autenticado nesta conversa.',
        },
      },
    },
  },
  {
    name: 'get_plans',
    description:
      'Retorna o link oficial do site da Codejobs para que o usuário consulte todos os planos existentes, benefícios e valores atualizados (B2C ou B2B) e realize a contratação por lá. Não liste tabelas fixas de planos/preços no WhatsApp; sempre direcione para o site oficial.',
    parameters: {
      type: 'object',
      properties: {
        audience: {
          type: 'string',
          enum: ['b2c', 'b2b', 'all'],
          description: 'Público dos planos: b2c (desenvolvedores) ou b2b (empresas).',
        },
      },
      required: ['audience'],
    },
  },
  {
    name: 'check_subscription',
    description:
      'Retorna as orientações oficiais e o link do site da Codejobs para o usuário consultar sua assinatura, histórico de pagamentos, renovação ou cancelamento. O agente não integra com Stripe e nunca confirma pagamentos sem verificação oficial.',
    parameters: {
      type: 'object',
      properties: {
        verifiedEmail: {
          type: 'string',
          description: 'E-mail do titular, quando informado.',
        },
      },
    },
  },
  {
    name: 'register_b2b_lead',
    description:
      'Salva um lead empresarial B2B qualificado na tabela aditiva do agente. EXIGE consentimento explícito (consentGranted=true) do responsável.',
    parameters: {
      type: 'object',
      properties: {
        companyName: { type: 'string', description: 'Nome da empresa.' },
        companySegment: { type: 'string', description: 'Segmento de atuação da empresa.' },
        teamSize: { type: 'string', description: 'Tamanho da equipe de tecnologia.' },
        vacanciesCount: { type: 'number', description: 'Quantidade de vagas a preencher.' },
        rolesAndStack: { type: 'string', description: 'Cargos e tecnologias desejadas.' },
        seniority: { type: 'string', description: 'Senioridade desejada.' },
        locationAndModality: { type: 'string', description: 'Localização e modalidade de trabalho.' },
        contractType: { type: 'string', description: 'Tipo de contratação (CLT, PJ, Contractor, etc.).' },
        urgency: { type: 'string', description: 'Urgência da contratação.' },
        contactName: { type: 'string', description: 'Nome do responsável pelo contato.' },
        contactEmail: { type: 'string', description: 'E-mail profissional do responsável.' },
        contactPhone: { type: 'string', description: 'Telefone/WhatsApp profissional do responsável.' },
        consentGranted: {
          type: 'boolean',
          description: 'Deve ser true somente após consentimento explícito do responsável.',
        },
      },
      required: ['companyName', 'rolesAndStack', 'contactName', 'consentGranted'],
    },
  },
  {
    name: 'handoff_to_human',
    description:
      'Transfere o atendimento para a equipe humana especializada da Codejobs com resumo estruturado (Seção 12). Usar em problemas financeiros/cobrança duplicada, erros persistentes de login/técnicos, privacidade/exclusão de dados, dúvidas contratuais específicas, negociações B2B grandes ou processos seletivos dependentes da empresa contratante.',
    parameters: {
      type: 'object',
      properties: {
        department: {
          type: 'string',
          enum: ['support', 'billing', 'b2b_sales', 'privacy', 'technical', 'recruitment'],
          description: 'Departamento responsável pelo atendimento.',
        },
        urgency: {
          type: 'string',
          enum: ['low', 'medium', 'high', 'critical'],
          description: 'Nível de urgência do caso.',
        },
        userName: { type: 'string', description: 'Nome do usuário, quando necessário e autorizado.' },
        userEmail: { type: 'string', description: 'E-mail do usuário, quando necessário e autorizado.' },
        accountIdentifier: { type: 'string', description: 'Identificador da conta, se necessário e permitido.' },
        contactReason: { type: 'string', description: 'Motivo objetivo do contato.' },
        conversationSummary: { type: 'string', description: 'Resumo claro da conversa até o momento.' },
        attemptedSolution: { type: 'string', description: 'Soluções já orientadas ou tentadas.' },
      },
      required: ['department', 'urgency', 'contactReason', 'conversationSummary', 'attemptedSolution'],
    },
  },
  {
    name: 'lookup_knowledge',
    description:
      'Consulta a base oficial de conhecimento do Manual Codejobs sobre carreira, mercado tech, entrevistas, contratos, objeções B2C, orientações B2B e procedimentos de suporte.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Tema ou pergunta a consultar na base oficial da Codejobs.',
        },
      },
      required: ['query'],
    },
  },
];
