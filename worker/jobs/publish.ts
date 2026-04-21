import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { eq } from "drizzle-orm";
import { db, schema } from "../../lib/db";
import { publishCarousel } from "../../lib/upload-post";
import { enqueue } from "../../lib/queue";

interface Payload {
  publishId: number;
}

export async function publishJob(payload: Payload) {
  const { publishId } = payload;
  const [publish] = db.select().from(schema.publishes).where(eq(schema.publishes.id, publishId)).all();
  if (!publish) throw new Error(`publish ${publishId} not found`);

  const [post] = db.select().from(schema.posts).where(eq(schema.posts.id, publish.postId)).all();
  if (!post) throw new Error(`post ${publish.postId} not found`);

  if (post.status !== "ready") {
    // Render hasn't finished yet — push publish back by a minute.
    const { failJob } = await import("../../lib/queue");
    throw new Error(`post ${post.id} not ready (status=${post.status}); retrying`);
  }
  if (!post.renderOutputPath) throw new Error(`post ${post.id} missing renderOutputPath`);

  const [account] = db.select().from(schema.accounts).where(eq(schema.accounts.id, publish.accountId)).all();
  if (!account) throw new Error(`account ${publish.accountId} not found`);

  const slidePaths = readdirSync(post.renderOutputPath)
    .filter((f) => f.endsWith(".png"))
    .sort()
    .map((f) => resolve(post.renderOutputPath!, f));

  if (slidePaths.length === 0) throw new Error(`no rendered slides in ${post.renderOutputPath}`);

  db.update(schema.publishes)
    .set({ status: "publishing", updatedAt: new Date() })
    .where(eq(schema.publishes.id, publishId))
    .run();
  db.update(schema.posts)
    .set({ status: "publishing", updatedAt: new Date() })
    .where(eq(schema.posts.id, post.id))
    .run();

  const caption = publish.captionVariant || post.caption || post.hook || "";

  const result = await publishCarousel({
    profileId: account.uploadPostProfileId,
    slidePaths,
    caption,
    platforms: [account.platform],
  });

  db.update(schema.publishes)
    .set({
      status: "published",
      publishedAt: new Date(),
      uploadPostJobId: result.jobId || null,
      updatedAt: new Date(),
    })
    .where(eq(schema.publishes.id, publishId))
    .run();

  // Mark the post as published when all of its publishes have landed.
  const remaining = db
    .select()
    .from(schema.publishes)
    .where(eq(schema.publishes.postId, post.id))
    .all()
    .filter((p) => p.status !== "published" && p.status !== "failed");
  if (remaining.length === 0) {
    db.update(schema.posts)
      .set({ status: "published", updatedAt: new Date() })
      .where(eq(schema.posts.id, post.id))
      .run();
  }

  // Queue an analytics sync shortly after publish so the first snapshot lands.
  enqueue({
    type: "sync-analytics",
    payload: { publishId },
    runAt: new Date(Date.now() + 15 * 60 * 1000),
  });

  console.log(`[publish] publish ${publishId} done`);
  // Silence the unused import until we wire per-attempt backoff through it.
  void publish;
}
