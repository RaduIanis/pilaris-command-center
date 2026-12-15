import { getStore } from "@/lib/store";
import { buildOverview } from "@/lib/overview";
import { LiveOverview } from "@/components/LiveOverview";

export const dynamic = "force-dynamic";

/**
 * Overview: saved numbers from Postgres render first; the client component
 * then polls /api/live every 15s and overrides the current totals with the
 * live feed. Live items are folded into the saved clips on the client
 * (mergeLiveIntoClips), so day/week/month stats and the daily total include
 * today's clips even before they are ingested into Postgres. The conversion
 * funnel comes from the saved snapshots (see lib/funnel.ts).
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

  return (
    <LiveOverview
      channels={data.channels}
      clips={clips}
      summaries={summaries}
      lastRun={runs[0] ?? null}
      jobs={data.jobs}
      stats={data.stats}
      tasks={tasks}
      funnel={funnel}
    />
  );
}
