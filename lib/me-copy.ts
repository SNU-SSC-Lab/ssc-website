import type { Role } from "@/lib/server/db";

// The texts of the member's own page (/server/me). Only the server reads them, and it gives a member the rights of their own
// tier: what the other tiers can do is not for everybody's eyes.
type Report = { title: string; text: string; form: string };

const ko = {
  title: "마이페이지", lead: "회원 정보, 내 권한, 내 활동, 문의와 제보",
  info: "회원 정보", name: "이름", email: "로그인 이메일", tier: "등급", infoNote: "틀린 정보는 아래 권한 문의로 수정 요청.",
  rights: "내 권한",
  tiers: { member: "부원", owner: "임원", admin: "관리자", superadmin: "책임자" } as Record<Role, string>,
  // what each tier adds to the one before it: ssc-db SPEC-0001, SPEC-0005, SPEC-0007
  added: {
    member: ["TCAD 예약, FPGA 보드 예약", "활동 기록 열람", "Paper 등록과 댓글"],
    owner: ["다른 부원의 예약 종료", "부원의 서버 계정, 분과, 기수, 활성 여부 수정", "활동 기록과 Paper 내리기", "보드 대신 예약, 반납 처리"],
    admin: ["부원과 임원의 등급 변경", "보드 사물함 번호 설정"],
    superadmin: ["관리자 지정", "컨트롤 모듈"],
  } as Record<Role, string[]>,
  activity: "내 활동", all: "전체", loading: "불러오는 중",
  noReservations: "예정된 예약 없음", noBoards: "빌린 보드 없음", noPapers: "등록한 Paper 없음",
  paperCount: "{n}건", newComments: "새 댓글 {n}", myComments: "내가 쓴 댓글 {n}",
  help: "문의와 제보", helpLead: "받는 사람: 도재겸. 누르면 양식이 복사되고 Slack 대화가 열림. 붙여 넣어 보내면 끝.",
  helpNoLink: "받는 사람: 도재겸. 누르면 양식이 복사됨. Slack에서 도재겸에게 붙여 넣어 보내면 끝.",
  reports: [
    { title: "사이트 오류 제보", text: "화면이 안 열림, 버튼이 안 눌림, 내용이 이상함",
      form: "[사이트 오류 제보]\n이름: {name}\n오류가 난 화면: \n한 일: \n나온 것: " },
    { title: "권한 문의", text: "등급, 서버 계정, 분과와 기수, 로그인 문제",
      form: "[권한 문의]\n이름: {name}\n지금 등급: {tier}\n원하는 것: " },
  ] as Report[],
  button: "양식 복사하고 Slack 열기", copyOnly: "양식 복사", open: "Slack 열기 →", copied: "복사 완료. Slack에 붙여 넣기.", failed: "복사 실패. 아래 글을 직접 복사.",
};

const en: typeof ko = {
  title: "My page", lead: "My details, rights and activity, and where to ask",
  info: "My details", name: "Name", email: "Sign-in email", tier: "Tier", infoNote: "If something is wrong, ask with the form below.",
  rights: "My rights",
  tiers: { member: "Member", owner: "Executive", admin: "Admin", superadmin: "Superadmin" },
  added: {
    member: ["Reserve TCAD and FPGA boards", "Read the club's records", "Add papers and comment"],
    owner: ["End reservations of other members", "Edit members' server account, division, generation and status", "Take down records and papers", "Reserve and return boards for others"],
    admin: ["Change the tier of members and executives", "Set the codes of the board lockers"],
    superadmin: ["Name admins", "Control module"],
  },
  activity: "My activity", all: "All", loading: "Loading",
  noReservations: "No reservations", noBoards: "No boards on loan", noPapers: "No papers yet",
  paperCount: "{n}", newComments: "{n} new comments", myComments: "{n} comments by me",
  help: "Questions and reports", helpLead: "They go to Dojaegyum. The button copies a form and opens the Slack conversation: paste it there and send.",
  helpNoLink: "They go to Dojaegyum. The button copies a form: paste it to Dojaegyum on Slack.",
  reports: [
    { title: "Report a fault of the site", text: "A page does not open, a button does nothing, something looks wrong",
      form: "[Site fault]\nName: {name}\nPage: \nWhat I did: \nWhat happened: " },
    { title: "Ask about rights", text: "Tier, server account, division and generation, sign-in",
      form: "[Rights]\nName: {name}\nTier now: {tier}\nWhat I need: " },
  ],
  button: "Copy the form and open Slack", copyOnly: "Copy the form", open: "Open Slack →", copied: "Copied. Paste it on Slack.", failed: "Not copied. Please copy the text below.",
};

export const meCopy = { ko, en };
