export const byId = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export const clamp = (x: number, min: number, max: number) =>
  Math.min(max, Math.max(min, x));
const shortcuts: Record<string, string> = {
  KeyM: "map",
  KeyN: "district",
  KeyZ: "cars",
  KeyI: "rooms",
  KeyL: "wings",
  Slash: "help",
  KeyF: "ride",
  KeyV: "view",
  KeyG: "prompt",
  KeyY: "greet",
  KeyX: "flight",
  KeyU: "suit",
  KeyJ: "person",
  KeyT: "light",
  KeyR: "reset",
  KeyP: "photo",
  KeyB: "sound",
  KeyH: "hide",
  KeyK: "search",
  KeyO: "lock",
};
const movement = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyQ",
  "KeyE",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "ShiftLeft",
  "ShiftRight",
  "Space",
  "KeyC",
]);

export function focusable() {
  return Array.from(
    byId("sheet").querySelectorAll<HTMLElement>(
      "button,a[href],input,[tabindex]",
    ),
  )
    .filter((el) =>
      el.tabIndex >= 0 && !el.matches(":disabled") && el.getClientRects().length
    );
}

export class Controls {
  readonly keys = new Set<string>();
  readonly steer = [0, 0];
  private readonly listeners = new AbortController();
  private drag?: { id: number; x: number; y: number; distance: number };
  private stick?: number;
  private jump = false;
  pitch = 0;
  orbit = 0;
  zoom = 4.4;
  sensitivity = 1;
  private lastTurn = -Infinity;
  get looking() {
    return !!this.drag ||
      (document.pointerLockElement !== null &&
        performance.now() - this.lastTurn < 160);
  }
  held(key: string) {
    return Number(this.keys.has(key));
  }
  takeJump() {
    const value = this.jump;
    this.jump = false;
    return value;
  }
  turn(dx: number, dy: number) {
    this.lastTurn = performance.now();
    this.orbit -= dx * .004 * this.sensitivity;
    this.pitch = clamp(this.pitch - dy * .003 * this.sensitivity, -1.36, 1.25);
  }
  clear() {
    this.keys.clear();
    this.steer.fill(0);
    this.drag = undefined;
    this.stick = undefined;
    this.jump = false;
    byId("joystick").firstElementChild!.removeAttribute("style");
    document.querySelectorAll("#touch .active").forEach((el) =>
      el.classList.remove("active")
    );
  }

  constructor(
    canvas: HTMLCanvasElement,
    paused: () => boolean,
    action: (key: string) => void,
    walk: (x: number, y: number) => void,
  ) {
    const signal = this.listeners.signal;
    const press = (key: string) => {
      if (key === "Space" && !this.keys.has(key)) this.jump = true;
      this.keys.add(key);
    };
    document.addEventListener("click", (e) => {
      const target = e.target instanceof Element &&
        e.target.closest<HTMLButtonElement>("button[data-do]");
      if (target) {
        target.focus({ preventScroll: true });
        action(target.dataset.do!);
        // A pointer click on a prompt must not redirect the next Space
        // (jump/brake/rise) to a second activation of that button.
        if (e.detail && !paused() && byId("hud").contains(target)) {
          canvas.focus({ preventScroll: true });
        }
      } else if (e.target === byId("shade")) action("close");
    }, { signal });
    window.addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.code === "Escape") {
        e.preventDefault();
        if (!e.repeat) action("back");
        return;
      }
      if (paused()) {
        const mode = byId("sheet").dataset.mode;
        if (e.code === "Tab") {
          const controls = focusable();
          if (
            document.activeElement ===
              (e.shiftKey ? controls[0] : controls.at(-1)) ||
            !byId("sheet").contains(document.activeElement)
          ) {
            e.preventDefault();
            (e.shiftKey ? controls.at(-1) : controls[0])?.focus();
          }
        } else if (mode === "menu" && !e.repeat) {
          const button = Array.from(
            byId("body").querySelectorAll<HTMLButtonElement>(
              "button[data-code]",
            ),
          ).find((item) => item.dataset.code === e.code);
          if (button) {
            e.preventDefault();
            button.click();
          }
        } else if (mode === "map") {
          if (!e.repeat && e.code === "KeyM") action("close");
          if (e.code === "Minus" || e.code === "Equal") {
            e.preventDefault();
            action(e.code === "Equal" ? "zoomInKey" : "zoomOutKey");
          }
        } else if (
          !e.repeat &&
          (mode === "cars" || mode === "rooms" || mode === "wings") &&
          /^Digit[1-9]$/.test(e.code)
        ) {
          byId("body").querySelectorAll<HTMLButtonElement>(
            ".cards button",
          )[Number(e.code.at(-1)) - 1]?.click();
        }
        return;
      }
      if (
        e.code === "Space" &&
        document.activeElement instanceof HTMLButtonElement
      ) return;
      if (shortcuts[e.code]) {
        e.preventDefault();
        if (!e.repeat) action(shortcuts[e.code]);
      } else if (movement.has(e.code)) {
        e.preventDefault();
        if (!e.repeat) {
          if (e.code === "KeyC") action("door");
          press(e.code);
        }
      }
    }, { signal });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code), {
      signal,
    });
    window.addEventListener("blur", () => this.clear(), { signal });
    canvas.addEventListener("pointerdown", (e) => {
      if (
        paused() || this.drag || document.pointerLockElement || e.button !== 0
      ) return;
      canvas.focus();
      canvas.setPointerCapture(e.pointerId);
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, distance: 0 };
    }, { signal });
    canvas.addEventListener("pointermove", (e) => {
      const pointer = this.drag;
      if (paused() || !pointer || pointer.id !== e.pointerId) return;
      const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.distance += Math.abs(dx) + Math.abs(dy);
      if (pointer.distance >= 4) this.turn(dx, dy);
    }, { signal });
    canvas.addEventListener("pointerup", (e) => {
      if (this.drag?.id !== e.pointerId) return;
      if (this.drag.distance < 4 && !paused()) walk(e.clientX, e.clientY);
      this.drag = undefined;
    }, { signal });
    canvas.addEventListener("lostpointercapture", (e) => {
      if (this.drag?.id === e.pointerId) this.drag = undefined;
    }, { signal });
    document.addEventListener("mousemove", (e) => {
      if (document.pointerLockElement === canvas && !paused()) {
        this.turn(e.movementX, e.movementY);
      }
    }, { signal });
    canvas.addEventListener("wheel", (e) => {
      if (!paused()) this.zoom = clamp(this.zoom + e.deltaY * .006, 1.8, 16);
    }, { signal });
    const stick = byId("joystick");
    const pull = (e: PointerEvent) => {
      if (this.stick !== e.pointerId) return;
      const box = stick.getBoundingClientRect();
      const dx = (e.clientX - box.left - box.width / 2) * 3 / box.width;
      const dy = (e.clientY - box.top - box.height / 2) * 3 / box.height;
      const scale = Math.max(1, Math.hypot(dx, dy));
      this.steer[0] = dx / scale;
      this.steer[1] = -dy / scale;
      stick.querySelector("i")!.style.transform = "translate(" +
        this.steer[0] * 34 + "px," + (-this.steer[1] * 34) + "px)";
    };
    stick.addEventListener("pointerdown", (e) => {
      if (this.stick !== undefined) return;
      this.stick = e.pointerId;
      stick.setPointerCapture(e.pointerId);
      pull(e);
    }, { signal });
    stick.addEventListener("pointermove", pull, { signal });
    stick.addEventListener("lostpointercapture", () => {
      this.stick = undefined;
      this.steer.fill(0);
      stick.firstElementChild!.removeAttribute("style");
    }, { signal });
    document.querySelectorAll<HTMLElement>("[data-hold]").forEach((button) => {
      const key = button.dataset.hold!;
      button.addEventListener("pointerdown", (e) => {
        button.setPointerCapture(e.pointerId);
        button.classList.add("active");
        if (key === "KeyC") action("door");
        press(key);
      }, { signal });
      button.addEventListener("lostpointercapture", () => {
        button.classList.remove("active");
        this.keys.delete(key);
      }, { signal });
    });
  }
  dispose() {
    this.listeners.abort();
  }
}
