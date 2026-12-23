const fs = require("fs");
const http = require("http");
const path = require("path");
const { URL } = require("url");
const {
  VALID_STATUSES,
  SCORE_KEYS,
  createDefaultProfile,
  normalizeEntry,
  normalizeProfile,
  normalizeUser,
  writeProfileAtomic,
} = require("./profile-store");

const PORT = Number(process.env.PORT || 5173);
const VNDB_ENDPOINT = "https://api.vndb.org/kana/vn";
const CACHE_TTL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 12000;
const RANDOM_TOP_PAGE_DELAY_MS = 200;
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = path.join(__dirname, "data");
const PROFILE_PATH = path.join(DATA_DIR, "profile.json");

let top500Cache = {
  expiresAt: 0,
  results: [],
};

const LIST_FIELDS = [
  "id",
  "title",
  "alttitle",
  "released",
  "image.thumbnail",
  "image.sexual",
  "image.violence",
  "rating",
  "average",
  "votecount",
  "length_minutes",
].join(",");

const DETAIL_FIELDS = [
  "id",
  "title",
  "alttitle",
  "description",
  "released",
  "image.url",
  "image.thumbnail",
  "image.sexual",
  "image.violence",
  "rating",
  "average",
  "votecount",
  "length_minutes",
  "tags.name",
  "tags.rating",
  "developers.name",
].join(",");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

const cache = new Map();

function clamp(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, Math.trunc(number)));
}

function normalizeOptionalNumber(value) {
  if (value === "" || value === null || value === undefined) {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function sendError(res, statusCode, message, details) {
  sendJson(res, statusCode, {
    error: message,
    details: details || null,
  });
}

async function readProfile() {
  try {
    const raw = await fs.promises.readFile(PROFILE_PATH, "utf8");
    return normalizeProfile(JSON.parse(raw.replace(/^\uFEFF/, "")));
  } catch (error) {
    if (error.code === "ENOENT") {
      return createDefaultProfile();
    }
    throw error;
  }
}

async function writeProfile(profile) {
  return writeProfileAtomic(PROFILE_PATH, profile);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.setEncoding("utf8");

    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 128 * 1024) {
        reject(new Error("Request body is too large."));
        req.destroy();
      }
    });

    req.on("end", () => {
      if (!body.trim()) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("Invalid JSON body."));
      }
    });

    req.on("error", reject);
  });
}

function normalizeProfileEntry(id, body) {
  return normalizeEntry(id, body, { strict: true, preserveUpdatedAt: false });
}

function getCacheKey(body) {
  return JSON.stringify(body);
}

async function queryVndb(body) {
  const cacheKey = getCacheKey(body);
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(VNDB_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "User-Agent": "gal-wiki-prototype/0.1",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const text = await response.text();
    if (!response.ok) {
      const message = text.trim() || response.statusText;
      const error = new Error(message);
      error.statusCode = response.status;
      throw error;
    }

    const payload = JSON.parse(text);
    cache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      payload,
    });
    return payload;
  } finally {
    clearTimeout(timeout);
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function queryVndbWithRetry(body, retries = 1) {
  let lastError;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await queryVndb(body);
    } catch (error) {
      lastError = error;
      if (attempt >= retries || error.statusCode === 400) {
        throw error;
      }
      await wait(350 * (attempt + 1));
    }
  }

  throw lastError;
}

function cleanBbCode(text) {
  if (!text) {
    return "";
  }

  return String(text)
    .replace(/\[url=([^\]]+)\]([^\[]+)\[\/url\]/gi, "$2")
    .replace(/\[url\]([^\[]+)\[\/url\]/gi, "$1")
    .replace(/\[(?:\/)?(?:b|i|u|spoiler|quote|raw|code)\]/gi, "")
    .replace(/\[[^\]]+\]/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function getYear(released) {
  const match = typeof released === "string" ? released.match(/^(\d{4})/) : null;
  return match ? Number(match[1]) : null;
}

function mapVn(item, includeDetail = false) {
  const tags = Array.isArray(item.tags)
    ? item.tags
        .filter((tag) => tag && tag.name)
        .sort((a, b) => (b.rating || 0) - (a.rating || 0))
        .slice(0, 12)
        .map((tag) => ({
          name: tag.name,
          rating: Number(tag.rating || 0),
        }))
    : [];

  const mapped = {
    id: item.id,
    title: item.title || "Untitled",
    altTitle: item.alttitle || "",
    coverThumb: item.image?.thumbnail || "",
    coverFull: item.image?.url || item.image?.thumbnail || "",
    rating: item.rating ?? null,
    average: item.average ?? null,
    voteCount: item.votecount ?? 0,
    released: item.released || "unknown",
    year: getYear(item.released),
    lengthMinutes: item.length_minutes ?? null,
    sexualLevel: item.image?.sexual ?? null,
    violenceLevel: item.image?.violence ?? null,
  };

  if (includeDetail) {
    mapped.developers = Array.isArray(item.developers)
      ? item.developers.map((developer) => developer.name).filter(Boolean)
      : [];
    mapped.tags = tags;
    mapped.description = cleanBbCode(item.description);
    mapped.vndbUrl = `https://vndb.org/${item.id}`;
  }

  return mapped;
}

async function handleTop(url, res) {
  const limit = clamp(url.searchParams.get("limit"), 1, 100, 50);
  const payload = await queryVndb({
    fields: LIST_FIELDS,
    sort: "rating",
    reverse: true,
    results: limit,
  });

  sendJson(res, 200, {
    source: "vndb",
    mode: "top",
    more: Boolean(payload.more),
    results: payload.results.map((item, index) => ({
      rank: index + 1,
      ...mapVn(item),
    })),
  });
}

async function handleSearch(url, res) {
  const query = (url.searchParams.get("q") || "").trim();
  const limit = clamp(url.searchParams.get("limit"), 1, 50, 30);

  if (!query) {
    sendJson(res, 200, {
      source: "vndb",
      mode: "search",
      query,
      more: false,
      results: [],
    });
    return;
  }

  const payload = await queryVndb({
    fields: LIST_FIELDS,
    filters: ["search", "=", query],
    sort: "searchrank",
    results: limit,
  });

  sendJson(res, 200, {
    source: "vndb",
    mode: "search",
    query,
    more: Boolean(payload.more),
    results: payload.results.map((item, index) => ({
      rank: index + 1,
      ...mapVn(item),
    })),
  });
}

async function handleDetail(id, res) {
  const payload = await queryVndb({
    fields: DETAIL_FIELDS,
    filters: ["id", "=", id],
    results: 1,
  });

  const item = payload.results[0];
  if (!item) {
    sendError(res, 404, "没有找到这个 VNDB 条目。");
    return;
  }

  sendJson(res, 200, {
    source: "vndb",
    result: mapVn(item, true),
  });
}

async function handleRandomTop(res) {
  if (!top500Cache.results.length || top500Cache.expiresAt <= Date.now()) {
    const results = [];

    for (const page of [1, 2, 3, 4, 5]) {
      if (page > 1) {
        await wait(RANDOM_TOP_PAGE_DELAY_MS);
      }

      let payload;
      try {
        payload = await queryVndbWithRetry(
          {
            fields: LIST_FIELDS,
            sort: "rating",
            reverse: true,
            results: 100,
            page,
          },
          2,
        );
      } catch (error) {
        if (!results.length) {
          throw error;
        }
        break;
      }

      results.push(
        ...payload.results.map((item, index) => ({
          rank: (page - 1) * 100 + index + 1,
          ...mapVn(item),
        })),
      );
    }

    top500Cache = {
      expiresAt: Date.now() + CACHE_TTL_MS,
      results: results.slice(0, 500),
    };
  }

  const randomIndex = Math.floor(Math.random() * top500Cache.results.length);
  sendJson(res, 200, {
    source: "vndb",
    mode: "random-top",
    poolSize: top500Cache.results.length,
    result: top500Cache.results[randomIndex],
  });
}

async function handleGetProfile(res) {
  sendJson(res, 200, await readProfile());
}

async function handlePatchProfileUser(req, res) {
  const body = await readJsonBody(req);
  const profile = await readProfile();
  profile.user = normalizeUser(body, true);
  sendJson(res, 200, { profile: await writeProfile(profile) });
}

async function handlePutProfile(req, res) {
  const body = await readJsonBody(req);
  const imported = normalizeProfile(body, { strict: true, preserveUpdatedAt: true });
  sendJson(res, 200, { profile: await writeProfile(imported), imported: Object.keys(imported.entries).length });
}

async function handlePutProfileEntry(req, res, id) {
  const body = await readJsonBody(req);
  const profile = await readProfile();
  const entry = normalizeProfileEntry(id, body);
  profile.entries[id] = entry;
  const saved = await writeProfile(profile);
  sendJson(res, 200, {
    profile: saved,
    entry,
  });
}

async function handleDeleteProfileEntry(res, id) {
  const profile = await readProfile();
  delete profile.entries[id];
  const saved = await writeProfile(profile);
  sendJson(res, 200, {
    profile: saved,
    removed: id,
  });
}

async function handleApi(req, res, url) {
  try {
    if (url.pathname === "/api/profile" && req.method === "GET") {
      await handleGetProfile(res);
      return;
    }

    if (url.pathname === "/api/profile" && req.method === "PUT") {
      await handlePutProfile(req, res);
      return;
    }

    if (url.pathname === "/api/profile/user" && req.method === "PATCH") {
      await handlePatchProfileUser(req, res);
      return;
    }

    const profileEntryMatch = url.pathname.match(/^\/api\/profile\/vns\/(v\d+)$/);
    if (profileEntryMatch && req.method === "PUT") {
      await handlePutProfileEntry(req, res, profileEntryMatch[1]);
      return;
    }

    if (profileEntryMatch && req.method === "DELETE") {
      await handleDeleteProfileEntry(res, profileEntryMatch[1]);
      return;
    }

    if (req.method !== "GET") {
      sendError(res, 405, "这个接口不支持当前请求方法。");
      return;
    }

    if (url.pathname === "/api/vns/top") {
      await handleTop(url, res);
      return;
    }

    if (url.pathname === "/api/vns/search") {
      await handleSearch(url, res);
      return;
    }

    if (url.pathname === "/api/vns/random-top") {
      await handleRandomTop(res);
      return;
    }

    const detailMatch = url.pathname.match(/^\/api\/vns\/(v\d+)$/);
    if (detailMatch) {
      await handleDetail(detailMatch[1], res);
      return;
    }

    sendError(res, 404, "没有这个 API 路径。");
  } catch (error) {
    const status =
      error.statusCode === 400
        ? 400
        : error.statusCode === 429
          ? 429
          : error.statusCode >= 400
            ? 502
            : 500;
    const message =
      error.name === "AbortError"
        ? "VNDB 请求超时，请稍后重试。"
        : status === 429
          ? "VNDB 请求过于频繁，请稍后再试。"
          : status === 400
            ? error.message
            : "连接 VNDB 或读取本地数据时出错，请稍后重试。";
    sendError(res, status, message, error.message);
  }
}

function serveStatic(req, res, url) {
  const requestedPath = decodeURIComponent(url.pathname);
  const relativePath = requestedPath === "/" ? "index.html" : requestedPath.replace(/^\/+/, "");
  const filePath = path.resolve(PUBLIC_DIR, relativePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  fs.stat(filePath, (statError, stats) => {
    if (statError || !stats.isFile()) {
      const fallbackPath = path.join(PUBLIC_DIR, "index.html");
      fs.createReadStream(fallbackPath)
        .on("error", () => {
          res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("Not found");
        })
        .pipe(res);
      return;
    }

    const contentType = MIME_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": "no-cache",
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (url.pathname.startsWith("/api/")) {
    handleApi(req, res, url);
    return;
  }

  serveStatic(req, res, url);
});

server.listen(PORT, () => {
  console.log(`Gal Wiki prototype running at http://localhost:${PORT}`);
});
