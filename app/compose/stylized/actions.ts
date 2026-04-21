"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { enqueue } from "@/lib/queue";

const slideSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("hook"),
    title: z.string().min(1),
    subtitle: z.string().optional().nullable(),
  }),
  z.object({
    kind: z.literal("list"),
    title: z.string().min(1),
    items: z.array(z.string().min(1)).min(1).max(5),
  }),
  z.object({
    kind: z.literal("stat_card"),
    scorecardId: z.string().min(1),
    headline: z.string().optional().nullable(),
    subline: z.string().optional().nullable(),
  }),
  z.object({
    kind: z.literal("image_text"),
    scorecardId: z.string().min(1),
    heading: z.string().min(1),
    lines: z.array(z.string().min(1)).min(1).max(4),
  }),
]);

const submitSchema = z.object({
  primaryAccountId: z.coerce.number().int().positive(),
  slides: z.array(slideSchema).min(1).max(8),
  caption: z.string().optional().nullable(),
  hashtags: z.array(z.string()).default([]),
  scheduledAtMs: z.number().int(),
  staggerMinutes: z.coerce.number().int().min(0).max(240).default(15),
  crossPostAccountIds: z.array(z.coerce.number().int().positive()).default([]),
});

export type SubmitStylizedInput = z.input<typeof submitSchema>;

function jitterMs(): number {
  return Math.floor((Math.random() - 0.5) * 180_000);
}

function createOne(args: {
  accountId: number;
  slides: z.infer<typeof slideSchema>[];
  caption: string | null;
  hashtags: string[];
  scheduledAt: Date;
  staggerMinutes: number;
}) {
  const firstSlide = args.slides[0];
  const hookTitle =
    firstSlide.kind === "hook"
      ? firstSlide.title
      : firstSlide.kind === "list"
        ? firstSlide.title
        : firstSlide.kind === "image_text"
          ? firstSlide.heading
          : (firstSlide.headline ?? "");

  const post = db
    .insert(schema.posts)
    .values({
      type: "stylized",
      status: "draft",
      hook: hookTitle,
      bodySlidesJson: JSON.stringify(args.slides),
      caption: args.caption,
      hashtagsJson: JSON.stringify(args.hashtags),
      assetRefsJson: "[]",
      scheduledAt: args.scheduledAt,
      staggerMinutes: args.staggerMinutes,
    })
    .returning()
    .get();

  const publishRow = db
    .insert(schema.publishes)
    .values({
      postId: post.id,
      accountId: args.accountId,
      scheduledAt: args.scheduledAt,
      status: "pending",
      captionVariant: args.caption,
    })
    .returning()
    .get();

  enqueue({ type: "render-stylized", payload: { postId: post.id } });
  enqueue({ type: "publish", payload: { publishId: publishRow.id }, runAt: args.scheduledAt });
}

export async function submitStylized(raw: SubmitStylizedInput) {
  const parsed = submitSchema.parse(raw);
  const baseScheduledAt = new Date(parsed.scheduledAtMs);
  const staggerMs = parsed.staggerMinutes * 60_000;

  createOne({
    accountId: parsed.primaryAccountId,
    slides: parsed.slides,
    caption: parsed.caption ?? null,
    hashtags: parsed.hashtags,
    scheduledAt: baseScheduledAt,
    staggerMinutes: parsed.staggerMinutes,
  });

  const extraIds = parsed.crossPostAccountIds.filter((id) => id !== parsed.primaryAccountId);
  for (let i = 0; i < extraIds.length; i++) {
    const stagger = (i + 1) * staggerMs + jitterMs();
    createOne({
      accountId: extraIds[i],
      slides: parsed.slides,
      caption: parsed.caption ?? null,
      hashtags: parsed.hashtags,
      scheduledAt: new Date(baseScheduledAt.getTime() + stagger),
      staggerMinutes: parsed.staggerMinutes,
    });
  }

  revalidatePath("/");
  redirect("/");
}
