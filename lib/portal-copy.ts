import { isOwnerOrAbove } from "@/lib/member-roles.mjs";
import type { Locale } from "@/lib/site-data";

export const portalCopy = {
  ko: {
    kicker: "SERVER PORTAL",
    title: "멤버 페이지",
    menu: {
      name: "멤버 메뉴", home: "홈", reserve: "TCAD 예약", boards: "FPGA 보드", library: "자료", records: "활동 기록", papers: "Paper", guides: "안내서",
      me: "마이페이지", clubHome: "멤버 홈", myPapers: "내 Paper", groups: { reserve: "예약", club: "회원 활동" },
      operators: "운영진", members: "회원 관리", control: "컨트롤 모듈", nameless: "부원", count: "{n}건",
    },
    lead: "SSC 부원 전용 공간. 서버 계정 확인 및 TCAD PC 프로그램 자리·메모리 예약.",
    signInBody: "Slack 프로필 이메일과 같은 Google 계정으로 로그인. 학교 이메일이면 학교 Google 계정 선택.",
    signIn: "Google 계정으로 로그인",
    signInNote: "가입 화면 없음. Slack 입장 후 운영진이 등록.",
    signInSoon: "로그인 준비 중. 서버 계정은 Slack에서 운영진에게 문의.",
    signOut: "로그아웃",
    dbError: (code: string) => `서버 오류 (${code}). 운영진에게 문의.`,
    home: {
      today: "오늘 {machine}", next: "다음 예약", now: "지금 {t}", all: "전체", loading: "불러오는 중", generation: "{n}기", returnBy: "{m}월 {d}일까지 반납", pickUpOn: "{m}월 {d}일 수령",
    },
    guide: { counted: "{n}개", edited: "고친 날", contents: "목차", enlarge: "크게 보기", copy: "복사", copied: "복사됨", copyFailed: "복사 실패" },
    account: "서버 계정",
    pending: "배정 대기",
    noAccount: "서버 계정 배정 후 예약 가능. 운영진에게 Slack으로 문의.",
    role: { member: "부원", owner: "owner", admin: "admin", superadmin: "superadmin" } as Record<string, string>,
    stats: { total: "전체", active: "활성", pending: "계정 대기", operators: "운영진" },
    helpItems: [
      "동아리 PC와 노트북에 접속하는 방법은 Slack의 SSCAgent에게 DM으로 질문.",
      "계정·로그인 문제는 운영진에게 Slack으로 문의.",
    ],
    login: {
      not_registered: "등록된 부원 아님. Slack 프로필 이메일과 같은 Google 계정 확인 후 운영진에게 문의.",
      inactive: "비활성화된 계정. 운영진에게 문의.",
      account_mismatch: "이미 다른 Google 계정에 연결된 이메일. 처음 로그인한 계정 사용 또는 운영진에게 문의.",
      email_unverified: "Google 이메일 미인증 계정.",
      no_email: "Google 계정 이메일 미수신.",
      expired: "로그인 시간 만료. 재시도 필요.",
      cancelled: "로그인 취소.",
      failed: "로그인 실패. 재시도 필요.",
      unavailable: "서버 연결 실패. 잠시 후 재시도.",
      db_error: "서버 오류로 로그인 실패. 운영진에게 문의.",
    } as Record<string, string>,
    adminTitle: "회원 관리",
    adminLead: "부원 단계·서버 계정·분과·기수·활성 여부 관리.",
    adminNote: "새 부원은 Slack 입장 알림의 [등록] 버튼으로 등록. 본인보다 낮은 단계의 부원만 수정 가능. 빈 칸 저장 시 해당 항목 비움.",
    myRole: "내 단계",
    filterBy: "회원 상태",
    back: "멤버 페이지로 돌아가기",
    search: "이름·이메일·계정·분과 검색",
    filters: { all: "전체", active: "활성", pending: "계정 대기", operators: "운영진", inactive: "비활성" },
    columns: { member: "회원", role: "단계", account: "서버 계정", division: "분과", generation: "기수", active: "활성", google: "Google", save: "" },
    roles: { member: "부원", owner: "owner", admin: "admin", superadmin: "superadmin" },
    divisionPlaceholder: "예: Digital",
    generationPlaceholder: "기수",
    readOnly: "수정 불가",
    save: "저장",
    ends: {
      reservations: "진행 중인 TCAD 예약 바로 종료. 예정된 TCAD 예약 모두 취소.",
      login: "바로 로그아웃. 아직 받지 않은 보드 예약 취소.",
      forGood: "되돌리기 불가. 저장 뒤에 다시 고쳐도 예약은 돌아오지 않음.",
      save: "종료하고 저장",
      close: "취소",
    },
    linked: "연결됨",
    notLinked: "로그인 전",
    inactiveBadge: "비활성",
    empty: "등록된 회원 없음",
    noMatch: "조건에 맞는 회원 없음",
    result: {
      updated: "저장 완료",
      unchanged: "변경 사항 없음",
      not_found: "회원 없음",
      account_taken: "다른 회원이 사용 중인 서버 계정",
      last_operator: "활성 superadmin 최소 1명 유지 필요",
      forbidden: "본인보다 낮은 단계만 수정 가능",
      invalid: "입력값 오류",
      invalid_account: "서버 계정은 ssc01부터 ssc30까지만 가능",
      invalid_division: "분과는 50자 이내 입력",
      invalid_generation: "기수는 1~99 사이 정수만 가능",
      unavailable: "서버 연결 실패. 잠시 후 재시도.",
      db_error: "서버 오류로 저장 실패. 운영진에게 문의.",
    } as Record<string, string>,
  },
  en: {
    kicker: "SERVER PORTAL",
    title: "Member page",
    menu: {
      name: "Member menu", home: "Home", reserve: "TCAD", boards: "FPGA boards", library: "Library", records: "Records", papers: "Papers", guides: "Guide",
      me: "My page", clubHome: "Member home", myPapers: "My papers", groups: { reserve: "Reserve", club: "My SSC" },
      operators: "Operators", members: "Members", control: "Control module", nameless: "Member", count: "{n}",
    },
    lead: "For SSC members. Check your server account and reserve program seats and memory on the TCAD PC.",
    signInBody: "Use the Google account of the email in your Slack profile.",
    signIn: "Sign in with Google",
    signInNote: "There is no sign-up. Organizers register you once you join Slack.",
    signInSoon: "Sign-in is coming soon. Ask the organizers on Slack about your server account.",
    signOut: "Sign out",
    dbError: (code: string) => `The club database reported an error (${code}). Please tell an organizer.`,
    home: {
      today: "{machine} today", next: "Next reservation", now: "now {t}", all: "All", loading: "Loading", generation: "{n}", returnBy: "Return by {m}/{d}", pickUpOn: "Pick up on {m}/{d}",
    },
    guide: { counted: "{n}", edited: "Updated", contents: "Contents", enlarge: "Enlarge", copy: "Copy", copied: "Copied", copyFailed: "Not copied" },
    account: "Server account",
    pending: "Pending",
    noAccount: "You can reserve once a server account is assigned. Ask an organizer on Slack if you need one.",
    role: { member: "Member", owner: "Owner", admin: "Admin", superadmin: "Superadmin" } as Record<string, string>,
    stats: { total: "Total", active: "Active", pending: "No account", operators: "Organizers" },
    helpItems: [
      "See the Slack announcements and club guides for how to connect to the servers.",
      "For account or sign-in problems, message an organizer on Slack.",
    ],
    login: {
      not_registered: "This account is not a registered member. Use the Google account of your Slack profile email, or ask an organizer.",
      inactive: "This account is deactivated. Please ask an organizer.",
      account_mismatch: "This email is already linked to another Google account. Use the account you first signed in with, or ask an organizer.",
      email_unverified: "Google has not verified this account's email.",
      no_email: "Google did not share an email address.",
      expired: "Sign-in timed out. Please try again.",
      cancelled: "Sign-in was cancelled.",
      failed: "Sign-in failed. Please try again.",
      unavailable: "The member database is temporarily unavailable. Please try again in a moment.",
      db_error: "Sign-in failed because the database reported an error. Please tell an organizer.",
    } as Record<string, string>,
    adminTitle: "Members",
    adminLead: "Member tiers, server accounts, divisions, generations and access.",
    adminNote: "New members join via the Slack [Register] button. You can edit members strictly below your tier. A blank clears a field.",
    myRole: "My tier",
    filterBy: "Members by state",
    back: "Back to the member page",
    search: "Search name, email, account or division",
    filters: { all: "All", active: "Active", pending: "No account", operators: "Organizers", inactive: "Inactive" },
    columns: { member: "Member", role: "Tier", account: "Account", division: "Division", generation: "Gen", active: "Active", google: "Google", save: "" },
    roles: { member: "Member", owner: "Owner", admin: "Admin", superadmin: "Superadmin" },
    divisionPlaceholder: "e.g. Digital",
    generationPlaceholder: "Gen",
    readOnly: "View only",
    save: "Save",
    ends: {
      reservations: "The running TCAD reservation ends at once, and all later ones are cancelled.",
      login: "The member is signed out, and reservations of boards not picked up yet are cancelled.",
      forGood: "This cannot be undone. Changing the member back does not bring the reservations back.",
      save: "End them and save",
      close: "Cancel",
    },
    linked: "Linked",
    notLinked: "Not yet",
    inactiveBadge: "Inactive",
    empty: "No members yet.",
    noMatch: "No members match.",
    result: {
      updated: "Saved.",
      unchanged: "Nothing changed.",
      not_found: "Member not found.",
      account_taken: "That server account belongs to another member.",
      last_operator: "At least one active superadmin must remain.",
      forbidden: "You can only edit tiers below your own.",
      invalid: "Invalid input.",
      invalid_account: "Server accounts go from ssc01 to ssc30.",
      invalid_division: "Division must be 50 characters or fewer.",
      invalid_generation: "Generation must be a whole number from 1 to 99.",
      unavailable: "The member database is temporarily unavailable. Please try again in a moment.",
      db_error: "Nothing was saved because the database reported an error. Please tell an organizer.",
    } as Record<string, string>,
  },
} satisfies Record<Locale, unknown>;

export type PortalCopy = (typeof portalCopy)[Locale];
export type AdminCopy = Omit<PortalCopy, "hello" | "dbError" | "menu">;

/** Why a page has no data: the database reported the error `code`, or no answer came and `away` says so. */
export const dbProblem = (locale: Locale, code: string | null | undefined, away: string) =>
  code ? portalCopy[locale].dbError(code) : away;

/** The copy without functions, for client components (functions cannot cross the server/client boundary). The words of the menu hold one too. */
export function plainCopy(copy: PortalCopy): AdminCopy {
  return Object.fromEntries(Object.entries(copy).filter(([name, value]) => name !== "menu" && typeof value !== "function")) as AdminCopy;
}

/** Counts for the organizer card and the member screen. */
export function memberStats(members: { active: boolean; role: string; linux_account: string | null }[]) {
  return {
    total: members.length,
    active: members.filter((m) => m.active).length,
    pending: members.filter((m) => m.active && !m.linux_account).length,
    operators: members.filter((m) => m.active && isOwnerOrAbove(m.role)).length,
  };
}
