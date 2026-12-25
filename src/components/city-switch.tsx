import Link from "next/link";
import { CITIES, type City } from "@/lib/dataset/modes";
import { CITY_NAME, CITY_SLUG } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Which city a page shows, as part of its address. */
export const CitySwitch = ({ city, path, className }: { city: City; path: string; className?: string }) => (
  <nav aria-label="City" className={cn("seg w-full grid-cols-2 sm:w-72", className)}>
    {CITIES.map((c) => <Link key={c} href={`${path}?city=${CITY_SLUG[c]}`} scroll={false} aria-current={c === city ? "page" : undefined} className={cn("seg-item", c === city && "seg-on")}>{CITY_NAME[c]}</Link>)}
  </nav>
);
