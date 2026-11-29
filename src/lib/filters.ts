/**
 * Shared shapes for the storefront product filters (PLP sidebar ↔ product service).
 * Measurement filters travel in the URL as `chest=40-46`, with either end optional.
 */

export const MEASUREMENT_KEYS = ["chest", "length", "sleeve", "waist"] as const;
export type MeasurementKey = (typeof MEASUREMENT_KEYS)[number];

export type NumberRange = { min?: number; max?: number };

export type FacetOption = { value: string; count: number };

/** Filter options built from the products actually in the current category/search. */
export type FilterFacets = {
  price: { min: number; max: number } | null;
  sizes: FacetOption[];
  measurements: { key: MeasurementKey; min: number; max: number }[];
  conditions: FacetOption[];
  /** `value` is the color id. */
  colors: FacetOption[];
};

export function parseRange(value: string | undefined): NumberRange | undefined {
  const match = value?.match(/^(\d+(?:\.\d+)?)?-(\d+(?:\.\d+)?)?$/);
  if (!match || (!match[1] && !match[2])) return undefined;
  const a = match[1] ? Number(match[1]) : undefined;
  const b = match[2] ? Number(match[2]) : undefined;
  if (a !== undefined && b !== undefined && a > b) return { min: b, max: a };
  return { ...(a !== undefined && { min: a }), ...(b !== undefined && { max: b }) };
}

export function formatRange(min: string, max: string) {
  return min || max ? `${min}-${max}` : "";
}
