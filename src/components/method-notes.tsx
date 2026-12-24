import { ACGI } from "@/lib/lab/reconstruct";

/** What the four methods do, in the order of the tables. */
export const MethodNotes = () => (
  <dl className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
    {[
      ["Straight line", "From the last point seen to the next one, at an even speed."],
      ["Nearest point", "Whichever of the two points is closer in time. This is how call records are often read."],
      ["Map matching", "The shortest way along the street and rail network, at an even speed. It has no answer more than 60 m away from a street."],
      ["ACGI", `Looks at each gap first. Up to ${ACGI.shortS} s it draws a straight line. Someone who ends up within ${ACGI.stayM} m of where they were is taken to have stayed. Otherwise it follows the network, slower uphill for people on foot, unless the detour or the speed is not believable.`],
    ].map(([name, text]) => <div key={name}><dt className="font-bold">{name}</dt><dd className="mt-1 max-w-[52ch]">{text}</dd></div>)}
  </dl>
);
