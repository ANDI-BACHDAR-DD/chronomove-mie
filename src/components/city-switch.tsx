import Link from "next/link";
import { CITIES, type City } from "@/lib/dataset/modes";
import { CITY_NAME, CITY_SLUG } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Which city a page shows, as part of its address. */
export const CitySwitch = ({ city, path, className }: { city: City; path: string; className?: string }) => (
  <nav aria-label="City" className={cn("grid w-full grid-cols-2 rounded border border-[#7d8a96] p-0.5 sm:w-64", className)}>
    {CITIES.map((c) => <Link key={c} href={`${path}?city=${CITY_SLUG[c]}`} scroll={false} aria-current={c === city ? "page" : undefined} className={cn("grid h-9 place-items-center rounded-[3px] font-semibold", c === city ? "bg-ink text-white" : "hover:bg-ground")}>{CITY_NAME[c]}</Link>)}
  </nav>
);
