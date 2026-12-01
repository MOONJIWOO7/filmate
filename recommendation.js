// 사용자가 선택한 조건 중 TMDB에서 비교할 수 있는 항목만 점수로 계산합니다.
import { discoverWorks, getWorkDetails, posterUrl } from "./api.js";

const moodTerms = {
  comfort: ["family", "friendship", "healing", "home", "warm", "comfort", "따뜻", "가족", "우정", "위로", "치유"],
  thrill: ["mystery", "thriller", "crime", "investigation", "survival", "사건", "수사", "추적", "미스터리", "범죄", "긴장"],
  romance: ["romance", "love", "relationship", "couple", "사랑", "연인", "로맨스", "설렘", "관계"],
  wonder: ["fantasy", "magic", "adventure", "space", "supernatural", "마법", "모험", "상상", "우주", "판타지"]
};
const emotionTerms = {
  comfort: ["healing", "friendship", "family", "warm", "위로", "따뜻", "치유", "가족"],
  joy: ["comedy", "funny", "humor", "joy", "코미디", "웃음", "유쾌"],
  tension: ["thriller", "mystery", "crime", "danger", "긴장", "미스터리", "범죄", "위험"],
  inspiration: ["journey", "dream", "hope", "music", "인생", "꿈", "희망", "음악", "성장"]
};
const moodLabels = { comfort: "포근한 분위기", thrill: "짜릿한 몰입", romance: "설레는 분위기", wonder: "새로운 세계" };
const emotionLabels = { comfort: "위로와 따뜻함", joy: "기분 좋은 웃음", tension: "긴장과 몰입", inspiration: "감동과 여운" };
const countryLabels = { KR: "한국", US: "미국", JP: "일본" };

function getKeywords(detail) {
  const movie = detail.keywords?.keywords || [];
  const tv = detail.keywords?.results || [];
  return [...movie, ...tv].map(item => item.name).join(" ");
}

function typeFor(mediaType, detail, animationId) {
  if ((detail.genres || []).some(genre => genre.id === animationId)) return "animation";
  return mediaType;
}

function textMatches(text, terms) {
  const value = text.toLocaleLowerCase();
  return terms.some(term => value.includes(term.toLocaleLowerCase()));
}

function countryList(work) {
  if (work.countryCodes) return work.countryCodes;
  return (work.production_countries || []).map(item => item.iso_3166_1).concat(work.origin_country || []);
}

function scoreWork(work, preferences, animationId) {
  const compared = [];
  const matched = [];
  const add = (name, weight, result) => {
    compared.push(weight);
    if (result) matched.push({ name, weight });
  };
  const isAnimation = work.category === "animation" || work.genreIds.includes(animationId);
  const countries = countryList(work);
  const hasTextData = work.hasOverview || Boolean(work.keywords?.trim());
  const text = `${work.hasOverview ? work.overview : ""} ${work.keywords || ""} ${work.title || ""}`;

  if (preferences.contentType && preferences.contentType !== "ANY") {
    const expected = preferences.contentType === "MOVIE" ? work.mediaType === "movie" && !isAnimation
      : preferences.contentType === "SERIES" ? work.mediaType === "tv" && !isAnimation : isAnimation;
    add(`${preferences.contentType === "MOVIE" ? "영화" : preferences.contentType === "SERIES" ? "드라마" : "애니메이션"} 유형`, 2, expected);
  }
  if (preferences.genreIds.length) {
    const matchedGenres = work.genres.filter((_, index) => preferences.genreIds.includes(work.genreIds[index]));
    add(`${matchedGenres.join(", ") || "선택 장르"} 장르`, 3, matchedGenres.length > 0);
  }
  if (preferences.country && !["any", "other"].includes(preferences.country)) add(`${countryLabels[preferences.country] || preferences.country} 제작 국가`, 2, countries.includes(preferences.country));
  if (preferences.country === "other" && countries.length) add("한국·미국·일본 외 제작 국가", 2, countries.every(code => !["KR", "US", "JP"].includes(code)));

  if (preferences.runtime === "short" && Number.isFinite(work.runtime)) add("2시간 안팎 러닝타임", 2, work.mediaType === "movie" && work.runtime <= 120);
  if (preferences.runtime === "series") add("시리즈 정주행", 2, work.mediaType === "tv");
  if (preferences.runtime === "animation") add("애니메이션 한 편", 2, isAnimation && work.mediaType === "movie");

  if (hasTextData) {
    if (preferences.mood) add(`${moodLabels[preferences.mood] || "선택한"} 기분`, 2, textMatches(text, moodTerms[preferences.mood] || []));
    if (preferences.emotion) add(`${emotionLabels[preferences.emotion] || "선택한"} 감정`, 2, textMatches(text, emotionTerms[preferences.emotion] || []));
    const requestTerms = (preferences.request || "").toLocaleLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [];
    const distinctTerms = [...new Set(requestTerms)].filter(term => !["작품", "영화", "드라마", "애니메이션", "보고", "싶어요", "좋아요"].includes(term));
    if (distinctTerms.length) {
      const matchingRequest = distinctTerms.find(term => text.toLocaleLowerCase().includes(term));
      add(matchingRequest ? `추가 요청 '${matchingRequest}'` : "추가 요청", 1, Boolean(matchingRequest));
    }
  }
  const totalWeight = compared.reduce((sum, weight) => sum + weight, 0);
  const matchPercent = totalWeight ? Math.round(matched.reduce((sum, item) => sum + item.weight, 0) / totalWeight * 100) : 0;
  return { matchPercent, comparedCount: compared.length, matched };
}

function normalizeWork(mediaType, listItem, detail, animationId, countryNames) {
  const genres = detail.genres || [];
  const category = typeFor(mediaType, detail, animationId);
  const releaseDate = detail.release_date || detail.first_air_date || listItem.release_date || listItem.first_air_date || "";
  const providers = detail["watch/providers"]?.results?.KR || {};
  const platformGroups = ["flatrate", "free", "ads", "rent", "buy"];
  const platforms = [...new Set(platformGroups.flatMap(group => (providers[group] || []).map(provider => provider.provider_name)))];
  const title = detail.title || detail.name || detail.original_title || detail.original_name || "제목 정보 없음";
  const originalTitle = detail.original_title || detail.original_name || title;
  const productionCodes = [...new Set(countryList(detail))];
  const runtime = mediaType === "movie" && detail.runtime ? Number(detail.runtime) : null;
  const episodeCount = mediaType === "tv" && detail.number_of_episodes ? Number(detail.number_of_episodes) : null;
  const credits = detail.credits || {};
  const trailer = (detail.videos?.results || []).find(video => video.site === "YouTube" && video.type === "Trailer" && video.official) ||
    (detail.videos?.results || []).find(video => video.site === "YouTube" && video.type === "Trailer");
  const overview = detail.overview || listItem.overview || "줄거리 정보가 없습니다.";

  return {
    id: detail.id,
    mediaType,
    category,
    title,
    originalTitle,
    year: releaseDate.slice(0, 4) || "연도 정보 없음",
    releaseDate,
    genreIds: genres.map(genre => genre.id),
    genres: genres.map(genre => genre.name),
    countries: productionCodes.map(code => countryNames[code] || code),
    countryCodes: productionCodes,
    runtime,
    episodeCount,
    overview,
    voteAverage: Number(detail.vote_average) || 0,
    posterPath: detail.poster_path || listItem.poster_path || "",
    posterUrl: posterUrl(detail.poster_path || listItem.poster_path),
    backdropPath: detail.backdrop_path || listItem.backdrop_path || "",
    backdropUrl: posterUrl(detail.backdrop_path || listItem.backdrop_path, "w1280"),
    platforms,
    cast: (credits.cast || []).slice(0, 8).map(person => person.name),
    trailerKey: trailer?.key || "",
    keywords: getKeywords(detail),
    hasOverview: Boolean(detail.overview || listItem.overview)
  };
}

export async function findRecommendations(preferences, { genreMap, countryNames, random = false, exclude = [], forceRelax = false } = {}) {
  const animationId = genreMap.animationId;
  const selectedGenres = preferences.genreIds || [];
  const baseMediaTypes = preferences.contentType === "MOVIE" ? ["movie"]
    : preferences.contentType === "SERIES" ? ["tv"]
      : preferences.contentType === "ANIMATION" ? ["movie", "tv"] : ["movie", "tv"];

  const discoverBatch = async (relax = false) => {
    const mediaTypes = relax ? baseMediaTypes
      : preferences.runtime === "series" ? ["tv"]
        : ["short", "animation"].includes(preferences.runtime) ? ["movie"] : baseMediaTypes;
    const relaxAll = relax && (forceRelax || !incompatibleTypeAndTime);
    const wantsAnimation = preferences.contentType === "ANIMATION" || preferences.runtime === "animation";
    const batches = await Promise.all(mediaTypes.map(async mediaType => {
      const genreIds = wantsAnimation && !(relax && preferences.contentType !== "ANIMATION")
        ? [...new Set([...selectedGenres, animationId])]
        : selectedGenres;
      const results = await discoverWorks({
        mediaType,
        genreIds: relaxAll ? (preferences.contentType === "ANIMATION" ? [animationId] : []) : genreIds,
        genreLogic: wantsAnimation ? "AND" : "OR",
        country: relaxAll ? "any" : preferences.country,
        runtime: relax ? "any" : preferences.runtime,
        page: random ? 1 + Math.floor(Math.random() * 5) : 1,
        random
      });
      return results.results || [];
    }));
    const unique = new Map();
    batches.flat().forEach(item => unique.set(`${item.media_type || (item.title ? "movie" : "tv")}:${item.id}`, item));
    let candidates = [...unique.values()];
    if (wantsAnimation && !(relax && preferences.contentType !== "ANIMATION")) candidates = candidates.filter(item => item.genre_ids?.includes(animationId));
    return candidates;
  };

  const incompatibleTypeAndTime = preferences.contentType === "MOVIE" && preferences.runtime === "animation" ||
    preferences.contentType === "MOVIE" && preferences.runtime === "series" ||
    preferences.contentType === "SERIES" && ["short", "animation"].includes(preferences.runtime);
  let relaxed = incompatibleTypeAndTime || forceRelax;
  let candidates = await discoverBatch(relaxed);
  if (candidates.length < 3 && !relaxed) {
    const wider = await discoverBatch(true);
    candidates = [...new Map([...candidates, ...wider].map(item => [`${item.media_type || (item.title ? "movie" : "tv")}:${item.id}`, item])).values()];
    relaxed = true;
  }
  const excluded = new Set(exclude.map(key => String(key)));
  const ordered = random ? candidates.sort(() => Math.random() - 0.5) : candidates.sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0));
  let selected = ordered.filter(item => !excluded.has(`${item.media_type || (item.title ? "movie" : "tv")}:${item.id}`)).slice(0, 6);
  if (selected.length < 3 && exclude.length) {
    selected = [...selected, ...ordered.filter(item => excluded.has(`${item.media_type || (item.title ? "movie" : "tv")}:${item.id}`)).slice(0, 6 - selected.length)];
  }
  const detailed = await Promise.allSettled(selected.map(async item => {
    const mediaType = item.media_type || (item.title ? "movie" : "tv");
    const detail = await getWorkDetails(mediaType, item.id);
    return normalizeWork(mediaType, item, detail, animationId, countryNames);
  }));
  if (detailed.length && detailed.every(result => result.status === "rejected")) throw detailed[0].reason;
  const works = detailed.filter(result => result.status === "fulfilled").map(result => result.value);

  let matchingTypes = preferences.contentType === "ANIMATION" ? works.filter(work => work.category === "animation")
    : preferences.contentType === "MOVIE" ? works.filter(work => work.mediaType === "movie" && work.category !== "animation")
      : preferences.contentType === "SERIES" ? works.filter(work => work.mediaType === "tv" && work.category !== "animation") : works;
  if (!forceRelax && preferences.genreIds?.length) matchingTypes = matchingTypes.filter(work => preferences.genreIds.some(id => work.genreIds.includes(id)));
  if (!forceRelax && preferences.country && !["any", "other"].includes(preferences.country)) {
    matchingTypes = matchingTypes.filter(work => work.countryCodes.includes(preferences.country));
  }
  if (!forceRelax && preferences.country === "other") {
    matchingTypes = matchingTypes.filter(work => work.countryCodes.length && work.countryCodes.every(code => !["KR", "US", "JP"].includes(code)));
  }
  if (preferences.runtime === "animation" && !relaxed) matchingTypes = matchingTypes.filter(work => work.category === "animation" && work.mediaType === "movie");
  if (preferences.runtime === "short" && !relaxed) matchingTypes = matchingTypes.filter(work => work.mediaType === "movie" && work.runtime && work.runtime <= 120);
  if (preferences.runtime === "series" && !relaxed) matchingTypes = matchingTypes.filter(work => work.mediaType === "tv");
  if (matchingTypes.length < 3 && !relaxed) {
    return findRecommendations(preferences, { genreMap, countryNames, random, exclude, forceRelax: true });
  }
  works.splice(0, works.length, ...matchingTypes);
  const ranked = works.map(work => ({ ...work, ...scoreWork(work, preferences, animationId) }));
  if (random) return { works: ranked.sort((a, b) => b.matchPercent - a.matchPercent).slice(0, 3), relaxed, available: ranked.length };
  return { works: ranked.sort((a, b) => b.matchPercent - a.matchPercent || b.voteAverage - a.voteAverage).slice(0, 3), relaxed, available: ranked.length };
}

export function getWorkKey(work) {
  return `${work.mediaType}:${work.id}`;
}

export function findGenreId(genreMap, selected) {
  return selected.map(value => genreMap.bySlug[value]).filter(Number.isFinite);
}
