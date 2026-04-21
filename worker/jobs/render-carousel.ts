import { resolve } from "node:path";
import { eq } from "drizzle-orm";
import { db, schema } from "../../lib/db";
import { renderCarousel, type CarouselSlideInput } from "../../lib/render-carousel";

interface Payload {
  postId: number;
}

export async function renderCarouselJob(payload: Payload) {
  const { postId } = payload;
  const [post] = db.select().from(schema.posts).where(eq(schema.posts.id, postId)).all();
  if (!post) throw new Error(`post ${postId} not found`);
  if (post.type !== "carousel") throw new Error(`post ${postId} is not a carousel`);

  db.update(schema.posts).set({ status: "rendering" }).where(eq(schema.posts.id, postId)).run();

  // We reach for account-level brand color / CTA text via the first publish's account.
  const [publishRow] = db
    .select()
    .from(schema.publishes)
    .where(eq(schema.publishes.postId, postId))
    .all();
  let brandColor: string | null = null;
  let ctaText: string | null = null;
  if (publishRow) {
    const [account] = db
      .select()
      .from(schema.accounts)
      .where(eq(schema.accounts.id, publishRow.accountId))
      .all();
    brandColor = account?.brandColor ?? null;
    ctaText = account?.ctaText ?? null;
  }

  const assetRefs: string[] = JSON.parse(post.assetRefsJson ?? "[]");
  const bodySlides: string[] = JSON.parse(post.bodySlidesJson ?? "[]");

  const slides: CarouselSlideInput[] = [];
  assetRefs.forEach((fileId, i) => {
    const isFirst = i === 0;
    const headline = isFirst ? (post.hook ?? bodySlides[0] ?? "") : (bodySlides[i] ?? bodySlides[i - 1] ?? "");
    slides.push({
      kind: "image",
      imageRef: fileId,
      headline,
      accent: isFirst && post.hook ? "Hook" : undefined,
    });
  });
  // Final CTA slide.
  slides.push({ kind: "cta", headline: post.cta ?? undefined });

  const outDir = resolve(process.cwd(), "media-cache", "renders", `post-${postId}`);
  const mediaCacheDir = resolve(process.cwd(), "media-cache", "drive");
  const { slidePaths } = await renderCarousel({
    slides,
    brandColor,
    ctaText,
    outDir,
    mediaCacheDir,
  });

  db.update(schema.posts)
    .set({ status: "ready", renderOutputPath: outDir, updatedAt: new Date() })
    .where(eq(schema.posts.id, postId))
    .run();

  console.log(`[render-carousel] post ${postId} rendered ${slidePaths.length} slides → ${outDir}`);
}
