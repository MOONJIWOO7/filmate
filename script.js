// FILMATE 인터랙션 진입점. API, 추천 계산, 저장 기능은 각 모듈에서 처리합니다.
import { loadGenres } from "./api.js";
import { findRecommendations, findGenreId, getWorkKey } from "./recommendation.js";
import { getSavedWorks, saveWork, removeWork } from "./storage.js";

const $ = selector => document.querySelector(selector);
const form = $("#quiz-form");
const steps = [...document.querySelectorAll(".survey-step")];
const genreMap = { bySlug: {}, animationId: 16 };
const countryNames = new Intl.DisplayNames(["ko"], { type: "region" });
const labels = {
  content: { MOVIE: "영화", SERIES: "드라마", ANIMATION: "애니메이션", ANY: "전체" },
  mood: { comfort: "포근하고 차분한 분위기", thrill: "짜릿한 몰입감", romance: "설레는 분위기", wonder: "새로운 세계" },
  emotion: { comfort: "위로와 따뜻함", joy: "기분 좋은 웃음", tension: "긴장과 몰입", inspiration: "감동과 여운" }
};
let currentStep = 0;
let selectedPreferences = {};
let currentResults = [];
let requestVersion = 0;

function localizeCountry(code) {
  try { return countryNames.of(code) || code; } catch { return code; }
}

function readPreferences() {
  const data = new FormData(form);
  return {
    contentType: data.get("contentType"),
    genreIds: findGenreId(genreMap, data.getAll("genre")),
    mood: data.get("mood"),
    emotion: data.get("emotion"),
    ending: data.get("ending"),
    country: data.get("country"),
    runtime: data.get("runtime"),
    request: (data.get("request") || "").trim()
  };
}

function updatePreferenceObject() {
  selectedPreferences = readPreferences();
}

function renderGenreChoices(genres) {
  const container = $("#genre-choices");
  container.replaceChildren();
  // Animation and drama are already represented by the content type question.
  genres.filter(genre => genre.id !== 16 && genre.id !== 18).forEach(genre => {
    const slug = String(genre.id);
    const label = document.createElement("label");
    label.className = "custom-choice";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.name = "genre";
    input.value = slug;
    input.dataset.genreId = slug;
    const span = document.createElement("span");
    span.textContent = genre.name;
    label.append(input, span);
    container.append(label);
    genreMap.bySlug[slug] = genre.id;
    if (genre.name === "애니메이션" || genre.id === 16) genreMap.animationId = genre.id;
  });
}

const fallbackGenres = [
  [28, "\uC561\uC158"], [12, "\uBAA8\uD5D8"], [16, "\uC560\uB2C8\uBA54\uC774\uC158"],
  [35, "\uCF54\uBBF8\uB514"], [80, "\uBC94\uC8C4"], [99, "\uB2E4\uD050\uBA58\uD130\uB9AC"],
  [18, "\uB4DC\uB77C\uB9C8"], [10751, "\uAC00\uC871"], [14, "\uD310\uD0C0\uC9C0"],
  [36, "\uC5ED\uC0AC"], [27, "\uACF5\uD3EC"], [10402, "\uC74C\uC545"],
  [9648, "\uBBF8\uC2A4\uD130\uB9AC"], [10749, "\uB85C\uB9E8\uC2A4"],
  [878, "SF"], [10770, "TV \uC601\uD654"], [53, "\uC2A4\uB9B4\uB7EC"],
  [10752, "\uC804\uC7C1"], [37, "\uC11C\uBD80\uADF9"], [10759, "\uC561\uC158/\uBAA8\uD5D8"],
  [10762, "\uC5B4\uB9B0\uC774"], [10763, "\uB274\uC2A4"], [10764, "\uB9AC\uC5BC\uB9AC\uD2F0"],
  [10765, "SF/\uD310\uD0C0\uC9C0"], [10766, "\uC77C\uC77C\uADF9"], [10767, "\uD1A0\uD06C\uC1FC"],
  [10768, "\uC804\uC7C1/\uC815\uCE58"]
].map(([id, name]) => ({ id, name }));

async function initializeGenres() {
  const results = await Promise.allSettled([loadGenres("movie"), loadGenres("tv")]);
  const unique = new Map(fallbackGenres.map(genre => [genre.id, genre]));
  results.forEach(result => {
    if (result.status === "fulfilled") {
      (result.value.genres || []).forEach(genre => unique.set(genre.id, genre));
    }
  });
  renderGenreChoices([...unique.values()].sort((a, b) => a.name.localeCompare(b.name, "ko")));
  const failed = results.some(result => result.status === "rejected");
  const status = $("#genre-load-status");
  status.hidden = !failed;
  if (failed) status.textContent = "\uC2E4\uC2DC\uAC04 TMDB \uC7A5\uB974 \uC11C\uBC84\uC5D0 \uC5F0\uACB0\uD558\uC9C0 \uBABB\uD574 \uAE30\uBCF8 \uC7A5\uB974 \uBAA9\uB85D\uC744 \uD45C\uC2DC\uD569\uB2C8\uB2E4. \uCD94\uCC9C \uC791\uD488\uC744 \uBD88\uB7EC\uC624\uB824\uBA74 Vercel API \uC11C\uBC84 \uC8FC\uC18C\uC640 \uD658\uACBD \uBCC0\uC218 \uC124\uC815\uC774 \uD544\uC694\uD569\uB2C8\uB2E4.";
}

function updateStep() {
  steps.forEach((step, index) => { step.hidden = index !== currentStep; });
  const names = ["TYPE & GENRE", "MOOD & EMOTION", "ENDING & COUNTRY", "WATCH TIME"];
  $("#survey-step-label").textContent = `STEP 0${currentStep + 1} · ${names[currentStep]}`;
  $("#survey-step-count").textContent = `0${currentStep + 1} / 0${steps.length}`;
  const percent = ((currentStep + 1) / steps.length) * 100;
  $("#progress-fill").style.width = `${percent}%`;
  const progress = $(".progress-track");
  progress.setAttribute("aria-valuenow", String(currentStep + 1));
  progress.setAttribute("aria-valuetext", `전체 ${steps.length}단계 중 ${currentStep + 1}단계`);
  $("#survey-previous").disabled = currentStep === 0;
  $("#survey-next").hidden = currentStep === steps.length - 1;
  $("#survey-submit").hidden = currentStep !== steps.length - 1;
  $("#quiz-error").textContent = "";
}

function validateCurrentStep() {
  const active = steps[currentStep];
  for (const fieldset of active.querySelectorAll("fieldset")) {
    const radios = fieldset.querySelectorAll('input[type="radio"]');
    const checkboxes = fieldset.querySelectorAll('input[type="checkbox"]');
    if (fieldset.querySelector("#genre-choices") && !fieldset.querySelector('input[type="checkbox"]:checked')) {
      $("#quiz-error").textContent = checkboxes.length ? "선호 장르를 하나 이상 선택해주세요." : "장르 목록을 불러오지 못했어요. TMDB 서버 설정을 확인해주세요.";
      checkboxes[0]?.focus();
      return false;
    }
    if (radios.length && !fieldset.querySelector('input[type="radio"]:checked')) {
      $("#quiz-error").textContent = `${fieldset.querySelector("legend").textContent} 항목을 선택해주세요.`;
      radios[0].focus();
      return false;
    }
    if (checkboxes.length && !fieldset.querySelector('input[type="checkbox"]:checked')) {
      $("#quiz-error").textContent = `${fieldset.querySelector("legend").textContent} 항목을 하나 이상 선택해주세요.`;
      checkboxes[0].focus();
      return false;
    }
  }
  const empty = [...active.querySelectorAll("select")].find(select => !select.value);
  if (empty) {
    $("#quiz-error").textContent = `${empty.closest("label").querySelector(".form-label").textContent} 항목을 선택해주세요.`;
    empty.focus();
    return false;
  }
  return true;
}

function setLoading(isLoading, page = false) {
  const element = page ? $("#page-loading") : $("#loading-state");
  const other = page ? $("#loading-state") : $("#page-loading");
  if (isLoading) other.hidden = true;
  element.hidden = !isLoading;
  if (isLoading && page) $("#result-grid").hidden = false;
  if (isLoading && !page) $("#result-grid").hidden = true;
}

function showEmpty(message) {
  const empty = $("#empty-results");
  empty.querySelector("p").textContent = message;
  empty.hidden = false;
}

function createPoster(work, rank) {
  const wrapper = document.createElement("div");
  wrapper.className = "ticket-poster-wrap";
  const openButton = document.createElement("button");
  openButton.type = "button";
  openButton.className = "ticket-poster";
  openButton.dataset.openDetail = "";
  openButton.setAttribute("aria-label", `${work.title} 상세 정보 보기`);
  if (work.posterUrl) {
    const image = document.createElement("img");
    image.className = "ticket-poster-image";
    image.src = work.posterUrl;
    image.alt = work.title;
    image.loading = "lazy";
    image.addEventListener("error", () => {
      image.remove();
      const missing = document.createElement("span");
      missing.className = "poster-missing";
      missing.textContent = "포스터 정보 없음";
      openButton.prepend(missing);
    }, { once: true });
    openButton.append(image);
  } else {
    const missing = document.createElement("span");
    missing.className = "poster-missing";
    missing.textContent = "포스터 정보 없음";
    openButton.append(missing);
  }
  const rankBadge = document.createElement("span");
  rankBadge.className = "ticket-rank";
  rankBadge.textContent = work.comparedCount === 0 ? `RANDOM PICK 0${rank + 1}` : rank === 0 ? "BEST MATCH" : `FILMATE PICK 0${rank + 1}`;
  const hoverLabel = document.createElement("span");
  hoverLabel.className = "poster-hover-label";
  hoverLabel.textContent = "줄거리와 상세 정보 보기";
  openButton.append(rankBadge, hoverLabel);

  const saveButton = document.createElement("button");
  saveButton.type = "button";
  saveButton.className = "poster-heart save-button";
  saveButton.dataset.saveWork = "";
  const saved = getSavedWorks().some(item => getWorkKey(item) === getWorkKey(work));
  saveButton.setAttribute("aria-pressed", String(saved));
  saveButton.setAttribute("aria-label", `${work.title} ${saved ? "저장 취소" : "작품 저장"}`);
  saveButton.innerHTML = `<span aria-hidden="true">${saved ? "♥" : "♡"}</span>`;
  wrapper.append(openButton, saveButton);
  return wrapper;
}

function createResultCard(work, rank) {
  const card = document.createElement("article");
  card.className = "result-card";
  card.dataset.workKey = getWorkKey(work);
  card.append(createPoster(work, rank));

  const copy = document.createElement("div");
  copy.className = "result-copy";
  const top = document.createElement("div");
  top.className = "ticket-topline";
  const meta = document.createElement("p");
  meta.className = "result-meta";
  meta.textContent = `${work.category === "animation" ? "애니메이션" : work.mediaType === "movie" ? "영화" : "드라마"} · RECOMMENDED 0${rank + 1}`;
  top.append(meta);

  const title = document.createElement("h4");
  title.textContent = work.title;
  const original = document.createElement("p");
  original.className = "result-title-en";
  original.textContent = work.originalTitle;
  const specs = document.createElement("p");
  specs.className = "result-specs";
  const runtime = work.mediaType === "movie" ? (work.runtime ? `${work.runtime}분` : "러닝타임 정보 없음")
    : (work.episodeCount ? `${work.episodeCount}부작` : "회차 정보 없음");
  [work.year, work.countries.join(", ") || "국가 정보 없음", work.genres.join(" · ") || "장르 정보 없음", runtime].forEach(value => {
    const span = document.createElement("span");
    span.textContent = value;
    specs.append(span);
  });

  const rating = document.createElement("p");
  rating.className = "work-rating";
  rating.textContent = work.voteAverage ? `TMDB 평점  ★ ${work.voteAverage.toFixed(1)} / 10` : "TMDB 평점 정보 없음";
  const summary = document.createElement("p");
  summary.className = "ticket-summary";
  summary.textContent = work.overview;
  const match = document.createElement("div");
  match.className = "match-head";
  const matchLabel = document.createElement("span");
  matchLabel.textContent = `취향 일치도 · ${work.comparedCount}개 비교 항목`;
  const matchValue = document.createElement("strong");
  matchValue.textContent = work.comparedCount ? `${work.matchPercent}%` : "—";
  match.append(matchLabel, matchValue);
  const track = document.createElement("div");
  track.className = "match-track";
  track.setAttribute("role", "progressbar");
  track.setAttribute("aria-valuemin", "0");
  track.setAttribute("aria-valuemax", "100");
  track.setAttribute("aria-valuenow", String(work.matchPercent));
  track.setAttribute("aria-label", `${work.title} 사용자 취향 일치도`);
  const fill = document.createElement("div");
  fill.className = "match-fill";
  fill.style.width = `${work.matchPercent}%`;
  track.append(fill);

  const reason = document.createElement("p");
  reason.className = "ticket-reason";
  const reasonTitle = document.createElement("strong");
  reasonTitle.textContent = "추천 이유";
  const reasonBody = work.matched.length ? `${work.matched.map(item => item.name).join(" · ")} 조건이 작품 정보와 일치해요.`
    : "확인 가능한 작품 정보에서 선택 조건과 일치하는 항목을 찾지 못했어요.";
  reason.append(reasonTitle, document.createTextNode(reasonBody));

  const platformLabel = document.createElement("span");
  platformLabel.className = "platform-label";
  platformLabel.textContent = "대한민국 시청 플랫폼";
  const platformList = document.createElement("div");
  platformList.className = "platform-list";
  (work.platforms.length ? work.platforms : ["시청 가능 플랫폼 정보 없음"]).forEach(platform => {
    const tag = document.createElement("span");
    tag.className = "platform-tag";
    tag.textContent = platform;
    platformList.append(tag);
  });
  const actions = document.createElement("div");
  actions.className = "card-actions";
  const detailButton = document.createElement("button");
  detailButton.type = "button";
  detailButton.className = "detail-button";
  detailButton.dataset.openDetail = "";
  detailButton.textContent = "상세 보기";
  actions.append(detailButton);

  copy.append(top, title, original, specs, rating, summary, match, track, reason, platformLabel, platformList, actions);
  card.append(copy);
  return card;
}

function renderResults(works, { title = "당신을 위한 이야기", description = "", relaxed = false } = {}) {
  currentResults = works;
  $("#result-title").textContent = title;
  $("#result-description").textContent = description;
  const grid = $("#result-grid");
  grid.replaceChildren(...works.map((work, index) => createResultCard(work, index)));
  grid.hidden = works.length === 0;
  $("#empty-results").hidden = works.length > 0;
  $("#result-status").textContent = relaxed ? "선택 조건을 함께 적용하기 어려워 일부 조건을 완화해 추천했어요." : "";
  $("#quiz").hidden = true;
  $("#results").classList.add("visible");
  if (works.length) $("#result-title").focus({ preventScroll: true });
  $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function requestRecommendations({ random = false, all = false } = {}) {
  const status = $("#result-status");
  status.textContent = "";
  $("#empty-results").hidden = true;
  if (!all && !validateCurrentStep()) return;
  const requestId = ++requestVersion;
  const previousKeys = currentResults.map(getWorkKey);
  updatePreferenceObject();
  const preferences = all ? { contentType: "ANY", genreIds: [], country: "any", runtime: "any", request: "" } : selectedPreferences;
  setLoading(true, all);
  $("#results").classList.add("visible");
  try {
    const result = await findRecommendations(preferences, {
      genreMap,
      countryNames: new Proxy({}, { get: (_, code) => localizeCountry(String(code)) }),
      random,
      exclude: random ? previousKeys : []
    });
    if (requestId !== requestVersion) return;
    if (!result.works.length) {
      $("#result-grid").replaceChildren();
      $("#result-grid").hidden = true;
      $("#quiz").hidden = true;
      $("#results").classList.add("visible");
      showEmpty("조건에 맞는 작품을 찾지 못했어요. 장르나 국가 조건을 바꿔 다시 시도해주세요.");
      $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const moodName = labels.mood[preferences.mood] || "무작위";
    const description = all ? "TMDB 작품 중 무작위로 골랐어요." : `${moodName} 취향을 바탕으로 TMDB 작품 정보를 비교했어요. 결말 선호는 스포일러 방지를 위해 점수에서 제외했어요.`;
    renderResults(result.works, {
      title: all ? "오늘의 랜덤 시네마" : random ? "조건 안에서 다시 고른 이야기" : `${moodName}를 위한 이야기`,
      description,
      relaxed: result.relaxed
    });
    if (random && result.works.some(work => previousKeys.includes(getWorkKey(work)))) {
      status.textContent = "현재 조건에서 다른 작품을 더 찾지 못해, 일부 작품이 다시 표시됐어요.";
    }
  } catch (error) {
    if (requestId !== requestVersion) return;
    status.textContent = error.message.includes("TMDB_API_KEY")
      ? `${error.message} · Vercel 프로젝트 Settings → Environment Variables에서 설정 후 재배포해주세요.`
      : `작품 정보를 불러오지 못했어요. ${error.message}`;
    if (currentResults.length) {
      $("#result-grid").replaceChildren(...currentResults.map((work, index) => createResultCard(work, index)));
      $("#result-grid").hidden = false;
    }
    $("#quiz").hidden = false;
    // Keep the quiz available for a retry, but bring the failure message into view.
    $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
  } finally {
    if (requestId === requestVersion) setLoading(false, all);
  }
}

function detailField(label, value) {
  const row = document.createElement("p");
  row.className = "modal-meta-row";
  const strong = document.createElement("strong");
  strong.textContent = label;
  row.append(strong, document.createTextNode(value || "정보 없음"));
  return row;
}

function openDetails(work) {
  const modal = $("#detail-modal");
  const content = $("#modal-content");
  content.replaceChildren();
  content.style.backgroundImage = work.backdropUrl
    ? `linear-gradient(90deg, rgba(18,18,18,.97), rgba(18,18,18,.8) 58%, rgba(18,18,18,.5)), linear-gradient(0deg, rgba(18,18,18,.95), transparent 70%), url("${work.backdropUrl}")`
    : "linear-gradient(135deg, #241a1d, #121212 75%)";
  const layout = document.createElement("div");
  layout.className = "modal-layout";
  if (work.posterUrl) {
    const image = document.createElement("img");
    image.className = "modal-poster";
    image.src = work.posterUrl;
    image.alt = work.title;
    image.addEventListener("error", () => image.replaceWith(Object.assign(document.createElement("p"), { className: "poster-missing", textContent: "포스터 정보 없음" })), { once: true });
    layout.append(image);
  } else {
    const missing = document.createElement("p");
    missing.className = "poster-missing modal-poster-missing";
    missing.textContent = "포스터 정보 없음";
    layout.append(missing);
  }
  const info = document.createElement("div");
  info.className = "modal-copy";
  const title = document.createElement("h2");
  title.id = "modal-title";
  title.textContent = work.title;
  const original = document.createElement("p");
  original.className = "result-title-en";
  original.textContent = work.originalTitle;
  const synopsis = document.createElement("p");
  synopsis.className = "modal-overview";
  synopsis.textContent = work.overview;
  const type = work.category === "animation" ? "애니메이션" : work.mediaType === "movie" ? "영화" : "드라마";
  const runtime = work.mediaType === "movie" ? (work.runtime ? `${work.runtime}분` : "정보 없음") : (work.episodeCount ? `${work.episodeCount}부작` : "정보 없음");
  const fields = document.createElement("div");
  fields.className = "modal-meta";
  fields.append(
    detailField("유형", type), detailField("연도", work.year), detailField("개봉 / 방영일", work.releaseDate), detailField("제작 국가", work.countries.join(", ")),
    detailField("장르", work.genres.join(", ")), detailField("러닝타임 / 회차", runtime),
    detailField("TMDB 평점", work.voteAverage ? `${work.voteAverage.toFixed(1)} / 10` : "정보 없음"),
    detailField("시청 플랫폼", work.platforms.join(", ") || "시청 가능 플랫폼 정보 없음"),
    detailField("출연진", work.cast.join(", "))
  );
  info.append(title, original, synopsis, fields);
  if (work.trailerKey && /^[\w-]+$/.test(work.trailerKey)) {
    const trailer = document.createElement("a");
    trailer.className = "detail-link";
    trailer.href = `https://www.youtube.com/watch?v=${work.trailerKey}`;
    trailer.target = "_blank";
    trailer.rel = "noopener";
    trailer.textContent = "공식 예고편 보기 ↗";
    info.append(trailer);
  }
  layout.append(info);
  content.append(layout);
  modal.showModal();
}

function renderCollection() {
  const saved = getSavedWorks();
  const query = $("#collection-search").value.trim().toLocaleLowerCase();
  const type = $("#collection-type").value;
  const filtered = saved.filter(work => {
    const matchesTitle = `${work.title} ${work.originalTitle}`.toLocaleLowerCase().includes(query);
    const matchesType = type === "all" || type === "animation" && work.category === "animation" || type === "movie" && work.mediaType === "movie" && work.category !== "animation" || type === "tv" && work.mediaType === "tv" && work.category !== "animation";
    return matchesTitle && matchesType;
  });
  $("#collection-count").textContent = `${saved.length}개의 작품`;
  $("#collection-empty").hidden = saved.length > 0 || filtered.length > 0;
  if (!saved.length) $("#collection-empty").innerHTML = "아직 저장한 작품이 없어요.<br>추천 결과에서 하트를 눌러 나만의 컬렉션을 채워보세요.";
  const grid = $("#collection-grid");
  grid.replaceChildren(...filtered.map(work => {
    const card = document.createElement("article");
    card.className = "collection-card";
    const posterWrap = document.createElement("div");
    posterWrap.className = "collection-poster";
    if (work.posterUrl) {
      const image = document.createElement("img");
      image.src = work.posterUrl;
      image.alt = work.title;
      image.loading = "lazy";
      image.addEventListener("error", () => {
        image.remove();
        const missing = document.createElement("span");
        missing.className = "poster-missing";
        missing.textContent = "포스터 정보 없음";
        posterWrap.prepend(missing);
      }, { once: true });
      image.tabIndex = 0;
      image.setAttribute("role", "button");
      image.setAttribute("aria-label", `${work.title} 상세 정보 보기`);
      posterWrap.append(image);
    } else {
      const missing = document.createElement("span");
      missing.className = "poster-missing";
      missing.textContent = "포스터 정보 없음";
      posterWrap.append(missing);
    }
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "collection-heart";
    remove.dataset.removeWork = "";
    remove.setAttribute("aria-label", `${work.title} MY LIST에서 제거`);
    remove.textContent = "♥";
    posterWrap.append(remove);
    const title = document.createElement("h3");
    title.textContent = work.title;
    const original = document.createElement("p");
    original.className = "collection-title-en";
    original.textContent = work.originalTitle;
    const summary = document.createElement("p");
    const runtime = work.mediaType === "movie" ? (work.runtime ? `${work.runtime}분` : "러닝타임 정보 없음") : (work.episodeCount ? `${work.episodeCount}부작` : "회차 정보 없음");
    summary.textContent = `${work.year} · ${work.countries.join(", ") || "국가 정보 없음"} · ${work.genres.join(" · ") || "장르 정보 없음"} · ${runtime}`;
    const details = document.createElement("button");
    details.type = "button";
    details.className = "collection-detail-button";
    details.dataset.openDetail = "";
    details.textContent = "상세 보기";
    card.dataset.workKey = getWorkKey(work);
    card.append(posterWrap, title, original, summary, details);
    return card;
  }));
  grid.hidden = filtered.length === 0;
  if (saved.length && !filtered.length) {
    $("#collection-empty").textContent = "검색어나 유형에 맞는 작품이 없습니다.";
    $("#collection-empty").hidden = false;
  }
}

function handleSave(button, work) {
  const exists = getSavedWorks().some(item => getWorkKey(item) === getWorkKey(work));
  try {
    if (exists) removeWork(work); else saveWork(work);
  } catch (error) {
    $("#result-status").textContent = error.message;
    return;
  }
  renderCollection();
  if (button) {
    const nowSaved = !exists;
    button.setAttribute("aria-pressed", String(nowSaved));
    button.setAttribute("aria-label", `${work.title} ${nowSaved ? "저장 취소" : "작품 저장"}`);
    button.innerHTML = `<span aria-hidden="true">${nowSaved ? "♥" : "♡"}</span>`;
  }
}

// 각 결과 카드는 ID와 media type 조합으로 찾아, 제목 중복과 상관없이 처리합니다.
$("#result-grid").addEventListener("click", event => {
  const card = event.target.closest("[data-work-key]");
  if (!card) return;
  const work = currentResults.find(item => getWorkKey(item) === card.dataset.workKey);
  if (!work) return;
  const save = event.target.closest("[data-save-work]");
  if (save) return handleSave(save, work);
  if (event.target.closest("[data-open-detail]")) openDetails(work);
});

$("#collection-grid").addEventListener("click", event => {
  const card = event.target.closest("[data-work-key]");
  if (!card) return;
  const work = getSavedWorks().find(item => getWorkKey(item) === card.dataset.workKey);
  if (!work) return;
  if (event.target.closest("[data-remove-work]")) {
    try { removeWork(work); }
    catch (error) { $("#result-status").textContent = error.message; return; }
    renderCollection();
  } else if (event.target.closest("[data-open-detail]") || event.target.matches("img")) openDetails(work);
});

$("#survey-next").addEventListener("click", () => {
  if (!validateCurrentStep()) return;
  currentStep += 1;
  updateStep();
});
$("#survey-previous").addEventListener("click", () => {
  if (!currentStep) return;
  currentStep -= 1;
  updateStep();
});
form.addEventListener("change", () => {
  updatePreferenceObject();
  $("#quiz-error").textContent = "";
});
form.addEventListener("input", updatePreferenceObject);
form.addEventListener("submit", event => {
  event.preventDefault();
  if (!validateCurrentStep()) return;
  updatePreferenceObject();
  requestRecommendations();
});
$("#reroll-button").addEventListener("click", () => requestRecommendations({ random: true }));
$("#random-all").addEventListener("click", () => requestRecommendations({ random: true, all: true }));
$("#restart-button").addEventListener("click", () => {
  form.reset();
  selectedPreferences = {};
  currentStep = 0;
  $("#results").classList.remove("visible");
  $("#quiz").hidden = false;
  updateStep();
  $("#test").scrollIntoView({ behavior: "smooth" });
});
$("#empty-restart").addEventListener("click", () => $("#restart-button").click());
$("#collection-search").addEventListener("input", renderCollection);
$("#collection-type").addEventListener("change", renderCollection);
$("[data-close-modal]").addEventListener("click", () => $("#detail-modal").close());
$("#detail-modal").addEventListener("click", event => {
  if (event.target === $("#detail-modal")) $("#detail-modal").close();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && $("#detail-modal").open) {
    event.preventDefault();
    $("#detail-modal").close();
  }
  if ((event.key === "Enter" || event.key === " ") && event.target.matches(".collection-poster img[role='button']")) {
    event.preventDefault();
    const card = event.target.closest("[data-work-key]");
    const work = getSavedWorks().find(item => getWorkKey(item) === card?.dataset.workKey);
    if (work) openDetails(work);
  }
});

updateStep();
renderCollection();
initializeGenres();
