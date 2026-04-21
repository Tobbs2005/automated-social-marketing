"use server";

import { eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { enqueue } from "@/lib/queue";
import { listImages, pickRandom } from "@/lib/drive";

const submitSchema = z.object({
  primaryAccountId: z.coerce.number().int().positive(),
  folderId: z.coerce.number().int().positive(),
  assetIds: z.array(z.string().min(1)).min(1).max(8),
  hook: z.string().min(1),
  slideTexts: z.array(z.string()).default([]),
  cta: z.string().optional().nullable(),
  caption: z.string().optional().nullable(),
  hashtags: z.array(z.string()).default([]),
  scheduledAtMs: z.number().int(),
  staggerMinutes: z.coerce.number().int().min(0).max(240).default(15),
  crossPostAccountIds: z.array(z.coerce.number().int().positive()).default([]),
});

export type SubmitCarouselInput = z.input<typeof submitSchema>;

interface CreateOnePostArgs {
  accountId: number;
  assetIds: string[];
  hook: string;
  slideTexts: string[];
  cta: string | null;
  caption: string | null;
  hashtags: string[];
  scheduledAt: Date;
  staggerMinutes: number;
}

function jitterMs(): number {
  return Math.floor((Math.random() - 0.5) * 180_000); // ±90s
}

function createOnePost(args: CreateOnePostArgs) {
  const postRow = db
    .insert(schema.posts)
    .values({
      type: "carousel",
      status: "draft",
      hook: args.hook,
      bodySlidesJson: JSON.stringify(args.slideTexts),
      cta: args.cta,
      caption: args.caption,
      hashtagsJson: JSON.stringify(args.hashtags),
      assetRefsJson: JSON.stringify(args.assetIds),
      scheduledAt: args.scheduledAt,
      staggerMinutes: args.staggerMinutes,
    })
    .returning()
    .get();

  const publishRow = db
    .insert(schema.publishes)
    .values({
      postId: postRow.id,
      accountId: args.accountId,
      scheduledAt: args.scheduledAt,
      status: "pending",
      captionVariant: args.caption,
    })
    .returning()
    .get();

  enqueue({ type: "render-carousel", payload: { postId: postRow.id } });
  enqueue({
    type: "publish",
    payload: { publishId: publishRow.id },
    runAt: args.scheduledAt,
  });
  return { postId: postRow.id, publishId: publishRow.id };
}

export async function submitCarousel(raw: SubmitCarouselInput) {
  const parsed = submitSchema.parse(raw);
  const baseScheduledAt = new Date(parsed.scheduledAtMs);
  const staggerMs = parsed.staggerMinutes * 60_000;

  // Primary post — uses the exact images the composer showed.
  const primary = createOnePost({
    accountId: parsed.primaryAccountId,
    assetIds: parsed.assetIds,
    hook: parsed.hook,
    slideTexts: parsed.slideTexts,
    cta: parsed.cta ?? null,
    caption: parsed.caption ?? null,
    hashtags: parsed.hashtags,
    scheduledAt: baseScheduledAt,
    staggerMinutes: parsed.staggerMinutes,
  });

  // Cross-post: one *new* post per extra account, with images sampled from
  // that account's own carousel folder. Same text, staggered publish time.
  const extraIds = parsed.crossPostAccountIds.filter((id) => id !== parsed.primaryAccountId);
  if (extraIds.length > 0) {
    const extraAccounts = db
      .select()
      .from(schema.accounts)
      .where(inArray(schema.accounts.id, extraIds))
      .all();

    const accountFolders = db
      .select()
      .from(schema.accountFolders)
      .where(inArray(schema.accountFolders.accountId, extraIds))
      .all();

    const folderIds = [...new Set(accountFolders.map((af) => af.folderId))];
    const folders = folderIds.length
      ? db.select().from(schema.folders).where(inArray(schema.folders.id, folderIds)).all()
      : [];

    for (let i = 0; i < extraAccounts.length; i++) {
      const account = extraAccounts[i];
      const linkedFolderIds = accountFolders
        .filter((af) => af.accountId === account.id)
        .map((af) => af.folderId);
      const carouselFolder = folders.find(
        (f) => linkedFolderIds.includes(f.id) && f.contentType === "carousel",
      );

      let assetIds: string[] = [];
      if (carouselFolder) {
        try {
          const images = await listImages(carouselFolder.driveFolderId);
          assetIds = pickRandom(images, parsed.assetIds.length, `post-${primary.postId}-acct-${account.id}`).map(
            (im) => im.id,
          );
        } catch (err) {
          // Leave assetIds empty; the render job will fail with a clear error
          // and the user can fix the folder/sharing and retry.
          console.error("cross-post asset sample failed:", err);
        }
      }

      if (assetIds.length === 0) continue;

      const stagger = (i + 1) * staggerMs + jitterMs();
      createOnePost({
        accountId: account.id,
        assetIds,
        hook: parsed.hook,
        slideTexts: parsed.slideTexts,
        cta: parsed.cta ?? null,
        caption: parsed.caption ?? null,
        hashtags: parsed.hashtags,
        scheduledAt: new Date(baseScheduledAt.getTime() + stagger),
        staggerMinutes: parsed.staggerMinutes,
      });
    }
  }

  revalidatePath("/");
  redirect("/");
}
