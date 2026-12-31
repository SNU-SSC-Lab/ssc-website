# 검색 노출

Google 같은 검색 서비스와 링크 미리보기에 사이트가 어떻게 보이는지 적는다. 공식 주소는 `https://www.snussc.com`이다. 2026년 9월과 12월에 고친 것의 기록은 [옛 문서](archive/2026-11/SEO_CHANGES.md)에 있다.

## 주소와 언어

- 화면은 모두 `/ko`와 `/en` 아래에 있다. 언어마다 다른 주소이고 서로를 가리킨다(`hreflang`).
- `/`에는 화면이 없다. KO/EN 단추로 고른 언어(쿠키 `ssc-language`), 브라우저의 언어, 영어의 차례로 정해서 옮긴다(`lib/locale-choice.mjs`).
- `snussc.com`과 옛 Vercel 주소는 `www.snussc.com`으로 옮긴다. 옛 Vercel 주소는 `next.config.ts`에 있다.
- 서버 포털(`/server` 아래)은 모두 `noindex`이고 사이트맵에 없다. `robots.txt`로 막지 않는다. 막으면 검색 서비스가 `noindex`를 읽지 못한다.

## 어디를 고치나

| 파일 | 하는 일 |
| --- | --- |
| `lib/seo.ts` | 공식 주소, 화면마다의 제목과 설명, 링크 미리보기, 동아리 정보(JSON-LD) |
| `app/sitemap.ts` | 사이트맵. 공개 화면, 프로그램, 칩 설계 프로젝트, 갤러리 앨범 |
| `app/robots.ts` | `robots.txt` |
| `components/site-json-ld.tsx` | 동아리 정보를 화면에 넣는다. Google이 검색 결과에 사이트 이름으로 쓴다 |
| `app/icon.svg`, `app/favicon.ico`, `app/apple-icon.png` | 아이콘. 손으로 고치지 않는다. `node scripts/generate-icons.mjs`가 그린다 |
| `public/google*.html` | Google Search Console의 소유 확인 파일 둘. 지우지 않는다 |

- 공개 화면을 새로 만들면 `lib/seo.ts`의 `publicSections`와 제목, 설명에 더하고, 그 화면에 `generateMetadata`를 넣는다. 프로그램과 앨범은 데이터에서 저절로 들어간다.
- 글을 크게 고치면 `app/sitemap.ts`의 `lastModified`를 그날로 바꾼다.
- 아이콘의 색은 `app/design-system.css`의 `--icon-*`다. 이것이나 `--ink`, `--paper`를 바꾸면 아이콘을 다시 그린다.
- 공식 계정은 Instagram 하나만 적었다. 다른 계정은 동아리의 것인지 확인한 뒤에 넣는다.

## 남은 일

링크 미리보기에 쓸 그림이 없다. 1200×630 PNG를 `public/og-image.png`로 넣으면 저절로 쓰인다. 그때까지는 글만 나온다. 갤러리 앨범은 대표 사진이 나온다.

## 확인

```bash
node --test tests/locale-document.test.mjs
```

이 시험은 개발 서버를 스스로 켠다. 이미 켠 서버로 보려면 그 주소를 `SSC_TEST_BASE_URL`에 넣는다. 제목, 언어 연결, `robots.txt`, 사이트맵, 아이콘을 본다.

온라인에 올린 뒤에는 `/robots.txt`, `/sitemap.xml`, `/favicon.ico`가 열리는지 본다. 검색 등록의 상태는 Google Search Console에서 본다. 볼 수 있는 계정은 책임자에게 묻는다.
