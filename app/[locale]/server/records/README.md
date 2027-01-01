# 활동 기록 화면 (`/[locale]/server/records`)

부원이 동아리의 지난 활동을 훑고 찾는 화면입니다. 글과 파일은 `ssc-db`에 있는 사본이고, 함수의 계약과 파일 주소의 규칙은 `ssc-db`의 `SPEC/0004-records.md`입니다.

## 화면에서 하지 않는 것

- 누가 무엇을 보는지는 DB가 정합니다. 볼 수 없는 기록과 없는 기록은 같은 답이고 화면도 같습니다.
- 내리기와 팀의 마지막 날은 `op_withdraw`와 `op_end_team`이 세션으로 다시 확인합니다. 화면은 단추를 보일지만 정합니다.
- 파일의 내용은 이 사이트를 지나지 않습니다. 브라우저가 파일 서버에서 바로 받습니다. 그래서 `next/image`를 쓰지 않습니다.

## 파일

| 파일 | 하는 일 |
| --- | --- |
| `records/screen.tsx` | 화면 하나. 월별 목록과 그 옆의 고른 기록, 필터, 운영진에게는 팀의 마지막 날. 파일 주소에 서명해서 넘김 |
| `records/page.tsx` | `/server/records`. 고른 기록이 없는 목록 |
| `records/[id]/page.tsx` | `/server/records/<id>`. 같은 목록 옆에 그 기록. 검색과 AI 도구가 이 주소로 링크함 |
| `records/actions.ts` | Server Action 세 개. 내리기, 팀의 마지막 날, 그날로 정하면 지워질 대화가 며칠치인지 묻기 |
| `components/records.tsx` | 기록의 글과 파일, 확인 단계, 팀의 줄 |
| `lib/records-model.mjs` | 순수 함수. 목록의 주소, 글 속의 링크, 입력값 확인 |
| `lib/server/file-link.mjs` | 파일 주소의 서명과 파일마다 할 수 있는 일 |
| `lib/server/records-db.ts` | `web_records`, `web_record`, `op_withdraw`, `op_days_after`, `op_end_team` 호출 |

## 주소와 화면

- 기수, 종류, 찾는 말, 쪽, 고른 기록이 모두 주소에 있습니다. 링크와 폼만으로 움직여서 스크립트 없이도 됩니다.
- 기록의 주소에 목록의 조건이 함께 있으면 목록과 기록을 동시에 묻습니다. `/server/records/12`처럼 조건이 없으면 기록을 먼저 묻고 그 기록의 기수로 목록을 엽니다. 어느 쪽이든 DB에는 한 번씩만 묻습니다.
- 1000px 이하에서는 목록이나 기록 하나만 보입니다. 기록에는 목록으로 돌아가는 단추가 있습니다.

## 지키는 것

- 글은 글자 그대로 보입니다. `http`와 `https` 주소만 링크가 됩니다.
- 주소는 `can_open`이 참인 파일에만, 1시간 동안만 만듭니다. 오래 열어 둔 화면은 다시 볼 때 새 주소를 받습니다.
- PDF와 줄인 사진(WebP)만 브라우저에서 열리고 나머지는 내려받습니다. `ssc-db`의 nginx와 같은 규칙입니다.
- `op_withdraw`는 줄과 파일을 모두 비우면 기록 전체를 지웁니다. 폼은 무엇을 내리는지를 `what`으로 따로 보내고, 맞지 않으면 아무것도 부르지 않습니다.

## 검사

```bash
node --test tests/records-model.test.mjs tests/file-link.test.mjs

# 서명한 주소를 ssc-db의 진짜 nginx 설정이 받는지 (Docker 필요)
SSC_DB_CLONE=/path/to/ssc-db node --test tests/file-link-nginx.test.mjs
```

실제 DB로 보는 방법은 [서버 예약 화면 README](../reserve/README.md)와 같습니다.
