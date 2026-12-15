import Link from "next/link";
import { getAccountStats, getStore } from "@/lib/store";
import { seedAccountStats } from "@/lib/seed";
import {
  brandFromStats,
  buildOverview,
  formatBucharestDay,
  formatBucharestShort,
  winRate,
  type Overview,
} from "@/lib/overview";
import { formatCompact, formatNumber, timeAgo } from "@/lib/format";
import { PLATFORMS, PLATFORM_LABEL } from "@/lib/types";
import { EngagementChart, ViewsChart } from "@/components/Charts";
import { Thumb } from "@/components/Thumb";
import { IconArrowUpRight, IconBolt, IconUsers } from "@/components/icons";

const RUN_STRIP_LIMIT = 10;
const CRON_STRIP_LIMIT = 10;

export const dynamic = "force-dynamic";

export async function loadOverview(): Promise<Overview> {
  const store = getStore();
  try {
    const [clips, crons, summaries, brand, runs, accountStats] = await Promise.all([
      store.listClips(),
      store.listCrons(),
      store.listSummaries(),
      store.getStats(),
      store.listRuns(30),
      getAccountStats(store),
    ]);
    const accounts = hasAccountStats(accountStats) ? accountStats : seedAccountStats();
    const overview = buildOverview(clips, crons, summaries, brand, accounts, runs.length > 0);
    return { ...overview, brand: brandFromStats(brand), recent_runs: runs.slice(0, RUN_STRIP_LIMIT) };
  } catch {
    return buildOverview([], [], [], {}, seedAccountStats(), false);
  }
}

function hasAccountStats(map: Awaited<ReturnType<typeof getAccountStats>>): boolean {
  return Object.values(map).some((entry) => entry !== null);
}

export default async function OverviewPage() {
  const overview = await loadOverview();
  const { totals, brand, summary, crons, runs, jobs, clips, accounts, daily, engagement, top_clips, best_hook } =
    overview;
  const failing = crons.filter((cron) => cron.status === "failed").length;
  const heading =
    totals.views_30d === 0
      ? "No views yet — send your first clip"
      : `Everything for the next drop — ${formatCompact(totals.views_30d)} views in 30 days`;

  return (
    <div className="space-y-5">
      <section className="panel overflow-hidden p-6 sm:p-8">
        <p className="label">Overview</p>
        <h1 className="mt-3 max-w-3xl text-[26px] leading-[1.15] font-medium tracking-[-0.02em] text-[#f0f0f2] sm:text-[34px]">
          {heading}
        </h1>
        <p className="mt-3 max-w-xl text-[13px] leading-relaxed text-muted">
          Views, engagement, followers and creators in one place. Every number comes from the ingest
          endpoint; empty cells say "no data yet" instead of showing zero.
        </p>
        <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Total views" value={totals.views_30d > 0 ? formatCompact(totals.views_30d) : "—"} hint="30 days, all channels" />
          <Stat
            label="Total followers"
            value={totals.followers === null ? "—" : formatCompact(totals.followers)}
            hint={totals.followers === null ? "no data yet" : "all channels"}
          />
          {PLATFORMS.map((platform) => (
            <Stat
              key={platform}
              label={`${PLATFORM_LABEL[platform]} views`}
              value={
                totals.by_channel[platform].views === null
                  ? "—"
                  : formatCompact(totals.by_channel[platform].views)
              }
              hint={
                totals.by_channel[platform].views === null
                  ? "no data yet"
                  : `${formatCompact(totals.by_channel[platform].publications)} publications`
              }
              accent={platform === "tiktok"}
            />
          ))}
          <Stat label="Creators" value={formatNumber(brand.users)} hint={`${formatNumber(brand.servers)} servers`} />
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Mini label="Likes" value={totals.likes} tone="lime" />
          <Mini label="Comments" value={totals.comments} tone="lime" />
          <Mini label="Shares" value={totals.shares} tone="soft" />
          <Mini label="Saves" value={totals.saves} tone="soft" />
          <Mini label="Arena votes" value={totals.votes > 0 ? formatNumber(totals.votes) : null} tone="soft" />
          <Mini label="Job runs" value={runs.total > 0 ? formatNumber(runs.total) : null} tone="soft" />
        </div>
      </section>

      <section className="panel p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="label">Channel totals</p>
            <h2 className="mt-1 text-[17px] text-[#f0f0f2]">Views, likes and followers per channel</h2>
          </div>
          <Link href="/clips" className="inline-flex items-center gap-1 text-[12px] text-muted transition-colors hover:text-lime">
            Open clips <IconArrowUpRight size={13} />
          </Link>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left">
            <thead>
              <tr>
                <th className="label w-[110px] pb-2 text-[9px] font-normal">Channel</th>
                {["Views", "Likes", "Comments", "Shares", "Saves", "Followers"].map((col) => (
                  <th key={col} className="label pb-2 text-right text-[9px] font-normal">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PLATFORMS.map((platform) => {
                const channel = totals.by_channel[platform];
                const account = accounts[platform];
                const cells: Array<number | null> = [
                  channel.views,
                  channel.likes,
                  channel.comments,
                  channel.shares,
                  channel.saves,
                  account?.followers ?? null,
                ];
                return (
                  <tr key={platform} className="border-t border-line">
                    <td className="py-[10px] text-[12px] text-soft">{PLATFORM_LABEL[platform]}</td>
                    {cells.map((value, index) => (
                      <td
                        key={index}
                        className={`tnum py-[10px] text-right text-[12px] ${
                          value === null ? "text-[#4a4a55]" : index === 0 ? "text-lime" : "text-soft"
                        }`}
                      >
                        {value === null ? "—" : formatCompact(value)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-muted">
          A dash (—) means no data yet. Sum cells ignore channels that still have no data.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <section className="panel p-5">
          <p className="label">Views per day</p>
          <h2 className="mt-1 text-[17px] text-[#f0f0f2]">Views by channel per post day</h2>
          <div className="mt-4">
            <ViewsChart daily={daily} />
          </div>
        </section>
        <section className="panel p-5">
          <p className="label">Best hook</p>
          {best_hook ? (
            <div className="mt-3">
              <Thumb clip={best_hook.clip} compact />
              <p className="mt-3 text-[14px] leading-snug text-[#f2f2f4]">{best_hook.clip.hook}</p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="tnum text-[22px] leading-none text-lime">
                  {formatCompact(best_hook.views)}
                </span>
                <span className="text-[11px] text-muted">views · {PLATFORM_LABEL[best_hook.platform]}</span>
              </div>
              <p className="mt-2 text-[11px] text-muted">
                Posted {formatBucharestDay(best_hook.clip.posted_at)} · highest views on one channel
              </p>
            </div>
          ) : (
            <p className="mt-3 text-[13px] text-muted">No views yet. Send clips[].stats to see the best hook.</p>
          )}
        </section>
      </div>

      <section className="panel p-5">
        <p className="label">Engagement per day</p>
        <h2 className="mt-1 text-[17px] text-[#f0f0f2]">Likes and comments by post day</h2>
        <div className="mt-4">
          <EngagementChart engagement={engagement} />
        </div>
      </section>

      <section className="panel p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="label">Top 3 clips</p>
            <h2 className="mt-1 text-[17px] text-[#f0f0f2]">Most views across all channels</h2>
          </div>
          <span className="text-[11px] text-muted">
            {clips.length > 0 ? `${clips.length} clips tracked` : "no clips yet"}
          </span>
        </div>
        {top_clips.length === 0 ? (
          <p className="mt-4 text-[13px] text-muted">No clips yet. Send a clips array to /api/ingest.</p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {top_clips.map((clip, index) => (
              <Link
                key={clip.id}
                href="/clips"
                className="group rounded-[14px] border border-line bg-panel2/60 p-3 transition-colors hover:border-lime/40"
              >
                <Thumb clip={clip} compact />
                <div className="mt-3 flex items-start gap-3">
                  <span className="tnum text-[22px] leading-none text-lime">0{index + 1}</span>
                  <p className="line-clamp-2 flex-1 text-[13px] leading-snug text-[#f2f2f4]">{clip.hook}</p>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                  <span className="tnum text-[12px] text-soft">{formatCompact(clip.views)} views</span>
                  <span>{formatBucharestShort(clip.posted_at)}</span>
                  <span className="tnum">
                    {clip.wins + clip.losses === 0 ? "no votes" : `${winRate(clip)}% win`}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="panel p-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="label">Jobs</p>
            <h2 className="mt-1 text-[17px] text-[#f0f0f2]">Cron status</h2>
          </div>
          <Link href="/schedule" className="inline-flex items-center gap-1 text-[12px] text-muted transition-colors hover:text-lime">
            Open schedule <IconArrowUpRight size={13} />
          </Link>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <SmallStat label="Jobs" value={formatNumber(jobs.total)} />
          <SmallStat label="OK" value={formatNumber(jobs.ok)} tone="lime" />
          <SmallStat label="Failed" value={formatNumber(failing)} tone={failing > 0 ? "red" : undefined} />
          <SmallStat label="Runs" value={runs.total > 0 ? formatNumber(runs.total) : "—"} />
          <SmallStat
            label="Last run"
            value={runs.last_run_at ? timeAgo(runs.last_run_at) : "—"}
            small
          />
        </div>
        {crons.length === 0 ? (
          <p className="mt-4 text-[13px] text-muted">No crons yet. Send a crons array to /api/ingest.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line border-t border-line">
            {crons.slice(0, CRON_STRIP_LIMIT).map((cron) => (
              <li key={cron.id} className="flex items-center gap-3 py-[9px] text-[12px]">
                <span
                  className={`h-[6px] w-[6px] shrink-0 rounded-full ${
                    cron.status === "failed"
                      ? "bg-[#ff6b6b]"
                      : cron.status === "running"
                        ? "bg-[#ffb347]"
                        : cron.status === "unknown"
                          ? "bg-[#4a4a55]"
                          : "bg-lime"
                  }`}
                />
                <span className="min-w-0 flex-1 truncate text-soft">{cron.name || cron.id}</span>
                <span className="tnum hidden text-[11px] text-muted sm:inline">
                  {cron.next_run ? `next ${timeAgo(cron.next_run)}` : "no next run"}
                </span>
                <span className="w-[54px] text-right text-[10px] uppercase tracking-[0.1em] text-muted">
                  {cron.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel p-5">
        <p className="label">Summary</p>
        {summary ? (
          <p className="mt-2 max-w-3xl text-[14px] leading-relaxed text-soft">
            <span className="mr-2 text-[11px] uppercase tracking-[0.1em] text-muted">
              {formatBucharestShort(summary.date + "T12:00:00Z")}
            </span>
            {summary.text}
          </p>
        ) : (
          <p className="mt-2 text-[13px] text-muted">
            No summary yet. Send a summary object to /api/ingest.
          </p>
        )}
      </section>
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  accent = false,
}: {
  label: string;
  value: string;
  hint: string;
  accent?: boolean;
}) {
  return (
    <div>
      <p className="label">{label}</p>
      <p className={`tnum mt-2 text-[24px] leading-none ${accent ? "text-lime" : "text-[#f0f0f2]"}`}>
        {value}
      </p>
      <p className="mt-2 text-[11px] text-muted">{hint}</p>
    </div>
  );
}

function Mini({ label, value, tone }: { label: string; value: number | null; tone: "lime" | "soft" }) {
  return (
    <div className="rounded-[12px] border border-line bg-panel2/50 px-3 py-[10px]">
      <p className="label text-[9px]">{label}</p>
      <p className={`tnum mt-1 text-[16px] leading-none ${value === null ? "text-[#4a4a55]" : tone === "lime" ? "text-lime" : "text-soft"}`}>
        {value === null ? "—" : formatCompact(value)}
      </p>
    </div>
  );
}

function SmallStat({
  label,
  value,
  tone,
  small = false,
}: {
  label: string;
  value: string;
  tone?: "lime" | "red";
  small?: boolean;
}) {
  return (
    <div className="rounded-[12px] border border-line bg-panel2/50 px-3 py-[10px]">
      <p className="label text-[9px]">{label}</p>
      <p
        className={`tnum mt-1 leading-none ${small ? "text-[13px]" : "text-[18px]"} ${
          tone === "lime" ? "text-lime" : tone === "red" ? "text-[#ff6b6b]" : "text-soft"
        }`}
      >
        {value}
      </p>
    </div>
  );
}
