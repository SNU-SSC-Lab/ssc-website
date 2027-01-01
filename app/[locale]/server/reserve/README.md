# TCAD 예약 화면 (`/[locale]/server/reserve`)

TCAD PC의 프로그램 자리와 메모리를 부원이 직접 예약하고, 쓰지 않는 예약을 이어받는 화면입니다. 규칙의 원본은 TCAD 모듈의 README, DB 함수와 답의 계약은 `ssc-db`의 `SPEC/0002-machine-reservations.md`입니다.

## 화면에서 하지 않는 것

예약 계산, 이어받기 판단, 권한 검사, PC 제어는 이 저장소의 일이 아닙니다.

- 예약이 되는지는 `ssc.web_reserve`, 이어받기가 되는지는 `ssc.web_take_over`가 정합니다. 이어받기 버튼 노출은 DB가 돌려준 `can_take_over`만 봅니다.
- 계산 중단 버튼과 확인 폼은 `state.seats[].can_stop === true`일 때만 표시합니다. 값이 없는 옛 응답에서는 숨깁니다.
- `takeover_closes_at`은 PC가 꺼져 있었으면 늦춰질 수 있으므로 화면에서 계산하지 않고 DB가 준 값을 그대로 표시합니다.
- 묶음 목록과 자리 구성은 `web_machines`의 `machines[].bundles` 답을 그대로 씁니다.
- 누가 무엇을 할 수 있는지는 각 `ssc.web_*`, `ssc.op_*` 함수가 세션으로 다시 확인합니다. 운영자 UI 표시 여부는 `lib/server/reserve-db.ts`의 `isReserveOperator()` 한 곳에서만 판단합니다.

## 파일

| 파일 | 하는 일 |
| --- | --- |
| `app/[locale]/server/reserve/page.tsx` | 서버 컴포넌트. 로그인 확인, `web_machines` 호출, 실패 시 안내 |
| `app/[locale]/server/reserve/actions.ts` | Server Action 6개(`reserve`, `changeEnd`, `cancel`, `takeOver`, `opCancel`, `opStopCalculation`) |
| `app/[locale]/server/reserve/loading.tsx` | `web_machines`를 기다리는 동안의 안내 |
| `app/[locale]/server/reserve/reserve.module.css` | 이 화면의 배치. 시트, 판, 버튼, 띠의 모양은 `app/steel.css`의 부품 |
| `components/reserve/screen.tsx` | 클라이언트 컴포넌트. 아래 부분을 한 화면으로 모으고 DB의 시계를 나눠 줌 |
| `components/reserve/planner.tsx` | 새 예약의 세 단계 |
| `components/reserve/band.tsx`, `timeline.tsx` | 시간 띠, 1일·2주 시간표 |
| `components/reserve/mine.tsx` | 내 예약. `MineControls`는 멤버 홈의 남색 판에서도 사용 |
| `components/reserve/status.tsx` | 빈 자리, 진행 중인 예약과 이어받기, 실제 사용량, 계산 중단 |
| `components/reserve/operator.tsx`, `fields.tsx`, `parts.tsx` | 예약 관리, 함께 쓰는 입력 칸, 답의 안내문과 시각 표시 |
| `components/member-today.tsx` | 멤버 홈의 다음 예약과 오늘의 띠. 같은 `web_machines` 답 사용 |
| `lib/reserve-model.mjs` | 순수 함수. 한국 시각 변환, DB 묶음 변환, 겹침·부족 미리보기, 시간표 배치 |
| `lib/reserve-copy.ts` | 한국어·영어 문구, `result`마다 안내문 |
| `lib/server/reserve-db.ts` | `lib/server/db.ts`의 `rpc()`로 `web_*`/`op_*` 호출 및 `isReserveOperator()` |
| `tests/reserve-model.test.mjs` | `reserve-model.mjs` 단위 테스트 |
| `tests/reserve-copy.test.mjs` | 한국어 문구가 명사형인지, 두 언어의 문구와 빈칸이 같은지 |

## 새 예약 화면 (Stainless, 2027-01-01)

한 화면에서 1 작업 선택 → 2 시간 선택 → 3 확인 순서로 고릅니다. 확인은 남색 판이고, 넓은 화면에서는 고르는 동안 옆에서 따라옵니다. 한국어 문구는 모두 명사형입니다.

- 앞 단계를 고르지 않으면 다음 단계는 잠깁니다. 작업을 고르기 전에는 2단계가 `inert`라 누를 수도, 키보드로 갈 수도 없고, 3단계의 버튼은 "작업 선택 필요" / "시작 시각 선택 필요"로 바뀐 채 꺼져 있습니다. 잠긴 단계는 흐린 화면과 안내 문장으로 표시합니다.
- 고를 수 있는 시각, 날짜의 여유/일부 가능/마감, 가장 빠른 시간은 `lib/reserve-model.mjs`의 `startFit`, `daySlots`, `dayStatus`, `nextFit`, `earliestStarts`가 정합니다. 모두 기존 `firstShortage`, `ownOverlap` 위에 있는 미리보기이며, 최종 판단은 여전히 `web_reserve`입니다.
- 사용 시간의 "직접 지정"은 DB가 준 `max_days`까지만 고를 수 있습니다. 연장과 이어받기의 종료 시각은 미리 막지 않고, 넘으면 DB의 답 `too_long`을 그대로 보여 줍니다.
- "지금 시작"은 시작 전 예약 한도에 세지 않으므로, 한도를 다 써도 남습니다(DB `_reserve`와 같은 규칙).
- 시작 시각은 24개씩 보이고 정각과 30분을 바꿔 고릅니다. 지난 시각도 줄을 그어 남깁니다. 시각 위의 띠는 그날의 모든 예약과 지금 고르는 시간입니다.
- 안 되는 시각은 줄을 긋고 점선으로 두되 누를 수 있게 남겨, 누르면 이유와 다음 가능한 시각을 보여 줍니다. 고른 시각이 나중에 안 되게 되어도 같은 이유가 나옵니다.
- 지금 진행 중인 다른 부원의 예약 때문에 막힌 시각이면 이어받기 안내를 함께 보여 줍니다(`takeoverTargets`). 그 예약을 빼면 지금부터 내 예약이 들어가는 때만 안내하고, PC의 소식이 5분 넘게 없으면 안내하지 않습니다. 둘 다 DB의 `web_take_over`와 같은 규칙입니다. DB가 `can_take_over`를 준 예약이면 "이어받기 요청"이 사용 현황의 그 예약(`#run-<id>`)으로 가서 기존 이어받기 폼을 엽니다. 아니면 3시간 규칙만, 이미 요청이 있으면 대기 시각만 알려 줍니다. 판단은 여전히 `web_take_over`입니다.
- 도움말 아이콘(메모리, 예정된 예약, 이어받기, 예약 종료와 계산)의 문구와 안내서 링크는 `lib/reserve-copy.ts`의 `help`와 `helpSection`에 있습니다. 한도는 DB가 준 값을 넣습니다. 안내서는 새 탭으로 열어 고르던 내용을 지킵니다.
- 전체 시간표는 "전체 시간표 보기" 안에 접어 둡니다.
- 내 예약의 −1시간과 +1시간은 확인 없이 바로 보냅니다. 서로 되돌릴 수 있고, 지난 시각이 되는 −1시간은 눌리지 않습니다. 종료와 취소는 먼저 묻습니다.

## 답을 받지 못했을 때, 뒤로 갔을 때

- 답을 받지 못한 요청은 실패라고 쓰지 않습니다. DB가 이미 처리했을 수 있기 때문입니다. 화면과 고른 값을 그대로 두고 같은 예약 ID로 다시 보내므로, 이미 된 예약은 `unchanged`나 `id_taken`으로 돌아오고 두 번 생기지 않습니다.
- React는 action이 끝나면 폼을 비웁니다. 선택 칸이 보낸 값과 다른 시각을 보여 주지 않도록 종료 시각 변경과 이어받기 폼은 `onReset`을 막습니다.
- 사이트 안에서 뒤로 가면 라우터가 옛 답을 다시 보여 줍니다. 이미 보여 준 답이면 새로 읽습니다.
- 스크립트가 오기 전에는 바꾸거나 보낼 수 있는 칸이 없습니다. 2단계는 `inert`, 신청 버튼은 `disabled`로 오고, 나머지 폼은 버튼을 누른 뒤에 생깁니다. 처음부터 쓸 수 있는 칸을 더하면 React가 그 값을 모른 채 다른 값을 보냅니다.
- 내가 연 이어받기의 끝 시각은 `web_machines`의 답에 없습니다. 그 시간과 겹치는 시각은 미리보기에서 가능으로 보이고, 신청하면 DB가 거절합니다.

## 로컬에서 실제 DB로 보기

DB 규칙을 흉내 내는 메모리용 가짜 저장소는 두지 않습니다. `ssc-db` 저장소의 일회용 PostgreSQL 16 + PostgREST 스택(`dev/run.sh`)에 붙여 확인합니다.

1. `ssc-db` 저장소에서 `bash dev/run.sh`로 일회용 DB와 PostgREST를 띄웁니다(Docker 필요).
2. `SSC_DB_REST_URL`, `SSC_DB_JWT_SECRET`(base64url), `GOOGLE_CLIENT_ID`를 환경변수에 넣고 `npm run dev`를 실행합니다.
3. 서버 계정(`linux_account`)이 있는 회원 세션으로 `/ko/server/reserve` 또는 `/en/server/reserve`를 엽니다.

검사:

```bash
node --test tests/reserve-model.test.mjs tests/reserve-copy.test.mjs tests/db-postgrest.test.mjs
npx tsc --noEmit
npm run lint
npm run check:design
```

## DB 함수와의 약속

- 모든 함수는 `p_token_hash`(세션 토큰 SHA-256, `byteaHex`)를 받으며, 세션이 없거나 만료되거나 권한이 없으면 SQLSTATE `42501`(`DbAuthError`)을 반환해 로그인 포털로 보냅니다.
- `web_machines`: `machines[].bundles`, `machines[].resources`, `machines[].state`(운영자에게만 `seats[].linux_account`), `machines[].reservations`(`bundle`, `can_take_over`, `takeover_closes_at`)를 반환합니다.
- `web_take_over(p_token_hash, p_target, p_id, p_ends_at, p_amounts)`: `asked`(`closes_at`), `already_asked`(`closes_at`), `booked`, `in_use`(`last_used_at`), `mine`, `not_running`, `no_news` 및 `web_reserve`의 거절 결과를 돌려줍니다.
- `op_cancel(p_token_hash, p_id, p_reason)`: 운영자가 이유를 적어 진행 중·예정 예약을 끝냅니다.
- `op_stop_calculation(p_token_hash, p_machine, p_account, p_reason)`: 운영자가 이유를 적어 예약 시간을 넘긴 계산의 중단을 PC에 요청합니다.
- 다른 부원의 이름과 `linux_account`는 DB가 `null`로 보내며, 화면은 받은 값을 그대로 쓸 뿐 따로 조회하지 않습니다.
