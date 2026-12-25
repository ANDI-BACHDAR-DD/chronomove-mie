import { ACGI2 } from "@/lib/lab/reconstruct";

/** What the five methods do, in the order of the tables. */
export const MethodNotes = () => (
  <dl className="panel grid p-6 sm:p-8 gap-x-10 gap-y-5 sm:grid-cols-2">
    {[
      ["Straight line", "From the last point seen to the next one, at an even speed."],
      ["Nearest point", "Whichever of the two points is closer in time. This is how call records are often read."],
      ["ACGI, 2026 paper", "A straight line in gaps up to the median gap, and the nearest point in longer ones. The method the author published at ICITEE 2026."],
      ["Map matching", "The shortest way along the street and rail network, at an even speed. It has no answer more than 60 m away from a street."],
      ["ACGI-2", `Up to four journeys fit a gap: straight or along the streets, each at an even speed or at the speeds seen on both sides of it. Heading and speed fade with a time constant of ${ACGI2.memoryS} s. The answer is the place with the least mean distance to all of them.`],
    ].map(([name, text]) => <div key={name}><dt className="font-bold">{name}</dt><dd className="mt-1 max-w-[52ch]">{text}</dd></div>)}
  </dl>
);
