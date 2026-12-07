import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default('0.0.0.0'),

  DATA_ADAPTER_MODE: z.enum(['informative', 'mock', 'production']).default('informative'),

  LLM_PROVIDER: z.enum(['gemini', 'openai', 'sandbox']).default('sandbox'),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  OPENAI_API_KEY: z.string().optional().default(''),
  OPENAI_MODEL: z.string().default('gpt-4o-mini'),

  EVOLUTION_API_URL: z.string().optional().default(''),
  EVOLUTION_API_KEY: z.string().optional().default(''),
  EVOLUTION_INSTANCE_NAME: z.string().default('codejobs-codey'),
  EVOLUTION_WEBHOOK_SECRET: z.string().optional().default(''),
  EVOLUTION_ENFORCE_WEBHOOK_SECRET: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  EVOLUTION_TYPING_DELAY_MS: z.coerce.number().int().min(0).max(10000).default(1200),

  SUPABASE_URL: z.string().optional().default(''),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(''),
  SUPABASE_JOBS_VIEW: z.string().default('active_jobs_view'),
  SUPABASE_PROFILES_VIEW: z.string().default('authorized_profiles_view'),
  SUPABASE_PLANS_VIEW: z.string().default('active_plans_view'),

  CODEJOBS_SITE_URL: z.string().url().default('https://www.codejobs.com.br/'),
  CODEJOBS_B2C_SUBSCRIPTION_PRICE_LABEL: z.string().default('US$ 2,99'),
  CODEJOBS_JOBS_URL: z.string().url().default('https://www.codejobs.com.br/jobs'),
  CODEJOBS_CANDIDATES_URL: z.string().url().default('https://www.codejobs.com.br/candidates'),
  CODEJOBS_HOME_PT_URL: z.string().url().default('https://www.codejobs.com.br/pt/home'),
  CODEJOBS_PLANS_URL: z.string().url().default('https://www.codejobs.com.br/'),
  CODEJOBS_PASSWORD_RECOVERY_URL: z.string().url().default('https://www.codejobs.com.br/'),
  CODEJOBS_B2B_URL: z.string().url().default('https://www.codejobs.com.br/'),
  CODEJOBS_PRIVACY_URL: z.string().url().default('https://www.codejobs.com.br/'),

  HANDOFF_WEBHOOK_URL: z.string().optional().default(''),
  HANDOFF_WEBHOOK_SECRET: z.string().optional().default(''),
  B2B_LEAD_WEBHOOK_URL: z.string().optional().default(''),
  METRICS_API_KEY: z.string().optional().default(''),
});

export type AppEnv = z.infer<typeof envSchema>;

export function loadEnv(overrides: Record<string, string | undefined> = {}): AppEnv {
  return envSchema.parse({
    ...process.env,
    ...overrides,
  });
}

export const env: AppEnv = loadEnv();
