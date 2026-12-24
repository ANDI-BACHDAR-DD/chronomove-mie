import type { City, Mode } from "./modes";

/**
 * What the ten simulated travellers do. Routes are ids from data/routes.source.json, places keys from
 * data/places.source.json. Times are local. A stay lasts until a clock time or for some minutes.
 */
export type Step =
  | { go: string; mode: Mode; back?: true; tram?: { leaves: string } }
  | { stay: string; until: string }
  | { stay: string; minutes: number };

export type Plan = { label: string; city: City; title: string; date: string; starts: string; primary: Mode; steps: Step[] };

export const UTC_OFFSET: Record<City, string> = { ZRH: "+01:00", JOG: "+07:00" };

/**
 * Tram line 14 from Triemliplatz to the main station: stops and minutes after departure, from the timetable of
 * opentransportdata.swiss for the 07:36 departure on 29 December 2026.
 */
export const TRAM_14: { at: [number, number]; arrives: number; leaves: number }[] = [
  { at: [8.49534, 47.36781], arrives: 0, leaves: 0 },
  { at: [8.502159, 47.368916], arrives: 2, leaves: 2 },
  { at: [8.506767, 47.369453], arrives: 3, leaves: 3 },
  { at: [8.509786, 47.3698], arrives: 4, leaves: 4 },
  { at: [8.51416, 47.370293], arrives: 5, leaves: 5 },
  { at: [8.519631, 47.369965], arrives: 6, leaves: 7 },
  { at: [8.524384, 47.371326], arrives: 8, leaves: 9 },
  { at: [8.527079, 47.372707], arrives: 10, leaves: 10 },
  { at: [8.530294, 47.373596], arrives: 11, leaves: 11 },
  { at: [8.53457, 47.37634], arrives: 13, leaves: 13 },
  { at: [8.537472, 47.376076], arrives: 15, leaves: 15 },
  { at: [8.539771, 47.377083], arrives: 16, leaves: 16 },
];

const weekday = "2026-12-15";
const saturday = "2026-12-19";

export const PLANS: Plan[] = [
  { label: "ZRH-01", city: "ZRH", title: "Commuter by tram: Albisrieden to ETH and back", date: weekday, starts: "07:12", primary: "RAIL_TRANSIT", steps: [
    { stay: "home-01", until: "07:26" }, { go: "zrh-home-triemli", mode: "WALK" }, { go: "zrh-tram-14", mode: "RAIL_TRANSIT", tram: { leaves: "07:36" } }, { go: "zrh-hb-eth", mode: "WALK" },
    { stay: "eth", until: "17:32" }, { go: "zrh-hb-eth", mode: "WALK", back: true }, { go: "zrh-tram-14", mode: "RAIL_TRANSIT", back: true, tram: { leaves: "17:54" } }, { go: "zrh-home-triemli", mode: "WALK", back: true }, { stay: "home-01", minutes: 15 },
  ] },
  { label: "ZRH-02", city: "ZRH", title: "Commuter by bicycle: Seefeld to ETH along Limmatquai", date: weekday, starts: "07:40", primary: "BIKE", steps: [
    { stay: "home-02", until: "07:52" }, { go: "zrh-seefeld-eth", mode: "BIKE" }, { stay: "eth", until: "16:45" }, { go: "zrh-seefeld-eth", mode: "BIKE", back: true }, { stay: "home-02", minutes: 15 },
  ] },
  { label: "ZRH-03", city: "ZRH", title: "Hiker: Triemli to Uetliberg and along the ridge to Felsenegg", date: saturday, starts: "09:30", primary: "WALK", steps: [
    { stay: "triemli", minutes: 5 }, { go: "zrh-triemli-utokulm", mode: "WALK" }, { stay: "utokulm", minutes: 35 }, { go: "zrh-ridge", mode: "WALK" }, { stay: "felsenegg", minutes: 20 },
  ] },
  { label: "ZRH-04", city: "ZRH", title: "Shift worker by car: Höngg to the University Hospital", date: weekday, starts: "06:10", primary: "CAR", steps: [
    { stay: "home-04", until: "06:22" }, { go: "zrh-hoengg-hospital", mode: "CAR" }, { stay: "hospital", until: "15:40" }, { go: "zrh-hoengg-hospital", mode: "CAR", back: true }, { stay: "home-04", minutes: 15 },
  ] },
  { label: "ZRH-05", city: "ZRH", title: "Visitor on foot: old town, Grossmünster and Polyterrasse", date: saturday, starts: "14:00", primary: "WALK", steps: [
    { stay: "hb", minutes: 6 }, { go: "zrh-oldtown", mode: "WALK" }, { stay: "polyterrasse", minutes: 25 }, { go: "zrh-net-foot-lindenhof", mode: "WALK" }, { stay: "hb", minutes: 12 },
  ] },
  { label: "JOG-01", city: "JOG", title: "Student by motorcycle: Condongcatur, UGM and an evening at Malioboro", date: weekday, starts: "06:35", primary: "MOTORCYCLE", steps: [
    { stay: "home-01", until: "06:48" }, { go: "jog-home-ugm", mode: "MOTORCYCLE" }, { stay: "ugm", until: "16:20" }, { go: "jog-ugm-malioboro", mode: "MOTORCYCLE" }, { stay: "malioboro", minutes: 95 }, { go: "jog-net-car-ringroad", mode: "MOTORCYCLE" }, { stay: "home-01", minutes: 15 },
  ] },
  { label: "JOG-02", city: "JOG", title: "Visitor on foot: station, Malioboro, Kilometre Zero, Kraton", date: saturday, starts: "08:20", primary: "WALK", steps: [
    { stay: "station", minutes: 8 }, { go: "jog-malioboro-walk", mode: "WALK" }, { stay: "kraton", minutes: 70 }, { go: "jog-malioboro-walk", mode: "WALK", back: true }, { stay: "station", minutes: 12 },
  ] },
  { label: "JOG-03", city: "JOG", title: "Student by bicycle: Kotabaru to UGM", date: weekday, starts: "07:05", primary: "BIKE", steps: [
    { stay: "home-03", until: "07:16" }, { go: "jog-kotabaru-ugm", mode: "BIKE" }, { stay: "ugm", until: "15:10" }, { go: "jog-kotabaru-ugm", mode: "BIKE", back: true }, { stay: "home-03", minutes: 15 },
  ] },
  { label: "JOG-04", city: "JOG", title: "Family by car: UGM to Kaliurang on the slope of Merapi", date: saturday, starts: "08:00", primary: "CAR", steps: [
    { stay: "ugm", minutes: 10 }, { go: "jog-ugm-kaliurang", mode: "CAR" }, { stay: "taman-kaliurang", minutes: 150 }, { go: "jog-ugm-kaliurang", mode: "CAR", back: true }, { stay: "ugm", minutes: 12 },
  ] },
  { label: "JOG-05", city: "JOG", title: "Trail runner: Kaliurang towards Kinahrejo and back", date: saturday, starts: "05:50", primary: "TRAIL_RUN", steps: [
    { stay: "tlogo-putri", minutes: 5 }, { go: "jog-kaliurang-trail", mode: "TRAIL_RUN" }, { stay: "kinahrejo", minutes: 12 }, { go: "jog-kaliurang-trail", mode: "TRAIL_RUN", back: true }, { stay: "tlogo-putri", minutes: 12 },
  ] },
];
