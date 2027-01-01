// "다음 학기 목표" on the landing. `isSet: false` is drawn with a dashed line: planned, not decided yet.
// An empty `goals` takes the section off the page.
type Text = { ko: string; en: string };
export type Goal = { when: Text; what: Text; note: Text; isSet: boolean };

export const plan: { term: Text; lead: Text; goals: Goal[] } = {
  term: { ko: "2027년 1학기", en: "Spring 2027" },
  lead: { ko: "설계한 칩을 받아 직접 측정하고, 공정·소자까지 넓힙니다.", en: "We receive the chips we designed, measure them ourselves, and go further into process and devices." },
  goals: [
    {
      when: { ko: "상반기", en: "First half" }, isSet: true,
      what: { ko: "MyChip 실물 칩 측정", en: "Measuring the MyChip chips" },
      note: { ko: "칩을 받으면 FPGA 보드에 연결해 시험합니다", en: "Once the chips arrive, we connect them to an FPGA board and test them" },
    },
    {
      when: { ko: "2027년", en: "2027" }, isSet: true,
      what: { ko: "공정·소자 프로젝트 본격 시작", en: "The process and device project starts in earnest" },
      note: { ko: "TCAD 기반 소자 분석", en: "Device analysis with TCAD" },
    },
    {
      when: { ko: "1. 13–15", en: "Jan 13–15" }, isSet: false,
      what: { ko: "POLARIS SIF 2027 본선", en: "POLARIS SIF 2027 finals" },
      note: { ko: "1월 7일 본선 진출팀 발표 뒤에 정해집니다", en: "Decided after the finalists are announced on January 7" },
    },
  ],
};
