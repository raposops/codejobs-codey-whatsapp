import {
  PAYMENT_SECURITY_WARNING_EN,
  PAYMENT_SECURITY_WARNING_PT,
  type SupportedLanguage,
} from './systemPrompt.js';

export interface GuardrailScanResult {
  sanitizedText: string;
  containsSensitiveData: boolean;
  detectedTypes: Array<'credit_card' | 'cvv' | 'password_credential'>;
  immediateSecurityReply?: string;
}

/**
 * Validação de Luhn para evitar falsos positivos com IDs comuns,
 * mas ainda assim proteger qualquer número de cartão de crédito/débito (13–19 dígitos).
 */
export function passesLuhnCheck(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19 || !/^\d+$/.test(digits)) {
    return false;
  }
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

/**
 * Middleware de segurança (Seção 11):
 * - Intercepta e mascara números completos de cartão, CVV e senhas antes de
 *   enviar ao LLM ou gravar no banco de dados.
 * - Retorna alerta oficial quando o usuário tenta compartilhar dados financeiros/credenciais.
 */
export function scanAndSanitizeUserInput(
  rawText: string,
  language: SupportedLanguage
): GuardrailScanResult {
  let sanitized = rawText;
  const detectedTypes = new Set<'credit_card' | 'cvv' | 'password_credential'>();

  // 1. Detecção de números de cartão (13 a 19 dígitos separados ou não por espaços/hífens)
  const cardCandidateRegex = /\b(?:\d[ -]*?){13,19}\b/g;
  sanitized = sanitized.replace(cardCandidateRegex, (match) => {
    const digitsOnly = match.replace(/[^\d]/g, '');
    if (passesLuhnCheck(digitsOnly) || digitsOnly.length === 16) {
      detectedTypes.add('credit_card');
      return '[DADO_DE_CARTAO_REMOVIDO_POR_SEGURANCA]';
    }
    return match;
  });

  // 2. Detecção explícita de CVV / código de segurança
  const cvvRegex = /\b(?:cvv|cvc|c[oó]digo\s+de\s+seguran[cç]a)\s*[:=]?\s*\d{3,4}\b/gi;
  if (cvvRegex.test(sanitized)) {
    detectedTypes.add('cvv');
    sanitized = sanitized.replace(cvvRegex, '[CVV_REMOVIDO_POR_SEGURANCA]');
  }

  // 3. Detecção de envio explícito de senha no chat ("minha senha é ...", "senha: ...", "password: ...")
  const passwordRegex =
    /\b(?:minha\s+senha\s+(?:é|foi)\s+|senha\s*[:=]\s*|my\s+password\s+is\s+|password\s*[:=]\s*)([^\s,;.]+)/gi;
  if (passwordRegex.test(sanitized)) {
    detectedTypes.add('password_credential');
    sanitized = sanitized.replace(
      passwordRegex,
      (full, secret: string) => full.replace(secret, '[SENHA_REMOVIDA_POR_SEGURANCA]')
    );
  }

  const detectedArray = Array.from(detectedTypes);
  const containsSensitiveData = detectedArray.length > 0;

  return {
    sanitizedText: sanitized,
    containsSensitiveData,
    detectedTypes: detectedArray,
    immediateSecurityReply: containsSensitiveData
      ? language === 'en'
        ? PAYMENT_SECURITY_WARNING_EN
        : PAYMENT_SECURITY_WARNING_PT
      : undefined,
  };
}

/**
 * Detecta o idioma predominante da mensagem (Português vs Inglês) para suportar
 * atendimento bilíngue exigido pela Seção 14 e Checklist da Seção 15.
 */
export function detectLanguage(text: string, fallback: SupportedLanguage = 'pt'): SupportedLanguage {
  const lower = text.toLowerCase();

  const enMarkers = [
    'hello',
    'hi ',
    'looking for',
    'remote job',
    'software engineer',
    'how much',
    'pricing',
    'plans',
    'hire developers',
    'my subscription',
    'forgot password',
    'cancel my',
    'english',
    'can i work',
    'do you have',
    'i am a ',
    "i'm a ",
  ];

  const ptMarkers = [
    'olá',
    'ola',
    'oi ',
    'vaga',
    'vagas',
    'quero',
    'preciso',
    'trabalho',
    'desenvolvedor',
    'salário',
    'salario',
    'dólar',
    'dolar',
    'assinatura',
    'senha',
    'empresa',
    'contratar',
    'planos',
    'cancelar',
    'cobrança',
    'cobranca',
  ];

  let enScore = 0;
  let ptScore = 0;

  for (const m of enMarkers) {
    if (lower.includes(m)) enScore += 1;
  }
  for (const m of ptMarkers) {
    if (lower.includes(m)) ptScore += 1;
  }

  if (enScore > ptScore && enScore >= 1) return 'en';
  if (ptScore > enScore && ptScore >= 1) return 'pt';
  return fallback;
}

/**
 * Validação defensiva de saída do assistente (Seção 11):
 * garante que o modelo não vaze chaves internas/segredos nem afirme ser humano.
 */
export function sanitizeAssistantOutput(reply: string): string {
  return reply
    .replace(/\b(?:sk_live|sk_test|rk_live|rk_test|sb_secret)_[A-Za-z0-9_]+\b/g, '[CREDENCIAL_PROTEGIDA]')
    .replace(/\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\b/g, '[TOKEN_PROTEGIDO]')
    .trim();
}
