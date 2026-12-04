// Shelfy scheduler: calls the protected /api/cron/* routes on a fixed hourly schedule.
// Runs as its own container from the app image (see docker-compose.prod.yml). Every job is
// idempotent, so a missed or repeated run is harmless.

const target = (process.env.CRON_TARGET || "http://app:3000").replace(/\/$/, "");
const secret = process.env.CRON_SECRET;

/** minute = minute past every hour (UTC) the job runs at. */
const jobs = [
  { path: "/api/cron/expire-exchanges", minute: 0 },
  { path: "/api/cron/auto-complete", minute: 15 },
  { path: "/api/cron/cleanup-uploads", minute: 30 },
];

const log = (level, msg, extra = {}) =>
  console.log(JSON.stringify({ level, time: new Date().toISOString(), msg, ...extra }));

if (!secret) {
  log("error", "CRON_SECRET is not set; scheduler exiting");
  process.exit(1);
}

async function run(job) {
  const started = Date.now();
  try {
    const res = await fetch(target + job.path, {
      method: "GET",
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(5 * 60_000),
    });
    const body = (await res.text()).slice(0, 500);
    log(res.ok ? "info" : "error", "cron job finished", {
      job: job.path,
      status: res.status,
      ms: Date.now() - started,
      body,
    });
  } catch (err) {
    log("error", "cron job failed", { job: job.path, error: String(err) });
  }
}

function scheduleNextTick() {
  // Wake at the start of every minute.
  setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
}

function tick() {
  const minute = new Date().getUTCMinutes();
  for (const job of jobs) if (job.minute === minute) void run(job);
  scheduleNextTick();
}

log("info", "scheduler started", { target, jobs: jobs.map((j) => `${j.path} @ :${j.minute}`) });
// Catch up once shortly after (re)start, in case the server was down at a scheduled time.
setTimeout(() => jobs.forEach((j) => void run(j)), 30_000);
scheduleNextTick();

for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => process.exit(0));
