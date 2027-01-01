import type { Locale } from "@/lib/site-data";

// Copy for the Paper screens (/[locale]/papers and /[locale]/server/papers). Plain strings and string templates only, so it
// can cross into the client components. `{n}`-style holes are filled by fill() of lib/reserve-copy.ts.

export const papersCopy = {
  ko: {
    title: "Paper",
    description: "SSC 부원의 논문, 포스터, 보고서",
    kinds: { paper: "논문", poster: "포스터", report: "보고서" },
    states: { draft: "임시 저장", members: "부원만", public: "모두에게 공개", taken_down: "내려짐" },
    slots: { pdf: "PDF", page: "페이지 그림", thumbnail: "작은 그림" },
    register: "Paper 등록",
    newTab: "새 탭에서 열림",
    list: {
      kind: "종류", all: "전체", name: "Paper 목록", count: "댓글 {n}", empty: "등록된 Paper 없음", emptyKind: "등록된 {kind} 없음",
      noThumb: "썸네일 없음", pages: "쪽 이동", pageOf: "{n} / {all}쪽", prev: "이전", next: "다음",
    },
    notYet: "Paper 준비 중. 곧 이 화면에서 공개 예정.",
    dbDown: "Paper 서버 연결 실패. 잠시 후 새로 고침 필요.",
    detail: {
      back: "Paper 목록", info: "Paper 정보", openPdf: "PDF 열기", project: "프로젝트: {name}", background: "연구 배경", picture: "{title} 전체 그림",
      noPicture: "그림 없음", filePending: "파일 준비 중. 올린 뒤 1분쯤 뒤 열림.", owner: "올린 부원", edit: "정보 수정",
      only: {
        draft: "임시 저장 상태. 올린 부원과 운영진만 열람 가능.",
        members: "부원만 보는 Paper. 방문자에게는 보이지 않음.",
        taken_down: "운영진이 내린 Paper. 올린 부원과 운영진만 열람 가능. 이유: {reason}",
      },
    },
    comments: {
      title: "댓글", titleCount: "댓글 {n}", visitor: "댓글은 SSC 부원만 읽기와 쓰기 가능.", signIn: "멤버 로그인", writeAs: "{name} 이름으로 댓글 쓰기", placeholder: "질문이나 의견 입력",
      send: "남기기", reply: "답글 쓰기", replyTo: "{name}에게 답글", cancel: "취소", author: "저자", deleted: "삭제된 댓글", delete: "삭제",
      confirmDelete: "이 댓글 삭제. 되돌리기 불가.", empty: "아직 댓글 없음", closed: "부원에게 공개한 뒤 댓글 작성 가능.", nameless: "부원",
    },
    operator: {
      title: "운영진", takeDown: "내리기", restore: "되돌리기", delete: "삭제", reason: "이유 (필수)", cancel: "취소",
      takeDownNote: "올린 부원과 운영진 외에는 바로 열람 불가. 이유는 올린 부원에게 표시.",
      restoreNote: "임시 저장 상태로 되돌림. 다시 공개하는 것은 올린 부원.",
      deleteNote: "Paper, 파일, 댓글 모두 삭제. 되돌리기 불가.",
    },
    mine: {
      lead: "내가 올린 논문, 포스터, 보고서와 댓글",
      spec: { public: "공개", members: "부원만", draft: "임시 저장", stored: "파일 용량", count: "{n}건" },
      papers: "내 Paper", none: "올린 Paper 없음", untitled: "제목 없음", missing: "남은 항목: {items}", ready: "빠진 항목 없음. 공개 가능.",
      pending: "파일 준비 중. 1분쯤 뒤 열림.", takenDown: "운영진이 내린 Paper. 이유: {reason}",
      edit: "정보 수정", files: "파일 바꾸기", goOn: "이어서 쓰기", delete: "삭제", toMembers: "부원만 보기로 변경", toPublic: "모두에게 공개", publishMembers: "부원에게 공개",
      confirmDelete: "글과 파일, 댓글 모두 삭제. 되돌리기 불가.", cancel: "취소",
      newComments: "새 댓글", newCommentsCount: "새 댓글 {n}", allRead: "모두 읽음", read: "읽음", noNewComments: "새 댓글 없음", moreComments: "가장 최근 {n}개만 표시",
      myComments: "내가 쓴 댓글", noComments: "아직 없음.", openList: "Paper 목록 보기",
      takenDownList: "내려진 Paper", takenDownNone: "내려진 Paper 없음. 내리기는 각 Paper 화면의 운영진 칸에서 가능.", takenDownBy: "올린 부원: {name}",
      menuNote: "새 댓글 {n}", news: "Paper 새 댓글", all: "전체",
    },
    missing: { title: "제목", authors: "저자", happened_on: "날짜", pdf: "PDF 파일", page: "페이지 그림" },
    form: {
      new: "새 Paper 등록", edit: "Paper 수정", files: "파일",
      fields: {
        kind: "종류", title: "제목", title_en: "제목 (영어)", authors: "저자", happened_on: "발표한 날짜", venues: "발표한 곳", venues_en: "발표한 곳 (영어)",
        background: "연구 배경", facts: "사양 표", project: "연결할 프로젝트", visibility: "공개 범위",
      },
      hints: {
        authors: "예: 홍길동 · 김철수", venues: "한 줄에 하나, 3개까지", background: "1,000자까지", facts: "예: 공정, 0.5 μm CMOS. 10개까지",
        pdf: "20 MB까지. PDF 안의 작성자 이름과 메모도 함께 공개되므로 확인 필요.",
        page: "PDF 첫 쪽을 저장한 그림. 화면에 크게 표시. PNG, JPG, WebP 가능.", thumbnail: "목록의 작은 그림은 이 그림의 위쪽에서 자동 생성.",
        public: "로그인하지 않은 방문자도 열람 가능.", needs: "공개에 필요한 항목: 제목, 저자, 발표한 날짜, PDF, 페이지 그림",
      },
      noProject: "없음", factName: "{n}번째 항목 이름", factValue: "{n}번째 항목 값", addFact: "항목 추가", dropFact: "{n}번째 항목 빼기",
      current: "지금 파일: {name} ({size})", chosen: "고른 파일: {name} ({size})", preview: "목록에 보일 그림",
      save: "저장", cancel: "취소", saving: "저장 중", sending: "{file} 올리는 중 {percent}%", preparing: "{file} 확인 중",
      done: { draft: "임시 저장 완료.", members: "부원에게 공개 완료.", public: "모두에게 공개 완료." },
      doneFiles: "올린 파일은 1분쯤 뒤 열림.",
      kept: "입력한 내용은 화면에 그대로 유지.",
      resume: "다시 저장하면 올리다 만 파일을 이어서 올림.",
      savedText: "글은 저장됨.",
    },
    pictures: {
      not_pdf: "PDF 파일이 아님", not_picture: "열 수 없는 그림. PNG, JPG, WebP 파일 필요.", no_webp: "이 브라우저는 그림 변환 불가. Chrome, Edge, Firefox에서 다시 시도 필요.",
    },
    /** What a field may hold, said when the database refuses it. */
    rules: {
      kind: "종류 선택 필요", title: "제목은 200자까지", title_en: "영어 제목은 200자까지", authors: "저자는 300자까지", venues: "발표한 곳은 3개까지, 하나에 150자까지",
      venues_en: "발표한 곳(영어)은 3개까지, 하나에 150자까지", happened_on: "없는 날짜", background: "연구 배경은 1,000자까지",
      facts: "사양 표는 10개까지. 이름 30자, 값 120자까지이고 둘 다 필요", project: "연결할 수 없는 프로젝트",
    } as Record<string, string>,
    results: {
      incomplete: "공개에 필요한 항목 부족: {items}", taken_down: "운영진이 내린 Paper. 되돌리기 전에는 공개 불가.", not_found: "없거나 바꿀 수 없는 항목. 새로 고침 필요.",
      not_draft: "공개한 Paper는 삭제 불가. 임시 저장으로 바꾼 뒤 삭제 가능.", limit_reached: "한도 도달. Paper는 한 사람당 50개, 댓글은 하루 100개까지.",
      too_large: "파일이 너무 큼. {limit}까지 가능.", storage_full: "내 파일 용량 {limit} 초과. 쓰지 않는 Paper 삭제 필요.", storage_queue: "서버가 앞서 올라온 파일을 처리하는 중. 몇 분 뒤 다시 저장 필요.", withdrawn: "운영진이 내린 파일. 다시 올리기 불가.",
      wrong_content: "올리는 중 내용이 바뀜. 다시 저장 필요.", wrong_type: "PDF 또는 WebP가 아닌 파일. 다른 파일 필요.", has_metadata: "그림에 촬영 정보가 남아 있음. 다른 그림 필요.",
      not_wanted: "올리기가 중단됨. 다시 저장 필요.", bad_request: "입력값 확인 필요.", id_conflict: "앞서 보낸 댓글은 이미 등록됨. 고친 글은 다시 누르면 새 댓글로 등록.", reason_required: "이유 입력 필요",
      signed_out: "로그인 만료 또는 권한 없음.", unreachable: "서버 연결 실패. 잠시 후 다시 시도 필요.", db_error: "서버 오류. 운영진에게 문의.", invalid: "입력값 오류",
    } as Record<string, string>,
    signInAgain: "새 탭에서 로그인",
  },
  en: {
    title: "Papers",
    description: "Papers, posters and reports by SSC members",
    kinds: { paper: "Paper", poster: "Poster", report: "Report" },
    states: { draft: "Draft", members: "Members only", public: "Public", taken_down: "Taken down" },
    slots: { pdf: "PDF", page: "Page picture", thumbnail: "Small picture" },
    register: "Add a paper",
    newTab: "opens in a new tab",
    list: {
      kind: "Kind", all: "All", name: "Papers", count: "{n} comments", empty: "No papers yet.", emptyKind: "Nothing of this kind yet.",
      noThumb: "No thumbnail", pages: "Pages", pageOf: "{n} of {all}", prev: "Previous", next: "Next",
    },
    notYet: "This page is being prepared. Papers will appear here soon.",
    dbDown: "The papers could not be loaded. Please try again in a moment.",
    detail: {
      back: "Papers", info: "About this paper", openPdf: "Open PDF", project: "Project: {name}", background: "Background", picture: "The whole of {title}",
      noPicture: "No picture", filePending: "The file is being prepared. It opens about a minute after its upload.", owner: "Added by", edit: "Edit",
      only: {
        draft: "Draft. Only its member and organizers see it.",
        members: "Members only. Visitors do not see it.",
        taken_down: "Taken down by an organizer. Only its member and organizers see it. Reason: {reason}",
      },
    },
    comments: {
      title: "Comments", titleCount: "Comments {n}", visitor: "Only SSC members read and write comments.", signIn: "Member sign-in", writeAs: "Comment as {name}", placeholder: "A question or a thought",
      send: "Post", reply: "Reply", replyTo: "Reply to {name}", cancel: "Cancel", author: "Author", deleted: "Deleted comment", delete: "Delete",
      confirmDelete: "Delete this comment for good.", empty: "No comments yet", closed: "Comments open once members can see the paper.", nameless: "Member",
    },
    operator: {
      title: "Organizers", takeDown: "Take down", restore: "Restore", delete: "Delete", reason: "Reason (required)", cancel: "Cancel",
      takeDownNote: "Nobody but its member and organizers will see it from now on. Its member reads the reason.",
      restoreNote: "It becomes a draft again. Its member publishes it.",
      deleteNote: "The paper, its files and comments go for good.",
    },
    mine: {
      lead: "Your papers, posters and reports, and the comments on them",
      spec: { public: "Public", members: "Members only", draft: "Drafts", stored: "Files", count: "{n}" },
      papers: "My papers", none: "You have not added a paper yet.", untitled: "Untitled", missing: "Still missing: {items}", ready: "Nothing is missing. It can be published.",
      pending: "The file is being prepared. It opens in about a minute.", takenDown: "Taken down by an organizer. Reason: {reason}",
      edit: "Edit", files: "Replace files", goOn: "Continue", delete: "Delete", toMembers: "Show to members only", toPublic: "Make public", publishMembers: "Show to members",
      confirmDelete: "The text, the files and the comments go for good.", cancel: "Cancel",
      newComments: "New comments", newCommentsCount: "New comments {n}", allRead: "Mark all read", read: "Mark read", noNewComments: "No new comments", moreComments: "Only the latest {n} are shown.",
      myComments: "My comments", noComments: "None yet.", openList: "Open the papers",
      takenDownList: "Taken down", takenDownNone: "Nothing is taken down. You take a paper down on its own page.", takenDownBy: "Added by {name}",
      menuNote: "{n} new", news: "New comments on papers", all: "All",
    },
    missing: { title: "title", authors: "authors", happened_on: "date", pdf: "PDF file", page: "page picture" },
    form: {
      new: "Add a paper", edit: "Edit the paper", files: "Files",
      fields: {
        kind: "Kind", title: "Title", title_en: "Title in English", authors: "Authors", happened_on: "Date", venues: "Shown at", venues_en: "Shown at, in English",
        background: "Background", facts: "Facts", project: "Project", visibility: "Who sees it",
      },
      hints: {
        authors: "For example: Hong Gildong · Kim Cheolsu", venues: "One in a line, up to 3", background: "Up to 1,000 characters", facts: "For example: Process, 0.5 μm CMOS. Up to 10",
        pdf: "Up to 20 MB. The author names and notes inside the PDF are published with it.",
        page: "A picture of the first page of the PDF, shown large. PNG, JPG or WebP.", thumbnail: "The small picture of the list is cut from its top.",
        public: "Visitors without an account see it too.", needs: "Needed for publishing: title, authors, date, PDF and page picture",
      },
      noProject: "None", factName: "Name of fact {n}", factValue: "Value of fact {n}", addFact: "Add a fact", dropFact: "Remove fact {n}",
      current: "Now: {name} ({size})", chosen: "Chosen: {name} ({size})", preview: "As it looks in the list",
      save: "Save", cancel: "Cancel", saving: "Saving", sending: "Sending {file}, {percent}%", preparing: "Checking {file}",
      done: { draft: "Saved as a draft.", members: "Members can see it now.", public: "It is public now." },
      doneFiles: "New files open in about a minute.",
      kept: "What you typed is still here.",
      resume: "Save again to go on with the file that was being sent.",
      savedText: "The text is saved.",
    },
    pictures: {
      not_pdf: "This is not a PDF.", not_picture: "This picture cannot be opened. Use a PNG, JPG or WebP file.", no_webp: "This browser cannot convert pictures. Please use Chrome, Edge or Firefox.",
    },
    rules: {
      kind: "Choose a kind.", title: "A title has up to 200 characters.", title_en: "The English title has up to 200 characters.", authors: "Authors have up to 300 characters.",
      venues: "Up to 3 places with 150 characters each.", venues_en: "Up to 3 places in English with 150 characters each.", happened_on: "There is no such date.", background: "The background has up to 1,000 characters.",
      facts: "Up to 10 facts. Each needs a name of up to 30 and a value of up to 120 characters.", project: "This project cannot be linked.",
    } as Record<string, string>,
    results: {
      incomplete: "Missing for publishing: {items}", taken_down: "An organizer took this paper down. It cannot be published until it is restored.", not_found: "It is gone or not yours to change. Please reload the page.",
      not_draft: "A published paper cannot be deleted. Make it a draft first.", limit_reached: "You reached the limit: 50 papers for a member, 100 comments a day.",
      too_large: "The file is too large. The limit is {limit}.", storage_full: "Your files would take more than {limit}. Delete a paper you do not need.", storage_queue: "The server is still working on earlier uploads. Save again in a few minutes.", withdrawn: "An organizer withdrew this file. It cannot come back.",
      wrong_content: "The file changed on its way. Please save again.", wrong_type: "This is neither a PDF nor a WebP picture.", has_metadata: "The picture still holds camera data. Please use another one.",
      not_wanted: "The upload stopped. Please save again.", bad_request: "Please check what you typed.", id_conflict: "What you sent before is already posted. Press again to post this text as a new comment.", reason_required: "Please give a reason.",
      signed_out: "Your session ran out, or you may not do this.", unreachable: "The server did not answer. Please try again in a moment.", db_error: "The database reported an error. Please tell an organizer.", invalid: "Invalid input.",
    } as Record<string, string>,
    signInAgain: "Sign in in a new tab",
  },
} satisfies Record<Locale, unknown>;

export type PapersCopy = (typeof papersCopy)[Locale];

/** The projects of ours that a paper can name, with their pages. ssc-db keeps the short name and does not know the project. */
export const paperProjects: { slug: string; name: Record<Locale, string>; href: string }[] = [
  { slug: "mychip-2026-fall", name: { ko: "MyChip 2026 2학기", en: "MyChip, Fall 2026" }, href: "/programs/chip-design/mychip-2026-fall" },
  { slug: "ptile", name: { ko: "SNU P-Tile v0", en: "SNU P-Tile v0" }, href: "/programs/chip-design" },
  { slug: "process-device", name: { ko: "공정·소자 프로젝트", en: "Process & Device Project" }, href: "/programs/process-device" },
];
