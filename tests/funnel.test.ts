import { describe, expect, it } from "vitest";
import {
  conversionRate,
  conversionSeries,
  formatConversion,
  latestFunnel,
  validateFunnelInput,
} from "../lib/funnel";
import type { FunnelSnapshot } from "../lib/types";

const TODAY = "2026-12-15";

function snap(partial: Partial<FunnelSnapshot>): FunnelSnapshot {
  return {
    date: "2026-12-15",
    users_total: 100,
    users_with_server: 25,
    servers_total: 30,
    updated_at: "2026-12-15T12:00:00Z",
    ...partial,
  };
}

describe("conversionRate", () => {
  it("divides users with a server by total users", () => {
    expect(conversionRate(snap({ users_total: 120, users_with_server: 34 }))).toBeCloseTo(34 / 120);
    expect(conversionRate(snap({ users_total: 4, users_with_server: 1 }))).toBe(0.25);
    expect(conversionRate(snap({ users_total: 10, users_with_server: 0 }))).toBe(0);
    expect(conversionRate(snap({ users_total: 10, users_with_server: 10 }))).toBe(1);
  });

  it("is null (no data) instead of dividing by zero", () => {
    expect(conversionRate(snap({ users_total: 0, users_with_server: 0 }))).toBeNull();
    expect(conversionRate(null)).toBeNull();
    expect(conversionRate(undefined)).toBeNull();
  });

  it("clamps corrupt ratios above 100% to 1", () => {
    expect(conversionRate(snap({ users_total: 10, users_with_server: 15 }))).toBe(1);
  });
});

describe("formatConversion", () => {
  it("renders one decimal place", () => {
    expect(formatConversion(34 / 120)).toBe("28.3%");
    expect(formatConversion(0)).toBe("0.0%");
    expect(formatConversion(1)).toBe("100.0%");
    expect(formatConversion(1.4)).toBe("100.0%");
  });

  it("renders unknown rates as no data, never 0%", () => {
    expect(formatConversion(null)).toBe("no data");
    expect(formatConversion(Number.NaN)).toBe("no data");
  });
});

describe("latestFunnel", () => {
  it("picks the snapshot with the greatest date regardless of order", () => {
    const snapshots = [
      snap({ date: "2026-12-10", users_total: 90 }),
      snap({ date: "2026-12-15", users_total: 120 }),
      snap({ date: "2026-12-12", users_total: 100 }),
    ];
    expect(latestFunnel(snapshots)?.date).toBe("2026-12-15");
    expect(latestFunnel([])).toBeNull();
  });
});

describe("conversionSeries", () => {
  it("sorts oldest first and skips snapshots without a rate", () => {
    const snapshots = [
      snap({ date: "2026-12-15", users_total: 120, users_with_server: 60 }),
      snap({ date: "2026-12-13", users_total: 0, users_with_server: 0 }), // no rate
      snap({ date: "2026-12-14", users_total: 100, users_with_server: 25 }),
    ];
    const series = conversionSeries(snapshots);
    expect(series.map((point) => point.date)).toEqual(["2026-12-14", "2026-12-15"]);
    expect(series[0]?.rate).toBe(0.25);
    expect(series[1]?.rate).toBe(0.5);
    expect(conversionSeries([])).toEqual([]);
  });
});

describe("validateFunnelInput", () => {
  it("accepts a complete snapshot and defaults the date to today", () => {
    const result = validateFunnelInput(
      { users_total: 120, users_with_server: 34, servers_total: 41 },
      TODAY,
    );
    expect(result).toEqual({
      ok: true,
      funnel: { date: TODAY, users_total: 120, users_with_server: 34, servers_total: 41 },
    });
  });

  it("accepts an explicit valid date and numeric strings", () => {
    const result = validateFunnelInput(
      { date: "2026-12-01", users_total: "100", users_with_server: "50", servers_total: 55 },
      TODAY,
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.funnel.date).toBe("2026-12-01");
  });

  it("accepts a real zero funnel (280 users, none started is not zero users)", () => {
    const result = validateFunnelInput(
      { users_total: 280, users_with_server: 0, servers_total: 0 },
      TODAY,
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(conversionRate(result.funnel)).toBe(0);
  });

  it("rejects missing, negative and non-numeric counts", () => {
    expect(validateFunnelInput({ users_with_server: 1, servers_total: 1 }, TODAY).ok).toBe(false);
    expect(
      validateFunnelInput({ users_total: -1, users_with_server: 0, servers_total: 0 }, TODAY).ok,
    ).toBe(false);
    expect(
      validateFunnelInput({ users_total: "many", users_with_server: 0, servers_total: 0 }, TODAY)
        .ok,
    ).toBe(false);
    expect(validateFunnelInput(null, TODAY).ok).toBe(false);
    expect(validateFunnelInput("funnel", TODAY).ok).toBe(false);
    expect(validateFunnelInput({}, TODAY).ok).toBe(false);
  });

  it("rejects more users with a server than total users", () => {
    const result = validateFunnelInput(
      { users_total: 10, users_with_server: 11, servers_total: 12 },
      TODAY,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("users_with_server");
  });

  it("rejects malformed and impossible dates", () => {
    const base = { users_total: 10, users_with_server: 5, servers_total: 6 };
    expect(validateFunnelInput({ ...base, date: "15-12-2026" }, TODAY).ok).toBe(false);
    expect(validateFunnelInput({ ...base, date: "2026-02-30" }, TODAY).ok).toBe(false);
    expect(validateFunnelInput({ ...base, date: "2026-13-01" }, TODAY).ok).toBe(false);
    expect(validateFunnelInput({ ...base, date: "2026-12-01" }, TODAY).ok).toBe(true);
  });
});
