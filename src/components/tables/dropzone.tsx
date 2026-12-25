"use client";

import { FileUp, LoaderCircle } from "lucide-react";
import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** A place to drop one file, or to choose it. `children` stand beside the button. */
export function Dropzone({ title, hint, accept, label, busy = false, small = false, onFile, children }: { title: string; hint?: ReactNode; accept: string; label: string; busy?: boolean; small?: boolean; onFile: (file: File) => void; children?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = (file: File | undefined) => file && onFile(file);
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); };
  return (
    <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}
      className={cn("rounded-[2rem] border-2 border-dashed border-edge/60 bg-paper/60 px-6 text-center transition duration-300 ease-out", small ? "py-8" : "py-14 sm:py-16", over && "scale-[1.01] border-ink bg-paper shadow-float")}>
      <span className="mx-auto grid size-14 place-items-center rounded-full bg-paper shadow-panel">{busy ? <LoaderCircle className="size-6 animate-spin" aria-hidden /> : <FileUp className="size-6" aria-hidden />}</span>
      <p className={cn("mt-5 font-bold tracking-tight", small ? "text-lg" : "text-2xl")}>{title}</p>
      {hint && <p className="mx-auto mt-2 max-w-[58ch] text-muted">{hint}</p>}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3"><Button disabled={busy} onClick={() => input.current?.click()}>Choose a file</Button>{children}</div>
      <input ref={input} type="file" accept={accept} className="sr-only" tabIndex={-1} aria-label={label} onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
    </div>
  );
}
