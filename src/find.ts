import type { Editor } from "./editor";

export function createFindBar(bar: HTMLElement, editor: Editor, onVisibilityChange: (open: boolean) => void) {
  const input = bar.querySelector("input")!;
  const status = bar.querySelector<HTMLElement>('[role="status"]')!;
  const prev = bar.querySelector<HTMLButtonElement>("[data-prev]")!;
  const next = bar.querySelector<HTMLButtonElement>("[data-next]")!;
  let matches: number[] = [];
  let active = 0;

  function show(reveal: boolean) {
    const start = matches[active];
    const match = start === undefined ? null : { start, end: start + input.value.length };
    editor.setFindMatch(match, reveal);
    status.textContent = !input.value ? "" : match ? `${active + 1} of ${matches.length}` : "No matches";
    prev.disabled = next.disabled = matches.length === 0;
  }

  function search(reveal: boolean) {
    matches = [];
    active = 0;
    if (input.value) {
      const literal = input.value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      for (const match of editor.getText().matchAll(new RegExp(literal, "giu"))) {
        matches.push(match.index);
      }
    }
    show(reveal);
  }

  function step(direction: number) {
    if (!matches.length) return;
    active = (active + direction + matches.length) % matches.length;
    show(true);
  }

  function close() {
    if (bar.hidden) return;
    bar.hidden = true;
    editor.setFindMatch(null, false);
    editor.focus();
    onVisibilityChange(false);
  }

  input.addEventListener("input", () => search(true));
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      step(event.shiftKey ? -1 : 1);
    }
  });
  bar.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  });
  prev.addEventListener("click", () => step(-1));
  next.addEventListener("click", () => step(1));
  bar.querySelector("[data-close]")!.addEventListener("click", close);
  editor.onChange(() => { if (!bar.hidden) search(false); });

  return {
    open() {
      const wasHidden = bar.hidden;
      bar.hidden = false;
      if (wasHidden) onVisibilityChange(true);
      input.focus();
      input.select();
      if (wasHidden) search(true);
    },
    close,
  };
}
