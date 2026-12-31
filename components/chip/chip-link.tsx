"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useChip } from "@/components/chip/chip-stage";
import { slugOf } from "@/lib/chip/targets.mjs";

/** A link of the landing that flies to the page's place on the chip, and lights it up under the pointer. */
export function ChipLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const chip = useChip();
  return <Link href={href} className={className} onNavigate={(e) => chip.intercept(e, href)}
    onMouseEnter={() => chip.hover(slugOf(href))} onMouseLeave={() => chip.hover(null)}>{children}</Link>;
}
