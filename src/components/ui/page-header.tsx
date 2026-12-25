import type { ReactNode } from "react";

/** The top of every page: what it is, in one line why, and what is chosen. */
export const PageHeader = ({ title, children, controls }: { title: string; children: ReactNode; controls?: ReactNode }) => (
  <header className="pb-2">
    <h1 className="text-4xl font-bold tracking-[-0.035em] sm:text-5xl">{title}</h1>
    <p className="mt-4 max-w-[62ch] text-lg text-muted">{children}</p>
    {controls && <div className="mt-7">{controls}</div>}
  </header>
);
