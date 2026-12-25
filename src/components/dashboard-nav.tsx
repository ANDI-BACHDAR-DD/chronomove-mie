"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const LINKS = [["Overview", "/dashboard"], ["Cube", "/dashboard/spacetime"], ["Zurich", "/dashboard/cities/zurich"], ["Yogyakarta", "/dashboard/cities/yogyakarta"], ["Lab", "/dashboard/reconstruction"], ["Benchmark", "/dashboard/benchmark"], ["Activities", "/dashboard/semantics"], ["Privacy", "/dashboard/privacy"], ["What if", "/dashboard/simulation"], ["Brief", "/dashboard/research-brief"], ["Your tracks", "/dashboard/tracks"]] as const;

export function DashboardNav() {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  // On a phone the row is wider than the screen. The page one is on should be in sight.
  useEffect(() => {
    const here = nav.current?.querySelector<HTMLElement>("[aria-current=page]");
    if (here) nav.current!.scrollLeft = here.offsetLeft - nav.current!.offsetLeft - 20;
  }, [path]);
  return (
    <nav ref={nav} aria-label="Workspace" className="mx-auto max-w-6xl overflow-x-auto px-5 sm:px-8">
      <ul className="flex gap-4 sm:gap-6">
        {LINKS.map(([text, href]) => {
          const here = href === "/dashboard" ? path === href : path.startsWith(href);
          return <li key={href}><Link href={href} aria-current={here ? "page" : undefined} className={cn("block border-b-4 border-transparent py-2.5 whitespace-nowrap text-muted hover:text-ink", here && "border-brand font-bold text-ink")}>{text}</Link></li>;
        })}
      </ul>
    </nav>
  );
}
