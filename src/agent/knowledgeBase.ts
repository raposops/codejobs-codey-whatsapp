export interface KnowledgeArticle {
  id: string;
  section: string;
  category:
    | 'institucional'
    | 'vagas_internacionais'
    | 'qualificacao_b2c'
    | 'mercado_tech'
    | 'salarios'
    | 'ingles'
    | 'curriculo_portfolio'
    | 'entrevistas'
    | 'contratos'
    | 'vendas_b2c'
    | 'vendas_b2b'
    | 'suporte';
  keywords: string[];
  questionPt: string;
  answerPt: string;
  answerEn: string;
}

/**
 * Base de conhecimento estritamente derivada do Manual Mestre da Codejobs (v1.0).
 * Nenhum preço fixo, vaga fictícia ou recurso não confirmado é incluído aqui.
 */
export const CODEJOBS_KNOWLEDGE_BASE: KnowledgeArticle[] = [
  {
    id: 'inst-what-is-codejobs',
    section: '2.1',
    category: 'institucional',
    keywords: ['o que e codejobs', 'sobre codejobs', 'plataforma', 'rede social', 'comunidade', 'what is codejobs'],
    questionPt: 'O que é a Codejobs?',
    answerPt:
      'A Codejobs é uma plataforma voltada a profissionais de tecnologia. Aqui você pode apresentar seus projetos, conectar-se com outros desenvolvedores, participar de comunidades, compartilhar conhecimentos e ampliar sua visibilidade profissional. A plataforma também conecta sua presença profissional às oportunidades de carreira.',
    answerEn:
      'Codejobs is a platform built for technology professionals. You can showcase your projects, connect with other developers, join communities, share knowledge, and expand your professional visibility while connecting your profile to career opportunities.',
  },
  {
    id: 'inst-how-find-job',
    section: '2.2',
    category: 'institucional',
    keywords: ['como encontro vaga', 'buscar vaga', 'pesquisar vaga', 'filtros', 'find a job', 'area de vagas'],
    questionPt: 'Como encontro uma vaga?',
    answerPt:
      'Acesse a área de vagas da Codejobs (https://www.codejobs.com.br/jobs), pesquise sua especialidade e utilize os filtros disponíveis para encontrar oportunidades compatíveis com seu perfil. Leia os requisitos e siga as instruções de candidatura informadas em cada anúncio. Lembre-se: a Codejobs facilita o acesso às oportunidades, mas não garante entrevistas, contratação ou aprovação.',
    answerEn:
      'Visit the Codejobs jobs area (https://www.codejobs.com.br/jobs), search for your specialty, and use the available filters to find opportunities aligned with your profile. Review the requirements and follow the application instructions in each listing. Note that Codejobs facilitates access to opportunities, but does not guarantee interviews, hiring, or approval.',
  },
  {
    id: 'intl-work-us-from-brazil',
    section: '2.3',
    category: 'vagas_internacionais',
    keywords: ['trabalhar estados unidos', 'eua morando no brasil', 'remoto exterior', 'america latina', 'work for us from brazil'],
    questionPt: 'Posso trabalhar para os Estados Unidos morando no Brasil?',
    answerPt:
      'Sim. Algumas empresas internacionais contratam profissionais que residem no Brasil e em outros países da América Latina para trabalhar remotamente. Verifique se cada vaga aceita candidatos na sua localização, o modelo contratual e os requisitos de idioma.',
    answerEn:
      'Yes. Some international companies hire professionals residing in Brazil and other Latin American countries for remote work. Always verify whether each specific listing accepts candidates in your location, as well as the contract model and language requirements.',
  },
  {
    id: 'intl-all-jobs-usd',
    section: '2.3',
    category: 'vagas_internacionais',
    keywords: ['todas vagas pagam em dolar', 'moeda', 'dolar', 'usd', 'pay in dollars'],
    questionPt: 'Todas as vagas pagam em dólares?',
    answerPt:
      'Não. A plataforma pode reunir oportunidades com diferentes localizações e moedas. A remuneração e a moeda devem ser verificadas individualmente na descrição da vaga.',
    answerEn:
      'No. The platform may include opportunities across different locations and currencies. Compensation and currency must be verified individually in each job description.',
  },
  {
    id: 'b2c-junior',
    section: '3.3',
    category: 'qualificacao_b2c',
    keywords: ['junior', 'inicio de carreira', 'primeiro emprego', 'entry level'],
    questionPt: 'Orientação para perfil Junior',
    answerPt:
      'O mercado possui oportunidades para profissionais em início de carreira, embora os requisitos variem. Fortaleça seu portfólio, demonstre projetos reais e procure vagas alinhadas ao seu estágio. Quais tecnologias você domina?',
    answerEn:
      'The market has opportunities for early-career professionals, although requirements vary. Strengthen your portfolio, showcase real projects, and look for roles aligned with your stage. Which technologies do you work with?',
  },
  {
    id: 'b2c-midlevel',
    section: '3.3',
    category: 'qualificacao_b2c',
    keywords: ['pleno', 'mid-level', 'mid level', 'intermediario'],
    questionPt: 'Orientação para perfil Mid-level / Pleno',
    answerPt:
      'Você pode considerar oportunidades que valorizem experiência prática, autonomia e capacidade de resolver problemas. Podemos posicionar seu perfil para vagas alinhadas à sua stack e objetivos.',
    answerEn:
      'You can target opportunities that value hands-on experience, autonomy, and problem-solving skills. We can position your profile for roles aligned with your stack and goals.',
  },
  {
    id: 'b2c-senior',
    section: '3.3',
    category: 'qualificacao_b2c',
    keywords: ['senior', 'especialista', 'tech lead', 'arquitetura'],
    questionPt: 'Orientação para perfil Senior',
    answerPt:
      'Podem existir oportunidades interessantes em arquitetura, escalabilidade, liderança técnica e desenvolvimento de sistemas complexos. Qual é sua principal stack?',
    answerEn:
      'There can be strong opportunities in architecture, scalability, technical leadership, and complex systems engineering. What is your primary tech stack?',
  },
  {
    id: 'b2c-no-experience',
    section: '3.3',
    category: 'qualificacao_b2c',
    keywords: ['sem experiencia', 'iniciante', 'estudante', 'comecando do zero', 'transicao de carreira', 'no experience'],
    questionPt: 'Orientação para iniciantes ou sem experiência',
    answerPt:
      'Todo profissional começa em algum lugar. Podemos identificar uma área de interesse, tecnologias para estudar, projetos para construir e oportunidades adequadas ao seu estágio. Qual área mais desperta seu interesse?',
    answerEn:
      'Every professional starts somewhere. We can identify an area of interest, technologies to study, projects to build, and opportunities suited to your stage. Which area interests you most?',
  },
  {
    id: 'mkt-best-language',
    section: '4.1',
    category: 'mercado_tech',
    keywords: ['qual linguagem', 'mais oportunidades', 'python', 'javascript', 'typescript', 'java', 'c#', 'best language'],
    questionPt: 'Qual linguagem tem mais oportunidades?',
    answerPt:
      'Depende do segmento. JavaScript e TypeScript são amplamente usados na web; Python aparece em IA, dados e backend; Java e C# seguem relevantes em sistemas corporativos. A melhor escolha depende dos seus objetivos.',
    answerEn:
      'It depends on the segment. JavaScript and TypeScript are widely used on the web; Python is strong in AI, data, and backend; Java and C# remain highly relevant in enterprise systems. The best choice depends on your goals.',
  },
  {
    id: 'mkt-python',
    section: '4.1',
    category: 'mercado_tech',
    keywords: ['vale a pena aprender python', 'python'],
    questionPt: 'Vale a pena aprender Python?',
    answerPt:
      'Sim. Python é utilizado em inteligência artificial, automação, backend, análise de dados e machine learning.',
    answerEn:
      'Yes. Python is widely used in artificial intelligence, automation, backend engineering, data analytics, and machine learning.',
  },
  {
    id: 'mkt-react',
    section: '4.1',
    category: 'mercado_tech',
    keywords: ['react ainda vale a pena', 'react'],
    questionPt: 'React ainda vale a pena?',
    answerPt:
      'Sim. React continua relevante para interfaces web, frequentemente combinado com TypeScript e ferramentas do ecossistema JavaScript.',
    answerEn:
      'Yes. React remains highly relevant for web interfaces, frequently paired with TypeScript and modern JavaScript ecosystem tools.',
  },
  {
    id: 'mkt-highest-paying',
    section: '4.1',
    category: 'mercado_tech',
    keywords: ['qual tecnologia paga mais', 'maior salario', 'highest paying'],
    questionPt: 'Qual tecnologia paga mais?',
    answerPt:
      'Não existe tecnologia que garanta maior remuneração. Salário depende de experiência, localização, empresa, complexidade e capacidade de resolver problemas. IA, cloud, segurança, arquitetura e dados podem oferecer oportunidades interessantes.',
    answerEn:
      'No single technology guarantees higher compensation. Salary depends on experience, location, company, complexity, and problem-solving impact. AI, cloud, security, architecture, and data often offer strong opportunities.',
  },
  {
    id: 'mkt-ai-replace-devs',
    section: '4.1',
    category: 'mercado_tech',
    keywords: ['ia vai acabar', 'empregos programadores', 'substituir desenvolvedores', 'ai replace developers'],
    questionPt: 'A IA vai acabar com empregos de programadores?',
    answerPt:
      'A IA transforma o desenvolvimento, mas continuam necessários profissionais que projetem sistemas, tomem decisões técnicas, validem soluções e compreendam problemas de negócio. Saber utilizar IA com produtividade e qualidade é um diferencial.',
    answerEn:
      'AI is transforming software development, but professionals who design systems, make technical decisions, validate solutions, and understand business problems remain essential. Using AI productively with quality is a differentiator.',
  },
  {
    id: 'mkt-saturated',
    section: '4.1',
    category: 'mercado_tech',
    keywords: ['mercado saturado', 'competitivo', 'saturated'],
    questionPt: 'O mercado está saturado?',
    answerPt:
      'O mercado é competitivo, especialmente em posições de entrada. Experiência prática, especialização, comunicação e conhecimento de negócio ajudam a diferenciar profissionais.',
    answerEn:
      'The market is competitive, especially for entry-level roles. Practical experience, specialization, communication, and business acumen help professionals stand out.',
  },
  {
    id: 'sal-us-dev',
    section: '4.2',
    category: 'salarios',
    keywords: ['quanto ganha', 'salario eua', '5000 por mes', '120000 por ano', 'morar nos estados unidos', 'developer salary us'],
    questionPt: 'Salários e remuneração internacional',
    answerPt:
      'A remuneração varia por especialidade, senioridade, localização, empresa e modelo de contratação (pode ser anunciada por ano, mês ou hora — sempre verifique se é bruto ou líquido). Existem oportunidades internacionais na faixa de US$ 5.000/mês especialmente para profissionais experientes, sem garantia, pois cada empresa define requisitos e proposta. Como referência matemática, US$ 120.000/ano equivalem a uma média aritmética de US$ 10.000 brutos/mês antes de impostos e descontos.',
    answerEn:
      'Compensation varies by specialty, seniority, location, company, and contract model (it may be listed yearly, monthly, or hourly — always check gross vs. net). International remote roles exist at various levels depending on experience, with no guarantee since each company sets requirements and offers. As an arithmetic reference, US$ 120,000/year averages US$ 10,000 gross/month before taxes and deductions.',
  },
  {
    id: 'feature-english-mock-interviews',
    section: '4.3 / 6.3',
    category: 'entrevistas',
    keywords: [
      'praticar entrevistas em ingles',
      'praticar entrevista em ingles',
      'entrevistas em ingles',
      'entrevista em ingles',
      'entrevistas simuladas em ingles',
      'simulacao de entrevista em ingles',
      'simular entrevista',
      'mock interview',
      'practice english interviews',
      'english interview practice',
    ],
    questionPt: 'Tem como praticar entrevistas em inglês na Codejobs?',
    answerPt:
      'Sim! Na Codejobs temos entrevistas simuladas em inglês para ajudar você a se preparar para processos seletivos internacionais, porém esse recurso está disponível somente no plano pago (assinatura a partir de US$ 2,99). Você pode conferir os detalhes e fazer sua assinatura diretamente no site oficial: https://www.codejobs.com.br/',
    answerEn:
      'Yes! Codejobs offers simulated interviews in English to help you prepare for international hiring processes, available exclusively on the paid plan (starting at US$ 2.99). You can view details and subscribe directly on the official website: https://www.codejobs.com.br/',
  },
  {
    id: 'eng-international',
    section: '4.3',
    category: 'ingles',
    keywords: ['ingles', 'fluente', 'intermediario', 'english fluent'],
    questionPt: 'Inglês e carreira internacional',
    answerPt:
      'A exigência de inglês depende da vaga. Muitas empresas exigem comunicação em inglês para reuniões, documentação e colaboração; algumas aceitam nível intermediário, desde que você consiga compreender requisitos, explicar decisões técnicas e participar de reuniões. Na Codejobs, também oferecemos entrevistas simuladas em inglês como recurso exclusivo do plano pago (a partir de US$ 2,99 no site oficial https://www.codejobs.com.br/).',
    answerEn:
      'English requirements depend on the role. Many companies require English communication for meetings, documentation, and collaboration; some accept intermediate proficiency if you can understand requirements, explain technical decisions, and participate in meetings. Codejobs also offers simulated interviews in English exclusively on the paid plan (starting at US$ 2.99 at https://www.codejobs.com.br/).',
  },
  {
    id: 'cv-portfolio-github',
    section: '4.4',
    category: 'curriculo_portfolio',
    keywords: ['curriculo', 'cv', 'github', 'portfolio', 'resume'],
    questionPt: 'Currículo, portfólio e GitHub',
    answerPt:
      'Para um bom currículo, inclua resumo profissional, especialidades, tecnologias, experiências com resultados concretos, projetos relevantes, formação, certificações, idiomas e links para GitHub, LinkedIn e portfólio. O GitHub não é obrigatório para todas as vagas, mas um perfil organizado demonstra experiência prática. Um portfólio reúne aplicações, repositórios, demonstrações, estudos de caso e resultados.',
    answerEn:
      'A strong resume includes a professional summary, specialties, technologies, experience with concrete results, relevant projects, education, certifications, languages, and links to GitHub, LinkedIn, and portfolio. GitHub is not mandatory for every role, but a well-organized profile showcases hands-on skills.',
  },
  {
    id: 'int-technical-topics',
    section: '4.5',
    category: 'entrevistas',
    keywords: ['entrevista tecnica', 'system design', 'rest', 'graphql'],
    questionPt: 'Entrevistas técnicas, System Design e REST vs GraphQL',
    answerPt:
      'Na Codejobs oferecemos entrevistas simuladas em inglês como recurso exclusivo do plano pago (a partir de US$ 2,99 em https://www.codejobs.com.br/), além de eu poder tirar suas dúvidas técnicas sobre JavaScript, React, Node.js, Python, Java, SQL, AWS, DevOps, System Design e AI. System Design é o processo de projetar arquitetura considerando escalabilidade, disponibilidade, segurança, desempenho e manutenção. Já REST organiza comunicação por recursos e endpoints, enquanto GraphQL permite ao cliente solicitar exatamente os campos necessários.',
    answerEn:
      'Codejobs offers simulated interviews in English exclusively on the paid plan (starting at US$ 2.99 at https://www.codejobs.com.br/), and I can also answer technical questions on JavaScript, React, Node.js, Python, Java, SQL, AWS, DevOps, System Design, and AI. System Design focuses on scalability, availability, security, performance, and maintainability. REST organizes communication by resources/endpoints, whereas GraphQL lets clients request exact fields.',
  },
  {
    id: 'career-contracts',
    section: '4.6',
    category: 'contratos',
    keywords: ['clt', 'pj', 'contractor', 'duas empresas', 'ganhar mais', 'imposto', 'tributario', 'visto'],
    questionPt: 'Mudança de carreira e modelos contratuais (CLT, PJ, Contractor)',
    answerPt:
      'CLT é vínculo empregatício regido pela legislação brasileira; PJ envolve prestação por pessoa jurídica; Contractor internacional geralmente é prestação de serviços para empresa estrangeira. Direitos, impostos e responsabilidades variam. Sobre trabalhar para duas empresas, depende dos contratos, políticas internas, legislação e conflitos de interesse. Para questões jurídicas, tributárias ou migratórias específicas, consulte um profissional habilitado.',
    answerEn:
      'CLT is formal Brazilian employment; PJ involves contracting through a Brazilian legal entity; international Contractor generally means providing services to a foreign company. Rights, taxes, and obligations vary. Working for two companies depends on contracts, company policies, applicable laws, and conflicts of interest. For specific legal, tax, or immigration advice, consult a qualified professional.',
  },
  {
    id: 'sales-b2c-pricing-access',
    section: '6.3',
    category: 'vendas_b2c',
    keywords: [
      'preciso pagar',
      'e gratuito',
      'gratuito',
      'de graca',
      'acesso as vagas',
      'quais os planos',
      'planos existentes',
      'valores dos planos',
      'quanto custa',
      'assinatura',
      'valor',
      'preco',
      'is it free',
      'do i need to pay',
      'what plans',
    ],
    questionPt: 'Quais os planos existentes, valores e preciso pagar para ter acesso às vagas?',
    answerPt:
      'Para ter acesso às vagas e aos recursos da plataforma Codejobs (como as entrevistas simuladas em inglês), é necessária uma assinatura paga (a partir de US$ 2,99). Para consultar todos os planos existentes, benefícios incluídos e valores atualizados — além de realizar sua assinatura — acesse diretamente o site oficial da Codejobs: https://www.codejobs.com.br/',
    answerEn:
      'Access to jobs and platform features on Codejobs (including simulated interviews in English) requires a paid subscription (starting at US$ 2.99). To view all currently available plans, included benefits, and updated pricing — and to subscribe — please visit the official Codejobs website directly: https://www.codejobs.com.br/',
  },
  {
    id: 'sales-b2c-objections',
    section: '6.4',
    category: 'vendas_b2c',
    keywords: ['por que pagar', 'vagas gratuitas', 'esta caro', 'vou pensar', 'ja tenho linkedin', 'garantia de vaga', 'why pay', 'linkedin'],
    questionPt: 'Objeções comerciais B2C',
    answerPt:
      'Existem sites gratuitos e o LinkedIn é uma ferramenta importante; a proposta da Codejobs é complementar sua presença reunindo oportunidades de tecnologia em um ambiente profissional focado em networking, projetos, comunidades e visibilidade. Nenhuma plataforma pode garantir contratação — a decisão depende da empresa e do processo seletivo. Você pode consultar os planos oficiais disponíveis no momento para avaliar com tranquilidade qual opção faz sentido para o seu momento.',
    answerEn:
      'Free job boards exist and LinkedIn is valuable; Codejobs complements your presence with a tech-focused environment combining opportunities, networking, projects, communities, and career visibility. No platform can guarantee hiring, as that depends on the hiring company and selection process. Feel free to review the current official plans at your own pace.',
  },
  {
    id: 'sales-b2b-overview',
    section: '7.1-7.3',
    category: 'vendas_b2b',
    keywords: ['anunciar vaga', 'empresa', 'recrutamento', 'contratar desenvolvedor', 'b2b', 'recruiter', 'post a job', 'hire developers'],
    questionPt: 'Atendimento empresarial B2B e divulgação de vagas',
    answerPt:
      'A Codejobs também atende empresas que desejam encontrar profissionais de tecnologia, aproximando recrutadores e empresas de desenvolvedores e especialistas. Para anunciar vagas ou explorar recursos de busca, realize o cadastro no ambiente empresarial da Codejobs e consulte os planos e recursos empresariais disponíveis no momento.',
    answerEn:
      'Codejobs also serves companies looking to hire technology professionals, connecting recruiters and hiring teams with developers and specialists. To post jobs or explore search features, register your company in the Codejobs business environment and check the current B2B plans and services.',
  },
  {
    id: 'support-access-billing',
    section: '8',
    category: 'suporte',
    keywords: ['nao consigo entrar', 'esqueci senha', 'cancelar', 'pagamento recusado', 'cobranca duplicada', 'mudar plano', 'excluir conta', 'password', 'cancel subscription'],
    questionPt: 'Suporte técnico, financeiro e operacional',
    answerPt:
      'Para login ou senha esquecida, utilize o fluxo oficial de recuperação de senha da Codejobs. Para gerenciar, alterar ou cancelar sua assinatura, acesse a área oficial de planos e assinaturas. Em problemas de pagamento, nunca envie dados completos de cartão ou senha no chat — confira o status na área oficial e, em caso de cobrança duplicada, erro persistente ou exclusão de conta/privacidade, encaminhamos sua solicitação à equipe especializada.',
    answerEn:
      'For login or forgotten password issues, use the official Codejobs password recovery flow. To manage, change, or cancel a subscription, visit the official plans and subscriptions area. Never share full card details or passwords in chat — for duplicate charges, persistent errors, or account deletion/privacy requests, we escalate directly to our specialized team.',
  },
];

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s#+.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOPWORDS = new Set([
  'a', 'o', 'e', 'de', 'do', 'da', 'em', 'um', 'uma', 'para', 'com', 'que', 'por',
  'se', 'na', 'no', 'os', 'as', 'como', 'quero', 'saber', 'funciona', 'tudo', 'isso',
  'the', 'is', 'are', 'to', 'of', 'in', 'for', 'and', 'or', 'how', 'what', 'can', 'i',
]);

export function searchKnowledgeBase(query: string, limit = 3): KnowledgeArticle[] {
  const normalizedQuery = normalizeText(query);
  if (!normalizedQuery) return [];

  const tokens = normalizedQuery
    .split(' ')
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));

  const scored = CODEJOBS_KNOWLEDGE_BASE.map((article) => {
    let score = 0;
    const searchable = normalizeText(
      `${article.questionPt} ${article.keywords.join(' ')} ${article.answerPt} ${article.answerEn}`
    );

    for (const kw of article.keywords) {
      const nkw = normalizeText(kw);
      if (normalizedQuery.includes(nkw)) {
        score += 10;
      }
    }

    for (const token of tokens) {
      if (searchable.includes(token)) {
        score += 2;
      }
    }

    return { article, score };
  })
    .filter((entry) => entry.score >= 6)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored.map((s) => s.article);
}
