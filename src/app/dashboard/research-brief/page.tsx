import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { requireMember } from "@/lib/auth";
import { briefNumbers } from "@/lib/brief";
import { metres, percent } from "@/lib/format";
import { formatCount } from "@/lib/utils";
import { amount, change, share, spread } from "@/lib/whatif/report";

export const metadata: Metadata = { title: "Research brief" };

type Paper = { text: string; doi: string };
type Part = { id: string; field: string; question: string; known: ReactNode; found: ReactNode; limit: ReactNode; next: ReactNode; open: { text: string; href: string }[]; papers: Paper[] };

export default async function BriefPage() {
  await requireMember("/dashboard/research-brief");
  const n = briefNumbers();
  const { tests, byPerson, gaps } = n.gaps.sets.recorded;
  const { fresh, once, epsilon } = n.privacy;
  const [zrh, jog] = [n.transit.ZRH, n.transit.JOG];

  const parts: Part[] = [
    {
      id: "gaps", field: "Mobility data science", question: "Where was someone while the signal was gone?",
      known: <>Straight lines, the nearest point and map matching are the usual answers. The author&rsquo;s own ACGI (2026) chooses between the first two by the length of the gap.</>,
      found: <>ACGI-2 takes four journeys that fit the gap and answers with the place closest to all of them. On {formatCount(gaps)} gaps of {n.gaps.people} people it had never seen, it is off by {metres(byPerson.ACGI2)} on average. Map matching is off by {metres(byPerson.MAP_MATCH)}, and ACGI-2 is closer for {tests.MAP_MATCH.closer} of the {n.gaps.people} people.</>,
      limit: <>One dataset, mostly from Beijing and mostly recorded on the way. On the simulated days here, ACGI-2 and map matching draw.</>,
      next: <>Tracks from another city and from phones that record by themselves, with a street map that was not learned from tracks.</>,
      open: [{ text: "Hide 95% of a day in blackouts", href: "/dashboard/reconstruction?rate=95&pattern=BLACKOUT_BLOCKS" }, { text: "All results on recorded tracks", href: "/dashboard/benchmark" }],
      papers: [{ text: "Martin et al., 2023: Trackintel, an open-source Python library for human mobility analysis", doi: "10.1016/j.compenvurbsys.2023.101938" }],
    },
    {
      id: "meaning", field: "Context-aware semantic mobility", question: "What did someone do all day, and how did they travel?",
      known: <>Stays are found as Hariharan and Toyama (2004) describe. A Markov model over speed and straightness tells the ways of travelling apart, as Reddy and others did in 2010.</>,
      found: <>For {n.modes.people} people it had never seen, the model names {share(n.modes.methods.MODEL.mean)} of the travelling time correctly. Two limits on the speed reach {share(n.modes.methods.THRESHOLDS.mean)}. On the simulated days, {n.stays.right} of {n.stays.all} stays get the right place.</>,
      limit: <>Bicycles are recognised only {percent(100 * n.modes.methods.MODEL.recall.BIKE.mean)} of the time. The map helps to find rails and nothing else yet.</>,
      next: <>More of the surroundings as evidence: cycle paths, bus lines, slopes, and what lies at both ends.</>,
      open: [{ text: "Read a day from its positions", href: "/dashboard/semantics" }],
      papers: [{ text: "Hong, Stüdeli and Raubal, 2023: Evaluating geospatial context information for travel mode detection", doi: "10.1016/j.jtrangeo.2023.103736" }, { text: "Hong et al., 2023: Context-aware multi-head self-attentional neural network model for next location prediction", doi: "10.1016/j.trc.2023.104315" }],
    },
    {
      id: "privacy", field: "Geoprivacy", question: "How much noise hides a home?",
      known: <>Geo-indistinguishability (Andrés and others, 2013) promises that one noisy report says little about where someone is.</>,
      found: <>With ε = {epsilon} per metre, noise that is new for every point hides nothing: the middle of the reports finds {percent(fresh.riskPct)} of the homes in Zurich. Sending one answer per place brings that down to {percent(once.riskPct)}, and usefulness from {percent(fresh.utilityPct)} to {percent(once.utilityPct)}.</>,
      limit: <>Five simulated homes and one simple attacker. More noise in quiet quarters helps against this attacker, but it breaks the promise.</>,
      next: <>An elastic metric that keeps the promise and adapts to the surroundings, and attackers who use the times as well as the places.</>,
      open: [{ text: "Move the noise yourself", href: "/dashboard/privacy" }],
      papers: [{ text: "Wiedemann et al., 2024: Where you go is who you are, a study on machine learning based semantic privacy attacks", doi: "10.1186/s40537-024-00888-8" }],
    },
    {
      id: "wayfinding", field: "Cognitive wayfinding", question: "How would a person tell the way?",
      known: <>People use landmarks. Raubal and Winter (2002) describe what makes one stand out: how it looks, what it means, and where it stands in the network.</>,
      found: <>Landmarks along a track are ranked by how well known they are, whether they stand at a turn, and how close the way passes. A language model then says the way in its own words, and every sentence is checked against the measured facts. One that does not fit is replaced.</>,
      limit: <>How a landmark looks is not measured. Nobody has walked by these directions, so whether they help is open.</>,
      next: <>A study with people: do they get lost less often, and which landmarks do they name themselves?</>,
      open: [{ text: "Let a way be told", href: "/dashboard/semantics#ways" }],
      papers: [{ text: "Raubal and Winter, 2002: Enriching wayfinding instructions with local landmarks", doi: "10.1007/3-540-45799-2_17" }],
    },
    {
      id: "transport", field: "Sustainable mobility", question: "What would a measure change, and for whom?",
      known: <>Many studies say how riders react to fares and how cyclists react to lanes. Most of the studies used here looked at European cities.</>,
      found: <>30% cheaper and 20% more frequent public transport: in the long run {change(zrh.percent.mean)}% CO2 in Zurich ({spread(zrh.percent)}), and {change(jog.percent.mean)}% in Yogyakarta. There, hardly anyone rides a bus today, and the extra buses use up what the new riders save. A car-free campus would need about {amount(n.zoneService)} times the buses.</>,
      limit: <>Borrowed effects, no forecast. The study of cycle lanes used a natural experiment, the numbers for car-free zones only compare before and after.</>,
      next: <>Choices of real travellers in both cities, observed before and after a change, to see whether effects from one can be carried over to the other.</>,
      open: [{ text: "Try measures in Zurich", href: "/dashboard/simulation?city=zrh&measures=zone.transit.bike" }, { text: "Try them in Yogyakarta", href: "/dashboard/simulation?city=jog&measures=zone.transit.bike" }],
      papers: [{ text: "Bucher et al., 2019: Energy and greenhouse gas emission reduction potentials resulting from different commuter electric bicycle adoption scenarios in Switzerland", doi: "10.1016/j.rser.2019.109298" }],
    },
  ];

  return (
    <div className="space-y-14">
      <header>
        <h1 className="text-4xl font-bold tracking-tight">Research brief</h1>
        <p className="mt-3 max-w-[70ch] text-lg text-muted">Five questions about how people move, what this workbench can say about each, and where it stops. Every number below is read from the calculation behind it.</p>
        <nav aria-label="Questions" className="mt-6"><ol className="max-w-[74ch] list-decimal space-y-1 pl-6">{parts.map((p) => <li key={p.id}><a href={`#${p.id}`} className="underline underline-offset-4">{p.question}</a></li>)}</ol></nav>
      </header>

      {parts.map((p) => (
        <section key={p.id} aria-labelledby={p.id} className="border-t pt-8">
          <p className="text-muted">{p.field}</p>
          <h2 id={p.id} className="mt-1 text-3xl font-bold tracking-tight">{p.question}</h2>
          <div className="mt-6 grid gap-x-14 gap-y-7 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <div className="max-w-[68ch] space-y-5">
              <Block title="What is known">{p.known}</Block>
              <Block title="What was found here"><span className="text-lg">{p.found}</span></Block>
              <ul className="flex flex-wrap gap-x-6 gap-y-2">{p.open.map((o) => <li key={o.href}><Link href={o.href} className="font-semibold underline underline-offset-4">{o.text}</Link></li>)}</ul>
            </div>
            <div className="space-y-5">
              <Block title="Where it stops">{p.limit}</Block>
              <Block title="What would come next">{p.next}</Block>
              <Block title="Related reading"><span className="block space-y-1.5 text-sm">{p.papers.map((x) => <a key={x.doi} href={`https://doi.org/${x.doi}`} target="_blank" rel="noopener noreferrer" className="block underline underline-offset-4">{x.text}</a>)}</span></Block>
            </div>
          </div>
        </section>
      ))}

      <section aria-labelledby="together" className="max-w-[74ch] space-y-4 border-t pt-8">
        <h2 id="together" className="text-2xl font-bold tracking-tight">What holds it together</h2>
        <p>The five questions are one chain. A hole in a track is filled, the filled track is read as a day, and that day is what a home has to be hidden from. A mistake at the start travels along: a stay in the wrong place becomes a wrong trip, and a wrong trip a wrong share of a mode. The <Link href="/dashboard/spacetime" className="font-semibold underline underline-offset-4">space-time cube</Link> shows the chain at a glance.</p>
        <p>The <a href="https://mie-lab.ethz.ch/research-vision/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">Mobility Information Engineering Lab at ETH Zurich</a> names three areas of its own: sustainable mobility, computational methods, and mobility and energy. ChronoMove touches the first two. It has nothing yet on charging, on vehicle-to-grid or on how fast new drives spread.</p>
        <p className="text-muted">This is an independent portfolio project by one person. The lab has no part in it and has not reviewed it. Most of the related reading comes from the lab and its chair. It is listed because it asks similar questions, not as support for the results here.</p>
      </section>
    </div>
  );
}

const Block = ({ title, children }: { title: string; children: ReactNode }) => <div><h3 className="text-sm font-semibold text-muted">{title}</h3><p className="mt-1">{children}</p></div>;
