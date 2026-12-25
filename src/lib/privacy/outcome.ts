import { residentsOf, type PackedTrajectory } from "../dataset/build";
import generated from "../dataset/generated/trajectories.json";
import type { City } from "../dataset/modes";
import { placesOf } from "../dataset/source";
import { rounded } from "../lab/benchmark";
import { evaluate, type Outcome, type Prepared, type PrivacySetup } from "./sandbox";

const residents = new Map<City, Prepared[]>();
/** The outcome for one setting. The browser's worker and the server call the same function. */
export function outcomeOf(city: City, setup: PrivacySetup): Outcome {
  let people = residents.get(city);
  if (!people) residents.set(city, (people = residentsOf(city, generated as unknown as PackedTrajectory[])));
  return rounded(evaluate(city, people, placesOf(city), [setup])[0]!);
}
