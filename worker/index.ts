import { claimNextJob, completeJob, failJob, type JobType } from "../lib/queue";

type JobHandler = (payload: Record<string, unknown>) => Promise<void> | void;

const handlers: Record<JobType, JobHandler> = {
  "render-carousel": async (payload) => {
    console.log("[render-carousel] TODO", payload);
  },
  "render-broll": async (payload) => {
    console.log("[render-broll] TODO", payload);
  },
  "render-audio-video": async (payload) => {
    console.log("[render-audio-video] TODO", payload);
  },
  publish: async (payload) => {
    console.log("[publish] TODO", payload);
  },
  "sync-analytics": async (payload) => {
    console.log("[sync-analytics] TODO", payload);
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
