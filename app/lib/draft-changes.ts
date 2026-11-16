/** In-memory comparison only: no browser storage or financial normalization. */
export function draftChanged(initial: unknown, current: unknown): boolean {
  return JSON.stringify(initial) !== JSON.stringify(current);
}

export function preventDraftUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = "";
}
