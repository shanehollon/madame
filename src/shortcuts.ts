type Handler = () => void;

export interface Shortcuts {
  on(combo: string, handler: Handler, label?: string): void;
}

interface Binding {
  combo: string;
  handler: Handler;
  label: string;
}

function normalizeCombo(combo: string): string {
  const parts = combo.toLowerCase().split("+").map((s) => s.trim());
  const mods: string[] = [];
  let key = "";
  for (const p of parts) {
    if (p === "ctrl" || p === "shift" || p === "alt" || p === "meta") mods.push(p);
    else key = p;
  }
  mods.sort();
  return `${mods.join("+")}|${key}`;
}

function eventCombo(e: KeyboardEvent): string {
  const mods: string[] = [];
  if (e.ctrlKey) mods.push("ctrl");
  if (e.shiftKey) mods.push("shift");
  if (e.altKey) mods.push("alt");
  if (e.metaKey) mods.push("meta");
  mods.sort();
  return `${mods.join("+")}|${e.key.toLowerCase()}`;
}

function displayCombo(combo: string): string {
  return combo.toLowerCase().split("+").map((part) => {
    const key = part.trim();
    if (key === "meta" && document.body.dataset.platform === "macos") return "Cmd";
    return key.charAt(0).toUpperCase() + key.slice(1);
  }).join("+");
}

function renderHelp(list: HTMLElement, bindings: Iterable<Binding>): void {
  const keysByAction = new Map<string, string[]>();
  for (const { label, combo } of bindings) {
    const keys = keysByAction.get(label) ?? [];
    keys.push(displayCombo(combo));
    keysByAction.set(label, keys);
  }
  list.replaceChildren();
  for (const [label, keys] of keysByAction) {
    const action = document.createElement("dt");
    const shortcut = document.createElement("dd");
    const kbd = document.createElement("kbd");
    action.textContent = label;
    kbd.textContent = keys.join(" / ");
    shortcut.append(kbd);
    list.append(action, shortcut);
  }
}

export function createShortcuts(target: Window | HTMLElement, help?: HTMLElement): Shortcuts {
  const bindings = new Map<string, Binding>();
  if (help) {
    const list = help.querySelector("dl")!;
    let holdTimer: number | undefined;
    const hide = () => {
      window.clearTimeout(holdTimer);
      help.hidden = true;
    };
    target.addEventListener("keydown", ((e: KeyboardEvent) => {
      if (e.key === "Control" && !e.repeat) {
        window.clearTimeout(holdTimer);
        holdTimer = window.setTimeout(() => {
          renderHelp(list, bindings.values());
          help.hidden = false;
        }, 300);
      }
    }) as EventListener);
    target.addEventListener("keyup", ((e: KeyboardEvent) => {
      if (e.key === "Control" && !e.ctrlKey) hide();
    }) as EventListener);
    target.addEventListener("blur", hide);
  }
  target.addEventListener("keydown", ((e: KeyboardEvent) => {
    const binding = bindings.get(eventCombo(e));
    if (binding) {
      e.preventDefault();
      binding.handler();
    }
  }) as EventListener);

  return {
    on(combo, handler, label = combo) {
      bindings.set(normalizeCombo(combo), { combo, handler, label });
    },
  };
}
