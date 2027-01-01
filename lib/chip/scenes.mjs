// The first screen's four scenes lie side by side: package → die → routing → wafer. What a key, a wheel or a finger
// means there, kept pure so it can be tested without a browser.

export const LAST_SCENE = 3;

/** Keys, wheel and swipes stop at the ends. */
export const sceneBy = (scene, step) => Math.min(LAST_SCENE, Math.max(0, scene + step));

/** The → button goes round: after the wafer comes the package again. */
export const sceneAfter = (scene) => (scene >= LAST_SCENE ? 0 : scene + 1);

export function keyStep({ key, altKey, ctrlKey, metaKey, shiftKey }) {
  if (altKey || ctrlKey || metaKey || shiftKey) return 0;   // Alt+← is the browser's way back
  return key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0;
}

const SWIPE_PX = 50;
/** A finger that moved by (dx, dy): pushing the scene to the left brings the next one. */
export const swipeStep = (dx, dy) => (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : -1) : 0);

const QUIET_MS = 240;        // wheel events closer together than this after a step are the trackpad's inertia
const WHEEL_PX = 24;         // sideways wheel travel that counts as one deliberate step

export const restingWheel = { sum: 0, last: -Infinity, busyUntil: -Infinity, spent: false };

/** One wheel event. Returns the next state, the step it makes, and whether it was sideways at all: a vertical one
 *  belongs to the page, which scrolls as usual. `sceneMs` is how long a scene change takes. */
export function wheelStep(wheel, { dx, dy, now }, sceneMs) {
  if (Math.abs(dx) <= Math.abs(dy)) return { wheel, step: 0, sideways: false };
  const quiet = now - wheel.last >= QUIET_MS;
  if (now < wheel.busyUntil || (wheel.spent && !quiet)) return { wheel: { ...wheel, last: now }, step: 0, sideways: true };
  const sum = quiet ? dx : wheel.sum + dx;
  if (Math.abs(sum) < WHEEL_PX) return { wheel: { ...wheel, sum, last: now, spent: false }, step: 0, sideways: true };
  return { wheel: { sum: 0, last: now, busyUntil: now + sceneMs, spent: true }, step: Math.sign(sum), sideways: true };
}
