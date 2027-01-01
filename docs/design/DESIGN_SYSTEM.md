# SSC 디자인 시스템 v3: "Stainless"

- 상태: 2027-01-01 개정. 책임자가 정한 디자인 킷을 옮긴 것이다. 2026-12-25의 v2("Silicon Section")를 대체한다.
- 원본: 값은 [`app/design-system.css`](../../app/design-system.css), 부품은 [`app/steel.css`](../../app/steel.css), 글꼴은 [`lib/fonts.ts`](../../lib/fonts.ts), 규칙은 이 문서.
- 검사: `npm run check:design` (PR마다 GitHub Actions에서도 실행)

## 1. 한눈에 보기

1. **재질은 하나, 헤어라인 철판.** 모든 페이지가 같은 철판 위에 선다. 위쪽에는 새긴 배선, 아래쪽에는 새긴 120px 격자가 있다. 페이지나 섹션마다 바탕색을 바꾸지 않는다.
2. **글은 시트 위에 쓴다.** 철판에 바로 쓰는 글은 페이지의 제목뿐이다.
3. **남색 판은 한 화면에 하나.** 그 화면에서 가장 중요한 것에만 쓴다.
4. **라이트와 다크는 같은 구조다.** 다크는 검정이 아니라 남색 철판이다. 랜딩도 두 테마를 따른다.
5. **색은 역할로 쓴다.** 색상값을 직접 적지 않고 토큰을 쓴다.
6. **사진과 포스터는 원본 색 그대로.** 색을 빼거나 덮지 않는다.
7. **새로 벗어나는 것만 막는다.** 기존 위반은 기준선에 기록하고 줄인다(§11).

## 2. 재질

| 부품 | 클래스 | 쓰임 |
| --- | --- | --- |
| 철판 | `.st-page` | 페이지 전체의 바탕. `Page`가 넣는다 |
| 새긴 배선 | `.st-hero > .st-trace` | 페이지 머리에만. `PageHead`가 넣는다 |
| 새긴 격자 | `.st-body` | 머리 아래 전부. `PageBody`가 넣는다. 1440px 화면에서 내용의 왼쪽 끝과 맞는다 |
| 시트 | `.st-sheet` | 글이 놓이는 면 |
| 명판 | `.st-plate` | 제목 옆의 사양 표, 통계 띠 |
| 남색 판 | `.st-gun` | 한 화면에서 가장 중요한 것 하나 |
| 은색 판 | `.st-drawing` | 구조도. 두 테마 모두 밝고 색을 뒤집지 않는다 |

- **그라디언트**는 금속의 빛에만 쓴다. 무채색과 남색만 쓴다.
- **그림자**는 `.st-*` 부품과 푸터 안에서만 쓴다. 화면 하나를 위해 새로 만들지 않는다.
- **blur**는 메뉴 바 하나에만 쓴다. 라이트에서는 짙은 남색 유리, 다크에서는 은색 유리다.
- **모서리**: 시트와 판은 2px. 누르고 적는 것(버튼, 칩, 탭, 입력)은 `--radius-control`(10px), 태그와 작은 칸은 `--radius-small`(6px)로 둥글다.
- **버튼은 평평하다.** 그라디언트, 안쪽 빛, 그림자를 넣지 않는다. hover는 바탕색만 바꾼다. 모서리와 함께 2027-01-01에 책임자가 정한 것으로, 킷의 입체 버튼을 대신한다.
- **Google 로그인**은 두 테마 모두 흰 버튼(`.st-google`)에 Google의 표시를 바로 놓는다. 표시를 상자에 한 번 더 넣지 않는다.
- **쓰지 않는 것**: 컬러 그라디언트, 배선 애니메이션, 색 있는 회로 배경, 섹션마다 다른 배경색, 상자에 넣은 로그인, 흰 칩 패키지.

### 랜딩 (Stage)

랜딩의 첫 화면은 3D 칩의 무대다. `components/chip/**`, `app/chip.css`, `components/home-page.tsx`가 여기에 속하고, `--lp-*`, `--chip-signal`, `--font-slogan`, `--font-tech`는 랜딩에서만 쓴다. 라이트에서는 칩의 색을 그대로 두고 바탕만 밝게 한다. 첫 화면 아래의 섹션은 다른 페이지와 같은 철판과 시트를 쓴다.

## 3. 색

| 토큰 | 라이트 | 다크 | 쓰임 |
| --- | --- | --- | --- |
| `--ink` | `#1b2d52` | `#eef0f3` | 글자, 굵은 선 |
| `--ink-strong` | `#102448` | `#ffffff` | 한 단계 진하게 |
| `--paper` | `#f3f4f2` | `#17223e` | 바탕의 기본색. 글자색으로 쓰지 않는다 |
| `--surface` | `#fcfcfd` | `#203057` | 시트 |
| `--muted` | `#454d5f` | `#bac5da` | 보조 글자 |
| `--line` | `#b0b7c2` | `#465784` | 내용 구분선 |
| `--line-strong` | `#7d8899` | `#677aa5` | 버튼·입력·필터의 테두리 |
| `--signal` | `#7a5600` | `#f2c14a` | 상태와 날짜 |
| `--focus` | `#3567c2` | `#8fb4ff` | 포커스 테두리 |

- 재질과 부품의 값은 모두 `--steel-*`다. 채운 버튼의 글자는 `--steel-primary-ink`, 고른 것은 `--steel-picked`와 `--steel-picked-ink`, 남색 판 위의 글자는 `--steel-on-gun`과 `--steel-on-gun-muted`를 쓴다.
- 진행 단계는 `--steel-step-1`~`4`, 다른 부원의 예약은 `--steel-hatch-a`와 `b`의 빗금, 지금 고르는 기간은 `--steel-choice`다.
- 농도가 필요하면 새 색을 만들지 말고 `color-mix(in srgb, var(--ink) 6%, transparent)`처럼 토큰에서 만든다.
- **폐기 예정**: `--blue`, `--cyan`은 `--ink`로, `--nav`는 `--paper`로 바꾼다.
- 예외: Google 로그인 버튼의 표시는 Google의 브랜드 규칙을 따른다.

## 4. 글꼴과 크기

| 역할 | 토큰 | 글꼴 |
| --- | --- | --- |
| 제목·본문 | `--font-sans` | Pretendard Variable. 제목 600 |
| 번호·라벨·사양 | `--font-label` | IBM Plex Mono 500 |

| 토큰 | 크기 | 쓰임 |
| --- | --- | --- |
| `--fs-h1` | 38~64px | 페이지 제목, 페이지에 하나 |
| `--fs-h1-member` | 32~46px | 멤버 페이지의 제목 |
| `--fs-num` | 38~61px | 큰 숫자 하나 (예: D-12) |
| `--fs-h2` | 30~46px | 섹션 제목 |
| `--fs-card` | 24~30px | 큰 카드의 제목, 남색 판의 한 줄 |
| `--fs-h3` | 20~25px | 카드 제목 |
| `--fs-h4` | 22px | 시트 제목 |
| `--fs-fact` | 20px | 작은 시트의 제목, 명판의 값 |
| `--fs-btn-lg` / `--fs-btn` | 19 / 18px | 높이 54px / 50px 버튼 |
| `--fs-lead` | 17px | 제목 아래 설명, 높이 46px 버튼 |
| `--fs-body` | 16px | 본문, 높이 44px 버튼 |
| `--fs-ui` | 15px | 표의 줄, 높이 40px 버튼 |
| `--fs-sm` | 14px | 캡션 |
| `--fs-note` | 13px | 값 옆의 짧은 말 |
| `--fs-label` | 12px | 태그 |
| `--fs-micro` | 11px | 고정폭 라벨. 이보다 작은 글자는 쓰지 않는다 |

- 자간: 제목 `--ls-head`, 고정폭 라벨 `--ls-label`. 본문은 조절하지 않는다. 행간: 제목 1.08, 본문 1.7.
- **Plex Mono에는 한글이 없다.** 라벨에 한국어가 들어가면 `html[lang="ko"]`에서 `--font-sans`로 바꾸고 자간을 `.02em`~`.04em`로 좁힌다.
- 한국어는 단어 중간에서 줄을 바꾸지 않는다(`word-break: keep-all`, 전역 적용).

## 5. 간격과 화면 너비

| 토큰 | `--sp-1` | `--sp-2` | `--sp-3` | `--sp-4` | `--sp-5` | `--sp-6` | `--sp-7` | `--sp-8` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| px | 4 | 8 | 12 | 16 | 24 | 32 | 48 | 72 |

- 섹션 위아래 여백은 `--section-y` (56~112px).
- 내용 너비는 `.st-wrap` (안쪽 최대 1200px, 120px 격자 10칸, 바깥 여백 `clamp(16px, 4vw, 40px)`). 시트 사이는 24px, 시트 안쪽은 28px.
- 분기점은 셋: `1000px` 메뉴 접힘, `900px` 여러 단이 한 단으로, `560px` 휴대폰. `max-width`로 쓰고, 반대쪽이 필요하면 `min-width: 1001 / 901 / 561px`. 랜딩의 칩 전환만 899/900을 쓴다.

## 6. 페이지의 틀

공개 페이지는 [`components/steel.tsx`](../../components/steel.tsx), 멤버 페이지는 [`components/member-page.tsx`](../../components/member-page.tsx) 하나를 쓴다. 직접 `h1`, 메뉴, 푸터를 만들지 않는다.

```tsx
<Page locale={locale} path="/programs">
  <PageHead id="programs-title" title="프로그램" lead="설명" spec={[["PROGRAMS", "05"]]} />
  <PageBody><section className="st-sheet">…</section></PageBody>
</Page>
```

```tsx
<MemberPage locale={locale} path="/server/reserve" member={member} id="reserve-title" title="TCAD 예약" lead="설명" spec={…}>
  <section className="st-sheet">…</section>
</MemberPage>
```

- `above`는 붙은 탭(프로젝트 | Paper), `crumb`는 제목 위 한 줄(상위 페이지로 가는 길), `spec`은 오른쪽 명판, `children`은 명판 아래의 버튼이다.
- 멤버 페이지는 왼쪽 메뉴 224px과 내용으로 나뉜다. 900px 이하에서는 메뉴가 가로로 넘기는 줄이 된다.
- 메뉴의 묶음은 셋(SSC / 활동 / 프로젝트 · Paper)이고 [`lib/nav-groups.ts`](../../lib/nav-groups.ts) 하나를 메뉴 바와 푸터가 함께 쓴다.
- 제목은 이름을 그대로 쓴다. 제목 위의 번호 라벨(`2 / PROGRAMS`)은 쓰지 않는다. 프로그램의 번호 `2.1`~`2.5`는 프로그램 카드에만 남는다.

## 7. 컴포넌트

새로 만들기 전에 여기서 찾는다.

| 이름 | 클래스 | 쓸 때 | 하지 말 것 | 예 |
| --- | --- | --- | --- | --- |
| 번호 라벨 | `.eyebrow` (`.kicker`는 같은 모양의 옛 이름) | 모든 페이지·섹션의 시작 | 장식용으로 반복 | `about-page.tsx` |
| 스펙 표 | `.ds-spec` | 페이지 머리의 핵심 사실 3~5개 | 문장 넣기 | `members-page.tsx` |
| 번호 행 | `.ds-rows` | 특징·과정 목록 | 같은 내용을 카드 격자로 | `about-page.tsx` |
| 핀 표 | `.ds-pins` | 이름과 값, 동작 한 개 | 긴 설명 | `section-pages.tsx` |
| 명단 | `.ds-roster` | 사람 목록 | 사진 카드 | `members-page.tsx` |
| 링크 행 | `.prog-row` | 상세 페이지로 가는 목록 | 링크가 아닌 항목 | `related-programs.tsx` |
| 그림 | `.ds-figs` | 사진과 `Fig. n.m` 캡션 | 사진 위에 글 겹치기 | `program-detail-page.tsx` |
| 선 도해 | `LineFigure`(`line-figures.tsx`), 등장은 `Draw` | 개념 설명, 사진이 아직 없는 프로그램 | 사진 대신 쓰면서 실제 모습처럼 설명하기, 그림마다 `--signal`을 두 곳 이상 | `about-page.tsx` |
| 세 칸 도해 | `.ds-trio` | 짝이 되는 개념 셋과 그 도해 | 도해 없이 글만 넣기 | `about-page.tsx` |
| 섹션 눈금자 | `SectionRail` (`PageHead`가 자동으로 넣음) | 번호 섹션이 3개 이상인 페이지, 폭 1360px부터 | 페이지마다 목록을 따로 만들기 | `section-rail.tsx` |
| 푸터 | `SiteFooter` | 모든 페이지. 사이트맵은 `lib/nav-groups.ts` 하나를 메뉴와 함께 쓴다 | 링크를 푸터에만 따로 추가 | `site-footer.tsx` |
| 큰 문장 | `.ds-big`, `.ds-quote` | 섹션의 핵심 한 문장. `.ds-quote`는 남색 띠 위 | 여러 문단 | `about-page.tsx` |
| 주 버튼 | `.cta` + `--solid`(띠·랜딩 위), `.button--primary`(종이 위) | 화면의 주된 행동 하나 | 한 화면에 여러 개 | `home-page.tsx` |
| 보조 버튼 | `.cta--line`(랜딩), `.cta--ghost`(띠), `.button`(종이) | 그 밖의 행동 | 알약형, 그림자 | `home-page.tsx` |
| 필터 | `.notice-filter` | 목록 거르기. 선택됨 = 잉크 채움 | 색으로만 구분 | `section-pages.tsx` |
| 태그 | `.notice-tag` | 종류 표시 | 누를 수 있는 것처럼 보이기 | `section-pages.tsx` |
| 검색 | `.search-field` | 목록 검색 | 이름(`aria-label`) 빠뜨리기 | `section-pages.tsx` |
| 붙은 탭 | `WorkTabs`(`work-tabs.tsx`) | 프로젝트와 Paper 페이지의 `above` | 다른 묶음의 페이지를 넣기 | `project-list-page.tsx` |
| 자리마다 하나인 사진 | `SitePicture`(`site-picture.tsx`), 이름은 `lib/site-pictures.ts` | 프로그램·프로젝트 카드. 사진이 없으면 배선을 새긴 남색 판이 나온다 | 부원 사진을 `public/`에 넣기 | `programs-page.tsx` |
| 구조도 | `.st-drawing` 안의 SVG(`public/images/projects`). 영어 그림은 `node scripts/translate-drawings.mjs`가 만든다 | 칩의 블록도 | 다크에서 색 뒤집기, 영어 그림을 손으로 고치기 | `projects-page.tsx` |
| 표·폼 | `.st-field`, `.st-switch`, `.st-tag`. 표의 배치는 화면의 모듈에 둔다(`admin.module.css`) | 멤버 화면과 관리 화면 | 세로 줄무늬, 둥근 입력창 | `member-admin.tsx` |
| 모달 | `<dialog>`와 `showModal()`, `.gallery-lightbox` | 사진 크게 보기. 초점은 브라우저가 창 안에 두고, 닫으면 누른 사진으로 돌려준다 | 본문 내용을 숨기기, `div`로 창을 흉내 내기 | `gallery-album-page.tsx` |
| 평면도 | `control-plan.tsx`, `lib/control-map.mjs` | 기계와 프로그램이 서로 무엇을 주고받는지 보여 줄 때. 상태는 논리 파형(High 켜짐, 클록 주기 실행, Low 멈춤, X 고장, Z 확인 불가, 평평한 Low 실행 전)과 말을 함께 쓴다. 정상인 작은 칸은 파형만 보이고 말은 화면 읽기 프로그램에 남긴다. 설명 칸은 자리가 1140px보다 좁으면 아래에서 올라온다 | 통신이 저절로 흐르는 것처럼 그리기, 색으로만 상태 구분 | `server-control.tsx` |
| 도움말 | `HelpTip`(`help-tip.tsx`) | 뜻이 바로 보이지 않는 말 옆. 한두 줄 설명과 안내서 링크 | 꼭 알아야 할 규칙을 여기에만 적기 | `reserve/parts.tsx` |
| 빈 상태 | `.empty-state` | 결과나 자료가 없을 때 한 문장 | 빈 화면 그대로 두기 | `schedule-page.tsx` |

- 링크인 것만 hover에 반응한다. 글 속 링크는 아래 선이 왼쪽에서 오른쪽으로 그려지고, 링크 행(`.prog-row`, 소식)은 아래에서부터 잉크로 채워지며 글자가 종이색이 된다.
- 사진이 아직 없으면 선 도해를 쓰고, 맞는 도해가 없으면 점선 틀과 "사진 준비 중"을 쓴다. 관계없는 이미지로 채우지 않는다.

## 8. 움직임

곡선은 `--ease` 하나, 시간은 셋: 조작 `--t-ui`(0.16초), 선 `--t-trace`(0.28초), 등장 `--t-enter`(0.5초). 도해 그리기만 0.9초다.

**Sheet**

| 움직임 | 언제 | 어떻게 |
| --- | --- | --- |
| 지시선 그리기 | 섹션이 화면에 들어올 때 한 번 | 라벨 앞 선이 그려지고 내용이 투명도로 나타난다 (`data-reveal`) |
| 신호 흐름 | 링크의 hover·포커스 | 아래 선이 왼쪽에서 오른쪽으로 |
| 도해 그리기 | 도해와 푸터 글자가 화면에 들어올 때 한 번 | 선이 0.9초 동안 그려진다 (`Draw`, `.traced`) |
| 신호 한 번 | 평면도에서 칸을 고르거나 가리킬 때, 새 보고가 왔을 때 | 이어진 선을 따라 짧은 신호가 차례로 한 번 지나간다. 길을 보이는 것이고 통신량이 아니다. 되풀이하지 않는다 |
| 행 채우기 | 링크 행의 hover·포커스 | 잉크가 아래에서 위로 찬다 |
| 펼침 | 메뉴, FAQ | 위에서 아래로, 튕김 없음 |
| 읽는 만큼 밝아짐 | 소개의 선언문 | 스크롤에 따라 단어가 진해진다 (`ScrollWords`) |
| 사진 | hover | 최대 1.03배 |

**Stage**

| 움직임 | 어떻게 |
| --- | --- |
| 첫 등장 | 칩·글꼴·로고가 준비된 뒤 칩은 서서히, 슬로건은 가려진 줄에서 내려온다 |
| 장면 전환 | 데스크톱은 휠 한 번에 한 장면(`--scene-ms`), 휴대폰은 자유 스크롤 |
| 칩 비행 | 랜딩에서 페이지로 갈 때 그 페이지의 블록으로 날아가 펼쳐진다 |
| 전류·광택 | 칩과 웨이퍼에만. 화면 밖이거나 탭이 숨으면 멈춘다 |

세부 구현과 성능 규칙은 [CHIP_STAGE.md](CHIP_STAGE.md)에 있다.

- 금지: 떠오르며 나타나기(Sheet), 떠다니기, 튕김, 의미 없는 시차 스크롤.
- '동작 줄이기'가 켜져 있으면 움직임 없이 처음부터 모든 내용이 보인다. JS로 만든 움직임도 직접 확인한다.

## 9. 접근성

- 글자 대비 4.5:1 이상, 컨트롤 테두리 3:1 이상. 라이트와 다크에서 모두 확인한다.
- 포커스 표시(`2px solid var(--focus)`)를 지우지 않는다.
- 모든 기능이 키보드로 되고, 모달과 메뉴는 Esc로 닫힌다.
- 색만으로 뜻을 전하지 않는다. 라벨이나 모양을 함께 쓴다.
- 페이지에 `h1` 하나, 섹션은 `aria-labelledby`. 장식은 `aria-hidden="true"`.
- 누르는 것은 높이 44px 이상, 작은 버튼은 40px이다.

## 10. 새 페이지 체크리스트

1. 번호를 정하고 §6의 표와 메뉴(`lib/nav-groups.ts`)에 추가한다.
2. `lib/chip/targets.mjs`에 칩 위의 자리를 정한다.
3. §6의 틀로 시작하고 §7의 컴포넌트로 채운다.
4. 새 스타일이 필요하면 `app/pages.css`에 토큰으로 쓴다. `globals.css`에는 추가하지 않는다.
5. 한국어·영어, 라이트·다크, 휴대폰(390px), 동작 줄이기를 확인한다.
6. `npm run check:design`을 통과시킨다.

**외부 참고(21st.dev, 다른 사이트, AI 생성)**: 구조와 동작만 가져온다. 색, 글꼴, 모서리, 그림자, 움직임은 우리 것으로 바꾼 뒤 넣는다.

## 11. 알려진 불일치와 통일 순서

지금 화면이 모두 이 문서를 지키는 것은 아니다. 기존 위반은 [`scripts/design-baseline.json`](../../scripts/design-baseline.json)에 있다.

| 순서 | 할 일 | 지금 |
| --- | --- | --- |
| 1 | `globals.css`에 남은 옛 색·둥근 모서리·그림자 삭제 | 뒤 파일이 덮어써 화면에는 보이지 않는다 |
| 2 | 폐기 예정 토큰(`--blue`, `--cyan`, `--nav`) 정의 삭제 | 한 곳만 남았다. `portal.module.css`의 `.google:focus-visible`이 `--cyan`을 쓴다 |
| 3 | 랜딩의 글자 크기를 정리 | Stage는 화면 높이에 맞춘 값을 직접 쓴다 |

2026-12-25에 끝난 것: 제목 영역 통일(`PageHead`), 갤러리 앨범을 Sheet로 이동, 11px보다 작은 글자 제거, Sheet의 글자 크기와 분기점을 토큰으로, 쓰지 않는 CSS 삭제.

## 12. 검사와 변경 절차

`npm run check:design`은 색 직접 입력, 폐기 예정·랜딩 전용 토큰, 토큰이 아닌 글자 크기, 다른 글꼴, 정해지지 않은 분기점을 찾는다. Sheet에서는 그림자, blur, 둥근 모서리, 반복 애니메이션도 찾는다. 간격, 자간, 장식 그라디언트, 페이지 틀은 자동으로 보지 않으므로 리뷰에서 확인한다.

- **기존 위반을 고쳤을 때**: `npm run check:design -- --update`로 기준선을 낮춘다.
- **예외가 꼭 필요할 때**: 선언 바로 뒤에 이유를 적는다. `color: #000; /* design-ok: 인쇄용 */`
- **코드를 옮겨 기존 위반의 파일이 바뀔 때**: `npm run check:design -- --accept-new`. 기준선이 늘어난 이유를 PR에 적는다.
- **시스템 자체를 바꿀 때**: 이 문서, 토큰(`design-system.css`), 검사(`check-design.mjs`)를 **같은 PR**에서 바꾼다. 페이지 하나를 위해 토큰을 늘리지 않는다.
