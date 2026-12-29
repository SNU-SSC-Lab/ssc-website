import styles from "./reserve.module.css";

/** Shown while web_machines answers. It has no locale parameter, so it says both languages briefly. */
export default function ReserveLoading() {
  return <section className={`section-v2 ${styles.page}`}>
    <div className="container">
      <p className="empty-state" role="status" aria-live="polite">예약 정보를 불러오는 중이에요 · Loading reservations…</p>
    </div>
  </section>;
}
