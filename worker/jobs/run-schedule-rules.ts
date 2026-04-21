import { and, eq, lte } from "drizzle-orm";
import { db, schema } from "../../lib/db";
import { enqueue } from "../../lib/queue";
import { advanceNextRunAt, runScheduleRule } from "../../lib/rule-runner";

const TICK_MS = 60_000;

export async function runScheduleRulesJob() {
  const now = new Date();
  const due = db
    .select()
    .from(schema.scheduleRules)
    .where(
      and(eq(schema.scheduleRules.active, true), lte(schema.scheduleRules.nextRunAt, now)),
    )
    .all();

  for (const rule of due) {
    try {
      await runScheduleRule(rule, now);
      db.update(schema.scheduleRules)
        .set({
          lastRunAt: now,
          nextRunAt: advanceNextRunAt(rule, now),
          updatedAt: new Date(),
        })
        .where(eq(schema.scheduleRules.id, rule.id))
        .run();
      console.log(`[run-schedule-rules] rule ${rule.id} (${rule.name}) fired`);
    } catch (err) {
      // Don't lose the tick on a single rule failure — log and keep going.
      console.error(`[run-schedule-rules] rule ${rule.id} failed:`, err);
      // Advance nextRunAt so we don't re-hammer a broken rule every minute.
      // Back off by one full `everyDays` step.
      db.update(schema.scheduleRules)
        .set({ nextRunAt: advanceNextRunAt(rule, now), updatedAt: new Date() })
        .where(eq(schema.scheduleRules.id, rule.id))
        .run();
    }
  }

  // Self-reschedule so the worker keeps ticking without needing external cron.
  enqueue({
    type: "run-schedule-rules",
    payload: {},
    runAt: new Date(Date.now() + TICK_MS),
  });
}

/**
 * Seed a single pending tick on worker boot so the loop starts even if the
 * jobs table was empty. Idempotent — skips if a run-schedule-rules job is
 * already pending.
 */
export function ensureScheduleRuleTickQueued() {
  const pending = db
    .select({ id: schema.jobs.id })
    .from(schema.jobs)
    .where(
      and(eq(schema.jobs.type, "run-schedule-rules"), eq(schema.jobs.state, "pending")),
    )
    .all();
  if (pending.length > 0) return;
  enqueue({ type: "run-schedule-rules", payload: {}, runAt: new Date() });
}
