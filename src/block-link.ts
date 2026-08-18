import type { Band, Editor } from "./editor";
import type { Preview } from "./preview";

export interface BlockLink {
  setEnabled(on: boolean): void;
  /** Re-resolve both highlights after the preview DOM has been replaced. */
  refresh(): void;
}

export function createBlockLink(params: { editor: Editor; preview: Preview }): BlockLink {
  const { editor, preview } = params;
  let enabled = true;
  let caretLine: number | null = null;
  let hoverLine: number | null = null;

  function apply(): void {
    const root = preview.getElement();
    for (const n of Array.from(root.querySelectorAll(".block-caret, .block-hover"))) {
      n.classList.remove("block-caret", "block-hover");
    }
    if (!enabled) {
      editor.setBands([]);
      return;
    }
    const caret = caretLine === null ? null : preview.findBlockByLine(caretLine);
    const hover = hoverLine === null ? null : preview.findBlockByLine(hoverLine);
    const bands: Band[] = [];
    // When both land on the same block only the stronger style is applied, so
    // the two translucent backgrounds never stack into a third colour.
    if (caret && (!hover || hover.el !== caret.el)) {
      caret.el.classList.add("block-caret");
      bands.push({ start: caret.start, end: caret.end, kind: "caret" });
    }
    if (hover) {
      hover.el.classList.add("block-hover");
      bands.push({ start: hover.start, end: hover.end, kind: "hover" });
    }
    editor.setBands(bands);
  }

  editor.onCursorMove((line) => { caretLine = line; apply(); });
  editor.onHoverLine((line) => { hoverLine = line; apply(); });

  const previewEl = preview.getElement();
  previewEl.addEventListener("mouseover", (e) => {
    const block = preview.findBlockByElement(e.target);
    hoverLine = block ? block.start : null;
    apply();
  });
  previewEl.addEventListener("mouseleave", () => { hoverLine = null; apply(); });

  return {
    setEnabled(on) { enabled = on; apply(); },
    refresh: apply,
  };
}
