import * as THREE from "three";
import { platform } from "./boxity";

/** [timeSeconds, xDegrees, yDegrees, zDegrees] */
type Key = [number, number, number, number];

/** A Boxity emote or walk clip on the standard rig. */
export interface EmoteClip {
  len: number;
  loop: boolean;
  tracks: Record<string, Key[]>;
}

let catalog: Promise<Map<string, EmoteClip>> | null = null;

/** The emote catalogue, fetched once from {apiUrl}/v1/avatar/emotes. */
export function loadEmoteCatalog(): Promise<Map<string, EmoteClip>> {
  catalog ??= fetch(`${platform().apiUrl}/v1/avatar/emotes`)
    .then((response) => (response.ok ? response.json() : []))
    .then((body: unknown) => {
      const list = Array.isArray(body) ? body : ((body as { emotes?: unknown[] })?.emotes ?? []);
      const clips = new Map<string, EmoteClip>();
      for (const entry of list as Array<{ id?: string; clip?: EmoteClip }>) {
        if (entry?.id && entry.clip?.tracks) clips.set(entry.id, entry.clip);
      }
      return clips;
    })
    .catch(() => new Map());
  return catalog;
}

function smoothstep(s: number): number {
  return s * s * (3 - 2 * s);
}

/** One track at time `t`, as a radian XYZ euler delta over the bone's rest rotation. */
export function sample(keys: Key[], t: number, out: THREE.Euler): void {
  if (t <= keys[0][0]) {
    out.set(keys[0][1], keys[0][2], keys[0][3]);
  } else if (t >= keys[keys.length - 1][0]) {
    const last = keys[keys.length - 1];
    out.set(last[1], last[2], last[3]);
  } else {
    let i = 0;
    while (i < keys.length - 2 && keys[i + 1][0] < t) i++;
    const [t0, ...a] = keys[i];
    const [t1, ...b] = keys[i + 1];
    const s = smoothstep((t - t0) / Math.max(t1 - t0, 1e-6));
    out.set(a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s);
  }
  out.set(THREE.MathUtils.degToRad(out.x), THREE.MathUtils.degToRad(out.y), THREE.MathUtils.degToRad(out.z), "XYZ");
}

/**
 * Plays Boxity emote clips on the standard rig: degree deltas over the bind
 * pose, euler XYZ right-multiplied onto each bone's rest rotation, smoothstep
 * between keys, ~0.1 s blend in, stopped by movement. Never throws.
 */
export class EmotePlayer {
  private clip: EmoteClip | null = null;
  private time = 0;
  private blend = 0;

  constructor(
    private readonly bones: Map<string, THREE.Bone>,
    private readonly rest: Map<string, THREE.Quaternion>,
  ) {}

  async play(emoteId: string): Promise<void> {
    const clip = (await loadEmoteCatalog()).get(emoteId);
    if (!clip) return;
    this.clip = clip;
    this.time = 0;
    this.blend = 0;
  }

  stop(): void {
    this.clip = null;
  }

  get playing(): boolean {
    return this.clip !== null;
  }

  update(dt: number, moving: boolean): void {
    if (!this.clip) return;
    if (moving) {
      this.stop();
      return;
    }
    this.time += dt;
    if (this.time > this.clip.len) {
      if (!this.clip.loop) {
        this.stop();
        return;
      }
      this.time %= this.clip.len;
    }
    this.blend = Math.min(1, this.blend + dt / 0.1);
    const euler = new THREE.Euler();
    const delta = new THREE.Quaternion();
    for (const [name, keys] of Object.entries(this.clip.tracks)) {
      const bone = this.bones.get(name);
      const rest = this.rest.get(name);
      if (!bone || !rest || keys.length === 0) continue;
      sample(keys, this.time, euler);
      delta.setFromEuler(euler);
      const target = rest.clone().multiply(delta);
      bone.quaternion.slerp(target, this.blend);
    }
  }
}
