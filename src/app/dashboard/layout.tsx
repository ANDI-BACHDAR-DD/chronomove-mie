import type { ReactNode } from "react";
import { DashboardNav } from "@/components/dashboard-nav";
import { SignOut } from "@/components/sign-out";
import { SiteFooter } from "@/components/site-footer";
import { requireMember } from "@/lib/auth";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { profile } = await requireMember();
  return (
    <div className="bg-[linear-gradient(#d3e4fb,var(--color-canvas)_34rem)] bg-no-repeat lg:flex">
      <DashboardNav account={<div className="flex items-center justify-between gap-3 border-t pt-4"><p className="truncate text-sm text-muted" title={profile.fullName}>{profile.fullName}</p><SignOut /></div>} />
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <main className="mx-auto w-full max-w-[84rem] flex-1 px-5 py-8 sm:px-8 lg:py-12 lg:pr-10 lg:pl-6">{children}</main>
        <SiteFooter wide />
      </div>
    </div>
  );
}
