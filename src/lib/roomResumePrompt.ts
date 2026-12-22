// The room a player left open is offered to him once per app open. The question
// belongs to the moment he comes back, not to every visit to the home page: a
// second ask after he has already answered would only be noise. The flag lives
// here, so it lasts as long as this app session does, and a fresh open - a
// reload in the browser, a cold start in the app - asks again.
let asked = false;

export function roomPromptShown() {
  return asked;
}

export function markRoomPromptShown() {
  asked = true;
}

// A test or a preview can put the question back.
export function resetRoomPrompt() {
  asked = false;
}
