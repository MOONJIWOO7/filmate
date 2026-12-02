// Vercel Serverless Function: TMDB 인증 정보는 서버 환경 변수에서만 읽습니다.
const allowedRoute = /^\/(?:discover\/(?:movie|tv)|genre\/(?:movie|tv)\/list|movie\/\d+(?:\/watch\/providers)?|tv\/\d+(?:\/watch\/providers)?)$/;
const allowedParams = new Set([
  "language", "region", "page", "with_genres", "with_origin_country", "sort_by",
  "include_adult", "vote_count.gte", "append_to_response", "watch_region",
  "with_watch_monetization_types", "with_runtime.gte", "with_runtime.lte"
]);
const memoryCache = new Map();

module.exports = async function tmdbProxy(req, res) {
  const requestOrigin = req.headers.origin;
  const allowedOrigins = String(process.env.FILMATE_ALLOWED_ORIGINS || "")
    .split(",").map(origin => origin.trim()).filter(Boolean);
  const requestHost = req.headers["x-forwarded-host"] || req.headers.host;
  const isLocalHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(requestHost || "");
  const requestProtocol = req.headers["x-forwarded-proto"] || (isLocalHost ? "http" : "https");
  const sameOrigin = requestOrigin && requestOrigin === `${requestProtocol}://${requestHost}`;
  if (requestOrigin && (sameOrigin || allowedOrigins.includes(requestOrigin))) {
    res.setHeader("Access-Control-Allow-Origin", requestOrigin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Accept");
  } else if (requestOrigin) {
    return res.status(403).json({ error: "This site is not allowed to access the TMDB proxy." });
  }
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "GET 요청만 지원합니다." });

  const route = String(req.query.path || "");
  if (!allowedRoute.test(route)) return res.status(400).json({ error: "허용되지 않은 TMDB 경로입니다." });

  const apiKey = process.env.TMDB_API_KEY;
  const accessToken = process.env.TMDB_READ_ACCESS_TOKEN;
  if (!apiKey && !accessToken) {
    return res.status(503).json({ error: "서버 환경 변수 TMDB_API_KEY 또는 TMDB_READ_ACCESS_TOKEN을 설정해주세요." });
  }

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(req.query)) {
    if (key === "path" || !allowedParams.has(key) || Array.isArray(value)) continue;
    if (String(value).length > 120) return res.status(400).json({ error: "요청 값이 너무 깁니다." });
    if (key === "page" && !/^[1-5]$/.test(String(value))) return res.status(400).json({ error: "요청 페이지 범위를 벗어났습니다." });
    if (key === "with_genres" && !/^\d+(?:[|,]\d+)*$/.test(String(value))) return res.status(400).json({ error: "장르 요청 값이 올바르지 않습니다." });
    if (key === "with_origin_country" && !/^[A-Z]{2}$/.test(String(value))) return res.status(400).json({ error: "국가 코드가 올바르지 않습니다." });
    if (key === "sort_by" && !["popularity.desc", "vote_average.desc"].includes(String(value))) return res.status(400).json({ error: "정렬 조건이 올바르지 않습니다." });
    if (key === "append_to_response" && !["credits,videos,keywords", "credits,videos,keywords,watch/providers"].includes(String(value))) return res.status(400).json({ error: "허용되지 않은 추가 요청입니다." });
    params.set(key, String(value));
  }
  params.set("include_adult", "false");
  params.set("language", "ko-KR");
  if (route.startsWith("/discover/")) {
    params.set("region", "KR");
    params.set("watch_region", "KR");
  }
  if (apiKey && !accessToken) params.set("api_key", apiKey);
  const url = `https://api.themoviedb.org/3${route}?${params.toString()}`;
  const cacheKey = url.replace(/([?&])api_key=[^&]+/, "$1api_key=[server]");
  const cached = memoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return res.status(cached.status).json(cached.body);
  }


  try {
    const upstream = await fetch(url, {
      headers: { accept: "application/json", ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) }
    });
    const body = await upstream.json();
    if (upstream.ok) {
      memoryCache.set(cacheKey, { body, status: upstream.status, expiresAt: Date.now() + 5 * 60 * 1000 });
      if (memoryCache.size > 100) memoryCache.delete(memoryCache.keys().next().value);
    }
    res.setHeader("Cache-Control", upstream.ok ? "public, s-maxage=300, stale-while-revalidate=600" : "no-store");
    return res.status(upstream.status).json(body);
  } catch {
    return res.status(502).json({ error: "TMDB에 연결하지 못했습니다. 잠시 후 다시 시도해주세요." });
  }
};
