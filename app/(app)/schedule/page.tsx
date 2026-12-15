import { getStore } from "@/lib/store";
import { cronToWords, resolveNextRun } from "@/lib/cron";
import { clockTime, shortDate, timeAgo, timeUntil } from "@/lib/format";
import { OdometerNumber } from "@/components/OdometerNumber";
import { EmptyState, Label, PageHeader, Pill, SectionLabel } from "@/components/ui";

export const dynamic = "force-dynamic";

function StatusPill({ status }: { status: string }) {
  if (status === "unknown") {
    return <Pill tone="muted">no data yet</Pill>;
  }
  const tone = status === "running" ? "accent" : status === "failed" ? "danger" : "neutral";
  return <Pill tone={tone}>{status}</Pill>;
}

export default async function SchedulePage() {
  const store = await getStore();
  const [cronsRaw, runs] = await Promise.all([store.listCrons(), store.listRuns(10)]);
  const now = Date.now();
  const crons = cronsRaw.map((cron) => ({
    ...cron,
    next_run: resolveNextRun(cron, now),
  }));
  const byId = new Map(crons.map((cron) => [cron.id, cron]));
  const running = crons.filter((cron) => cron.status === "running").length;

  return (
    <div>
      <PageHeader
        title="Schedule"
        meta={
          <>
            <OdometerNumber value={crons.length} /> jobs · <OdometerNumber value={running} /> running · every time is
            Bucharest
          </>
        }
      />

      {crons.length === 0 ? (
        <EmptyState
          title="No scheduled jobs yet"
          hint="Push a crons array to /api/ingest with id, name, cron, last_run, next_run and status."
        />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-panel border border-line md:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-line bg-[#141418]">
                  <th className="label px-5 py-3 font-normal">Job</th>
                  <th className="label px-4 py-3 font-normal">Cron</th>
                  <th className="label px-4 py-3 font-normal">Last run</th>
                  <th className="label px-4 py-3 font-normal">Next run</th>
                  <th className="label px-5 py-3 text-right font-normal">Status</th>
                </tr>
              </thead>
              <tbody>
                {crons.map((cron) => (
                  <tr key={cron.id} className="border-b border-line last:border-b-0">
                    <td className="px-5 py-4 align-top">
                      <div className="text-[14px] text-[#f2f2f4]">{cron.name}</div>
                      <div className="mt-1 max-w-[34ch] text-[12px] leading-snug text-muted">
                        {cron.label}
                      </div>
                    </td>
                    <td className="px-4 py-4 align-top">
                      <div className="text-[12px] text-soft">{cronToWords(cron.cron)}</div>
                      <div className="mt-1 font-mono text-[10px] text-muted">{cron.cron}</div>
                    </td>
                    <td className="tnum px-4 py-4 align-top text-[12px] text-soft">
                      {cron.last_run ? (
                        <>
                          {timeAgo(cron.last_run)}
                          <div className="mt-1 text-[10px] text-muted">{clockTime(cron.last_run)}</div>
                        </>
                      ) : (
                        <span className="text-muted">no data yet</span>
                      )}
                    </td>
                    <td className="tnum px-4 py-4 align-top text-[12px] text-soft">
                      {timeUntil(cron.next_run, now)}
                      <div className="mt-1 text-[10px] text-muted">
                        {cron.next_run
                          ? `${shortDate(cron.next_run)} ${clockTime(cron.next_run)}`
                          : "no data yet"}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-right align-top">
                      <StatusPill status={cron.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 md:hidden">
            {crons.map((cron) => (
              <div key={cron.id} className="panel p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[14px] text-[#f2f2f4]">{cron.name}</div>
                    <div className="mt-1 text-[11px] leading-snug text-muted">{cron.label}</div>
                  </div>
                  <StatusPill status={cron.status} />
                </div>
                <div className="mt-3 rounded-xl border border-line px-3 py-2">
                  <div className="text-[12px] text-soft">{cronToWords(cron.cron)}</div>
                  <div className="mt-1 font-mono text-[10px] text-muted">{cron.cron}</div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 text-[11px]">
                  <div>
                    <Label className="mb-1 text-[9px]">Last run</Label>
                    <div className="tnum text-soft">
                      {cron.last_run ? (
                        <>
                          {timeAgo(cron.last_run)}
                          <span className="text-muted"> · {clockTime(cron.last_run)}</span>
                        </>
                      ) : (
                        <span className="text-muted">no data yet</span>
                      )}
                    </div>
                  </div>
                  <div>
                    <Label className="mb-1 text-[9px]">Next run</Label>
                    <div className="tnum text-soft">
                      {timeUntil(cron.next_run, now)}
                      <span className="text-muted">
                        {cron.next_run ? ` · ${shortDate(cron.next_run)}` : ""}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <section className="mt-8">
        <SectionLabel
          right={
            <span className="text-[11px] text-muted">
              Last <OdometerNumber value={runs.length} />
            </span>
          }
        >
          Run history
        </SectionLabel>

        {runs.length === 0 ? (
          <EmptyState
            title="No runs recorded yet"
            hint="Jobs are listed above with their real times. Run results show up here after a job reports them to /api/ingest."
          />
        ) : (
          <ul className="panel divide-y divide-line overflow-hidden">
            {runs.map((run) => (
              <li key={run.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="flex items-center gap-2 sm:w-[150px] sm:shrink-0">
                  <span
                    className={`h-[6px] w-[6px] rounded-full ${
                      run.status === "failed"
                        ? "bg-[#ff8080]"
                        : run.status === "running"
                          ? "bg-lime"
                          : "bg-[#4a4a55]"
                    }`}
                  />
                  <span className="text-[12px] text-soft">
                    {byId.get(run.cron_id)?.name ?? run.cron_id}
                  </span>
                </div>
                <p className="flex-1 text-[12px] leading-relaxed text-muted">{run.output}</p>
                <span className="tnum text-[10px] uppercase tracking-[0.08em] text-muted sm:shrink-0">
                  {shortDate(run.ran_at)} · {clockTime(run.ran_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
