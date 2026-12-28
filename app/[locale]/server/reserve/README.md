# 서버 예약 화면 (`/[locale]/server/reserve`)

TCAD PC의 프로그램 자리와 메모리를 부원이 직접 예약하는 화면입니다. 이 문서는 이 화면을 이어서 만드는 개발자를 위한 것입니다. 무엇이 이미 있고, 어디를 고치면 되고, 어디를 건드리면 다른 작업과 충돌하는지 적었습니다.

## 지금 상태

| 부분 | 상태 |
| --- | --- |
| 부원 예약 화면 (새 예약, 시간표, 지금 현황, 내 예약, 이용 규칙) | 첫 판. 가짜 데이터로 동작 |
| 서버 포털의 "서버 예약" 카드 | 예약 화면으로 가는 버튼으로 바뀜 |
| 실제 DB와 연결 | 코드는 있음. 실제 DB로 확인하지 않음 |
| 운영자 예약 화면 (`op_cancel`, `op_set_open`, `op_set_resource`) | 만들지 않음 |
| 휴대폰 폭, 다크 모드, 브라우저 두 개 동시 예약 확인 | 하지 않음 |

## 화면에서 하지 않는 것

예약 계산, 권한 검사, PC 제어는 이 저장소의 일이 아닙니다.

- 예약이 되는지는 DB 함수 `ssc.web_reserve`가 정합니다. 화면의 "자리가 있습니다 / 모자랍니다"는 미리보기일 뿐입니다.
- 누가 무엇을 할 수 있는지는 각 `ssc.web_*` 함수가 세션으로 다시 확인합니다. 페이지의 로그인 검사는 사용자 경험용입니다.
- 화면에 값이 더 필요하면 화면에서 계산하지 말고 DB 함수에 더해 달라고 요청합니다.

## 파일

| 파일 | 하는 일 | 고쳐도 되나 |
| --- | --- | --- |
| `app/[locale]/server/reserve/page.tsx` | 서버 컴포넌트. 로그인 확인, `web_machines` 호출, 실패하면 안내 | 예 |
| `app/[locale]/server/reserve/actions.ts` | Server Action 4개(예약, 끝 바꾸기, 취소, 자리 비우기). 입력 모양만 검사하고 DB 함수를 부름 | 예 |
| `app/[locale]/server/reserve/reserve.module.css` | 이 화면의 스타일. 디자인 토큰만 씀 | 예 |
| `components/server-reservation.tsx` | 클라이언트 컴포넌트. 화면 전부 | 예 |
| `lib/reserve-model.mjs` | 순수 함수. 한국 시각 변환, 묶음, 겹침 미리보기, 시간표 배치 | 예. 테스트를 같이 고침 |
| `lib/reserve-copy.ts` | 한국어·영어 문구, `result`마다 안내문 | 예. 두 언어를 같이 고침 |
| `lib/server/reserve-db.ts` | DB 함수 호출과 가짜 데이터 | 예 |
| `tests/reserve-model.test.mjs` | `reserve-model.mjs`의 테스트 | 예 |
| `app/[locale]/server/page.tsx`, `lib/portal-copy.ts` | 포털의 예약 카드만 바꿈 | 카드 부분만 |
| `lib/server/db.ts` | 사이트의 DB 연결 | **아니요.** 아래 "충돌을 피하려면" |

## 로컬에서 보기

DB 없이 가짜 데이터로 봅니다. 로그인도 건너뜁니다.

```bash
npm ci
SSC_RESERVE_MOCK=1 npm run dev          # Windows PowerShell: $env:SSC_RESERVE_MOCK="1"; npm run dev
# http://localhost:3000/ko/server/reserve
```

- 화면 위에 "개발용 가짜 데이터" 띠가 보이면 가짜 모드입니다.
- 가짜 데이터는 서버 프로세스의 메모리에 있습니다. 예약, 취소, 연장, 자리 비우기가 실제처럼 바뀌고, 서버를 다시 켜면 처음으로 돌아갑니다.
- 가짜 모드는 `SSC_RESERVE_MOCK=1`이고 `NODE_ENV`가 `production`이 아닐 때만 켜집니다. Vercel(Production, Preview 모두 `production` 빌드)에서는 켜지지 않습니다. 이 조건을 느슨하게 바꾸지 마세요. 가짜 모드에서는 로그인 없이 화면이 열립니다.
- 가짜 데이터에는 실제 이름, 이메일, 주소를 넣지 않습니다. 이 저장소는 공개입니다.

검사:

```bash
npx tsc --noEmit
npm run lint
npm run check:design
node --test tests/reserve-model.test.mjs
```

## 실제 DB로 보기

1. `ssc-db` 저장소의 `dev/run.sh`로 내 컴퓨터에 DB와 PostgREST를 띄웁니다. migration `0003`까지 들어 있어야 합니다. Docker가 필요합니다.
2. `.env.local`에 `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SSC_DB_REST_URL`, `SSC_DB_JWT_SECRET`(base64url)을 넣습니다([db/README.md](../../../../db/README.md)). `SSC_RESERVE_MOCK`은 빼거나 `0`으로 둡니다.
3. 서버 계정(`linux_account`)이 있는 회원으로 로그인합니다. 계정이 없으면 예약 대신 안내가 나옵니다.

`reserve-db.ts`의 `call()`은 `lib/server/db.ts`가 내보내는 공용 `rpc()`와 `byteaHex()`로 `POST /rpc/web_*`에 이름 붙은 JSON 인자(`p_token_hash`는 `"\\x..."`, `p_amounts`는 JSON 객체)를 보냅니다. 세션이 없거나 만료되면 `DbAuthError`(`code === "42501"`)가 발생해 `page.tsx`와 `actions.ts`가 로그인 포털로 보냅니다.

## DB 함수와의 약속

원본은 `ssc-db`의 `SPEC/0002-machine-reservations.md`와 `migrations/0003_machine_reservations.sql`, 그리고 동아리 운영 쪽의 "TCAD 예약 화면 명세"(3판)입니다. 이 화면이 기대는 약속은 이렇습니다.

- 모든 함수는 `p_token_hash`(세션 토큰의 SHA-256)를 받고, 세션이 없거나 만료되면 SQLSTATE `42501`로 실패합니다. 그러면 포털로 보냅니다.
- `jsonb`를 돌려주는 함수는 항상 `result`가 있습니다. 모르는 `result`는 "잠시 뒤 다시"를 보여 줍니다(`answerText`).
- 시각은 UTC로 주고받고, 화면에서만 한국 시각으로 바꿉니다. 한국은 서머타임이 없어서 `+9시간`으로 고정합니다(`lib/reserve-model.mjs`).
- 용량, 한 건의 최대(`per_reservation`), 미시작 예약 수 제한(`my_waiting_max`)은 **코드에 숫자로 적지 않습니다.** 모두 `web_machines`의 답에서 읽습니다. 묶음의 기본 메모리(16, 8)만 제안값으로 있고, `per_reservation`보다 크면 줄입니다.
- `web_reserve`의 `p_id`는 화면이 만듭니다. 같은 신청을 다시 보내면 같은 값을 쓰고, `booked`, `unchanged`, `id_taken`을 받으면 새로 만듭니다. 그래서 버튼을 두 번 눌러도 예약은 하나입니다.
- 다른 부원의 이름은 DB가 `null`로 보냅니다. 화면은 받은 이름을 그대로 쓰기만 하고, 이름을 따로 가져오지 않습니다.

함수의 이름, 인자, `result`가 바뀌면 AX 쪽이 먼저 알립니다. 새 `result`가 생기면 `lib/reserve-copy.ts`의 `results`에 한국어와 영어를 같이 더합니다.

## 묶음

부원은 자원 이름 대신 묶음을 고릅니다. 정의는 `lib/reserve-model.mjs`의 `BUNDLES` 하나입니다.

| 키 | 화면 이름 | 자리 | 기본 메모리 |
| --- | --- | --- | --- |
| `tcad` | TCAD 전체 | `swb`, `sdevice`, `sprocess`, `svisual`, `sparallel` | 16 GiB |
| `sde` | 구조 편집 | `sde` | 8 GiB |

기계에 없는 자리가 들어 있는 묶음은 화면에서 숨깁니다. 묶음을 바꾸거나 더할 때는 `BUNDLES`, `reserve-copy.ts`의 `bundles`(두 언어), 테스트를 같이 고칩니다.

## 규칙 문구와 실제 동작의 차이

2026-12-28에 동아리가 다시 정한 규칙은 "**확정된 예약 없이는 프로그램을 실행하지 않는다**"이고, 화면의 이용 규칙은 이것을 따릅니다. 그런데 승인된 모듈 설계와 migration `0003`은 "자리가 비어 있으면 예약 없이 써도 된다"를 전제로 만들어졌습니다.

- 지금은 **화면이 규칙을 안내만 합니다.** 실제로 막는 일은 PC 쪽 프로그램과 DB(AX 쪽 작업)가 맡습니다.
- 그쪽이 바뀌기 전에 화면에서 이 규칙을 흉내 내는 검사(예: 예약이 없으면 버튼을 숨기는 등)를 넣지 마세요. 판단은 DB가 합니다.
- "메모리만" 묶음은 없앴습니다 (2026-12-28). TCAD가 아닌 큰 계산만 돌리는 부원이 지금은 없습니다. 필요해지면 `BUNDLES`, `reserve-copy.ts`의 `bundles`, 테스트를 함께 되돌리면 됩니다.

## 충돌을 피하려면

- **`lib/server/db.ts`를 고치지 마세요.** AX 쪽이 사이트의 DB 연결을 PostgREST로 바꾸는 중입니다. 예약 관련 코드는 모두 `lib/server/reserve-db.ts`에 둡니다. `db.ts`에서 가져오는 것은 `db()`와 `SessionMember` 타입뿐입니다.
- **`db/migrations/`에 예약 migration을 만들지 마세요.** 이 저장소의 migration 목록은 동결됐고, 예약 표와 함수는 `ssc-db`가 가집니다.
- **포털 페이지(`app/[locale]/server/page.tsx`)는 예약 카드만** 이 작업의 범위입니다. 로그인, 계정 카드, 운영진 카드는 회원 관리 작업과 겹칩니다.
- **명단을 Notion으로 옮기는 PR #50**은 "DB가 원본"이라는 결정과 방향이 다릅니다. 그 PR의 방향이 정해지기 전에 회원 정보를 읽는 방식을 바꾸지 마세요.
- **스타일은 `reserve.module.css`에만** 더합니다. `app/globals.css`에는 추가하지 않습니다(디자인 시스템 규칙). 새 색, 둥근 모서리, 그림자를 쓰지 않습니다. 끝나면 `npm run check:design`을 돌립니다.
- **문구는 `lib/reserve-copy.ts`에** 둡니다. 컴포넌트에 한국어를 직접 적지 않습니다. 한쪽 언어만 고치지 않습니다.
- 이 브랜치는 화면 하나만 바꿉니다. 큰 변경은 PR을 나눕니다. 예: 운영자 화면은 별도 PR.

## 다음에 할 일

1. 운영자 예약 화면(`role`이 `operator`)을 만듭니다: 모든 예약과 이름, 이유를 적는 취소, 예약 받기 멈추기와 다시 열기, 용량과 한 건의 최대 바꾸기, 넘친 예약 목록.
2. 사이트의 DB 연결이 PostgREST로 바뀌면 `reserve-db.ts`의 `call()`을 바꾸고 Vercel Preview에서 확인합니다.

진짜 DB(migration `0004`까지)와 Chrome으로 확인한 것 (2026-12-28): 예약, 연장, 지금 끝내기, 취소, 자리 비우기, 같은 자리를 두 브라우저에서 동시에 예약하기, 40일 뒤의 예약, 6분 빠르거나 10분 느린 브라우저 시계, 휴대폰 폭(390px), 다크 모드, 키보드만으로 예약하기, 만료된 세션, 함수가 없는 DB. 동작 줄이기 설정은 확인하지 않았습니다.

## 끝났다고 볼 조건 (명세에서)

- 예약, 연장, 지금 끝내기, 취소, 자리 비우기가 실제 DB에서 된다.
- 모든 `result`에 한국어와 영어 문구가 있다.
- 같은 자리를 동시에 예약하면 한쪽만 `booked`를 받고, 다른 쪽은 언제부터 모자란지를 본다.
- 신청 버튼을 빠르게 두 번 눌러도 예약이 하나다.
- 운영자가 아닌 계정에는 다른 사람의 이름이 화면에도, 브라우저가 받은 데이터에도 없다.
- 용량, 한 건의 최대, 예약 수 제한이 코드에 숫자로 적혀 있지 않다.
- DB에 닿지 않을 때 500 화면 대신 안내가 나온다.
- 휴대폰 폭에서 예약을 끝까지 할 수 있다.
