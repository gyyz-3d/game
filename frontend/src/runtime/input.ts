import { $, clamp, sound, w } from "./engine";
import { Action, type ActionId } from "./model";
import type { GameUI, Mode } from "./ui";
const shortcuts: Record<string, ActionId> = {
  KeyF: Action.vehicle,
  KeyV: Action.view,
  KeyG: Action.interact,
  KeyY: Action.greet,
  KeyX: Action.flight,
  KeyU: Action.suit,
  KeyJ: Action.person,
  KeyC: Action.door,
  KeyT: Action.period,
  KeyR: Action.reset,
};
const sheetKeys: Record<string, Mode | "district"> = {
  KeyM: "map",
  KeyN: "district",
  KeyZ: "cars",
  KeyI: "rooms",
  KeyL: "wings",
  Slash: "help",
};
export function bindInput(
  ui: GameUI,
  canvas: HTMLCanvasElement,
  resetTime: () => void,
) {
  const unlock = () => sound.unlock();
  document.addEventListener("pointerdown", unlock, true);
  document.addEventListener("click", (e) => {
    const b = e.target instanceof Element && e.target.closest("button");
    if (b && b.dataset.do) {
      b.focus({ preventScroll: true });
      ui.choose(b.dataset.do);
    } else if (e.target === $("shade")) ui.close();
  });
  $("action").dataset.do = "prompt";
  const moveKeys = [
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
  ];
  window.addEventListener("keydown", (e) => {
    const c = e.code;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!e.repeat) unlock();
    if (ui.panel && c === "Tab") {
      const controls = [
        ...$("sheet").querySelectorAll<HTMLElement>(
          "button,a[href],input,[tabindex]",
        ),
      ].filter((el) =>
        el.tabIndex >= 0 && !el.matches(":disabled") &&
        el.getClientRects().length
      );
      const edge = e.shiftKey ? controls[0] : controls.at(-1);
      if (
        document.activeElement === edge ||
        !$("sheet").contains(document.activeElement)
      ) {
        e.preventDefault();
        (e.shiftKey ? controls.at(-1)! : controls[0]).focus();
      }
      return;
    }
    if (c === "Escape") {
      e.preventDefault();
      if (!e.repeat) ui.back();
      return;
    }
    if (sheetKeys[c]) {
      e.preventDefault();
      if (e.repeat) return;
      const mode = sheetKeys[c];
      if (mode === "district") {
        if (ui.panel !== "map") ui.switchPanel("map");
        ui.atlas.jump("district");
      } else if (ui.panel === mode) ui.close();
      else ui.switchPanel(mode);
      return;
    }
    if (ui.panel) {
      if (
        ui.panel === "menu" && (c === "Enter" || c === "Space") &&
        document.activeElement?.tagName !== "BUTTON"
      ) {
        ui.close();
        e.preventDefault();
      }
      if (
        (ui.panel === "rooms" || ui.panel === "wings" || ui.panel === "cars") &&
        /^Digit[1-9]$/.test(c) && !e.repeat &&
        !(ui.panel === "cars" && +c.slice(-1) > 3)
      ) ui.selectScene(ui.panel, +c.slice(-1) - 1);
      if (ui.panel === "map" && ["Minus", "Equal"].includes(c)) {
        ui.atlas.zoom(c === "Minus" ? .82 : 1.22);
      }
      return;
    }
    ui.intro = false;
    if (moveKeys.includes(c)) {
      e.preventDefault();
      ui.hold.add(c);
    }
    if (e.repeat) return;
    if (shortcuts[c]) {
      e.preventDefault();
      ui.action(shortcuts[c]);
    }
    if (c === "KeyB") ui.choose("sound");
    if (c === "KeyP") ui.photo();
    if (c === "KeyH") ui.choose("hide");
  });
  window.addEventListener("keyup", (e) => ui.hold.delete(e.code));
  window.addEventListener("blur", () => {
    ui.reset();
    sound.pause(true);
  });
  window.addEventListener("focus", () => {
    resetTime();
    sound.pause(!!ui.panel);
  });
  document.addEventListener("visibilitychange", () => {
    ui.reset();
    sound.pause(document.hidden || !!ui.panel);
    resetTime();
  });
  window.addEventListener("resize", () => {
    if (ui.panel === "map") ui.atlas.draw();
  });
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.onpointerdown = (e) => {
    canvas.focus();
    ui.intro = false;
    canvas.setPointerCapture(e.pointerId);
    ui.look = [e.pointerId, e.clientX, e.clientY];
  };
  canvas.onpointermove = (e: PointerEvent) => {
    if (!ui.look || ui.look[0] !== e.pointerId || ui.panel) return;
    const speed = clamp(3.21 / innerWidth, .0019, .006);
    w.view(
      (e.clientX - ui.look[1]) * speed,
      (e.clientY - ui.look[2]) * speed,
      0,
    );
    ui.look = [e.pointerId, e.clientX, e.clientY];
  };
  canvas.onlostpointercapture = () => ui.look = null;
  canvas.onwheel = (e) => {
    e.preventDefault();
    w.view(0, 0, clamp(e.deltaY * .011, -1.7, 1.7));
  };
  const stick = $("joystick"),
    move = (e: PointerEvent) => {
      if (ui.panel || !stick.hasPointerCapture(e.pointerId)) return;
      const r = stick.getBoundingClientRect(),
        x = e.clientX - r.left - r.width / 2,
        y = e.clientY - r.top - r.height / 2;
      const k = 1 / Math.max(r.width * .36, Math.hypot(x, y));
      ui.steer = [x * k, -y * k];
      stick.querySelector<HTMLElement>(":scope > *")!.style.transform =
        "translate(" + (x * k * 33) + "px," + (y * k * 33) + "px)";
    };
  stick.onpointerdown = (e) => {
    stick.setPointerCapture(e.pointerId);
    move(e);
  };
  stick.onpointermove = move;
  stick.onlostpointercapture = () => {
    ui.steer = [0, 0];
    stick.querySelector<HTMLElement>(":scope > *")!.style.transform = "";
  };
  for (const node of document.querySelectorAll<HTMLElement>("[data-hold]")) {
    node.onpointerdown = (e) => {
      node.setPointerCapture(e.pointerId);
      ui.hold.add(node.dataset.hold!);
      node.classList.add("active");
      if (node.id === "touchDown") ui.action(Action.door);
    };
    node.onlostpointercapture = () => {
      ui.hold.delete(node.dataset.hold!);
      node.classList.remove("active");
    };
  }
}
