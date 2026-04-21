import { and, eq, lte, sql } from "drizzle-orm";
import { db, schema } from "./db";

export type JobType =
  | "render-carousel"
  | "render-stylized"
  | "render-broll"
  | "render-audio-video"
  | "publish"
  | "sync-analytics"
  | "run-schedule-rules";

export interface EnqueueOptions {
  type: JobType;
  payload?: Record<string, unknown>;
  runAt?: Date;
  maxAttempts?: number;
}

export function enqueue({ type, payload = {}, runAt, maxAttempts = 3 }: EnqueueOptions) {
  const [row] = db
    .insert(schema.jobs)
    .values({
      type,
      payloadJson: JSON.stringify(payload),
      runAt: runAt ?? new Date(),
      maxAttempts,
    })
    .returning()
    .all();
  return row;
}

/**
 * Atomically claims one due job. Returns null if no job is ready.
 * Uses a single UPDATE ... RETURNING guarded by a subquery to avoid races
 * between concurrent workers (even though we run a single worker for now).
 */
export function claimNextJob(now: Date = new Date()) {
  const rows = db
    .update(schema.jobs)
    .set({
      state: "running",
      startedAt: now,
      attempts: sql`${schema.jobs.attempts} + 1`,
    })
    .where(
      sql`${schema.jobs.id} = (
        SELECT id FROM ${schema.jobs}
        WHERE state = 'pending' AND run_at <= ${now.getTime()}
        ORDER BY run_at ASC, id ASC
        LIMIT 1
      )`,
    )
    .returning()
    .all();
  return rows[0] ?? null;
}

export function completeJob(id: number) {
  db.update(schema.jobs)
    .set({ state: "done", finishedAt: new Date(), error: null })
    .where(eq(schema.jobs.id, id))
    .run();
}

export function failJob(id: number, error: string, retryDelayMs = 30_000) {
  const [job] = db.select().from(schema.jobs).where(eq(schema.jobs.id, id)).all();
  if (!job) return;
  const giveUp = job.attempts >= job.maxAttempts;
  db.update(schema.jobs)
    .set({
      state: giveUp ? "failed" : "pending",
      error,
      finishedAt: giveUp ? new Date() : null,
      runAt: giveUp ? job.runAt : new Date(Date.now() + retryDelayMs),
    })
    .where(eq(schema.jobs.id, id))
    .run();
}

export function listRecentJobs(limit = 50) {
  return db
    .select()
    .from(schema.jobs)
    .orderBy(sql`${schema.jobs.createdAt} DESC`)
    .limit(limit)
    .all();
}

export function countPending(now: Date = new Date()) {
  const [row] = db
    .select({ count: sql<number>`count(*)` })
    .from(schema.jobs)
    .where(and(eq(schema.jobs.state, "pending"), lte(schema.jobs.runAt, now)))
    .all();
  return row?.count ?? 0;
}
