import privacyJson from "./dataset/generated/privacy.json";
import type { PrivacyCurve } from "./dataset/build";
import { REAL } from "./lab/real-gps";
import { PRIVACY_START } from "./privacy/sandbox";
import { checkSamples, MODE_TEST } from "./semantics/check";
import { rightFor } from "./semantics/infer";
import type { City, Mode } from "./dataset/modes";
import { simulate } from "./whatif/model";
import { START } from "./whatif/setup";

/** The numbers of the research brief, taken from where they were calculated, so that the page cannot fall behind them. */
export function briefNumbers() {
  const curve = (reporting: PrivacyCurve["reporting"], adaptive: boolean) => (privacyJson as unknown as PrivacyCurve[]).find((c) => c.city === "ZRH" && c.reporting === reporting && c.adaptive === adaptive)!;
  const at = (c: PrivacyCurve) => c.points.reduce((a, b) => (Math.abs(b.epsilon - PRIVACY_START.epsilon) < Math.abs(a.epsilon - PRIVACY_START.epsilon) ? b : a));
  const checked = checkSamples((mode) => rightFor(mode as Mode));
  const transit = (city: City) => simulate({ ...START[city], on: { ZONE: false, TRANSIT: true, BIKE: false } });
  const zone = simulate({ ...START.JOG, on: { ZONE: true, TRANSIT: false, BIKE: false } });
  return {
    gaps: REAL, modes: MODE_TEST, stays: checked.stays,
    privacy: { epsilon: at(curve("EACH_POINT", false)).epsilon, fresh: at(curve("EACH_POINT", false)), once: at(curve("ONE_PER_PLACE", false)) },
    transit: { ZRH: transit("ZRH"), JOG: transit("JOG") }, zoneService: zone.after.service.mean,
  };
}
