# Paper 화면 (`/[locale]/papers`, `/[locale]/server/papers`)

부원의 논문, 포스터, 보고서입니다. 글과 파일은 `ssc-db`에 있고, 함수의 계약은 `ssc-db`의 `SPEC/0007-papers.md`입니다.

## 화면에서 하지 않는 것

- 누가 무엇을 보고 고치는지는 DB가 정합니다. 볼 수 없는 Paper와 없는 Paper는 둘 다 404입니다.
- PDF를 그림으로 바꾸지 않습니다. 부원이 첫 쪽의 그림을 함께 고르고, 브라우저가 큰 그림과 작은 그림(WebP)을 만듭니다.

## 파일

| 파일 | 하는 일 |
| --- | --- |
| `papers/page.tsx`, `papers/[id]/page.tsx` | 모두가 보는 목록과 Paper 하나 |
| `papers/actions.ts` | Server Action 하나. 모든 변경이 여기를 지남 |
| `server/papers/page.tsx` | 내 Paper, 새 댓글, 내가 쓴 댓글, 등록과 수정. 운영진에게는 내려진 Paper |
| `app/api/papers/upload/route.ts` | 파일의 조각 하나를 받아 DB로 보냄. Origin과 세션을 확인 |
| `app/file/[sha256]/route.ts` | 파일의 고정 주소. 그림은 이 사이트를 지나고 PDF는 서명한 주소로 보냄 |
| `components/paper-*.tsx`, `components/my-papers.tsx` | 댓글, 운영진 칸, 등록 폼, 내 Paper, 멤버 홈의 새 댓글 |
| `lib/papers-model.mjs`, `lib/paper-upload.mjs` | 순수 함수. 요청 확인, 방문자용 글 거르기, 조각의 순서 |
| `lib/paper-files.ts` | 브라우저에서 그림 만들기와 올리기 |
| `lib/server/papers-db.ts`, `lib/server/site-pictures-db.ts` | DB 호출. 랜딩의 최근 Paper와 사이트의 사진은 캐시 |

## 지키는 것

- 방문자의 HTML에는 댓글, 댓글 수, 올린 부원, 부원만 보는 Paper가 없습니다. DB가 잘못 주어도 `forVisitor`가 뺍니다.
- 글은 모두 글자 그대로 보입니다.
- 공개 파일은 1시간까지 캐시하고, 부원의 파일은 캐시하지 않습니다.
- 오류가 나도 입력한 글과 고른 파일은 화면에 남습니다. 저장을 다시 누르면 남은 일만 합니다.
- DB에 이 함수들이 아직 없으면 "Paper 준비 중"이라고 보입니다.

## 검사

```bash
node --test tests/papers-model.test.mjs tests/paper-upload.test.mjs
npm run build && node --test tests/papers.test.mjs
```
