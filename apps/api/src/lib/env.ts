import { z } from 'zod'

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string(),
  SESSION_SECRET: z.string().min(32),
  CORS_ORIGIN: z.string().default('http://localhost:3001'),
  PORT: z.coerce.number().default(3000),
  GOOGLE_OAUTH_CLIENT_ID: z.string().min(1),
  GOOGLE_OAUTH_CLIENT_SECRET: z.string().min(1),
  GOOGLE_OAUTH_REDIRECT_URI: z.string().url(),
  GOOGLE_TOKEN_ENC_KEY: z.string().length(64),
  GOOGLE_CALENDAR_POLL_INTERVAL_SECONDS: z.coerce.number().default(120),
  // Supabase — used for the realtime broadcaster (subscribes to postgres_changes
  // via the service_role key, fans out to connected SSE clients).
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
})

export const env = EnvSchema.parse(process.env)
