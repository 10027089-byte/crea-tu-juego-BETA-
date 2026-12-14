import * as THREE from "three";

/** A walkable box: the player stands on its top face. */
export interface Platform {
  min: THREE.Vector3;
  max: THREE.Vector3;
}

/** Coin spots and goal; must match Server/src/rooms/ArenaRoom.ts. */
export const COIN_SPOTS: ReadonlyArray<[number, number, number]> = [
  [4, 1, 0], [8, 2.5, -3], [12, 4, 0], [16, 5.5, 3], [20, 7, 0],
  [-4, 1, 4], [-8, 1, -4], [0, 1, 8], [0, 1, -8], [24, 8.5, 0],
];
export const GOAL: [number, number, number] = [28, 9, 0];
export const SPAWN = new THREE.Vector3(0, 1, 0);
export const KILL_Y = -20;

/** The arena: sky, light, ground and, unless built empty for the creator, a staircase of platforms to a goal and coins. */
export class World {
  readonly scene = new THREE.Scene();
  readonly platforms: Platform[] = [];
  readonly coins = new Map<string, THREE.Mesh>();
  readonly goal: THREE.Mesh | null = null;
  /** Lights and fog, also changed by Boxity event knobs (client/src/knobs.ts). */
  readonly sun: THREE.DirectionalLight;
  readonly sky: THREE.HemisphereLight;
  readonly fog: THREE.Fog;
  /** One unit box and one material per colour, shared by every box: a draw-call setup per colour, not per mesh. */
  private readonly unitBox = new THREE.BoxGeometry(1, 1, 1);
  private readonly materials = new Map<number, THREE.MeshStandardMaterial>();

  constructor(empty = false) {
    this.scene.background = new THREE.Color(0x9fd3ff);
    this.fog = new THREE.Fog(0x9fd3ff, 60, 140);
    this.scene.fog = this.fog;
    this.sky = new THREE.HemisphereLight(0xffffff, 0x6b8f5e, 1.4);
    this.scene.add(this.sky);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.position.set(20, 40, 10);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40 });
    this.scene.add(this.sun);

    if (empty) {
      this.addBox(new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(80, 1, 80), 0x8fd16f);
      return;
    }
    this.addBox(new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(30, 1, 30), 0x8fd16f);
    const steps: Array<[number, number, number, number]> = [
      [8, 1.5, -3, 0xffb347], [12, 3, 0, 0xff6b6b], [16, 4.5, 3, 0x6bc5ff], [20, 6, 0, 0xc77dff], [24, 7.5, 0, 0xffd93d],
    ];
    for (const [x, y, z, color] of steps) this.addBox(new THREE.Vector3(x, y - 0.5, z), new THREE.Vector3(3, 1, 3), color);
    this.addBox(new THREE.Vector3(GOAL[0], GOAL[1] - 1.5, GOAL[2]), new THREE.Vector3(5, 1, 5), 0xffffff);

    this.goal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.2, 1.2, 0.2, 32),
      new THREE.MeshStandardMaterial({ color: 0x33dd77, emissive: 0x115522 }),
    );
    this.goal.position.set(GOAL[0], GOAL[1] - 0.9, GOAL[2]);
    this.scene.add(this.goal);

    const coinGeometry = new THREE.CylinderGeometry(0.45, 0.45, 0.12, 24);
    const coinMaterial = new THREE.MeshStandardMaterial({ color: 0xffd700, metalness: 0.6, roughness: 0.3 });
    COIN_SPOTS.forEach(([x, y, z], index) => {
      const coin = new THREE.Mesh(coinGeometry, coinMaterial);
      coin.rotation.x = Math.PI / 2;
      coin.position.set(x, y, z);
      coin.castShadow = true;
      this.scene.add(coin);
      this.coins.set(String(index), coin);
    });
  }

  /** Applies the portal's graphics_quality setting. */
  setQuality(quality: string, renderer: THREE.WebGLRenderer): void {
    const high = quality === "High" || quality === "Ultra";
    renderer.shadowMap.enabled = high;
    this.sun.castShadow = high;
    const mapSize = quality === "Ultra" ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== mapSize) {
      this.sun.shadow.mapSize.set(mapSize, mapSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === "Ultra" ? 2 : quality === "Low" ? 0.75 : 1.25));
  }

  update(dt: number): void {
    for (const coin of this.coins.values()) coin.rotation.z += dt * 2;
    if (this.goal) this.goal.rotation.y += dt;
  }

  /** Height of the highest platform top under (x, z) at or below `y`, or -Infinity. */
  groundBelow(x: number, z: number, y: number): number {
    let best = -Infinity;
    for (const platform of this.platforms) {
      if (x < platform.min.x || x > platform.max.x || z < platform.min.z || z > platform.max.z) continue;
      if (platform.max.y <= y + 0.05 && platform.max.y > best) best = platform.max.y;
    }
    return best;
  }

  private material(color: number): THREE.MeshStandardMaterial {
    let material = this.materials.get(color);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
      this.materials.set(color, material);
    }
    return material;
  }

  /** A static box: shared shape and colour, scaled per mesh, its matrix worked out once. */
  private addBox(center: THREE.Vector3, size: THREE.Vector3, color: number): void {
    const mesh = new THREE.Mesh(this.unitBox, this.material(color));
    mesh.position.copy(center);
    mesh.scale.copy(size);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.scene.add(mesh);
    const half = size.clone().multiplyScalar(0.5);
    this.platforms.push({ min: center.clone().sub(half), max: center.clone().add(half) });
  }
}
