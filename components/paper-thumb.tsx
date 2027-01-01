import Image from "next/image";
import styles from "./papers.module.css";

/** The 3:2 picture of a paper in a list. The title stands beside it, so it needs no words of its own. */
export function PaperThumb({ src, none }: { src: string | null; none: string }) {
  return <span className={styles.thumb}>
    {src ? <Image className="st-thumb" src={src} alt="" width={720} height={480} unoptimized /> : none}
  </span>;
}
