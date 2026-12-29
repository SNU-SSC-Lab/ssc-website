import { STROKES, VIAS } from "@/lib/ssc-letters.mjs";

/** The uniform's SSC lettering, drawn in currentColor. */
export function SscWordmark({ className, label = "SSC" }: { className?: string; label?: string }) {
  return <svg className={className} viewBox="-4 -4 384 108" role="img" aria-label={label}>
    <g fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round">
      {STROKES.map((d) => <path key={d} d={d} />)}
      {VIAS.map((via) => <circle key={via.cx} {...via} r="7" strokeWidth="5" />)}
    </g>
  </svg>;
}

/** The same letters as a routed trace: two edges with a signal line between them. Decoration for the footer. */
export function SscTrace() {
  return <svg className="ssc-trace" viewBox="-4 -4 384 108" aria-hidden="true">
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      {STROKES.map((d) => <path key={d} className="ssc-trace__edge" d={d} />)}
      {STROKES.map((d) => <path key={d} className="ssc-trace__core" d={d} />)}
      {STROKES.map((d) => <path key={d} className="traced ssc-trace__signal" d={d} pathLength={1} />)}
      {VIAS.map((via) => <circle key={via.cx} className="ssc-trace__via" {...via} r="7" />)}
    </g>
  </svg>;
}
