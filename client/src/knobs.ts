import * as THREE from "three";
import type { Hud } from "./hud";
import type { PlayerController } from "./player";
import type { World } from "./world";

// Boxity event knobs on the client: the server (Server/src/events.ts) sends the
// live values in a "knobs" message whenever they change, and this applies the
// look (sky, fog, light, time of day, weather) and the rules (run speed, jump,
// gravity). Every value is applied the same way whatever event set it; the game
// never needs to know which event is running. Keep this in step with KNOBS on the
// server: a knob declared there must be applied here or on the server.

export type KnobValues = Record<string, number | string | boolean>;

export interface LiveEvent {
  id: string;
  name: string;
  emoji: string;
  endsAt: string;
}

const DEFAULT_SKY = "#9fd3ff";
const FOG_NEAR = 60;
const FOG_FAR = 140;
const SUN_INTENSITY = 2;
const SKY_INTENSITY = 1.4;

const TIME_OF_DAY: Record<string, { sky: string; light: number; tint: string }> = {
  day: { sky: DEFAULT_SKY, light: 1, tint: "#ffffff" },
  sunset: { sky: "#ffb07a", light: 0.8, tint: "#ffc58a" },
  night: { sky: "#1b2445", light: 0.45, tint: "#9db4ff" },
};

const WEATHER: Record<string, { colors: number[]; size: number; fall: number; drift: number; rise?: boolean }> = {
  snow: { colors: [0xffffff], size: 0.25, fall: 2.5, drift: 0.8 },
  rain: { colors: [0x9fc8ff], size: 0.12, fall: 18, drift: 0.2 },
  leaves: { colors: [0xd9822b, 0xb5521b, 0xe8b33a], size: 0.35, fall: 2, drift: 1.6 },
  confetti: { colors: [0xf43f5e, 0xf59e0b, 0x22c55e, 0x3b82f6, 0xa855f7], size: 0.22, fall: 3, drift: 1.2 },
  petals: { colors: [0xffb7d5, 0xffd1e3], size: 0.25, fall: 1.6, drift: 1.4 },
  embers: { colors: [0xff8a3d, 0xffc14d], size: 0.15, fall: 2.2, drift: 0.6, rise: true },
};
const PARTICLES = 700;
const AREA = 60;
const HEIGHT = 30;

const number = (value: unknown, fallback: number) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);
const color = (value: unknown, fallback: string) => (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback);

/** Applies the live knob values to the scene and the local player, and runs the weather. */
export class EventKnobs {
  private weather: THREE.Points | null = null;
  private weatherKind = "none";
  private seeds = new Float32Array(PARTICLES);

  constructor(
    private readonly world: World,
    private readonly player: PlayerController,
    private readonly hud: Hud,
  ) {}

  apply(knobs: KnobValues, events: LiveEvent[] = []): void {
    const time = TIME_OF_DAY[String(knobs.timeOfDay)] ?? TIME_OF_DAY.day;
    const skyKnob = color(knobs.skyColor, DEFAULT_SKY);
    const sky = skyKnob.toLowerCase() !== DEFAULT_SKY ? skyKnob : time.sky;
    const light = number(knobs.lightIntensity, 1) * time.light;
    const tint = color(knobs.lightTint, "#ffffff").toLowerCase() !== "#ffffff" ? color(knobs.lightTint, "#ffffff") : time.tint;

    (this.world.scene.background as THREE.Color).set(sky);
    this.world.fog.color.set(color(knobs.fogColor, DEFAULT_SKY).toLowerCase() !== DEFAULT_SKY ? color(knobs.fogColor, DEFAULT_SKY) : sky);
    const density = Math.min(1, Math.max(0, number(knobs.fogDensity, 0)));
    this.world.fog.near = FOG_NEAR - density * 55;
    this.world.fog.far = FOG_FAR - density * 105;
    this.world.sun.color.set(tint);
    this.world.sun.intensity = SUN_INTENSITY * light;
    this.world.sky.intensity = SKY_INTENSITY * light;

    this.player.eventSpeed = number(knobs.moveSpeed, 1);
    this.player.eventJump = number(knobs.jumpPower, 1);
    this.player.eventGravity = number(knobs.gravity, 1);

    this.setWeather(String(knobs.weather ?? "none"));

    const coins = number(knobs.coinsMultiplier, 1);
    const parts = [coins > 1 ? `${Number(coins.toFixed(2))}× Coins` : null, events[0] ? `${events[0].emoji} ${events[0].name}`.trim() : null].filter(Boolean);
    this.hud.setEventTag(parts.length ? parts.join(" · ") : null);
  }

  private setWeather(kind: string): void {
    if (kind === this.weatherKind) return;
    this.weatherKind = kind;
    if (this.weather) {
      this.world.scene.remove(this.weather);
      this.weather.geometry.dispose();
      (this.weather.material as THREE.Material).dispose();
      this.weather = null;
    }
    const spec = WEATHER[kind];
    if (!spec) return;
    const positions = new Float32Array(PARTICLES * 3);
    const colors = new Float32Array(PARTICLES * 3);
    const tmp = new THREE.Color();
    for (let i = 0; i < PARTICLES; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * AREA;
      positions[i * 3 + 1] = Math.random() * HEIGHT;
      positions[i * 3 + 2] = (Math.random() - 0.5) * AREA;
      tmp.setHex(spec.colors[i % spec.colors.length]);
      colors.set([tmp.r, tmp.g, tmp.b], i * 3);
      this.seeds[i] = Math.random() * Math.PI * 2;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({ size: spec.size, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false });
    this.weather = new THREE.Points(geometry, material);
    this.weather.frustumCulled = false;
    this.world.scene.add(this.weather);
  }

  /** Moves the weather particles around the player. Call once per frame. */
  update(dt: number, center: THREE.Vector3): void {
    const spec = WEATHER[this.weatherKind];
    if (!this.weather || !spec) return;
    this.weather.position.set(center.x, center.y - HEIGHT / 3, center.z);
    const positions = this.weather.geometry.getAttribute("position") as THREE.BufferAttribute;
    const array = positions.array as Float32Array;
    const t = performance.now() / 1000;
    for (let i = 0; i < PARTICLES; i += 1) {
      const y = i * 3 + 1;
      array[y] += (spec.rise ? spec.fall : -spec.fall) * dt;
      array[i * 3] += Math.sin(t + this.seeds[i]) * spec.drift * dt;
      if (array[y] < 0) array[y] += HEIGHT;
      if (array[y] > HEIGHT) array[y] -= HEIGHT;
    }
    positions.needsUpdate = true;
  }
}
