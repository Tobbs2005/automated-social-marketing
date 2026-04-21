import { z } from "zod";

const EnvSchema = z.object({
  // ---- Posting ----
  UPLOAD_POST_API_KEY: z.string().optional(),

  // ---- AI ----
  ELEVENLABS_API_KEY: z.string().optional(),
  ELEVENLABS_DEFAULT_VOICE_ID: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),

  // ---- Google Drive ----
  // Service account JSON with read access to the folders you attach to accounts.
  // Share each Drive folder with the service account email as Viewer.
  GOOGLE_SERVICE_ACCOUNT_JSON_PATH: z.string().default("./secrets/drive-sa.json"),

  // ---- College Scorecard (US Dept of Ed) ----
  // Free key from https://api.data.gov/signup/. DEMO_KEY works for light use
  // but is rate-limited to 30 req/hr — grab a real one to scale.
  COLLEGE_SCORECARD_API_KEY: z.string().default("DEMO_KEY"),

  // ---- Unsplash ----
  // Free from https://unsplash.com/developers — 50 req/hr. Used for high-quality
  // campus photos. If unset we fall back to Wikipedia, which works but looks
  // inconsistent (sometimes pulls seals or random article images).
  UNSPLASH_ACCESS_KEY: z.string().optional(),

  // ---- Local infra ----
  DATABASE_URL: z.string().default("file:./data/social.db"),

  // ---- App ----
  NEXT_PUBLIC_APP_URL: z.string().default("http://localhost:3000"),

  // ---- Analytics ----
  POSTHOG_API_KEY: z.string().optional(),
  POSTHOG_HOST: z.string().default("https://us.i.posthog.com"),

  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
});

export type Env = z.infer<typeof EnvSchema>;

function loadEnv(): Env {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error("Invalid environment configuration:");
    for (const issue of parsed.error.issues) {
      console.error(`  - ${issue.path.join(".")}: ${issue.message}`);
    }
    throw new Error("Invalid environment configuration. See .env.example.");
  }
  return parsed.data;
}

export const env = loadEnv();

export function sqlitePathFromDatabaseUrl(url: string): string {
  return url.startsWith("file:") ? url.slice("file:".length) : url;
}
