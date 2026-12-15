import { LIVE_RECONNECT_THRESHOLD } from "./live";

/**
 * Whether the dashboard may render real numbers yet.
 *
 * - "loading": no successful live fetch has landed yet and the poller has
 *   not genuinely failed. The UI must show only skeleton shapes — no saved
 *   (cached) numbers, no zeros, no dash placeholders, no "connecting" text.
 * - "ready": at least one live fetch has succeeded (`hasFeed` /
 *   `lastFetchedAt`). Real numbers render, and keep rendering through later
 *   failed polls (the last good feed is never blanked out).
 * - "error": no fetch has ever succeeded and consecutive failures reached
 *   LIVE_RECONNECT_THRESHOLD. The UI shows a small retry state instead of
 *   fake zeros.
 */
export type DashboardLoadState = "loading" | "ready" | "error";

export function dashboardLoadState(input: {
  hasFeed: boolean;
  failures: number;
  lastFetchedAt?: number | null;
}): DashboardLoadState {
  if (input.hasFeed || (input.lastFetchedAt ?? null) !== null) return "ready";
  const failures =
    Number.isFinite(input.failures) && input.failures > 0 ? Math.floor(input.failures) : 0;
  if (failures >= LIVE_RECONNECT_THRESHOLD) return "error";
  return "loading";
}
