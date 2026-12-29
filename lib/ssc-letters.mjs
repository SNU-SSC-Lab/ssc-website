// The SSC lettering of the club uniform: one-weight strokes bent like routing, round ends, a via ring at the first S's
// tail and at the end of the C's top stroke. The wordmark component and scripts/generate-icons.mjs draw from here.
const S = (x0, tail) =>
  `M${x0 + 88} 8 H${x0 + 21} A21 21 0 0 0 ${x0} 29 A21 21 0 0 0 ${x0 + 21} 50 H${x0 + 67} ` +
  `A21 21 0 0 1 ${x0 + 88} 71 A21 21 0 0 1 ${x0 + 67} 92 H${tail}`;

/** Centre lines, 9 wide. They stop inside the via rings, so the rings stay open. */
export const STROKES = [S(48, 19), S(150, 152), "M353 8 H280 A26 26 0 0 0 254 34 V66 A26 26 0 0 0 280 92 H342"];
/** The rings: radius 7, stroke 5. */
export const VIAS = [{ cx: 8, cy: 92 }, { cx: 364, cy: 8 }];
