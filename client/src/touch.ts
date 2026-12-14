import type { PlayerController } from "./player";

/**
 * Touch controls: a joystick on the left, a jump button on the right, and
 * drag anywhere else to turn the camera. Every pointer is tracked through
 * down / move / up / cancel so a held control can never stick.
 */
export function bindTouchControls(player: PlayerController, host: HTMLElement, canvas: HTMLCanvasElement): void {
  const pad = document.createElement("div");
  pad.className = "joystick";
  const knob = document.createElement("div");
  knob.className = "joystick-knob";
  pad.append(knob);
  const jump = document.createElement("button");
  jump.className = "jump-button";
  jump.type = "button";
  jump.textContent = "Jump";
  jump.setAttribute("aria-label", "Jump");
  host.append(pad, jump);

  let stickPointer: number | null = null;
  const radius = 48;
  const moveStick = (event: PointerEvent) => {
    const rect = pad.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    const length = Math.min(Math.hypot(dx, dy), radius);
    const angle = Math.atan2(dy, dx);
    const x = Math.cos(angle) * length;
    const y = Math.sin(angle) * length;
    knob.style.transform = `translate(${x}px, ${y}px)`;
    player.input.x = x / radius;
    player.input.y = -y / radius;
  };
  const releaseStick = () => {
    stickPointer = null;
    knob.style.transform = "";
    player.input.x = 0;
    player.input.y = 0;
  };
  pad.addEventListener("pointerdown", (event) => {
    stickPointer = event.pointerId;
    pad.setPointerCapture(event.pointerId);
    moveStick(event);
  });
  pad.addEventListener("pointermove", (event) => {
    if (event.pointerId === stickPointer) moveStick(event);
  });
  pad.addEventListener("pointerup", releaseStick);
  pad.addEventListener("pointercancel", releaseStick);

  jump.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    player.input.jump = true;
  });

  const looks = new Map<number, { x: number; y: number }>();
  canvas.addEventListener("touchstart", (event) => event.preventDefault(), { passive: false });
  canvas.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch") return;
    looks.set(event.pointerId, { x: event.clientX, y: event.clientY });
  });
  canvas.addEventListener("pointermove", (event) => {
    const last = looks.get(event.pointerId);
    if (!last) return;
    player.look((event.clientX - last.x) * 2, (event.clientY - last.y) * 2);
    looks.set(event.pointerId, { x: event.clientX, y: event.clientY });
  });
  const endLook = (event: PointerEvent) => looks.delete(event.pointerId);
  canvas.addEventListener("pointerup", endLook);
  canvas.addEventListener("pointercancel", endLook);
}
