import { lettersFor } from "@/constants/letters";
import type { BusLanguage, BusLetter } from "@/constants/letters";

// Rounds are stored with upper(trim(letter)), so compare the same way.
export function normalizeLetter(value: string) {
  return value.trim().toUpperCase();
}

/**
 * Pick a letter that has not been used in this session yet.
 *
 * Once every letter has been used the cycle starts over, skipping the letter
 * that was just played so a round never repeats the one before it.
 */
export function pickUnusedLetter(
  used: string[],
  previous?: string,
  random: () => number = Math.random,
  language: BusLanguage = "ar",
): BusLetter {
  const pool_ = lettersFor(language);
  const usedLetters = new Set(used.map(normalizeLetter));

  const available = pool_.filter(
    (letter) => !usedLetters.has(normalizeLetter(letter)),
  );

  const pool =
    available.length > 0
      ? available
      : pool_.filter(
          (letter) => normalizeLetter(letter) !== normalizeLetter(previous ?? ""),
        );

  const letters = pool.length > 0 ? pool : pool_;

  const index = Math.min(
    Math.floor(random() * letters.length),
    letters.length - 1,
  );

  return letters[index];
}

// The round's letter written the way the design writes it ("حرف الحاء (ح)")
// instead of showing the bare character.
const LETTER_NAMES: Record<string, string> = {
  ا: "الألف",
  ب: "الباء",
  ت: "التاء",
  ث: "الثاء",
  ج: "الجيم",
  ح: "الحاء",
  خ: "الخاء",
  د: "الدال",
  ذ: "الذال",
  ر: "الراء",
  ز: "الزاي",
  س: "السين",
  ش: "الشين",
  ص: "الصاد",
  ض: "الضاد",
  ط: "الطاء",
  ظ: "الظاء",
  ع: "العين",
  غ: "الغين",
  ف: "الفاء",
  ق: "القاف",
  ك: "الكاف",
  ل: "اللام",
  م: "الميم",
  ن: "النون",
  ه: "الهاء",
  و: "الواو",
  ي: "الياء",
};

// Which alphabet a round is played in, read from its own letter: a Latin letter
// means the round is English, so its heading and its fields read that way even
// when the player's own app is in Arabic.
export function roundLanguage(letter: string): BusLanguage {
  return /^[a-z]$/i.test(letter.trim()) ? "en" : "ar";
}

/**
 * The line an empty answer box shows. It is written in the language the round is
 * played in, because that is the language of the words it asks for: an English
 * round asks for "a boy name starting with S" on an Arabic screen too.
 */
export function answerPrompt(
  category: string,
  letter: string,
  language: BusLanguage,
): string {
  if (language === "en") {
    return `Type ${/^[aeiou]/i.test(category) ? "an" : "a"} ${category} starting with ${letter}...`;
  }

  return `اكتب ${category} بحرف ${letter}...`;
}

export function letterHeading(letter: string, language: BusLanguage) {
  if (language === "en") return `Letter ${letter}`;

  const name = LETTER_NAMES[normalizeLetter(letter)];

  return name ? `حرف ${name} (${letter})` : `حرف ${letter}`;
}
