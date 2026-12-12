import type { BusLanguage } from "./letters";

export const DRAW_CATEGORIES = [
  { id: "animals", ar: "حيوانات", en: "Animals" },
  { id: "fruits_veg", ar: "فواكه وخضروات", en: "Fruit and vegetables" },
  { id: "objects", ar: "أدوات وأشياء", en: "Tools and objects" },
  { id: "transport", ar: "مواصلات", en: "Transport" },
  { id: "nature", ar: "طبيعة", en: "Nature" },
  { id: "food", ar: "أكلات", en: "Food" },
  { id: "sport", ar: "رياضة", en: "Sports" },
] as const;

export const DEFAULT_DRAW_CATEGORY_IDS = DRAW_CATEGORIES.map(({ id }) => id);

export function drawCategoryLabel(id: string | null, language: BusLanguage): string {
  return DRAW_CATEGORIES.find((category) => category.id === id)?.[language] ?? (language === "ar" ? "الفئة" : "Category");
}
