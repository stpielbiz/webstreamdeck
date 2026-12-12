import { describe, expect, test } from "bun:test";
import { createProgressSessionGuard, saveWithProgressSession } from "./progress-session";

const now = 1_800_000_000_000;
const result = (expires_at) => ({ data: { session: { expires_at } }, error: null });
const stop = { itemKind: "movie", title: "Violent Night", positionSeconds: 4545, durationSeconds: 6698 };

describe("long-playback progress saving", () => {
  test("renews an expired session before saving the exact 1:15:45 stop", async () => {
    const events = [];
    const auth = {
      getSession: async () => result(now / 1000 - 1),
      refreshSession: async () => { events.push("renew"); return result(now / 1000 + 3600); },
    };
    await saveWithProgressSession(stop, async (input) => { events.push(input); }, createProgressSessionGuard(auth, () => now));
    expect(events).toEqual(["renew", stop]);
  });

  test("renews credentials older than 45 minutes for episode saves too", async () => {
    let renewed = false;
    const auth = {
      getSession: async () => result(now / 1000 + 899),
      refreshSession: async () => { renewed = true; return result(now / 1000 + 3600); },
    };
    const episode = { ...stop, itemKind: "episode" };
    await saveWithProgressSession(episode, async (input) => { expect(renewed).toBe(true); expect(input).toEqual(episode); }, createProgressSessionGuard(auth, () => now));
  });

  test("does not make renewal requests for fresh credentials", async () => {
    let renewals = 0;
    const guard = createProgressSessionGuard({ getSession: async () => result(now / 1000 + 3600), refreshSession: async () => { renewals++; return result(now / 1000 + 3600); } }, () => now);
    await guard();
    expect(renewals).toBe(0);
  });

  test("concurrent final callbacks share one renewal", async () => {
    let renewals = 0;
    let finish;
    const guard = createProgressSessionGuard({ getSession: async () => result(now / 1000 - 1), refreshSession: () => { renewals++; return new Promise((resolve) => { finish = resolve; }); } }, () => now);
    const first = guard();
    const second = guard();
    await Promise.resolve();
    finish(result(now / 1000 + 3600));
    await Promise.all([first, second]);
    expect(renewals).toBe(1);
  });

  test("a rejected bearer forces renewal and retries the same stop point", async () => {
    const renewals = [];
    const saves = [];
    await saveWithProgressSession(stop, async (input) => {
      saves.push(input);
      if (saves.length === 1) throw { statusCode: 401 };
    }, async (force = false) => { renewals.push(force); });
    expect(renewals).toEqual([false, true]);
    expect(saves).toEqual([stop, stop]);
  });

  test("a failed renewal does not send an unauthenticated save and can be retried", async () => {
    let attempts = 0;
    let saves = 0;
    const guard = createProgressSessionGuard({ getSession: async () => result(now / 1000 - 1), refreshSession: async () => {
      attempts++;
      return attempts === 1 ? { data: { session: null }, error: new Error("offline") } : result(now / 1000 + 3600);
    } }, () => now);
    const save = async () => { saves++; };
    await expect(saveWithProgressSession(stop, save, guard)).rejects.toThrow("offline");
    expect(saves).toBe(0);
    await saveWithProgressSession(stop, save, guard);
    expect(saves).toBe(1);
  });
});