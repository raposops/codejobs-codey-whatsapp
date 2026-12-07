import crypto from 'node:crypto';
import type { CodeyOrchestrator } from '../agent/codeyOrchestrator.js';
import type { AppEnv } from '../config/env.js';
import type { EvolutionApiClient } from './whatsappClient.js';

export interface EvolutionInnerMessage {
  conversation?: string;
  extendedTextMessage?: { text?: string };
  buttonsResponseMessage?: { selectedDisplayText?: string };
  listResponseMessage?: { title?: string };
  imageMessage?: { caption?: string };
  videoMessage?: { caption?: string };
  documentMessage?: { caption?: string };
  audioMessage?: Record<string, unknown>;
  stickerMessage?: Record<string, unknown>;
  ephemeralMessage?: { message?: EvolutionInnerMessage };
  viewOnceMessage?: { message?: EvolutionInnerMessage };
  viewOnceMessageV2?: { message?: EvolutionInnerMessage };
  documentWithCaptionMessage?: { message?: EvolutionInnerMessage };
  editedMessage?: {
    message?: {
      protocolMessage?: {
        editedMessage?: EvolutionInnerMessage;
      };
    };
  };
}

export interface EvolutionMessageData {
  key?: {
    remoteJid?: string;
    remoteJidAlt?: string;
    participant?: string;
    fromMe?: boolean;
    id?: string;
  };
  pushName?: string;
  messageType?: string;
  message?: EvolutionInnerMessage;
  messageTimestamp?: number | string;
}

export interface EvolutionWebhookPayload {
  event?: string;
  instance?: string;
  apikey?: string;
  data?: EvolutionMessageData | { messages?: EvolutionMessageData[] };
}

export interface ExtractedEvolutionMessage {
  messageId: string;
  remoteJid: string;
  replyTargetJid: string;
  waUserId: string;
  text: string;
  isUnsupportedMedia?: boolean;
  pushName?: string;
}

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Valida a autenticidade do webhook recebido da Evolution API v2.
 * Aceita o segredo configurado via header `x-webhook-secret`, header `apikey`
 * ou campo `apikey` no corpo JSON enviado pela Evolution API.
 */
export function verifyEvolutionWebhookAuth(params: {
  webhookSecretHeader?: string;
  apiKeyHeader?: string;
  payloadApiKey?: string;
  expectedSecret: string;
}): boolean {
  if (!params.expectedSecret) return false;

  const candidates = [
    params.webhookSecretHeader,
    params.apiKeyHeader,
    params.payloadApiKey,
  ].filter((v): v is string => Boolean(v));

  return candidates.some((candidate) => safeCompare(candidate, params.expectedSecret));
}

/**
 * Desempacota recursivamente envelopes do WhatsApp/Baileys como:
 * - ephemeralMessage (mensagens temporárias ativadas no celular do cliente)
 * - viewOnceMessage / viewOnceMessageV2
 * - documentWithCaptionMessage
 * - editedMessage
 */
function unwrapEvolutionMessage(
  msg: EvolutionInnerMessage | undefined,
  depth = 0
): EvolutionInnerMessage | undefined {
  if (!msg || depth > 5) return msg;
  if (msg.ephemeralMessage?.message) {
    return unwrapEvolutionMessage(msg.ephemeralMessage.message, depth + 1);
  }
  if (msg.viewOnceMessage?.message) {
    return unwrapEvolutionMessage(msg.viewOnceMessage.message, depth + 1);
  }
  if (msg.viewOnceMessageV2?.message) {
    return unwrapEvolutionMessage(msg.viewOnceMessageV2.message, depth + 1);
  }
  if (msg.documentWithCaptionMessage?.message) {
    return unwrapEvolutionMessage(msg.documentWithCaptionMessage.message, depth + 1);
  }
  if (msg.editedMessage?.message?.protocolMessage?.editedMessage) {
    return unwrapEvolutionMessage(
      msg.editedMessage.message.protocolMessage.editedMessage,
      depth + 1
    );
  }
  return msg;
}

function extractTextFromEvolutionMessage(rawMsg: EvolutionInnerMessage | undefined): {
  text: string;
  isUnsupportedMedia: boolean;
} {
  const msg = unwrapEvolutionMessage(rawMsg);
  if (!msg) return { text: '', isUnsupportedMedia: false };

  const text = (
    msg.conversation ??
    msg.extendedTextMessage?.text ??
    msg.buttonsResponseMessage?.selectedDisplayText ??
    msg.listResponseMessage?.title ??
    msg.imageMessage?.caption ??
    msg.videoMessage?.caption ??
    msg.documentMessage?.caption ??
    ''
  ).trim();

  if (text) {
    return { text, isUnsupportedMedia: false };
  }

  const hasMediaWithoutText = Boolean(
    msg.audioMessage || msg.imageMessage || msg.videoMessage || msg.documentMessage
  );

  return { text: '', isUnsupportedMedia: hasMediaWithoutText };
}

/**
 * Extrai apenas mensagens válidas 1:1 de clientes no evento `messages.upsert` da Evolution API v2.
 * Regras de proteção:
 * - Ignora eventos que não sejam `messages.upsert` / `MESSAGES_UPSERT`.
 * - Ignora mensagens enviadas pelo próprio número (`fromMe: true`) para evitar loop infinito.
 * - Ignora grupos (`@g.us`) e listas de status (`status@broadcast`).
 * - Resolve `@lid` usando `remoteJidAlt` quando disponível.
 */
export function extractEvolutionIncomingMessages(
  payload: EvolutionWebhookPayload
): ExtractedEvolutionMessage[] {
  const normalizedEvent = (payload.event ?? '').toLowerCase().replace(/_/g, '.');
  if (normalizedEvent !== 'messages.upsert') {
    return [];
  }

  const rawList: EvolutionMessageData[] = [];
  if (payload.data) {
    if ('messages' in payload.data && Array.isArray(payload.data.messages)) {
      rawList.push(...payload.data.messages);
    } else {
      rawList.push(payload.data as EvolutionMessageData);
    }
  }

  const extracted: ExtractedEvolutionMessage[] = [];

  for (const item of rawList) {
    const key = item.key;
    if (!key?.remoteJid || !key.id) continue;

    // 1. Bloqueio de loop infinito (mensagens originadas pelo próprio agente/aparelho)
    if (key.fromMe === true) continue;

    // 2. Atendimento estritamente privado (1:1): ignora grupos e status/broadcast
    if (
      key.remoteJid.endsWith('@g.us') ||
      key.remoteJid === 'status@broadcast' ||
      key.remoteJid.endsWith('@broadcast')
    ) {
      continue;
    }

    const { text, isUnsupportedMedia } = extractTextFromEvolutionMessage(item.message);
    if (!text && !isUnsupportedMedia) {
      console.info(
        `[EvolutionWebhook] Mensagem ignorada sem texto (type=${item.messageType ?? 'unknown'}, jid=${key.remoteJid})`
      );
      continue;
    }

    // Se o WhatsApp enviou um JID `@lid` com `remoteJidAlt` (`@s.whatsapp.net`), prefere o telefone real
    const preferredJid =
      key.remoteJid.endsWith('@lid') && key.remoteJidAlt?.endsWith('@s.whatsapp.net')
        ? key.remoteJidAlt
        : key.remoteJid;

    const waUserId = preferredJid.endsWith('@s.whatsapp.net')
      ? preferredJid.replace('@s.whatsapp.net', '')
      : preferredJid;

    extracted.push({
      messageId: key.id,
      remoteJid: key.remoteJid,
      replyTargetJid: preferredJid,
      waUserId,
      text,
      isUnsupportedMedia,
      pushName: item.pushName,
    });
  }

  return extracted;
}

export async function processEvolutionWebhookPayload(params: {
  payload: EvolutionWebhookPayload;
  orchestrator: CodeyOrchestrator;
  evolutionClient: EvolutionApiClient;
  env: AppEnv;
}): Promise<{ processed: number; ignored: boolean }> {
  const incoming = extractEvolutionIncomingMessages(params.payload);
  if (incoming.length === 0) {
    return { processed: 0, ignored: true };
  }

  let processed = 0;

  for (const msg of incoming) {
    console.info(
      `[EvolutionWebhook] Processando msgId=${msg.messageId} de=${msg.waUserId} (mediaOnly=${Boolean(msg.isUnsupportedMedia)})`
    );

    await params.evolutionClient.markMessageAsRead(msg.remoteJid, msg.messageId);

    if (msg.isUnsupportedMedia) {
      await params.evolutionClient.sendTextMessage(
        msg.replyTargetJid,
        'No momento consigo atender melhor por mensagens de texto aqui no WhatsApp. Pode me escrever sua dúvida ou o que você procura na Codejobs?'
      );
      processed += 1;
      continue;
    }

    const reply = await params.orchestrator.handleIncomingMessage({
      waUserId: msg.waUserId,
      text: msg.text,
      externalMessageId: msg.messageId,
    });

    if (!reply.duplicateIgnored && reply.replyText) {
      await params.evolutionClient.sendTextMessage(msg.replyTargetJid, reply.replyText);
      console.info(
        `[EvolutionWebhook] Resposta enviada para=${msg.waUserId} (${reply.latencyMs}ms | segment=${reply.segment} | tools=${reply.toolsUsed.join(',') || 'none'})`
      );
      processed += 1;
    }
  }

  return { processed, ignored: false };
}
