// Each page of the site is a place on team 05's chip (v_ternary8). The nav groups follow the chip's own
// structure: core logic, the datapath and its clock, and the power / IO ring around it.
import { CORE } from "./camera.mjs";

export const GROUPS = {
  ssc: { category: "CORE LOGIC" },
  activity: { category: "DATAPATH · CLOCK" },
  work: { category: "TAPE-OUT · OUTPUT" },
};

// The core of the chip, where the circuit is, in four columns and four rows (chip µm; y grows upwards). Every page has one of
// these areas to itself, so what lights up is always cells of the circuit, never the ring of pads around them.
const X = [655, 807, 952, 1097, 1250], Y = [652, 807, 952, 1097, 1250];
const at = (column, row, rows = 1) => [X[column], Y[row], X[column + 1], Y[row + rows]];

/** slug → where it lives on the chip: the cells of the circuit inside `area` light up, with a line around them. A page is put
 *  where the chip does something like it, as far as there is room. `as` names the place after what the page is about: the chip
 *  is team 05's, the site uses it as a concept. The screens of organizers are not named here, in a script that everybody gets:
 *  they land on the place of the member home. */
export const PAGE_TARGETS = {
  about: { group: "ssc", as: ["u_manifesto", "ssc_core_ctrl"], area: at(1, 3) },                       // the controller
  members: { group: "ssc", as: ["u_crew", "people_shift_reg"], area: at(0, 1) },                       // the weight registers
  contact: { group: "ssc", as: ["u_inbox", "hello_rx"], area: at(0, 0) },                              // where data comes in
  programs: { group: "activity", as: ["u_curriculum", "skill_accumulator"], area: at(2, 1) },          // the accumulator
  schedule: { group: "activity", as: ["u_calendar", "club_clock_tree"], area: at(0, 2, 2) },           // beside the clock's pin; few cells, so two rows
  news: { group: "activity", as: ["u_broadcast", "news_tx"], area: at(3, 2) },                         // where results go out
  gallery: { group: "activity", as: ["u_frame_buffer", "moments_mem"], area: CORE },                   // the whole circuit
  projects: { group: "work", as: ["u_tapeout", "test_chip_core"], area: at(1, 0) },
  papers: { group: "work", as: ["u_publish", "paper_out_reg"], area: at(2, 0) },
  server: { group: "infra", as: ["u_compute", "gpu_farm_acc"], area: at(2, 3) },
  "server/me": { group: "infra", as: ["u_identity", "member_id_reg"], area: at(2, 2) },
  "server/reserve": { group: "infra", as: ["u_arbiter", "tcad_slot_scheduler"], area: at(1, 2) },
  "server/equipment": { group: "infra", as: ["u_board_io", "fpga_io_ctrl"], area: at(1, 1) },
  "server/records": { group: "infra", as: ["u_archive", "club_record_rom"], area: at(3, 3) },
  "server/papers": { group: "infra", as: ["u_drafts", "my_paper_reg"], area: at(3, 0) },
  "server/guides": { group: "infra", as: ["u_manual", "boot_guide_rom"], area: at(3, 1) },
};

/** The place that a page flies to, or null for a page without one. */
export function blockFor(slug) {
  const t = Object.hasOwn(PAGE_TARGETS, slug) ? PAGE_TARGETS[slug] : null;
  if (!t) return null;
  const [x0, y0, x1, y1] = t.area;
  return { inst: t.as[0], module: t.as[1], area: t.area, center: [(x0 + x1) / 2, (y0 + y1) / 2] };
}

/** "/ko/members/x" → "members" (the first segment after the locale); the chip-design program holds the projects, a menu
 *  entry of their own, and so are the screens under /server that have a place. The landing page has none, and only it: "/galery" is no language. */
export function slugOf(pathname) {
  const [first = "ko", second, third] = String(pathname || "").split("/").filter(Boolean);
  if (second === "programs" && third === "chip-design") return "projects";
  if (second === "server" && Object.hasOwn(PAGE_TARGETS, `server/${third}`)) return `server/${third}`;
  return second ?? (first === "ko" || first === "en" ? "" : first);
}
