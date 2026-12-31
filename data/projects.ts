// MyChip chip-design project (2026 fall), shown at /[locale]/programs/chip-design/mychip-2026-fall.
//
// Every number below comes from a team repository under the SNU-SSC-Lab organisation; `source` names the file
// (repository@ref:path). Sources and members are kept for the officers and never rendered: only server components
// import this file (projects-page.tsx, project-list-page.tsx), and the fields they print are all that reaches the browser.
//
// Rules this file keeps (see the PR that added it):
// - no real names, GitHub ids, e-mails or student numbers; `members` stays empty until consent is on record
// - no top-cell names (not decided yet), no process-kit / cell-library / rule details, no repository links
// - a value is a design-stage result (simulation, synthesis, verification tool), never a silicon measurement
// - the stage is the last step with a real report or release behind it, not a README template line. One exception:
//   Match4's DRC/LVS stands on the club's confirmation (SUBMISSION_SOURCE) until team 2 hands in its two reports,
//   so it has no metric and no number of violations
//
// Written in Korean first; the English says the same thing.

export type Text = { ko: string; en: string };

export type Metric = {
  label: Text;
  value: Text;
  /** what kind of number this is, shown next to it: simulation corner, tool, or "target" */
  note: Text;
  /** repository@ref:path of the report the value was read from (not rendered) */
  source: string;
};

export type Track = "v-core" | "p-core";

export type Project = {
  id: string;
  track: Track;
  /** "Census8", "BGR", … shown after the track name */
  code: string;
  title_ko: string;
  title_en: string;
  /** two or three sentences a non-major can follow */
  intro_ko: string;
  intro_en: string;
  /** index into the track's steps (STEPS below) of the last step with evidence, how to say it, and its result in a word */
  stage: { step: number; label: Text; result: Text };
  metrics: Metric[];
  /** public/images/projects/<id>.svg and <id>-en.svg: what the drawing shows, in words, and what it was drawn from.
   *  `basis` is printed under it; `source` names the files (not rendered). */
  diagram: { alt: Text; basis: Text; source: string };
  /** two chips of one specification stand side by side: what tells this one from the other. `flow` is one word per step */
  pair?: { name: string; structure: Text; flow: Text[]; source: string };
  /** hidden: names stay out until each member's consent to publication is on record */
  members: string[];
  memberCount: number;
};

export const STEPS: Record<Track, Text[]> = {
  "v-core": [
    { ko: "RTL", en: "RTL" },
    { ko: "합성", en: "Synthesis" },
    { ko: "배치배선", en: "Place & route" },
    { ko: "DRC/LVS", en: "DRC/LVS" },
  ],
  "p-core": [
    { ko: "회로 설계", en: "Circuit" },
    { ko: "레이아웃", en: "Layout" },
    { ko: "DRC/LVS", en: "DRC/LVS" },
  ],
};

// The submission status, the same for all six chips. This is the only place to change it.
export const SUBMISSION_STATUS: Text = { ko: "모아팹 심사 통과", en: "Passed the MPW (MoaFab) review" };
/** Where that status comes from: the club's own word, not a document in a repository. The day of the pass is not known. */
export const SUBMISSION_SOURCE: Text = { ko: "동아리 확인, 2027-01-01", en: "confirmed by the club, 2027-01-01" };

const same = (s: string): Text => ({ ko: s, en: s });

// Team 2's physical-design numbers are on its backend branch, NOT merged into main yet (checked 2026-12-21).
// When team 2 merges it, change only this ref to "circuit-team-02@main"; the paths under src/backend/ stay the same.
const T2_REF = "circuit-team-02@backend/t2-pre-signoff-20261121-03f7425"; // backend 브랜치, main 미병합
const SYNTH_TT: Text = { ko: "합성 결과 · TT corner", en: "Synthesis · TT corner" };
const FUNC_SIM: Text = { ko: "기능 시뮬레이션", en: "Functional simulation" };
const SIGNOFF: Text = { ko: "검증 도구 결과 · 칩 전체", en: "Verification tool · whole chip" };

// 3-A and 3-B are one entry on the page, so they share the text and `pair` holds what is different.
const TERNARY_INTRO = {
  ko: "부호 있는 8비트 입력 여덟 개에 −1·0·+1 가운데 하나인 가중치를 하나씩 곱해 모두 더하고, 12비트 결과를 돌려줍니다. 곱셈기 없이 '더하기·빼기·건너뛰기'만으로 계산하므로, 작은 칩에서도 영상 신경망의 연산 블록을 만들 수 있습니다. 같은 사양을 두 팀이 따로 구현했고, 두 칩 모두 같은 정답 모델과 비트 단위로 맞춰 서로 바꿔 끼워도 같은 결과를 내도록 했습니다.",
  en: "It multiplies eight signed 8-bit inputs by weights that are each −1, 0 or +1, adds them up and returns a 12-bit result. With no multiplier, only add, subtract or skip, a small chip can still hold a building block of an image neural network. Two teams built the same specification separately; both chips match the same reference model bit for bit, so either one gives the same result.",
};
const done: Text = { ko: "완료", en: "Done" };

export const projects: Project[] = [
  {
    id: "census8",
    track: "v-core",
    code: "Census8",
    title_ko: "3×3 Census 특징 추출",
    title_en: "3×3 Census feature extraction",
    intro_ko: "영상의 3×3 픽셀 조각(9바이트)을 받아, 가운데 픽셀을 둘러싼 여덟 픽셀이 중심보다 어두우면 1, 아니면 0을 한 비트씩 적어 1바이트로 돌려줍니다. 밝기 값이 아니라 '어둡다·밝다'만 남기므로 조명이 바뀌어도 모양을 안정적으로 비교할 수 있어, 깊이 추정 같은 영상 처리의 첫 단계로 쓰입니다.",
    intro_en: "It takes a 3×3 patch of an image (9 bytes) and writes one bit per neighbour, 1 if that pixel is darker than the centre and 0 if not, returning a single byte. Keeping only darker-or-not instead of brightness makes shapes comparable even when the lighting changes, which is why it is a first step in image processing such as depth estimation.",
    stage: { step: 3, label: { ko: "DRC/LVS 통과 · 칩 전체", en: "DRC/LVS passed · whole chip" }, result: { ko: "통과", en: "Passed" } },
    metrics: [
      {
        label: { ko: "셀 면적", en: "Cell area" },
        value: same("199,411 µm²"),
        note: SYNTH_TT,
        source: "circuit-team-01@main:mychip/1-synth/reports/area.rpt (Cell-Area 199411.202)",
      },
      {
        label: { ko: "셀 · 플립플롭", en: "Cells · flip-flops" },
        value: { ko: "272개 · 52개", en: "272 · 52" },
        note: SYNTH_TT,
        source: "circuit-team-01@main:mychip/1-synth/reports/qor.rpt (Leaf 272, Sequential 52)",
      },
      {
        label: { ko: "시험 통과", en: "Tests passed" },
        value: { ko: "1,326개 작업 · 불일치 0", en: "1,326 jobs · 0 mismatches" },
        note: FUNC_SIM,
        source: "circuit-team-01@main:mychip/1-synth/README.md (RTL·v2 gate 8 suites, 1,326 completed + 25 reset-cancelled, 0 mismatches)",
      },
      {
        label: { ko: "DRC · LVS", en: "DRC · LVS" },
        value: { ko: "위반 0건 · 일치", en: "0 violations · match" },
        note: SIGNOFF,
        source: "circuit-team-01@main:mychip/3-signoff/drc.rpt, lvs.rpt, README.md (209 rulechecks 0 results; LVS CORRECT)",
      },
    ],
    diagram: {
      alt: { ko: "입력 니블을 바이트로 모은 뒤, 첫 바이트는 중심 픽셀 레지스터에 두고, 이어지는 이웃 8바이트를 8비트 비교기 하나로 차례로 비교해 결과 비트를 특징 레지스터에 한 비트씩 밀어 넣고, 완성된 1바이트를 니블 두 개로 내보낸다.", en: "Input nibbles are assembled into bytes; the first byte is held as the centre pixel, the next eight neighbours go one at a time through a single 8-bit comparator, each result bit is shifted into the feature register, and the finished byte leaves as two nibbles." },
      basis: { ko: "팀 RTL의 모듈 구조를 기준으로 그린 블록도", en: "Block diagram drawn from the team's RTL module structure" },
      source: "circuit-team-01@main:src/projects/census8/rtl/ (v_census8_top.v, census8/census8_core.v, cmp_lt8.v, nibble_rx.v, nibble_tx.v)",
    },
    members: [],
    memberCount: 3,
  },
  {
    id: "match4",
    track: "v-core",
    code: "Match4",
    title_ko: "해밍 거리와 4후보 최소비용 선택",
    title_en: "Hamming distance and 4-candidate minimum-cost selection",
    intro_ko: "기준값 하나와 후보 네 개(각 8비트)를 받아 서로 다른 비트 수(해밍 거리)를 세고, 가장 적게 다른 후보의 번호와 그 거리를 1바이트로 돌려줍니다. 가장 가까운 후보가 둘 이상이면 동률 표시를 함께 냅니다. Census 칩이 만든 특징끼리 비교해 '어느 쪽이 같은 지점인가'를 고르는 단계에 해당합니다.",
    intro_en: "It takes one reference and four candidates (8 bits each), counts how many bits differ (the Hamming distance) and returns, in one byte, the number of the closest candidate and its distance. When two or more candidates tie, it says so. This is the step that compares Census features to decide which candidate is the same point.",
    stage: { step: 3, label: { ko: "DRC/LVS 통과", en: "DRC/LVS passed" }, result: { ko: "통과", en: "Passed" } },   // SUBMISSION_SOURCE; no report yet
    metrics: [
      {
        label: { ko: "셀 면적", en: "Cell area" },
        value: same("184,205 µm²"),
        note: SYNTH_TT,
        source: `${T2_REF}:src/backend/docs/RUN_20261121_KO.md (Liberty area 184,204.8 µm²)`,
      },
      {
        // README_RTL.md §7 says 67 flip-flops: a generic-gate synthesis of the RTL before the reset fix (PR #3).
        // The physical design was built from the reset-fixed RTL, whose synthesis has 65 (RUN_20261121_KO.md,
        // and RC1H_REVIEW_KO.md: "원래 65개 FF"). The page uses the synthesis the layout was built from.
        // Both files are on team 2's backend branch, not merged into main yet (see T2_REF).
        label: { ko: "셀 · 플립플롭", en: "Cells · flip-flops" },
        value: { ko: "299개 · 65개", en: "299 · 65" },
        note: SYNTH_TT,
        source: `${T2_REF}:src/backend/docs/RUN_20261121_KO.md (표준셀 299개, FF 65개)`,
      },
      {
        label: { ko: "시험 통과", en: "Tests passed" },
        value: { ko: "83,133개 패킷", en: "83,133 packets" },
        note: FUNC_SIM,
        source: `${T2_REF}:src/backend/docs/RC1H_REVIEW_KO.md (외부 핀: 디지털 패킷 83,133개, reset 165회 통과)`,
      },
    ],
    diagram: {
      alt: { ko: "기준값 L을 레지스터에 두고, 후보 R0–R3이 하나씩 들어올 때마다 L과 XOR해 다른 비트를 표시하고, 8클록 동안 1비트씩 세어 거리를 구한 뒤, 지금까지의 최솟값과 비교해 번호와 동률 여부를 기록하고, 네 후보가 끝나면 결과 1바이트를 내보낸다.", en: "The reference L is held in a register; each candidate R0–R3 is XORed with L to mark differing bits, the bits are counted one per clock over 8 clocks, the distance is compared with the best so far to record its number and any tie, and after four candidates one result byte goes out." },
      basis: { ko: "팀 RTL의 모듈 구조를 기준으로 그린 블록도", en: "Block diagram drawn from the team's RTL module structure" },
      source: `${T2_REF}:src/rtl/t2_top.v, src/rtl/t2_hamming_core.v`,
    },
    members: [],
    memberCount: 3,
  },
  {
    id: "ternary8-a",
    track: "v-core",
    code: "Ternary8 (3-A)",
    title_ko: "8항 삼진 가중치 내적",
    title_en: "8-term ternary-weight dot product",
    intro_ko: TERNARY_INTRO.ko,
    intro_en: TERNARY_INTRO.en,
    stage: { step: 3, label: { ko: "DRC/LVS 통과 · 칩 전체", en: "DRC/LVS passed · whole chip" }, result: { ko: "통과", en: "Passed" } },
    metrics: [
      {
        // The layout was built from the Yosys 0.33 netlist (chip-openflow17b README: "논리 437셀"); the Genus run
        // in synth-20261128 (325 cells, 64 flops) is a cross-check, not the netlist that was placed.
        label: { ko: "셀 · 플립플롭", en: "Cells · flip-flops" },
        value: { ko: "437개 · 66개", en: "437 · 66" },
        note: SYNTH_TT,
        source: "circuit-team-05@main:verification/reliability/golden/synth-20261128/README.md (RTL ↔ Yosys CI형 0.33: 437셀, flop 66); chip-openflow17b-20261129/README.md",
      },
      {
        label: { ko: "시험 통과", en: "Tests passed" },
        value: { ko: "42,907개 작업", en: "42,907 jobs" },
        note: FUNC_SIM,
        source: "circuit-team-05@main:verification/reliability/golden/synth-20261128/README.md (6개 시험, 각 42,907작업 통과)",
      },
      {
        label: { ko: "DRC · LVS", en: "DRC · LVS" },
        value: { ko: "위반 0건 · 일치", en: "0 violations · match" },
        note: SIGNOFF,
        source: "circuit-team-05@main:verification/reliability/golden/chip-openflow17b-20261129/README.md (Calibre DRC 0, ANT 0, LVS CORRECT for the 28-pin chip)",
      },
    ],
    diagram: {
      alt: { ko: "가중치 두 바이트는 가중치 레지스터에 들어가 2비트씩 밀려 나오고, 삼진 디코더가 0·+1·−1·불법을 판별한다. 입력 a0–a7은 항 선택기에서 0, +a, −a 가운데 하나가 되어 12비트 덧셈기와 누산 레지스터로 더해지고, 결과와 불법 코드 플래그를 결과 송신기가 니블 네 개로 내보낸다. 제어기가 10바이트의 순서를 센다.", en: "The two weight bytes enter a weight register that shifts out 2 bits per term; a ternary decoder tells 0, +1, −1 or illegal. Each input a0–a7 becomes 0, +a or −a in the term selector, is summed by a 12-bit adder into the accumulator, and the result with the illegal-code flag leaves as four nibbles. A controller counts the 10 bytes." },
      basis: { ko: "팀 RTL의 모듈 구조를 기준으로 그린 블록도", en: "Block diagram drawn from the team's RTL module structure" },
      source: "circuit-team-05@main:src/ (nibble_rx, weight_shift_reg, ternary_decoder, ternary_term, adder12, accumulator_reg, illegal_flag_reg, dot8_controller, result_tx)",
    },
    pair: {
      name: "3-A",
      structure: { ko: "덧셈기와 누산 레지스터를 나눔", en: "Adder and accumulator kept apart" },
      flow: [{ ko: "모듈 10개", en: "10 modules" }, same("Yosys"), same("OpenROAD"), same("Calibre")],
      source: "circuit-team-05@main:src/ (10 files), docs/verification/rtl-to-gds-guide.md, chip-openflow17b-20261129/README.md (a public repository)",
    },
    members: [],
    memberCount: 3,
  },
  {
    id: "ternary8-b",
    track: "v-core",
    code: "Ternary8 (3-B)",
    title_ko: "8항 삼진 가중치 내적",
    title_en: "8-term ternary-weight dot product",
    intro_ko: TERNARY_INTRO.ko,
    intro_en: TERNARY_INTRO.en,
    stage: { step: 3, label: { ko: "DRC/LVS 통과 · 칩 전체 시제품", en: "DRC/LVS passed · whole-chip prototype" }, result: { ko: "통과", en: "Passed" } },
    metrics: [
      {
        label: { ko: "셀 면적", en: "Cell area" },
        value: same("195,034 µm²"),
        note: SYNTH_TT,
        source: "circuit-team-03@main:docs/SYNTHESIS_HANDOFF.md (Area 195,033.596 μm²; 307 cells; 68 DFF)",
      },
      {
        label: { ko: "셀 · 플립플롭", en: "Cells · flip-flops" },
        value: { ko: "307개 · 68개", en: "307 · 68" },
        note: SYNTH_TT,
        source: "circuit-team-03@main:docs/SYNTHESIS_HANDOFF.md; docs/PHYSICAL_IMPLEMENTATION.md (합성 307 + CTS 8)",
      },
      {
        label: { ko: "시험 통과", en: "Tests passed" },
        value: { ko: "24,779개 작업 · 오류 0", en: "24,779 jobs · 0 errors" },
        note: FUNC_SIM,
        source: "circuit-team-03@main:docs/PHYSICAL_IMPLEMENTATION.md (RTL Xcelium, gate-level 24,779 jobs, 0 errors)",
      },
      {
        label: { ko: "DRC · LVS", en: "DRC · LVS" },
        value: { ko: "위반 0건 · 일치", en: "0 violations · match" },
        note: SIGNOFF,
        source: "circuit-team-03@ternary8-chiptop-gds-v1:mychip/4-chiptop/RELEASE_GDS_v1.md, drc.rpt, lvs.rpt (DRC 0, antenna 0, LVS CORRECT)",
      },
    ],
    diagram: {
      alt: { ko: "니블 수신기가 바이트와 그 순서 번호를 내적 코어에 넘긴다. 코어 안에서 가중치 레지스터가 항마다 가중치를 내고, 항 선택기가 입력을 12비트로 늘려 0, +a, −a 가운데 하나를 고르고, 12비트 누산기가 더해 간다. 결과는 불법 코드 플래그와 함께 니블 네 개로 나간다.", en: "The nibble receiver hands each byte and its position to the dot-product core. Inside, the weight register gives each term its weight, the term selector widens the input to 12 bits and picks 0, +a or −a, and a 12-bit accumulator sums them. The result leaves as four nibbles with the illegal-code flag." },
      basis: { ko: "팀 RTL의 모듈 구조를 기준으로 그린 블록도", en: "Block diagram drawn from the team's RTL module structure" },
      source: "circuit-team-03@main:src/rtl/v_ternary8_top.v (t8_nibble_rx, dot8_core, ternary_term, t8_nibble_tx)",
    },
    pair: {
      name: "3-B",
      structure: { ko: "내적 코어 하나에 모음", en: "All in one dot-product core" },
      // its tools are named in a private repository only: ask team 3 before writing them here
      flow: [{ ko: "모듈 5개", en: "5 modules" }, done, done, { ko: "통과", en: "Passed" }],
      source: "circuit-team-03@main:src/rtl/v_ternary8_top.v (top, t8_nibble_rx, dot8_core, ternary_term, t8_nibble_tx)",
    },
    members: [],
    memberCount: 3,
  },
  {
    id: "bgr",
    track: "p-core",
    code: "BGR",
    title_ko: "1차 온도보상 기준전압 + 기동 회로",
    title_en: "First-order temperature-compensated reference with start-up",
    intro_ko: "트랜지스터에 걸리는 전압은 온도가 오르면 줄어들고, 두 트랜지스터 전압의 차이는 반대로 늘어납니다. 두 성질을 알맞은 비율로 더해 온도 영향을 1차로 상쇄한 기준전압을 만들고, 전원을 켰을 때 회로가 0 V에 멈춰 있지 않도록 깨워 주는 기동 회로를 함께 넣었습니다.",
    intro_en: "The voltage across a transistor falls as temperature rises, while the difference between two transistor voltages rises. Adding the two in the right ratio cancels the first-order temperature effect, and a start-up circuit makes sure the reference does not stay stuck at 0 V when power comes on.",
    stage: { step: 2, label: { ko: "DRC/LVS 완료 · waiver 1건", en: "DRC/LVS done · 1 waiver" }, result: { ko: "waiver 1건", en: "1 waiver" } },
    metrics: [
      {
        label: { ko: "목표 기준전압", en: "Target reference" },
        value: same("1.20 V ± 5%"),
        note: { ko: "설계 목표 사양 · 측정값 아님", en: "Design target · not a measurement" },
        source: "circuit-team-04@main:mychip.toml [chip.spec] vref_nominal_v = 1.20, vref_tolerance_pct = 5",
      },
      {
        // Not "DRC 0": one result remains and was waived on the fab's answer (README_검증요약.txt).
        label: { ko: "DRC", en: "DRC" },
        value: { ko: "waiver 1건", en: "1 waiver" },
        note: { ko: "검증 도구 결과 · 제작 기관 답변에 따른 예외", en: "Verification tool · exception accepted by the fab" },
        source: "circuit-team-04@main:mychip/3-signoff/drc.rpt (209 rulechecks, 1 result); src/README_검증요약.txt (waive)",
      },
      {
        label: { ko: "LVS", en: "LVS" },
        value: { ko: "일치", en: "Match" },
        note: SIGNOFF,
        source: "circuit-team-04@main:mychip/3-signoff/lvs.rpt (CORRECT)",
      },
    ],
    diagram: {
      alt: { ko: "EN으로 켜는 기동 회로가 코어를 깨운다. 코어에서는 바이폴라 소자의 전압(온도가 오르면 줄어듦)과, 두 전압의 차를 저항에 걸어 만든 성분(온도가 오르면 늘어남)을 증폭·피드백 회로가 알맞은 비율로 더해 약 1.2 V의 VREF를 낸다. 회로도가 저장소에 없어 블록 수준으로만 그렸다.", en: "A start-up circuit switched by EN wakes the core. There, an amplifier with feedback adds a bipolar device's voltage (falls with temperature) and a component made by putting the difference of two such voltages across a resistor (rises with temperature) in the right ratio, giving VREF of about 1.2 V. No schematic is in the repository, so this is block level only." },
      basis: { ko: "회로도가 저장소에 없어, LVS 보고서의 소자 구성과 사양을 기준으로 그린 개념 블록도", en: "No schematic is in the repository: a conceptual block diagram from the LVS device mix and the specification" },
      source: "circuit-team-04@main:mychip/3-signoff/lvs.rpt (ports VDD VSS VREF EN; MOS, bipolar, resistor and compensation-capacitor instances), mychip.toml [chip.spec]; circuit-integration@main:contract/teams.toml (\"bandgap reference + startup\"). No schematic or netlist is in the repository.",
    },
    members: [],
    memberCount: 3,
  },
  {
    id: "ldo",
    track: "p-core",
    code: "LDO",
    title_ko: "외부 기준전압 기반 소전류 LDO",
    title_en: "Low-quiescent-current LDO on an external reference",
    intro_ko: "바깥에서 받은 기준전압을 바탕으로 출력이 약 2.4 V가 되도록 트랜지스터를 계속 조절해, 부하 전류가 0~5 mA 사이에서 바뀌어도 출력 전압을 거의 일정하게 유지합니다. 회로 스스로 쓰는 전류가 작도록 설계했고, 기준전압으로 BGR 칩의 출력을 받는 구성은 검토하고 있습니다.",
    intro_en: "Starting from a reference supplied from outside, it keeps adjusting a transistor so the output stays near 2.4 V while the load current moves anywhere between 0 and 5 mA. It is designed to draw little current itself; feeding it from the BGR chip's output is still under review.",
    stage: { step: 2, label: { ko: "DRC/LVS 완료 · waiver 1건", en: "DRC/LVS done · 1 waiver" }, result: { ko: "waiver 1건", en: "1 waiver" } },
    metrics: [
      // The LDO was re-simulated after extraction over 2,160 conditions (typ/best/worst × process corners); these
      // are the worst values over all of them, so the note says so instead of "TT corner".
      {
        label: { ko: "출력 전압", en: "Output voltage" },
        value: same("2.377–2.404 V"),
        note: { ko: "시뮬레이션 · 추출 후 전 코너", en: "Simulation · post-layout, all corners" },
        source: "circuit-team-06@main:src/README_검증요약.txt (VOUT 2.3765~2.4044 V)",
      },
      {
        label: { ko: "위상 여유", en: "Phase margin" },
        value: { ko: "최소 84.5°", en: "≥ 84.5°" },
        note: { ko: "시뮬레이션 · 추출 후 전 코너", en: "Simulation · post-layout, all corners" },
        source: "circuit-team-06@main:src/README_검증요약.txt (PM 최소 84.5 deg)",
      },
      {
        label: { ko: "자체 소비 전류", en: "Quiescent current" },
        value: { ko: "최대 127 µA", en: "≤ 127 µA" },
        note: { ko: "시뮬레이션 · 추출 후 전 코너", en: "Simulation · post-layout, all corners" },
        source: "circuit-team-06@main:src/README_검증요약.txt (Iq 최대 127 uA)",
      },
      {
        // Like the BGR, one DRC result was waived on the fab's answer; LVS is CORRECT.
        label: { ko: "DRC · LVS", en: "DRC · LVS" },
        value: { ko: "waiver 1건 · 일치", en: "1 waiver · match" },
        note: { ko: "검증 도구 결과 · 제작 기관 답변에 따른 예외", en: "Verification tool · exception accepted by the fab" },
        source: "circuit-team-06@main:mychip/3-signoff/drc.rpt, lvs.rpt; src/README_검증요약.txt (DRC 1건 waive, LVS CORRECT)",
      },
    ],
    diagram: {
      alt: { ko: "오차 증폭기가 기준전압 VREF와, 출력 VOUT을 저항으로 절반 나눈 VFB를 비교해 통과 트랜지스터의 게이트를 조절한다. 통과 트랜지스터는 VIN에서 VOUT으로 전류를 흘리며, 피드백 덕분에 VOUT은 VREF의 두 배인 약 2.4 V로 유지된다. EN으로 바이어스 전류를 켜고 끈다.", en: "The error amplifier compares the reference VREF with VFB, half of VOUT through a resistor divider, and drives the gate of the pass transistor. The pass transistor feeds current from VIN to VOUT, and the feedback holds VOUT at twice VREF, about 2.4 V. EN turns the bias current on and off." },
      basis: { ko: "팀 회로 넷리스트의 구조를 기준으로 그린 블록도", en: "Block diagram drawn from the structure of the team's circuit netlist" },
      source: "circuit-team-06@main:src/netlist/ldo_core.scs (5T OTA, PMOS pass device, 1:1 feedback divider, resistor bias with EN)",
    },
    members: [],
    memberCount: 3,
  },
];

/** What the page lets you pick: five entries for six chips. `chips` are the outlines that light up on the board
 *  (public/images/projects/mychip-board.json); Ternary8 is one entry with two chips. `id` is the address: ?chip=ternary8. */
export type ChipEntry = { id: string; track: Track; name: string; chips: readonly string[]; short: Text; stage: Text };
const single = (id: string, short: Text): ChipEntry => {
  const { track, code, stage } = projects.find((p) => p.id === id)!;
  return { id, track, name: code, chips: [id], short, stage: stage.label };
};
export const chipEntries: ChipEntry[] = [
  single("census8", { ko: "3×3 Census 특징 추출", en: "3×3 Census features" }),
  single("match4", { ko: "해밍 거리 · 최소비용 선택", en: "Hamming distance, best match" }),
  { id: "ternary8", track: "v-core", name: "Ternary8", chips: ["ternary8-a", "ternary8-b"],
    short: { ko: "8항 삼진 내적 · 칩 2개", en: "8-term ternary product · 2 chips" }, stage: { ko: "DRC/LVS 통과 · 칩 2개", en: "DRC/LVS passed · 2 chips" } },
  single("bgr", { ko: "온도보상 기준전압", en: "Steady reference voltage" }),
  single("ldo", { ko: "소전류 전원 회로", en: "Low-current supply" }),
];

type Fact = { k: Text; v: Text };
const count = projects.length;

export const overview = {
  summary: {
    ko: "학부생들이 0.5 μm CMOS 공정으로 영상(V-Core) 연산 칩과 전원(P-Core) 기준 회로 칩을 직접 설계해 실제 제작 서비스에 도전한 프로젝트",
    en: "Undergraduates designed image-processing (V-Core) chips and power-reference (P-Core) chips themselves in a 0.5 μm CMOS process and took them to a real fabrication service",
  },
  chips: { ko: "영상 연산 칩 4개, 전원 기준 회로 칩 2개", en: "Four image-processing chips and two power-reference chips" },
  facts: {
    process: { k: { ko: "공정 · 패키지", en: "Process · package" }, v: same("0.5 μm CMOS · 28\u2011pin SOP") },
    service: { k: { ko: "제작 서비스", en: "Service" }, v: { ko: "KION·ETRI「내 칩(My Chip) 제작 서비스」 2026년 4차", en: "KION · ETRI “My Chip” fabrication service, 4th round of 2026" } },
    progress: { k: { ko: "진행", en: "Progress" }, v: { ko: `${count}개 모두 ${SUBMISSION_STATUS.ko}`, en: `${SUBMISSION_STATUS.en}, all ${count} chips` } },
    students: { k: { ko: "참여", en: "Students" }, v: { ko: "학부생 15명", en: "15 undergraduates" } },
    advisor: { k: { ko: "지도", en: "Advisor" }, v: { ko: "김태완 교수님 (서울대)", en: "Prof. Tae-Wan Kim (SNU)" } },
  } satisfies Record<string, Fact>,
};

/** The six chips on one board: what the page says while no chip is picked. */
export const board = {
  code: { ko: "MyChip 2026-2 · 전체", en: "MyChip 2026-2 · all chips" },
  title: { ko: "시험 보드 전체 구성", en: "The whole test board" },
  stage: { ko: "실물 칩 수령 후 제작", en: "Built after the chips arrive" },
  intro: {
    ko: "디지털 칩 네 개는 모두 같은 13핀 공통 인터페이스를 따릅니다. 목표는 칩을 각각 만든 뒤 한 보드 위에서 FPGA 시험기와 이어, 여러 칩을 함께 동작시키는 것입니다. 점선은 아직 정하지 않은 연결입니다.",
    en: "All four digital chips keep the same 13-pin interface. The goal is to build each chip on its own, then connect them to an FPGA tester on one board and run them together. Dashed lines are connections not decided yet.",
  },
  alt: {
    ko: "FPGA 시험기가 공통 13핀으로 디지털 칩 네 개(Census8, Match4, Ternary8 3-A·3-B)와 연결된다. Census8에서 Match4로 바로 잇는 연결과 BGR 출력을 LDO 기준 입력으로 쓰는 연결은 아직 정하지 않았다.",
    en: "An FPGA tester connects to four digital chips (Census8, Match4, Ternary8 3-A and 3-B) over the same 13 pins. Whether Census8 feeds Match4 directly, and whether the BGR output feeds the LDO reference input, is not decided yet.",
  },
  metrics: [
    { label: { ko: "시험 칩", en: "Test chips" }, value: { ko: `${count}개`, en: String(count) }, note: { ko: "V-Core 4 · P-Core 2", en: "V-Core 4 · P-Core 2" } },
    { label: { ko: "공통 핀", en: "Common pins" }, value: { ko: "13개", en: "13" }, note: { ko: "디지털 칩 네 개", en: "The four digital chips" } },
    { label: { ko: "클록", en: "Clock" }, value: same("10 MHz"), note: { ko: "초기 목표", en: "Initial target" } },
    { label: { ko: "패키지", en: "Package" }, value: same("28-pin SOP"), note: { ko: "칩마다 하나", en: "One for each chip" } },
  ],
};

/** The chip-design program's projects with a page of their own, newest first: the big card at /programs/chip-design.
 *  Its title is the project's name and term, never a sentence. */
export type ProjectEntry = { slug: string; name: string; term: Text; summary: Text; status: Text };
export const projectList: ProjectEntry[] = [
  { slug: "mychip-2026-fall", name: "MyChip", term: { ko: "2026 2학기", en: "Fall 2026" }, summary: overview.summary, status: { ko: "진행 중", en: "In progress" } },
];

/** The two cards under it. `picture` is a name of lib/site-pictures.ts, `href` a page of this site without its language. */
export type OtherProject = { id: string; picture: "project-ptile" | "project-process-device"; title: Text; text: Text; facts: Fact[]; link: { href: string; label: Text } };
export const otherProjects: OtherProject[] = [
  {
    id: "ptile", picture: "project-ptile",
    title: same("SNU P-Tile v0"),
    text: { ko: "6변수 QUBO 확률연산 칩", en: "A probabilistic-computing chip for 6-variable QUBO" },
    facts: [
      { k: { ko: "제작", en: "Made in" }, v: { ko: "내 칩 제작서비스 2026년 3차", en: "“My Chip” fabrication service, 3rd round of 2026" } },
      { k: { ko: "규모", en: "Size" }, v: { ko: "0.5 μm CMOS, 합성 셀 3,800개", en: "0.5 μm CMOS, 3,800 synthesized cells" } },
      { k: { ko: "발표", en: "Shown at" }, v: { ko: "제2회 내 칩(My Chip) 경진대회 포스터", en: "Poster at the 2nd “My Chip” contest" } },
      { k: { ko: "학회", en: "Conference" }, v: { ko: "대한전자공학회 추계학술대회, 2026.11.27", en: "IEIE Fall Conference, Nov 27, 2026" } },
    ],
    link: { href: "/papers", label: { ko: "Paper 보기", en: "See the paper" } },
  },
  {
    id: "process-device", picture: "project-process-device",
    title: { ko: "공정·소자 프로젝트", en: "Process & Device Project" },
    text: { ko: "반도체 소자의 구조와 동작 분석", en: "How semiconductor devices are structured and behave" },
    facts: [
      { k: { ko: "시작", en: "Start" }, v: { ko: "2027년 본격 진행 예정", en: "In earnest from 2027" } },
      { k: { ko: "방법", en: "Method" }, v: { ko: "TCAD 시뮬레이션", en: "TCAD simulation" } },
      { k: { ko: "발표", en: "Shown at" }, v: { ko: "2차 세션 성과공유회, 2026.11.20", en: "Session 2 progress review, Nov 20, 2026" } },
    ],
    link: { href: "/programs/process-device", label: { ko: "프로그램 보기", en: "See the program" } },
  },
];

/** Dates in Korea time. The last entry has no date on purpose: chips come back sometime in the first half of 2027. */
export const timeline: { when: Text; what: Text }[] = [
  { when: { ko: "10/13", en: "Oct 13" }, what: { ko: "프로젝트 공지", en: "Project announced" } },
  { when: { ko: "10/25", en: "Oct 25" }, what: { ko: "칩설계 팀 배정", en: "Chip-design teams formed" } },
  { when: { ko: "11/6–7", en: "Nov 6–7" }, what: { ko: "2기 OT · 첫 세션", en: "2nd-generation orientation · first session" } },
  { when: { ko: "11/12", en: "Nov 12" }, what: { ko: "저장소 작업 시작", en: "Work starts in the team repositories" } },
  { when: { ko: "11/20–21", en: "Nov 20–21" }, what: { ko: "성과공유회", en: "Progress review" } },
  { when: { ko: "11/27–12/12", en: "Nov 27 – Dec 12" }, what: { ko: "집중 설계 기간", en: "Intensive design period" } },
  { when: { ko: "12/7", en: "Dec 7" }, what: { ko: "MyChip 4차 마감", en: "4th MyChip deadline" } },
  { when: { ko: "12월", en: "December" }, what: SUBMISSION_STATUS },   // the day is not known
  { when: { ko: "2027 상반기", en: "H1 2027" }, what: { ko: "실물 칩 수령 후 측정 예정", en: "Measure the chips once they arrive" } },
];

/** The 13 pins every digital chip shares, so all of them plug into the same FPGA tester on one board. */
export const commonPins: { name: string; dir: "in" | "out"; desc: Text }[] = [
  { name: "CLK", dir: "in", desc: { ko: "클록 (초기 목표 10 MHz)", en: "Clock (10 MHz initial target)" } },
  { name: "RST_N", dir: "in", desc: { ko: "리셋 (0일 때 초기화)", en: "Reset (active low)" } },
  { name: "IN[3:0]", dir: "in", desc: { ko: "입력 4비트 (1바이트를 두 번에 나눠 받음)", en: "4-bit input (a byte arrives in two halves)" } },
  { name: "IN_VALID", dir: "in", desc: { ko: "입력이 유효함", en: "Input is valid" } },
  { name: "IN_READY", dir: "out", desc: { ko: "칩이 받을 준비가 됨", en: "Chip is ready to take it" } },
  { name: "OUT[3:0]", dir: "out", desc: { ko: "출력 4비트", en: "4-bit output" } },
  { name: "OUT_VALID", dir: "out", desc: { ko: "출력이 유효함", en: "Output is valid" } },
];

/** The order one digital chip is checked in, from circuit-integration's README. Servers and CI are left out on purpose. */
export const checkOrder: { title: Text; desc: Text }[] = [
  { title: { ko: "설계 불러오기", en: "Load the design" }, desc: { ko: "팀이 쓴 RTL 코드", en: "the team's RTL code" } },
  { title: { ko: "포트 대조", en: "Check the ports" }, desc: { ko: "이름·방향·폭이 약속과 같은지", en: "names, directions and widths as agreed" } },
  { title: { ko: "코드 정적 검사", en: "Static checks" }, desc: { ko: "실행 없이 경고 확인", en: "warnings without running it" } },
  { title: { ko: "핀 수준 시뮬레이션", en: "Pin-level simulation" }, desc: { ko: "정답 모델과 비트 단위 비교", en: "bit for bit against the reference" } },
  { title: { ko: "보드 조건 검사", en: "Board conditions" }, desc: { ko: "합성 · 게이트 수준, 10 MHz 타이밍", en: "synthesis and gate level, 10 MHz timing" } },
  { title: { ko: "검사기 자체 검사", en: "Test the checker" }, desc: { ko: "버그를 심은 사본을 잡아내는지", en: "it must catch copies with planted bugs" } },
];
