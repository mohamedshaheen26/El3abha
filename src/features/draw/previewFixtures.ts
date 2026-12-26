import type { DrawRoundState } from "@/services/drawGuess";

// Fixture state for the preview route, so every state of the round can be looked
// at without a room, two phones and a live socket. The numbers are the Stitch
// export's own (كريم drawing, ندى on 410 of a 500 target) so a screenshot of the
// app can be put beside the export and only the layout can differ.

const POINTS = {
  guesser_rank_points: [10, 9, 8],
  guesser_points_after: 4,
  drawer_points_first: 11,
  drawer_points_extra: 2,
  candidates: 2,
  swaps: 1,
  pick_seconds: 12,
  guess_min_interval_ms: 700,
  guesses_per_round: 25,
  canvas_max_points: 4000,
  canvas_max_bytes: 100000,
};

const STANDINGS = [
  { user_id: "u-nada", name: "ندى", points: 410 },
  { user_id: "u-karim", name: "كريم", points: 340 },
  { user_id: "u-salma", name: "سلمى", points: 280 },
  { user_id: "u-youssef", name: "يوسف", points: 195 },
];

const GUESSES = [
  { user_id: "u-youssef", name: "يوسف", result: "wrong" as const, text: "سيارة؟", close: false, points: 0, at: "2026-12-12T14:00:01Z" },
  { user_id: "u-salma", name: "سلمى", result: "wrong" as const, text: "موتوسيكل", close: true, points: 0, at: "2026-12-12T14:00:03Z" },
  { user_id: "u-nada", name: "ندى", result: "correct" as const, text: null, close: false, points: 10, at: "2026-12-12T14:00:05Z" },
];

// The second player to get the word in the same round: a round pays every
// guesser now, so the result card has more than one name to show.
const SECOND_CORRECT = {
  user_id: "u-salma",
  name: "سلمى",
  result: "correct" as const,
  text: null,
  close: false,
  points: 9,
  at: "2026-12-12T14:00:09Z",
};

function base(overrides: Partial<DrawRoundState>): DrawRoundState {
  return {
    round_id: "round-preview",
    phase: "drawing",
    is_drawer: false,
    drawer: { user_id: "u-karim", name: "كريم" },
    candidates: null,
    word: null,
    category: "transport",
    letter_count: 5,
    word_groups: [5],
    duration_seconds: 90,
    ends_at: new Date(Date.now() + 54000).toISOString(),
    pick_deadline: null,
    ended_reason: null,
    guesses: [],
    my_result: null,
    my_match_points: 410,
    winner: null,
    winners: [],
    next_drawer: null,
    win_target: 500,
    match_over: false,
    standings: STANDINGS,
    leader_points: 410,
    can_swap: false,
    points: POINTS,
    ...overrides,
  };
}

export function drawFixture(kind: string): DrawRoundState {
  switch (kind) {
    case "pick":
      return base({
        phase: "choosing",
        is_drawer: true,
        word: null,
        category: null,
        letter_count: null,
        word_groups: null,
        ends_at: null,
        pick_deadline: new Date(Date.now() + 9000).toISOString(),
        can_swap: true,
        candidates: [
          { word: "دراجة", normalized: "دراجه", category: "transport" },
          { word: "فراولة", normalized: "فراوله", category: "fruits_veg" },
        ],
      });
    case "waiting":
      return base({
        phase: "choosing",
        is_drawer: false,
        word: null,
        category: null,
        letter_count: null,
        word_groups: null,
        ends_at: null,
        pick_deadline: new Date(Date.now() + 9000).toISOString(),
      });
    case "result":
      return base({
        phase: "ended",
        word: "دراجة",
        guesses: [...GUESSES, SECOND_CORRECT],
        my_result: "correct",
        winner: { user_id: "u-nada", name: "ندى", points: 10 },
        winners: [
          { user_id: "u-nada", name: "ندى", points: 10 },
          { user_id: "u-salma", name: "سلمى", points: 9 },
        ],
        next_drawer: { user_id: "u-youssef", name: "يوسف" },
        ended_reason: "guessed",
        ends_at: null,
      });
    // The same ended round in the English interface, with English names: the
    // reveal over the canvas has to hold in both directions and both languages.
    case "result-en":
      return base({
        phase: "ended",
        is_drawer: false,
        drawer: { user_id: "u-karim", name: "Karim" },
        word: "bicycle",
        letter_count: 7,
        guesses: [
          { user_id: "u-youssef", name: "Youssef", result: "wrong" as const, text: "car?", close: false, points: 0, at: "2026-12-12T14:00:01Z" },
          { user_id: "u-nada", name: "Nada", result: "correct" as const, text: null, close: false, points: 10, at: "2026-12-12T14:00:05Z" },
        ],
        my_result: "correct",
        winner: { user_id: "u-nada", name: "Nada", points: 10 },
        winners: [
          { user_id: "u-nada", name: "Nada", points: 10 },
          { user_id: "u-salma", name: "Salma", points: 9 },
        ],
        next_drawer: { user_id: "u-youssef", name: "Youssef" },
        ended_reason: "guessed",
        ends_at: null,
        standings: [
          { user_id: "u-nada", name: "Nada", points: 410 },
          { user_id: "u-karim", name: "Karim", points: 340 },
          { user_id: "u-salma", name: "Salma", points: 280 },
          { user_id: "u-youssef", name: "Youssef", points: 195 },
        ],
      });
    case "match":
      return base({
        phase: "ended",
        word: "دراجة",
        guesses: [...GUESSES, SECOND_CORRECT],
        my_result: "correct",
        winner: { user_id: "u-nada", name: "ندى", points: 10 },
        winners: [
          { user_id: "u-nada", name: "ندى", points: 10 },
          { user_id: "u-salma", name: "سلمى", points: 9 },
        ],
        ended_reason: "guessed",
        ends_at: null,
        match_over: true,
        standings: [
          { user_id: "u-nada", name: "ندى", points: 510 },
          { user_id: "u-karim", name: "كريم", points: 480 },
          { user_id: "u-salma", name: "سلمى", points: 402 },
          { user_id: "u-youssef", name: "يوسف", points: 388 },
        ],
        leader_points: 510,
      });
    // Nine guesses, more than the panel shows at once, so the list can be seen
    // scrolling with the newest guess at the bottom.
    case "many":
      return base({
        phase: "drawing",
        is_drawer: false,
        guesses: Array.from({ length: 9 }, (_, i) => ({
          ...GUESSES[i % GUESSES.length],
          result: "wrong" as const,
          text: `تخمين رقم ${i + 1}`,
          at: `2026-12-12T14:00:0${i}Z`,
        })),
      });
    case "drawer":
      return base({
        phase: "drawing",
        is_drawer: true,
        word: "دراجة",
        guesses: [...GUESSES, { ...GUESSES[0], text: "عجلة؟", at: "2026-12-12T14:00:07Z" }],
      });
    // A two-word word, the case the mask and the count have to get right: «عربة
    // أطفال» is nine letters in two words, so the mask is four dots, a gap, five.
    case "guesser-two":
      return base({
        phase: "drawing",
        is_drawer: false,
        letter_count: 9,
        word_groups: [4, 5],
        guesses: GUESSES.slice(0, 2),
      });
    case "drawer-two":
      return base({
        phase: "drawing",
        is_drawer: true,
        word: "عربة أطفال",
        letter_count: 9,
        word_groups: [4, 5],
        guesses: [...GUESSES, { ...GUESSES[0], text: "عجلة؟", at: "2026-12-12T14:00:07Z" }],
      });
    case "pick-two":
      return base({
        phase: "choosing",
        is_drawer: true,
        word: null,
        category: null,
        letter_count: null,
        word_groups: null,
        ends_at: null,
        pick_deadline: new Date(Date.now() + 9000).toISOString(),
        can_swap: true,
        candidates: [
          { word: "عربة أطفال", normalized: "عربه اطفال", category: "transport" },
          { word: "دراجة", normalized: "دراجه", category: "transport" },
        ],
      });
    // The same cases in the English interface: "ice cream" is eight letters in
    // two words, "bicycle" is seven in one.
    case "guesser-two-en":
      return base({
        phase: "drawing",
        is_drawer: false,
        letter_count: 8,
        word_groups: [3, 5],
        guesses: GUESSES.slice(0, 2),
      });
    case "drawer-one-en":
      return base({
        phase: "drawing",
        is_drawer: true,
        word: "bicycle",
        letter_count: 7,
        word_groups: [7],
        guesses: GUESSES,
      });
    case "pick-two-en":
      return base({
        phase: "choosing",
        is_drawer: true,
        word: null,
        category: null,
        letter_count: null,
        word_groups: null,
        ends_at: null,
        pick_deadline: new Date(Date.now() + 9000).toISOString(),
        can_swap: true,
        candidates: [
          { word: "ice cream", normalized: "ice cream", category: "food" },
          { word: "bicycle", normalized: "bicycle", category: "transport" },
        ],
      });
    case "guesser":
    default:
      return base({ phase: "drawing", is_drawer: false, guesses: GUESSES.slice(0, 2) });
  }
}
