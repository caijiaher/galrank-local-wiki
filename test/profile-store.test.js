const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { normalizeEntry, normalizeProfile, normalizeUser, writeProfileAtomic } = require("../profile-store");

test("v1 profile migrates to v2 without losing entry data", () => {
  const profile = normalizeProfile({
    user: { name: "玩家" },
    entries: { v1: { id: "v1", title: "Demo", status: "finished", scores: { overall: 8.5 }, review: "ok", updatedAt: "2024-01-01T00:00:00.000Z" } },
  });
  assert.equal(profile.version, 2);
  assert.equal(profile.entries.v1.review, "ok");
  assert.equal(profile.entries.v1.favorite, false);
  assert.equal(profile.entries.v1.updatedAt, "2024-01-01T00:00:00.000Z");
});

test("favorite is accepted for a single saved entry", () => {
  const entry = normalizeEntry("v2002", { title: "STEINS;GATE", status: "playing", favorite: true, scores: {} }, { strict: true });
  assert.equal(entry.favorite, true);
  assert.equal(entry.status, "playing");
});

test("nickname validation trims and rejects invalid lengths", () => {
  assert.equal(normalizeUser({ name: "  深夜玩家  " }, true).name, "深夜玩家");
  assert.throws(() => normalizeUser({ name: "   " }, true), /1 到 40/);
  assert.throws(() => normalizeUser({ name: "x".repeat(41) }, true), /1 到 40/);
});

test("strict import rejects invalid ids, scores and statuses", () => {
  assert.throws(() => normalizeProfile({ user: { name: "x" }, entries: { nope: { title: "x" } } }, { strict: true }), /VNDB ID/);
  assert.throws(() => normalizeProfile({ user: { name: "x" }, entries: { v1: { title: "x", status: "done" } } }, { strict: true }), /状态/);
  assert.throws(() => normalizeProfile({ user: { name: "x" }, entries: { v1: { title: "x", scores: { overall: 11 } } } }, { strict: true }), /1 到 10/);
});

test("atomic write persists normalized v2 data and removes temp file", async () => {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "galrank-profile-"));
  const target = path.join(dir, "profile.json");
  const result = await writeProfileAtomic(target, { user: { name: "Tester" }, entries: {} });
  const disk = JSON.parse(await fs.promises.readFile(target, "utf8"));
  assert.equal(result.version, 2);
  assert.equal(disk.user.name, "Tester");
  assert.equal(fs.existsSync(`${target}.tmp`), false);
});
