const fs = require("fs");

const PROFILE_VERSION = 2;
const VALID_STATUSES = new Set(["wishlist", "playing", "finished", "paused", "dropped"]);
const SCORE_KEYS = ["story", "character", "visual", "music", "system", "overall"];

function validationError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function normalizeOptionalNumber(value) {
  if (value === "" || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeUser(user, strict = false) {
  const name = String(user?.name ?? "本地玩家").trim();
  if (strict && (!name || name.length > 40)) {
    throw validationError("昵称长度必须在 1 到 40 个字符之间。");
  }
  return { id: "local", name: name.slice(0, 40) || "本地玩家" };
}

function normalizeScores(rawScores, strict = false) {
  const scores = {};
  const source = rawScores && typeof rawScores === "object" ? rawScores : {};
  for (const key of SCORE_KEYS) {
    const rawValue = source[key];
    if (rawValue === "" || rawValue === null || rawValue === undefined) continue;
    const value = Number(rawValue);
    if (!Number.isFinite(value) || value < 1 || value > 10) {
      if (strict) throw validationError(`${key} 必须是 1 到 10 之间的数字。`);
      continue;
    }
    scores[key] = Math.round(value * 10) / 10;
  }
  return scores;
}

function normalizeEntry(id, body = {}, { strict = false, preserveUpdatedAt = false } = {}) {
  if (!/^v\d+$/.test(String(id))) throw validationError("档案中存在无效的 VNDB ID。");
  const vn = body.vn && typeof body.vn === "object" ? body.vn : body;
  if (strict && body.status !== undefined && !VALID_STATUSES.has(body.status)) {
    throw validationError(`${id} 的游玩状态无效。`);
  }
  const status = VALID_STATUSES.has(body.status) ? body.status : "wishlist";
  const year = normalizeOptionalNumber(vn.year ?? body.year);
  const vndbRating = normalizeOptionalNumber(vn.vndbRating ?? body.vndbRating);
  const voteCount = normalizeOptionalNumber(vn.voteCount ?? body.voteCount);
  const title = String(vn.title || body.title || id).trim();
  const review = String(body.review || "");
  if (strict && (!title || title.length > 240)) throw validationError(`${id} 的标题无效。`);
  if (strict && review.length > 2000) throw validationError(`${id} 的短评超过 2000 字。`);
  return {
    id: String(id),
    title: (title || String(id)).slice(0, 240),
    altTitle: String(vn.altTitle || body.altTitle || "").slice(0, 240),
    coverThumb: String(vn.coverThumb || body.coverThumb || "").slice(0, 1000),
    year,
    vndbRating,
    voteCount: voteCount ?? 0,
    status,
    favorite: Boolean(body.favorite),
    scores: normalizeScores(body.scores, strict),
    review: review.slice(0, 2000),
    updatedAt: preserveUpdatedAt && body.updatedAt ? String(body.updatedAt) : new Date().toISOString(),
  };
}

function createDefaultProfile() {
  return { version: PROFILE_VERSION, user: { id: "local", name: "本地玩家" }, entries: {} };
}

function normalizeProfile(profile, { strict = false, preserveUpdatedAt = true } = {}) {
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
    if (strict) throw validationError("导入文件不是有效的个人档案对象。");
    return createDefaultProfile();
  }
  const sourceEntries = profile.entries && typeof profile.entries === "object" && !Array.isArray(profile.entries)
    ? profile.entries
    : {};
  if (strict && (!profile.entries || Array.isArray(profile.entries) || typeof profile.entries !== "object")) {
    throw validationError("导入文件缺少有效的 entries 对象。");
  }
  const entries = {};
  for (const [id, entry] of Object.entries(sourceEntries)) {
    entries[id] = normalizeEntry(id, entry, { strict, preserveUpdatedAt });
  }
  return { version: PROFILE_VERSION, user: normalizeUser(profile.user, strict), entries };
}

async function writeProfileAtomic(filePath, profile) {
  const normalized = normalizeProfile(profile, { strict: true, preserveUpdatedAt: true });
  const tempPath = `${filePath}.tmp`;
  await fs.promises.mkdir(require("path").dirname(filePath), { recursive: true });
  await fs.promises.writeFile(tempPath, `${JSON.stringify(normalized, null, 2)}\n`, "utf8");
  await fs.promises.rename(tempPath, filePath);
  return normalized;
}

module.exports = {
  PROFILE_VERSION,
  SCORE_KEYS,
  VALID_STATUSES,
  createDefaultProfile,
  normalizeEntry,
  normalizeProfile,
  normalizeScores,
  normalizeUser,
  writeProfileAtomic,
};
