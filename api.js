// 브라우저용 TMDB 클라이언트. 모든 요청은 인증 키가 없는 서버 프록시를 경유합니다.
const responseCache = new Map();
const apiBase = String(globalThis.FILMATE_API_BASE || "").replace(/\/+$/, "");

export async function tmdbRequest(path, params = {}, { signal } = {}) {
  const query = new URLSearchParams({ path });
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
  }
  const url = `${apiBase}/api/tmdb?${query.toString()}`;
  if (responseCache.has(url)) return responseCache.get(url);

  let response;
  try {
    response = await fetch(url, { headers: { Accept: "application/json" }, signal });
  } catch {
    throw new Error("Vercel API \uC11C\uBC84\uC5D0 \uC5F0\uACB0\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4. config.js\uC758 API \uC8FC\uC18C\uC640 Vercel\uC758 \uD5C8\uC6A9 \uCD9C\uCC98 \uC124\uC815\uC744 \uD655\uC778\uD574\uC8FC\uC138\uC694.");
  }
  let data;
  try { data = await response.json(); } catch { data = {}; }
  if (!response.ok) {
    const detail = data.error || data.status_message;
    if (response.status === 404) {
      throw new Error("TMDB API \uD504\uB85D\uC2DC\uB97C \uCC3E\uC744 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4 (404). GitHub Pages\uC5D0\uB294 \uC11C\uBC84 \uD568\uC218\uAC00 \uC5C6\uC73C\uBBC0\uB85C config.js\uC5D0 Vercel API \uC8FC\uC18C\uB97C \uC124\uC815\uD574\uC8FC\uC138\uC694.");
    }
    throw new Error(detail || `\uC694\uCCAD \uC2E4\uD328 (${response.status})`);
  }
  responseCache.set(url, data);
  if (responseCache.size > 80) responseCache.delete(responseCache.keys().next().value);
  return data;
}

export async function loadGenres(type) {
  return tmdbRequest(`/genre/${type}/list`, { language: "ko-KR" });
}

export async function discoverWorks({ mediaType, genreIds = [], country, page = 1, random = false, genreLogic = "OR", runtime }) {
  const params = {
    language: "ko-KR",
    region: "KR",
    watch_region: "KR",
    page,
    sort_by: random ? "popularity.desc" : "vote_average.desc",
    "vote_count.gte": random ? 0 : 20,
    include_adult: false
  };
  if (genreIds.length) params.with_genres = genreIds.join(genreLogic === "AND" ? "," : "|");
  if (country && country !== "any" && country !== "other") params.with_origin_country = country;
  if (runtime === "short" && mediaType === "movie") params["with_runtime.lte"] = 120;
  return tmdbRequest(`/discover/${mediaType}`, params);
}

export async function getWorkDetails(mediaType, id) {
  const kind = mediaType === "movie" ? "movie" : "tv";
  const [details, providers] = await Promise.all([
    tmdbRequest(`/${kind}/${id}`, { language: "ko-KR", append_to_response: "credits,videos,keywords" }),
    tmdbRequest(`/${kind}/${id}/watch/providers`, { language: "ko-KR" })
  ]);
  return { ...details, "watch/providers": providers };
}

export function posterUrl(path, size = "w500") {
  return path ? `https://image.tmdb.org/t/p/${size}${path}` : "";
}
