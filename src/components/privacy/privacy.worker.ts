import type { City } from "@/lib/dataset/modes";
import { outcomeOf } from "@/lib/privacy/outcome";
import type { PrivacySetup } from "@/lib/privacy/sandbox";
import { serve } from "../serve";

export type PrivacyQuestion = { city: City; setup: PrivacySetup };
serve(({ city, setup }: PrivacyQuestion) => outcomeOf(city, setup));
