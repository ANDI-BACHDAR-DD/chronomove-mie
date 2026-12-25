import type { City } from "../dataset/modes";

/** Every number the simulator starts from, with the place it was read. Nothing here was measured by this site. */

export const TRAVEL = ["CAR", "MOTO", "PT", "BIKE", "WALK"] as const;
/** The ways of travelling the simulator counts. Motorcycles only play a part in Yogyakarta. */
export type Travel = (typeof TRAVEL)[number];
export type Split = Record<Travel, number>;
/** Where new riders come from, or where drivers go. NEW: a trip nobody made before, or one that is no longer made. */
export type Flow = Partial<Record<Travel | "NEW", number>>;
export type Range = readonly [low: number, high: number];

export const SOURCES = {
  zurich2023: { short: "City of Zurich, 2023", title: "Modalsplit: Bilanz in Zeiten der Pandemie (Swiss microcensus)", url: "https://www.stadt-zuerich.ch/artikel/de/statistik-und-daten/modalsplit-bilanz-in-zeiten-der-pandemie.html" },
  zurichReport: { short: "Six Swiss cities, 2023", title: "Städtevergleich Mobilität 2021, page 19 (Swiss microcensus)", url: "https://www.stadt-zuerich.ch/content/dam/web/de/aktuell/publikationen/2023/staedtevergleich-mobilitaet-2021/staedtevergleich-mobilitaet-2021.pdf" },
  zurich2025: { short: "City of Zurich, 2025", title: "Umweltbericht, chapter on mobility", url: "https://www.stadt-zuerich.ch/artikel/de/dossier/2025/umweltbericht/die-wichtigsten-treiber/mobilitaet.html" },
  risdiyanto: { short: "Risdiyanto et al., 2021", title: "Studi mode share angkutan pada hari kerja dan hari libur di perkotaan Yogyakarta", url: "https://e-journal.janabadra.ac.id/index.php/TS/article/download/1365/926" },
  zhaw2023: { short: "mobitool 3.0, in ZHAW, 2023", title: "Factors of mobitool 3.0 as listed in the notes to the ZHAW sustainability report 2023", url: "https://www.zhaw.ch/storage/external/hochschule/ZHAWsustainable/20231122_NHB-Erlaeuterungen.pdf" },
  zhaw2026: { short: "mobitool 3.0, in ZHAW, 2026", title: "Factors of mobitool 3.0 as listed in the notes to the ZHAW sustainability report 2026", url: "https://sustainability.zhaw.ch/fileadmin/user_upload/datahub/20260826_NHB-Erl%C3%A4uterungen.pdf" },
  mobitool: { short: "mobitool, background report", title: "mobitool Grundlagenbericht: Hintergrund, Methodik & Emissionsfaktoren", url: "https://www.researchgate.net/publication/312196766_mobitool_Grundlagenbericht_Hintergrund_Methodik_Emissionsfaktoren" },
  wri: { short: "Rizki et al., 2020", title: "Indonesia Zero Emissions Application (EMISI), WRI Indonesia", url: "https://wri-indonesia.org/sites/default/files/TN_Indonesia%20Zero%20Emissions%20Application%20(EMISI).pdf" },
  kraus: { short: "Kraus and Koch, 2021", title: "Provisional COVID-19 infrastructure induces large, rapid increases in cycling", url: "https://doi.org/10.1073/pnas.2024399118" },
  bigazzi: { short: "Bigazzi and Wong, 2020", title: "Electric bicycle mode substitution for driving, public transit, conventional cycling, and walking", url: "https://doi.org/10.1016/j.trd.2020.102412" },
  dunkerley: { short: "Dunkerley et al., 2018", title: "Bus fare and journey time elasticities and diversion factors for all modes", url: "https://www.rand.org/pubs/research_reports/RR2367.html" },
  paulley: { short: "Paulley et al., 2006", title: "The demand for public transport: The effects of fares, quality of service, income and car ownership", url: "https://doi.org/10.1016/j.tranpol.2005.12.004" },
  holmgren: { short: "Holmgren, 2013", title: "An analysis of the determinants of local public transport demand focusing the effects of income changes", url: "https://doi.org/10.1007/s12544-013-0094-0" },
  kuss: { short: "Kuss and Nicholas, 2022", title: "A dozen effective interventions to reduce car use in European cities", url: "https://doi.org/10.1016/j.cstp.2022.02.001" },
  munawar: { short: "Munawar, UGM, 2010", title: "Interviews with passengers of Trans Jogja, as reported by Universitas Gadjah Mada", url: "https://ugm.ac.id/id/berita/2818-pakar-ugm-ciptakan-sistem-transportasi-ideal-trans-jogja-perlu-bersinergi-dengan-angkutan-umum-lain/" },
} as const;
export type SourceKey = keyof typeof SOURCES;

/** Shares of a published list, scaled to sum to one. */
export function toOne<K extends string>(parts: Partial<Record<K, number>>): Partial<Record<K, number>> {
  const total = Object.values<number | undefined>(parts).reduce<number>((s, v) => s + (v ?? 0), 0);
  return Object.fromEntries(Object.entries<number | undefined>(parts).map(([k, v]) => [k, (v ?? 0) / total])) as Partial<Record<K, number>>;
}

/** Persons counted at four crossings on weekdays in March 2020, in percent: private and hired motorcycles, cars, Trans Jogja, bicycles. */
const JOG_COUNT = { MOTO: 70.74 + 4.21, CAR: 20.09, PT: 0.64, BIKE: 0.42 };
/** Kilometres per litre and kilograms of CO2 per litre, and persons per vehicle in the same counts. */
export const JOG_VEHICLES = { MOTO: { kmPerLitre: 28, kgPerLitre: 2.41, persons: 1.27 }, CAR: { kmPerLitre: 9.8, kgPerLitre: 2.41, persons: 1.52 }, PT: { kmPerLitre: [4, 3.5] as Range, kgPerLitre: 2.68, persons: 5.17 } } as const;
const gramsPerPerson = (v: { kgPerLitre: number; persons: number }, kmPerLitre: number) => (1000 * v.kgPerLitre) / kmPerLitre / v.persons;

export type CityFacts = {
  split: Split; /** Grams of CO2 for one person over one kilometre. */ grams: { CAR: number; MOTO: number; PT: Range; BIKE: number; NEW_BIKE: Range };
  /** How much fuller the vehicles can get before more of them are needed. */ room: number;
  /** Where riders come from and drivers go: two answers, and the draws lie between them. */
  toPt: readonly [Flow, Flow]; toBike: readonly [Flow, Flow]; fromCar: Flow;
  scope: string; corridor: { route: string; name: string; zone: string };
};

const ZRH_SPLIT: Split = { CAR: 0.285, MOTO: 0, PT: 0.33, BIKE: 0.09, WALK: 0.295 };
const JOG_SPLIT: Split = { WALK: 0, ...(toOne(JOG_COUNT) as Record<"MOTO" | "CAR" | "PT" | "BIKE", number>) };
/** What comes from other modes when nothing but their size matters. */
const bySize = (split: Split, to: Travel): Flow => toOne(Object.fromEntries(Object.entries(split).filter(([k]) => k !== to)) as Flow);

/** Metropolitan cycling (Table 30) with taxis counted as cars. And e-bikes, without those who cycled before. */
const TO_BIKE = [{ PT: 0.45, CAR: 0.19, WALK: 0.19, NEW: 0.17 }, toOne<Travel>({ PT: 0.33, CAR: 0.24, WALK: 0.1 })] as const satisfies readonly [Flow, Flow];
/** Metropolitan, Table 27: 0.30 bus, 0.11 rail and 0.22 light rail together. Taxis stay cars. */
const FROM_CAR: Flow = { PT: 0.63, BIKE: 0.05, WALK: 0.08, CAR: 0.08, NEW: 0.16 };

export const FACTS: Record<City, CityFacts> = {
  ZRH: {
    split: ZRH_SPLIT, grams: { CAR: 266, MOTO: 0, PT: [24.5, 42], BIKE: 5.6, NEW_BIKE: [5.6, 11.8] }, room: 0.7 / 0.29,
    // Commuters to buses in British cities (Table 26) without those who used another bus or train before, taxis as cars.
    toPt: [toOne<Travel | "NEW">({ CAR: 0.37, BIKE: 0.07, WALK: 0.14, NEW: 0.1 }), bySize(ZRH_SPLIT, "PT")], toBike: TO_BIKE, fromCar: FROM_CAR,
    scope: "life cycle: fuel or power, vehicles and roads", corridor: { route: "zrh-seefeld-eth", name: "Seefeld to ETH along Limmatquai", zone: "eth" },
  },
  JOG: {
    split: JOG_SPLIT,
    grams: { CAR: gramsPerPerson(JOG_VEHICLES.CAR, JOG_VEHICLES.CAR.kmPerLitre), MOTO: gramsPerPerson(JOG_VEHICLES.MOTO, JOG_VEHICLES.MOTO.kmPerLitre), PT: [gramsPerPerson(JOG_VEHICLES.PT, 4), gramsPerPerson(JOG_VEHICLES.PT, 3.5)], BIKE: 0, NEW_BIKE: [0, 0] },
    room: 0.7 / 0.3,
    // Interviews on Trans Jogja: 59% came from motorcycles, 8% from cars, 21% from other public transport. The rest was not stated.
    toPt: [toOne<Travel | "NEW">({ MOTO: 0.59, CAR: 0.08, NEW: 0.12 }), bySize(JOG_SPLIT, "PT")], toBike: TO_BIKE, fromCar: FROM_CAR,
    scope: "fuel burnt on the road only", corridor: { route: "jog-ugm-malioboro", name: "UGM to Malioboro", zone: "ugm" },
  },
};
