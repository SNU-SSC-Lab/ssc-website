# SNU SemiCon 웹사이트

서울대학교 반도체 학회 SNU SemiCon(SSC)의 공식 사이트다. 주소는 [www.snussc.com](https://www.snussc.com)이고 한국어와 영어로 나온다. Next.js와 React로 만든다.

화면은 두 묶음이다. 공개 화면은 누구나 본다. 서버 포털(`/ko/server`)은 부원이 Google 계정으로 로그인해서 쓴다. TCAD 예약, FPGA 보드 예약, 활동 기록, 회원 관리, 기계의 상태를 보는 컨트롤 모듈이 포털 안에 있다.

**이 저장소는 공개다.** 비밀번호, 사물함의 위치와 번호, 기계의 주소와 계정, 부원의 연락처를 코드, 글, 그림, 이슈, PR 어디에도 넣지 않는다. 한 번 올라간 것은 지워도 이력에 남는다.

## 온라인에 올리는 법

`main`에 머지하면 Vercel이 바로 [www.snussc.com](https://www.snussc.com)에 올린다. 따로 누를 단추가 없다.

1. 가지를 만들고 PR을 연다. Vercel이 PR마다 미리보기를 만든다. 주소는 PR에 붙는다.
2. 자동 검사 `check`가 통과해야 머지할 수 있다. 데이터 파일, 디자인 규칙, 타입, 린트, 모든 시험, 사이트 만들기를 본다. 진짜 DB나 nginx가 필요한 시험만 건너뛴다. DB의 시험은 [DB 연결](db/README.md)의 방법으로 직접 돌린다.
3. 머지한 뒤 사이트를 열어 본다. 사이트를 만들다가 실패하면 앞의 사이트가 그대로 남고, 운영진 채널에 알림이 오지 않는다.

잘못 올렸으면 그 PR을 되돌리는 PR을 머지한다. 비밀 값과 DB의 주소는 Vercel의 환경변수에 있다. 이름과 뜻은 [db/README.md](db/README.md#environment-variables)에 있다.

## 데이터가 오는 곳

| 화면 | 어디서 오나 | 고치는 법 |
| --- | --- | --- |
| 첫 화면, 소식, 연락의 글 | `lib/landing-data.ts`, `lib/chip/story-copy.ts` | PR |
| 소개와 모집 안내의 글 | `components/about-page.tsx`, `components/recruitment-cta.tsx` | PR |
| 프로그램, 칩 설계 프로젝트 | `lib/program-data.ts`, `data/projects.ts` | PR |
| 멤버 | `lib/site-data.ts` | PR |
| 일정, 구독 달력 `/schedule.ics`(한국어), `/en/schedule.ics`(영어) | `data/schedule.json` | Notion. 봇이 이 파일을 다시 쓴다 |
| 갤러리 | `data/gallery.json`, `public/gallery/` | Notion. 봇이 다시 쓴다. [규칙](docs/design/GALLERY_AUTOMATION_DESIGN.md) |
| 서버 포털 | 동아리 PC 안의 DB(PostgreSQL). PostgREST를 거쳐 HTTPS로 함수를 부른다 | 포털의 화면. [연결](db/README.md) |
| 안내서 | `content/guides/` | PR |

- **봇이 쓰는 두 파일은 손으로 고치지 않는다.** 다음에 봇이 저장할 때 Notion의 값으로 돌아간다. 봇의 코드는 운영진 저장소 `ssc-worker`에 있다.
- 봇은 PR 없이 `main`에 바로 저장한다. 2026-12-25에 `main`이 `check`를 통과한 커밋만 받게 한 뒤로 봇이 저장한 적이 없다. GitHub가 봇의 저장을 받아 주는지 아직 확인하지 않았다. Notion에서 고친 일정이 사이트에 나오지 않으면 이것부터 본다.
- **로그인.** Google이 이메일을 확인하고, DB의 부원 명단에 있는 사람만 들어온다. 가입 화면은 없다. 명단에는 운영진이 Slack에서 넣는다. 누가 무엇을 볼 수 있는지는 DB가 정한다.

## 실행과 시험

Node.js 20.9 이상이 필요하다.

```bash
npm ci
npm run dev                      # http://localhost:3000
npm run check:design
npm run lint
npx tsc --noEmit
npm run build
node --test tests/*.test.mjs     # 포털의 시험은 만들어 둔 사이트를 켜서 본다
```

공개 화면은 설정 없이 열린다. 서버 포털은 DB가 있어야 한다. `ssc-db` 저장소의 `dev/run.sh`로 일회용 DB를 띄워서 본다. 방법은 [서버 예약 화면](app/[locale]/server/reserve/README.md#로컬에서-실제-db로-보기)에 있다. 가짜 데이터로 보는 방법은 없다. DB가 필요한 시험은 DB가 없으면 건너뛴다.

## 글과 디자인의 규칙

- 한국어와 영어를 함께 고친다.
- 서버 포털의 한국어 문구는 명사형으로 짧게 쓴다("저장 완료", "재시도 필요"). 안내서만 "-요"로 끝나는 말로 쓴다.
- 화면을 바꾸기 전에 [디자인 시스템](docs/design/DESIGN_SYSTEM.md)을 읽는다. 첫 화면은 어두운 **Stage**, 나머지는 종이색 **Sheet**다. 색, 글자 크기, 간격은 정해 둔 값만 쓴다. 새로 벗어난 값이 있으면 `check`가 실패한다.
- 새로 만들기 전에 [이미 있는 부품](docs/design/DESIGN_SYSTEM.md#7-컴포넌트)을 찾는다. 새 화면은 [체크리스트](docs/design/DESIGN_SYSTEM.md#10-새-페이지-체크리스트)를 따른다.
- 사진은 촬영 위치와 시각을 지우고 줄여서 넣는다.
- 디자인 전체는 나중에 다시 하기로 했고, TCAD 예약 화면은 다른 부원이 새로 만든다. 그때까지는 고장만 고치고 다듬지 않는다.

## 안내서 추가

안내서는 `content/guides/`의 파일 하나다. `tcad.ts`를 본떠 `<slug>.ts`를 만들고 `content/guides/index.ts`의 목록에 넣는다. 형식은 `lib/guide.ts`에 있다. `pinned: true`이면 서버 포털 맨 위에 나온다. 그림은 `public/images/guides/<slug>/`에 `<이름>-light.webp`와 `<이름>-dark.webp`로 넣는다. 글자가 있는 그림은 무손실 WebP로, 보이는 너비의 두 배로 만든다. 섹션의 `id`는 주소로 쓰이므로 나중에 바꾸지 않는다. 넣은 뒤 `node --test tests/guides.test.mjs`를 돌린다.

TCAD 안내서의 원본은 비공개 저장소 `ssc-tcad`의 `docs/guide/README.md`다. 원본을 먼저 고치고 같은 글을 `tcad.ts`로 옮긴다. `SSC_TCAD_CLONE=<ssc-tcad를 받은 폴더>`를 붙여 같은 시험을 돌리면 두 글의 표가 같은지 견준다.

## 폴더

| 경로 | 내용 |
| --- | --- |
| `app/[locale]/` | 화면 (`/ko`, `/en`). `server/`가 서버 포털이다 |
| `app/api/` | 로그인, 컨트롤 모듈, 사물함의 답 |
| `components/`, `lib/`, `data/` | 화면의 부품, 계산과 문구, 데이터 |
| `lib/server/` | DB를 부르는 코드. 브라우저로 가지 않는다 |
| `app/design-system.css`, `app/pages.css`, `app/chip.css` | 정해 둔 값, Sheet의 스타일, Stage의 스타일. `app/globals.css`는 옛것이라 더하지 않는다 |
| `tests/`, `scripts/` | 시험, 디자인 검사와 아이콘을 그리는 도구 |

## 지금 맞는 문서

| 문서 | 내용 |
| --- | --- |
| [디자인 시스템](docs/design/DESIGN_SYSTEM.md) | 색, 글자, 틀, 부품, 움직임 |
| [칩 무대](docs/design/CHIP_STAGE.md) | 첫 화면의 3D 칩과 화면 전환, 칩 그림의 공개 조건 |
| [갤러리](docs/design/GALLERY_AUTOMATION_DESIGN.md) | 사진을 올리고 내리는 법, 완전히 지우는 법 |
| [검색 노출](docs/seo.md) | 검색 서비스, 사이트맵, 아이콘 |
| [DB 연결](db/README.md) | DB를 부르는 방법, 환경변수, 시험 |
| [서버 예약](app/[locale]/server/reserve/README.md), [활동 기록](app/[locale]/server/records/README.md), [FPGA 보드](app/[locale]/server/equipment/README.md) | 화면마다의 규칙과 파일 |
| [`ssc-db`](https://github.com/SNU-SSC-Lab/ssc-db) | DB의 표와 함수 |
| [`ssc-infra`의 운영 안내](https://github.com/SNU-SSC-Lab/ssc-infra/blob/main/docs/operations.md) | 기계, 고장, 사람이 하는 일. 비공개라 운영진만 열 수 있다 |

`docs/archive/`의 문서는 지난 계획이다. 쓰지 않는다.
