import { sql } from "drizzle-orm";
import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

const createdAt = integer("created_at", { mode: "timestamp_ms" })
  .notNull()
  .default(sql`(unixepoch('now','subsec') * 1000)`);

const updatedAt = integer("updated_at", { mode: "timestamp_ms" })
  .notNull()
  .default(sql`(unixepoch('now','subsec') * 1000)`);

export const accounts = sqliteTable("accounts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  platform: text("platform", { enum: ["tiktok", "instagram"] }).notNull(),
  handle: text("handle").notNull(),
  uploadPostProfileId: text("upload_post_profile_id").notNull(),
  brandColor: text("brand_color"), // hex, used on CTA slide; null = falls back to app default
  ctaText: text("cta_text"), // per-account CTA line; null = falls back to app default
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt,
  updatedAt,
});

export const folders = sqliteTable("folders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  driveFolderId: text("drive_folder_id").notNull(),
  contentType: text("content_type", { enum: ["carousel", "broll", "audio_bg"] }).notNull(),
  createdAt,
  updatedAt,
});

export const accountFolders = sqliteTable("account_folders", {
  accountId: integer("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  folderId: integer("folder_id")
    .notNull()
    .references(() => folders.id, { onDelete: "cascade" }),
  createdAt,
});

// Cached per-school data scraped from Wikipedia + Clearbit + College Scorecard.
// Refreshed after `cacheExpiresAt` expires.
export const schools = sqliteTable("schools", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(), // stable lookup key (e.g., "arizona-state-university")
  name: text("name").notNull(),
  domain: text("domain"), // asu.edu — for Clearbit logo lookup
  city: text("city"),
  state: text("state"),
  heroImageUrl: text("hero_image_url"), // Wikipedia thumbnail
  logoUrl: text("logo_url"), // Clearbit or favicon
  wikipediaUrl: text("wikipedia_url"),
  // Raw stats; we keep numbers so the renderer can format them.
  acceptanceRate: integer("acceptance_rate"), // basis points (0-10000) to stay integer
  satMid50Low: integer("sat_mid50_low"),
  satMid50High: integer("sat_mid50_high"),
  actMid50Low: integer("act_mid50_low"),
  actMid50High: integer("act_mid50_high"),
  enrollment: integer("enrollment"),
  avgNetPrice: integer("avg_net_price"),
  // Full Scorecard payload for forward-compat fields we haven't surfaced yet.
  scorecardJson: text("scorecard_json"),
  cacheExpiresAt: integer("cache_expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt,
  updatedAt,
});

// Recurring auto-post rules. A worker cron wakes, finds due rules, and
// generates + enqueues a stylized post for each.
export const scheduleRules = sqliteTable("schedule_rules", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  accountId: integer("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  contentType: text("content_type", {
    enum: ["carousel", "stylized", "broll", "audio_video"],
  }).notNull(),
  // JSON describing how to generate a post. Shape depends on contentType —
  // see lib/rule-runner.ts for the zod discriminators.
  specJson: text("spec_json").notNull().default("{}"),
  // Simple cadence model: runs every N days at HH:MM local time.
  everyDays: integer("every_days").notNull().default(1),
  runAtLocalHHMM: text("run_at_local_hhmm").notNull().default("09:00"),
  lastRunAt: integer("last_run_at", { mode: "timestamp_ms" }),
  nextRunAt: integer("next_run_at", { mode: "timestamp_ms" }).notNull(),
  createdAt,
  updatedAt,
});

export const posts = sqliteTable("posts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  type: text("type", {
    enum: ["carousel", "stylized", "broll", "audio_video"],
  }).notNull(),
  status: text("status", {
    enum: ["draft", "rendering", "ready", "scheduled", "publishing", "published", "failed"],
  })
    .notNull()
    .default("draft"),
  hook: text("hook"),
  bodySlidesJson: text("body_slides_json"), // JSON array of slide text
  cta: text("cta"),
  caption: text("caption"),
  hashtagsJson: text("hashtags_json"), // JSON array of strings
  assetRefsJson: text("asset_refs_json"), // JSON array of Drive file IDs / local paths
  renderOutputPath: text("render_output_path"),
  scheduledAt: integer("scheduled_at", { mode: "timestamp_ms" }),
  staggerMinutes: integer("stagger_minutes").notNull().default(15),
  createdAt,
  updatedAt,
});

export const publishes = sqliteTable("publishes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  postId: integer("post_id")
    .notNull()
    .references(() => posts.id, { onDelete: "cascade" }),
  accountId: integer("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  scheduledAt: integer("scheduled_at", { mode: "timestamp_ms" }).notNull(),
  publishedAt: integer("published_at", { mode: "timestamp_ms" }),
  uploadPostJobId: text("upload_post_job_id"),
  platformPostId: text("platform_post_id"),
  platformUrl: text("platform_url"),
  captionVariant: text("caption_variant"),
  status: text("status", {
    enum: ["pending", "publishing", "published", "failed", "missed"],
  })
    .notNull()
    .default("pending"),
  error: text("error"),
  createdAt,
  updatedAt,
});

export const metrics = sqliteTable("metrics", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  publishId: integer("publish_id")
    .notNull()
    .references(() => publishes.id, { onDelete: "cascade" }),
  snapshotAt: integer("snapshot_at", { mode: "timestamp_ms" }).notNull(),
  views: integer("views").notNull().default(0),
  likes: integer("likes").notNull().default(0),
  comments: integer("comments").notNull().default(0),
  shares: integer("shares").notNull().default(0),
  saves: integer("saves").notNull().default(0),
  watchTimeAvgMs: integer("watch_time_avg_ms"),
  completionRate: integer("completion_rate"), // basis points (0-10000) to keep integer
  createdAt,
});

export const jobs = sqliteTable("jobs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  type: text("type").notNull(), // e.g. "render-carousel", "publish", "sync-analytics"
  state: text("state", { enum: ["pending", "running", "done", "failed"] })
    .notNull()
    .default("pending"),
  payloadJson: text("payload_json").notNull().default("{}"),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(3),
  runAt: integer("run_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch('now','subsec') * 1000)`),
  startedAt: integer("started_at", { mode: "timestamp_ms" }),
  finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
  error: text("error"),
  createdAt,
});

export type Account = typeof accounts.$inferSelect;
export type Folder = typeof folders.$inferSelect;
export type AccountFolder = typeof accountFolders.$inferSelect;
export type School = typeof schools.$inferSelect;
export type ScheduleRule = typeof scheduleRules.$inferSelect;
export type Post = typeof posts.$inferSelect;
export type Publish = typeof publishes.$inferSelect;
export type Metric = typeof metrics.$inferSelect;
export type Job = typeof jobs.$inferSelect;
