import { describe, it, expect, beforeEach } from "vitest";
import { createEditor, type Band } from "../editor";

function build() {
  const stack = document.createElement("div");
  const highlight = document.createElement("pre");
  const textarea = document.createElement("textarea");
  const bands = document.createElement("div");
  stack.append(highlight, textarea, bands);
  document.body.append(stack);
  // jsdom has no layout; pin the values the fallback path reads.
  textarea.style.lineHeight = "20px";
  textarea.style.padding = "0px";
  return { stack, highlight, textarea, bands };
}

describe("editor", () => {
  let els: ReturnType<typeof build>;

  beforeEach(() => {
    document.body.innerHTML = "";
    els = build();
  });

  it("maps a Y offset to a source line", () => {
    const e = createEditor(els.textarea, els.highlight, els.bands);
    e.setText("a\nb\nc\nd");
    expect(e.lineAtY(0)).toBe(0);
    expect(e.lineAtY(50)).toBe(2);
  });

  it("returns null for a Y offset past the end of the text", () => {
    const e = createEditor(els.textarea, els.highlight, els.bands);
    e.setText("a\nb");
    expect(e.lineAtY(500)).toBeNull();
  });

  it("reports the visible top line from the scroll offset", () => {
    const e = createEditor(els.textarea, els.highlight, els.bands);
    e.setText("a\nb\nc\nd\ne");
    els.textarea.scrollTop = 40;
    expect(e.getVisibleTopLine()).toBe(2);
  });

  it("reports line 0 when scrolled to the top", () => {
    const e = createEditor(els.textarea, els.highlight, els.bands);
    e.setText("a\nb\nc");
    els.textarea.scrollTop = 0;
    expect(e.getVisibleTopLine()).toBe(0);
  });

  it("accounts for padding when computing visible top line", () => {
    // This test verifies the crucial + paddingTop term in the coordinate conversion.
    // With paddingTop = 10px and lineHeight = 20px:
    //   tops[0] = 10, tops[1] = 30, tops[2] = 50, tops[3] = 70, ...
    // At scrollTop = 40:
    //   lineAtContentY(40 + 10) = lineAtContentY(50) = 2 (exactly on tops[2])
    // If the + paddingTop term were dropped:
    //   lineAtContentY(40) would fall between tops[1]=30 and tops[2]=50,
    //   returning 1 + (40-30)/(50-30) = 1.5
    // So this test returns 2 with the correct implementation and ~1.5 without it.
    els.textarea.style.padding = "10px";
    const e = createEditor(els.textarea, els.highlight, els.bands);
    e.setText("a\nb\nc\nd\ne");
    els.textarea.scrollTop = 40;
    expect(e.getVisibleTopLine()).toBe(2);
  });

  it("paints one rectangle per band, positioned by line", () => {
    const e = createEditor(els.textarea, els.highlight, els.bands);
    e.setText("a\nb\nc\nd");
    e.setBands([{ start: 1, end: 3, kind: "caret" }]);
    const rects = els.bands.querySelectorAll(".band");
    expect(rects.length).toBe(1);
    expect(rects[0].classList.contains("band-caret")).toBe(true);
    expect((rects[0] as HTMLElement).style.top).toBe("20px");
    expect((rects[0] as HTMLElement).style.height).toBe("40px");
  });

  it("replaces rather than accumulates bands", () => {
    const e = createEditor(els.textarea, els.highlight, els.bands);
    e.setText("a\nb\nc\nd");
    e.setBands([{ start: 0, end: 1, kind: "caret" }]);
    e.setBands([{ start: 2, end: 3, kind: "hover" }]);
    const rects = els.bands.querySelectorAll(".band");
    expect(rects.length).toBe(1);
    expect(rects[0].classList.contains("band-hover")).toBe(true);
  });

  it("clears bands when given an empty list", () => {
    const e = createEditor(els.textarea, els.highlight, els.bands);
    e.setText("a\nb");
    e.setBands([{ start: 0, end: 1, kind: "caret" }]);
    e.setBands([]);
    expect(els.bands.querySelectorAll(".band").length).toBe(0);
  });

  it("does not let a caller mutate bands after passing them", () => {
    const e = createEditor(els.textarea, els.highlight, els.bands);
    e.setText("a\nb\nc\nd");
    const list: Band[] = [{ start: 1, end: 3, kind: "caret" }];
    e.setBands(list);
    list.push({ start: 0, end: 1, kind: "hover" });
    els.textarea.dispatchEvent(new Event("scroll"));
    expect(els.bands.querySelectorAll(".band").length).toBe(1);
  });

  it("reports the hovered line and suppresses repeats", () => {
    const e = createEditor(els.textarea, els.highlight, els.bands);
    e.setText("a\nb\nc\nd");
    const seen: Array<number | null> = [];
    e.onHoverLine((l) => seen.push(l));
    els.textarea.dispatchEvent(new MouseEvent("mousemove", { clientY: 10 }));
    els.textarea.dispatchEvent(new MouseEvent("mousemove", { clientY: 15 }));
    els.textarea.dispatchEvent(new MouseEvent("mousemove", { clientY: 50 }));
    expect(seen).toEqual([0, 2]);
  });

  it("reports null when the pointer leaves", () => {
    const e = createEditor(els.textarea, els.highlight, els.bands);
    e.setText("a\nb");
    const seen: Array<number | null> = [];
    e.onHoverLine((l) => seen.push(l));
    els.textarea.dispatchEvent(new MouseEvent("mousemove", { clientY: 10 }));
    els.textarea.dispatchEvent(new MouseEvent("mouseleave"));
    expect(seen).toEqual([0, null]);
  });

  const config = {
    tab_size: 2,
    tab_inserts_spaces: true,
    word_wrap: true,
    font_family: null,
    font_size: 14,
    syntax_highlighting: false,
  };

  it("keeps measurable plain text in the overlay when highlighting is off", () => {
    const e = createEditor(els.textarea, els.highlight, els.bands);
    e.setText("# heading\nbody");
    e.applyConfig(config);
    expect(els.highlight.textContent).toBe("# heading\nbody");
    expect(els.highlight.querySelector(".tok-heading")).toBeNull();
    expect(els.stack.classList.contains("no-highlight")).toBe(true);
  });
});
