import type { AppEnv } from '../config/env.js';
import { formatForWhatsApp } from './formatter.js';

/**
 * Cliente oficial da Evolution API v2 para o agente Codey.
 * Endpoints suportados:
 * - POST /message/sendText/{instance}
 * - POST /chat/markMessageAsRead/{instance}
 * - GET  /instance/connectionState/{instance}
 */
export class EvolutionApiClient {
  private readonly env: AppEnv;

  constructor(env: AppEnv) {
    this.env = env;
  }

  public isConfigured(): boolean {
    return Boolean(
      this.env.EVOLUTION_API_URL &&
        this.env.EVOLUTION_API_KEY &&
        this.env.EVOLUTION_INSTANCE_NAME
    );
  }

  private get baseUrl(): string {
    return this.env.EVOLUTION_API_URL.trim()
      .replace(/\/manager\/?$/i, '')
      .replace(/\/+$/, '');
  }

  private get instance(): string {
    return encodeURIComponent(this.env.EVOLUTION_INSTANCE_NAME);
  }

  private get authHeaders(): Record<string, string> {
    return {
      apikey: this.env.EVOLUTION_API_KEY,
      'Content-Type': 'application/json',
    };
  }

  public async checkConnectionState(): Promise<{ configured: boolean; state: string }> {
    if (!this.isConfigured()) {
      return { configured: false, state: 'sandbox_unconfigured' };
    }
    try {
      const response = await fetch(
        `${this.baseUrl}/instance/connectionState/${this.instance}`,
        {
          method: 'GET',
          headers: this.authHeaders,
        }
      );
      if (!response.ok) {
        return { configured: true, state: `http_${response.status}` };
      }
      const data = (await response.json()) as { instance?: { state?: string }; state?: string };
      return {
        configured: true,
        state: data.instance?.state ?? data.state ?? 'unknown',
      };
    } catch (err) {
      const msg =
        err instanceof Error
          ? `${err.message}${err.cause ? ` (${String(err.cause)})` : ''}`
          : String(err);
      return { configured: true, state: `unreachable: ${msg}` };
    }
  }

  public async markMessageAsRead(remoteJid: string, messageId: string): Promise<void> {
    if (!this.isConfigured() || !remoteJid || !messageId) return;
    try {
      await fetch(`${this.baseUrl}/chat/markMessageAsRead/${this.instance}`, {
        method: 'POST',
        headers: this.authHeaders,
        body: JSON.stringify({
          readMessages: [
            {
              remoteJid,
              fromMe: false,
              id: messageId,
            },
          ],
        }),
      });
    } catch {
      // Falha ao marcar como lida não deve bloquear o envio da resposta ao cliente
    }
  }

  public async sendTextMessage(toNumberOrJid: string, text: string): Promise<void> {
    if (!text.trim()) return;
    const chunks = formatForWhatsApp(text);
    const number = toNumberOrJid.endsWith('@s.whatsapp.net')
      ? toNumberOrJid.replace('@s.whatsapp.net', '')
      : toNumberOrJid;

    if (!this.isConfigured()) {
      console.info(`[Evolution API Sandbox Outbound -> ${number}]:\n${chunks.join('\n---\n')}`);
      return;
    }

    for (const chunk of chunks) {
      const response = await fetch(`${this.baseUrl}/message/sendText/${this.instance}`, {
        method: 'POST',
        headers: this.authHeaders,
        body: JSON.stringify({
          number,
          text: chunk,
          delay: this.env.EVOLUTION_TYPING_DELAY_MS,
          linkPreview: true,
        }),
      });

      if (!response.ok) {
        const body = await response.text();
        throw new Error(`Evolution API sendText error (${response.status}): ${body}`);
      }
    }
  }
}
