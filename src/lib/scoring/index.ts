import type { ScoringRubricSource } from "@/types/scoring";
import { CodeDefaultRubricSource } from "./rubric";

export * from "./rubric";
export * from "./engine";

let cachedRubricSource: ScoringRubricSource | null = null;

/**
 * Returns the active ScoringRubricSource. Always `CodeDefaultRubricSource`
 * in Milestone 4 — no environment variable selects a different source (a
 * Supabase-backed source is a later milestone; see
 * IMPLEMENTATION_PLAN.md and Milestone 4 Planning Review Revision 2, section
 * 1.2). Mirrors `getPropertyDataProvider()`'s caching pattern in
 * `@/lib/property-data/index.ts`.
 */
export function getScoringRubricSource(): ScoringRubricSource {
  if (!cachedRubricSource) {
    cachedRubricSource = new CodeDefaultRubricSource();
  }
  return cachedRubricSource;
}
