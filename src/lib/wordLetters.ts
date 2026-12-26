// A word is measured in letters. The space inside a two-word word is how it is
// written, not a letter, so it never adds to a count and it is drawn as a gap
// rather than as another dot: «عربة أطفال» is nine letters in two words.

/** The letters of a word, with every space left out of the count. */
export function letterCount(text: string | null | undefined): number {
  return (text ?? "").replace(/\s+/g, "").length;
}

/** How many letters are in each word: «عربة أطفال» is [4, 5]. */
export function wordGroups(text: string | null | undefined): number[] {
  return (text ?? "")
    .split(/\s+/)
    .map((part) => part.length)
    .filter((length) => length > 0);
}
