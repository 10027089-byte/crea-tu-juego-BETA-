import * as THREE from "three";
import { KILL_Y, SPAWN, type World } from "./world";

// Reference controller (from Boxity's Growden hub). Keep its feel unless the
// player asked for different controls: momentum, coyote time, jump buffering,
// smooth turning and a damped camera are what make movement feel good.
const RUN_SPEED = 9;
const GROUND_ACCEL = 38;
const GROUND_BRAKE = 30;
const AIR_ACCEL = 14;
const JUMP_SPEED = 9.5;
const GRAVITY = 26;
/** How fast the body turns to face where it runs (higher is snappier). */
const TURN_RATE = 14;
/** Grace after walking off an edge, and before landing, in which Jump still works. */
const COYOTE_S = 0.12;
const JUMP_BUFFER_S = 0.15;
const CAMERA_DISTANCE = 7.5;
const CAMERA_FOLLOW = 12;
/** Pitch limits of the orbit camera, and the lowest it may sit above the player's feet. */
const MIN_PITCH = 0.08;
const MAX_PITCH = 1.2;
const MIN_CAMERA_HEIGHT = 0.9;
/** Mouse moves bigger than this in one event are browser glitches (pointer-lock spikes), not the player. */
const MAX_MOUSE_STEP = 120;
const UP = new THREE.Vector3(0, 1, 0);
/** Ground covered per footstep at a run. */
const STEP_LENGTH = 2.3;
/** Shorter hops than this land without a landing cue. */
const LANDING_AIR_S = 0.25;

/** Movement input from keyboard, mouse and the touch controls. */
export interface MoveInput {
  /** -1..1 strafe / forward from keys or the joystick. */
  x: number;
  y: number;
  jump: boolean;
}

/** Moves `current` toward `target` at a rate independent of the frame rate. */
export function damp(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

/** Turns angle `current` toward `target` along the shorter way round, independent of the frame rate. */
export function dampAngle(current: number, target: number, rate: number, dt: number): number {
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + delta * (1 - Math.exp(-rate * dt));
}

/**
 * The local player's body: momentum-based movement (it speeds up, slows down
 * and turns smoothly) on the arena's boxes, with a damped third-person orbit
 * camera. The visible character is the Boxity Avatar parented to `root`;
 * there is no other player mesh.
 */
export class PlayerController {
  readonly root = new THREE.Group();
  readonly velocity = new THREE.Vector3();
  readonly input: MoveInput = { x: 0, y: 0, jump: false };
  yaw = 0;
  pitch = 0.35;
  sensitivity = 1;
  speedMultiplier = 1;
  jumpMultiplier = 1;
  /** Boxity event knobs (client/src/knobs.ts): run speed, jump power and gravity factors, 1 outside events. */
  eventSpeed = 1;
  eventJump = 1;
  eventGravity = 1;
  grounded = false;
  frozen = false;
  anim: "idle" | "walk" | "air" = "idle";
  /** Horizontal speed as a share of a full run. */
  speed01 = 0;
  /** Cues from the last update, for sounds or effects: a jump, a landing (with its air time) and footsteps taken. */
  jumped = false;
  landedAfter = 0;
  steps = 0;
  private airTime = 0;
  private strideTravel = 0;
  private facing = 0;
  private sinceGrounded = 0;
  private sinceJumpPressed = Infinity;
  private readonly wish = new THREE.Vector3();
  private readonly cameraTarget = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private cameraPlaced = false;

  constructor(private readonly world: World, private readonly camera: THREE.PerspectiveCamera) {
    this.respawn();
  }

  respawn(): void {
    this.root.position.copy(SPAWN);
    this.velocity.set(0, 0, 0);
    this.facing = this.yaw + Math.PI;
    this.root.rotation.y = this.facing;
    this.cameraPlaced = false;
  }

  look(dx: number, dy: number): void {
    this.yaw -= dx * 0.0025 * this.sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0025 * this.sensitivity, MIN_PITCH, MAX_PITCH);
  }

  update(dt: number): void {
    this.jumped = false;
    this.landedAfter = 0;
    this.steps = 0;
    const wasGrounded = this.grounded;
    const wish = this.wish.set(this.input.x, 0, -this.input.y);
    if (this.frozen) wish.set(0, 0, 0);
    if (wish.lengthSq() > 1) wish.normalize();
    wish.applyAxisAngle(UP, this.yaw);

    const top = RUN_SPEED * this.speedMultiplier * this.eventSpeed;
    const targetX = wish.x * top;
    const targetZ = wish.z * top;
    const accelerating = wish.lengthSq() > 0.0001;
    const rate = this.grounded ? (accelerating ? GROUND_ACCEL : GROUND_BRAKE) : AIR_ACCEL;
    const step = rate * dt;
    const dx = targetX - this.velocity.x;
    const dz = targetZ - this.velocity.z;
    const gap = Math.hypot(dx, dz);
    if (gap <= step) {
      this.velocity.x = targetX;
      this.velocity.z = targetZ;
    } else {
      this.velocity.x += (dx / gap) * step;
      this.velocity.z += (dz / gap) * step;
    }

    if (this.input.jump) this.sinceJumpPressed = 0;
    this.input.jump = false;
    this.sinceJumpPressed += dt;
    this.sinceGrounded = this.grounded ? 0 : this.sinceGrounded + dt;
    if (!this.frozen && this.sinceJumpPressed <= JUMP_BUFFER_S && this.sinceGrounded <= COYOTE_S && this.velocity.y <= 0.01) {
      this.velocity.y = JUMP_SPEED * this.jumpMultiplier * this.eventJump;
      this.grounded = false;
      this.jumped = true;
      this.sinceGrounded = COYOTE_S + 1;
      this.sinceJumpPressed = Infinity;
    }
    this.velocity.y -= GRAVITY * this.eventGravity * dt;

    const position = this.root.position;
    const before = position.y;
    position.addScaledVector(this.velocity, dt);
    const ground = this.world.groundBelow(position.x, position.z, before);
    if (position.y <= ground && this.velocity.y <= 0) {
      position.y = ground;
      this.velocity.y = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }
    if (position.y < KILL_Y) this.respawn();
    if (this.grounded && !wasGrounded && this.airTime > LANDING_AIR_S) this.landedAfter = this.airTime;
    this.airTime = this.grounded ? 0 : this.airTime + dt;

    const horizontal = Math.hypot(this.velocity.x, this.velocity.z);
    this.speed01 = Math.min(1, horizontal / RUN_SPEED);
    if (this.grounded && horizontal > 0.6) {
      this.strideTravel += horizontal * dt;
      while (this.strideTravel >= STEP_LENGTH) {
        this.strideTravel -= STEP_LENGTH;
        this.steps++;
      }
    } else if (this.grounded) {
      this.strideTravel = STEP_LENGTH * 0.6;
    }
    if (horizontal > 0.4) this.facing = dampAngle(this.facing, Math.atan2(this.velocity.x, this.velocity.z), TURN_RATE, dt);
    this.root.rotation.y = this.facing;
    this.anim = !this.grounded ? "air" : horizontal > 0.6 ? "walk" : "idle";

    const targetY = position.y + 1.6;
    if (!this.cameraPlaced) {
      this.cameraTarget.set(position.x, targetY, position.z);
      this.cameraPlaced = true;
    } else {
      this.cameraTarget.x = damp(this.cameraTarget.x, position.x, CAMERA_FOLLOW, dt);
      this.cameraTarget.y = damp(this.cameraTarget.y, targetY, CAMERA_FOLLOW * 0.6, dt);
      this.cameraTarget.z = damp(this.cameraTarget.z, position.z, CAMERA_FOLLOW, dt);
    }
    this.offset.set(
      Math.sin(this.yaw) * Math.cos(this.pitch) * CAMERA_DISTANCE,
      Math.sin(this.pitch) * CAMERA_DISTANCE,
      Math.cos(this.yaw) * Math.cos(this.pitch) * CAMERA_DISTANCE,
    );
    this.camera.position.copy(this.cameraTarget).add(this.offset);
    this.camera.position.y = Math.max(this.camera.position.y, position.y + MIN_CAMERA_HEIGHT);
    this.camera.lookAt(this.cameraTarget);
  }
}

/** Keyboard + mouse: WASD/arrows, Space to jump, drag or pointer lock to look. */
export function bindDesktopControls(player: PlayerController, canvas: HTMLCanvasElement): void {
  const keys = new Set<string>();
  const sync = () => {
    player.input.x = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
    player.input.y = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
  };
  window.addEventListener("keydown", (event) => {
    if ((event.target as HTMLElement | null)?.closest?.("input, textarea")) return;
    keys.add(event.code);
    if (event.code === "Space") player.input.jump = true;
    sync();
  });
  window.addEventListener("keyup", (event) => {
    keys.delete(event.code);
    sync();
  });
  window.addEventListener("blur", () => {
    keys.clear();
    sync();
  });
  canvas.addEventListener("click", () => {
    // The creator's edit mode places blocks with clicks, so it opts out via dataset.
    if (canvas.dataset.noLock) return;
    if (!matchMedia("(pointer: coarse)").matches) void canvas.requestPointerLock?.();
  });
  // Chrome can report one huge movement while the pointer is locked, most often on the first event after
  // the lock is (re)taken; acting on it spins the camera in a frame. Those events are dropped.
  let skipNextMove = false;
  document.addEventListener("pointerlockchange", () => (skipNextMove = true));
  window.addEventListener("mousemove", (event) => {
    if (document.pointerLockElement !== canvas) return;
    if (skipNextMove) {
      skipNextMove = false;
      return;
    }
    if (Math.abs(event.movementX) > MAX_MOUSE_STEP || Math.abs(event.movementY) > MAX_MOUSE_STEP) return;
    player.look(event.movementX, event.movementY);
  });
}
