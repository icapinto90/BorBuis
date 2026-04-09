/**
 * pg-boss job queue singleton.
 * Used for background sync workers (QB/Xero) and alert checks.
 */
import PgBoss from "pg-boss";

const globalForBoss = globalThis as unknown as {
  boss: PgBoss | undefined;
};

export async function getQueue(): Promise<PgBoss> {
  if (globalForBoss.boss) return globalForBoss.boss;

  const boss = new PgBoss({
    connectionString: process.env.DATABASE_URL!,
    schema: "pgboss",
  });

  boss.on("error", (error) => {
    console.error("[queue] pg-boss error:", error);
  });

  await boss.start();
  globalForBoss.boss = boss;
  return boss;
}

export const QUEUE_NAMES = {
  SYNC_ORG: "sync-org",
  REBUILD_SNAPSHOTS: "rebuild-cashflow-snapshots",
  CHECK_ALERTS: "check-alerts",
} as const;
