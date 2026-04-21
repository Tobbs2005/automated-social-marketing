import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "./db";
import { enqueue } from "./queue";
import { listImages, pickRandom } from "./drive";
import { getOrScrapeSchool, randomSchoolFromPool, searchSchools } from "./schools";

// ---- rule spec shapes (per content type) ----

export const carouselSpecSchema = z.object({
  kind: z.literal("carousel"),
  folderId: z.number().int().positive(),
  imageCount: z.number().int().min(1).max(5).default(3),
  hook: z.string().min(1),
  bodyText: z.array(z.string()).default([]),
  cta: z.string().optional().nullable(),
  caption: z.string().optional().nullable(),
  hashtags: z.array(z.string()).default([]),
});

export const stylizedSpecSchema = z.object({
  kind: z.literal("stylized"),
  templates: z.array(z.enum(["hook", "list", "stat_card", "image_text"])).min(1).max(8),
  hookTitle: z.string().default("Will You **Love** This School?"),
  hookSubtitle: z.string().default("Swipe for the stats →"),
  listTitle: z.string().default("Things you should know"),
  listItems: z.array(z.string()).default([]),
  imageTextHeading: z.string().default("**Quick** facts"),
  imageTextLines: z.array(z.string()).default([]),
  schoolPool: z.enum(["top50", "any"]).default("top50"),
  caption: z.string().optional().nullable(),
  hashtags: z.array(z.string()).default([]),
});

export const brollSpecSchema = z.object({
  kind: z.literal("broll"),
  folderId: z.number().int().positive(),
  hook: z.string().min(1),
  caption: z.string().optional().nullable(),
  hashtags: z.array(z.string()).default([]),
});

export const audioVideoSpecSchema = z.object({
  kind: z.literal("audio_video"),
  folderId: z.number().int().positive(),
  scriptPrompt: z.string().min(1),
  caption: z.string().optional().nullable(),
  hashtags: z.array(z.string()).default([]),
});

export const ruleSpecSchema = z.discriminatedUnion("kind", [
  carouselSpecSchema,
  stylizedSpecSchema,
  brollSpecSchema,
  audioVideoSpecSchema,
]);

export type RuleSpec = z.infer<typeof ruleSpecSchema>;

// ---- runner ----

export interface RuleRunResult {
  postId: number;
  publishId: number;
}

export async function runScheduleRule(
  rule: schema.ScheduleRule,
  scheduledAt: Date,
): Promise<RuleRunResult> {
  const spec = ruleSpecSchema.parse(JSON.parse(rule.specJson || "{}"));
  if (spec.kind !== rule.contentType) {
    throw new Error(
      `rule ${rule.id}: spec kind "${spec.kind}" doesn't match contentType "${rule.contentType}"`,
    );
  }

  switch (spec.kind) {
    case "carousel":
      return runCarouselRule(rule, spec, scheduledAt);
    case "stylized":
      return runStylizedRule(rule, spec, scheduledAt);
    case "broll":
      throw new Error("broll rules are not runnable yet — Phase 3");
    case "audio_video":
      throw new Error("audio_video rules are not runnable yet — Phase 4");
  }
}

async function runCarouselRule(
  rule: schema.ScheduleRule,
  spec: z.infer<typeof carouselSpecSchema>,
  scheduledAt: Date,
): Promise<RuleRunResult> {
  const [folder] = db
    .select()
    .from(schema.folders)
    .where(eq(schema.folders.id, spec.folderId))
    .all();
  if (!folder) throw new Error(`folder ${spec.folderId} not found`);
  if (folder.contentType !== "carousel")
    throw new Error(`folder ${folder.id} is not a carousel folder`);

  const images = await listImages(folder.driveFolderId);
  if (images.length === 0) throw new Error(`folder ${folder.name} has no images`);
  const picked = pickRandom(images, Math.min(spec.imageCount, images.length)).map((i) => i.id);

  const post = db
    .insert(schema.posts)
    .values({
      type: "carousel",
      status: "draft",
      hook: spec.hook,
      bodySlidesJson: JSON.stringify(spec.bodyText),
      cta: spec.cta ?? null,
      caption: spec.caption ?? spec.hook,
      hashtagsJson: JSON.stringify(spec.hashtags),
      assetRefsJson: JSON.stringify(picked),
      scheduledAt,
      staggerMinutes: 15,
    })
    .returning()
    .get();

  const publishRow = db
    .insert(schema.publishes)
    .values({
      postId: post.id,
      accountId: rule.accountId,
      scheduledAt,
      status: "pending",
      captionVariant: spec.caption ?? spec.hook,
    })
    .returning()
    .get();

  enqueue({ type: "render-carousel", payload: { postId: post.id } });
  enqueue({ type: "publish", payload: { publishId: publishRow.id }, runAt: scheduledAt });

  return { postId: post.id, publishId: publishRow.id };
}

async function runStylizedRule(
  rule: schema.ScheduleRule,
  spec: z.infer<typeof stylizedSpecSchema>,
  scheduledAt: Date,
): Promise<RuleRunResult> {
  const school = await randomSchoolFromPool(spec.schoolPool).catch(async (err) => {
    // randomSchoolFromPool hits Scorecard — on rate-limit, re-use any cached school.
    const cached = db.select().from(schema.schools).all();
    if (cached.length === 0) throw err;
    const pick = cached[Math.floor(Math.random() * cached.length)];
    return getOrScrapeSchool({ slug: pick.slug });
  });

  const slides = spec.templates.map((tpl) => {
    if (tpl === "hook") {
      return { kind: "hook", title: spec.hookTitle, subtitle: spec.hookSubtitle };
    }
    if (tpl === "list") {
      return { kind: "list", title: spec.listTitle, items: spec.listItems.length ? spec.listItems : [
        `Founded: ${school.name.split(" ")[0]}`,
        school.city && school.state ? `Located in ${school.city}, ${school.state}` : "US university",
        school.acceptanceRate != null ? `Admit rate: ${(school.acceptanceRate / 100).toFixed(1)}%` : "Historic campus",
      ] };
    }
    if (tpl === "stat_card") {
      // scorecardId stored as slug suffix when sourced from slug; for `randomSchoolFromPool`
      // we always store with `scorecard-<id>` so splitting works.
      return {
        kind: "stat_card",
        scorecardId: school.slug.replace(/^scorecard-/, ""),
        subline: "*Stats via US Dept of Ed College Scorecard*",
      };
    }
    return {
      kind: "image_text",
      scorecardId: school.slug.replace(/^scorecard-/, ""),
      heading: spec.imageTextHeading,
      lines: spec.imageTextLines.length
        ? spec.imageTextLines
        : [
            school.acceptanceRate != null
              ? `Acceptance: ${(school.acceptanceRate / 100).toFixed(1)}%`
              : "Competitive admissions",
            school.enrollment != null
              ? `Enrollment: ${school.enrollment.toLocaleString()}`
              : "Mid-sized university",
            school.avgNetPrice != null
              ? `Avg net price: $${school.avgNetPrice.toLocaleString()}`
              : "Cost varies by state residency",
          ],
    };
  });

  const hookTitle =
    spec.hookTitle ||
    (school.name ? `About **${school.name.split(" ")[0]}**` : "College facts");

  const post = db
    .insert(schema.posts)
    .values({
      type: "stylized",
      status: "draft",
      hook: hookTitle,
      bodySlidesJson: JSON.stringify(slides),
      caption: spec.caption ?? null,
      hashtagsJson: JSON.stringify(spec.hashtags),
      assetRefsJson: "[]",
      scheduledAt,
      staggerMinutes: 15,
    })
    .returning()
    .get();

  const publishRow = db
    .insert(schema.publishes)
    .values({
      postId: post.id,
      accountId: rule.accountId,
      scheduledAt,
      status: "pending",
      captionVariant: spec.caption ?? null,
    })
    .returning()
    .get();

  enqueue({ type: "render-stylized", payload: { postId: post.id } });
  enqueue({ type: "publish", payload: { publishId: publishRow.id }, runAt: scheduledAt });

  return { postId: post.id, publishId: publishRow.id };
}

// ---- cadence helpers ----

/**
 * Given a rule, compute the next `nextRunAt` after it just fired at `just`.
 * Keeps runs aligned to the HH:MM specified on the rule.
 */
export function advanceNextRunAt(rule: schema.ScheduleRule, just: Date): Date {
  const [hh, mm] = rule.runAtLocalHHMM.split(":").map(Number);
  const base = new Date(just.getTime() + rule.everyDays * 86_400_000);
  base.setHours(hh, mm, 0, 0);
  // If the base ended up in the past somehow (clock skew), push forward a day.
  if (base.getTime() <= just.getTime()) base.setDate(base.getDate() + 1);
  return base;
}

export function initialNextRunAt(everyDays: number, runAtLocalHHMM: string, now: Date = new Date()): Date {
  const [hh, mm] = runAtLocalHHMM.split(":").map(Number);
  const d = new Date(now);
  d.setHours(hh, mm, 0, 0);
  if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + everyDays);
  return d;
}

// ---- type helpers exposed to UI ----

export type ContentTypeKey = "carousel" | "stylized" | "broll" | "audio_video";

export const RUNNABLE_CONTENT_TYPES: ContentTypeKey[] = ["carousel", "stylized"];

/** Used by the /schedules page to show a "schools in pool" hint. */
export async function previewSchoolPool(pool: "top50" | "any"): Promise<string[]> {
  try {
    const first = await searchSchools("university", 5);
    return first.map((s) => s.name);
  } catch {
    return [];
  }
  // pool is currently only surfaced by randomSchoolFromPool at run time.
  void pool;
}

// Silence unused-import warnings in configurations where the helper isn't called.
void inArray;
