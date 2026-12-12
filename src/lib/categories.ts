import {
  BUS_CATEGORIES,
  DEFAULT_BUS_CATEGORY_IDS,
  builtInLabel,
} from "@/constants/busCategories";
import type { BusLanguage } from "@/constants/letters";
import type { BusCategoryId, RoomCategory } from "@/types/bus";

// The shape a category id has to have, in the database and in the payload:
// lowercase slug, up to 40 characters.
const CATEGORY_ID = /^[a-z0-9_]{1,40}$/;

// The one order the categories are read in, wherever they are shown: the eight
// the app ships with, in the order the round asks for them. A category the host
// added himself is not in this map and sorts after all eight, keeping the order
// the room stored them in.
const CATEGORY_ORDER = new Map<string, number>(
  BUS_CATEGORIES.map((category, index) => [category.id, index]),
);

function canonicalRank(id: string): number {
  return CATEGORY_ORDER.get(id) ?? BUS_CATEGORIES.length;
}

/** Sorts anything with a category id into that one order, stably. */
export function sortByCategoryOrder<T extends { id: string }>(list: T[]): T[] {
  return list
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const byRank = canonicalRank(a.item.id) - canonicalRank(b.item.id);
      return byRank !== 0 ? byRank : a.index - b.index;
    })
    .map((entry) => entry.item);
}

export function isBusCategoryId(value: unknown): value is BusCategoryId {
  return BUS_CATEGORIES.some((category) => category.id === value);
}

/**
 * The category ids a room plays with: the built-in eight plus any id the host
 * defined himself, in the order they were stored and without repeats. Anything
 * unusable falls back to all eight, so a room without the setting plays exactly
 * like before.
 */
export function normalizeCategoryIds(values: unknown): string[] {
  if (!Array.isArray(values)) return [...DEFAULT_BUS_CATEGORY_IDS];

  const picked: string[] = [];

  values.forEach((value) => {
    if (typeof value !== "string") return;

    const id = value.trim().toLowerCase();

    if (CATEGORY_ID.test(id) && !picked.includes(id)) picked.push(id);
  });

  const chosen = picked.length > 0 ? picked : [...DEFAULT_BUS_CATEGORY_IDS];

  return chosen
    .map((id, index) => ({ id, index }))
    .sort((a, b) => {
      const byRank = canonicalRank(a.id) - canonicalRank(b.id);
      return byRank !== 0 ? byRank : a.index - b.index;
    })
    .map((entry) => entry.id);
}

/**
 * The categories the host typed for a room: [{ id, label }] as stored on the
 * room. Anything that is not a clean id and label is dropped rather than shown.
 */
export function normalizeCustomCategories(value: unknown): RoomCategory[] {
  if (!Array.isArray(value)) return [];

  const picked: RoomCategory[] = [];

  value.forEach((item) => {
    if (!item || typeof item !== "object") return;

    const id = (item as { id?: unknown }).id;
    const label = (item as { label?: unknown }).label;

    if (typeof id !== "string" || typeof label !== "string") return;

    const cleanId = id.trim().toLowerCase();
    const cleanLabel = label.trim();

    if (!CATEGORY_ID.test(cleanId)) return;
    if (cleanLabel.length === 0 || cleanLabel.length > 30) return;
    if (BUS_CATEGORIES.some((category) => category.id === cleanId)) return;
    if (picked.some((category) => category.id === cleanId)) return;

    picked.push({ id: cleanId, label: cleanLabel });
  });

  return picked.slice(0, 12);
}

/**
 * The categories a room plays with, ready to send to the round functions: the
 * built-in ones it picked, plus the host's own, in the room's order.
 */
export function roomCategories(
  ids: unknown,
  custom: unknown,
  language: BusLanguage = "ar",
): RoomCategory[] {
  const customList = normalizeCustomCategories(custom);

  const resolved: RoomCategory[] = [];

  normalizeCategoryIds(ids).forEach((id) => {
    const builtin = BUS_CATEGORIES.find((category) => category.id === id);

    if (builtin) {
      resolved.push({ id: builtin.id, label: builtInLabel(builtin, language) });
      return;
    }

    const own = customList.find((category) => category.id === id);

    if (own) resolved.push(own);
  });

  return resolved.length > 0 ? resolved : builtInCategories(language);
}

/**
 * The categories a round was played with (payload.categories). The payload
 * carries the label, so a custom category still reads correctly in an old round
 * after the room's list changed.
 */
export function categoriesFromPayload(value: unknown, language: BusLanguage = "ar"): RoomCategory[] {
  if (!Array.isArray(value)) return builtInCategories(language);

  const picked: RoomCategory[] = [];

  value.forEach((item) => {
    if (!item || typeof item !== "object") return;

    const id = (item as { id?: unknown }).id;
    const label = (item as { label?: unknown }).label;

    if (typeof id !== "string" || typeof label !== "string") return;

    const cleanId = id.trim().toLowerCase();
    const cleanLabel = label.trim();

    if (!CATEGORY_ID.test(cleanId) || cleanLabel.length === 0) return;
    if (picked.some((category) => category.id === cleanId)) return;

    const displayLabel = categoryDisplayLabel(cleanId, language, cleanLabel);
    if (displayLabel) picked.push({ id: cleanId, label: displayLabel });
  });

  return picked.length > 0 ? sortByCategoryOrder(picked) : builtInCategories(language);
}

// Keep the host's label for a custom category, but never expose a raw id if
// the round payload has not loaded or a legacy row is missing its label.
export function categoryDisplayLabel(id: string, language: BusLanguage, customLabel?: string): string | undefined {
  const builtin = BUS_CATEGORIES.find((category) => category.id === id);
  if (builtin) return builtInLabel(builtin, language);
  const label = customLabel?.trim();
  return label && label !== id ? label : undefined;
}

export function builtInCategories(language: BusLanguage = "ar"): RoomCategory[] {
  return BUS_CATEGORIES.map((category) => ({
    id: category.id,
    label: builtInLabel(category, language),
  }));
}

/** A slug for a category the host just typed: it only has to be stable and valid. */
export function customCategoryId(label: string, taken: string[]): string {
  const ascii = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);

  const base = ascii.length > 1 ? `c_${ascii}` : "c_cat";
  let candidate = base;
  let suffix = 2;

  while (taken.includes(candidate)) {
    candidate = `${base.slice(0, 34)}_${suffix}`;
    suffix += 1;
  }

  return candidate;
}
