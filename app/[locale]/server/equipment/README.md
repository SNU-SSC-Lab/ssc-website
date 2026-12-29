# FPGA 보드 예약 화면

`/[locale]/server/equipment`. 기존 포털 카드, Sheet 섹션과 기록 화면의 폼·메시지 스타일을 사용한다. PC 계정은 필요 없다.

- `lib/server/equipment-db.ts`: RPC 호출과 공개 응답 경계.
- `lib/equipment-model.mjs`: 표시할 날짜·단추와 사물함 입력의 NUL 차단. 예약·연장·받기 규칙은 계산하지 않는다.
- `lib/equipment-copy.ts`: 한국어·영어 문구.
- `components/server-equipment.tsx`: 내 예약, 예약 입력, 보드별 달력, 운영진 폼.
- `actions.ts`: 입력 형식을 확인하고 세션 해시와 함께 쓰기 함수에 전달한다.

## 사물함

기본 HTML과 RSC에는 `locker_available`만 있고 위치·번호는 없다. “보기”는 `/api/equipment/locker/[id]`를 `cache: no-store`로 호출한다. 매번 DB에 새로 묻고 본인 예약의 값만 반환한다. 응답은 성공·실패 모두 `private, no-store`다. 받을 수 있는 날부터 반납까지 보여 줄지는 DB가 정한다.

위치·번호를 URL, 로그, 저장소나 브라우저 저장소에 쓰지 않는다. 페이지가 새로 그려지거나 가려지면 열린 값도 가린다. 관리자 입력은 기존 값을 채우지 않고, 응답 뒤 비운다. NUL은 요청 본문이 DB에 닿기 전에 거절한다.

## 새 목록과 폼

예약 폼은 예약 UUID, 보드 폼은 보드 id를 가리킨다. 목록 순서로 대상을 기억하지 않는다. 대상이 사라지면 해당 폼도 제거된다. 예약 상태가 바뀌면 동작 선택도 새로 시작한다. 보드 수정에는 읽었던 `updated_at`을 보내고 `changed`면 새 상태와 충돌 안내를 표시한다.

날짜는 응답의 `today`를 기준으로 28일을 표시한다. 브라우저 시계로 예약 자격을 정하지 않는다. 연장 가능 시점의 별도 플래그가 없으므로, 사용 중인 예약에는 연장 입력을 제공하고 제출 결과의 거절 사유를 표시한다.

운영진 배정 폼은 부원의 7일 제한을 적용하지 않는다. 날짜 범위 초과는 DB의 `out_of_range`로 표시한다. `pickup_refusal: has_overdue`면 수령 단추와 사물함 보기를 숨기고 연체 보드 반납 안내를 표시한다.

## 검증

```bash
node --test tests/equipment-model.test.mjs tests/records-model.test.mjs
npx tsc --noEmit
npm run lint
npm run check:design
```

실제 브라우저 검증은 일회용 DB·nginx·Chrome과 합성 부원·사물함으로 수행한다. 예약부터 반납, 운영진 수정·배정·취소, 오래된 수정의 거절, 목록 재정렬·대상 제거, 기본 응답과 다른 부원의 응답·저장소·로그의 값 부재를 확인한다. 첫 응답은 같은 세션·같은 실행의 TCAD 화면과 번갈아 측정한다. 스크린샷과 실측 결과는 PR에서 구분해 기록한다.
