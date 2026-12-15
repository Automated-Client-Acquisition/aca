/** Scroll the application pane without moving the document or horizontal tab strip. */
export function revealSequenceSection(anchor: HTMLElement, topInset = 0, mode: "above" | "always" = "above") {
  const pane = anchor.closest<HTMLElement>("[data-app-content]");
  if (!pane) return;
  const delta = anchor.getBoundingClientRect().top - pane.getBoundingClientRect().top - topInset;
  if (mode === "always" || delta < -1) pane.scrollTo({ top: Math.max(0, pane.scrollTop + delta), behavior: "instant" });
}
