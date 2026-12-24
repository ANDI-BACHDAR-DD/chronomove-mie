import Link from "next/link";

/** A space-time path: along the ground, a stay (straight up), and on again. */
export const Logo = ({ href = "/" }: { href?: string }) => (
  <Link href={href} className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight whitespace-nowrap">
    <svg viewBox="0 0 28 28" className="size-7" aria-hidden>
      <path d="M2 21 14 27 26 21 14 15Z" fill="var(--color-now)" />
      <path d="M7 21 12 18V10L21 6V1.500" fill="none" stroke="var(--color-ink)" strokeWidth="2.800" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
    ChronoMove
  </Link>
);
