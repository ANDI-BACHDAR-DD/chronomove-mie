import { AUTHOR } from "@/lib/author";
import { cn } from "@/lib/utils";

const LINKS = [["Portfolio", AUTHOR.portfolio], ["LinkedIn", AUTHOR.linkedin], ["Source code", AUTHOR.source]] as const;

/** The footer of the landing page and the dashboard: what the data is, and who made this. */
export const SiteFooter = ({ wide = false }: { wide?: boolean }) => (
  <footer className="text-sm text-muted print:hidden">
    <div className={cn("mx-auto px-5 pt-6 pb-10 sm:px-8", wide ? "max-w-[84rem] lg:pr-10 lg:pl-6" : "max-w-7xl")}>
      <p className="max-w-[80ch]">The ten travellers are simulated and no real person was tracked for them. Streets, rails and places: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-ink">© OpenStreetMap contributors</a>, ODbL. An independent project, not affiliated with or endorsed by ETH Zurich or UGM.</p>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <p>A portfolio project by <span className="font-semibold text-ink">{AUTHOR.name}</span></p>
        {LINKS.map(([label, href]) => <a key={label} href={href} target="_blank" rel="me noopener noreferrer" className="py-1 underline underline-offset-4 hover:text-ink">{label}</a>)}
      </div>
    </div>
  </footer>
);
