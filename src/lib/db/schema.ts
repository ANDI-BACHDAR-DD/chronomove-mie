import { boolean, doublePrecision, integer, jsonb, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { City, Mode, PlaceCategory } from "../dataset/modes";
import type { Point } from "../dataset/simulate";
import type { Benchmark } from "../lab/benchmark";
import type { Reporting } from "../privacy/sandbox";
import type { DropoutPattern } from "../lab/dropout";

// Mirrors supabase/migrations, which is the source of truth. Geometry never travels through Drizzle: it is written and read
// with the PostGIS functions in src/lib/db/geo.ts.
export const chronomove = pgSchema("chronomove");
const at = (name: string) => timestamp(name, { withTimezone: true });
const owned = { ownerId: uuid("owner_id").notNull(), isSample: boolean("is_sample").notNull().default(false), sessionKey: text("session_key"), createdAt: at("created_at").notNull().defaultNow() };

export const profiles = chronomove.table("profiles", {
  id: uuid("id").primaryKey(), email: text("email").notNull(), fullName: text("full_name").notNull(), affiliation: text("affiliation"), createdAt: at("created_at").notNull().defaultNow(),
});

export const studyAreas = chronomove.table("study_areas", {
  id: uuid("id").primaryKey().defaultRandom(), name: text("name").notNull(), cityCode: text("city_code").$type<City>().notNull(), description: text("description").notNull(),
  centerLat: doublePrecision("center_lat").notNull(), centerLng: doublePrecision("center_lng").notNull(), zoomLevel: doublePrecision("zoom_level").notNull(), datasetVersion: integer("dataset_version"), ...owned,
});

export const spatialPois = chronomove.table("spatial_pois", {
  id: uuid("id").primaryKey().defaultRandom(), studyAreaId: uuid("study_area_id").notNull(), key: text("key").notNull(), name: text("name").notNull(), category: text("category").$type<PlaceCategory>().notNull(),
  landmarkSalienceScore: doublePrecision("landmark_salience_score").notNull(), osmRef: text("osm_ref"), zoneName: text("zone_name"),
});

export const networkLines = chronomove.table("network_lines", {
  id: uuid("id").primaryKey().defaultRandom(), studyAreaId: uuid("study_area_id").notNull(), key: text("key").notNull(), profile: text("profile").notNull(), source: text("source").notNull(), lengthM: doublePrecision("length_m").notNull(),
});

export const trajectories = chronomove.table("trajectories", {
  id: uuid("id").primaryKey().defaultRandom(), studyAreaId: uuid("study_area_id").notNull(), agentLabel: text("agent_label").notNull(), title: text("title").notNull(), source: text("source").$type<"SIMULATED" | "UPLOADED">().notNull(),
  primaryMode: text("primary_mode").$type<Mode>().notNull(), pointsJson: jsonb("points_json").$type<Point[]>().notNull(),
  pointCount: integer("point_count").notNull(), totalDistanceM: doublePrecision("total_distance_m").notNull(), durationSeconds: integer("duration_seconds").notNull(), startedAt: at("started_at").notNull(), ...owned,
});

export const benchmarkRuns = chronomove.table("benchmark_runs", {
  id: uuid("id").primaryKey().defaultRandom(), studyAreaId: uuid("study_area_id").notNull(), trajectoryId: uuid("trajectory_id").notNull(), dropoutRate: doublePrecision("dropout_rate").notNull(),
  dropoutPattern: text("dropout_pattern").$type<DropoutPattern>().notNull(), seed: text("seed").notNull(), hiddenPoints: integer("hidden_points").notNull(), gaps: integer("gaps").notNull(),
  metricsByMethod: jsonb("metrics_by_method").$type<Benchmark["metrics"]>().notNull(), statisticalTests: jsonb("statistical_tests").$type<Benchmark["tests"]>().notNull(), ...owned,
});

export const privacyExperiments = chronomove.table("privacy_experiments", {
  id: uuid("id").primaryKey().defaultRandom(), studyAreaId: uuid("study_area_id").notNull(), epsilon: doublePrecision("epsilon").notNull(), adaptiveMode: boolean("adaptive_mode").notNull(),
  reidentificationRiskPct: doublePrecision("reidentification_risk_pct").notNull(), utilityRetentionPct: doublePrecision("utility_retention_pct").notNull(),
  reporting: text("reporting").$type<Reporting>().notNull(), seed: text("seed").notNull(), ...owned,
});
