// The three flagship projects of 2027: on the landing, under the projects, and on a page of their own. Only what the club
// has cleared for the public stands here. Project B is unpublished research: how it works (the ways of sensing, the
// prototypes, the chips, the plan) stays out of this public repository until the club decides otherwise.
type Text = { ko: string; en: string };
export type Flagship = { id: "a" | "b" | "c"; picture: string; alt: Text; name: Text; line: Text; body: Text[]; flowName?: Text; flow?: Text[]; fields?: Text };

export const FLAGSHIP_SLUG = "flagship-2027";

export const flagship: { title: Text; short: Text; lead: Text; projects: Flagship[]; together: { title: Text; text: Text }; joining: { title: Text; text: Text } } = {
  title: { ko: "2027 대형 프로젝트", en: "2027 Flagship Projects" },
  short: { ko: "칩설계팀과 공정소자팀이 함께하는 세 프로젝트", en: "Three projects across the chip design and process & device teams" },
  lead: {
    ko: "2027년부터 SSC는 칩설계팀과 공정소자팀의 구분 없이 세 가지 대형 프로젝트를 함께 진행합니다. 혼자서는 하기 어렵고, 여러 기수가 이어서 발전시킬 수 있는 주제를 골랐습니다.",
    en: "Starting in 2027, SSC members work together on three flagship projects, across the chip design and process & device teams. We chose topics that are hard to tackle alone and that future cohorts can keep building on.",
  },
  projects: [
    {
      id: "a", picture: "/images/projects/flagship-a.webp",
      alt: { ko: "칩 위로 회로의 층이 한 겹씩 떠 있는 3D 그림", en: "3D picture of the layers of a circuit floating above a chip" },
      name: { ko: "MyChip 설계 자동화", en: "MyChip Design Automation" },
      line: { ko: "원하는 기능에서 제작용 설계 파일까지", en: "From a desired function to a fabrication-ready layout" },
      body: [
        {
          ko: "원하는 기능을 입력하면 AI가 회로 설계부터 검증, 제작용 GDS 파일 생성까지 수행하는 시스템을 개발합니다. 검증에서 오류가 나오면 AI가 원인을 분석해 설계를 고치고 다시 검증합니다.",
          en: "We are developing a system in which AI takes a desired function through circuit design, verification, and GDS generation. When verification finds an error, the AI analyzes the cause, revises the design, and verifies it again.",
        },
        {
          ko: "설계 사례와 실패 원인, 제작한 칩의 측정 결과를 쌓아 성공률을 높여 갑니다. 장기적으로는 교내 로봇·드론·자동차 동아리에 맞춤형 반도체를 설계해 공급하는 학생 AI 팹리스를 목표로 합니다.",
          en: "We will improve its success rate by building up design examples, causes of failure, and measurements from fabricated chips. Our long-term goal is a student-run AI fabless team that designs custom chips for robotics, drone, and automotive clubs at SNU.",
        },
      ],
      flowName: { ko: "설계 흐름", en: "Design flow" },
      flow: [
        { ko: "기능 정의", en: "Function spec" }, { ko: "회로 설계", en: "Circuit design" }, { ko: "시뮬레이션", en: "Simulation" },
        { ko: "레이아웃", en: "Layout" }, { ko: "검증", en: "Verification" }, { ko: "GDS", en: "GDS" },
      ],
    },
    {
      id: "b", picture: "/images/projects/flagship-b.webp",
      alt: { ko: "휘어진 판 위에서 배선으로 이어진 여러 칩의 3D 그림", en: "3D picture of many chips wired together on a curved sheet" },
      name: { ko: "분산 반도체 기반 인공 신경계", en: "Artificial Nervous System on Distributed Chips" },
      line: { ko: "여러 칩이 함께 느끼고 반응하는 시스템", en: "Many chips that sense and respond together" },
      body: [{
        ko: "사람의 몸이 신경으로 느끼고 반응하듯, 물체 곳곳에 놓인 작은 칩들이 주변의 변화를 느끼고 서로 알리며 함께 반응하는 시스템을 만듭니다.",
        en: "As a body senses and reacts through its nerves, small chips placed all over an object will notice changes around them, tell each other, and respond together.",
      }, {
        ko: "부원들이 기능을 나누어 직접 설계한 반도체를 하나의 시스템으로 연결합니다. 적은 수의 칩으로 원리를 검증한 뒤, 장기적으로 100개 이상을 연결해 물체 전체에 감각과 판단 능력을 더하는 것이 목표입니다.",
        en: "Members divide up the functions, design their own chips, and connect them into a single system. We will first verify the principles with a few chips, with the long-term goal of connecting more than 100 to give an entire object the ability to sense and respond.",
      }],
      fields: { ko: "회로 설계 · PCB · 센서 실험 · FPGA · 통신 · 데이터 분석", en: "Circuit design · PCBs · Sensor experiments · FPGAs · Communication · Data analysis" },
    },
    {
      id: "c", picture: "/images/projects/flagship-c.webp",
      alt: { ko: "계산 격자가 그려진 트랜지스터 단면에 측정 바늘이 닿은 3D 그림", en: "3D picture of probe needles on a transistor whose cut shows the mesh of a simulation" },
      name: { ko: "TCAD 실측 기반 보정", en: "Measurement-Based TCAD Calibration" },
      line: { ko: "실제 소자에 가까운 시뮬레이션", en: "Simulation that matches real devices" },
      body: [
        {
          ko: "TCAD는 반도체 소자의 동작을 물리 방정식으로 계산하는 시뮬레이션입니다. 도핑 농도나 산화막 두께 같은 조건이 실제와 다르면 결과도 달라집니다.",
          en: "TCAD simulates how semiconductor devices behave by solving physical equations. If inputs such as doping concentration or oxide thickness differ from the real device, the results differ too.",
        },
        {
          ko: "트랜지스터, 다이오드, 커패시터를 담은 시험용 칩을 직접 설계·제작하고, 측정값에 맞춰 모델을 보정합니다. 보정에 쓰지 않은 소자와 조건에서도 결과가 맞는지 검증해, 제작 전에 동작을 믿고 예측할 수 있는 동아리 자체의 모델을 만드는 것이 목표입니다.",
          en: "We will design and fabricate test chips containing transistors, diodes, and capacitors, then calibrate our models to the measurements. By checking them against devices and conditions not used for calibration, we aim to build the club's own models that reliably predict behavior before fabrication.",
        },
      ],
      flowName: { ko: "보정 흐름", en: "Calibration flow" },
      flow: [
        { ko: "시험용 칩 설계", en: "Test chip design" }, { ko: "제작", en: "Fabrication" }, { ko: "측정", en: "Measurement" },
        { ko: "모델 보정", en: "Calibration" }, { ko: "새로운 조건에서 검증", en: "Validation on new conditions" },
      ],
    },
  ],
  together: {
    title: { ko: "함께 이어지는 세 프로젝트", en: "How the projects connect" },
    text: {
      ko: "A는 칩 설계를 더 빠르게 하고, B는 직접 만든 칩을 하나의 시스템으로 연결하며, C는 시뮬레이션을 실제 측정에 가깝게 만듭니다. 각 프로젝트에서 얻은 기술과 측정 결과는 다음 세대의 칩에 활용합니다.",
      en: "Project A speeds up chip design, Project B connects our chips into one system, and Project C brings simulation closer to real measurements. What we learn in each project feeds into the next generation of chips.",
    },
  },
  joining: {
    title: { ko: "부원 참여", en: "Participation" },
    text: {
      ko: "SSC 부원이면 소속 팀과 관계없이 참여할 수 있고, 여러 프로젝트에 함께 참여할 수도 있습니다. 공정소자팀은 그대로 유지되며 TCAD를 활용한 자유 연구도 이어 갑니다.",
      en: "All SSC members can join, whichever team they belong to, and can take part in more than one project. The process & device team continues as before, including independent research with TCAD.",
    },
  },
};
