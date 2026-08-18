import { describe, it, expect } from "vitest";
import { createBlockLink } from "../block-link";
import { createPreview } from "../preview";
import type { Band } from "../editor";

function mockEditor() {
  const cursorListeners: Array<(line: number) => void> = [];
  const hoverListeners: Array<(line: number | null) => void> = [];
  let bands: Band[] = [];
  return {
    onCursorMove: (cb: (line: number) => void) => { cursorListeners.push(cb); },
    onHoverLine: (cb: (line: number | null) => void) => { hoverListeners.push(cb); },
    setBands: (list: Band[]) => { bands = list; },
    getBands: () => bands,
    fireCursor(line: number) { cursorListeners.forEach((f) => f(line)); },
    fireHover(line: number | null) { hoverListeners.forEach((f) => f(line)); },
  };
}

function setup(md: string) {
  const container = document.createElement("div");
  document.body.append(container);
  const preview = createPreview(container);
  preview.render(md);
  const editor = mockEditor();
  // Same loose-mock idiom as src/tests/scroll-sync.test.ts.
  const link = createBlockLink({ editor: editor as any, preview });
  return { container, preview, editor, link };
}

describe("block-link", () => {
  it("highlights the caret block in both panes", () => {
    const { container, editor, link } = setup("- one\n- two");
    link.setEnabled(true);
    editor.fireCursor(1);
    expect(container.querySelectorAll("li")[1].classList.contains("block-caret")).toBe(true);
    expect(editor.getBands()).toEqual([{ start: 1, end: 2, kind: "caret" }]);
  });

  it("keeps caret and hover on different blocks", () => {
    const { container, editor, link } = setup("- one\n- two");
    link.setEnabled(true);
    editor.fireCursor(0);
    editor.fireHover(1);
    const items = container.querySelectorAll("li");
    expect(items[0].classList.contains("block-caret")).toBe(true);
    expect(items[1].classList.contains("block-hover")).toBe(true);
    expect(editor.getBands().length).toBe(2);
  });

  it("shows only the hover style when both land on one block", () => {
    const { container, editor, link } = setup("- one\n- two");
    link.setEnabled(true);
    editor.fireCursor(1);
    editor.fireHover(1);
    const li = container.querySelectorAll("li")[1];
    expect(li.classList.contains("block-hover")).toBe(true);
    expect(li.classList.contains("block-caret")).toBe(false);
    expect(editor.getBands()).toEqual([{ start: 1, end: 2, kind: "hover" }]);
  });

  it("clears hover but keeps the caret when the pointer leaves", () => {
    const { container, editor, link } = setup("- one\n- two");
    link.setEnabled(true);
    editor.fireCursor(0);
    editor.fireHover(1);
    editor.fireHover(null);
    const items = container.querySelectorAll("li");
    expect(items[0].classList.contains("block-caret")).toBe(true);
    expect(items[1].classList.contains("block-hover")).toBe(false);
  });

  it("applies nothing while disabled", () => {
    const { container, editor, link } = setup("- one\n- two");
    link.setEnabled(false);
    editor.fireCursor(1);
    expect(container.querySelectorAll(".block-caret").length).toBe(0);
    expect(editor.getBands()).toEqual([]);
  });

  it("tears down existing highlights when disabled", () => {
    const { container, editor, link } = setup("- one\n- two");
    link.setEnabled(true);
    editor.fireCursor(1);
    editor.fireHover(0);
    link.setEnabled(false);
    expect(container.querySelectorAll(".block-caret, .block-hover").length).toBe(0);
    expect(editor.getBands()).toEqual([]);
  });

  it("re-resolves against the new DOM after a render", () => {
    const { container, preview, editor, link } = setup("- one\n- two");
    link.setEnabled(true);
    editor.fireCursor(1);
    preview.render("- one\n- changed");
    link.refresh();
    const li = container.querySelectorAll("li")[1];
    expect(li.textContent).toContain("changed");
    expect(li.classList.contains("block-caret")).toBe(true);
  });
});
