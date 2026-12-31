// The English block diagrams, made from the Korean ones: the same drawing, only its Korean words translated.
//   node scripts/translate-drawings.mjs
// public/images/projects/<name>.svg → <name>-en.svg. After a change to a drawing or to a word below, run it again; a word
// without a translation stops it. The small pictures of the list (<name>-en-thumb.webp) are pictures of these files without
// the smallest words, made in a browser: look at them again too.
import { readFileSync, writeFileSync } from "node:fs";

const DIR = new URL("../public/images/projects/", import.meta.url);
// a list is two lines in one box: the Korean says it in one
const WORDS = {
  all: { 시험기: "tester", "공통 핀": "pins", 미정: "TBD", 기준전압: "VREF", "검토 중": "TBD" },
  census8: { 바이트: "Nibbles", 조립: "→ byte", "중심 픽셀": ["Centre", "pixel"], "비교기 1개": "1 comparator", "특징 레지스터": "Feature register", 출력: "Output", "니블 2개": "2 nibbles" },
  match4: { 바이트: "Nibbles", 조립: "→ byte", 기준값: "Reference", "비트 세기": "Bit count", "8클록": "8 clocks", "최솟값 비교": "Minimum", "최솟값·번호": "Best, index", "후보 4개 반복": "for 4 candidates", 출력: "Output", "동률·번호·거리": "tie·index·cost" },
  "ternary8-a": { 니블: "Nibble", 수신: "receiver", 가중치: "Weight", 레지스터: "register", 삼진: "Weight", 디코더: "decoder", "항 선택": "Term select", 누산: "Accum.", 결과: "Result", 송신: "sender", "불법 코드": "illegal code", "오류 플래그": "Error flag" },
  "ternary8-b": { "내적 코어": "Dot-product core", 니블: "Nibble", 수신: "receiver", 가중치: "Weight", 레지스터: "register", 항마다: "per term", "항 선택": "Term select", "Σ 누산기": "Σ Accum.", 결과: "Result", 송신: "sender", "불법 플래그 포함": "with illegal flag" },
  bgr: { "밴드갭 코어": "Bandgap core", 기동: "Start-up", "바이폴라 전압": "Bipolar voltage", "저항 · 전압 차": "Resistor · ΔV", "증폭 · 피드백": "Amplifier" },
  ldo: { "바이어스 전류": "Bias current", "오차 증폭기": "Error amplifier", 게이트: "gate", "통과 트랜지스터": "Pass transistor", "분압 1:1": "1:1 divider" },
};

for (const [name, words] of Object.entries(WORDS)) {
  const svg = readFileSync(new URL(`${name}.svg`, DIR), "utf8").replace(/(<text[^>]*? y=")([\d.]+)("[^>]*>)([^<]*[가-힣][^<]*)<\/text>/g, (_, head, y, rest, korean) => {
    const english = words[korean];
    if (!english) throw new Error(`${name}.svg: no English for "${korean}"`);
    if (!Array.isArray(english)) return `${head}${y}${rest}${english}</text>`;
    return english.map((line, i) => `${head}${Number(y) - 8.5 + 17 * i}${rest}${line}</text>`).join("");
  });
  if (/[가-힣]/.test(svg)) throw new Error(`${name}.svg: Korean left in the English drawing`);
  writeFileSync(new URL(`${name}-en.svg`, DIR), svg);
}
