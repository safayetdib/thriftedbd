"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useRouter } from "@/i18n/navigation";
import {
  type FacetOption,
  type FilterFacets,
  formatRange,
  MEASUREMENT_KEYS,
  parseRange,
} from "@/lib/filters";
import { localize } from "@/lib/localize";
import { cn } from "@/lib/utils";
import type { IColor } from "@/models/Color";
import { FunnelSimpleIcon } from "@phosphor-icons/react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

interface FilterSidebarProps {
  categories: unknown[];
  /** Colors used by products in scope (see `facets.colors` for order and counts). */
  colors: IColor[];
  facets: FilterFacets;
  activeCategory?: unknown;
  currentParams: Record<string, string | undefined>;
}

type SetParams = (updates: Record<string, string | null>) => void;

function countActiveFilters(params: Record<string, string | undefined>) {
  let count = 0;
  if (params.sizes) count += params.sizes.split(",").length;
  if (params.conditions) count += params.conditions.split(",").length;
  if (params.colors) count += params.colors.split(",").length;
  if (params.minPrice || params.maxPrice) count += 1;
  if (params.brands) count += 1;
  for (const key of MEASUREMENT_KEYS) if (params[key]) count += 1;
  return count;
}

const splitParam = (value: string | undefined) => (value ? value.split(",") : []);

/**
 * Keeps a selected value visible even if it isn't in the current facets (e.g.
 * after switching category), so the shopper can still untick it.
 */
function withSelected(options: FacetOption[], selected: string[]) {
  const missing = selected.filter((v) => !options.some((o) => o.value === v));
  return [...options, ...missing.map((value) => ({ value, count: 0 }))];
}

function Divider() {
  return <div className="bg-hairline h-px" />;
}

const rangeInputClass =
  "bg-soft-cloud text-caption-md placeholder:text-mute focus:border-ink-900 w-full min-w-0 rounded-md border border-transparent px-3 py-2 outline-none focus:bg-white";

/** Min–max number pair that applies on blur or Enter. */
function RangeInputs({
  min,
  max,
  placeholderMin,
  placeholderMax,
  label,
  onCommit,
}: {
  min: string;
  max: string;
  placeholderMin: string;
  placeholderMax: string;
  label: string;
  onCommit: (min: string, max: string) => void;
}) {
  const [draftMin, setDraftMin] = useState(min);
  const [draftMax, setDraftMax] = useState(max);
  const commit = () => {
    if (draftMin !== min || draftMax !== max) onCommit(draftMin, draftMax);
  };

  return (
    <div className="flex items-center gap-2">
      <input
        type="number"
        min={0}
        inputMode="decimal"
        aria-label={`${label} minimum`}
        placeholder={placeholderMin}
        value={draftMin}
        onChange={(e) => setDraftMin(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        className={rangeInputClass}
      />
      <span className="text-mute text-caption-md">-</span>
      <input
        type="number"
        min={0}
        inputMode="decimal"
        aria-label={`${label} maximum`}
        placeholder={placeholderMax}
        value={draftMax}
        onChange={(e) => setDraftMax(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        className={rangeInputClass}
      />
    </div>
  );
}

function Count({ value }: { value: number }) {
  return value > 0 ? <span className="text-mute text-caption-sm ml-auto">{value}</span> : null;
}

function FilterContent({
  colors,
  facets,
  currentParams,
  setParams,
  onClearAll,
}: {
  colors: IColor[];
  facets: FilterFacets;
  currentParams: Record<string, string | undefined>;
  setParams: SetParams;
  onClearAll: () => void;
}) {
  const locale = useLocale();
  const t = useTranslations("filters");
  const tEnum = useTranslations("enums");

  const currentSizes = splitParam(currentParams.sizes);
  const currentConditions = splitParam(currentParams.conditions);
  const currentColors = splitParam(currentParams.colors);

  const sizes = withSelected(facets.sizes, currentSizes);
  const conditions = withSelected(facets.conditions, currentConditions);
  const colorOptions = withSelected(facets.colors, currentColors).flatMap((option) => {
    const color = colors.find((c) => c._id.toString() === option.value);
    return color ? [{ ...option, name: localize(color.name, locale) }] : [];
  });
  const activeMeasurements = MEASUREMENT_KEYS.filter((key) => currentParams[key]);
  const measurements = [
    // A range only helps when items differ (same rule as price).
    ...facets.measurements.filter((m) => m.min !== m.max || currentParams[m.key]),
    // Keep an applied range editable even if no item in scope has it any more.
    ...activeMeasurements
      .filter((key) => !facets.measurements.some((m) => m.key === key))
      .map((key) => ({ key, min: 0, max: 0 })),
  ];

  const toggle = (param: string, current: string[], value: string) => {
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
    setParams({ [param]: next.length ? next.join(",") : null });
  };

  return (
    <>
      <div className="flex items-center justify-between">
        <h3 className={cn("text-heading-md text-ink-900")}>Filters</h3>
        <button onClick={onClearAll} className="text-caption-md text-mute hover:text-ink-900">
          Clear all
        </button>
      </div>

      {/* Price range - placeholders show the cheapest/dearest item in scope. */}
      {facets.price && facets.price.min !== facets.price.max && (
        <>
          <Divider />
          <div>
            <h3 className="text-heading-md text-ink-900 mb-3">{t("priceRange")}</h3>
            <RangeInputs
              key={`${currentParams.minPrice}-${currentParams.maxPrice}`}
              label={t("priceRange")}
              min={currentParams.minPrice ?? ""}
              max={currentParams.maxPrice ?? ""}
              placeholderMin={`৳${facets.price.min}`}
              placeholderMax={`৳${facets.price.max}`}
              onCommit={(min, max) => setParams({ minPrice: min || null, maxPrice: max || null })}
            />
            {(currentParams.minPrice || currentParams.maxPrice) && (
              <button
                onClick={() => setParams({ minPrice: null, maxPrice: null })}
                className="text-caption-md text-mute hover:text-ink-900 mt-2"
              >
                {t("clear")}
              </button>
            )}
          </div>
        </>
      )}

      {/* Sizes - Nike filter chips: white pill, ink fill when active. Built from
          real products, so custom labels (e.g. `Free size`) sit beside S/M/L. */}
      {sizes.length > 0 && (
        <>
          <Divider />
          <div>
            <h3 className="text-heading-md text-ink-900 mb-3">{t("size")}</h3>
            <div className="flex flex-wrap gap-2">
              {sizes.map((size) => (
                <button
                  key={size.value}
                  onClick={() => toggle("sizes", currentSizes, size.value)}
                  aria-pressed={currentSizes.includes(size.value)}
                  className={cn(
                    "text-caption-sm rounded-pill px-4 py-2 transition-colors",
                    currentSizes.includes(size.value)
                      ? "bg-ink-900 text-white"
                      : "border-hairline text-ink-900 hover:border-ink-900 border bg-white",
                  )}
                >
                  {size.value}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Measured items (chest, length…) - one inch range per measurement in use. */}
      {measurements.length > 0 && (
        <>
          <Divider />
          <div>
            <h3 className="text-heading-md text-ink-900 mb-3">{t("measurements")}</h3>
            <div className="space-y-3">
              {measurements.map(({ key, min, max }) => {
                const applied = parseRange(currentParams[key]);
                const label = t(`measurement.${key}`);
                return (
                  <div key={key}>
                    <p className="text-caption-md text-charcoal mb-1.5">{label}</p>
                    <RangeInputs
                      key={currentParams[key] ?? ""}
                      label={label}
                      min={applied?.min?.toString() ?? ""}
                      max={applied?.max?.toString() ?? ""}
                      placeholderMin={max ? `${min}"` : "Min"}
                      placeholderMax={max ? `${max}"` : "Max"}
                      onCommit={(lo, hi) => setParams({ [key]: formatRange(lo, hi) || null })}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {conditions.length > 0 && (
        <>
          <Divider />
          <div>
            <h3 className="text-heading-md text-ink-900 mb-3">{t("condition")}</h3>
            <div className="space-y-2">
              {conditions.map((cond) => (
                <label key={cond.value} className="flex cursor-pointer items-center gap-2.5">
                  <Checkbox
                    checked={currentConditions.includes(cond.value)}
                    onCheckedChange={() => toggle("conditions", currentConditions, cond.value)}
                  />
                  <span className="text-body-sm text-charcoal">
                    {tEnum(`condition.${cond.value}`)}
                  </span>
                  <Count value={cond.count} />
                </label>
              ))}
            </div>
          </div>
        </>
      )}

      {colorOptions.length > 0 && (
        <>
          <Divider />
          <div>
            <h3 className="text-heading-md text-ink-900 mb-3">{t("color")}</h3>
            <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
              {colorOptions.map((color) => (
                <label key={color.value} className="flex cursor-pointer items-center gap-2.5">
                  <Checkbox
                    checked={currentColors.includes(color.value)}
                    onCheckedChange={() => toggle("colors", currentColors, color.value)}
                  />
                  <span className="text-body-sm text-charcoal">{color.name}</span>
                  <Count value={color.count} />
                </label>
              ))}
            </div>
          </div>
        </>
      )}
    </>
  );
}

/** URL-param filter state, shared by the desktop rail and mobile sheet. Both stay
 * in sync because the source of truth is the query string. */
function useFilterState(currentParams: Record<string, string | undefined>) {
  const router = useRouter();

  const setParams: SetParams = (updates) => {
    const params = new URLSearchParams(
      Object.entries(currentParams).filter((e): e is [string, string] => Boolean(e[1])),
    );
    for (const [key, value] of Object.entries(updates)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    params.set("page", "1");
    router.push(`/products?${params.toString()}`);
  };

  // Keep the category and search - "Clear all" resets filters, not where you are.
  const handleClearAll = () => {
    const params = new URLSearchParams();
    if (currentParams.category) params.set("category", currentParams.category);
    if (currentParams.q) params.set("q", currentParams.q);
    const query = params.toString();
    router.push(query ? `/products?${query}` : "/products");
  };

  return { setParams, handleClearAll };
}

export function FilterSidebar({ colors, facets, currentParams }: FilterSidebarProps) {
  const state = useFilterState(currentParams);

  return (
    // Desktop sidebar
    // Nike's PLP rail is a plain ~220px column - no container border, no card.
    <aside className="hidden w-[220px] shrink-0 md:block">
      <div className="sticky top-24 flex flex-col gap-6 bg-white">
        <FilterContent
          colors={colors}
          facets={facets}
          currentParams={currentParams}
          setParams={state.setParams}
          onClearAll={state.handleClearAll}
        />
      </div>
    </aside>
  );
}

/** Mobile filter trigger + sheet. Rendered in the PLP toolbar row - NOT inside
 * the sidebar+grid flex row, where it would reserve a column and squeeze the
 * product grid on small screens. */
export function MobileFilters({ colors, facets, currentParams }: FilterSidebarProps) {
  const state = useFilterState(currentParams);
  const activeCount = countActiveFilters(currentParams);

  return (
    <div className="md:hidden">
      <Sheet>
        <SheetTrigger
          render={
            <button className="border-hairline hover:border-ink-900 text-caption-md rounded-pill text-ink-900 flex items-center gap-2 border bg-white px-4 py-2 transition-colors">
              <FunnelSimpleIcon size={16} />
              Filters
              {activeCount > 0 && (
                <span className="bg-ink-900 text-caption-sm flex size-5 items-center justify-center rounded-full text-white">
                  {activeCount}
                </span>
              )}
            </button>
          }
        />
        <SheetContent side="left" className="w-72 max-w-[85vw]">
          <SheetHeader className="mb-2">
            <SheetTitle>Filters</SheetTitle>
          </SheetHeader>
          <div className="flex flex-col gap-5 overflow-y-auto pr-2">
            <FilterContent
              colors={colors}
              facets={facets}
              currentParams={currentParams}
              setParams={state.setParams}
              onClearAll={state.handleClearAll}
            />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
