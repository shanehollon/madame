import { describe, it, expect } from "vitest";
import { createSplitter } from "../splitter";

function build() {
  const container = document.createElement("div");
  const left = document.createElement("div");
  const right = document.createElement("div");
  const handle = document.createElement("div");
  container.append(left, handle, right);
  document.body.append(container);
  return { container, left, right, handle };
}

describe("splitter", () => {
  it("applies the ratio as flex when both panes are visible", () => {
    const els = build();
    const s = createSplitter(els);
    s.setRatio(0.3);
    expect(els.left.style.flex).toBe("0.3 1 0px");
    expect(els.right.style.flex).toBe("0.7 1 0px");
  });

  it("clears inline flex on refresh when one pane is hidden", () => {
    const els = build();
    const s = createSplitter(els);
    s.setRatio(0.3);
    els.right.classList.add("hidden");
    s.refresh();
    expect(els.left.style.flex).toBe("");
    expect(els.right.style.flex).toBe("");
  });

  it("restores the ratio on refresh when both panes become visible again", () => {
    const els = build();
    const s = createSplitter(els);
    s.setRatio(0.3);
    els.left.classList.add("hidden");
    s.refresh();
    els.left.classList.remove("hidden");
    s.refresh();
    expect(els.left.style.flex).toBe("0.3 1 0px");
    expect(els.right.style.flex).toBe("0.7 1 0px");
  });
});
