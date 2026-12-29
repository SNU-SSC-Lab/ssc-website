# FPGA 보드 예약 화면

주소는 `/[locale]/server/equipment`다. PC 계정이 없는 부원도 쓴다. 규칙은 모두 DB가 판단하고, 화면은 그 답을 보여 준다.

| 파일 | 하는 일 |
| --- | --- |
| `lib/server/equipment-db.ts` | DB 함수 호출. 사물함 값을 뺀 답만 화면에 넘긴다 |
| `lib/equipment-model.mjs` | 표의 칸, 누를 수 있는 단추, 날짜 계산, 반납일의 첫 값 |
| `lib/equipment-copy.ts` | 한국어와 영어 문구 |
| `components/server-equipment.tsx` | 내 예약, 예약 입력과 표, 보드 관리 |
| `actions.ts` | 입력의 형식을 확인하고 쓰기 함수에 넘긴다 |

## 표에서 고르기

- 빈 칸을 누르면 그 보드와 수령일이 입력 칸에 들어간다. 이어서 같은 줄의 뒤 칸을 누르면 반납일이 된다. 앞 칸이나 다른 줄을 누르거나, 사이에 다른 예약이 있으면 새 수령일이 된다.
- 반납일의 첫 값은 수령일을 포함한 일곱째 날이거나 그 보드의 다음 예약 전날이다. 제안일 뿐이고, 더 긴 기간을 고르면 DB가 거절한다.
- 빈 칸만 `button`이다. Tab은 표에서 한 번 멈추고, 그다음은 화살표로 움직인다. 칸마다 화면을 읽는 프로그램을 위한 글이 있다.
- 예약할 수 없으면 입력 칸 대신 이유 한 줄이 나온다. 이유는 DB가 준 `refusal`이다.

## 사물함

- HTML과 RSC에는 `locker_available`만 있다. 위치와 번호는 "보기"를 누를 때 `/api/equipment/locker/[id]`가 DB에 새로 물어 본인에게만 준다. 답은 성공과 실패 모두 `no-store`다.
- 위치와 번호를 URL, 로그, 저장소, 브라우저 저장소에 쓰지 않는다. 화면을 새로 고치거나 가리면 열린 값도 사라진다.
- 설정하는 칸은 지금 값을 채우지 않고, 저장한 뒤 비운다. NUL 문자가 든 값은 DB에 보내지 않는다. PostgreSQL이 그런 요청의 글을 로그에 적기 때문이다.

## 폼의 대상

- 폼은 예약의 UUID나 보드의 ID를 가리킨다. 대상이 목록에서 사라지면 폼도 닫힌다. 고르는 칸의 대상이 사라지면 빈 값이 되고, 옆의 보드나 부원으로 바뀌지 않는다.
- 보드를 고칠 때 화면이 읽은 `updated_at`을 함께 보낸다. 그사이에 바뀌었으면 `changed`이고 새 상태를 다시 보여 준다.

## 검증

```bash
node --test tests/equipment-model.test.mjs
npx tsc --noEmit
npm run lint
npm run check:design
```

브라우저 검증은 일회용 DB, nginx, Chrome과 지어낸 값으로 한다. 결과는 PR에 적는다.
