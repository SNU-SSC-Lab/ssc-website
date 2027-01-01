/** Shown while web_machines answers. It has no locale parameter, so it says both languages briefly. */
export default function ReserveLoading() {
  return <div className="st-page"><main className="st-head--member"><div className="st-wrap">
    <p className="st-sheet" role="status" aria-live="polite">예약 정보 불러오는 중 · Loading reservations…</p>
  </div></main></div>;
}
