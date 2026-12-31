import assert from "node:assert/strict";
import { test } from "node:test";
import { keyStep, restingWheel, sceneAfter, sceneBy, swipeStep, wheelStep } from "../lib/chip/scenes.mjs";

const MS = 950;
/** Feeds wheel events [at ms, dx, dy] and returns the steps they made. */
function wheel(events) {
  let state = restingWheel;
  return events.map(([now, dx, dy = 0]) => {
    const r = wheelStep(state, { dx, dy, now }, MS);
    state = r.wheel;
    return r.step;
  });
}

test("keys, wheel and swipes stop at the first and the last scene; the → button goes round", () => {
  assert.deepEqual([sceneBy(0, -1), sceneBy(0, 1), sceneBy(3, 1), sceneBy(3, -1)], [0, 1, 3, 2]);
  assert.deepEqual([0, 1, 2, 3].map(sceneAfter), [1, 2, 3, 0]);
});

test("only the plain left and right arrows change the scene", () => {
  assert.equal(keyStep({ key: "ArrowRight" }), 1);
  assert.equal(keyStep({ key: "ArrowLeft" }), -1);
  for (const key of ["ArrowUp", "ArrowDown", "PageDown", " ", "Home", "End"]) assert.equal(keyStep({ key }), 0, `${key} is the page's own scrolling`);
  assert.equal(keyStep({ key: "ArrowLeft", altKey: true }), 0, "Alt+← stays the browser's way back");
});

test("a swipe to the left brings the next scene, a mostly vertical one scrolls the page", () => {
  assert.equal(swipeStep(-80, 10), 1);
  assert.equal(swipeStep(80, -10), -1);
  assert.equal(swipeStep(-40, 0), 0, "too short");
  assert.equal(swipeStep(-80, 120), 0, "a page scroll");
});

test("a vertical wheel is left to the page", () => {
  const { step, sideways } = wheelStep(restingWheel, { dx: 30, dy: 100, now: 0 }, MS);
  assert.deepEqual({ step, sideways }, { step: 0, sideways: false });
});

test("one trackpad swipe is one scene, however long its inertia runs", () => {
  const swipe = Array.from({ length: 120 }, (_, i) => [i * 16, Math.max(1, 60 - i / 2)]);   // 1.9 s of events, longer than the move
  assert.deepEqual(wheel(swipe).filter(Boolean), [1]);
});

test("a second swipe counts once the first one has settled, and small travel adds up", () => {
  assert.deepEqual(wheel([[0, 40], [500, 40], [1500, 40]]), [1, 0, 1], "the one during the move is ignored");
  assert.deepEqual(wheel([[0, -10], [16, -10], [32, -10]]), [0, 0, -1]);
  assert.deepEqual(wheel([[0, 10], [400, 10], [800, 10]]), [0, 0, 0], "stray touches far apart do not add up");
});
