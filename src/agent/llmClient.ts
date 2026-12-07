import { GoogleGenAI, type Content, type FunctionDeclaration, Type } from '@google/genai';
import OpenAI from 'openai';
import type { AppEnv } from '../config/env.js';
import type { ToolDefinition } from '../tools/definitions.js';

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  toolCallId?: string;
  toolName?: string;
  toolCalls?: LlmToolCall[];
  rawProviderParts?: unknown;
}

export interface LlmToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface LlmTurnResult {
  text: string | null;
  toolCalls: LlmToolCall[];
  rawProviderParts?: unknown;
}

export interface LlmClient {
  generateTurn(params: {
    systemPrompt: string;
    messages: LlmMessage[];
    tools: ToolDefinition[];
  }): Promise<LlmTurnResult>;
}

function mapJsonSchemaTypeToGemini(typeStr: string): Type {
  switch (typeStr) {
    case 'string':
      return Type.STRING;
    case 'number':
      return Type.NUMBER;
    case 'integer':
      return Type.INTEGER;
    case 'boolean':
      return Type.BOOLEAN;
    case 'array':
      return Type.ARRAY;
    default:
      return Type.OBJECT;
  }
}

function convertSchemaToGemini(schema: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  if (typeof schema.type === 'string') {
    result.type = mapJsonSchemaTypeToGemini(schema.type);
  }
  if (typeof schema.description === 'string') {
    result.description = schema.description;
  }
  if (Array.isArray(schema.enum)) {
    result.enum = schema.enum;
  }
  if (schema.items && typeof schema.items === 'object') {
    result.items = convertSchemaToGemini(schema.items as Record<string, unknown>);
  }
  if (schema.properties && typeof schema.properties === 'object') {
    const props: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(schema.properties as Record<string, unknown>)) {
      props[k] = convertSchemaToGemini(v as Record<string, unknown>);
    }
    result.properties = props;
  }
  if (Array.isArray(schema.required)) {
    result.required = schema.required;
  }
  return result;
}

/**
 * Provedor oficial Google Gemini (`@google/genai`) com Function Calling nativo.
 */
export class GeminiLlmClient implements LlmClient {
  private readonly ai: GoogleGenAI;
  private readonly model: string;

  constructor(apiKey: string, model: string) {
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY é obrigatório quando LLM_PROVIDER=gemini.');
    }
    this.ai = new GoogleGenAI({ apiKey });
    this.model = model;
  }

  private isRetryableError(err: unknown): boolean {
    const msg = err instanceof Error ? err.message : String(err);
    const status = (err as { status?: number } | null)?.status;
    return (
      status === 429 ||
      status === 500 ||
      status === 502 ||
      status === 503 ||
      status === 504 ||
      msg.includes('"code":503') ||
      msg.includes('"code":429') ||
      msg.includes('UNAVAILABLE') ||
      msg.includes('RESOURCE_EXHAUSTED') ||
      msg.includes('fetch failed')
    );
  }

  private async sleep(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  public async generateTurn(params: {
    systemPrompt: string;
    messages: LlmMessage[];
    tools: ToolDefinition[];
  }): Promise<LlmTurnResult> {
    const contents: Content[] = [];

    for (const msg of params.messages) {
      if (msg.role === 'user') {
        contents.push({ role: 'user', parts: [{ text: msg.content }] });
      } else if (msg.role === 'assistant') {
        if (Array.isArray(msg.rawProviderParts) && msg.rawProviderParts.length > 0) {
          contents.push({
            role: 'model',
            parts: msg.rawProviderParts as Content['parts'],
          });
        } else {
          const parts: Array<Record<string, unknown>> = [];
          if (msg.content) parts.push({ text: msg.content });
          if (msg.toolCalls) {
            for (const tc of msg.toolCalls) {
              parts.push({ functionCall: { name: tc.name, args: tc.arguments } });
            }
          }
          contents.push({ role: 'model', parts: parts as Content['parts'] });
        }
      } else if (msg.role === 'tool' && msg.toolName) {
        let parsed: Record<string, unknown> = { result: msg.content };
        try {
          parsed = JSON.parse(msg.content) as Record<string, unknown>;
        } catch {
          // mantém fallback
        }
        contents.push({
          role: 'user',
          parts: [
            {
              functionResponse: {
                name: msg.toolName,
                response: parsed,
              },
            },
          ],
        });
      }
    }

    const functionDeclarations: FunctionDeclaration[] = params.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      parameters: convertSchemaToGemini(tool.parameters as unknown as Record<string, unknown>),
    }));

    const retryDelaysMs = [1000, 2500, 5000];
    let response: Awaited<ReturnType<GoogleGenAI['models']['generateContent']>> | undefined;
    let lastError: unknown;

    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
      try {
        response = await this.ai.models.generateContent({
          model: this.model,
          contents,
          config: {
            systemInstruction: params.systemPrompt,
            temperature: 0.25,
            tools: [{ functionDeclarations }],
          },
        });
        break;
      } catch (err) {
        lastError = err;
        if (attempt < retryDelaysMs.length && this.isRetryableError(err)) {
          const waitMs = retryDelaysMs[attempt];
          console.warn(
            `[GeminiLlmClient] Erro transitório na tentativa ${attempt + 1}; tentando novamente em ${waitMs}ms...`
          );
          await this.sleep(waitMs);
          continue;
        }
        throw err;
      }
    }

    if (!response) {
      throw lastError ?? new Error('Gemini returned empty response');
    }

    const rawParts = response.candidates?.[0]?.content?.parts ?? [];
    const toolCalls: LlmToolCall[] = [];
    const textPieces: string[] = [];

    for (let idx = 0; idx < rawParts.length; idx++) {
      const part = rawParts[idx] as Record<string, unknown>;
      if (part.functionCall && typeof part.functionCall === 'object') {
        const fc = part.functionCall as { name?: string; args?: Record<string, unknown> };
        toolCalls.push({
          id: `gemini-call-${Date.now()}-${idx}`,
          name: fc.name ?? '',
          arguments: fc.args ?? {},
        });
      } else if (typeof part.text === 'string' && !part.thought) {
        textPieces.push(part.text);
      }
    }

    return {
      text: textPieces.length > 0 ? textPieces.join('') : null,
      toolCalls,
      rawProviderParts: rawParts,
    };
  }
}

/**
 * Provedor alternativo OpenAI (`openai`) com Function Calling nativo.
 */
export class OpenAiLlmClient implements LlmClient {
  private readonly client: OpenAI;
  private readonly model: string;

  constructor(apiKey: string, model: string) {
    if (!apiKey) {
      throw new Error('OPENAI_API_KEY é obrigatório quando LLM_PROVIDER=openai.');
    }
    this.client = new OpenAI({ apiKey });
    this.model = model;
  }

  public async generateTurn(params: {
    systemPrompt: string;
    messages: LlmMessage[];
    tools: ToolDefinition[];
  }): Promise<LlmTurnResult> {
    const openAiMessages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: params.systemPrompt },
    ];

    for (const msg of params.messages) {
      if (msg.role === 'user') {
        openAiMessages.push({ role: 'user', content: msg.content });
      } else if (msg.role === 'assistant') {
        openAiMessages.push({
          role: 'assistant',
          content: msg.content || null,
          ...(msg.toolCalls && msg.toolCalls.length > 0
            ? {
                tool_calls: msg.toolCalls.map((tc) => ({
                  id: tc.id,
                  type: 'function' as const,
                  function: {
                    name: tc.name,
                    arguments: JSON.stringify(tc.arguments),
                  },
                })),
              }
            : {}),
        });
      } else if (msg.role === 'tool' && msg.toolCallId) {
        openAiMessages.push({
          role: 'tool',
          tool_call_id: msg.toolCallId,
          content: msg.content,
        });
      }
    }

    const completion = await this.client.chat.completions.create({
      model: this.model,
      temperature: 0.25,
      messages: openAiMessages,
      tools: params.tools.map((t) => ({
        type: 'function' as const,
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      })),
    });

    const choice = completion.choices[0]?.message;
    const toolCalls: LlmToolCall[] = (choice?.tool_calls ?? [])
      .filter((tc) => tc.type === 'function')
      .map((tc) => ({
        id: tc.id,
        name: tc.function.name,
        arguments: JSON.parse(tc.function.arguments || '{}') as Record<string, unknown>,
      }));

    return {
      text: choice?.content ?? null,
      toolCalls,
    };
  }
}

export function createLlmClient(env: AppEnv): LlmClient | null {
  if (env.LLM_PROVIDER === 'gemini') {
    return new GeminiLlmClient(env.GEMINI_API_KEY, env.GEMINI_MODEL);
  }
  if (env.LLM_PROVIDER === 'openai') {
    return new OpenAiLlmClient(env.OPENAI_API_KEY, env.OPENAI_MODEL);
  }
  return null; // Modo sandbox determinístico (sem API key) tratado no orquestrador
}
