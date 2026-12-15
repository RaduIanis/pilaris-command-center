import { describe, expect, it } from "vitest";
import {
  countDirection,
  easeOutCubic,
  exactNumberChars,
  formatNumber,
  odometerDigitColumns,
  postedAgeLabel,
  secondsAgo,
} from "../lib/format";

describe("countDirection", () => {
  it("detects up, down and flat against the previous value", () => {
    expect(countDirection(100, 120)).toBe("up");
    expect(countDirection(120, 100)).toBe("down");
    expect(countDirection(100, 100)).toBe("flat");
    expect(countDirection(0, 1)).toBe("up");
    expect(countDirection(0, 0)).toBe("flat");
  });

  it("has no direction before there is a previous value", () => {
    expect(countDirection(null, 500)).toBe("flat");
    expect(countDirection(undefined, 500)).toBe("flat");
    expect(countDirection(Number.NaN, 500)).toBe("flat");
  });
});

describe("easeOutCubic", () => {
  it("starts at 0, ends at 1 and is monotonic", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875);
    let prev = -1;
    for (let i = 0; i <= 20; i += 1) {
      const value = easeOutCubic(i / 20);
      expect(value).toBeGreaterThanOrEqual(prev);
      prev = value;
    }
  });

  it("clamps out-of-range input", () => {
    expect(easeOutCubic(-2)).toBe(0);
    expect(easeOutCubic(3)).toBe(1);
  });
});

describe("formatNumber (exact daily-total formatting)", () => {
  it("groups thousands with commas and never abbreviates", () => {
    expect(formatNumber(17142)).toBe("17,142");
    expect(formatNumber(2607)).toBe("2,607");
    expect(formatNumber(0)).toBe("0");
    expect(formatNumber(42)).toBe("42");
    expect(formatNumber(1000000)).toBe("1,000,000");
    expect(formatNumber(17142)).not.toMatch(/[kK]/);
  });

  it("rounds fractional counts to the exact integer shown", () => {
    expect(formatNumber(999.6)).toBe("1,000");
    expect(formatNumber(17142.4)).toBe("17,142");
  });
});

describe("exactNumberChars (odometer columns)", () => {
  it("splits the exact rendering into digit and separator characters", () => {
    expect(exactNumberChars(17142)).toEqual(["1", "7", ",", "1", "4", "2"]);
    expect(exactNumberChars(2607)).toEqual(["2", ",", "6", "0", "7"]);
    expect(exactNumberChars(0)).toEqual(["0"]);
    expect(exactNumberChars(1000000)).toEqual(["1", ",", "0", "0", "0", ",", "0", "0", "0"]);
  });

  it("clamps negative and non-finite input to 0 instead of inventing a sign", () => {
    expect(exactNumberChars(-5)).toEqual(["0"]);
    expect(exactNumberChars(Number.NaN)).toEqual(["0"]);
    expect(exactNumberChars(Number.POSITIVE_INFINITY)).toEqual(["0"]);
  });
});

describe("odometerDigitColumns", () => {
  it("assigns positions from the right so the leading digit is not the units column", () => {
    // Regression: an earlier version counted positions left-to-right and
    // rendered 2,861 as 1,682.
    const columns = odometerDigitColumns(2861);
    expect(columns.map((c) => c.char)).toEqual(["2", ",", "8", "6", "1"]);
    expect(columns.map((c) => c.digit)).toEqual([2, null, 8, 6, 1]);
    expect(columns.map((c) => c.positionFromRight)).toEqual([3, null, 2, 1, 0]);
  });

  it("keeps the units column at position 0 as the digit count grows", () => {
    expect(odometerDigitColumns(17142).map((c) => c.positionFromRight)).toEqual([4, 3, null, 2, 1, 0]);
    expect(odometerDigitColumns(999).map((c) => c.positionFromRight)).toEqual([2, 1, 0]);
    expect(odometerDigitColumns(1000).map((c) => c.positionFromRight)).toEqual([3, null, 2, 1, 0]);
    expect(odometerDigitColumns(0)).toEqual([{ char: "0", digit: 0, positionFromRight: 0 }]);
  });
});

describe("postedAgeLabel", () => {
  const now = 1_800_000_000_000;

  it("says unknown date for empty or invalid post times (undated live clips)", () => {
    expect(postedAgeLabel("")).toBe("unknown date");
    expect(postedAgeLabel(null)).toBe("unknown date");
    expect(postedAgeLabel(undefined)).toBe("unknown date");
    expect(postedAgeLabel("not a date")).toBe("unknown date");
  });

  it("falls back to the usual age for real timestamps", () => {
    expect(postedAgeLabel(new Date(now - 4_000).toISOString(), now)).toBe("just now");
    expect(postedAgeLabel(new Date(now - 3_600_000).toISOString(), now)).toBe("1h ago");
  });
});

describe("secondsAgo", () => {
  const now = 1_000_000_000_000;

  it("ticks in seconds, then minutes, hours and days", () => {
    expect(secondsAgo(now, now)).toBe("0s ago");
    expect(secondsAgo(now - 4_000, now)).toBe("4s ago");
    expect(secondsAgo(now - 59_000, now)).toBe("59s ago");
    expect(secondsAgo(now - 60_000, now)).toBe("1m ago");
    expect(secondsAgo(now - 5 * 60_000, now)).toBe("5m ago");
    expect(secondsAgo(now - 3 * 3_600_000, now)).toBe("3h ago");
    expect(secondsAgo(now - 26 * 3_600_000, now)).toBe("1d ago");
  });

  it("never reports a future timestamp", () => {
    expect(secondsAgo(now + 60_000, now)).toBe("0s ago");
  });
});
