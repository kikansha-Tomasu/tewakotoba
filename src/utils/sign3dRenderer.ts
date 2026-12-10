import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  FaceExpression,
  HandPose,
  HandShapeType,
  SignEntry,
} from '../data/signDictionary';

const AVATAR_MODEL_URL = '/models/avatar/instructor.glb?v=male4';

export interface SampledSignPose {
  left: HandPose;
  right: HandPose;
  headTilt: number;
  headNod: number;
  /** Optional continuous handshape morphing (0 = fromShape, 1 = toShape) for zero-snap 3D transitions */
  leftFromShape?: HandShapeType;
  leftToShape?: HandShapeType;
  leftShapeBlend?: number;
  rightFromShape?: HandShapeType;
  rightToShape?: HandShapeType;
  rightShapeBlend?: number;
}

interface BoneRest {
  bone: THREE.Bone;
  restQuat: THREE.Quaternion;
  restPos: THREE.Vector3;
}

interface FingerRig {
  thumb: [BoneRest | null, BoneRest | null, BoneRest | null];
  index: [BoneRest | null, BoneRest | null, BoneRest | null];
  middle: [BoneRest | null, BoneRest | null, BoneRest | null];
  ring: [BoneRest | null, BoneRest | null, BoneRest | null];
  pinky: [BoneRest | null, BoneRest | null, BoneRest | null];
  tips: [THREE.Bone | null, THREE.Bone | null, THREE.Bone | null, THREE.Bone | null, THREE.Bone | null];
}

interface ArmRig {
  shoulder: BoneRest | null;
  upper: BoneRest;
  fore: BoneRest;
  foreTwist1: BoneRest | null;
  foreTwist2: BoneRest | null;
  hand: BoneRest;
  upperLen: number;
  foreLen: number;
  fingers: FingerRig;
  /** Anatomical side: +1 = avatar Left (+X viewer right), -1 = avatar Right (-X viewer left) */
  worldSide: 1 | -1;
}

interface AvatarRig {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  model: THREE.Group;
  bgTexture: THREE.CanvasTexture;
  envTarget: THREE.WebGLRenderTarget;
  head: BoneRest | null;
  neckChain: BoneRest[];
  spine1: BoneRest | null;
  spine2: BoneRest | null;
  leftEye: BoneRest | null;
  rightEye: BoneRest | null;
  /** Avatar's anatomical Right arm (viewer's Left, maps to pose.left) */
  viewerLeftArm: ArmRig;
  /** Avatar's anatomical Left arm (viewer's Right, maps to pose.right) */
  viewerRightArm: ArmRig;
  morphMeshes: Array<{
    mesh: THREE.SkinnedMesh;
    dict: Record<string, number>;
    hasEyeBlinkLR: boolean;
  }>;
  headBaseWorldY: number;
  chestWorldY: number;
  baseWorldZ: number;
  canvas: HTMLCanvasElement;
  onContextLost: (e: Event) => void;
  onContextRestored: () => void;
}

let cachedRig: AvatarRig | null = null;
let loadPromise: Promise<AvatarRig | null> | null = null;
let lastFailTimestamp = 0;
const RETRY_COOLDOWN_MS = 10_000;
const readyListeners = new Set<() => void>();

// Reusable scratch math objects (strictly zero per-frame allocations!)
const _vS = new THREE.Vector3();
const _vT = new THREE.Vector3();
const _vE = new THREE.Vector3();
const _vPole = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vUpperDir = new THREE.Vector3();
const _vForeDir = new THREE.Vector3();
const _vHinge = new THREE.Vector3();
const _vHintUpper = new THREE.Vector3();
const _vHintFore = new THREE.Vector3();
const _vFingerDir = new THREE.Vector3();
const _vPalmDir = new THREE.Vector3();
const _vF0 = new THREE.Vector3();
const _vP0 = new THREE.Vector3();
const _vF1 = new THREE.Vector3();
const _vP1 = new THREE.Vector3();
const _vRestF = new THREE.Vector3();
const _vRestP = new THREE.Vector3();
const _vTargetL = new THREE.Vector3();
const _vTargetR = new THREE.Vector3();
const _vBlendFingerL = new THREE.Vector3();
const _vBlendPalmL = new THREE.Vector3();
const _vBlendFingerR = new THREE.Vector3();
const _vBlendPalmR = new THREE.Vector3();
const _curCurlsL = new Float32Array(21);
const _curCurlsR = new Float32Array(21);
const _vUp = new THREE.Vector3();
const _vSide = new THREE.Vector3();
const _vFwd = new THREE.Vector3();
const _vTmp1 = new THREE.Vector3();
const _vTmp2 = new THREE.Vector3();
const _vAxisRoll = new THREE.Vector3(0, 0, 1);
const _m4 = new THREE.Matrix4();
const _qParent = new THREE.Quaternion();
const _qWorld = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _qRoll = new THREE.Quaternion();
const _eTmp = new THREE.Euler();

// Pre-allocated 14-capsule anatomical collision scratch buffers (0 per-frame GC allocations!)
interface HandCapsule {
  a: THREE.Vector3;
  b: THREE.Vector3;
  r: number;
}
const CAPSULE_COUNT = 14;
const _capsL: HandCapsule[] = Array.from({ length: CAPSULE_COUNT }, () => ({
  a: new THREE.Vector3(),
  b: new THREE.Vector3(),
  r: 0.02,
}));
const _capsR: HandCapsule[] = Array.from({ length: CAPSULE_COUNT }, () => ({
  a: new THREE.Vector3(),
  b: new THREE.Vector3(),
  r: 0.02,
}));
const _sd1 = new THREE.Vector3();
const _sd2 = new THREE.Vector3();
const _sr = new THREE.Vector3();
const _sc1 = new THREE.Vector3();
const _sc2 = new THREE.Vector3();
const _sNorm = new THREE.Vector3();
const _sBestNorm = new THREE.Vector3();
const _vForePos = new THREE.Vector3();
const _vHandPos = new THREE.Vector3();
const _vThm0 = new THREE.Vector3();
const _vThm1 = new THREE.Vector3();
const _vIdx0 = new THREE.Vector3();
const _vIdx1 = new THREE.Vector3();
const _vMid0 = new THREE.Vector3();
const _vMid1 = new THREE.Vector3();
const _vRng1 = new THREE.Vector3();
const _vPky0 = new THREE.Vector3();
const _vPky1 = new THREE.Vector3();
let _lastMinHandGapMeters = 1.0;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function smootherstep01(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Returns the exact minimum 3D surface clearance (meters) between Left & Right hand/forearm capsules on the last rendered frame. */
export function getLastRenderMinHandClearance(): number {
  return _lastMinHandGapMeters;
}

// Reusable morph weight scratch buffer (avoids per-frame object/tuple GC!)
const MORPH_KEYS = [
  'mouthSmileLeft',
  'mouthSmileRight',
  'cheekSquintLeft',
  'cheekSquintRight',
  'eyeSquintLeft',
  'eyeSquintRight',
  'browInnerUp',
  'browOuterUpLeft',
  'browOuterUpRight',
  'browDownLeft',
  'browDownRight',
  'eyeWideLeft',
  'eyeWideRight',
  'jawOpen',
  'mouthFrownLeft',
  'mouthFrownRight',
  'mouthPressLeft',
  'mouthPressRight',
  'mouthFunnel',
  'eyeBlinkLeft',
  'eyeBlinkRight',
  'eyesClosed',
] as const;
type MorphKey = (typeof MORPH_KEYS)[number];
const _morphScratch: Record<MorphKey, number> = {
  mouthSmileLeft: 0,
  mouthSmileRight: 0,
  cheekSquintLeft: 0,
  cheekSquintRight: 0,
  eyeSquintLeft: 0,
  eyeSquintRight: 0,
  browInnerUp: 0,
  browOuterUpLeft: 0,
  browOuterUpRight: 0,
  browDownLeft: 0,
  browDownRight: 0,
  eyeWideLeft: 0,
  eyeWideRight: 0,
  jawOpen: 0,
  mouthFrownLeft: 0,
  mouthFrownRight: 0,
  mouthPressLeft: 0,
  mouthPressRight: 0,
  mouthFunnel: 0,
  eyeBlinkLeft: 0,
  eyeBlinkRight: 0,
  eyesClosed: 0,
};
const _morphFromScratch: Record<MorphKey, number> = { ..._morphScratch };

/**
 * Exact continuous 3D avatar pose snapshot (zero-GC reusable struct).
 * Enables exact 0.000 mm / 0.000° seamless coarticulation from ANY instant —
 * including mid-shape-morph, mid-transition chip clicks, Replay, and rapid phrase edits!
 */
export interface Avatar3DStateSnapshot {
  valid: boolean;
  wristL: THREE.Vector3;
  wristR: THREE.Vector3;
  fingerDirL: THREE.Vector3;
  palmDirL: THREE.Vector3;
  fingerDirR: THREE.Vector3;
  palmDirR: THREE.Vector3;
  curlsL: Float32Array;
  curlsR: Float32Array;
  restBlend: number;
  dualFlatBlend: number;
  torsoYaw: number;
  totalNod: number;
  totalTilt: number;
  breath: number;
  morphs: Record<MorphKey, number>;
}

export function createAvatar3DStateSnapshot(): Avatar3DStateSnapshot {
  return {
    valid: false,
    wristL: new THREE.Vector3(),
    wristR: new THREE.Vector3(),
    fingerDirL: new THREE.Vector3(0, 1, 0),
    palmDirL: new THREE.Vector3(0, 0, 1),
    fingerDirR: new THREE.Vector3(0, 1, 0),
    palmDirR: new THREE.Vector3(0, 0, 1),
    curlsL: new Float32Array(21),
    curlsR: new Float32Array(21),
    restBlend: 0,
    dualFlatBlend: 0,
    torsoYaw: 0,
    totalNod: 0,
    totalTilt: 0,
    breath: 0,
    morphs: { ..._morphScratch },
  };
}

function copyAvatar3DState(src: Avatar3DStateSnapshot, dst: Avatar3DStateSnapshot): void {
  dst.valid = src.valid;
  dst.wristL.copy(src.wristL);
  dst.wristR.copy(src.wristR);
  dst.fingerDirL.copy(src.fingerDirL);
  dst.palmDirL.copy(src.palmDirL);
  dst.fingerDirR.copy(src.fingerDirR);
  dst.palmDirR.copy(src.palmDirR);
  dst.curlsL.set(src.curlsL);
  dst.curlsR.set(src.curlsR);
  dst.restBlend = src.restBlend;
  dst.dualFlatBlend = src.dualFlatBlend;
  dst.torsoYaw = src.torsoYaw;
  dst.totalNod = src.totalNod;
  dst.totalTilt = src.totalTilt;
  dst.breath = src.breath;
  for (let i = 0; i < MORPH_KEYS.length; i++) {
    const k = MORPH_KEYS[i];
    dst.morphs[k] = src.morphs[k];
  }
}

const _ep0: Avatar3DStateSnapshot = createAvatar3DStateSnapshot();
const _ep1: Avatar3DStateSnapshot = createAvatar3DStateSnapshot();
const _liveState: Avatar3DStateSnapshot = createAvatar3DStateSnapshot();

/** Copies the exact last-rendered 3D continuous pose into `out` (zero GC!). Returns true if valid. */
export function captureAvatar3DState(out: Avatar3DStateSnapshot): boolean {
  if (!_liveState.valid) return false;
  copyAvatar3DState(_liveState, out);
  return true;
}

function notifyListeners() {
  for (const cb of readyListeners) {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  }
}

export function isAvatar3DReady(): boolean {
  return cachedRig !== null && !cachedRig.renderer.getContext().isContextLost();
}

/**
 * Subscribes to 3D avatar readiness / context-loss fallback transitions.
 * Does NOT fire synchronously if already ready (prevents redundant double-renders on mount!).
 */
export function onAvatar3DReady(cb: () => void): () => void {
  readyListeners.add(cb);
  if (!cachedRig) {
    preloadAvatar3D();
  }
  return () => {
    readyListeners.delete(cb);
  };
}

function disposeObjectTree(root: THREE.Object3D | null): void {
  if (!root) return;
  const disposedTex = new Set<THREE.Texture>();
  const disposeTex = (t: unknown) => {
    if (t && typeof t === 'object' && 'isTexture' in t && (t as THREE.Texture).isTexture) {
      const tex = t as THREE.Texture;
      if (!disposedTex.has(tex)) {
        disposedTex.add(tex);
        tex.dispose();
      }
    }
  };
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m) continue;
        const std = m as THREE.MeshPhysicalMaterial;
        disposeTex(std.map);
        disposeTex(std.normalMap);
        disposeTex(std.roughnessMap);
        disposeTex(std.metalnessMap);
        disposeTex(std.aoMap);
        disposeTex(std.emissiveMap);
        disposeTex(std.alphaMap);
        disposeTex(std.specularColorMap);
        disposeTex(std.specularIntensityMap);
        m.dispose();
      }
    }
  });
}

export function disposeAvatar3D(): void {
  const rig = cachedRig;
  cachedRig = null;
  loadPromise = null;
  if (!rig) return;
  try {
    rig.canvas.removeEventListener('webglcontextlost', rig.onContextLost);
    rig.canvas.removeEventListener('webglcontextrestored', rig.onContextRestored);
    rig.bgTexture.dispose();
    rig.envTarget.dispose();
    disposeObjectTree(rig.model);
    rig.renderer.dispose();
    rig.canvas.width = 0;
    rig.canvas.height = 0;
  } catch {
    // ignore cleanup errors
  }
}

if (typeof import.meta !== 'undefined' && (import.meta as unknown as { hot?: { dispose: (cb: () => void) => void } }).hot) {
  (import.meta as unknown as { hot: { dispose: (cb: () => void) => void } }).hot.dispose(() => {
    disposeAvatar3D();
  });
}

function makeBoneRest(root: THREE.Object3D, name: string): BoneRest | null {
  const obj = root.getObjectByName(name);
  if (!obj || !(obj as THREE.Bone).isBone) return null;
  const bone = obj as THREE.Bone;
  return {
    bone,
    restQuat: bone.quaternion.clone(),
    restPos: bone.position.clone(),
  };
}

function buildArmRig(root: THREE.Object3D, prefix: 'Left' | 'Right', worldSide: 1 | -1): ArmRig | null {
  const shoulder = makeBoneRest(root, `${prefix}Shoulder`);
  const upper = makeBoneRest(root, `${prefix}Arm`);
  const fore = makeBoneRest(root, `${prefix}ForeArm`);
  const foreTwist1 = makeBoneRest(root, `${prefix}ForeArm1`);
  const foreTwist2 = makeBoneRest(root, `${prefix}ForeArm2`);
  const hand = makeBoneRest(root, `${prefix}Hand`);
  if (!upper || !fore || !hand) return null;

  const pU = new THREE.Vector3();
  const pF = new THREE.Vector3();
  const pH = new THREE.Vector3();
  upper.bone.getWorldPosition(pU);
  fore.bone.getWorldPosition(pF);
  hand.bone.getWorldPosition(pH);

  const f = (finger: string): [BoneRest | null, BoneRest | null, BoneRest | null] => [
    makeBoneRest(root, `${prefix}Hand${finger}1`),
    makeBoneRest(root, `${prefix}Hand${finger}2`),
    makeBoneRest(root, `${prefix}Hand${finger}3`),
  ];
  const tipBone = (finger: string): THREE.Bone | null => {
    const t4 = root.getObjectByName(`${prefix}Hand${finger}4`);
    if (t4 && (t4 as THREE.Bone).isBone) return t4 as THREE.Bone;
    const t3 = root.getObjectByName(`${prefix}Hand${finger}3`);
    return t3 && (t3 as THREE.Bone).isBone ? (t3 as THREE.Bone) : null;
  };

  return {
    shoulder,
    upper,
    fore,
    foreTwist1,
    foreTwist2,
    hand,
    upperLen: Math.max(0.18, pU.distanceTo(pF)),
    foreLen: Math.max(0.18, pF.distanceTo(pH)),
    fingers: {
      thumb: f('Thumb'),
      index: f('Index'),
      middle: f('Middle'),
      ring: f('Ring'),
      pinky: f('Pinky'),
      tips: [
        tipBone('Thumb'),
        tipBone('Index'),
        tipBone('Middle'),
        tipBone('Ring'),
        tipBone('Pinky'),
      ],
    },
    worldSide,
  };
}

function createStudioBackgroundTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    // Warm, soft photographic cyclorama backdrop for natural skin tones & crisp dark-navy contrast
    const grad = ctx.createRadialGradient(250, 185, 32, 256, 265, 375);
    grad.addColorStop(0, '#FAF8F4');
    grad.addColorStop(0.56, '#EEEAE3');
    grad.addColorStop(1, '#DDD8CE');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function preloadAvatar3D(modelUrl = AVATAR_MODEL_URL): Promise<AvatarRig | null> {
  if (cachedRig && !cachedRig.renderer.getContext().isContextLost()) {
    return Promise.resolve(cachedRig);
  }
  if (loadPromise) return loadPromise;
  if (lastFailTimestamp > 0 && Date.now() - lastFailTimestamp < RETRY_COOLDOWN_MS) {
    return Promise.resolve(null);
  }
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return Promise.resolve(null);
  }

  loadPromise = (async () => {
    let renderer: THREE.WebGLRenderer | null = null;
    let bgTexture: THREE.CanvasTexture | null = null;
    let envTarget: THREE.WebGLRenderTarget | null = null;
    let canvas: HTMLCanvasElement | null = null;
    let loadedModel: THREE.Group | null = null;

    try {
      // Load GLB BEFORE allocating WebGL context so fetch failures leak zero GPU contexts!
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(modelUrl);
      const model = gltf.scene;
      loadedModel = model;

      canvas = document.createElement('canvas');
      canvas.width = 960;
      canvas.height = 720;

      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(1);
      renderer.setSize(960, 720, false);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.92;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = false;

      const scene = new THREE.Scene();
      bgTexture = createStudioBackgroundTexture();
      scene.background = bgTexture;

      // Soft studio environment lighting (properly disposing temporary RoomEnvironment!)
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envTarget = pmrem.fromScene(roomEnv, 0.055);
      scene.environment = envTarget.texture;
      roomEnv.dispose();
      pmrem.dispose();

      // Natural warm 4-point photographic studio lighting (calibrated for active specular + catchlights)
      const keyLight = new THREE.DirectionalLight('#FFF3E3', 1.08);
      keyLight.position.set(1.4, 2.0, 2.2);
      scene.add(keyLight);

      const fillLight = new THREE.DirectionalLight('#DAE8FB', 0.48);
      fillLight.position.set(-1.65, 1.35, 1.7);
      scene.add(fillLight);

      const rimLight = new THREE.DirectionalLight('#FFF9F2', 0.62);
      rimLight.position.set(-0.45, 2.25, -2.0);
      scene.add(rimLight);

      const hemiLight = new THREE.HemisphereLight('#FAF7F2', '#C9BFB3', 0.32);
      scene.add(hemiLight);

      scene.add(model);

      // Physically-based PBR material refinement + restore KHR_materials_specular so eye catchlights & skin sheen render!
      const morphMeshes: AvatarRig['morphMeshes'] = [];
      const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      model.traverse((obj) => {
        const mesh = obj as THREE.SkinnedMesh;
        if (mesh.isMesh) {
          mesh.frustumCulled = false;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) {
            const std = mat as THREE.MeshStandardMaterial;
            if (std.map) std.map.anisotropy = maxAniso;
            if (std.normalMap) std.normalMap.anisotropy = maxAniso;
            if (std.roughnessMap) std.roughnessMap.anisotropy = maxAniso;
            if (std.isMeshStandardMaterial) {
              const phys = std as THREE.MeshPhysicalMaterial;
              const isPhys = Boolean(phys.isMeshPhysicalMaterial);
              const mName = (std.name || mesh.name || '').toLowerCase();
              if (mName.includes('eyeball') || mName.includes('eyeleft') || mName.includes('eyeright')) {
                std.roughness = 0.06;
                std.metalness = 0.0;
                std.envMapIntensity = 0.58;
                if (isPhys) {
                  phys.specularColor.setRGB(1, 1, 1);
                  phys.specularIntensity = 0.65;
                  phys.clearcoat = 0.45;
                  phys.clearcoatRoughness = 0.05;
                }
              } else if (mName.includes('eyelash')) {
                std.color.set('#18191D');
                std.roughness = 0.86;
                std.metalness = 0.0;
                std.envMapIntensity = 0.25;
                if (isPhys) {
                  phys.specularColor.setRGB(1, 1, 1);
                  phys.specularIntensity = 0.14;
                }
              } else if (mName.includes('hair')) {
                std.roughness = 0.60;
                std.metalness = 0.0;
                std.envMapIntensity = 0.22;
                if (isPhys) {
                  phys.specularColor.setRGB(1, 1, 1);
                  phys.specularIntensity = 0.16;
                }
              } else if (
                mName.includes('outfit') ||
                mName.includes('shirt') ||
                mName.includes('top') ||
                mName.includes('jacket') ||
                mName.includes('tailored') ||
                mName.includes('tee') ||
                mName.includes('collar')
              ) {
                std.roughness = 0.94;
                std.metalness = 0.0;
                std.envMapIntensity = 0.24;
                if (isPhys) {
                  phys.specularColor.setRGB(1, 1, 1);
                  phys.specularIntensity = 0.08;
                }
              } else if (mName.includes('head') || mName.includes('body') || mName.includes('skin')) {
                std.roughness = 0.64;
                std.metalness = 0.0;
                std.envMapIntensity = 0.34;
                if (isPhys) {
                  phys.specularColor.setRGB(1, 1, 1);
                  phys.specularIntensity = 0.32;
                }
              } else if (mName.includes('teeth')) {
                std.roughness = 0.28;
                std.metalness = 0.0;
                std.envMapIntensity = 0.45;
                if (isPhys) {
                  phys.specularColor.setRGB(1, 1, 1);
                  phys.specularIntensity = 0.55;
                }
              }
            }
          }
          if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
            morphMeshes.push({
              mesh,
              dict: mesh.morphTargetDictionary,
              hasEyeBlinkLR: mesh.morphTargetDictionary.eyeBlinkLeft !== undefined,
            });
          }
        }
      });

      model.updateMatrixWorld(true);

      const head = makeBoneRest(model, 'Head');
      const neckChain = [
        makeBoneRest(model, 'Neck'),
        makeBoneRest(model, 'Neck1'),
        makeBoneRest(model, 'Neck2'),
      ].filter((b): b is BoneRest => Boolean(b));
      const spine1 = makeBoneRest(model, 'Spine1');
      const spine2 = makeBoneRest(model, 'Spine2');
      const leftEye = makeBoneRest(model, 'LeftEye');
      const rightEye = makeBoneRest(model, 'RightEye');
      const viewerLeftArm = buildArmRig(model, 'Right', -1); // Avatar's Right = Viewer's Left (-X)
      const viewerRightArm = buildArmRig(model, 'Left', 1); // Avatar's Left = Viewer's Right (+X)

      if (!viewerLeftArm || !viewerRightArm) {
        throw new Error('Avatar GLB missing required humanoid arm bones');
      }

      const headWorld = new THREE.Vector3();
      if (head) head.bone.getWorldPosition(headWorld);
      else headWorld.set(0, 1.66, 0);

      const spineWorld = new THREE.Vector3();
      if (spine2) spine2.bone.getWorldPosition(spineWorld);
      else spineWorld.set(0, headWorld.y - 0.25, 0);

      const camera = new THREE.PerspectiveCamera(24.5, 960 / 720, 0.1, 20);
      const lookY = headWorld.y - 0.125;
      camera.position.set(headWorld.x, lookY + 0.025, headWorld.z + 1.82);
      camera.lookAt(headWorld.x, lookY, headWorld.z);

      const onContextLost = (e: Event) => {
        e.preventDefault();
        disposeAvatar3D();
        lastFailTimestamp = Date.now();
        notifyListeners(); // Trigger immediate graceful 2D fallback across active canvases
      };
      const onContextRestored = () => {
        lastFailTimestamp = 0;
        preloadAvatar3D(modelUrl);
      };
      canvas.addEventListener('webglcontextlost', onContextLost, false);
      canvas.addEventListener('webglcontextrestored', onContextRestored, false);

      cachedRig = {
        scene,
        camera,
        renderer,
        model,
        bgTexture,
        envTarget,
        head,
        neckChain,
        spine1,
        spine2,
        leftEye,
        rightEye,
        viewerLeftArm,
        viewerRightArm,
        morphMeshes,
        headBaseWorldY: headWorld.y,
        chestWorldY: spineWorld.y + 0.075,
        baseWorldZ: headWorld.z,
        canvas,
        onContextLost,
        onContextRestored,
      };
      lastFailTimestamp = 0;
      loadPromise = null;
      notifyListeners();
      return cachedRig;
    } catch (err) {
      console.warn('[sign3dRenderer] Falling back to 2D renderer:', err);
      bgTexture?.dispose();
      envTarget?.dispose();
      disposeObjectTree(loadedModel);
      renderer?.dispose();
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      lastFailTimestamp = Date.now();
      loadPromise = null;
      return null;
    }
  })();

  return loadPromise;
}

/**
 * Sets a bone's world orientation so its local +Y axis points along `dirY`
 * and its local +Z axis aligns as closely as possible with `hintZ`.
 * Degeneracy-safe for all unit vectors (including parallel to ±X).
 */
function orientBoneWorldYZ(bone: THREE.Bone, dirY: THREE.Vector3, hintZ: THREE.Vector3) {
  const yAxis = _vUp.copy(dirY).normalize();
  const xAxis = _vSide.crossVectors(yAxis, hintZ);
  if (xAxis.lengthSq() < 1e-6) {
    if (Math.abs(yAxis.x) > 0.9) xAxis.set(0, 0, 1);
    else xAxis.set(1, 0, 0);
    xAxis.crossVectors(yAxis, xAxis).normalize();
  } else {
    xAxis.normalize();
  }
  const zAxis = _vFwd.crossVectors(xAxis, yAxis).normalize();

  _m4.makeBasis(xAxis, yAxis, zAxis);
  _qWorld.setFromRotationMatrix(_m4);

  if (bone.parent) {
    bone.parent.updateWorldMatrix(true, false);
    bone.parent.getWorldQuaternion(_qParent);
    bone.quaternion.copy(_qParent).invert().multiply(_qWorld);
  } else {
    bone.quaternion.copy(_qWorld);
  }
  bone.updateMatrixWorld(true);
}

function computeHandShapeDirs(
  shape: HandShapeType,
  worldSide: 1 | -1,
  dualFlatBlend: number,
  outFinger: THREE.Vector3,
  outPalm: THREE.Vector3
): void {
  switch (shape) {
    case 'flat': {
      // Smoothly blend standard flat palm <-> symmetric dual-flat palm (e.g. 家族 / 仕事)
      const df = Math.max(0, Math.min(1, dualFlatBlend));
      outFinger
        .set(
          -worldSide * (0.88 + (0.48 - 0.88) * df),
          0.08 + (0.06 - 0.08) * df,
          0.46 + (0.87 - 0.46) * df
        )
        .normalize();
      outPalm
        .set(
          -worldSide * (0.22 * df),
          -0.96 + (-0.91 - -0.96) * df,
          0.28 + (0.35 - 0.28) * df
        )
        .normalize();
      break;
    }
    case 'blade':
      outFinger.set(-worldSide * 0.2, 0.28, 0.94).normalize();
      outPalm.set(-worldSide * 0.96, 0.0, 0.28).normalize();
      break;
    case 'thumbUp':
      // Fist knuckles forward-inward so thumb (-worldSide * localX) points cleanly UP (+Y)!
      outFinger.set(-worldSide * 0.58, 0.12, 0.8).normalize();
      outPalm.set(-worldSide * 0.78, 0.06, -0.62).normalize();
      break;
    case 'cup':
      outFinger.set(-worldSide * 0.25, 0.84, 0.48).normalize();
      outPalm.set(-worldSide * 0.72, 0.12, 0.68).normalize();
      break;
    case 'pinch':
      outFinger.set(-worldSide * 0.36, 0.84, 0.4).normalize();
      outPalm.set(-worldSide * 0.68, -0.1, 0.72).normalize();
      break;
    case 'open':
    case 'point':
    case 'peace':
    case 'ok':
    case 'fist':
    default:
      outFinger.set(-worldSide * 0.06, 0.96, 0.27).normalize();
      outPalm.set(-worldSide * 0.16, 0.1, 0.98).normalize();
      break;
  }
}

function blendUnitVectors(
  a: THREE.Vector3,
  b: THREE.Vector3,
  t: number,
  out: THREE.Vector3
): void {
  const u = Math.max(0, Math.min(1, t));
  if (u <= 0.0005) {
    out.copy(a);
    return;
  }
  if (u >= 0.9995) {
    out.copy(b);
    return;
  }
  out.lerpVectors(a, b, u);
  if (out.lengthSq() < 1e-4) {
    // Antiparallel guard: smoothly arc through +Z forward
    out.set(0, 0.2, 1).normalize();
  } else {
    out.normalize();
  }
}

/**
 * Computes exact continuously blended Hand orientation unit vectors (fingerDir, palmDir)
 * and 21-DOF finger curl values into pre-allocated scratch buffers (zero allocations!).
 */
function computeArmHandAndFingers(
  handPose: HandPose,
  worldSide: 1 | -1,
  restBlend: number,
  dualFlatBlend: number,
  fromShape: HandShapeType,
  toShape: HandShapeType,
  shapeBlend: number,
  outFingerDir: THREE.Vector3,
  outPalmDir: THREE.Vector3,
  outCurls: Float32Array
): void {
  const rBlend = Math.max(0, Math.min(1, restBlend));
  const sBlend = Math.max(0, Math.min(1, shapeBlend));
  const rollRad = ((handPose.rot || 0) * Math.PI) / 180;

  if (rBlend >= 0.999) {
    outFingerDir.set(-worldSide * 0.42, -0.78, 0.46).normalize();
    outPalmDir.set(-worldSide * 0.72, -0.35, -0.6).normalize();
  } else {
    if (fromShape !== toShape && sBlend > 0.001 && sBlend < 0.999) {
      computeHandShapeDirs(fromShape, worldSide, dualFlatBlend, _vF0, _vP0);
      computeHandShapeDirs(toShape, worldSide, dualFlatBlend, _vF1, _vP1);
      blendUnitVectors(_vF0, _vF1, sBlend, outFingerDir);
      blendUnitVectors(_vP0, _vP1, sBlend, outPalmDir);
    } else {
      const effectiveShape = sBlend < 0.5 ? fromShape : toShape;
      computeHandShapeDirs(effectiveShape, worldSide, dualFlatBlend, outFingerDir, outPalmDir);
    }

    if (Math.abs(rollRad) > 0.005) {
      _qRoll.setFromAxisAngle(_vAxisRoll, -rollRad * 0.7);
      outFingerDir.applyQuaternion(_qRoll).normalize();
      outPalmDir.applyQuaternion(_qRoll).normalize();
    }

    if (rBlend > 0.001) {
      _vRestF.set(-worldSide * 0.42, -0.78, 0.46).normalize();
      _vRestP.set(-worldSide * 0.72, -0.35, -0.6).normalize();
      blendUnitVectors(outFingerDir, _vRestF, rBlend, outFingerDir);
      blendUnitVectors(outPalmDir, _vRestP, rBlend, outPalmDir);
    }
  }

  const pA = FINGER_PRESETS[fromShape] || FINGER_PRESETS.open;
  const pB = FINGER_PRESETS[toShape] || FINGER_PRESETS.open;
  const pR = FINGER_PRESETS.relaxed;
  for (let i = 0; i < 21; i++) {
    const active = pA[i] + (pB[i] - pA[i]) * sBlend;
    outCurls[i] = active + (pR[i] - active) * rBlend;
  }
}

/**
 * Solves exact 3D 2-bone analytical IK for shoulder -> elbow -> wrist using pre-blended
 * continuous hand orientation vectors & 21-DOF finger curls (strictly zero allocations!).
 */
function solveAndPoseArmDirect3D(
  arm: ArmRig,
  targetWorld: THREE.Vector3,
  chestWorldY: number,
  restBlend: number,
  fingerDir: THREE.Vector3,
  palmDir: THREE.Vector3,
  curls: Float32Array
): void {
  const rBlend = Math.max(0, Math.min(1, restBlend));

  if (arm.shoulder) {
    const liftRatio = Math.max(0, Math.min(1, (targetWorld.y - (chestWorldY - 0.16)) / 0.38));
    const reachIn = Math.max(0, Math.min(1, 0.55 - targetWorld.x * arm.worldSide * 1.6));
    const activeElev = liftRatio * 0.085;
    const activeProtract = 0.03 + reachIn * 0.06;
    const clavElev = activeElev + (-0.025 - activeElev) * rBlend;
    const clavProtract = activeProtract + (0.015 - activeProtract) * rBlend;
    _eTmp.set(-clavElev, 0, arm.worldSide * clavProtract, 'XYZ');
    _qDelta.setFromEuler(_eTmp);
    arm.shoulder.bone.quaternion.copy(arm.shoulder.restQuat).multiply(_qDelta);
    arm.shoulder.bone.updateMatrixWorld(true);
  }

  arm.upper.bone.getWorldPosition(_vS);
  const L1 = arm.upperLen;
  const L2 = arm.foreLen;

  _vDir.subVectors(targetWorld, _vS);
  const rawDist = _vDir.length();
  const minDist = Math.abs(L1 - L2) + 0.075;
  const maxDist = (L1 + L2) * 0.955;
  const dist = Math.max(minDist, Math.min(maxDist, rawDist));
  if (rawDist > 1e-5) {
    _vDir.multiplyScalar(dist / rawDist);
  } else {
    _vDir.set(0, -minDist, 0.1);
  }
  _vT.copy(_vS).add(_vDir);

  const heightBlend = Math.max(0, Math.min(1, (targetWorld.y - (chestWorldY - 0.12)) / 0.34));
  const poleSide = 0.27 + heightBlend * 0.18;
  const poleDown = -0.92 + heightBlend * 0.1;
  _vPole.set(arm.worldSide * poleSide, poleDown, -0.26).normalize();

  _vTmp1.copy(_vDir).normalize();
  const proj = _vPole.dot(_vTmp1);
  _vTmp2.copy(_vPole).addScaledVector(_vTmp1, -proj);
  if (_vTmp2.lengthSq() < 1e-5) {
    if (Math.abs(_vTmp1.x) > 0.9) _vTmp2.set(0, -1, 0);
    else _vTmp2.set(arm.worldSide, -0.5, -0.2);
    _vTmp2.addScaledVector(_vTmp1, -_vTmp2.dot(_vTmp1));
  }
  _vTmp2.normalize();

  const cosAlpha = Math.max(-1, Math.min(1, (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist)));
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  _vE.copy(_vS)
    .addScaledVector(_vTmp1, L1 * cosAlpha)
    .addScaledVector(_vTmp2, L1 * sinAlpha);

  _vUpperDir.subVectors(_vE, _vS).normalize();
  _vForeDir.subVectors(_vT, _vE).normalize();

  _vHinge.crossVectors(_vUpperDir, _vForeDir);
  if (_vHinge.lengthSq() < 1e-5) {
    _vHinge.crossVectors(_vUpperDir, _vTmp2);
  }
  _vHinge.normalize();
  _vHintUpper.copy(_vHinge).multiplyScalar(arm.worldSide);

  // Smooth C1 forearm pronation blend (eliminates hard step snap at dotUH = -0.85!)
  _vHintFore.copy(palmDir).addScaledVector(_vForeDir, -palmDir.dot(_vForeDir));
  if (_vHintFore.lengthSq() < 1e-5) {
    _vHintFore.copy(_vHintUpper);
  } else {
    _vHintFore.normalize();
    const dotUH = _vHintUpper.dot(_vHintFore);
    const twistW = smoothstep(-0.92, -0.75, dotUH);
    if (twistW > 0.001) {
      const upperShare = 0.32 * twistW;
      _vHintFore.multiplyScalar(1 - upperShare).addScaledVector(_vHintUpper, upperShare);
      if (_vHintFore.lengthSq() > 1e-6) _vHintFore.normalize();
      else _vHintFore.copy(_vHintUpper);
    }
  }

  orientBoneWorldYZ(arm.upper.bone, _vUpperDir, _vHintUpper);
  orientBoneWorldYZ(arm.fore.bone, _vForeDir, _vHintFore);
  orientBoneWorldYZ(arm.hand.bone, fingerDir, palmDir);

  if (arm.foreTwist1 || arm.foreTwist2) {
    _qDelta.copy(arm.hand.restQuat).invert().multiply(arm.hand.bone.quaternion);
    if (_qDelta.w < 0) {
      _qDelta.set(-_qDelta.x, -_qDelta.y, -_qDelta.z, -_qDelta.w);
    }
    const twistNorm = Math.hypot(_qDelta.y, _qDelta.w);
    const rawTwist = twistNorm > 1e-5 ? 2 * Math.atan2(_qDelta.y, _qDelta.w) : 0;
    const twistY = Math.max(-1.35, Math.min(1.35, rawTwist));
    if (arm.foreTwist1) {
      _eTmp.set(0, twistY * 0.33, 0, 'XYZ');
      _qDelta.setFromEuler(_eTmp);
      arm.foreTwist1.bone.quaternion.copy(arm.foreTwist1.restQuat).multiply(_qDelta);
    }
    if (arm.foreTwist2) {
      _eTmp.set(0, twistY * 0.67, 0, 'XYZ');
      _qDelta.setFromEuler(_eTmp);
      arm.foreTwist2.bone.quaternion.copy(arm.foreTwist2.restQuat).multiply(_qDelta);
    }
  }

  poseFingersFromCurls3D(arm.fingers, curls, arm.worldSide);
}

function solveAndPoseArm3D(
  arm: ArmRig,
  targetWorld: THREE.Vector3,
  handPose: HandPose,
  chestWorldY: number,
  restBlend = 0,
  dualFlatBlend = 0,
  fromShape?: HandShapeType,
  toShape?: HandShapeType,
  shapeBlend = 1
): void {
  const fShape = fromShape || handPose.shape;
  const tShape = toShape || handPose.shape;
  const outCurls = arm.worldSide < 0 ? _curCurlsL : _curCurlsR;
  computeArmHandAndFingers(
    handPose,
    arm.worldSide,
    restBlend,
    dualFlatBlend,
    fShape,
    tShape,
    shapeBlend,
    _vFingerDir,
    _vPalmDir,
    outCurls
  );
  solveAndPoseArmDirect3D(arm, targetWorld, chestWorldY, restBlend, _vFingerDir, _vPalmDir, outCurls);
}

function setFingerCurl(
  chain: [BoneRest | null, BoneRest | null, BoneRest | null],
  c1: number,
  c2: number,
  c3: number,
  spreadZ = 0,
  twistY = 0
) {
  const b0 = chain[0];
  if (b0) {
    _eTmp.set(c1, twistY, spreadZ, 'XYZ');
    _qDelta.setFromEuler(_eTmp);
    b0.bone.quaternion.copy(b0.restQuat).multiply(_qDelta);
  }
  const b1 = chain[1];
  if (b1) {
    _eTmp.set(c2, 0, 0, 'XYZ');
    _qDelta.setFromEuler(_eTmp);
    b1.bone.quaternion.copy(b1.restQuat).multiply(_qDelta);
  }
  const b2 = chain[2];
  if (b2) {
    _eTmp.set(c3, 0, 0, 'XYZ');
    _qDelta.setFromEuler(_eTmp);
    b2.bone.quaternion.copy(b2.restQuat).multiply(_qDelta);
  }
}

// Zero-allocation static finger curl table:
// [thmC1,thmC2,thmC3,thmSp,thmTw, idxC1,idxC2,idxC3,idxSp, midC1,midC2,midC3,midSp, rngC1,rngC2,rngC3,rngSp, pkyC1,pkyC2,pkyC3,pkySp]
// Spread & twist values are multiplied by worldSide (+1 / -1) at pose time.
const FINGER_PRESETS: Record<HandShapeType | 'relaxed', readonly number[]> = {
  relaxed: [0.24, 0.18, 0.12, 0.06, 0.2, 0.22, 0.26, 0.16, 0.03, 0.28, 0.34, 0.22, 0, 0.35, 0.4, 0.26, -0.02, 0.42, 0.45, 0.3, -0.04],
  open:    [0.08, 0.06, 0.04, -0.04, -0.04, 0.05, 0.05, 0.04, 0.06, 0.05, 0.05, 0.04, 0.01, 0.06, 0.06, 0.04, -0.02, 0.07, 0.07, 0.05, -0.04],
  flat:    [-0.36, 0.08, 0.05, -0.6, 0, 0.04, 0.04, 0.02, -0.05, 0.04, 0.04, 0.02, 0.01, 0.04, 0.04, 0.02, 0.1, 0.05, 0.04, 0.02, 0.26],
  blade:   [-0.36, 0.08, 0.05, -0.6, 0, 0.04, 0.04, 0.02, -0.05, 0.04, 0.04, 0.02, 0.01, 0.04, 0.04, 0.02, 0.1, 0.05, 0.04, 0.02, 0.26],
  fist:    [0.65, 0.72, 0.55, -0.45, 0.65, 1.38, 1.48, 1.15, 0, 1.42, 1.5, 1.18, 0, 1.44, 1.5, 1.18, 0, 1.4, 1.46, 1.12, 0],
  point:   [0.65, 0.55, 0.45, -0.5, 0.65, 0.03, 0.03, 0.02, 0, 1.42, 1.52, 1.15, 0, 1.46, 1.52, 1.18, 0, 1.44, 1.48, 1.15, 0],
  peace:   [0.68, 0.58, 0.45, -0.52, 0.65, 0.03, 0.03, 0.02, 0.18, 0.03, 0.03, 0.02, -0.16, 1.45, 1.52, 1.18, 0, 1.44, 1.48, 1.15, 0],
  thumbUp: [-0.08, -0.05, 0.02, 0.25, -0.1, 1.42, 1.5, 1.18, 0, 1.45, 1.52, 1.2, 0, 1.46, 1.52, 1.2, 0, 1.44, 1.48, 1.16, 0],
  ok:      [0.55, 0.52, 0.48, -0.35, 0.55, 0.72, 0.92, 0.75, 0.05, 0.1, 0.08, 0.05, 0.04, 0.12, 0.1, 0.06, -0.08, 0.14, 0.12, 0.08, -0.18],
  pinch:   [0.56, 0.48, 0.36, -0.44, 0.52, 0.72, 0.78, 0.58, -0.04, 0.58, 0.64, 0.44, 0.02, 0.66, 0.72, 0.5, 0.08, 0.72, 0.76, 0.52, 0.18],
  cup:     [0.32, 0.36, 0.28, 0.08, 0.3, 0.48, 0.55, 0.42, -0.02, 0.5, 0.58, 0.44, 0, 0.52, 0.58, 0.44, 0.02, 0.52, 0.56, 0.42, 0.04],
};

function poseFingersFromCurls3D(fingers: FingerRig, c: Float32Array, worldSide: 1 | -1): void {
  const s = worldSide;
  setFingerCurl(fingers.thumb, c[0], c[1], c[2], c[3] * s, c[4] * s);
  setFingerCurl(fingers.index, c[5], c[6], c[7], c[8] * s);
  setFingerCurl(fingers.middle, c[9], c[10], c[11], c[12] * s);
  setFingerCurl(fingers.ring, c[13], c[14], c[15], c[16] * s);
  setFingerCurl(fingers.pinky, c[17], c[18], c[19], c[20] * s);
}

function fillExpressionMorphWeights(expr: FaceExpression, out: Record<MorphKey, number>): void {
  for (let i = 0; i < MORPH_KEYS.length; i++) {
    out[MORPH_KEYS[i]] = 0;
  }

  switch (expr) {
    case 'smile':
      out.mouthSmileLeft = 0.54;
      out.mouthSmileRight = 0.54;
      out.cheekSquintLeft = 0.26;
      out.cheekSquintRight = 0.26;
      out.eyeSquintLeft = 0.14;
      out.eyeSquintRight = 0.14;
      out.browOuterUpLeft = 0.1;
      out.browOuterUpRight = 0.1;
      break;
    case 'joy':
      out.mouthSmileLeft = 0.72;
      out.mouthSmileRight = 0.72;
      out.cheekSquintLeft = 0.42;
      out.cheekSquintRight = 0.42;
      out.eyeSquintLeft = 0.24;
      out.eyeSquintRight = 0.24;
      out.jawOpen = 0.07;
      out.browInnerUp = 0.14;
      out.browOuterUpLeft = 0.14;
      out.browOuterUpRight = 0.14;
      break;
    case 'gentle':
      out.mouthSmileLeft = 0.38;
      out.mouthSmileRight = 0.38;
      out.cheekSquintLeft = 0.16;
      out.cheekSquintRight = 0.16;
      out.eyeSquintLeft = 0.1;
      out.eyeSquintRight = 0.1;
      break;
    case 'apologetic':
      out.browInnerUp = 0.65;
      out.mouthFrownLeft = 0.36;
      out.mouthFrownRight = 0.36;
      out.mouthPressLeft = 0.18;
      out.mouthPressRight = 0.18;
      out.eyeSquintLeft = 0.16;
      out.eyeSquintRight = 0.16;
      break;
    case 'earnest':
      out.browDownLeft = 0.28;
      out.browDownRight = 0.28;
      out.mouthPressLeft = 0.2;
      out.mouthPressRight = 0.2;
      out.eyeSquintLeft = 0.12;
      out.eyeSquintRight = 0.12;
      break;
    case 'question':
      out.browInnerUp = 0.62;
      out.browOuterUpLeft = 0.58;
      out.browOuterUpRight = 0.58;
      out.eyeWideLeft = 0.26;
      out.eyeWideRight = 0.26;
      out.jawOpen = 0.06;
      out.mouthFunnel = 0.16;
      break;
    case 'nod':
      out.mouthSmileLeft = 0.42;
      out.mouthSmileRight = 0.42;
      out.cheekSquintLeft = 0.18;
      out.cheekSquintRight = 0.18;
      out.eyeSquintLeft = 0.1;
      out.eyeSquintRight = 0.1;
      break;
    case 'neutral':
    default:
      out.mouthSmileLeft = 0.16;
      out.mouthSmileRight = 0.16;
      out.eyeSquintLeft = 0.05;
      out.eyeSquintRight = 0.05;
      break;
  }
}

/**
 * Drives ARKit facial blendshapes from an already-computed weights record plus continuous blinking.
 */
function applyMorphWeightsToMeshes3D(
  rig: AvatarRig,
  weights: Record<MorphKey, number>,
  progress: number,
  continuousTimeSec?: number
): void {
  for (let i = 0; i < MORPH_KEYS.length; i++) {
    const k = MORPH_KEYS[i];
    _morphScratch[k] = weights[k];
  }

  let blinkPhase = 0;
  if (continuousTimeSec !== undefined) {
    // Natural live human blink cycle (~every 3.85s, 150ms smooth closure) uninterrupted by sign transitions!
    const cyc = ((continuousTimeSec % 3.85) + 3.85) % 3.85;
    if (cyc > 3.55 && cyc < 3.7) {
      blinkPhase = Math.sin(((cyc - 3.55) / 0.15) * Math.PI);
    }
  } else if (progress > 0.85 && progress < 0.92) {
    // Deterministic snapshot blink (keeps diagram frames 0.05, 0.50, 0.94 & wakeBow 0.78 wide-awake!)
    blinkPhase = Math.sin(((progress - 0.85) / 0.07) * Math.PI);
  }

  if (blinkPhase > 0.01) {
    _morphScratch.eyeBlinkLeft = blinkPhase;
    _morphScratch.eyeBlinkRight = blinkPhase;
    _morphScratch.eyesClosed = blinkPhase;
  }

  for (let m = 0; m < rig.morphMeshes.length; m++) {
    const { mesh, dict, hasEyeBlinkLR } = rig.morphMeshes[m];
    const inf = mesh.morphTargetInfluences;
    if (!inf) continue;
    for (let i = 0; i < inf.length; i++) inf[i] = 0;
    for (let k = 0; k < MORPH_KEYS.length; k++) {
      const key = MORPH_KEYS[k];
      // Prevent 1.85x eyelid over-closure: skip composite `eyesClosed` when `eyeBlinkL/R` already exist!
      if (key === 'eyesClosed' && hasEyeBlinkLR) continue;
      const val = _morphScratch[key];
      if (val === 0) continue;
      const idx = dict[key];
      if (idx !== undefined) inf[idx] = val;
    }
  }
}

function isLeftHandStationaryRest(sign: SignEntry): boolean {
  const frames = sign.keyframes;
  if (!frames || frames.length === 0) return false;
  const f0 = frames[0].left;
  let minX = f0.x;
  let maxX = f0.x;
  let minY = f0.y;
  let maxY = f0.y;
  for (let i = 1; i < frames.length; i++) {
    const fl = frames[i].left;
    if (fl.x < minX) minX = fl.x;
    if (fl.x > maxX) maxX = fl.x;
    if (fl.y < minY) minY = fl.y;
    if (fl.y > maxY) maxY = fl.y;
  }
  const travel = Math.hypot(maxX - minX, maxY - minY);
  return travel < 0.025 && minY >= 0.5 && Math.abs(f0.x) >= 0.35;
}

type SeparationMode = 'crossing' | 'vertical-stack' | 'symmetric';

/**
 * Classifies the semantically natural separation strategy ONCE per sign from all keyframes,
 * guaranteeing zero mid-animation mode flips or temporal wrist teleports across t ∈ [0, 1].
 */
function classifySignSeparationMode(sign: SignEntry): SeparationMode {
  const frames = sign.keyframes;
  if (!frames || frames.length === 0) return 'symmetric';
  let minHorizGap = Infinity;
  let minRightX = Infinity;
  let maxRightBelowLeft = -Infinity;
  for (let i = 0; i < frames.length; i++) {
    const kf = frames[i];
    const gapX = kf.right.x - kf.left.x;
    if (gapX < minHorizGap) minHorizGap = gapX;
    if (kf.right.x < minRightX) minRightX = kf.right.x;
    const below = kf.right.y - kf.left.y;
    if (below > maxRightBelowLeft) maxRightBelowLeft = below;
  }
  // Crossed arms or drawing across opposite forearm (nightCross, crossOnArm)
  if (minHorizGap <= 0.04) return 'crossing';
  // Dominant hand operates directly above left palm/wrist (liftFromPalm, stampPalm, writeMotion, clockWrist)
  if (minRightX <= 0.02 && maxRightBelowLeft <= 0.05) return 'vertical-stack';
  return 'symmetric';
}

function fillWorldTarget(
  out: THREE.Vector3,
  rig: AvatarRig,
  hp: HandPose,
  isDominant: boolean,
  sideSign: 1 | -1
): THREE.Vector3 {
  let wx = hp.x * 0.44;
  let wy = rig.chestWorldY - (hp.y - 0.22) * 0.4;
  // C1-smooth high-face & center depth envelopes (eliminates all step discontinuities!)
  const absX = Math.abs(hp.x);
  const nearCenterX = smoothstep(0.26, 0.12, absX);
  const browBand = smoothstep(-0.08, -0.2, hp.y) * nearCenterX;
  const faceBand = smoothstep(0.04, -0.1, hp.y) * nearCenterX;
  wy += 0.045 * browBand;
  wx += sideSign * (0.048 * faceBand - 0.016 * browBand);
  const centerBoost = 0.042 * smoothstep(0.28, 0.1, absX);
  const dominantLayer = isDominant ? 0.036 : 0;
  const wz = rig.baseWorldZ + 0.285 + centerBoost + dominantLayer;
  return out.set(wx, wy, wz);
}

function copyBoneWorldPos(br: BoneRest | null, fallback: THREE.Vector3, out: THREE.Vector3): void {
  if (br) br.bone.getWorldPosition(out);
  else out.copy(fallback);
}

/**
 * Extracts 14 anatomical 3D bounding capsules directly from posed world bone matrices (0 GC allocations):
 * - 2 tapered forearm/sleeve capsules matching instructor.glb's actual outfit_top sleeve envelope
 * - 3 palm capsules (radial edge, ulnar edge, full MCP knuckle bridge)
 * - 2-segment articulated thumb (proximal + distal)
 * - 2-segment articulated index & middle + curled PIP knuckle bridge + ring/pinky distals
 *   (seals protruding curled PIP knuckles on fist/thumbUp/cup/point/peace/ok/pinch!).
 */
function extractArmCapsules(arm: ArmRig, out: HandCapsule[]): void {
  if (arm.shoulder) arm.shoulder.bone.updateMatrixWorld(true);
  else arm.upper.bone.updateMatrixWorld(true);

  arm.fore.bone.getWorldPosition(_vForePos);
  arm.hand.bone.getWorldPosition(_vHandPos);

  const fg = arm.fingers;
  copyBoneWorldPos(fg.thumb[0], _vHandPos, _vThm0);
  copyBoneWorldPos(fg.thumb[1], _vThm0, _vThm1);
  copyBoneWorldPos(fg.index[0], _vHandPos, _vIdx0);
  copyBoneWorldPos(fg.index[1], _vIdx0, _vIdx1);
  copyBoneWorldPos(fg.middle[0], _vHandPos, _vMid0);
  copyBoneWorldPos(fg.middle[1], _vMid0, _vMid1);
  copyBoneWorldPos(fg.ring[1], _vMid1, _vRng1);
  copyBoneWorldPos(fg.pinky[0], _vHandPos, _vPky0);
  copyBoneWorldPos(fg.pinky[1], _vPky0, _vPky1);

  // 0: Proximal forearm navy sleeve (t=0.08..0.52)
  out[0].a.lerpVectors(_vForePos, _vHandPos, 0.08);
  out[0].b.lerpVectors(_vForePos, _vHandPos, 0.52);
  out[0].r = 0.062;

  // 1: Distal forearm & sleeve cuff (t=0.52..1.00)
  out[1].a.copy(out[0].b);
  out[1].b.copy(_vHandPos);
  out[1].r = 0.05;

  // 2: Palm radial edge (Hand -> Index1)
  out[2].a.copy(_vHandPos);
  out[2].b.copy(_vIdx0);
  out[2].r = 0.026;

  // 3: Palm ulnar edge (Hand -> Pinky1)
  out[3].a.copy(_vHandPos);
  out[3].b.copy(_vPky0);
  out[3].r = 0.025;

  // 4: Palm MCP knuckle bridge (Index1 -> Pinky1)
  out[4].a.copy(_vIdx0);
  out[4].b.copy(_vPky0);
  out[4].r = 0.024;

  // 5: Thumb proximal (Thumb1 -> Thumb2)
  out[5].a.copy(_vThm0);
  out[5].b.copy(_vThm1);
  out[5].r = 0.019;

  // 6: Thumb distal (Thumb2 -> ThumbTip)
  out[6].a.copy(_vThm1);
  const thmTip = fg.tips[0] || fg.thumb[2]?.bone;
  if (thmTip) thmTip.getWorldPosition(out[6].b);
  else out[6].b.copy(_vThm1);
  out[6].r = 0.017;

  // 7: Index proximal (Index1 -> Index2)
  out[7].a.copy(_vIdx0);
  out[7].b.copy(_vIdx1);
  out[7].r = 0.017;

  // 8: Index distal (Index2 -> IndexTip)
  out[8].a.copy(_vIdx1);
  const idxTip = fg.tips[1] || fg.index[2]?.bone;
  if (idxTip) idxTip.getWorldPosition(out[8].b);
  else out[8].b.copy(_vIdx1);
  out[8].r = 0.015;

  // 9: Middle proximal (Middle1 -> Middle2)
  out[9].a.copy(_vMid0);
  out[9].b.copy(_vMid1);
  out[9].r = 0.017;

  // 10: Middle distal (Middle2 -> MiddleTip)
  out[10].a.copy(_vMid1);
  const midTip = fg.tips[2] || fg.middle[2]?.bone;
  if (midTip) midTip.getWorldPosition(out[10].b);
  else out[10].b.copy(_vMid1);
  out[10].r = 0.015;

  // 11: Curled PIP knuckle bridge (Middle2 -> Pinky2, sealing protruding ring/pinky knuckles)
  out[11].a.copy(_vMid1);
  out[11].b.copy(_vPky1);
  out[11].r = 0.02;

  // 12: Ring distal (Ring2 -> RingTip)
  out[12].a.copy(_vRng1);
  const rngTip = fg.tips[3] || fg.ring[2]?.bone;
  if (rngTip) rngTip.getWorldPosition(out[12].b);
  else out[12].b.copy(_vRng1);
  out[12].r = 0.015;

  // 13: Pinky distal (Pinky2 -> PinkyTip)
  out[13].a.copy(_vPky1);
  const pkyTip = fg.tips[4] || fg.pinky[2]?.bone;
  if (pkyTip) pkyTip.getWorldPosition(out[13].b);
  else out[13].b.copy(_vPky1);
  out[13].r = 0.014;
}

/**
 * Exact 3D closest distance between line segments (p1..q1) and (p2..q2) (Ericson §5.1.9).
 * Writes unit separation normal (from seg1 -> seg2) into `outNormal`. Strictly zero allocations.
 */
function segmentSegmentDist(
  p1: THREE.Vector3,
  q1: THREE.Vector3,
  p2: THREE.Vector3,
  q2: THREE.Vector3,
  outNormal: THREE.Vector3
): number {
  _sd1.subVectors(q1, p1);
  _sd2.subVectors(q2, p2);
  _sr.subVectors(p1, p2);
  const a = _sd1.dot(_sd1);
  const e = _sd2.dot(_sd2);
  const f = _sd2.dot(_sr);
  let s = 0;
  let t = 0;

  if (a <= 1e-8 && e <= 1e-8) {
    s = 0;
    t = 0;
  } else if (a <= 1e-8) {
    s = 0;
    t = Math.max(0, Math.min(1, f / e));
  } else {
    const c = _sd1.dot(_sr);
    if (e <= 1e-8) {
      t = 0;
      s = Math.max(0, Math.min(1, -c / a));
    } else {
      const b = _sd1.dot(_sd2);
      const denom = a * e - b * b;
      // Scale-invariant parallel guard (a*e*sin²θ > 1e-6*a*e => θ > ~0.06° for all segment lengths!)
      if (denom > 1e-6 * a * e) {
        s = Math.max(0, Math.min(1, (b * f - c * e) / denom));
      } else {
        s = 0;
      }
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = Math.max(0, Math.min(1, -c / a));
      } else if (t > 1) {
        t = 1;
        s = Math.max(0, Math.min(1, (b - c) / a));
      }
    }
  }

  _sc1.copy(p1).addScaledVector(_sd1, s);
  _sc2.copy(p2).addScaledVector(_sd2, t);
  outNormal.subVectors(_sc2, _sc1);
  const dist = outNormal.length();
  if (dist > 1e-6) {
    outNormal.multiplyScalar(1 / dist);
  } else {
    outNormal.set(1, 0, 0);
  }
  return dist;
}

/**
 * Evaluates all 196 (14x14) Left-vs-Right capsule pairs and returns the minimum physical surface gap
 * (negative value = penetration depth in meters). Also writes the deepest pair's separation normal into `_sBestNorm`.
 */
function measureMinHandGap(rig: AvatarRig): number {
  extractArmCapsules(rig.viewerLeftArm, _capsL);
  extractArmCapsules(rig.viewerRightArm, _capsR);

  let minGap = Infinity;
  _sBestNorm.set(1, 0, 0);

  for (let i = 0; i < CAPSULE_COUNT; i++) {
    const cl = _capsL[i];
    for (let j = 0; j < CAPSULE_COUNT; j++) {
      const cr = _capsR[j];
      const dist = segmentSegmentDist(cl.a, cl.b, cr.a, cr.b, _sNorm);
      const gap = dist - (cl.r + cr.r);
      if (gap < minGap) {
        minGap = gap;
        _sBestNorm.copy(_sNorm);
      }
    }
  }
  return minGap;
}

/**
 * Iteratively resolves any 3D hand-to-hand or forearm-to-forearm penetration using a per-sign
 * separation mode (constant over t ∈ [0, 1]) and C1-continuous ramps for zero temporal pops.
 */
function resolveHandCollisions3D(
  rig: AvatarRig,
  leftTarget: THREE.Vector3,
  rightTarget: THREE.Vector3,
  pose: SampledSignPose,
  isLeftResting: boolean,
  dualFlatBlend: number,
  mode: SeparationMode
): void {
  const minChestZ = rig.baseWorldZ + 0.205;
  const minRestZ = rig.baseWorldZ + 0.08;
  const maxReachZ = rig.baseWorldZ + 0.44;
  const maxCrossZ = rig.baseWorldZ + 0.41;
  const restW = isLeftResting ? 1 : 0;
  const lFrom = pose.leftFromShape ?? pose.left.shape;
  const lTo = pose.leftToShape ?? pose.left.shape;
  const lBlend = pose.leftShapeBlend ?? 1;
  const rFrom = pose.rightFromShape ?? pose.right.shape;
  const rTo = pose.rightToShape ?? pose.right.shape;
  const rBlend = pose.rightShapeBlend ?? 1;

  // Smooth early pre-depth & gentle height-stagger strictly for 'crossing' signs (e.g. こんばんは / 病院):
  // Keeps lower hand visibly above bottom caption bar while maintaining full Z clearance!
  if (!isLeftResting && mode === 'crossing') {
    const crossBlend = smoothstep(-0.78, -0.04, pose.left.x - pose.right.x);
    rightTarget.z = Math.min(maxCrossZ, rightTarget.z + 0.054 * crossBlend);
    leftTarget.z = Math.max(minChestZ, leftTarget.z - 0.115 * crossBlend);
    const lateralCross = smoothstep(-0.22, 0.06, pose.left.x - pose.right.x);
    leftTarget.y += 0.046 * lateralCross;
    rightTarget.y -= 0.008 * lateralCross;
  }

  // Enforce torso front clearance before solving
  leftTarget.z = Math.max(isLeftResting ? minRestZ : minChestZ, leftTarget.z);
  rightTarget.z = Math.max(minChestZ, rightTarget.z);

  solveAndPoseArm3D(rig.viewerLeftArm, leftTarget, pose.left, rig.chestWorldY, restW, dualFlatBlend, lFrom, lTo, lBlend);
  solveAndPoseArm3D(rig.viewerRightArm, rightTarget, pose.right, rig.chestWorldY, 0, dualFlatBlend, rFrom, rTo, rBlend);

  const TARGET_CLEARANCE = 0.005; // 5 mm guaranteed clean 3D air gap between hand/cuff surfaces
  let minGap = measureMinHandGap(rig);
  const checkScreenOverlap = !isLeftResting && mode === 'symmetric';

  for (let iter = 0; iter < 12; iter++) {
    let screenXOverlap = 0;
    if (checkScreenOverlap) {
      let maxLX = -Infinity;
      let minRX = Infinity;
      let minLY = Infinity;
      let maxLY = -Infinity;
      let minRY = Infinity;
      let maxRY = -Infinity;
      for (let i = 2; i < CAPSULE_COUNT; i++) {
        const cl = _capsL[i];
        const cr = _capsR[i];
        maxLX = Math.max(maxLX, cl.a.x + cl.r, cl.b.x + cl.r);
        minRX = Math.min(minRX, cr.a.x - cr.r, cr.b.x - cr.r);
        minLY = Math.min(minLY, cl.a.y - cl.r, cl.b.y - cl.r);
        maxLY = Math.max(maxLY, cl.a.y + cl.r, cl.b.y + cl.r);
        minRY = Math.min(minRY, cr.a.y - cr.r, cr.b.y - cr.r);
        maxRY = Math.max(maxRY, cr.a.y + cr.r, cr.b.y + cr.r);
      }
      const yOverlapDepth = Math.min(maxLY, maxRY) - Math.max(minLY, minRY);
      const yOverlapWeight = smoothstep(-0.025, 0.025, yOverlapDepth);
      const zOverlapWeight = smoothstep(0.11, 0.05, Math.abs(leftTarget.z - rightTarget.z));
      const xPen = maxLX - (minRX - 0.006);
      if (xPen > 0 && yOverlapWeight > 0 && zOverlapWeight > 0) {
        screenXOverlap = xPen * yOverlapWeight * zOverlapWeight;
      }
    }

    if (minGap >= TARGET_CLEARANCE - 0.0004 && screenXOverlap <= 0.0004) break;

    const penStep = minGap < TARGET_CLEARANCE ? (TARGET_CLEARANCE - minGap) * 1.08 : 0;
    const screenStep = screenXOverlap > 0 ? screenXOverlap * 1.08 : 0;
    const step = Math.max(penStep, screenStep);

    if (isLeftResting) {
      leftTarget.x -= step * 0.6;
      leftTarget.y -= step * 0.55;
      leftTarget.z = Math.max(minRestZ, leftTarget.z - step * 0.35);
    } else if (mode === 'crossing' && iter < 8) {
      rightTarget.z = Math.min(maxCrossZ, rightTarget.z + step * 0.68);
      leftTarget.z = Math.max(minChestZ, leftTarget.z - step * 0.45);
      rightTarget.y -= step * 0.16;
      leftTarget.y += step * 0.14;
      // C1-smooth Z-saturation assist (zero threshold snap!)
      const satW =
        smoothstep(maxCrossZ - 0.025, maxCrossZ - 0.004, rightTarget.z) *
        smoothstep(minChestZ + 0.025, minChestZ + 0.004, leftTarget.z);
      if (satW > 0) {
        rightTarget.y -= step * 0.22 * satW;
        leftTarget.y += step * 0.2 * satW;
      }
    } else if (mode === 'vertical-stack' && iter < 8) {
      rightTarget.y += step * 0.78;
      leftTarget.y -= step * 0.22;
      rightTarget.z = Math.min(maxReachZ, rightTarget.z + step * 0.12);
    } else if (iter < 8) {
      leftTarget.x -= step * 0.52;
      rightTarget.x += step * 0.52;
      const normYWeight = smoothstep(0.3, 0.7, Math.abs(_sBestNorm.y));
      if (penStep > 0 && normYWeight > 0) {
        const dy = Math.sign(_sBestNorm.y) * penStep * 0.16 * normYWeight;
        rightTarget.y += dy;
        leftTarget.y -= dy * 0.5;
      }
    } else {
      rightTarget.addScaledVector(_sBestNorm, step * 0.5);
      leftTarget.addScaledVector(_sBestNorm, -step * 0.4);
      rightTarget.z = Math.min(maxReachZ, rightTarget.z + step * 0.3);
      if (mode !== 'crossing') {
        leftTarget.x -= step * 0.35;
        rightTarget.x += step * 0.35;
        rightTarget.y += step * 0.22;
      } else {
        rightTarget.y -= step * 0.35;
      }
    }

    leftTarget.z = Math.max(isLeftResting ? minRestZ : minChestZ, leftTarget.z);
    rightTarget.z = Math.max(minChestZ, rightTarget.z);

    solveAndPoseArm3D(rig.viewerLeftArm, leftTarget, pose.left, rig.chestWorldY, restW, dualFlatBlend, lFrom, lTo, lBlend);
    solveAndPoseArm3D(rig.viewerRightArm, rightTarget, pose.right, rig.chestWorldY, 0, dualFlatBlend, rFrom, rTo, rBlend);
    minGap = measureMinHandGap(rig);
  }

  _lastMinHandGapMeters = minGap;
}

function applyUpperBodyPose3D(
  rig: AvatarRig,
  breath: number,
  torsoYaw: number,
  totalNod: number,
  totalTilt: number
): void {
  if (rig.spine1) {
    _eTmp.set(breath * 0.45, torsoYaw * 0.35, 0, 'XYZ');
    _qDelta.setFromEuler(_eTmp);
    rig.spine1.bone.quaternion.copy(rig.spine1.restQuat).multiply(_qDelta);
  }
  if (rig.spine2) {
    _eTmp.set(breath * 0.75, torsoYaw * 0.65, -torsoYaw * 0.18, 'XYZ');
    _qDelta.setFromEuler(_eTmp);
    rig.spine2.bone.quaternion.copy(rig.spine2.restQuat).multiply(_qDelta);
  }

  const headCounterYaw = -torsoYaw * 0.55;
  const nLen = rig.neckChain.length;
  for (let i = 0; i < nLen; i++) {
    const share = nLen > 0 ? 0.56 / nLen : 0;
    _eTmp.set(totalNod * share, headCounterYaw * share, totalTilt * share, 'XYZ');
    _qDelta.setFromEuler(_eTmp);
    rig.neckChain[i].bone.quaternion.copy(rig.neckChain[i].restQuat).multiply(_qDelta);
  }
  if (rig.head) {
    _eTmp.set(totalNod * 0.44, headCounterYaw * 0.44, totalTilt * 0.44, 'XYZ');
    _qDelta.setFromEuler(_eTmp);
    rig.head.bone.quaternion.copy(rig.head.restQuat).multiply(_qDelta);
  }

  const eyePitch = -totalNod * 0.22;
  const eyeYaw = -(torsoYaw + headCounterYaw) * 0.55;
  if (rig.leftEye) {
    _eTmp.set(eyePitch, eyeYaw, 0, 'XYZ');
    _qDelta.setFromEuler(_eTmp);
    rig.leftEye.bone.quaternion.copy(rig.leftEye.restQuat).multiply(_qDelta);
  }
  if (rig.rightEye) {
    _eTmp.set(eyePitch, eyeYaw, 0, 'XYZ');
    _qDelta.setFromEuler(_eTmp);
    rig.rightEye.bone.quaternion.copy(rig.rightEye.restQuat).multiply(_qDelta);
  }

  rig.model.updateMatrixWorld(true);
}

function computeDualFlatBlend(pose: SampledSignPose, isLeftResting: boolean): number {
  if (isLeftResting) return 0;
  const lb = pose.leftShapeBlend ?? 1;
  const rb = pose.rightShapeBlend ?? 1;
  const lFrom = pose.leftFromShape ?? pose.left.shape;
  const lTo = pose.leftToShape ?? pose.left.shape;
  const rFrom = pose.rightFromShape ?? pose.right.shape;
  const rTo = pose.rightToShape ?? pose.right.shape;
  const leftFlat = (lTo === 'flat' ? lb : 0) + (lFrom === 'flat' ? 1 - lb : 0);
  const rightFlat = (rTo === 'flat' ? rb : 0) + (rFrom === 'flat' ? 1 - rb : 0);
  return leftFlat * rightFlat;
}

function computeBreath(progress: number, continuousTimeSec?: number): number {
  return continuousTimeSec !== undefined
    ? Math.sin(continuousTimeSec * 1.55) * 0.015
    : Math.sin(progress * Math.PI * 2) * 0.015;
}

/**
 * Solves the exact collision-resolved 3D endpoint of `sign` at `(pose, progress)` into pre-allocated `out`
 * (zero GC allocations! Stores wrists, hand orientation unit vectors, 21-DOF finger curls, upper body & facial morphs).
 */
function solveSignEndpoint3D(
  rig: AvatarRig,
  sign: SignEntry,
  pose: SampledSignPose,
  progress: number,
  continuousTimeSec: number | undefined,
  out: Avatar3DStateSnapshot
): void {
  const breath = computeBreath(progress, continuousTimeSec);
  const isLeftResting = isLeftHandStationaryRest(sign);
  const handBiasX = isLeftResting ? pose.right.x * 0.35 : (pose.left.x + pose.right.x) * 0.25;
  const torsoYaw = Math.max(-0.065, Math.min(0.065, handBiasX * 0.16));
  const apologeticBow = sign.expression === 'apologetic' ? 0.075 : 0;
  const totalNod = pose.headNod * 0.38 + apologeticBow;
  const totalTilt = (-(pose.headTilt * Math.PI) / 180) * 0.95;

  applyUpperBodyPose3D(rig, breath, torsoYaw, totalNod, totalTilt);

  fillWorldTarget(out.wristL, rig, pose.left, false, -1);
  fillWorldTarget(out.wristR, rig, pose.right, true, 1);
  if (isLeftResting) {
    out.wristL.y -= 0.065 - breath * 0.22;
    out.wristL.z -= 0.075;
  }
  const dualFlatBlend = computeDualFlatBlend(pose, isLeftResting);
  const separationMode = classifySignSeparationMode(sign);
  resolveHandCollisions3D(rig, out.wristL, out.wristR, pose, isLeftResting, dualFlatBlend, separationMode);

  const restW = isLeftResting ? 1 : 0;
  computeArmHandAndFingers(
    pose.left,
    -1,
    restW,
    dualFlatBlend,
    pose.leftFromShape ?? pose.left.shape,
    pose.leftToShape ?? pose.left.shape,
    pose.leftShapeBlend ?? 1,
    out.fingerDirL,
    out.palmDirL,
    out.curlsL
  );
  computeArmHandAndFingers(
    pose.right,
    1,
    0,
    dualFlatBlend,
    pose.rightFromShape ?? pose.right.shape,
    pose.rightToShape ?? pose.right.shape,
    pose.rightShapeBlend ?? 1,
    out.fingerDirR,
    out.palmDirR,
    out.curlsR
  );

  out.restBlend = restW;
  out.dualFlatBlend = dualFlatBlend;
  out.torsoYaw = torsoYaw;
  out.totalNod = totalNod;
  out.totalTilt = totalTilt;
  out.breath = breath;
  fillExpressionMorphWeights(sign.expression, out.morphs);
  out.valid = true;
}

/**
 * Interpolates seamlessly between any two continuous 3D avatar states `st0 -> st1` over `s ∈ [0, 1]`,
 * preserving 0.000 mm wrist continuity, 0.000° hand/finger continuity, and 14-capsule collision protection.
 */
function applyInterpolatedStates3D(
  rig: AvatarRig,
  st0: Avatar3DStateSnapshot,
  st1: Avatar3DStateSnapshot,
  s: number,
  progressHint: number,
  continuousTimeSec?: number
): number {
  const breath =
    continuousTimeSec !== undefined
      ? computeBreath(progressHint, continuousTimeSec)
      : st0.breath + (st1.breath - st0.breath) * s;
  const torsoYaw = st0.torsoYaw + (st1.torsoYaw - st0.torsoYaw) * s;
  const totalNod = st0.totalNod + (st1.totalNod - st0.totalNod) * s;
  const totalTilt = st0.totalTilt + (st1.totalTilt - st0.totalTilt) * s;
  applyUpperBodyPose3D(rig, breath, torsoYaw, totalNod, totalTilt);

  _vTargetL.lerpVectors(st0.wristL, st1.wristL, s);
  _vTargetR.lerpVectors(st0.wristR, st1.wristR, s);
  const arc = Math.sin(Math.PI * s);
  const travelL = st0.wristL.distanceTo(st1.wristL);
  const travelR = st0.wristR.distanceTo(st1.wristR);
  if (travelL > 0.12) {
    const kL = Math.min(1, (travelL - 0.12) / 0.25);
    _vTargetL.x -= 0.01 * arc * kL;
    _vTargetL.z += 0.008 * arc * kL;
  }
  if (travelR > 0.12) {
    const kR = Math.min(1, (travelR - 0.12) / 0.25);
    _vTargetR.z += 0.015 * arc * kR;
  }

  const restBlend = st0.restBlend + (st1.restBlend - st0.restBlend) * s;
  const dualFlatBlend = st0.dualFlatBlend + (st1.dualFlatBlend - st0.dualFlatBlend) * s;

  blendUnitVectors(st0.fingerDirL, st1.fingerDirL, s, _vBlendFingerL);
  blendUnitVectors(st0.palmDirL, st1.palmDirL, s, _vBlendPalmL);
  blendUnitVectors(st0.fingerDirR, st1.fingerDirR, s, _vBlendFingerR);
  blendUnitVectors(st0.palmDirR, st1.palmDirR, s, _vBlendPalmR);
  for (let i = 0; i < 21; i++) {
    _curCurlsL[i] = st0.curlsL[i] + (st1.curlsL[i] - st0.curlsL[i]) * s;
    _curCurlsR[i] = st0.curlsR[i] + (st1.curlsR[i] - st0.curlsR[i]) * s;
  }

  const minChestZ = rig.baseWorldZ + 0.205;
  const minRestZ = rig.baseWorldZ + 0.08;
  const maxReachZ = rig.baseWorldZ + 0.46;
  const minLeftZ = minChestZ + (minRestZ - minChestZ) * restBlend;

  _vTargetL.z = Math.max(minLeftZ, _vTargetL.z);
  _vTargetR.z = Math.max(minChestZ, _vTargetR.z);

  solveAndPoseArmDirect3D(rig.viewerLeftArm, _vTargetL, rig.chestWorldY, restBlend, _vBlendFingerL, _vBlendPalmL, _curCurlsL);
  solveAndPoseArmDirect3D(rig.viewerRightArm, _vTargetR, rig.chestWorldY, 0, _vBlendFingerR, _vBlendPalmR, _curCurlsR);

  // Mode-free continuous 14-capsule collision guard along shortest 3D normal (0 push at endpoints!)
  const TARGET_CLEARANCE = 0.005;
  let minGap = measureMinHandGap(rig);
  for (let iter = 0; iter < 12; iter++) {
    if (minGap >= TARGET_CLEARANCE - 0.0004) break;
    const step = (TARGET_CLEARANCE - minGap) * 1.08;
    _vTargetR.addScaledVector(_sBestNorm, step * 0.56);
    _vTargetL.addScaledVector(_sBestNorm, -step * 0.44);
    _vTargetR.z = Math.min(maxReachZ, _vTargetR.z + step * 0.24);
    _vTargetL.z = Math.max(minLeftZ, _vTargetL.z - step * 0.16);
    _vTargetR.z = Math.max(minChestZ, _vTargetR.z);
    solveAndPoseArmDirect3D(rig.viewerLeftArm, _vTargetL, rig.chestWorldY, restBlend, _vBlendFingerL, _vBlendPalmL, _curCurlsL);
    solveAndPoseArmDirect3D(rig.viewerRightArm, _vTargetR, rig.chestWorldY, 0, _vBlendFingerR, _vBlendPalmR, _curCurlsR);
    minGap = measureMinHandGap(rig);
  }

  for (let i = 0; i < MORPH_KEYS.length; i++) {
    const k = MORPH_KEYS[i];
    _morphFromScratch[k] = st0.morphs[k] + (st1.morphs[k] - st0.morphs[k]) * s;
  }
  applyMorphWeightsToMeshes3D(rig, _morphFromScratch, progressHint, continuousTimeSec);
  rig.model.updateMatrixWorld(true);

  // Save exact live state so mid-transition interrupts start from 0.000 mm discontinuity!
  _liveState.valid = true;
  _liveState.wristL.copy(_vTargetL);
  _liveState.wristR.copy(_vTargetR);
  _liveState.fingerDirL.copy(_vBlendFingerL);
  _liveState.palmDirL.copy(_vBlendPalmL);
  _liveState.fingerDirR.copy(_vBlendFingerR);
  _liveState.palmDirR.copy(_vBlendPalmR);
  _liveState.curlsL.set(_curCurlsL);
  _liveState.curlsR.set(_curCurlsR);
  _liveState.restBlend = restBlend;
  _liveState.dualFlatBlend = dualFlatBlend;
  _liveState.torsoYaw = torsoYaw;
  _liveState.totalNod = totalNod;
  _liveState.totalTilt = totalTilt;
  _liveState.breath = breath;
  for (let i = 0; i < MORPH_KEYS.length; i++) {
    const k = MORPH_KEYS[i];
    _liveState.morphs[k] = _morphFromScratch[k];
  }

  _lastMinHandGapMeters = minGap;
  return minGap;
}

/**
 * Poses the cached 3D rig for `sign` at `pose` & `progress` (including full IK & 3D anti-penetration)
 * and returns the minimum surface gap (meters) between Left & Right hand/forearm capsules.
 */
export function applySignPoseToAvatar3D(
  sign: SignEntry,
  pose: SampledSignPose,
  progress: number,
  continuousTimeSec?: number
): number | null {
  const rig = cachedRig;
  if (!rig || rig.renderer.getContext().isContextLost()) return null;

  solveSignEndpoint3D(rig, sign, pose, progress, continuousTimeSec, _liveState);
  applyMorphWeightsToMeshes3D(rig, _liveState.morphs, progress, continuousTimeSec);
  rig.model.updateMatrixWorld(true);
  return _lastMinHandGapMeters;
}

/**
 * Seamlessly coarticulates (transitions) the 3D avatar from `(fromSign, fromPose)` to `(toSign, toPose)`
 * over `transitionT ∈ [0, 1]` directly in collision-resolved 3D world space (preserving mid-segment handshape morphs!).
 */
export function applySignTransitionToAvatar3D(
  fromSign: SignEntry,
  fromPose: SampledSignPose,
  fromProgress: number,
  toSign: SignEntry,
  toPose: SampledSignPose,
  toProgress: number,
  transitionT: number,
  continuousTimeSec?: number
): number | null {
  const rig = cachedRig;
  if (!rig || rig.renderer.getContext().isContextLost()) return null;

  const s = smootherstep01(transitionT);
  if (s <= 0.0005) {
    return applySignPoseToAvatar3D(fromSign, fromPose, fromProgress, continuousTimeSec);
  }
  if (s >= 0.9995) {
    return applySignPoseToAvatar3D(toSign, toPose, toProgress, continuousTimeSec);
  }

  solveSignEndpoint3D(rig, fromSign, fromPose, fromProgress, continuousTimeSec, _ep0);
  solveSignEndpoint3D(rig, toSign, toPose, toProgress, continuousTimeSec, _ep1);
  return applyInterpolatedStates3D(rig, _ep0, _ep1, s, toProgress, continuousTimeSec);
}

/**
 * Seamlessly coarticulates from an exact live captured 3D state snapshot (`fromSnapshot`) to `(toSign, toPose)` —
 * guaranteeing 0.000 mm jump even when clicking chips, pressing Replay, or changing input text mid-transition!
 */
export function applySignTransitionFromSnapshotToAvatar3D(
  fromSnapshot: Avatar3DStateSnapshot,
  toSign: SignEntry,
  toPose: SampledSignPose,
  toProgress: number,
  transitionT: number,
  continuousTimeSec?: number
): number | null {
  const rig = cachedRig;
  if (!rig || rig.renderer.getContext().isContextLost()) return null;
  if (!fromSnapshot.valid) {
    return applySignPoseToAvatar3D(toSign, toPose, toProgress, continuousTimeSec);
  }

  const s = smootherstep01(transitionT);
  if (s >= 0.9995) {
    return applySignPoseToAvatar3D(toSign, toPose, toProgress, continuousTimeSec);
  }

  solveSignEndpoint3D(rig, toSign, toPose, toProgress, continuousTimeSec, _ep1);
  return applyInterpolatedStates3D(rig, fromSnapshot, _ep1, s, toProgress, continuousTimeSec);
}

function prepareAndDraw3DFrame(
  rig: AvatarRig,
  ctx2d: CanvasRenderingContext2D,
  width: number,
  height: number,
  mirror: boolean
): void {
  const renderW = Math.max(200, Math.min(1920, Math.round(width)));
  const renderH = Math.max(200, Math.min(1080, Math.round(height)));
  if (rig.canvas.width !== renderW || rig.canvas.height !== renderH) {
    rig.renderer.setSize(renderW, renderH, false);
  }

  const aspect = renderW / renderH;
  const desiredFov = aspect < 0.72 ? 36.5 : aspect < 0.92 ? 32 : aspect < 1.15 ? 27 : 25;
  if (Math.abs(rig.camera.aspect - aspect) > 0.002 || Math.abs(rig.camera.fov - desiredFov) > 0.1) {
    rig.camera.aspect = aspect;
    rig.camera.fov = desiredFov;
    rig.camera.updateProjectionMatrix();
  }

  rig.renderer.render(rig.scene, rig.camera);

  ctx2d.save();
  if (mirror) {
    ctx2d.translate(width, 0);
    ctx2d.scale(-1, 1);
  }
  ctx2d.drawImage(rig.canvas, 0, 0, width, height);
  ctx2d.restore();
}

/**
 * Renders the photorealistic 3D studio human instructor performing `sign` at `pose` & `progress`
 * directly onto the target 2D canvas context. Returns `true` if 3D rendered, `false` to fallback cleanly to 2D.
 */
export function renderAvatar3DToCanvas(
  ctx2d: CanvasRenderingContext2D,
  width: number,
  height: number,
  sign: SignEntry,
  pose: SampledSignPose,
  progress: number,
  mirror = false,
  continuousTimeSec?: number
): boolean {
  if (!cachedRig) {
    if (!loadPromise && (lastFailTimestamp === 0 || Date.now() - lastFailTimestamp >= RETRY_COOLDOWN_MS)) {
      preloadAvatar3D();
    }
    return false;
  }

  const rig = cachedRig;
  if (rig.renderer.getContext().isContextLost()) {
    disposeAvatar3D();
    lastFailTimestamp = Date.now();
    return false;
  }

  try {
    applySignPoseToAvatar3D(sign, pose, progress, continuousTimeSec);
    prepareAndDraw3DFrame(rig, ctx2d, width, height, mirror);
    return true;
  } catch (err) {
    console.warn('[sign3dRenderer] Render error, falling back to 2D:', err);
    return false;
  }
}

/**
 * Renders a seamless coarticulation transition frame between two signs onto Canvas2D.
 */
export function renderAvatar3DTransitionToCanvas(
  ctx2d: CanvasRenderingContext2D,
  width: number,
  height: number,
  fromSign: SignEntry,
  fromPose: SampledSignPose,
  fromProgress: number,
  toSign: SignEntry,
  toPose: SampledSignPose,
  toProgress: number,
  transitionT: number,
  mirror = false,
  continuousTimeSec?: number
): boolean {
  if (!cachedRig) {
    if (!loadPromise && (lastFailTimestamp === 0 || Date.now() - lastFailTimestamp >= RETRY_COOLDOWN_MS)) {
      preloadAvatar3D();
    }
    return false;
  }

  const rig = cachedRig;
  if (rig.renderer.getContext().isContextLost()) {
    disposeAvatar3D();
    lastFailTimestamp = Date.now();
    return false;
  }

  try {
    applySignTransitionToAvatar3D(
      fromSign,
      fromPose,
      fromProgress,
      toSign,
      toPose,
      toProgress,
      transitionT,
      continuousTimeSec
    );
    prepareAndDraw3DFrame(rig, ctx2d, width, height, mirror);
    return true;
  } catch (err) {
    console.warn('[sign3dRenderer] Transition render error, falling back to 2D:', err);
    return false;
  }
}

/**
 * Renders a seamless coarticulation transition frame directly from a live captured 3D state snapshot.
 */
export function renderAvatar3DTransitionFromSnapshotToCanvas(
  ctx2d: CanvasRenderingContext2D,
  width: number,
  height: number,
  fromSnapshot: Avatar3DStateSnapshot,
  toSign: SignEntry,
  toPose: SampledSignPose,
  toProgress: number,
  transitionT: number,
  mirror = false,
  continuousTimeSec?: number
): boolean {
  if (!cachedRig) {
    if (!loadPromise && (lastFailTimestamp === 0 || Date.now() - lastFailTimestamp >= RETRY_COOLDOWN_MS)) {
      preloadAvatar3D();
    }
    return false;
  }

  const rig = cachedRig;
  if (rig.renderer.getContext().isContextLost()) {
    disposeAvatar3D();
    lastFailTimestamp = Date.now();
    return false;
  }

  try {
    applySignTransitionFromSnapshotToAvatar3D(
      fromSnapshot,
      toSign,
      toPose,
      toProgress,
      transitionT,
      continuousTimeSec
    );
    prepareAndDraw3DFrame(rig, ctx2d, width, height, mirror);
    return true;
  } catch (err) {
    console.warn('[sign3dRenderer] Snapshot transition render error, falling back to 2D:', err);
    return false;
  }
}
