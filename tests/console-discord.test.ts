import { describe, expect, it } from "vitest";
import {
  consoleHourKey,
  consoleUpdatedLabel,
  hourlyConsoleHistory,
  resolveConsoleDisplay,
  validateConsoleInput,
} from "../lib/console";
import {
  discordChartPoints,
  discordNet,
  discordSeries,
  discordWindowTotals,
  formatDiscordNet,
  mergeDiscordSnapshot,
  normalizeRecentEvents,
  validateDiscordInput,
} from "../lib/discord";
import { parseIngestBody } from "../lib/ingest";
import { createMemoryStore } from "../lib/store-memory";
import { bucharestToday } from "../lib/format";
import type { BrandStats, ConsoleSnapshot } from "../lib/types";

const TODAY = "2026-12-15";

function brand(overrides: Partial<BrandStats> = {}): BrandStats {
  return {
    users: 60,
    servers: 17,
    players: null,
    source: null,
    updated_at: "2026-12-14T00:00:00.000Z",
    ...overrides,
  };
}

describe("validateConsoleInput", () => {
  it("accepts live panel counts and the hosted_players alias", () => {
    expect(validateConsoleInput({ users: 82, servers: 31 })).toEqual({
      ok: true,
      console: { users: 82, servers: 31 },
    });
    expect(validateConsoleInput({ users: "82", servers: 31.4, hosted_players: 5 })).toEqual({
      ok: true,
      console: { users: 82, servers: 31, players: 5 },
    });
    expect(validateConsoleInput({ users: 82, servers: 31, players: null })).toEqual({
      ok: true,
      console: { users: 82, servers: 31, players: null },
    });
  });

  it("normalizes captured_at and rejects bad payloads", () => {
    const ok = validateConsoleInput({ users: 1, servers: 2, captured_at: "2026-12-15T10:00:00+02:00" });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.console.captured_at).toBe("2026-12-15T08:00:00.000Z");

    for (const bad of [
      null,
      "console",
      {},
      { users: -1 },
      { servers: "many" },
      { players: null },
      { users: 1, captured_at: "not a date" },
    ]) {
      expect(validateConsoleInput(bad).ok).toBe(false);
    }
  });
});

describe("hourlyConsoleHistory + display resolution", () => {
  const snap = (captured_at: string, users: number, servers: number): ConsoleSnapshot => ({
    users,
    servers,
    players: null,
    captured_at,
    updated_at: captured_at,
  });

  it("keeps only the latest snapshot per hour, oldest first", () => {
    const history = hourlyConsoleHistory([
      snap("2026-12-15T10:05:00.000Z", 80, 30),
      snap("2026-12-15T10:55:00.000Z", 82, 31),
      snap("2026-12-15T11:02:00.000Z", 83, 31),
      snap("garbage", 1, 1),
    ]);
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({ hour: "2026-12-15T10", users: 82, servers: 31 });
    expect(history[1]).toMatchObject({ hour: "2026-12-15T11", users: 83 });
    expect(consoleHourKey("2026-12-15T10:55:00.000Z")).toBe("2026-12-15T10");
    expect(consoleHourKey("garbage")).toBe("");
  });

  it("live console wins per field; brand stats are the fallback", () => {
    expect(resolveConsoleDisplay(brand(), null)).toEqual({
      users: 60,
      servers: 17,
      players: null,
      updated_at: "2026-12-14T00:00:00.000Z",
      live: false,
    });
    expect(resolveConsoleDisplay(brand(), snap("2026-12-15T10:00:00.000Z", 82, 31))).toMatchObject({
      users: 82,
      servers: 31,
      live: true,
      updated_at: "2026-12-15T10:00:00.000Z",
    });
    const partial: ConsoleSnapshot = {
      users: null,
      servers: 31,
      players: 7,
      captured_at: "2026-12-15T10:00:00.000Z",
      updated_at: "2026-12-15T10:00:00.000Z",
    };
    expect(resolveConsoleDisplay(brand(), partial)).toMatchObject({ users: 60, servers: 31, players: 7 });
  });

  it("labels the age in seconds/minutes and stays honest when missing", () => {
    const now = new Date("2026-12-15T10:00:42.000Z").getTime();
    expect(consoleUpdatedLabel("2026-12-15T10:00:00.000Z", now)).toBe("updated 42s ago");
    expect(consoleUpdatedLabel("2026-12-15T09:58:00.000Z", now)).toBe("updated 2m ago");
    expect(consoleUpdatedLabel(null, now)).toBe("not connected yet");
    expect(consoleUpdatedLabel("garbage", now)).toBe("not connected yet");
  });
});

describe("validateDiscordInput + series helpers", () => {
  it("accepts a full VPS payload, derives net and fills 14 days", () => {
    const result = validateDiscordInput(
      {
        members: 250,
        joins_today: 4,
        leaves_today: 1,
        days: [
          { date: "2026-12-15", joins: 4, leaves: 1 },
          { date: "2026-12-13", joins: 2, leaves: 0 },
          { date: "2026-11-01", joins: 99, leaves: 99 },
        ],
        recent_events: [
          { username: "ana", event: "join", at: "2026-12-15T09:00:00.000Z" },
          { username: "bob", event: "leave", at: "2026-12-15T11:00:00.000Z" },
        ],
      },
      TODAY,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.discord.members).toBe(250);
    expect(result.discord.net_today).toBe(3);
    expect(result.discord.days).toHaveLength(14);
    expect(result.discord.days?.[0]?.date).toBe("2026-12-02");
    expect(result.discord.days?.[13]).toEqual({ date: TODAY, joins: 4, leaves: 1 });
    expect(result.discord.days?.[11]).toEqual({ date: "2026-12-13", joins: 2, leaves: 0 });
    // Today is the newest event, so it sorts first.
    expect(result.discord.recent_events?.[0]?.username).toBe("bob");
  });

  it("accepts aliases and a negative net without joins/leaves", () => {
    const result = validateDiscordInput({ member_count: 10, net_today: -2 }, TODAY);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.discord.members).toBe(10);
      expect(result.discord.net_today).toBe(-2);
    }
  });

  it("rejects bad dates, counts and event kinds", () => {
    for (const bad of [
      null,
      {},
      { members: -1 },
      { joins_today: "many" },
      { days: [{ date: "2026-02-30", joins: 1, leaves: 0 }] },
      { days: [{ date: TODAY }] },
      { recent_events: [{ username: "x", event: "kick", at: "2026-12-15T10:00:00.000Z" }] },
      { recent_events: [{ event: "join", at: "2026-12-15T10:00:00.000Z" }] },
    ]) {
      const result = validateDiscordInput(bad, TODAY);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain("discord");
    }
  });

  it("discordSeries fills zeros, dedupes by date and drops out-of-window days", () => {
    const series = discordSeries(
      [
        { date: TODAY, joins: 1, leaves: 1 },
        { date: TODAY, joins: 5, leaves: 2 },
        { date: "2026-01-01", joins: 9, leaves: 9 },
      ],
      TODAY,
      3,
    );
    expect(series).toEqual([
      { date: "2026-12-13", joins: 0, leaves: 0 },
      { date: "2026-12-14", joins: 0, leaves: 0 },
      { date: TODAY, joins: 5, leaves: 2 },
    ]);
  });

  it("net, formatting, window totals and chart points", () => {
    expect(discordNet(4, 1)).toBe(3);
    expect(discordNet(1, 4)).toBe(-3);
    expect(formatDiscordNet(3)).toBe("+3");
    expect(formatDiscordNet(-3)).toBe("-3");
    expect(formatDiscordNet(0)).toBe("0");
    expect(formatDiscordNet(null)).toBe("—");

    const days = [
      { date: "2026-12-14", joins: 2, leaves: 1 },
      { date: TODAY, joins: 4, leaves: 0 },
    ];
    expect(discordWindowTotals(days)).toEqual({ joins: 6, leaves: 1, net: 5 });
    const points = discordChartPoints(days);
    expect(points[0]).toMatchObject({ date: "2026-12-14", net: 1, label: "14 Dec" });
    expect(points[1]?.labelLong).toContain("15 December 2026");
  });

  it("normalizeRecentEvents sorts newest first and caps at 10", () => {
    const events = Array.from({ length: 12 }, (_, i) => ({
      username: `user${i}`,
      event: i % 2 === 0 ? ("join" as const) : ("leave" as const),
      at: `2026-12-15T${String(i).padStart(2, "0")}:00:00.000Z`,
    }));
    const normalized = normalizeRecentEvents(events, 10);
    expect(normalized).toHaveLength(10);
    expect(normalized[0]?.username).toBe("user11");
    expect(normalized[9]?.username).toBe("user2");
  });

  it("mergeDiscordSnapshot keeps absent fields from the previous snapshot", () => {
    const first = mergeDiscordSnapshot(
      null,
      { members: 100, joins_today: 2, leaves_today: 1 },
      "2026-12-15T10:00:00.000Z",
    );
    expect(first).toMatchObject({ members: 100, joins_today: 2, leaves_today: 1, net_today: 1 });
    const second = mergeDiscordSnapshot(first, { members: 101 }, "2026-12-15T11:00:00.000Z");
    expect(second).toMatchObject({ members: 101, joins_today: 2, leaves_today: 1, net_today: 1 });
    expect(second.updated_at).toBe("2026-12-15T11:00:00.000Z");
  });
});

describe("parseIngestBody console + discord", () => {
  it("accepts console-only and discord-only bodies", () => {
    const consoleOnly = parseIngestBody({
      console: { users: 82, servers: 31, players: null, captured_at: "2026-12-15T10:00:00.000Z" },
    });
    expect(consoleOnly.ok).toBe(true);
    if (consoleOnly.ok) expect(consoleOnly.body.console).toMatchObject({ users: 82, servers: 31 });

    const discordOnly = parseIngestBody({ discord: { members: 250, joins_today: 1, leaves_today: 0 } });
    expect(discordOnly.ok).toBe(true);
    if (discordOnly.ok) {
      expect(discordOnly.body.discord?.net_today).toBe(1);
      expect(discordOnly.body.console).toBeUndefined();
    }
  });

  it("rejects invalid console/discord without writing", () => {
    const badConsole = parseIngestBody({ console: { users: -5 } });
    expect(badConsole.ok).toBe(false);
    if (!badConsole.ok) expect(badConsole.error).toContain("console");

    const badDiscord = parseIngestBody({ discord: { days: [{ date: "nope", joins: 1 }] } });
    expect(badDiscord.ok).toBe(false);
    if (!badDiscord.ok) expect(badDiscord.error).toContain("discord");
  });
});

describe("memory store console + discord ingest", () => {
  it("stores the latest console snapshot, updates brand stats and buckets hourly history", async () => {
    const store = createMemoryStore();
    await store.init();

    const first = await store.ingest({
      console: { users: 82, servers: 31, players: null, captured_at: "2026-12-15T10:00:00.000Z" },
    });
    expect(first.console).toBe(true);
    expect(first.discord).toBe(false);
    expect(await store.getStats()).toMatchObject({ users: 82, servers: 31, source: "console" });
    expect(await store.getConsole()).toMatchObject({ users: 82, servers: 31, players: null });

    await store.ingest({
      console: { users: 83, servers: 31, captured_at: "2026-12-15T10:40:00.000Z" },
    });
    await store.ingest({
      console: { users: 84, servers: 32, captured_at: "2026-12-15T11:05:00.000Z" },
    });

    expect(await store.getConsole()).toMatchObject({ users: 84, servers: 32 });
    const history = await store.listConsoleHistory();
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({ users: 83, servers: 31 });
    expect(history[1]).toMatchObject({ users: 84, servers: 32 });
  });

  it("stores discord snapshots, merges partial pushes and reports null before any push", async () => {
    const store = createMemoryStore();
    await store.init();
    expect(await store.getDiscord()).toBeNull();
    expect(await store.getConsole()).toBeNull();

    const report = await store.ingest({
      discord: {
        members: 250,
        joins_today: 4,
        leaves_today: 1,
        days: [{ date: bucharestToday(), joins: 4, leaves: 1 }],
        recent_events: [{ username: "ana", event: "join", at: "2026-12-15T09:00:00.000Z" }],
      },
    });
    expect(report.discord).toBe(true);
    expect(report.console).toBe(false);

    const snapshot = await store.getDiscord();
    expect(snapshot).toMatchObject({ members: 250, joins_today: 4, leaves_today: 1, net_today: 3 });
    expect(snapshot?.days).toHaveLength(14);
    expect(snapshot?.recent_events).toEqual([
      { username: "ana", event: "join", at: "2026-12-15T09:00:00.000Z" },
    ]);

    // A partial push (members only) keeps the previous today numbers.
    await store.ingest({ discord: { members: 251 } });
    expect(await store.getDiscord()).toMatchObject({ members: 251, joins_today: 4, net_today: 3 });
  });
});
