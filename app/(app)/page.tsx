import { getStore } from "@/lib/store";
import { buildOverview } from "@/lib/overview";
import { LiveOverview } from "@/components/LiveOverview";

export const dynamic = "force-dynamic";

/**
 * Overview: saved numbers from Postgres render first; the client component
 * then polls /api/live every 15s and overrides the per-channel totals with
 * the live feed. Live items are folded into the saved clips on the client
 * (mergeLiveIntoClips), so the charts, KPI strip and posting timeline
 * include today's clips even before they are ingested into Postgres.
 * Saved job runs feed the reddit dots on the posting timeline.
 */
export default async function OverviewPage() {
  const store = await getStore();
  const [clips, stats, runs, accounts, funnel, consoleSnapshot, consoleHistory, discord] = await Promise.all([
    store.listClips(),
    store.getStats(),
    store.listRuns(100),
    store.getAccountStats(),
    store.listFunnel(),
    store.getConsole(),
    store.listConsoleHistory(),
    store.getDiscord(),
  ]);

  // Channel totals only; jobs/summaries no longer render on the overview.
  const data = buildOverview(clips, [], [], stats, accounts, runs.length > 0);

  return (
    <LiveOverview
      channels={data.channels}
      clips={clips}
      stats={data.stats}
      funnel={funnel}
      runs={runs}
      consoleSnapshot={consoleSnapshot}
      consoleHistory={consoleHistory}
      discord={discord}
    />
  );
}
