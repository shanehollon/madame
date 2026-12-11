import { clearMocks, mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { afterEach, expect, it, vi } from "vitest";
import html from "../index.html?raw";

afterEach(clearMocks);

it("finds literal Markdown source with Ctrl+F and Cmd+F and cycles through matches", async () => {
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
  const editor = document.querySelector<HTMLTextAreaElement>("#editor")!;
  const bar = document.getElementById("find-bar")!;
  const input = bar.querySelector("input")!;
  const status = bar.querySelector('[role="status"]')!;
  const next = bar.querySelector<HTMLButtonElement>("[data-next]")!;
  const highlight = document.getElementById("editor-highlight")!;
  // jsdom has no layout or scrolling.
  const scroll = vi.fn();
  HTMLElement.prototype.scrollIntoView = scroll;

  mockWindows("main");
  mockIPC((command) => {
    if (command === "read_state") return { view_mode: "preview" };
    if (command === "take_pending_open_paths") return [];
    if (command === "read_config") return {
      editor: { tab_size: 2, font_size: 14, word_wrap: true, syntax_highlighting: true },
      preview: { debounce_ms: 0, scroll_sync: false },
      ui: { editor_position: "left" },
      keybindings: {
        open_file: "ctrl+o", save: "ctrl+s", save_as: "ctrl+shift+s",
        recent_files: "ctrl+r", toggle_editor_only: "ctrl+e", toggle_preview_only: "ctrl+shift+e",
      },
    };
  }, { shouldMockEvents: true });

  await import("../main");
  await expect.poll(() => editor.value).toContain("Welcome");
  const source = "İ 📌 [One](a.b)\n\n[Two](A.B)";
  editor.value = source;
  editor.dispatchEvent(new Event("input"));

  function press(key: string, mods: KeyboardEventInit = {}) {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...mods });
    document.activeElement!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  }

  function query(value: string) {
    input.value = value;
    input.dispatchEvent(new Event("input"));
  }

  expect(bar.hidden).toBe(true);
  press("f", { ctrlKey: true });
  expect(document.getElementById("editor-pane")!.classList.contains("hidden")).toBe(false);
  expect(document.activeElement).toBe(input);
  query("](a.b)");
  await expect.poll(() => highlight.querySelector("mark")?.textContent).toBe("](a.b)");
  expect(status.textContent).toBe("1 of 2");
  expect(editor.selectionStart).toBe(source.indexOf("](a.b)"));
  press("Enter");
  expect(highlight.querySelector("mark")?.textContent).toBe("](A.B)");
  expect(status.textContent).toBe("2 of 2");
  expect(editor.selectionEnd).toBe(source.length);
  next.click();
  expect(status.textContent).toBe("1 of 2");
  press("Enter", { shiftKey: true });
  expect(status.textContent).toBe("2 of 2");
  expect(scroll).toHaveBeenCalledTimes(4);
  expect(document.activeElement).toBe(input);
  expect(highlight.textContent).toBe(source);

  query(".*");
  expect(status.textContent).toBe("No matches");
  expect(next.disabled).toBe(true);
  expect(highlight.querySelector("mark")).toBeNull();
  query("");
  expect(status.textContent).toBe("");
  press("Escape");
  expect(bar.hidden).toBe(true);
  expect(document.getElementById("editor-pane")!.classList.contains("hidden")).toBe(true);

  press("f", { metaKey: true });
  expect(document.activeElement).toBe(input);
  query("draft");
  editor.value += " draft";
  editor.setSelectionRange(0, 0);
  editor.dispatchEvent(new Event("input"));
  await expect.poll(() => highlight.querySelector("mark")?.textContent).toBe("draft");
  expect(status.textContent).toBe("1 of 1");
  expect(editor.selectionStart).toBe(0);
});
