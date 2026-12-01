// 브라우저용 TMDB 클라이언트. 모든 요청은 인증 키가 없는 서버 프록시를 경유합니다.
const responseCache = new Map();

export async function tmdbRequest(path, params = {}, { signal } = {}) {
  const query = new URLSearchParams({ path });
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
  }
  const url = `/api/tmdb?${query.toString()}`;
  if (responseCache.has(url)) return responseCache.get(url);

  const response = await fetch(url, { headers: { Accept: "application/json" }, signal });
  let data;
  try { data = await response.json(); } catch { data = {}; }
  if (!response.ok) throw new Error(data.error || data.status_message || `요청 실패 (${response.status})`);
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
