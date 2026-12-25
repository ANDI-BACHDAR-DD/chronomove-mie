import { haversine, lerp, shift, type LngLat } from "../geo/coords";
import { normal, seeded } from "../lab/random";
import { DAY, HOUR } from "./records";

/**
 * People, towers and phone records that do not exist. The towers stand where nobody has one, and the people live around
 * Yogyakarta only so that the map shows something. `npm run dataset` writes the files in public/examples from it.
 */
const CENTRE: LngLat = [110.3706, -7.7926];
const START = Date.UTC(2026, 2, 2) / 1000; // a Monday
const CAMPUS: LngLat = [110.3774, -7.7705];

export type Tower = { id: string; at: LngLat };
type Stay = { at: LngLat; from: number; to: number };
export type Someone = { id: string; home: LngLat; work: LngLat | null; days: Stay[] };
export type Example = { towers: Tower[]; people: Someone[]; cdr: string; towerFile: string; mpd: string; truth: { id: string; home: LngLat; work: LngLat | null }[] };

/** Closer together in town than outside of it. */
function buildTowers(): Tower[] {
  const random = seeded("towers");
  const at: LngLat[] = [];
  for (let tries = 0; tries < 20_000 && at.length < 190; tries++) {
    const [r, angle] = [15_000 * Math.sqrt(random()), 2 * Math.PI * random()];
    const p = shift(CENTRE, r * Math.cos(angle), r * Math.sin(angle));
    const apart = 650 + 0.13 * r;
    if (at.every((o) => haversine(o, p) >= apart)) at.push(p);
  }
  return at.sort((a, b) => b[1] - a[1]).map(([lng, lat], i) => ({ id: `T${String(i + 1).padStart(3, "0")}`, at: [Number(lng.toFixed(5)), Number(lat.toFixed(5))] }));
}

const around = (random: () => number, at: LngLat, metres: number) => shift(at, normal(random) * metres, normal(random) * metres);
/** Through town, with everything that takes time on the way. */
const travelTime = (a: LngLat, b: LngLat) => 300 + (haversine(a, b) * 1.3) / (22 / 3.6);

function buildPeople(count: number, days: number): Someone[] {
  return Array.from({ length: count }, (_, n) => {
    const random = seeded(`person|${n}`);
    const kind = random();
    const home = around(random, CENTRE, 4500);
    const work = kind < 0.6 ? around(random, CENTRE, 2600) : kind < 0.8 ? around(random, CAMPUS, 500) : null;
    const [leave, back] = [7.2 + 0.8 * normal(random) * 0.7, 16.3 + 0.9 * normal(random)];
    const haunts = [around(random, home, 1500), around(random, CENTRE, 2500), around(random, home, 5000)];
    const stays: Stay[] = [];
    let here: Stay = { at: home, from: START, to: START };
    const go = (to: LngLat, at: number, until: number) => {
      const leaves = Math.max(at, here.from + 600);
      here.to = leaves;
      stays.push(here);
      const arrives = leaves + travelTime(here.at, to);
      here = { at: to, from: arrives, to: Math.max(until, arrives + 1200) };
    };
    for (let d = 0; d < days; d++) {
      const day = START + d * DAY;
      const weekend = d % 7 >= 5;
      const hour = (h: number, spread: number) => day + (h + spread * normal(random)) * HOUR;
      if (work && !weekend && random() < 0.94) {
        go(work, hour(leave, 0.25), 0);
        if (random() < 0.3) go(haunts[Math.floor(random() * 3)]!, hour(back, 0.4), 0);
        go(home, Math.max(hour(back + 0.9, 0.5), here.from + 1800), 0);
      } else if (random() < (weekend ? 0.65 : 0.55)) {
        go(haunts[Math.floor(random() * 3)]!, hour(weekend ? 10 : 9.5, 1.2), 0);
        go(home, Math.max(hour(14, 1.5), here.from + 1800), 0);
      }
      if (random() < 0.28) {
        go(haunts[Math.floor(random() * 3)]!, Math.max(hour(18.8, 0.5), here.from + 1200), 0);
        go(home, Math.max(hour(20.8, 0.5), here.from + 1800), 0);
      }
    }
    here.to = START + (days + 1) * DAY;
    stays.push(here);
    return { id: `P${String(n + 1).padStart(3, "0")}`, home, work, days: stays };
  });
}

/** Where someone really is: at a place, or evenly on the way to the next. */
export function whereabouts({ days }: Someone, t: number): LngLat {
  const i = days.findIndex((s) => t <= s.to);
  if (i < 0) return days.at(-1)!.at;
  const [now, before] = [days[i]!, days[i - 1]];
  return t >= now.from || !before ? now.at : lerp(before.at, now.at, (t - before.to) / (now.from - before.to));
}

/** Mostly the closest tower, and sometimes the second or third: load, walls and weather decide as well. */
function connect(random: () => number, towers: readonly Tower[], at: LngLat): Tower {
  let [best, least] = [towers[0]!, Infinity];
  for (const tower of towers) {
    const d = haversine(tower.at, at);
    if (d > 6000 && least < Infinity) continue;
    const felt = (d + 80) * Math.exp(0.28 * normal(random));
    if (felt < least) [best, least] = [tower, felt];
  }
  return best;
}

/** How lively the phone is in each hour of the day. */
const RHYTHM = [0.12, 0.06, 0.04, 0.03, 0.08, 0.3, 0.6, 0.9, 1.05, 1.15, 1.2, 1.3, 1.35, 1.2, 1.15, 1.2, 1.35, 1.55, 1.75, 1.85, 1.7, 1.25, 0.75, 0.32];
const stamp = (t: number) => new Date(Math.round(t) * 1000).toISOString().slice(0, 19).replace("T", " ");

export function buildPhoneExample(): Example {
  const towers = buildTowers();
  const people = buildPeople(180, 14);
  const cdr: [number, string, string][] = [];
  const mpd: [number, string, Tower][] = [];
  people.forEach((person, n) => {
    const random = seeded(`calls|${n}`);
    // Some hardly use their phone, some all the time.
    const perDay = 9 * Math.exp(0.45 * normal(random));
    const scale = perDay / RHYTHM.reduce((a, b) => a + b, 0) / 1.7;
    for (let h = 0; h < 14 * 24; h++) {
      if (random() >= 1 - Math.exp(-scale * RHYTHM[h % 24]!)) continue;
      let t = START + (h + random()) * HOUR;
      // One call is often followed by another.
      do {
        cdr.push([t, person.id, connect(random, towers, whereabouts(person, t)).id]);
        t += 40 + 900 * random() ** 2;
      } while (random() < 0.41);
    }
    if (n >= 60) return;
    const signals = seeded(`signals|${n}`);
    for (let t = START + signals() * 1200; t < START + 7 * DAY; t += 1200 + 360 * normal(signals) * 0.6) {
      // The phone is off, or out of reach, for a few hours now and then.
      if (signals() < 0.012) t += 3 * HOUR * signals() + HOUR;
      if (t < START + 7 * DAY) mpd.push([t, person.id, connect(signals, towers, whereabouts(person, t))]);
    }
  });
  const inOrder = <T extends readonly [number, string, unknown]>(rows: T[]) => rows.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
  return {
    towers, people,
    cdr: `subscriber_id,start_time,cell_id\n${inOrder(cdr).map(([t, id, cell]) => `${id},${stamp(t)},${cell}`).join("\n")}\n`,
    towerFile: `cell_id,latitude,longitude\n${towers.map((x) => `${x.id},${x.at[1]},${x.at[0]}`).join("\n")}\n`,
    mpd: `id_pengguna;waktu;lintang;bujur\n${inOrder(mpd).map(([t, id, x]) => `${id};${stamp(t)};${x.at[1]};${x.at[0]}`).join("\n")}\n`,
    truth: people.map(({ id, home, work }) => ({ id, home: round(home), work: work && round(work) })),
  };
}
const round = ([lng, lat]: LngLat): LngLat => [Number(lng.toFixed(5)), Number(lat.toFixed(5))];
