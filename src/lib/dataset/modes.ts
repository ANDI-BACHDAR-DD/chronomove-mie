export const MODES = ["WALK", "BIKE", "RAIL_TRANSIT", "CAR", "MOTORCYCLE", "TRAIL_RUN"] as const;
export type Mode = (typeof MODES)[number];
/** STAY marks points at which someone is not travelling. */
export type PointMode = Mode | "STAY";

export const MODE_NAME: Record<PointMode, string> = {
  WALK: "On foot", BIKE: "Bicycle", RAIL_TRANSIT: "Tram", CAR: "Car", MOTORCYCLE: "Motorcycle", TRAIL_RUN: "Trail run", STAY: "Stay",
};

export const CITIES = ["ZRH", "JOG"] as const;
export type City = (typeof CITIES)[number];
export const isCity = (value: unknown): value is City => CITIES.includes(value as City);

export const PLACE_CATEGORIES = ["HOME", "WORK_EDU", "TRANSIT_HUB", "RECREATION", "LANDMARK"] as const;
export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];
export const CATEGORY_NAME: Record<PlaceCategory, string> = { HOME: "Home", WORK_EDU: "Work or study", TRANSIT_HUB: "Transit", RECREATION: "Recreation", LANDMARK: "Landmark" };
