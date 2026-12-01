# FILMATE

TMDB 작품 정보를 바탕으로 취향에 맞는 영화, 드라마, 애니메이션을 찾는 반응형 웹사이트입니다. HTML, CSS, JavaScript 모듈과 Vercel Serverless Function으로 구성되어 있습니다.

## 로컬 실행

정적 파일을 `file://`로 열면 `/api/tmdb` 요청이 동작하지 않습니다. Node.js가 설치된 환경에서 Vercel CLI를 사용하세요.

1. TMDB 계정에서 API Read Access Token 또는 API Key를 발급합니다.
2. Vercel CLI를 설치하고 로그인합니다: `npm install --global vercel`
3. 저장소 루트에서 `vercel dev`를 실행합니다.
4. Vercel 환경 변수에 `TMDB_READ_ACCESS_TOKEN` 또는 `TMDB_API_KEY`를 설정하고 로컬 개발 서버를 다시 실행합니다.

토큰은 `index.html`, `api.js`, `script.js`에 넣지 않습니다. 로컬에서는 Vercel 프로젝트 환경 변수 또는 로컬 전용 `.env.local`을 사용하세요. `.env*` 파일은 Git에서 제외됩니다.

## 배포

Vercel에서 저장소를 가져와 배포합니다. 프로젝트 설정의 Environment Variables에 `TMDB_READ_ACCESS_TOKEN`(권장) 또는 `TMDB_API_KEY`를 등록하고 재배포하세요. `api/tmdb.js`는 허용한 TMDB 읽기 경로만 프록시하며 브라우저에 인증 값을 보내지 않습니다. 응답은 서버 메모리와 Vercel CDN에서 짧게 캐시합니다.

다른 정적 호스팅에서는 `api/tmdb.js`를 해당 플랫폼의 Serverless Function 형식으로 옮겨야 합니다. 프런트엔드에 TMDB 키를 추가해 우회하지 마세요.

## 주요 파일

- `index.html`: 시맨틱 페이지 구조와 설문, 결과, MY LIST, 상세 Modal
- `style.css`: 기존 블랙·버건디·골드 영화관 디자인과 반응형 UI
- `script.js`: 단계형 설문, DOM 렌더링, 모달, 랜덤 추천, MY LIST 상호작용
- `api.js`: `ko-KR` 작품·장르·상세 정보 요청 및 TMDB 이미지 URL 구성
- `recommendation.js`: 중복 제거, 실제 비교 가능한 조건의 점수 계산과 추천 정렬
- `storage.js`: Local Storage 저장·삭제
- `api/tmdb.js`: 서버 측 TMDB 프록시와 응답 캐시

## 추천 점수와 데이터

장르, 제작 국가, 유형, 러닝타임, 줄거리·키워드에서 확인할 수 있는 기분·감정·추가 요청만 비교합니다. 작품 정보에서 확인할 수 없는 결말 취향은 임의로 점수화하지 않으며, TMDB 평점은 취향 일치도와 따로 표시합니다. 랜덤 추천은 같은 ID와 미디어 유형의 직전 결과를 우선 제외합니다.

대한민국 시청 공급자 정보는 TMDB watch providers 데이터에 따라 달라질 수 있습니다. 공급자를 찾지 못하면 플랫폼 이름을 만들어내지 않습니다. `ko-KR` 제목·줄거리 정보가 없으면 원문 제목·줄거리로 대체합니다. 포스터가 없거나 이미지 요청이 실패하면 `포스터 정보 없음`을 표시합니다.

TMDB는 비상업적 사용에 대한 이미지·데이터 출처 표시를 요구하며, 상업적 이용은 별도 라이선스가 필요할 수 있습니다. 현재 페이지에는 TMDB 로고와 공식 고지 문구를 표시합니다. [TMDB FAQ 및 출처 표기 안내](https://developer.themoviedb.org/docs/faq)를 확인하세요.
