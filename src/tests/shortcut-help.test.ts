import { clearMocks, mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { afterEach, expect, it, vi } from "vitest";
import html from "../index.html?raw";

afterEach(() => {
  vi.useRealTimers();
  clearMocks();
});

it("shows the active shortcuts while Ctrl is held and keeps them usable", async () => {
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
  const editor = document.getElementById("editor")!;
  const help = document.getElementById("shortcut-help")!;
  mockWindows("main");
  mockIPC((command) => {
    if (command === "read_state") return { view_mode: "both" };
    if (command === "take_pending_open_paths") return [];
    if (command === "read_config") return {
      editor: { tab_size: 2, font_size: 14, word_wrap: true },
      preview: { debounce_ms: 0, scroll_sync: false },
      ui: { editor_position: "left" },
      keybindings: {
        open_file: "ctrl+o", save: "ctrl+s", save_as: "ctrl+shift+s",
        recent_files: "ctrl+r", toggle_editor_only: "ctrl+j", toggle_preview_only: "ctrl+shift+e",
      },
    };
  }, { shouldMockEvents: true });
  await import("../main");
  await expect.poll(() => document.activeElement).toBe(editor);
  vi.useFakeTimers();

  function key(type: string, key: string, ctrlKey: boolean, repeat = false) {
    editor.dispatchEvent(new KeyboardEvent(type, { key, ctrlKey, repeat, bubbles: true }));
  }

  key("keydown", "Control", true);
  key("keyup", "Control", false);
  vi.advanceTimersByTime(1000);
  expect(help.hidden).toBe(true);

  key("keydown", "Control", true);
  vi.advanceTimersByTime(1000);
  expect(help.hidden).toBe(false);
  expect(document.activeElement).toBe(editor);
  const entries = Array.from(help.querySelectorAll("dt"), (action) => [
    action.textContent, action.nextElementSibling?.textContent,
  ]);
  expect(Object.fromEntries(entries)).toEqual({
    "Find in file": expect.stringMatching(/^Ctrl\+F \/ (Cmd|Meta)\+F$/),
    "Open file": "Ctrl+O", "Save": "Ctrl+S", "Save as": "Ctrl+Shift+S",
    "Recent files": "Ctrl+R", "Toggle editor-only view": "Ctrl+J",
    "Toggle preview-only view": "Ctrl+Shift+E",
  });
  key("keydown", "Control", true, true);
  key("keydown", "j", true);
  key("keyup", "j", true);
  expect(document.getElementById("preview-pane")!.classList.contains("hidden")).toBe(true);
  expect(help.hidden).toBe(false);
  key("keyup", "Control", false);
  expect(help.hidden).toBe(true);

  key("keydown", "Control", true);
  vi.advanceTimersByTime(1000);
  expect(help.hidden).toBe(false);
  window.dispatchEvent(new Event("blur"));
  expect(help.hidden).toBe(true);
});
