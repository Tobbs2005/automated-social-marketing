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
  GOOGLE_SERVICE_ACCOUNT_JSON_PATH: z.string().default("./secrets/drive-sa.json"),
  GOOGLE_DRIVE_CAROUSEL_FOLDER_ID: z.string().optional(),
  GOOGLE_DRIVE_BROLL_FOLDER_ID: z.string().optional(),
  GOOGLE_DRIVE_AUDIO_BG_FOLDER_ID: z.string().optional(),

  // ---- Local infra ----
  DATABASE_URL: z.string().default("file:./data/social.db"),

  // ---- App ----
  NEXT_PUBLIC_APP_URL: z.string().default("http://localhost:3000"),
  ADMIN_PASSWORD: z.string().min(1, "ADMIN_PASSWORD must be set"),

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
