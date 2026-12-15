import { conversionRate, conversionSeries, latestFunnel } from "@/lib/funnel";
import { shortDate } from "@/lib/format";
import type { FunnelSnapshot } from "@/lib/types";
import { OdometerNumber } from "./OdometerNumber";
import { Sparkline } from "./Sparkline";
import { Label } from "./ui";

/**
 * Conversion funnel panel: accounts created -> accounts that started a server.
 * Big percentage from the latest daily snapshot, numerator/denominator under
 * it, and a sparkline when at least two snapshots have a real rate. With no
 * snapshot it says "no data" — never 0%.
 */
export function FunnelPanel({ snapshots }: { snapshots: FunnelSnapshot[] }) {
  const latest = latestFunnel(snapshots);
  const rate = conversionRate(latest);
  const series = conversionSeries(snapshots);

  return (
    <div className="panel p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Label>Account conversion</Label>
        {latest ? (
          <span className="tnum text-[11px] text-muted">
            {shortDate(`${latest.date}T12:00:00Z`)}
          </span>
        ) : null}
      </div>

      {latest && rate !== null ? (
        <div className="mt-4 flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="tnum text-[44px] leading-none tracking-[-0.04em] text-lime md:text-[54px]">
              <OdometerNumber value={rate * 100} decimals={1} suffix="%" />
            </div>
            <p className="mt-3 text-[13px] text-soft">
              <OdometerNumber value={latest.users_with_server} /> of <OdometerNumber value={latest.users_total} /> accounts
              started a server
            </p>
            <p className="mt-1 text-[11px] text-muted">
              <OdometerNumber value={latest.servers_total} /> servers total · snapshot {latest.date}
            </p>
          </div>

          {series.length >= 2 ? (
            <div className="pb-1">
              <Sparkline values={series.map((point) => point.rate)} width={220} height={52} />
              <p className="tnum mt-2 text-right text-[10px] text-muted">
                {series[0]?.date} → {series[series.length - 1]?.date}
              </p>
            </div>
          ) : (
            <p className="max-w-[26ch] pb-1 text-[11px] leading-relaxed text-muted">
              One snapshot so far. Send the funnel daily to draw the trend.
            </p>
          )}
        </div>
      ) : (
        <div className="mt-4">
          <div className="text-[30px] leading-none text-muted">no data</div>
          <p className="mt-3 max-w-[52ch] text-[12px] leading-relaxed text-muted">
            Push a daily snapshot to <code className="text-soft">/api/ingest</code> as{" "}
            <code className="text-soft">
              {"\"funnel\": { \"users_total\": 120, \"users_with_server\": 34, \"servers_total\": 41 }"}
            </code>{" "}
            and the conversion shows up here.
          </p>
        </div>
      )}
    </div>
  );
}
