import { renderHighlight } from "./highlight";

export interface Band {
  start: number;
  end: number;
  kind: "caret" | "hover";
}

export interface Editor {
  getText(): string;
  setText(text: string): void;
  onChange(cb: (text: string) => void): void;
  focus(): void;
  applyConfig(cfg: { tab_size: number; tab_inserts_spaces: boolean; word_wrap: boolean; font_family: string | null; font_size: number; syntax_highlighting: boolean }): void;
  getElement(): HTMLTextAreaElement;
  getVisibleTopLine(): number;
  scrollToLine(line: number): void;
  getCursorLine(): number;
  getCursorY(): number;
  onCursorMove(cb: (line: number) => void): void;
  onHoverLine(cb: (line: number | null) => void): void;
  lineAtY(clientY: number): number | null;
  setBands(list: Band[]): void;
}

export function createEditor(el: HTMLTextAreaElement, highlight: HTMLElement, bands: HTMLElement): Editor {
  let tabSize = 2;
  let tabInsertsSpaces = true;
  let highlightingEnabled = true;
  let rafId: number | null = null;

  const stack = el.parentElement; // .editor-stack

  const paint = () => {
    if (highlightingEnabled) {
      highlight.innerHTML = renderHighlight(el.value);
    } else {
      highlight.textContent = el.value.endsWith("\n") ? `${el.value} ` : el.value;
    }
  };

  const scheduleHighlight = () => {
    if (rafId !== null) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      paint();
      refreshMetrics();
    });
  };

  const listeners: Array<(t: string) => void> = [];

  // Content-space Y of each line's top, plus a final entry for the content
  // bottom. Wrap-aware: measured from the highlight overlay, which mirrors the
  // textarea's text exactly. Rebuilt lazily after any change that moves text.
  let lineTops: number[] | null = null;

  const invalidateMetrics = () => { lineTops = null; };

  function measureLineTops(): number[] {
    const cs = getComputedStyle(el);
    const lineHeight = parseFloat(cs.lineHeight) || 20;
    const paddingTop = parseFloat(cs.paddingTop) || 0;
    const lineCount = el.value.split("\n").length;

    const fallback = (): number[] => {
      const tops: number[] = [];
      for (let i = 0; i <= lineCount; i++) tops.push(paddingTop + i * lineHeight);
      return tops;
    };
    if (!highlight.firstChild) return fallback();
    // jsdom (no layout engine) doesn't implement Range.getBoundingClientRect
    // at all, unlike Element.getBoundingClientRect which it stubs out to an
    // all-zero rect. Treat "not implemented" the same as "not measurable"
    // rather than letting it throw — this only matters in the test
    // environment; real browsers always implement it.
    if (typeof Range === "undefined" || typeof Range.prototype.getBoundingClientRect !== "function") {
      return fallback();
    }

    const editorTop = el.getBoundingClientRect().top;
    const tops: number[] = [paddingTop];
    let measuredAny = false;
    const walker = document.createTreeWalker(highlight, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode() as Text | null;
    while (node) {
      const text = node.nodeValue ?? "";
      for (let i = 0; i < text.length; i++) {
        if (text.charCodeAt(i) !== 10) continue;
        const range = document.createRange();
        range.setStart(node, i + 1);
        range.setEnd(node, i + 1);
        const rect = range.getBoundingClientRect();
        if (rect.top === 0 && rect.bottom === 0 && rect.left === 0 && rect.right === 0) {
          tops.push(tops[tops.length - 1] + lineHeight);
          continue;
        }
        measuredAny = true;
        tops.push(rect.top - editorTop + el.scrollTop);
      }
      node = walker.nextNode() as Text | null;
    }
    if (!measuredAny) return fallback();
    tops.push(tops[tops.length - 1] + lineHeight);
    return tops;
  }

  function getLineTops(): number[] {
    if (!lineTops) lineTops = measureLineTops();
    return lineTops;
  }

  function lineAtContentY(y: number): number {
    const tops = getLineTops();
    if (y <= tops[0]) return 0;
    for (let i = 1; i < tops.length; i++) {
      if (tops[i] > y) {
        const span = tops[i] - tops[i - 1];
        if (span <= 0) return i - 1;
        return (i - 1) + (y - tops[i - 1]) / span;
      }
    }
    return tops.length - 1;
  }

  function lineAtY(clientY: number): number | null {
    const y = clientY - el.getBoundingClientRect().top + el.scrollTop;
    const line = Math.floor(lineAtContentY(y));
    if (line >= el.value.split("\n").length) return null;
    return Math.max(0, line);
  }

  let currentBands: Band[] = [];

  function paintBands(): void {
    bands.replaceChildren();
    if (currentBands.length === 0) return;
    const tops = getLineTops();
    const clamp = (i: number) => tops[Math.max(0, Math.min(i, tops.length - 1))];
    const scroll = el.scrollTop;
    for (const b of currentBands) {
      const top = clamp(b.start);
      const bottom = clamp(b.end);
      const rect = document.createElement("div");
      rect.className = `band band-${b.kind}`;
      rect.style.top = `${top - scroll}px`;
      rect.style.height = `${Math.max(0, bottom - top)}px`;
      bands.appendChild(rect);
    }
  }

  // Drop cached line metrics and repaint any active bands against fresh
  // measurements. Used by deferred callbacks (rAF, ResizeObserver) whose
  // invalidation would otherwise leave stale rectangles on screen until some
  // unrelated event (scroll, setBands) happens to repaint them. Declared
  // after paintBands/currentBands, and referenced directly (not just via a
  // deferred closure) by the ResizeObserver registration below, so it must
  // stay below both of those declarations to avoid a temporal-dead-zone
  // ReferenceError during createEditor's own synchronous setup.
  const refreshMetrics = () => {
    lineTops = null;
    if (currentBands.length > 0) paintBands();
  };

  el.addEventListener("input", () => {
    invalidateMetrics();
    const t = el.value;
    for (const cb of listeners) cb(t);
    scheduleHighlight();
  });

  el.addEventListener("scroll", () => {
    highlight.scrollTop = el.scrollTop;
    highlight.scrollLeft = el.scrollLeft;
    if (currentBands.length > 0) paintBands();
  });

  el.addEventListener("keydown", (e) => {
    if (e.key === "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const insert = tabInsertsSpaces ? " ".repeat(tabSize) : "\t";
      el.value = el.value.slice(0, start) + insert + el.value.slice(end);
      el.selectionStart = el.selectionEnd = start + insert.length;
      el.dispatchEvent(new Event("input"));
    }
  });

  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(refreshMetrics).observe(el);
  }

  return {
    getText: () => el.value,
    setText: (t) => {
      el.value = t;
      el.dispatchEvent(new Event("input"));
    },
    onChange: (cb) => { listeners.push(cb); },
    focus: () => el.focus(),
    applyConfig(cfg) {
      // Invalidate-then-paint (opposite order from the rAF callback) is safe
      // here: nothing below reads lineTops before paint() re-renders the
      // overlay, and paintBands is not invoked in this method, so there is no
      // stale read to worry about.
      invalidateMetrics();
      tabSize = cfg.tab_size;
      tabInsertsSpaces = cfg.tab_inserts_spaces;
      el.classList.toggle("wrap", cfg.word_wrap);
      el.classList.toggle("nowrap", !cfg.word_wrap);
      highlight.classList.toggle("wrap", cfg.word_wrap);
      highlight.classList.toggle("nowrap", !cfg.word_wrap);
      if (cfg.font_family) {
        el.style.fontFamily = cfg.font_family;
        highlight.style.fontFamily = cfg.font_family;
      }
      el.style.fontSize = `${cfg.font_size}px`;
      highlight.style.fontSize = `${cfg.font_size}px`;
      const tabPx = `${cfg.tab_size}`;
      el.style.tabSize = tabPx;
      highlight.style.tabSize = tabPx;

      highlightingEnabled = cfg.syntax_highlighting;
      if (stack) stack.classList.toggle("no-highlight", !highlightingEnabled);
      paint();
    },
    getElement: () => el,
    getVisibleTopLine() {
      // lineTops is measured from the element's top edge and therefore
      // includes paddingTop; scrollTop is not, so add it back to compare.
      const paddingTop = parseFloat(getComputedStyle(el).paddingTop) || 0;
      return lineAtContentY(el.scrollTop + paddingTop);
    },
    lineAtY,
    scrollToLine(line) {
      const lineHeight = parseFloat(getComputedStyle(el).lineHeight) || 20;
      el.scrollTop = line * lineHeight;
    },
    getCursorLine() {
      const before = el.value.slice(0, el.selectionStart);
      let line = 0;
      for (let i = 0; i < before.length; i++) {
        if (before.charCodeAt(i) === 10) line++;
      }
      return line;
    },
    getCursorY() {
      // Walk highlight's text nodes to find the cursor's character and use
      // a Range to measure its real visual Y. This is wrap-aware: with word
      // wrap enabled, source line N may render across multiple visual lines,
      // so line * lineHeight is not the cursor's real position.
      const target = el.selectionStart;
      if (highlight.firstChild) {
        let acc = 0;
        const walker = document.createTreeWalker(highlight, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode() as Text | null;
        while (node) {
          const text = node.nodeValue ?? "";
          const len = text.length;
          if (acc + len >= target) {
            const offset = target - acc;
            const range = document.createRange();
            range.setStart(node, offset);
            range.setEnd(node, offset);
            const rect = range.getBoundingClientRect();
            if (rect.top !== 0 || rect.bottom !== 0 || rect.left !== 0 || rect.right !== 0) {
              return rect.top - el.getBoundingClientRect().top;
            }
            // Range can return an empty rect at end-of-line; back up one char.
            if (offset > 0) {
              range.setStart(node, offset - 1);
              range.setEnd(node, offset);
              const rect2 = range.getBoundingClientRect();
              if (rect2.top !== 0 || rect2.bottom !== 0) {
                return rect2.top - el.getBoundingClientRect().top;
              }
            }
            break;
          }
          acc += len;
          node = walker.nextNode() as Text | null;
        }
      }
      // Fallback (highlight disabled / not yet rendered / jsdom): assume no wrap.
      const cs = getComputedStyle(el);
      const lineHeight = parseFloat(cs.lineHeight) || 20;
      const paddingTop = parseFloat(cs.paddingTop) || 0;
      let line = 0;
      for (let i = 0; i < target; i++) {
        if (el.value.charCodeAt(i) === 10) line++;
      }
      return paddingTop + line * lineHeight - el.scrollTop;
    },
    onCursorMove(cb) {
      const handler = () => {
        if (document.activeElement !== el) return;
        const before = el.value.slice(0, el.selectionStart);
        let line = 0;
        for (let i = 0; i < before.length; i++) {
          if (before.charCodeAt(i) === 10) line++;
        }
        cb(line);
      };
      document.addEventListener("selectionchange", handler);
      el.addEventListener("keyup", handler);
      el.addEventListener("click", handler);
      el.addEventListener("input", handler);
    },
    onHoverLine(cb) {
      // Scanning a cached array is cheap enough per event that no rAF throttle
      // is needed; deduping on the resolved line keeps the downstream repaint
      // rate at one per line crossed.
      let last: number | null = null;
      let started = false;
      const emit = (v: number | null) => {
        if (started && v === last) return;
        started = true;
        last = v;
        cb(v);
      };
      el.addEventListener("mousemove", (e) => emit(lineAtY(e.clientY)));
      el.addEventListener("mouseleave", () => emit(null));
    },
    setBands(list) { currentBands = list.slice(); paintBands(); },
  };
}
