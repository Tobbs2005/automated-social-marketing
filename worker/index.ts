import { claimNextJob, completeJob, failJob, type JobType } from "../lib/queue";
import { renderCarouselJob } from "./jobs/render-carousel";
import { renderStylizedJob } from "./jobs/render-stylized";
import { publishJob } from "./jobs/publish";
import { ensureScheduleRuleTickQueued, runScheduleRulesJob } from "./jobs/run-schedule-rules";

type JobHandler = (payload: Record<string, unknown>) => Promise<void> | void;

const handlers: Record<JobType, JobHandler> = {
  "render-carousel": async (payload) => {
    await renderCarouselJob(payload as { postId: number });
  },
  "render-stylized": async (payload) => {
    await renderStylizedJob(payload as { postId: number });
  },
  "render-broll": async (payload) => {
    console.log("[render-broll] TODO (Phase 3)", payload);
  },
  "render-audio-video": async (payload) => {
    console.log("[render-audio-video] TODO (Phase 4)", payload);
  },
  publish: async (payload) => {
    await publishJob(payload as { publishId: number });
  },
  "sync-analytics": async (payload) => {
    console.log("[sync-analytics] TODO (Phase 5)", payload);
  },
  "run-schedule-rules": async () => {
    await runScheduleRulesJob();
  },
};

const POLL_INTERVAL_MS = 1000;
let shuttingDown = false;

async function tick() {
  while (!shuttingDown) {
    const job = claimNextJob();
    if (!job) return;
    const handler = handlers[job.type as JobType];
    if (!handler) {
      failJob(job.id, `no handler for type "${job.type}"`);
      continue;
    }
    try {
      const payload = JSON.parse(job.payloadJson || "{}") as Record<string, unknown>;
      await handler(payload);
      completeJob(job.id);
      console.log(`[job ${job.id}] ${job.type} ok`);
    } catch (err) {
      const msg = err instanceof Error ? `${err.message}\n${err.stack ?? ""}` : String(err);
      failJob(job.id, msg);
      console.error(`[job ${job.id}] ${job.type} failed:`, msg);
    }
  }
}

async function main() {
  console.log("worker starting...");
  ensureScheduleRuleTickQueued();
  const interval = setInterval(() => {
    tick().catch((err) => console.error("tick error:", err));
  }, POLL_INTERVAL_MS);

  const shutdown = (sig: string) => {
    console.log(`\n${sig} received, draining...`);
    shuttingDown = true;
    clearInterval(interval);
    setTimeout(() => process.exit(0), 500);
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("fatal worker error:", err);
  process.exit(1);
});
