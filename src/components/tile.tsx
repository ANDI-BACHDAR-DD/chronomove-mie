import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A door into one of the tools, with a small picture of what happens behind it. */
export const Tile = ({ href, title, children, picture, className }: { href?: string; title: string; children: ReactNode; picture?: ReactNode; className?: string }) => {
  const inside = (
    <>
      {picture && <div className="mb-6 grid flex-1 place-items-center overflow-hidden *:max-h-full">{picture}</div>}
      <h3 className="flex items-start justify-between gap-3 text-xl font-bold">{title}{href && <ArrowUpRight className="mt-0.5 size-5 shrink-0 text-muted transition duration-300 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink" aria-hidden />}</h3>
      <p className="mt-1.5 text-muted">{children}</p>
    </>
  );
  const look = cn("panel flex flex-col p-6", className);
  return href ? <Link href={href} className={cn(look, "group transition duration-300 ease-out hover:-translate-y-1 hover:shadow-float")}>{inside}</Link> : <div className={look}>{inside}</div>;
};
