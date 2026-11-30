import assert from "node:assert/strict";
import test from "node:test";
import { createIncludedArtifactsSync } from "./included-artifacts.mjs";

const signedIn = (deviceId = "dev-1") => ({ status: "connected", deviceId });

function fixture(answers) {
  let clock = 1_000_000;
  const sent = [], timers = [];
  const sync = createIncludedArtifactsSync({
    fetchAccess: async () => { const next = answers.shift(); if (next instanceof Error) throw next; return next ?? null; },
    send: (access, note) => sent.push(note ? { access, ...note } : { access }),
    now: () => clock,
    setTimer: (fn, ms) => { const timer = { fn, ms }; timers.push(timer); return timer; },
    clearTimer: timer => { const at = timers.indexOf(timer); if (at >= 0) timers.splice(at, 1); },
  });
  return { sync, sent, timers, tick: ms => { clock += ms; } };
}

test("hands a signed-in desktop's token to the server and fetches a new one ten minutes before it ends", async () => {
  const f = fixture([{ url: "https://artifacts.test", token: "t1", expiresAt: 1_000_000 + 3_600_000 }, { url: "https://artifacts.test", token: "t2", expiresAt: 1_000_000 + 7_200_000 }]);
  await f.sync.onState(signedIn());
  assert.deepEqual(f.sent, [{ access: { url: "https://artifacts.test", token: "t1" } }]);
  assert.equal(f.timers.length, 1);
  assert.equal(f.timers[0].ms, 3_600_000 - 600_000);
  await f.sync.onState(signedIn());
  assert.equal(f.sent.length, 1);
  const renew = f.timers.shift();
  renew.fn();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.sent.at(-1), { access: { url: "https://artifacts.test", token: "t2" } });
});

test("a sign-out clears the server's token and stops renewing", async () => {
  const f = fixture([{ url: "https://artifacts.test", token: "t1", expiresAt: 1_000_000 + 3_600_000 }]);
  await f.sync.onState(signedIn());
  await f.sync.onState({ status: "signed-out" });
  assert.deepEqual(f.sent.at(-1), { access: null });
  assert.equal(f.timers.length, 0);
});

test("artifacts off at the account service: the server is told they aren't offered, and it is not asked again", async () => {
  const f = fixture([null]);
  await f.sync.onState(signedIn());
  assert.deepEqual(f.sent, [{ access: null, offered: false }]);
  await f.sync.onState(signedIn());
  assert.equal(f.sent.length, 1);
});

test("offline: tries again in a minute", async () => {
  const f = fixture([new Error("offline")]);
  await f.sync.onState(signedIn());
  assert.deepEqual(f.sent, []);
  assert.equal(f.timers[0].ms, 60_000);
});

test("a restarted server gets the held token again while it is still good", async () => {
  const f = fixture([{ url: "https://artifacts.test", token: "t1", expiresAt: 1_000_000 + 3_600_000 }]);
  await f.sync.onState(signedIn());
  f.sync.serverStarted();
  assert.equal(f.sent.length, 2);
  f.tick(3_700_000);
  f.sync.serverStarted();
  assert.equal(f.sent.length, 2);
});
