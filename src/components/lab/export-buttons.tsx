"use client";

import { Check, Copy, Download, Link2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Track } from "@/lib/lab/benchmark";
import { toCsv, toGeoJson, toGpx, toLatex, type About } from "@/lib/lab/export";
import type { LabView } from "@/lib/lab/view";

function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function ExportButtons({ track, view, about }: { track: Track; view: LabView; about: About }) {
  const [copied, setCopied] = useState<"table" | "link" | "failed" | null>(null);
  const latex = toLatex(view.result, about);
  const name = `${about.label}-${Math.round(about.rate * 100)}-${about.pattern === "RANDOM" ? "points" : "blackouts"}`.toLowerCase();
  const copy = async (what: "table" | "link", text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied(null), 4000);
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Button variant="outline" onClick={() => copy("table", latex)}>{copied === "table" ? <Check aria-hidden /> : <Copy aria-hidden />}Copy LaTeX table</Button>
        <Button variant="outline" onClick={() => download(`${name}.geojson`, "application/geo+json", JSON.stringify(toGeoJson(track, view, about)))}><Download aria-hidden />Download GeoJSON</Button>
        <Button variant="outline" onClick={() => download(`${name}.csv`, "text/csv", toCsv(track, view))}><Download aria-hidden />Download CSV</Button>
        <Button variant="outline" onClick={() => download(`${about.label.toLowerCase()}.gpx`, "application/gpx+xml", toGpx(track, about.simulated ? `${about.title} (simulated)` : about.title))}><Download aria-hidden />Track as GPX</Button>
        {about.simulated && <Button variant="outline" onClick={() => copy("link", window.location.href)}>{copied === "link" ? <Check aria-hidden /> : <Link2 aria-hidden />}Copy link</Button>}
      </div>
      <p role="status" className="text-sm text-muted">{copied === "table" ? "The table is on your clipboard. It needs the package booktabs." : copied === "link" ? "The link opens this trajectory with the same points hidden." : copied === "failed" ? "The browser did not allow copying. Open the table below and copy it by hand." : "The GeoJSON file holds the recorded line, the points that were left and one line for each method. The CSV file has one row for each point."}</p>
      <details className="overflow-hidden rounded-3xl bg-ground">
        <summary className="px-6 py-3.5 font-semibold">Show the LaTeX table</summary>
        <pre tabIndex={0} className="overflow-x-auto border-t bg-ground p-4 font-mono text-sm">{latex}</pre>
      </details>
    </div>
  );
}
