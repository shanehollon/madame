import { renderHighlight } from "./highlight";

export interface Band {
  start: number;
  end: number;
  kind: "caret" | "hover";
}

interface FindMatch {
  start: number;
  end: number;
}

export interface Editor {
  getText(): string;
  setText(text: string, options?: { resetPosition?: boolean }): void;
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
  setFindMatch(match: FindMatch | null, reveal: boolean): void;
}

// The overlay splits source text across syntax tokens. Resolve both offsets
// to text nodes so a match can cross a token boundary.
function sourceRange(root: HTMLElement, start: number, end: number): Range | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let offset = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const limit = offset + (node.nodeValue?.length ?? 0);
    if (offset <= start && (start < limit || (start === end && start === limit))) {
      range.setStart(node, start - offset);
    }
    if (end <= limit) {
      range.setEnd(node, end - offset);
      return range;
    }
    offset = limit;
  }
  return null;
}

export function createEditor(el: HTMLTextAreaElement, highlight: HTMLElement, bands: HTMLElement): Editor {
  let tabSize = 2;
  let tabInsertsSpaces = true;
  let highlightingEnabled = true;
  let rafId: number | null = null;

  const stack = el.parentElement; // .editor-stack

  let findMatch: FindMatch | null = null;
  let markedLine: { element: Element; html: string } | null = null;
  let revealMatch = false;

  function paintFindMatch() {
    if (markedLine) {
      markedLine.element.innerHTML = markedLine.html;
      markedLine = null;
    }
    if (!findMatch) return;
    const range = sourceRange(highlight, findMatch.start, findMatch.end);
    if (!range) return;
    const line = range.startContainer.parentElement!.closest(".hl-line")!;
    markedLine = { element: line, html: line.innerHTML };
    const mark = document.createElement("mark");
    mark.append(range.extractContents());
    range.insertNode(mark);
    if (revealMatch) {
      mark.scrollIntoView({ block: "nearest", inline: "nearest" });
      el.scrollTop = highlight.scrollTop;
      el.scrollLeft = highlight.scrollLeft;
      revealMatch = false;
    }
  }

  const paintText = () => {
    if (highlightingEnabled) {
      highlight.innerHTML = renderHighlight(el.value);
      return;
    }
    // Highlighting off: plain text, but still one .hl-line span per source
    // line, because that is what line measurement reads. Built with DOM nodes
    // so the text needs no escaping.
    const lines = el.value.split("\n");
    const frag = document.createDocumentFragment();
    lines.forEach((line, i) => {
      const span = document.createElement("span");
      span.className = "hl-line";
      span.textContent = line;
      frag.appendChild(span);
      if (i < lines.length - 1) frag.appendChild(document.createTextNode("\n"));
    });
    if (el.value.endsWith("\n")) frag.appendChild(document.createTextNode(" "));
    highlight.replaceChildren(frag);
  };

  const paint = () => {
    markedLine = null;
    paintText();
    paintFindMatch();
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
    // Measure the per-line spans renderHighlight emits. Each is an inline box
    // covering exactly one source line, so its first client rect is that
    // line's first visual row even when the line wraps. Anything less than one
    // span per source line means the overlay is stale or empty (or we are in
    // jsdom, which has no layout) — fall back rather than measure garbage.
    const spans = highlight.querySelectorAll<HTMLElement>(".hl-line");
    if (spans.length !== lineCount) return fallback();

    const editorTop = el.getBoundingClientRect().top;
    const raw: number[] = [];
    for (const span of Array.from(spans)) {
      const rect = span.getClientRects()[0];
      if (!rect) return fallback();
      raw.push(rect.top - editorTop + el.scrollTop);
    }

    // Span rects sit at the text top, half the leading below the line box top.
    // Shift the whole table so line 0 lands on paddingTop, which puts every
    // entry in line-box coordinates and makes the gaps exact line multiples.
    const offset = raw[0] - paddingTop;
    const tops = raw.map((v) => v - offset);

    // Content bottom: extend past the last line by however many visual rows it
    // occupies, so a wrapped last line isn't cut short. Count distinct rect
    // tops rather than rects — one row yields several fragments when the line
    // contains nested token spans.
    const lastRowTops = new Set(
      Array.from(spans[spans.length - 1].getClientRects()).map((r) => Math.round(r.top)),
    );
    tops.push(tops[tops.length - 1] + Math.max(1, lastRowTops.size) * lineHeight);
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
    scheduleHighlight();
    const t = el.value;
    for (const cb of listeners) cb(t);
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
    setText: (t, { resetPosition = false } = {}) => {
      el.value = t;
      if (resetPosition) {
        el.setSelectionRange(0, 0);
        el.scrollTop = 0;
        el.scrollLeft = 0;
      }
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
      const range = sourceRange(highlight, target, target);
      if (range) {
        let rect = range.getBoundingClientRect();
        // A collapsed range at end-of-line can be empty. Include the preceding character.
        if (!rect.width && !rect.height && range.startOffset > 0) {
          range.setStart(range.startContainer, range.startOffset - 1);
          rect = range.getBoundingClientRect();
        }
        if (rect.width || rect.height) return rect.top - el.getBoundingClientRect().top;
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
    setFindMatch(match, reveal) {
      if (reveal && !match && findMatch) el.setSelectionRange(el.selectionStart, el.selectionStart);
      findMatch = match;
      revealMatch = reveal;
      if (match && reveal) el.setSelectionRange(match.start, match.end);
      // A pending paint will apply the match against the updated source.
      if (rafId === null) paintFindMatch();
    },
  };
}
