import { describe, expect, it } from "vitest";
import { countDirection, easeOutCubic, secondsAgo } from "../lib/format";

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
