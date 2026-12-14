import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { AvatarAccessorySlot, AvatarProportions, CharacterHandle, CustomCharacter, EquippedAvatar } from "./boxity";
import { boxity, platform } from "./boxity";
import { EmotePlayer, sample, type EmoteClip } from "./emotes";

/** Walk clips are authored at one stride per second; this matches the procedural walk's cadence. */
const WALK_CLIP_RATE = 10 / (2 * Math.PI);

/**
 * The Boxity character: {staticUrl}/avatars/player.glb, wearing the player's
 * whole look: skin texture (with pants, shirt and face drawn on), the six body
 * parts, all seven body proportions, the hat, the back item and every
 * accessory slot the SDK lists (hair, mask, neck, chest, waist, hand, shoes,
 * and any slot Boxity adds later). Used for the local player and every remote
 * player. The character stays hidden until its whole look has loaded; a failed
 * load keeps it hidden and reports through `onError`, never a placeholder body.
 *
 * A worn custom character (`characterId`) replaces player.glb: same bones, so
 * the walk and every emote play on it; no skin, body parts or proportions;
 * accessories are fitted to its head, torso, wrists and feet. One that can't be
 * resolved or loaded falls back to the regular avatar.
 *
 * When Boxity switches its platform character kit on for this game
 * (Legion.SDK.character), the platform dresses the rig from the look's outfit
 * key instead: the whole look and body shape, including item types added after
 * this game was built. The code below is the fallback for SDKs without the kit,
 * games it is switched off for, and custom characters. Keep both paths.
 */

/** What a player wears; sent to the room so others render the same character. */
export interface AvatarDescriptor {
  equipped: EquippedAvatar;
  proportions: AvatarProportions;
  /** Skin texture URL for this look (the SDK builds it for the local player). */
  skinUrl?: string;
  /** The whole look as one Boxity outfit key; the platform character kit draws it. */
  outfitKey?: string;
}

const OUTFIT_KEY = /^o\d+(?:_[A-Za-z0-9.-]+)*$/;

/** The look's outfit key: the one it carries, else computed by the SDK from its ids ("" on older SDKs). */
function outfitKeyFor(look: AvatarDescriptor): string {
  const carried = look.outfitKey;
  if (carried && carried.length <= 1024 && OUTFIT_KEY.test(carried)) return carried;
  return boxity().avatar.getOutfitKeyFor?.({ ...look.equipped, proportions: look.proportions }) ?? "";
}

const NO_PROPORTIONS: Required<AvatarProportions> = { height: 1, headScale: 1, shoulderWidth: 1, armLength: 1, legOffsetX: 1, torsoScaleX: 1, neckHeight: 1 };

const PART_MESHES: Record<string, string> = {
  head: "default_head",
  armL: "default_arm_L",
  armR: "default_arm_R",
  legL: "default_leg_L",
  legR: "default_leg_R",
  torso: "default_torso",
};
const PART_SOURCES: Record<string, { field: string; dir: string; suffix: string }> = {
  head: { field: "headId", dir: "head", suffix: "" },
  armL: { field: "armLId", dir: "arms", suffix: "_L" },
  armR: { field: "armRId", dir: "arms", suffix: "_R" },
  legL: { field: "legLId", dir: "legs", suffix: "_L" },
  legR: { field: "legRId", dir: "legs", suffix: "_R" },
  torso: { field: "torsoId", dir: "torso", suffix: "" },
};
/** The two original accessories, placed by a fixed bone-local offset rather than a rest-pose origin. */
const FIXED_SLOTS = [
  { field: "hatId", bone: "Neck1", offset: [0, 0.8, 0] },
  { field: "backId", bone: "Spine2", offset: [0, 0, 0] },
] as const;
/** Bones whose sideways spread the shoulder/torso/leg sliders move (see patchSkeleton). */
const ABOVE_SPINE1 = new Set(["Spine2", "ArmL_Offset", "ArmL1", "ArmL2", "ArmR_Offset", "ArmR1", "ArmR2", "Neck_Offset", "Neck1"]);
const SPREAD = 0.8;
const TARGET_HEIGHT = 1.8;
const ATTEMPTS = 3;

let template: THREE.Object3D | null = null;
let templateLoad: Promise<THREE.Object3D> | null = null;
let templateHeight = 0;
const characterCache = new Map<string, Promise<THREE.Object3D>>();
const textureCache = new Map<string, Promise<THREE.Texture>>();
const objCache = new Map<string, Promise<THREE.Object3D>>();
const partCache = new Map<string, Promise<THREE.BufferGeometry>>();

function isEquipped(id: string | null | undefined): id is string {
  return !!id && id !== "-1" && id !== "undefined" && id !== "null";
}

async function retry<T>(label: string, load: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      return await load();
    } catch (error) {
      last = error;
      await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
    }
  }
  throw new Error(`${label} failed after ${ATTEMPTS} attempts`, { cause: last });
}

function avatarCdn(): string {
  return `${platform().staticUrl}/avatars`;
}

/** Loads the shared rig once and checks the bones accessories attach to. */
export function loadAvatarRig(): Promise<THREE.Object3D> {
  if (template) return Promise.resolve(template);
  templateLoad ??= retry("player.glb", () => new GLTFLoader().loadAsync(`${platform().staticUrl}/avatars/player.glb`)).then((gltf) => {
    const bones = new Set<string>();
    gltf.scene.traverse((node) => {
      if ((node as THREE.Bone).isBone) bones.add(node.name);
    });
    const missing = ["Neck1", "Spine2"].filter((name) => !bones.has(name));
    if (missing.length) throw new Error(`player.glb is missing bones: ${missing.join(", ")}`);
    template = gltf.scene;
    return gltf.scene;
  });
  templateLoad.catch(() => (templateLoad = null));
  return templateLoad;
}

/** Loads a custom character's GLB once and checks it is on the Boxity skeleton. */
function loadCharacterModel(url: string): Promise<THREE.Object3D> {
  let pending = characterCache.get(url);
  if (!pending) {
    pending = retry(`character ${url}`, () => new GLTFLoader().loadAsync(url)).then((gltf) => {
      const bones = new Set<string>();
      gltf.scene.traverse((node) => {
        if ((node as THREE.Bone).isBone) bones.add(node.name);
      });
      if (!["Neck1", "Spine2"].every((name) => bones.has(name))) throw new Error("not a Boxity character rig");
      return gltf.scene;
    });
    pending.catch(() => characterCache.delete(url));
    characterCache.set(url, pending);
  }
  return pending;
}

/** The custom character `equipped` names, or null to draw the regular avatar. */
async function resolveCharacter(equipped: EquippedAvatar): Promise<{ character: CustomCharacter; scene: THREE.Object3D } | null> {
  if (!isEquipped(equipped.characterId)) return null;
  try {
    const character = await boxity().avatar.getCharacterFor(equipped);
    return character ? { character, scene: await loadCharacterModel(character.glbUrl) } : null;
  } catch (error) {
    console.warn("[avatar] custom character unavailable, using the regular avatar", error);
    return null;
  }
}

/** Height of player.glb, so a custom character keeps its own height relative to it. */
function standardHeight(): number {
  if (!templateHeight && template) templateHeight = new THREE.Box3().setFromObject(template).getSize(new THREE.Vector3()).y;
  return templateHeight || 6.4;
}

/** A bone's rest transform in player.glb model space. */
function standardBoneWorld(name: string): THREE.Matrix4 {
  let bone: THREE.Object3D | undefined;
  template?.updateMatrixWorld(true);
  template?.traverse((node) => {
    if (!bone && (node as THREE.Bone).isBone && node.name === name) bone = node;
  });
  return bone ? bone.matrixWorld.clone() : new THREE.Matrix4();
}

/**
 * Bone-local placement of a registry accessory: restInverse(bone) × [mirror] ×
 * [widen] × translate(origin). The rest inverse comes from player.glb's bone
 * transforms, never skeleton.boneInverses (the leaf bones' are 90° off).
 */
function slotLocal(bone: string, origin: readonly number[], mirrored: boolean, widen = 1): THREE.Matrix4 {
  const local = standardBoneWorld(bone).invert();
  if (mirrored || widen !== 1) local.multiply(new THREE.Matrix4().makeScale(mirrored ? -widen : widen, 1, 1));
  return local.multiply(new THREE.Matrix4().makeTranslation(origin[0], origin[1], origin[2]));
}

/**
 * Bone-local placement on a custom character for an item authored at
 * `standardLocal` on player.glb's `bone`, fitted to the character's head or
 * torso by the SDK; characters saved without measured boxes scale by anchor.
 */
function characterLocal(character: CustomCharacter, bone: "Neck1" | "Spine1" | "Spine2", standardLocal: THREE.Matrix4): THREE.Matrix4 {
  const fitted = boxity().avatar.characterAccessoryMatrix(character, bone);
  if (!fitted) {
    const anchor = character.rig.anchors[bone] ?? 1;
    return new THREE.Matrix4().makeScale(anchor, anchor, anchor).multiply(standardLocal);
  }
  return new THREE.Matrix4().fromArray(fitted).multiply(standardBoneWorld(bone)).multiply(standardLocal);
}

function loadTexture(url: string): Promise<THREE.Texture> {
  let pending = textureCache.get(url);
  if (!pending) {
    pending = retry(`texture ${url}`, () => new THREE.TextureLoader().loadAsync(url)).then((texture) => {
      texture.flipY = false;
      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
      texture.colorSpace = THREE.SRGBColorSpace;
      return texture;
    });
    pending.catch(() => textureCache.delete(url));
    textureCache.set(url, pending);
  }
  return pending;
}

/** A worn accessory's mesh with its texture, from the SDK's URLs; a fresh copy per call. */
function loadAccessory(urls: { mesh: string; texture: string }): Promise<THREE.Object3D> {
  let pending = objCache.get(urls.mesh);
  if (!pending) {
    pending = Promise.all([
      retry(`mesh ${urls.mesh}`, () => new OBJLoader().loadAsync(urls.mesh)),
      retry(`texture ${urls.texture}`, () => new THREE.TextureLoader().loadAsync(urls.texture)),
    ]).then(([object, texture]) => {
      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
      texture.colorSpace = THREE.SRGBColorSpace;
      // Mirrored copies (the right hand, the right shoe) flip the triangles' winding.
      const material = new THREE.MeshStandardMaterial({ map: texture, alphaTest: 0.5, side: THREE.DoubleSide });
      object.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.material = material;
          mesh.castShadow = true;
        }
      });
      return object;
    });
    pending.catch(() => objCache.delete(urls.mesh));
    objCache.set(urls.mesh, pending);
  }
  return pending.then((object) => object.clone(true));
}

/** Loads a body-part GLB and remaps its skin indices onto the shared rig's bone order. */
function loadPart(url: string, skeleton: THREE.Skeleton): Promise<THREE.BufferGeometry> {
  let pending = partCache.get(url);
  if (!pending) {
    pending = retry(`part ${url}`, () => new GLTFLoader().loadAsync(url)).then((gltf) => {
      let source: THREE.SkinnedMesh | THREE.Mesh | null = null;
      gltf.scene.traverse((node) => {
        if (!source && (node as THREE.Mesh).isMesh) source = node as THREE.Mesh;
      });
      if (!source) throw new Error(`no geometry in ${url}`);
      const mesh = source as THREE.SkinnedMesh;
      const geometry = mesh.geometry.clone();
      if (mesh.isSkinnedMesh && mesh.skeleton) {
        const byName = new Map(skeleton.bones.map((bone, index) => [bone.name, index]));
        const remap = mesh.skeleton.bones.map((bone) => byName.get(bone.name));
        const skinIndex = geometry.getAttribute("skinIndex");
        if (skinIndex) {
          const array = skinIndex.array as Uint16Array;
          for (let i = 0; i < array.length; i++) array[i] = remap[array[i]] ?? array[i];
          skinIndex.needsUpdate = true;
        }
      }
      return geometry;
    });
    pending.catch(() => partCache.delete(url));
    partCache.set(url, pending);
  }
  return pending;
}

/** The skin texture for a look: the plain skin, or the skin with its pants, shirt and face drawn on. */
export function skinUrlFor(equipped: EquippedAvatar): string {
  return boxity().avatar.getSkinTextureUrlFor(equipped);
}

/** One worn accessory piece; a pair (hands, shoes) is two pieces. */
interface WornPiece {
  object: THREE.Object3D;
  bone: string;
  /** Rides the bone (inherits its scale); otherwise only follows its position and rotation each frame. */
  parented: boolean;
  local: THREE.Matrix4;
  /** +1 on the body's left, -1 on its right: which way the shoulder/leg sliders push it. */
  side: number;
  type: string;
  /** Torso items (Spine1/Spine2) are widened with torsoScaleX: rebuilt from these. */
  widen?: { origin: readonly number[]; mirrored: boolean; applied: number };
}

export class Avatar {
  readonly root = new THREE.Group();
  readonly emotes: EmotePlayer;
  onError: (message: string) => void = () => undefined;
  private model: THREE.Object3D | null = null;
  private skeleton: THREE.Skeleton | null = null;
  private bones = new Map<string, THREE.Bone>();
  private rest = new Map<string, THREE.Quaternion>();
  private restPosition = new Map<string, THREE.Vector3>();
  private restScale = new Map<string, THREE.Vector3>();
  private bindPosition = new Map<string, THREE.Vector3>();
  private partMeshes = new Map<string, THREE.SkinnedMesh>();
  private defaultGeometry = new Map<string, THREE.BufferGeometry>();
  private worn: WornPiece[] = [];
  private proportions: Required<AvatarProportions> = { height: 1, headScale: 1, shoulderWidth: 1, armLength: 1, legOffsetX: 1, torsoScaleX: 1, neckHeight: 1 };
  private generation = 0;
  /** The custom character the rig is built from; null for player.glb. */
  private character: CustomCharacter | null = null;
  private walkPhase = 0;
  /** The walk the player chose on Boxity (`walkId`); null plays the procedural walk. */
  private walkClip: EmoteClip | null = null;
  private walkTime = 0;
  private walkRequest = 0;
  /** Bones the walk clip posed, returned to rest when it stops. */
  private walkPosed = new Set<string>();
  /** The platform character kit dressing this rig (pending, then its handle). */
  private platformDress: Promise<CharacterHandle | null> | null = null;
  private platformHandle: CharacterHandle | null = null;

  constructor() {
    this.emotes = new EmotePlayer(this.bones, this.rest);
  }

  /** Builds the rig (player.glb unless `source` is a custom character). Call once loadAvatarRig() has resolved. */
  build(source: THREE.Object3D | null = template): void {
    if (!source) throw new Error("player.glb must load before an Avatar is built");
    this.releasePlatform();
    for (const piece of this.worn) piece.object.removeFromParent();
    this.worn = [];
    this.model?.removeFromParent();
    this.skeleton = null;
    this.bones.clear();
    this.rest.clear();
    this.restPosition.clear();
    this.restScale.clear();
    this.bindPosition.clear();
    this.partMeshes.clear();
    this.defaultGeometry.clear();
    const model = cloneSkinned(source);
    const skeletons = new Set<THREE.Skeleton>();
    model.traverse((node) => {
      const mesh = node as THREE.SkinnedMesh;
      if (mesh.isSkinnedMesh) {
        mesh.castShadow = true;
        mesh.frustumCulled = false;
        const ownMap = source === template ? null : (mesh.material as THREE.MeshStandardMaterial).map;
        mesh.material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, map: ownMap });
        this.skeleton ??= mesh.skeleton;
        skeletons.add(mesh.skeleton);
        for (const [slot, name] of Object.entries(PART_MESHES)) {
          if (mesh.name.toLowerCase() === name) {
            this.partMeshes.set(slot, mesh);
            this.defaultGeometry.set(slot, mesh.geometry);
          }
        }
      }
      if ((node as THREE.Bone).isBone) {
        this.bones.set(node.name, node as THREE.Bone);
        this.rest.set(node.name, node.quaternion.clone());
        this.restPosition.set(node.name, node.position.clone());
        this.restScale.set(node.name, node.scale.clone());
      }
    });
    const rigSkeleton = this.skeleton as THREE.Skeleton | null;
    rigSkeleton?.bones.forEach((bone, index) => {
      this.bindPosition.set(bone.name, new THREE.Vector3().setFromMatrixPosition(rigSkeleton.boneInverses[index].clone().invert()));
    });
    if (source === template) for (const skeleton of skeletons) this.patchSkeleton(skeleton);
    model.visible = false;
    this.model = model;
    this.root.add(model);
    this.fitHeight(1);
  }

  /** Applies a whole look; the character is shown only once every piece has loaded. */
  async wear(look: AvatarDescriptor): Promise<void> {
    if (!this.model || !this.skeleton) return;
    const generation = ++this.generation;
    const equipped = look.equipped;
    void this.setWalk(equipped.walkId);
    this.model.visible = false;
    const custom = await resolveCharacter(equipped);
    if (generation !== this.generation) return;
    if ((custom?.character.glbUrl ?? null) !== (this.character?.glbUrl ?? null)) {
      this.character = custom?.character ?? null;
      this.build(custom ? custom.scene : template);
    }
    if (custom) {
      this.releasePlatform();
      await this.wearOnCharacter(custom.character, equipped, generation);
      return;
    }
    const outfitKey = outfitKeyFor(look);
    if (outfitKey && boxity().character?.canDress(outfitKey)) {
      if (await this.wearPlatform(outfitKey, generation)) return;
      if (generation !== this.generation) return;
    }
    this.releasePlatform();
    const skeleton = this.skeleton!;
    try {
      const cdn = avatarCdn();
      const [skin, parts, pieces] = await Promise.all([
        loadTexture(look.skinUrl || skinUrlFor(equipped)),
        Promise.all(
          Object.entries(PART_SOURCES).map(async ([slot, source]) => {
            const id = equipped[source.field];
            if (!isEquipped(id)) return [slot, this.defaultGeometry.get(slot)!] as const;
            return [slot, await loadPart(`${cdn}/parts/${source.dir}/${id}${source.suffix}.glb`, skeleton)] as const;
          }),
        ),
        this.loadPieces(equipped, null),
      ]);
      if (generation !== this.generation || !this.model) return;
      this.model.traverse((node) => {
        const mesh = node as THREE.SkinnedMesh;
        if (mesh.isSkinnedMesh) {
          const material = mesh.material as THREE.MeshStandardMaterial;
          material.map = skin;
          material.needsUpdate = true;
        }
      });
      for (const [slot, geometry] of parts) {
        const mesh = this.partMeshes.get(slot);
        if (mesh) mesh.geometry = geometry;
      }
      this.proportions = {
        height: look.proportions.height ?? 1,
        headScale: look.proportions.headScale ?? 1,
        shoulderWidth: look.proportions.shoulderWidth ?? 1,
        armLength: look.proportions.armLength ?? 1,
        legOffsetX: look.proportions.legOffsetX ?? 1,
        torsoScaleX: look.proportions.torsoScaleX ?? 1,
        neckHeight: look.proportions.neckHeight ?? 1,
      };
      this.applyProportionBones();
      this.putOn(pieces);
      this.fitHeight(this.proportions.height);
      this.model.visible = true;
    } catch (error) {
      if (generation === this.generation) this.onError(`Your Boxity character could not load: ${(error as Error).message}`);
    }
  }

  /**
   * Has the Boxity platform kit dress the rig in the whole look; it also shapes
   * the body, so this rig's own proportions stay at rest. False when the kit
   * could not draw it (the caller then draws the look itself).
   */
  private async wearPlatform(outfitKey: string, generation: number): Promise<boolean> {
    const kit = boxity().character;
    const model = this.model;
    if (!kit || !model) return false;
    this.putOn([]);
    this.proportions = { ...NO_PROPORTIONS };
    this.applyProportionBones();
    let dressed = false;
    if (!this.platformDress) {
      const dressing = kit.dress({ THREE, GLTFLoader, root: model, outfitKey });
      this.platformDress = dressing;
      const handle = await dressing;
      if (this.platformDress !== dressing) {
        handle?.dispose();
        return false;
      }
      this.platformHandle = handle;
      if (!handle) this.platformDress = null;
      dressed = !!handle;
    } else {
      const handle = await this.platformDress;
      dressed = !!handle && (await handle.update(outfitKey));
    }
    if (!dressed || generation !== this.generation || this.model !== model) return dressed;
    this.fitHeight(1, true);
    model.visible = true;
    return true;
  }

  /** Takes the platform kit's outfit off the rig, if it dressed it. */
  private releasePlatform(): void {
    this.platformHandle?.dispose();
    this.platformHandle = null;
    const pending = this.platformDress;
    this.platformDress = null;
    void pending?.then((handle) => handle?.dispose());
  }

  /** Every accessory on a custom character, fitted to it; no skin, parts or proportions. */
  private async wearOnCharacter(character: CustomCharacter, equipped: EquippedAvatar, generation: number): Promise<void> {
    try {
      const pieces = await this.loadPieces(equipped, character);
      if (generation !== this.generation || !this.model) return;
      this.proportions = { height: 1, headScale: 1, shoulderWidth: 1, armLength: 1, legOffsetX: 1, torsoScaleX: 1, neckHeight: 1 };
      this.putOn(pieces);
      this.fitHeight(1, true);
      this.model.visible = true;
    } catch (error) {
      if (generation === this.generation) this.onError(`Your Boxity character could not load: ${(error as Error).message}`);
    }
  }

  /**
   * Loads the hat, the back item and every slot from the SDK's list, with each
   * piece's bone-local placement: on player.glb (`character` null) or fitted
   * to a custom character.
   */
  private loadPieces(equipped: EquippedAvatar, character: CustomCharacter | null): Promise<WornPiece[]> {
    const avatar = boxity().avatar;
    const loads: Array<Promise<WornPiece[]>> = [];
    for (const slot of FIXED_SLOTS) {
      const urls = avatar.getAccessoryUrls(slot.field, equipped[slot.field]);
      if (!urls) continue;
      const standard = new THREE.Matrix4().makeTranslation(slot.offset[0], slot.offset[1], slot.offset[2]);
      const local = character ? characterLocal(character, slot.bone, standard) : standard;
      loads.push(loadAccessory(urls).then((object) => [{ object, bone: slot.bone, parented: true, local, side: 1, type: slot.field }]));
    }
    for (const slot of avatar.getAccessorySlots()) {
      const urls = avatar.getAccessoryUrls(slot.field, equipped[slot.field]);
      if (!urls) continue;
      loads.push(loadAccessory(urls).then((object) => this.slotPieces(slot, object, character)));
    }
    return Promise.all(loads).then((groups) => groups.flat());
  }

  /** One registry slot's pieces: the item on its bone, plus a mirrored copy when the slot is a pair. */
  private slotPieces(slot: AvatarAccessorySlot, object: THREE.Object3D, character: CustomCharacter | null): WornPiece[] {
    const sides = [{ bone: slot.bone, mirrored: false, side: 1, object }];
    if (slot.mirrorBone) sides.push({ bone: slot.mirrorBone, mirrored: true, side: -1, object: object.clone(true) });
    return sides.map(({ bone, mirrored, side, object: piece }) => {
      const standard = slotLocal(bone, slot.origin, mirrored);
      let local = standard;
      if (character) {
        local = bone === "Neck1" || bone === "Spine1" || bone === "Spine2"
          ? characterLocal(character, bone, standard)
          : new THREE.Matrix4().makeScale(...anchorScale(character, bone)).multiply(standard);
      }
      const torso = !character && (bone === "Spine1" || bone === "Spine2");
      return {
        object: piece,
        bone,
        parented: slot.inheritScale || !!character,
        local,
        side,
        type: slot.type,
        ...(torso ? { widen: { origin: slot.origin, mirrored, applied: 1 } } : {}),
      };
    });
  }

  /** Swaps the worn accessories for `pieces`. */
  private putOn(pieces: WornPiece[]): void {
    for (const piece of this.worn) piece.object.removeFromParent();
    this.worn = pieces;
    for (const piece of pieces) {
      piece.object.matrixAutoUpdate = false;
      piece.object.matrix.copy(piece.local);
      if (piece.parented) this.bones.get(piece.bone)?.add(piece.object);
      else this.model?.add(piece.object);
    }
    this.followBones();
  }

  /** Loads the walk `walkId` names; '-1', an unknown id or any failure keeps the procedural walk. */
  private async setWalk(walkId: string | null | undefined): Promise<void> {
    const request = ++this.walkRequest;
    const walk = isEquipped(walkId)
      ? await (boxity().avatar.getWalkById?.(walkId as string) ?? Promise.resolve(null)).catch(() => null)
      : null;
    if (request === this.walkRequest) this.walkClip = walk?.clip ?? null;
  }

  /** Poses the rig from the chosen walk clip, looping at the procedural walk's cadence. */
  private poseWalkClip(clip: EmoteClip, dt: number): void {
    this.walkTime = (this.walkTime + dt * WALK_CLIP_RATE) % clip.len;
    const euler = new THREE.Euler();
    const delta = new THREE.Quaternion();
    for (const [name, keys] of Object.entries(clip.tracks)) {
      const bone = this.bones.get(name);
      const rest = this.rest.get(name);
      if (!bone || !rest || keys.length === 0) continue;
      sample(keys, this.walkTime, euler);
      bone.quaternion.copy(rest).multiply(delta.setFromEuler(euler));
      this.walkPosed.add(name);
    }
  }

  /** Returns every bone the walk clip posed to its rest rotation. */
  private restWalkBones(): void {
    for (const name of this.walkPosed) {
      const bone = this.bones.get(name);
      const rest = this.rest.get(name);
      if (bone && rest) bone.quaternion.copy(rest);
    }
    this.walkPosed.clear();
  }

  /** Procedural walk/idle/air pose (or the player's chosen walk clip) plus any playing emote. */
  animate(dt: number, anim: string): void {
    if (anim === "walk") this.walkPhase += dt * 10;
    const walkClip = anim === "walk" ? this.walkClip : null;
    if (!walkClip && this.walkPosed.size > 0) this.restWalkBones();
    const swing = anim === "walk" && !walkClip ? Math.sin(this.walkPhase) * 0.7 : anim === "air" ? 0.4 : 0;
    const pose: Array<[string, number]> = [
      ["LegL1", swing], ["LegR1", -swing], ["ArmL1", -swing * 0.7], ["ArmR1", swing * 0.7],
    ];
    const axis = new THREE.Vector3(0, 0, 1);
    for (const [name, angle] of pose) {
      const bone = this.bones.get(name);
      const rest = this.rest.get(name);
      if (bone && rest) bone.quaternion.copy(rest).multiply(new THREE.Quaternion().setFromAxisAngle(axis, angle));
    }
    if (walkClip) this.poseWalkClip(walkClip, dt);
    this.emotes.update(dt, anim !== "idle");
    this.followBones();
  }

  /**
   * Keeps position-only pieces (hands, shoes) on their bones without taking
   * the bones' scale (arm length), shifted sideways by the shoulder/torso/leg
   * sliders that move vertices rather than bones, and widens torso items.
   */
  private followBones(): void {
    if (!this.model || this.worn.length === 0) return;
    const { shoulderWidth, torsoScaleX, legOffsetX } = this.proportions;
    this.model.updateMatrixWorld(true);
    const toModel = this.model.matrixWorld.clone().invert();
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    for (const piece of this.worn) {
      if (piece.widen && piece.widen.applied !== torsoScaleX) {
        piece.widen.applied = torsoScaleX;
        piece.local = slotLocal(piece.bone, piece.widen.origin, piece.widen.mirrored, torsoScaleX);
        piece.object.matrix.copy(piece.local);
      }
      if (piece.parented) continue;
      const bone = this.bones.get(piece.bone);
      if (!bone) continue;
      const boneInModel = toModel.clone().multiply(bone.matrixWorld);
      boneInModel.decompose(position, rotation, new THREE.Vector3());
      const spread = piece.type === "shoes"
        ? SPREAD * (this.bindPosition.get("LegL_Offset")?.x ?? 0.6) * (legOffsetX - 1)
        : SPREAD * (this.bindPosition.get("ArmL_Offset")?.x ?? 2) * (shoulderWidth - 1 + torsoScaleX - 1);
      position.x += piece.side * spread;
      piece.object.matrix.compose(position, rotation, one).multiply(piece.local);
    }
  }

  /** Arm length, neck height and head size, set on the bones from their rest values. */
  private applyProportionBones(): void {
    const { armLength, neckHeight, headScale } = this.proportions;
    for (const [name, bone] of this.bones) {
      const position = this.restPosition.get(name);
      const scale = this.restScale.get(name);
      if (!position || !scale) continue;
      bone.position.copy(position);
      bone.scale.copy(scale);
      if (name.startsWith("Arm")) bone.scale.y = scale.y * armLength;
      if (name === "Neck_Offset") bone.position.y += (this.bindPosition.get(name)?.y ?? 0) * (neckHeight - 1) * SPREAD;
      if (name === "Neck1") bone.scale.multiplyScalar(headScale);
    }
  }

  /**
   * Shoulder width, torso width and leg spacing move vertices, not bones, the
   * same way the Boxity portal draws them: after three.js computes the bone
   * matrices, widen the trunk and push the arms and legs sideways.
   */
  private patchSkeleton(skeleton: THREE.Skeleton): void {
    const update = skeleton.update.bind(skeleton);
    const bind = new Map(skeleton.bones.map((bone, index) => [bone.name, new THREE.Vector3().setFromMatrixPosition(skeleton.boneInverses[index].clone().invert())]));
    const spine1X = bind.get("Spine1")?.x ?? 0;
    const sideways = new THREE.Vector3();
    skeleton.update = () => {
      update();
      const { shoulderWidth, torsoScaleX, legOffsetX } = this.proportions;
      if (shoulderWidth === 1 && torsoScaleX === 1 && legOffsetX === 1) return;
      const matrices = skeleton.boneMatrices;
      const modelToWorld = new THREE.Matrix3().setFromMatrix4(this.model?.matrixWorld ?? new THREE.Matrix4());
      const push = (offset: number, x: number) => {
        sideways.set(x, 0, 0).applyMatrix3(modelToWorld);
        matrices[offset + 12] += sideways.x;
        matrices[offset + 13] += sideways.y;
        matrices[offset + 14] += sideways.z;
      };
      skeleton.bones.forEach((bone, index) => {
        const name = bone.name;
        const offset = index * 16;
        if ((name === "Spine1" || name === "Spine2") && torsoScaleX !== 1) {
          for (let k = 0; k < 4; k++) matrices[offset + k] *= torsoScaleX;
        }
        if (ABOVE_SPINE1.has(name) && torsoScaleX !== 1) push(offset, ((bind.get(name)?.x ?? 0) - spine1X) * (torsoScaleX - 1) * SPREAD);
        if (shoulderWidth !== 1 && name.startsWith("Arm")) push(offset, (bind.get(name.startsWith("ArmL") ? "ArmL_Offset" : "ArmR_Offset")?.x ?? 0) * (shoulderWidth - 1) * SPREAD);
        if (legOffsetX !== 1 && name.startsWith("Leg")) push(offset, (bind.get(name.startsWith("LegL") ? "LegL_Offset" : "LegR_Offset")?.x ?? 0) * (legOffsetX - 1) * SPREAD);
      });
    };
  }

  /** Scales the body to TARGET_HEIGHT * height; `relative` measures against player.glb (custom characters keep their own height). */
  private fitHeight(height: number, relative = false): void {
    if (!this.model) return;
    this.model.scale.setScalar(1);
    this.model.position.set(0, 0, 0);
    this.model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.model);
    const size = box.getSize(new THREE.Vector3());
    const scale = (TARGET_HEIGHT * height) / (relative ? standardHeight() : Math.max(size.y, 0.01));
    this.model.scale.setScalar(scale);
    this.model.position.y = -box.min.y * scale;
    this.followBones();
  }
}

/** A custom character's accessory scale for a wrist or ankle bone, as a uniform xyz triple. */
function anchorScale(character: CustomCharacter, bone: string): [number, number, number] {
  const anchor = character.rig.anchors[bone] ?? 1;
  return [anchor, anchor, anchor];
}
