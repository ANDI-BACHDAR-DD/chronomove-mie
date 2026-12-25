"use client";

import { BookOpen, Box, ChartNoAxesColumn, Footprints, House, MapPin, Menu, RadioTower, Route, ShieldHalf, SlidersHorizontal, Upload, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog } from "radix-ui";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { Button } from "./ui/button";

type Item = readonly [name: string, href: string, icon: LucideIcon];
const GROUPS: readonly (readonly [title: string, items: readonly Item[]])[] = [
  ["Look around", [["Overview", "/dashboard", House], ["Space-time cube", "/dashboard/spacetime", Box], ["Zurich", "/dashboard/cities/zurich", MapPin], ["Yogyakarta", "/dashboard/cities/yogyakarta", MapPin]]],
  ["Experiments", [["Reconstruction", "/dashboard/reconstruction", Route], ["Benchmark", "/dashboard/benchmark", ChartNoAxesColumn], ["Activities", "/dashboard/semantics", Footprints], ["Privacy", "/dashboard/privacy", ShieldHalf], ["What if", "/dashboard/simulation", SlidersHorizontal]]],
  ["Your own data", [["GPS tracks", "/dashboard/tracks", Upload], ["Phone records", "/dashboard/phone-records", RadioTower]]],
  ["Read", [["Research brief", "/dashboard/research-brief", BookOpen]]],
];

function Links({ onChoose }: { onChoose?: () => void }) {
  const path = usePathname();
  return (
    <ul className="space-y-6 lg:space-y-4 lg:tall:space-y-6">
      {GROUPS.map(([title, items]) => (
        <li key={title}>
          <p className="px-3 text-sm text-muted">{title}</p>
          <ul className="mt-1 space-y-0.5">
            {items.map(([text, href, Icon]) => {
              const here = href === "/dashboard" ? path === href : path.startsWith(href);
              return (
                <li key={href}>
                  <Link href={href} onClick={onChoose} aria-current={here ? "page" : undefined} className={cn("flex h-10 items-center gap-3 lg:h-8.5 lg:tall:h-10 rounded-full px-3 font-medium transition-colors duration-200", here ? "bg-paper font-semibold shadow-panel" : "hover:bg-paper/60")}>
                    <Icon className={cn("size-4.5 shrink-0", here ? "text-ink" : "text-muted")} strokeWidth={here ? 2.4 : 2} aria-hidden />{text}
                  </Link>
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** Beside the page on a wide screen, behind a button on a small one. `account` comes from the server. */
export function DashboardNav({ account }: { account: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-5 overflow-y-auto px-4 py-5 lg:flex">
        <div className="px-3"><Logo href="/dashboard" /></div>
        <nav aria-label="Workspace" className="flex-1"><Links /></nav>
        <div className="px-3">{account}</div>
      </aside>
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between bg-canvas/85 px-5 backdrop-blur-lg lg:hidden">
        <Logo href="/dashboard" />
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Trigger asChild><Button variant="outline" size="icon" aria-label="Open the menu"><Menu aria-hidden /></Button></Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-night/40 backdrop-blur-sm" />
            <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 right-0 z-50 flex w-[min(20rem,88vw)] animate-[rise_0.35s_var(--ease-out)] flex-col gap-6 overflow-y-auto rounded-l-[2rem] bg-canvas p-5">
              <div className="flex items-center justify-between"><Dialog.Title className="px-3 text-xl font-bold">Menu</Dialog.Title><Dialog.Close asChild><Button variant="outline" size="icon" aria-label="Close the menu"><X aria-hidden /></Button></Dialog.Close></div>
              <nav aria-label="Workspace" className="flex-1"><Links onChoose={() => setOpen(false)} /></nav>
              <div className="px-3">{account}</div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </header>
    </>
  );
}
