import { getStore } from "@/lib/store";
import { buildOverview } from "@/lib/overview";
import { aggregateAllPeriods } from "@/lib/periods";
import { LiveOverview } from "@/components/LiveOverview";

export const dynamic = "force-dynamic";

/**
 * Overview: saved numbers from Postgres render first; the client component
 * then polls /api/live every 15s and overrides the current totals with the
 * live feed. Day/week/month history and the conversion funnel come from the
 * saved rows (see lib/periods.ts and lib/funnel.ts).
 */
export default async function OverviewPage() {
  const store = await getStore();
  const [clips, crons, summaries, stats, runs, accounts, tasks, funnel] = await Promise.all([
    store.listClips(),
    store.listCrons(),
    store.listSummaries(),
    store.getStats(),
    store.listRuns(1),
    store.getAccountStats(),
    store.listTasks(20),
    store.listFunnel(),
  ]);

  const data = buildOverview(clips, crons, summaries, stats, accounts, runs.length > 0);
  const periods = aggregateAllPeriods(clips);

  return (
    <LiveOverview
      channels={data.channels}
      best={data.top[0] ?? null}
      top={data.top}
      summaries={summaries}
      lastRun={runs[0] ?? null}
      jobs={data.jobs}
      stats={data.stats}
      tasks={tasks}
      funnel={funnel}
      periods={periods}
    />
  );
}
