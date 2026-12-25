import type { ReactNode } from "react";
import { Logo } from "./logo";

export const AuthCard = ({ title, children }: { title: string; children: ReactNode }) => (
  <main className="min-h-dvh bg-[linear-gradient(#a9cffb,#dcebff_55%,#fff1dd)] px-4 py-10 sm:py-16">
    <div className="mx-auto max-w-md">
      <Logo />
      <div className="mt-8 space-y-6 panel p-6 sm:p-9">
        <h1 className="text-4xl font-bold">{title}</h1>
        {children}
      </div>
    </div>
  </main>
);
