// How a file goes to ssc-db in parts (SPEC-0007). The browser gives the two calls; here is only their order: what is there
// already is not sent again, a part without an answer is sent again, and a file that got mixed up starts anew.

/** @typedef {import("./server/papers-db").PaperAnswer} PaperAnswer */

const AGAIN = new Set(["ok", "wrong_content", "not_wanted"]);
const ROUNDS = 3;
const PAUSES_MS = [1000, 3000];
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * @param {object} file
 * @param {() => Promise<PaperAnswer>} file.start begins or goes on: how to cut the file, and which parts are there
 * @param {(part: number, partBytes: number) => Promise<PaperAnswer>} file.sendPart parts are counted from 1
 * @param {(share: number) => void} [file.onProgress] from 0 to 1
 * @param {(ms: number) => Promise<unknown>} [file.wait]
 * @returns {Promise<PaperAnswer>} saved, or why not
 */
export async function sendInParts({ start, sendPart, onProgress = () => {}, wait = pause }) {
  const patiently = async (ask) => {
    for (const ms of PAUSES_MS) {
      const answer = await ask();
      if (answer.result !== "unreachable") return answer;
      await wait(ms);
    }
    return ask();
  };
  /** @type {PaperAnswer} */
  let answer = { result: "not_wanted" };
  for (let round = 0; round < ROUNDS && AGAIN.has(answer.result); round++) {
    const begun = await patiently(start);
    if (begun.result === "unchanged") return { result: "saved" };
    if (begun.result !== "ok") return begun;
    const there = new Set(begun.received);
    onProgress(there.size / begun.parts);
    for (let part = 1; part <= begun.parts; part++) {
      if (there.has(part)) continue;
      answer = await patiently(() => sendPart(part, begun.part_bytes));
      if (answer.result !== "ok") break;
      onProgress(there.add(part).size / begun.parts);
    }
  }
  if (answer.result === "saved") onProgress(1);
  return answer;
}
