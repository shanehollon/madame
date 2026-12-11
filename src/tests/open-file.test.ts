import { emit } from "@tauri-apps/api/event";
import { clearMocks, mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { afterEach, expect, it } from "vitest";
import html from "../index.html?raw";

afterEach(clearMocks);

it("opens a second file with the caret and both panes at the start", async () => {
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
  const editor = document.querySelector<HTMLTextAreaElement>("#editor")!;
  const previewPane = document.getElementById("preview-pane")!;
  const paragraphs = "A paragraph of Markdown.\n\n".repeat(80);

  mockWindows("main");
  mockIPC((command, args) => {
    switch (command) {
      case "read_config":
        return {
          editor: { tab_size: 2, font_size: 14, word_wrap: true },
          preview: { debounce_ms: 0, scroll_sync: true },
          ui: { editor_position: "left" },
          keybindings: {
            open_file: "ctrl+o",
            save: "ctrl+s",
            save_as: "ctrl+shift+s",
            recent_files: "ctrl+r",
            toggle_editor_only: "ctrl+e",
            toggle_preview_only: "ctrl+shift+e",
          },
        };
      case "read_state": return { view_mode: "both" };
      case "take_pending_open_paths": return ["first.md"];
      case "get_recent_files": return [];
      case "open_file": {
        const { path } = args as { path: string };
        return { path, content: `# ${path}\n\n${paragraphs}` };
      }
    }
  }, { shouldMockEvents: true });

  await import("../main");
  await expect.poll(() => document.activeElement).toBe(editor);
  expect(previewPane.querySelector("h1")?.textContent).toBe("first.md");
  editor.setSelectionRange(editor.value.length, editor.value.length);
  editor.scrollTop = 800;
  previewPane.scrollTop = 600;

  await emit("cli-open-path", "second.md");
  await expect.poll(() => previewPane.querySelector("h1")?.textContent).toBe("second.md");
  expect(editor.value).toBe(`# second.md\n\n${paragraphs}`);
  expect(editor.selectionStart).toBe(0);
  expect(editor.selectionEnd).toBe(0);
  expect(editor.scrollTop).toBe(0);
  expect(previewPane.scrollTop).toBe(0);
});
