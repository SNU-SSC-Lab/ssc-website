// Each page of the site is a place on team 05's chip (v_ternary8). The nav groups follow the chip's own
// structure: core logic, the datapath and its clock, and the power / IO ring around it.
import { CORE, DIE } from "./camera.mjs";

export const GROUPS = {
  ssc: { category: "CORE LOGIC" },
  activity: { category: "DATAPATH · CLOCK" },
  work: { category: "TAPE-OUT · OUTPUT" },
};

/** slug → where it lives on the chip. `inst` is a block from chip.json (it is lit when the page opens); `frame` is
 *  the part of the chip the flight lands on, in chip µm [x0, y0, x1, y1]. Frames do not overlap, so every page
 *  passes over its own place. Positions come from team 05's core DEF (module centroids and the core's pins).
 *  `as` names the block after what the page is about: the chip is team 05's, the site uses it as a concept. */
export const PAGE_TARGETS = {
  about: { group: "ssc", inst: "u_controller", as: ["u_manifesto", "ssc_core_ctrl"], frame: [815, 1035, 995, 1215] },              // controller, mid-core
  members: { group: "ssc", inst: "u_weights", as: ["u_crew", "people_shift_reg"], frame: [690, 850, 870, 1030] },               // weight registers, west
  contact: { group: "ssc", inst: "u_rx", as: ["u_inbox", "hello_rx"], frame: [600, 620, 780, 800], label: "MSG_IN[7:0] · REQ_VALID" },   // where data comes in
  // the accumulator is the largest block: its lower half is the programs page, its upper half the server page
  programs: { group: "activity", inst: "u_acc", as: ["u_curriculum", "skill_accumulator"], split: [952, -1], frame: [977, 814, 1157, 994] },   // accumulator, lower half
  schedule: { group: "activity", inst: "CLK", as: ["u_calendar", "club_clock_tree"], special: 1, frame: [610, 1075, 805, 1255], ring: true },   // the clock pin the tree grows from
  news: { group: "activity", inst: "u_tx", as: ["u_broadcast", "news_tx"], frame: [1190, 820, 1340, 1080], label: "NEWS_OUT · PUB_VALID", ring: true }, // where results go out
  gallery: { group: "activity", inst: "DIE", as: ["u_frame_buffer", "moments_mem"], special: 2, ring: CORE },                                    // the whole die
  // the pad ring, where the finished chip meets the outside: the projects at its lower row of pads, the papers at the upper
  projects: { group: "work", inst: "PADS", as: ["u_tapeout", "test_chip_pads"], special: 3, frame: [480, 60, 1420, 350], ring: true },
  papers: { group: "work", inst: "PADS", as: ["u_publish", "paper_out_pads"], special: 3, frame: [480, 1550, 1420, 1840], ring: true },
  server: { group: "infra", inst: "u_acc", as: ["u_compute", "gpu_farm_acc"], split: [952, 1], frame: [1005, 1050, 1185, 1230] },     // accumulator, upper half
  // the member's own screens, round the home above. Screens of organizers are not named here, in a script that everybody
  // gets: they land on the home's place
  "server/me": { group: "infra", inst: "ID", as: ["u_identity", "member_id_reg"], special: 1, frame: [1190, 1085, 1340, 1265], ring: true },      // the core's east corner
  "server/reserve": { group: "infra", inst: "CLK", as: ["u_arbiter", "tcad_slot_scheduler"], special: 1, frame: [800, 630, 970, 800], ring: true },   // on the clock: whose turn it is
  "server/records": { group: "infra", inst: "ROM", as: ["u_archive", "club_record_rom"], special: 1, frame: [980, 630, 1160, 805], ring: true },
  // the pads at the sides: a board is wired to them, and what a member gives out or looks up passes them
  "server/equipment": { group: "infra", inst: "PADS", as: ["u_board_io", "fpga_io_pads"], special: 3, frame: [60, 480, 350, 1420], ring: true },
  "server/papers": { group: "infra", inst: "PADS", as: ["u_drafts", "my_paper_pads"], special: 3, frame: [1550, 960, 1840, 1420], ring: true },
  "server/guides": { group: "infra", inst: "PADS", as: ["u_manual", "boot_guide_pads"], special: 3, frame: [1550, 480, 1840, 940], ring: true },
};

const SPECIAL_BLOCKS = {
  1: { id: 0, special: 1, module: "clock tree (CTS)", cells: 25, bbox: CORE, center: [950, 950] },
  2: { id: 0, special: 2, module: "v_ternary8_chip_top", cells: 348, bbox: DIE, center: [950, 950] },
  3: { id: 0, special: 3, module: "pad ring · PVDD / PVSS", cells: 21, bbox: DIE, center: [950, 950] },
};

// `box` is what lights up: the module's own box (half of it for a split block), or the frame for the whole-chip
// pages. Flights centre on it and the page opens out of it; `bbox` stays the page's frame (its own place on the chip).
const withFrame = (block, frame) => {
  let box = block.special ? (frame ?? block.bbox) : block.bbox;
  if (block.split) box = block.split[1] > 0 ? [box[0], block.split[0], box[2], box[3]] : [box[0], box[1], box[2], block.split[0]];
  const framed = frame ? { ...block, bbox: frame, center: [(frame[0] + frame[2]) / 2, (frame[1] + frame[3]) / 2] } : block;
  return { ...framed, box };
};

/** The block a page flies to, from the chip data (chip.json modules). */
export function blockFor(slug, modules) {
  const t = PAGE_TARGETS[slug];
  if (!t) return null;
  const named = (b) => (t.as ? { ...b, inst: t.as[0], module: t.as[1] } : b);
  // `ring`: blocks with no clean cell outline of their own (the clock tree, the whole chip, a scattered module)
  // get a drawn rectangle instead: their box, or the given one (the gallery rings the core, which is on screen)
  const ringed = (b) => (t.ring && b ? { ...b, ring: t.ring === true ? b.box : t.ring } : b);
  if (t.special) return ringed(withFrame(named({ ...SPECIAL_BLOCKS[t.special], inst: t.inst }), t.frame));
  const m = modules.find((b) => b.inst === t.inst);
  return m ? ringed(withFrame(named({ ...m, special: 0, ...(t.label ? { port: t.label } : {}), ...(t.split ? { split: t.split } : {}) }), t.frame)) : null;
}

/** "/ko/members/x" → "members" (the first segment after the locale); the chip-design program holds the projects, a menu
 *  entry of their own, and so are the screens under /server that have a place. The landing page has none, and only it: "/galery" is no language. */
export function slugOf(pathname) {
  const [first = "ko", second, third] = String(pathname || "").split("/").filter(Boolean);
  if (second === "programs" && third === "chip-design") return "projects";
  if (second === "server" && Object.hasOwn(PAGE_TARGETS, `server/${third}`)) return `server/${third}`;
  return second ?? (first === "ko" || first === "en" ? "" : first);
}
