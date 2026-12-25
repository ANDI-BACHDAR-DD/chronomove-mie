"use client";

import { Download } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ColumnMatcher } from "@/components/tables/column-matcher";
import { Dropzone } from "@/components/tables/dropzone";
import { useDesk } from "@/components/tables/use-desk";
import { useTable } from "@/components/tables/use-table";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import type { Matching } from "@/lib/import/columns";
import { PhoneResults, type Example } from "./phone-results";

const ACCEPT = ".csv,.tsv,.txt,.xlsx,.xlsm,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const FILES = [["cdr-simulated.csv", "CDR, 180 people"], ["towers-simulated.csv", "its towers"], ["mpd-simulated.csv", "MPD, 60 people"]] as const;
const bytesOf = async (file: Blob) => new Uint8Array(await file.arrayBuffer());

/** Opens files with phone records, matches their columns, and shows what is in them. */
export function PhoneExplorer() {
  const call = useDesk();
  const phone = useTable(call, "PHONE", useCallback((m: Matching) => call("phone", m), [call]));
  const towers = useTable(call, "TOWERS", useCallback((m: Matching) => call("towers", m), [call]));
  const [example, setExample] = useState<Example | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const take = async (file: File) => { setExample(null); setError(null); await phone.open(file.name, await bytesOf(file)); };
  const takeTowers = async (file: File) => towers.open(file.name, await bytesOf(file));
  const tryOut = async (kind: Example) => {
    setLoading(true);
    setError(null);
    try {
      const get = async (name: string) => { const answer = await fetch(`/examples/phone/${name}`); if (!answer.ok) throw new Error(name); return bytesOf(await answer.blob()); };
      const [records, list] = await Promise.all([get(`${kind}-simulated.csv`), kind === "cdr" ? get("towers-simulated.csv") : null]);
      setExample(kind);
      if (list) await towers.open("towers-simulated.csv", list);
      await phone.open(`${kind}-simulated.csv`, records);
    } catch {
      setError("The example could not be loaded. Try again.");
    } finally {
      setLoading(false);
    }
  };

  // Records that name towers can be read as soon as the list of towers is there, and again when it changes.
  const { again } = phone;
  const count = towers.result;
  const waits = phone.matching !== null && phone.matching.columns.lat === undefined && phone.matching.columns.cell !== undefined;
  const stuck = waits && phone.result === null && !phone.busy && count !== null;
  useEffect(() => { if (stuck) again(); }, [stuck, count, again]);
  const { view, matching, result } = phone;

  return (
    <div className="space-y-10">
      <Dropzone title={view ? "Open another file" : "Drop a file with phone records here"} small={view !== null} label="Phone records" accept={ACCEPT} busy={phone.busy || loading} onFile={(f) => void take(f)}
        hint={view ? undefined : "CSV or Excel, one row for each record: who, when, and which tower or where it stands. The file is read in this browser and is sent nowhere."}>
        <Button variant="outline" disabled={loading} onClick={() => void tryOut("cdr")}>Try simulated CDR</Button>
        <Button variant="outline" disabled={loading} onClick={() => void tryOut("mpd")}>Try simulated MPD</Button>
      </Dropzone>
      <FormMessage>{error ?? (view ? null : phone.problem)}</FormMessage>

      {view && matching && (
        <details key={view.name} open={!example} className="panel group p-5 sm:p-8">
          <summary className="font-semibold">Columns of {view.name}</summary>
          <div className="mt-6 space-y-6">
            <ColumnMatcher kind="PHONE" view={view} matching={matching} orderOpen={phone.orderOpen} onChange={(m) => void phone.match(m)} onSheet={(s) => void phone.turnTo(s)} />
            {waits && (
              <div className="space-y-5">
                {towers.view && towers.matching
                  ? <ColumnMatcher kind="TOWERS" view={towers.view} matching={towers.matching} orderOpen={false} onChange={(m) => void towers.match(m)} onSheet={(s) => void towers.turnTo(s)} />
                  : <Dropzone small title="Where do the towers stand?" hint="A second file with one row for each tower: its name, latitude and longitude." label="List of towers" accept={ACCEPT} busy={towers.busy} onFile={(f) => void takeTowers(f)} />}
                <FormMessage>{towers.problem}</FormMessage>
                {towers.view && <Button variant="outline" size="sm" onClick={towers.close}>Take another list</Button>}
              </div>
            )}
          </div>
        </details>
      )}
      {view && !(waits && towers.result === null) && <FormMessage>{phone.problem}</FormMessage>}
      {result && <PhoneResults key={`${view?.name}-${result.quality.events}-${result.quality.first}`} call={call} view={result} example={example} />}

      {!result && (
        <section aria-labelledby="files" className="grid gap-5 lg:grid-cols-2">
          <div className="panel space-y-3 p-6 sm:p-8">
            <h2 id="files" className="text-2xl font-bold">CDR and MPD</h2>
            <p><b>CDR</b>, call detail records, know a phone only when somebody calls, writes or goes online: a few times a day. <b>MPD</b>, mobile positioning data, also hold what the phone tells the network by itself, every few minutes to hours.</p>
            <p>Both know the tower and not the place. In a city that is good to some hundred metres, in the country to some kilometres.</p>
          </div>
          <div className="panel space-y-3 p-6 sm:p-8">
            <h2 className="text-2xl font-bold">Simulated files to look into</h2>
            <p>People, towers and records that do not exist, around Yogyakarta. The two files hold the same people, once by their calls and once by their signals.</p>
            <ul className="flex flex-wrap gap-2.5 pt-2">{FILES.map(([name, text]) => <li key={name}><Button asChild variant="outline" size="sm"><a href={`/examples/phone/${name}`} download><Download aria-hidden />{text}</a></Button></li>)}</ul>
          </div>
        </section>
      )}
    </div>
  );
}
