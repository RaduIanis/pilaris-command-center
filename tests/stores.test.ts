import { describe, expect, it } from "vitest";
import { bucharestToday } from "../lib/format";
import { createMemoryStore } from "../lib/store-memory";

async function freshStore() {
  const store = createMemoryStore();
  await store.init();
  return store;
}

describe("memory store funnel (idempotent daily upsert)", () => {
  it("creates, then updates the same date instead of duplicating it", async () => {
    const store = await freshStore();

    const first = await store.ingest({
      funnel: { date: "2026-12-14", users_total: 100, users_with_server: 25, servers_total: 30 },
    });
    expect(first.funnel).toBe("created");

    const second = await store.ingest({
      funnel: { date: "2026-12-14", users_total: 110, users_with_server: 33, servers_total: 38 },
    });
    expect(second.funnel).toBe("updated");

    const snapshots = await store.listFunnel();
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({
      date: "2026-12-14",
      users_total: 110,
      users_with_server: 33,
      servers_total: 38,
    });
  });

  it("keeps one row per date, oldest first, defaulting the date to today", async () => {
    const store = await freshStore();
    await store.ingest({
      funnel: { date: "2026-12-15", users_total: 120, users_with_server: 40, servers_total: 44 },
    });
    await store.ingest({
      funnel: { date: "2026-12-13", users_total: 90, users_with_server: 18, servers_total: 20 },
    });
    const defaulted = await store.ingest({
      funnel: { users_total: 121, users_with_server: 41, servers_total: 45 },
    });
    // Same date as the Dec 15 row when run on Dec 15 locally, a new row otherwise.
    expect(["created", "updated"]).toContain(defaulted.funnel);

    const snapshots = await store.listFunnel();
    const dates = snapshots.map((snapshot) => snapshot.date);
    expect(dates).toContain(bucharestToday());
    expect(snapshots.find((s) => s.date === bucharestToday())?.users_total).toBe(121);
    expect(dates).toEqual([...dates].sort());
    expect(new Set(dates).size).toBe(dates.length); // still one row per date
  });

  it("reports null funnel when the ingest carries none", async () => {
    const store = await freshStore();
    const report = await store.ingest({ stats: { users: 500 } });
    expect(report.funnel).toBeNull();
    expect(await store.listFunnel()).toEqual([]);
  });
});

describe("memory store chat (regressions)", () => {
  it("queues owner messages as pending and answers them idempotently", async () => {
    const store = await freshStore();
    const owner = await store.addOwnerMessage("why is n14 not posted?");
    expect(owner.status).toBe("pending");
    expect(await store.listPendingChat()).toHaveLength(1);

    const answered = await store.replyToChat(owner.id, "Posted at 18:00.");
    expect(answered.ok).toBe(true);
    if (answered.ok) {
      expect(answered.already).toBe(false);
      expect(answered.reply?.reply_to).toBe(owner.id);
    }

    const again = await store.replyToChat(owner.id, "second answer");
    expect(again.ok).toBe(true);
    if (again.ok) {
      expect(again.already).toBe(true);
      expect(again.reply?.body).toBe("Posted at 18:00."); // first answer kept
    }

    expect(await store.listPendingChat()).toHaveLength(0);
    const thread = await store.listChat(0);
    expect(thread.map((m) => m.role)).toEqual(["owner", "buffy"]);
    expect(thread[0]?.status).toBe("answered");
  });

  it("attaches an ingest reply to the oldest pending owner message", async () => {
    const store = await freshStore();
    const first = await store.addOwnerMessage("first");
    await store.addOwnerMessage("second");

    const report = await store.ingest({ reply: { text: "on it" } });
    expect(report.reply).not.toBeNull();

    const thread = await store.listChat(0);
    const buffy = thread.find((m) => m.role === "buffy");
    expect(buffy?.reply_to).toBe(first.id);

    const pending = await store.listPendingChat();
    expect(pending.map((m) => m.body)).toEqual(["second"]);
  });

  it("404s replies to unknown or Buffy messages", async () => {
    const store = await freshStore();
    expect(await store.replyToChat(999, "hi")).toEqual({ ok: false, reason: "not_found" });
    const buffy = await store.addBuffyMessage("note");
    expect(await store.replyToChat(buffy.id, "hi")).toEqual({ ok: false, reason: "not_found" });
  });
});

describe("memory store tasks (regressions)", () => {
  it("queues, lists pending oldest first, and completes idempotently", async () => {
    const store = await freshStore();
    const a = await store.addTask("post n14");
    const b = await store.addTask("check shorts");
    expect((await store.listPendingTasks()).map((t) => t.id)).toEqual([a.id, b.id]);

    const done = await store.completeTask(a.id, "posted at 18:00");
    expect(done.ok).toBe(true);
    if (done.ok) {
      expect(done.already).toBe(false);
      expect(done.task.status).toBe("done");
      expect(done.task.result).toBe("posted at 18:00");
    }

    const again = await store.completeTask(a.id, "different result");
    expect(again.ok).toBe(true);
    if (again.ok) {
      expect(again.already).toBe(true);
      expect(again.task.result).toBe("posted at 18:00"); // first result kept
    }

    expect((await store.listPendingTasks()).map((t) => t.id)).toEqual([b.id]);
    expect(await store.completeTask(999, "x")).toEqual({ ok: false, reason: "not_found" });
  });
});

describe("memory store clips and accounts (regressions)", () => {
  it("merges per-channel stats and keeps the clip total in sync", async () => {
    const store = await freshStore();
    const created = await store.ingest({
      clips: [
        {
          id: "clip_new",
          platform: "tiktok",
          hook: "new hook",
          posted_at: "2026-12-15T10:00:00Z",
          stats: [{ platform: "tiktok", views: 100, likes: 5 }],
        },
      ],
    });
    expect(created.clips.created).toBe(1);

    await store.ingest({
      clips: [
        {
          id: "clip_new",
          stats: [
            { platform: "tiktok", views: 150 },
            { platform: "youtube", views: 50 },
          ],
        },
      ],
    });

    const clip = await store.getClip("clip_new");
    expect(clip?.stats.tiktok.views).toBe(150);
    expect(clip?.stats.tiktok.likes).toBe(5); // untouched metric preserved
    expect(clip?.stats.youtube.views).toBe(50);
    expect(clip?.views).toBe(200);
  });

  it("never changes the rating through ingest", async () => {
    const store = await freshStore();
    const [seeded] = await store.listClips();
    expect(seeded).toBeDefined();
    await store.rateClip(seeded?.id as string, 5);

    await store.ingest({
      clips: [{ id: seeded?.id as string, hook: "edited hook", stats: [{ platform: "tiktok", views: 1 }] }],
    });

    const after = await store.getClip(seeded?.id as string);
    expect(after?.rating).toBe(5);
    expect(after?.hook).toBe("edited hook");
  });

  it("upserts account stats per platform", async () => {
    const store = await freshStore();
    const first = await store.ingest({
      accounts: [{ platform: "instagram", followers: 7, total_views: 7353 }],
    });
    expect(first.accounts).toEqual({ created: 1, updated: 0 });

    const second = await store.ingest({
      accounts: [{ platform: "instagram", followers: 8 }],
    });
    expect(second.accounts).toEqual({ created: 0, updated: 1 });

    const accounts = await store.getAccountStats();
    expect(accounts.instagram?.followers).toBe(8);
    expect(accounts.instagram?.total_views).toBe(7353); // preserved
  });
});
