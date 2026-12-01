// MY LIST 작품 정보와 검색/유형 필터를 Local Storage로 관리합니다.
const STORAGE_KEY = "filmate-saved-tmdb-works";

export function getSavedWorks() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export function saveWork(work) {
  const items = getSavedWorks();
  const key = `${work.mediaType}:${work.id}`;
  if (!items.some(item => `${item.mediaType}:${item.id}` === key)) items.unshift(work);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); }
  catch { throw new Error("브라우저 저장 공간에 접근할 수 없어 작품을 저장하지 못했습니다."); }
  return items;
}

export function removeWork(work) {
  const key = `${work.mediaType}:${work.id}`;
  const items = getSavedWorks().filter(item => `${item.mediaType}:${item.id}` !== key);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); }
  catch { throw new Error("브라우저 저장 공간에 접근할 수 없어 작품을 삭제하지 못했습니다."); }
  return items;
}
