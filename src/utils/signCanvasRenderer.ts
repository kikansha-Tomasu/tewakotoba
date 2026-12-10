import type {
  FaceExpression,
  HandPose,
  HandShapeType,
  MotionArrowType,
  SignEntry,
  SignKeyframe,
} from '../data/signDictionary';
import type { LocalDesignedSign } from './localAiEngine';
import {
  preloadAvatar3D,
  renderAvatar3DToCanvas,
  renderAvatar3DTransitionToCanvas,
  renderAvatar3DTransitionFromSnapshotToCanvas,
  type Avatar3DStateSnapshot,
  type SampledSignPose,
} from './sign3dRenderer';

let activeVideoExports = 0;
export function isVideoExporting(): boolean {
  return activeVideoExports > 0;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smootherstep01(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * u * (u * (u * 6 - 15) + 10);
}

type KfField = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
function readKfField(kf: SignKeyframe, field: KfField): number {
  switch (field) {
    case 0: return kf.left.x;
    case 1: return kf.left.y;
    case 2: return kf.left.rot;
    case 3: return kf.right.x;
    case 4: return kf.right.y;
    case 5: return kf.right.rot;
    case 6: return kf.headTilt ?? 0;
    case 7: return kf.headNod ?? 0;
  }
}

/**
 * Evaluates a C1-smooth Monotone Cubic Hermite (Fritsch-Carlson) spline at index segment [segIdx, segIdx+1].
 * Zero overshoot, zero robotic velocity dead-stops at intermediate keyframes, zero closure allocations!
 */
function evalMonotoneHermite(
  frames: SignKeyframe[],
  segIdx: number,
  u: number,
  field: KfField
): number {
  const n = frames.length;
  const f0 = frames[segIdx];
  const f1 = frames[segIdx + 1];
  const h = Math.max(0.0001, f1.t - f0.t);
  const y0 = readKfField(f0, field);
  const y1 = readKfField(f1, field);
  const d1 = (y1 - y0) / h;

  // Endpoint tangents = 0 for graceful start/finish; interior tangents = harmonic Fritsch-Carlson slope!
  let m0 = 0;
  if (segIdx > 0) {
    const fPrev = frames[segIdx - 1];
    const hPrev = Math.max(0.0001, f0.t - fPrev.t);
    const d0 = (y0 - readKfField(fPrev, field)) / hPrev;
    if (d0 * d1 > 0) {
      const w1 = 2 * h + hPrev;
      const w2 = h + 2 * hPrev;
      m0 = (w1 + w2) / (w1 / d0 + w2 / d1);
    }
  }

  let m1 = 0;
  if (segIdx + 2 < n) {
    const fNext = frames[segIdx + 2];
    const hNext = Math.max(0.0001, fNext.t - f1.t);
    const d2 = (readKfField(fNext, field) - y1) / hNext;
    if (d1 * d2 > 0) {
      const w1 = 2 * hNext + h;
      const w2 = hNext + 2 * h;
      m1 = (w1 + w2) / (w1 / d1 + w2 / d2);
    }
  }

  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  return h00 * y0 + h10 * h * m0 + h01 * y1 + h11 * h * m1;
}

export function sampleSignPose(sign: SignEntry, progress: number): SampledSignPose {
  const t = clamp(progress, 0, 1);
  const frames = sign.keyframes;
  if (frames.length === 0) {
    return {
      left: { x: -0.38, y: 0.5, rot: 0, shape: 'flat' },
      right: { x: 0.38, y: 0.5, rot: 0, shape: 'flat' },
      headTilt: 0,
      headNod: 0,
    };
  }
  if (frames.length === 1) {
    return {
      left: frames[0].left,
      right: frames[0].right,
      headTilt: frames[0].headTilt ?? 0,
      headNod: frames[0].headNod ?? 0,
    };
  }

  let segIdx = frames.length - 2;
  for (let i = 0; i < frames.length - 1; i++) {
    if (t >= frames[i].t && t <= frames[i + 1].t) {
      segIdx = i;
      break;
    }
  }
  const prev = frames[segIdx];
  const next = frames[segIdx + 1];
  const span = Math.max(0.0001, next.t - prev.t);
  const rawU = clamp((t - prev.t) / span, 0, 1);

  // Smoothly morph handshape across 18%..82% of segment whenever prev & next shapes differ (0-snap fingers!)
  const shapeBlend = smootherstep01((rawU - 0.16) / 0.68);
  const leftDiff = prev.left.shape !== next.left.shape;
  const rightDiff = prev.right.shape !== next.right.shape;

  return {
    left: {
      x: evalMonotoneHermite(frames, segIdx, rawU, 0),
      y: evalMonotoneHermite(frames, segIdx, rawU, 1),
      rot: evalMonotoneHermite(frames, segIdx, rawU, 2),
      shape: rawU < 0.5 ? prev.left.shape : next.left.shape,
    },
    right: {
      x: evalMonotoneHermite(frames, segIdx, rawU, 3),
      y: evalMonotoneHermite(frames, segIdx, rawU, 4),
      rot: evalMonotoneHermite(frames, segIdx, rawU, 5),
      shape: rawU < 0.5 ? prev.right.shape : next.right.shape,
    },
    headTilt: evalMonotoneHermite(frames, segIdx, rawU, 6),
    headNod: evalMonotoneHermite(frames, segIdx, rawU, 7),
    leftFromShape: leftDiff ? prev.left.shape : undefined,
    leftToShape: leftDiff ? next.left.shape : undefined,
    leftShapeBlend: leftDiff ? shapeBlend : 1,
    rightFromShape: rightDiff ? prev.right.shape : undefined,
    rightToShape: rightDiff ? next.right.shape : undefined,
    rightShapeBlend: rightDiff ? shapeBlend : 1,
  };
}

/**
 * Converts a local WebGPU LLM sign choreography design into a fully playable SignEntry.
 */
export function buildSignEntryFromAiDesign(phrase: string, design: LocalDesignedSign): SignEntry {
  const validShapes: HandShapeType[] = [
    'open', 'flat', 'blade', 'fist', 'point', 'pinch', 'ok', 'peace', 'thumbUp', 'cup',
  ];
  const validExprs: FaceExpression[] = [
    'smile', 'joy', 'gentle', 'apologetic', 'earnest', 'question', 'nod', 'neutral',
  ];
  const validArrows: MotionArrowType[] = [
    'up', 'down', 'forward', 'bow', 'circle', 'tap', 'wave', 'outward', 'nod',
  ];

  const leftShape = validShapes.includes(design.leftShape as HandShapeType)
    ? (design.leftShape as HandShapeType)
    : 'flat';
  const rightShape = validShapes.includes(design.rightShape as HandShapeType)
    ? (design.rightShape as HandShapeType)
    : 'open';
  const expression = validExprs.includes(design.expression as FaceExpression)
    ? (design.expression as FaceExpression)
    : 'smile';
  const motionArrow = validArrows.includes(design.motionArrow as MotionArrowType)
    ? (design.motionArrow as MotionArrowType)
    : 'forward';

  const kfByMotion: Record<MotionArrowType, SignKeyframe[]> = {
    up: [
      { t: 0, left: { x: -0.24, y: 0.44, rot: -6, shape: leftShape }, right: { x: 0.14, y: 0.42, rot: -4, shape: rightShape } },
      { t: 0.55, left: { x: -0.22, y: 0.42, rot: -4, shape: leftShape }, right: { x: 0.1, y: 0.04, rot: 6, shape: rightShape }, headNod: 0.25 },
      { t: 1, left: { x: -0.24, y: 0.44, rot: -6, shape: leftShape }, right: { x: 0.14, y: 0.12, rot: 4, shape: rightShape } },
    ],
    down: [
      { t: 0, left: { x: -0.36, y: 0.54, rot: 0, shape: leftShape }, right: { x: 0.14, y: 0.06, rot: -10, shape: rightShape } },
      { t: 0.58, left: { x: -0.36, y: 0.54, rot: 0, shape: leftShape }, right: { x: 0.14, y: 0.44, rot: -14, shape: rightShape }, headNod: 0.3 },
      { t: 1, left: { x: -0.36, y: 0.54, rot: 0, shape: leftShape }, right: { x: 0.14, y: 0.38, rot: -10, shape: rightShape } },
    ],
    bow: [
      { t: 0, left: { x: -0.32, y: 0.32, rot: 12, shape: leftShape }, right: { x: 0.32, y: 0.32, rot: -12, shape: rightShape } },
      { t: 0.5, left: { x: -0.2, y: 0.36, rot: 38, shape: leftShape }, right: { x: 0.2, y: 0.36, rot: -38, shape: rightShape }, headNod: 0.35 },
      { t: 1, left: { x: -0.32, y: 0.32, rot: 12, shape: leftShape }, right: { x: 0.32, y: 0.32, rot: -12, shape: rightShape } },
    ],
    wave: [
      { t: 0, left: { x: -0.4, y: 0.58, rot: 0, shape: leftShape }, right: { x: 0.36, y: 0.12, rot: -18, shape: rightShape } },
      { t: 0.35, left: { x: -0.4, y: 0.58, rot: 0, shape: leftShape }, right: { x: 0.48, y: 0.08, rot: 18, shape: rightShape } },
      { t: 0.7, left: { x: -0.4, y: 0.58, rot: 0, shape: leftShape }, right: { x: 0.34, y: 0.12, rot: -16, shape: rightShape } },
      { t: 1, left: { x: -0.4, y: 0.58, rot: 0, shape: leftShape }, right: { x: 0.44, y: 0.1, rot: 12, shape: rightShape } },
    ],
    circle: [
      { t: 0, left: { x: -0.28, y: 0.38, rot: 8, shape: leftShape }, right: { x: 0.22, y: 0.32, rot: 0, shape: rightShape } },
      { t: 0.33, left: { x: -0.24, y: 0.26, rot: 16, shape: leftShape }, right: { x: 0.36, y: 0.18, rot: 22, shape: rightShape } },
      { t: 0.66, left: { x: -0.3, y: 0.36, rot: 6, shape: leftShape }, right: { x: 0.16, y: 0.16, rot: -20, shape: rightShape } },
      { t: 1, left: { x: -0.28, y: 0.38, rot: 8, shape: leftShape }, right: { x: 0.22, y: 0.3, rot: 0, shape: rightShape } },
    ],
    tap: [
      { t: 0, left: { x: -0.4, y: 0.58, rot: 0, shape: leftShape }, right: { x: 0.18, y: 0.3, rot: -12, shape: rightShape } },
      { t: 0.3, left: { x: -0.4, y: 0.58, rot: 0, shape: leftShape }, right: { x: 0.05, y: 0.34, rot: -18, shape: rightShape }, headNod: 0.25 },
      { t: 0.6, left: { x: -0.4, y: 0.58, rot: 0, shape: leftShape }, right: { x: 0.18, y: 0.3, rot: -12, shape: rightShape } },
      { t: 0.85, left: { x: -0.4, y: 0.58, rot: 0, shape: leftShape }, right: { x: 0.05, y: 0.34, rot: -18, shape: rightShape }, headNod: 0.25 },
      { t: 1, left: { x: -0.4, y: 0.58, rot: 0, shape: leftShape }, right: { x: 0.14, y: 0.32, rot: -14, shape: rightShape } },
    ],
    outward: [
      { t: 0, left: { x: -0.2, y: 0.34, rot: 8, shape: leftShape }, right: { x: 0.16, y: 0.22, rot: -10, shape: rightShape } },
      { t: 0.6, left: { x: -0.34, y: 0.34, rot: -8, shape: leftShape }, right: { x: 0.5, y: 0.16, rot: 22, shape: rightShape } },
      { t: 1, left: { x: -0.3, y: 0.34, rot: -4, shape: leftShape }, right: { x: 0.44, y: 0.18, rot: 16, shape: rightShape } },
    ],
    nod: [
      { t: 0, left: { x: -0.4, y: 0.58, rot: 0, shape: leftShape }, right: { x: 0.26, y: 0.24, rot: 0, shape: rightShape } },
      { t: 0.5, left: { x: -0.4, y: 0.58, rot: 0, shape: leftShape }, right: { x: 0.26, y: 0.36, rot: -14, shape: rightShape }, headNod: 0.4 },
      { t: 1, left: { x: -0.4, y: 0.58, rot: 0, shape: leftShape }, right: { x: 0.26, y: 0.26, rot: 0, shape: rightShape } },
    ],
    forward: [
      { t: 0, left: { x: -0.22, y: 0.36, rot: 6, shape: leftShape }, right: { x: 0.2, y: 0.34, rot: -8, shape: rightShape } },
      { t: 0.55, left: { x: -0.14, y: 0.26, rot: 12, shape: leftShape }, right: { x: 0.28, y: 0.22, rot: 4, shape: rightShape }, headNod: 0.22 },
      { t: 1, left: { x: -0.18, y: 0.3, rot: 8, shape: leftShape }, right: { x: 0.24, y: 0.26, rot: 0, shape: rightShape } },
    ],
  };

  return {
    id: `ai_custom_${Date.now()}`,
    word: phrase,
    reading: design.reading || phrase,
    romaji: phrase,
    english: design.english || phrase,
    category: 'u11',
    cefr: 'B2',
    difficulty: 2,
    aliases: [phrase],
    handshapeTip: design.handshapeTip,
    motionTip: design.motionTip,
    nmmTip: design.nmmTip,
    culturalNote: design.culturalNote,
    expression,
    motionArrow,
    durationMs: 1700,
    keyframes: kfByMotion[motionArrow],
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

/**
 * 2-bone analytical Inverse Kinematics solver choosing the anatomically natural
 * lower-outward elbow branch continuously (zero teleports, zero arm shrinkage, zero NaN).
 */
function solveTwoBoneIK(
  sx: number,
  sy: number,
  wx: number,
  wy: number,
  upperLen: number,
  foreLen: number,
  sideSign: -1 | 1 // -1 = viewer-left arm, +1 = viewer-right arm
): { ex: number; ey: number } {
  if (upperLen <= 0.001 || foreLen <= 0.001) {
    return { ex: sx, ey: sy };
  }
  const dx = wx - sx;
  const dy = wy - sy;
  const distRaw = Math.hypot(dx, dy);
  const minDist = Math.abs(upperLen - foreLen) + upperLen * 0.08;
  const maxDist = (upperLen + foreLen) * 0.985;
  const dist = clamp(distRaw, minDist, maxDist);

  const cosAngle = clamp(
    (upperLen * upperLen + dist * dist - foreLen * foreLen) / (2 * upperLen * dist),
    -1,
    1
  );
  const baseAngle = distRaw < 0.001 ? Math.PI / 2 : Math.atan2(dy, dx);
  const delta = Math.acos(cosAngle);

  const candA = {
    ex: sx + Math.cos(baseAngle + delta) * upperLen,
    ey: sy + Math.sin(baseAngle + delta) * upperLen,
  };
  const candB = {
    ex: sx + Math.cos(baseAngle - delta) * upperLen,
    ey: sy + Math.sin(baseAngle - delta) * upperLen,
  };

  // Smooth anatomical branch selection: prefer lower elbow with mild outward tie-breaker
  const score = (c: { ex: number; ey: number }) => c.ey + sideSign * (c.ex - sx) * 0.18;
  return score(candA) >= score(candB) ? candA : candB;
}

/**
 * Draws a smooth, non-intersecting tapered 3D-shaded anatomical limb capsule.
 */
function drawTaperedLimb(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  r1: number,
  x2: number,
  y2: number,
  r2: number,
  lightCol: string,
  midCol: string,
  darkCol: string
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;

  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2;
  const avgR = (r1 + r2) / 2;
  const grad = ctx.createLinearGradient(
    midX - nx * avgR,
    midY - ny * avgR,
    midX + nx * avgR,
    midY + ny * avgR
  );
  grad.addColorStop(0, lightCol);
  grad.addColorStop(0.45, midCol);
  grad.addColorStop(1, darkCol);

  ctx.save();
  ctx.fillStyle = grad;

  // Convex 4-corner tapered shaft (mathematically guaranteed never to twist/bowtie!)
  ctx.beginPath();
  ctx.moveTo(x1 + nx * r1, y1 + ny * r1);
  ctx.lineTo(x2 + nx * r2, y2 + ny * r2);
  ctx.lineTo(x2 - nx * r2, y2 - ny * r2);
  ctx.lineTo(x1 - nx * r1, y1 - ny * r1);
  ctx.closePath();
  ctx.fill();

  // Smooth rounded joint caps at both ends
  ctx.beginPath();
  ctx.arc(x1, y1, r1, 0, Math.PI * 2);
  ctx.arc(x2, y2, r2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws a studio-lit, anatomically shaded human hand for all 10 JSL handshapes.
 */
function drawRealisticHand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rotDeg: number,
  shape: HandShapeType,
  isLeft: boolean,
  scale: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((rotDeg * Math.PI) / 180);
  if (isLeft) {
    ctx.scale(-1, 1);
  }
  ctx.scale(scale, scale);

  // Subtle ambient drop shadow so hands stand out cleanly in 3D space in front of studio attire
  ctx.shadowColor = 'rgba(15, 23, 38, 0.24)';
  ctx.shadowBlur = 9 * scale;
  ctx.shadowOffsetX = (isLeft ? -2 : 2) * scale;
  ctx.shadowOffsetY = 4 * scale;

  const skinContour = 'rgba(136, 84, 60, 0.34)';
  const creaseColor = 'rgba(154, 96, 70, 0.38)';

  const makeSkinGrad = (x0: number, y0: number, x1: number, y1: number) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, '#F8DEC9');
    g.addColorStop(0.52, '#EAC0A3');
    g.addColorStop(1, '#CE9777');
    return g;
  };

  // Tapered realistic multi-phalanx finger with cylindrical shading, knuckle creases & subtle nail
  const drawFinger = (
    fx: number,
    fy: number,
    baseW: number,
    len: number,
    angle = 0,
    showNail = true
  ) => {
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(angle);
    const tipW = baseW * 0.74;
    const g = makeSkinGrad(-baseW * 0.55, 0, baseW * 0.6, 0);
    ctx.fillStyle = g;
    ctx.strokeStyle = skinContour;
    ctx.lineWidth = 0.85;

    ctx.beginPath();
    ctx.moveTo(-baseW / 2, 2);
    ctx.quadraticCurveTo(-baseW * 0.48, -len * 0.52, -tipW / 2, -len + tipW * 0.5);
    ctx.arc(0, -len + tipW * 0.5, tipW / 2, Math.PI, 0, false);
    ctx.quadraticCurveTo(baseW * 0.48, -len * 0.52, baseW / 2, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle phalanx joint creases
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = creaseColor;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(-baseW * 0.28, -len * 0.38);
    ctx.quadraticCurveTo(0, -len * 0.41, baseW * 0.28, -len * 0.38);
    ctx.moveTo(-tipW * 0.3, -len * 0.68);
    ctx.quadraticCurveTo(0, -len * 0.7, tipW * 0.3, -len * 0.68);
    ctx.stroke();

    // Soft translucent natural fingernail highlight
    if (showNail) {
      ctx.fillStyle = 'rgba(255, 245, 238, 0.52)';
      ctx.beginPath();
      ctx.ellipse(0, -len + tipW * 0.55, tipW * 0.32, tipW * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  // Realistic anatomical palm contour with rounded thenar (thumb-base) eminence
  const drawPalm = (w = 30, h = 29) => {
    const hw = w / 2;
    const grad = ctx.createRadialGradient(-hw * 0.35, -h * 0.15, 2, 0, 2, w * 0.9);
    grad.addColorStop(0, '#F8DEC9');
    grad.addColorStop(0.6, '#E9BE9F');
    grad.addColorStop(1, '#CC9474');

    ctx.fillStyle = grad;
    ctx.strokeStyle = skinContour;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.72, h * 0.55); // wrist left
    ctx.bezierCurveTo(-hw * 1.18, h * 0.3, -hw * 1.05, -h * 0.25, -hw * 0.92, -h * 0.42); // thenar pad
    ctx.quadraticCurveTo(0, -h * 0.56, hw * 0.94, -h * 0.38); // metacarpal knuckle arch
    ctx.bezierCurveTo(hw * 1.04, 0, hw * 0.96, h * 0.35, hw * 0.68, h * 0.55); // hypothenar
    ctx.quadraticCurveTo(0, h * 0.65, -hw * 0.72, h * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle palmar creases & thenar shadow
    ctx.save();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = creaseColor;
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.arc(-hw * 0.55, h * 0.12, hw * 0.58, -0.5, 1.05);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-hw * 0.5, -h * 0.08);
    ctx.quadraticCurveTo(0, -h * 0.14, hw * 0.62, -h * 0.02);
    ctx.stroke();
    ctx.restore();
  };

  // Curled folded finger bank (for fist, point, peace, thumbUp)
  const drawCurledBank = (x0: number, y0: number, count: number, fw = 6.8, fh = 12) => {
    ctx.save();
    ctx.shadowColor = 'transparent';
    for (let i = 0; i < count; i++) {
      const fx = x0 + i * (fw - 0.3);
      const fg = makeSkinGrad(fx, y0, fx, y0 + fh);
      ctx.fillStyle = fg;
      ctx.strokeStyle = skinContour;
      ctx.lineWidth = 0.85;
      drawRoundedRect(ctx, fx, y0, fw, fh, fw * 0.45);
      ctx.fill();
      ctx.stroke();
      // Subtle knuckle highlight
      ctx.fillStyle = 'rgba(255, 240, 228, 0.32)';
      ctx.beginPath();
      ctx.ellipse(fx + fw / 2, y0 + 2.8, fw * 0.28, 1.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  switch (shape) {
    case 'open': {
      drawFinger(-10.5, -10, 6.6, 25, -0.22);
      drawFinger(-3.2, -12.5, 7.0, 29.5, -0.05);
      drawFinger(4.5, -12, 6.8, 28, 0.08);
      drawFinger(11.5, -9, 5.8, 22.5, 0.24);
      drawFinger(-15.5, 4, 7.6, 19.5, -0.78);
      drawPalm(30, 28);
      break;
    }
    case 'flat': {
      // Horizontal side-view flat palm (classic JSL left base hand)
      const g = makeSkinGrad(-26, -8, 26, 9);
      ctx.fillStyle = g;
      ctx.strokeStyle = skinContour;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-24, 5);
      ctx.quadraticCurveTo(-28, -2, -21, -7);
      ctx.lineTo(20, -6.5);
      ctx.quadraticCurveTo(28, -2, 24, 5.5);
      ctx.quadraticCurveTo(0, 9.5, -24, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = creaseColor;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(-14, -1.5);
      ctx.lineTo(19, -1);
      ctx.moveTo(-10, 2.5);
      ctx.lineTo(17, 2.5);
      ctx.stroke();
      break;
    }
    case 'blade': {
      // Vertical knife-hand (e.g., ありがとう hand-chop): 4 closed tapered fingers + tucked thumb
      drawFinger(-6.5, -9, 5.8, 25, -0.02);
      drawFinger(-1.5, -10.5, 6.2, 28, 0);
      drawFinger(3.6, -10, 6.0, 26.5, 0.01);
      drawFinger(8.2, -8, 5.2, 22, 0.03);
      drawPalm(22, 28);
      // Tucked thumb resting cleanly across edge
      drawFinger(-10, 6, 6.8, 17, -0.18, false);
      break;
    }
    case 'point': {
      drawFinger(-4, -11, 7.2, 31, -0.03);
      drawPalm(27, 26);
      drawCurledBank(-0.5, -9, 3, 6.6, 13);
      // Thumb wrapped over middle curled fingers
      ctx.save();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = makeSkinGrad(-13, -3, 6, 7);
      ctx.strokeStyle = skinContour;
      ctx.lineWidth = 0.85;
      drawRoundedRect(ctx, -13, -4, 18, 7.2, 3.6);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'peace': {
      drawFinger(-5.5, -11, 6.8, 31, -0.14);
      drawFinger(3.5, -11, 6.8, 31, 0.14);
      drawPalm(27, 26);
      drawCurledBank(2.5, -7, 2, 6.4, 12);
      ctx.save();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = makeSkinGrad(-12, -2, 6, 8);
      ctx.strokeStyle = skinContour;
      ctx.lineWidth = 0.85;
      drawRoundedRect(ctx, -12, -2, 16, 7, 3.5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'thumbUp': {
      drawFinger(-11, -5, 8.2, 25, -0.15);
      drawPalm(27, 27);
      drawCurledBank(-8.5, -10, 4, 5.7, 13.5);
      break;
    }
    case 'fist': {
      drawPalm(28, 25);
      drawCurledBank(-13, -11, 4, 6.9, 14.5);
      ctx.save();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = makeSkinGrad(-14, -1, 10, 9);
      ctx.strokeStyle = skinContour;
      ctx.lineWidth = 0.85;
      drawRoundedRect(ctx, -13, -1.5, 20, 7.6, 3.8);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'pinch': {
      drawPalm(26, 25);
      // Curved thumb & index meeting cleanly at a delicate pinch point (outer contour + skin fill)
      ctx.save();
      ctx.shadowColor = 'transparent';
      ctx.lineCap = 'round';
      const drawPinchPath = () => {
        ctx.beginPath();
        ctx.moveTo(-11, -2);
        ctx.quadraticCurveTo(-15, -15, -3, -19);
        ctx.moveTo(4, -9);
        ctx.quadraticCurveTo(9, -18, -2, -19);
      };
      drawPinchPath();
      ctx.strokeStyle = skinContour;
      ctx.lineWidth = 7.4;
      ctx.stroke();
      drawPinchPath();
      ctx.strokeStyle = '#E8BC9E';
      ctx.lineWidth = 5.6;
      ctx.stroke();
      ctx.restore();
      drawCurledBank(1.5, -7, 2, 5.8, 11);
      break;
    }
    case 'ok': {
      drawFinger(1.5, -11, 6.2, 26, 0.05);
      drawFinger(8.2, -9.5, 5.9, 24.5, 0.16);
      drawFinger(13.5, -6.5, 5.2, 20, 0.28);
      drawPalm(27, 26);
      // Realistic thumb+index O-ring
      ctx.save();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = '#EAC0A3';
      ctx.lineWidth = 5.4;
      ctx.beginPath();
      ctx.arc(-7.5, -9.5, 7.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = skinContour;
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.arc(-7.5, -9.5, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-7.5, -9.5, 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'cup': {
      drawPalm(29, 27);
      // Gently curved C-cup fingers
      ctx.save();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = '#E8BC9E';
      ctx.lineWidth = 7.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, -8, 12.5, Math.PI * 1.12, Math.PI * 1.9);
      ctx.stroke();
      ctx.strokeStyle = skinContour;
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.arc(0, -8, 16, Math.PI * 1.12, Math.PI * 1.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -8, 9, Math.PI * 1.15, Math.PI * 1.88);
      ctx.stroke();
      ctx.restore();
      drawFinger(-14, 1, 7.2, 16, -0.58, false);
      break;
    }
  }

  ctx.restore();
}

/**
 * Draws sleek, translucent editorial motion indicators (arrows/arcs) over the studio figure.
 */
function drawMotionArrow(
  ctx: CanvasRenderingContext2D,
  type: MotionArrowType,
  cx: number,
  cy: number,
  scale: number,
  pulse: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.strokeStyle = '#E05A47';
  ctx.fillStyle = '#E05A47';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(224, 90, 71, 0.25)';
  ctx.shadowBlur = 6;
  ctx.globalAlpha = 0.72 + 0.22 * Math.sin(pulse * Math.PI * 2);

  const drawHead = (x: number, y: number, angle: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-9, -5);
    ctx.lineTo(-7, 0);
    ctx.lineTo(-9, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  switch (type) {
    case 'up':
      ctx.beginPath();
      ctx.moveTo(62, 28);
      ctx.quadraticCurveTo(72, 0, 62, -32);
      ctx.stroke();
      drawHead(62, -34, -Math.PI / 2);
      break;
    case 'down':
      ctx.beginPath();
      ctx.moveTo(62, -24);
      ctx.quadraticCurveTo(72, 4, 62, 34);
      ctx.stroke();
      drawHead(62, 36, Math.PI / 2);
      break;
    case 'bow':
      ctx.beginPath();
      ctx.arc(-58, 16, 19, -Math.PI * 0.72, -Math.PI * 0.12);
      ctx.stroke();
      drawHead(-39, 10, 0.9);
      ctx.beginPath();
      ctx.arc(58, 16, 19, -Math.PI * 0.88, -Math.PI * 0.28);
      ctx.stroke();
      drawHead(39, 10, Math.PI - 0.9);
      break;
    case 'wave':
      ctx.beginPath();
      ctx.moveTo(46, -34);
      ctx.quadraticCurveTo(78, -48, 108, -34);
      ctx.stroke();
      drawHead(110, -33, 0.25);
      drawHead(44, -33, Math.PI - 0.25);
      break;
    case 'circle':
      ctx.beginPath();
      ctx.arc(64, 6, 21, 0.3, Math.PI * 1.75);
      ctx.stroke();
      drawHead(79, -9, 0.7);
      break;
    case 'tap':
      ctx.beginPath();
      ctx.arc(48, 22, 11, -0.7, 0.7);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(56, 22, 17, -0.7, 0.7);
      ctx.stroke();
      break;
    case 'outward':
      ctx.beginPath();
      ctx.moveTo(38, -6);
      ctx.quadraticCurveTo(68, -18, 98, -8);
      ctx.stroke();
      drawHead(100, -7, 0.18);
      break;
    case 'forward':
    case 'nod':
    default:
      ctx.beginPath();
      ctx.moveTo(54, 10);
      ctx.quadraticCurveTo(76, 2, 94, 12);
      ctx.stroke();
      drawHead(96, 13, 0.3);
      break;
  }

  ctx.restore();
}

/**
 * Draws the realistic studio-lit human head, hair, ears, eyes, brows, nose & expressive lips.
 */
function drawRealisticHead(
  ctx: CanvasRenderingContext2D,
  scale: number,
  expr: FaceExpression,
  progress: number
) {
  const s = scale;

  // 1. Sleek two-block tapered dark black hair back silhouette (matching 3D instructor)
  const backHairGrad = ctx.createLinearGradient(0, -56 * s, 0, 26 * s);
  backHairGrad.addColorStop(0, '#222630');
  backHairGrad.addColorStop(0.55, '#13161D');
  backHairGrad.addColorStop(1, '#0C0E13');
  ctx.fillStyle = backHairGrad;
  ctx.beginPath();
  ctx.moveTo(-36.5 * s, 8 * s);
  ctx.bezierCurveTo(-43 * s, -22 * s, -36 * s, -54 * s, 0, -55 * s);
  ctx.bezierCurveTo(36 * s, -54 * s, 43 * s, -22 * s, 36.5 * s, 8 * s);
  ctx.quadraticCurveTo(33.5 * s, 19 * s, 26 * s, 22 * s);
  ctx.lineTo(-26 * s, 22 * s);
  ctx.quadraticCurveTo(-33.5 * s, 19 * s, -36.5 * s, 8 * s);
  ctx.closePath();
  ctx.fill();

  // 2. Anatomically shaded ears
  for (const dir of [-1, 1] as const) {
    ctx.save();
    ctx.translate(dir * 35.5 * s, 6 * s);
    const earGrad = ctx.createLinearGradient(-dir * 4 * s, -8 * s, dir * 6 * s, 10 * s);
    earGrad.addColorStop(0, '#E9BEA0');
    earGrad.addColorStop(1, '#C99071');
    ctx.fillStyle = earGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.8 * s, 11.5 * s, dir * 0.14, 0, Math.PI * 2);
    ctx.fill();
    // Inner concha fold shadow
    ctx.strokeStyle = 'rgba(140, 82, 58, 0.38)';
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.arc(-dir * 1.2 * s, 0.5 * s, 4.2 * s, dir > 0 ? -0.9 : Math.PI - 0.9, dir > 0 ? 1.1 : Math.PI + 1.1);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Sculpted realistic head silhouette (cranial temples, cheekbones, tapered jaw, soft chin)
  const facePath = () => {
    ctx.beginPath();
    ctx.moveTo(0, -47 * s);
    ctx.bezierCurveTo(26 * s, -47 * s, 37 * s, -28 * s, 36.5 * s, -6 * s);
    ctx.bezierCurveTo(36 * s, 14 * s, 30 * s, 30 * s, 17 * s, 41 * s);
    ctx.bezierCurveTo(8 * s, 47.5 * s, -8 * s, 47.5 * s, -17 * s, 41 * s);
    ctx.bezierCurveTo(-30 * s, 30 * s, -36 * s, 14 * s, -36.5 * s, -6 * s);
    ctx.bezierCurveTo(-37 * s, -28 * s, -26 * s, -47 * s, 0, -47 * s);
    ctx.closePath();
  };

  // Volumetric 3D studio skin lighting (warm top-left key light + subsurface edge warmth)
  const skinGrad = ctx.createRadialGradient(-13 * s, -14 * s, 5 * s, 2 * s, 2 * s, 56 * s);
  skinGrad.addColorStop(0, '#F9E3D2');
  skinGrad.addColorStop(0.42, '#F0CAAE');
  skinGrad.addColorStop(0.78, '#DFAC8D');
  skinGrad.addColorStop(1, '#C58B6D');
  facePath();
  ctx.fillStyle = skinGrad;
  ctx.fill();

  // Clip face interior for subtle cheek warmth, ambient jaw contour, forehead bangs shadow & rim light
  ctx.save();
  facePath();
  ctx.clip();

  // Soft right-side studio form shadow (gives real 3D head volume!)
  const sideShadow = ctx.createLinearGradient(8 * s, 0, 38 * s, 10 * s);
  sideShadow.addColorStop(0, 'rgba(130, 74, 52, 0)');
  sideShadow.addColorStop(1, 'rgba(122, 68, 48, 0.22)');
  ctx.fillStyle = sideShadow;
  ctx.fillRect(0, -50 * s, 42 * s, 102 * s);

  // Subtle natural cheekbone warmth (stronger on smile/joy, completely soft & blended)
  const blushAlpha = expr === 'joy' ? 0.2 : expr === 'smile' || expr === 'gentle' ? 0.14 : 0.08;
  for (const dir of [-1, 1] as const) {
    const cg = ctx.createRadialGradient(dir * 20 * s, 12 * s, 1 * s, dir * 20 * s, 12 * s, 13 * s);
    cg.addColorStop(0, `rgba(218, 114, 98, ${blushAlpha})`);
    cg.addColorStop(1, 'rgba(218, 114, 98, 0)');
    ctx.fillStyle = cg;
    ctx.fillRect(dir * 20 * s - 14 * s, -2 * s, 28 * s, 28 * s);
  }

  // Subtle forehead shadow cast by front hair
  const bangShadow = ctx.createLinearGradient(0, -34 * s, 0, -14 * s);
  bangShadow.addColorStop(0, 'rgba(98, 54, 38, 0.22)');
  bangShadow.addColorStop(1, 'rgba(98, 54, 38, 0)');
  ctx.fillStyle = bangShadow;
  ctx.fillRect(-38 * s, -36 * s, 76 * s, 24 * s);

  // Delicate rim highlight along left cheekbone/jaw
  ctx.strokeStyle = 'rgba(255, 247, 240, 0.35)';
  ctx.lineWidth = 2.2 * s;
  ctx.beginPath();
  ctx.moveTo(-34 * s, -8 * s);
  ctx.quadraticCurveTo(-32 * s, 22 * s, -15 * s, 40 * s);
  ctx.stroke();

  ctx.restore();

  // Ultra-subtle natural skin edge definition (no cartoon black outline!)
  facePath();
  ctx.strokeStyle = 'rgba(130, 82, 58, 0.24)';
  ctx.lineWidth = 1.0 * s;
  ctx.stroke();

  // 4. Photorealistic Expressive Eyes
  const isBlinking = progress > 0.86 && progress < 0.91;
  const eyeY = -1.5 * s;
  const eyeOffsetX = 14.5 * s;

  for (const dir of [-1, 1] as const) {
    const ex = dir * eyeOffsetX;

    // Soft orbital eye-socket depth shadow above eye
    const orbGrad = ctx.createRadialGradient(ex, eyeY - 4 * s, 1 * s, ex, eyeY - 3 * s, 10 * s);
    orbGrad.addColorStop(0, 'rgba(148, 92, 68, 0.18)');
    orbGrad.addColorStop(1, 'rgba(148, 92, 68, 0)');
    ctx.fillStyle = orbGrad;
    ctx.fillRect(ex - 11 * s, eyeY - 13 * s, 22 * s, 16 * s);

    if (isBlinking) {
      // Closed relaxed eyelid curve
      ctx.strokeStyle = '#251D1A';
      ctx.lineWidth = 1.8 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 6.8 * s, eyeY + 0.5 * s);
      ctx.quadraticCurveTo(ex, eyeY + 3.2 * s, ex + 6.8 * s, eyeY + 0.5 * s);
      ctx.stroke();
    } else if (expr === 'joy') {
      // Genuine joyful smiling eyes (upward Duchenne curve + delicate double fold)
      ctx.strokeStyle = '#251D1A';
      ctx.lineWidth = 2.0 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 6.8 * s, eyeY + 1.5 * s);
      ctx.quadraticCurveTo(ex, eyeY - 4.2 * s, ex + 6.8 * s, eyeY + 1.5 * s);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(155, 100, 76, 0.28)';
      ctx.lineWidth = 1.0 * s;
      ctx.beginPath();
      ctx.moveTo(ex - 5.5 * s, eyeY + 4.2 * s);
      ctx.quadraticCurveTo(ex, eyeY + 2.4 * s, ex + 5.5 * s, eyeY + 4.2 * s);
      ctx.stroke();
    } else {
      const smileLift = expr === 'smile' || expr === 'gentle' ? 1.0 * s : 0;
      const openFactor = expr === 'question' ? 1.12 : expr === 'earnest' ? 0.9 : 1.0;

      // Almond sclera path
      const eyeShape = () => {
        ctx.beginPath();
        ctx.moveTo(ex - 7.2 * s, eyeY + 0.4 * s);
        ctx.bezierCurveTo(
          ex - 3.5 * s, eyeY - 4.8 * s * openFactor,
          ex + 3.5 * s, eyeY - 4.8 * s * openFactor,
          ex + 7.2 * s, eyeY + 0.2 * s
        );
        ctx.bezierCurveTo(
          ex + 3.2 * s, eyeY + 3.6 * s * openFactor - smileLift,
          ex - 3.2 * s, eyeY + 3.6 * s * openFactor - smileLift,
          ex - 7.2 * s, eyeY + 0.4 * s
        );
        ctx.closePath();
      };

      // Shaded natural sclera (slightly darker under upper eyelashes)
      const scleraGrad = ctx.createLinearGradient(ex, eyeY - 4.5 * s, ex, eyeY + 3.5 * s);
      scleraGrad.addColorStop(0, '#D4CFCB');
      scleraGrad.addColorStop(0.32, '#FAF8F6');
      scleraGrad.addColorStop(1, '#F0ECE8');
      eyeShape();
      ctx.fillStyle = scleraGrad;
      ctx.fill();

      // Clip iris & pupil inside eye opening
      ctx.save();
      eyeShape();
      ctx.clip();

      const irisR = 3.7 * s;
      const irisGrad = ctx.createRadialGradient(ex - 0.6 * s, eyeY - 0.6 * s, 0.5 * s, ex, eyeY, irisR);
      irisGrad.addColorStop(0, '#5A3A28');
      irisGrad.addColorStop(0.65, '#331E15');
      irisGrad.addColorStop(1, '#160D09');
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.arc(ex, eyeY - 0.1 * s, irisR, 0, Math.PI * 2);
      ctx.fill();

      // Pupil
      ctx.fillStyle = '#0B0908';
      ctx.beginPath();
      ctx.arc(ex, eyeY - 0.1 * s, 1.75 * s, 0, Math.PI * 2);
      ctx.fill();

      // Dual realistic studio catchlights (softbox top-left + subtle fill bottom-right)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.beginPath();
      ctx.ellipse(ex - 1.25 * s, eyeY - 1.35 * s, 1.05 * s, 0.85 * s, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(ex + 1.2 * s, eyeY + 1.15 * s, 0.45 * s, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Upper eyelash contour (tapered organic thickness)
      ctx.strokeStyle = '#1E1614';
      ctx.lineWidth = 1.75 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 7.3 * s, eyeY + 0.5 * s);
      ctx.bezierCurveTo(
        ex - 3.5 * s, eyeY - 4.9 * s * openFactor,
        ex + 3.5 * s, eyeY - 4.9 * s * openFactor,
        ex + 7.4 * s, eyeY + 0.1 * s
      );
      ctx.stroke();

      // Delicate double-eyelid crease (二重)
      ctx.strokeStyle = 'rgba(138, 86, 64, 0.36)';
      ctx.lineWidth = 0.85 * s;
      ctx.beginPath();
      ctx.moveTo(ex - 6.2 * s, eyeY - 2.8 * s);
      ctx.quadraticCurveTo(ex, eyeY - 6.8 * s * openFactor, ex + 6.0 * s, eyeY - 2.6 * s);
      ctx.stroke();

      // Soft lower eyelid rim shadow
      ctx.strokeStyle = 'rgba(145, 94, 72, 0.25)';
      ctx.lineWidth = 0.85 * s;
      ctx.beginPath();
      ctx.moveTo(ex - 5.5 * s, eyeY + 2.5 * s - smileLift * 0.5);
      ctx.quadraticCurveTo(ex, eyeY + 4.3 * s - smileLift, ex + 5.5 * s, eyeY + 2.4 * s - smileLift * 0.5);
      ctx.stroke();
    }
  }

  // 5. Natural Tapered Eyebrows (key NMM grammar indicator!)
  ctx.save();
  ctx.fillStyle = 'rgba(42, 33, 30, 0.86)';
  for (const dir of [-1, 1] as const) {
    const innerX = dir * 6.5 * s;
    const midX = dir * 15.5 * s;
    const outerX = dir * 23.5 * s;
    let innerY = -11.5 * s;
    let midY = -14.2 * s;
    let outerY = -11.8 * s;

    if (expr === 'question') {
      innerY = -14.2 * s;
      midY = -18.2 * s;
      outerY = -14.5 * s;
    } else if (expr === 'apologetic') {
      innerY = -14.5 * s;
      midY = -12.6 * s;
      outerY = -9.5 * s;
    } else if (expr === 'earnest') {
      innerY = -9.8 * s;
      midY = -12.6 * s;
      outerY = -11.8 * s;
    } else if (expr === 'joy' || expr === 'smile') {
      innerY = -12.6 * s;
      midY = -15.4 * s;
      outerY = -12.5 * s;
    }

    ctx.beginPath();
    ctx.moveTo(innerX, innerY - 1.3 * s);
    ctx.quadraticCurveTo(midX, midY - 1.7 * s, outerX, outerY - 0.5 * s);
    ctx.quadraticCurveTo(midX, midY + 1.3 * s, innerX, innerY + 1.6 * s);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 6. Volumetric Sculpted Nose (soft shading & light bridge, zero cartoon outlines)
  ctx.save();
  // Soft shadow along right side of nasal bridge
  const noseShade = ctx.createLinearGradient(0, 1 * s, 5.5 * s, 14 * s);
  noseShade.addColorStop(0, 'rgba(155, 96, 70, 0.08)');
  noseShade.addColorStop(0.65, 'rgba(155, 96, 70, 0.24)');
  noseShade.addColorStop(1, 'rgba(155, 96, 70, 0.05)');
  ctx.fillStyle = noseShade;
  ctx.beginPath();
  ctx.moveTo(0.8 * s, 0 * s);
  ctx.quadraticCurveTo(3.8 * s, 9 * s, 5.6 * s, 14.5 * s);
  ctx.quadraticCurveTo(1.5 * s, 17.2 * s, -2.2 * s, 15.6 * s);
  ctx.quadraticCurveTo(0.8 * s, 11 * s, 0.8 * s, 0 * s);
  ctx.closePath();
  ctx.fill();

  // Subtle nasal bridge & tip highlight
  ctx.fillStyle = 'rgba(255, 246, 238, 0.48)';
  ctx.beginPath();
  ctx.ellipse(-0.8 * s, 11.5 * s, 1.8 * s, 3.6 * s, 0.08, 0, Math.PI * 2);
  ctx.fill();

  // Soft nostril shadows & base curve
  ctx.fillStyle = 'rgba(130, 74, 54, 0.34)';
  ctx.beginPath();
  ctx.ellipse(-3.2 * s, 15.2 * s, 1.5 * s, 0.85 * s, -0.25, 0, Math.PI * 2);
  ctx.ellipse(3.2 * s, 15.2 * s, 1.5 * s, 0.85 * s, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 7. Realistic Sculpted Lips (Upper Cupid's Bow + Full Lower Lip + Expressive NMM)
  ctx.save();
  const mouthY = 25.5 * s;
  if (expr === 'joy') {
    // Open radiant studio smile with soft natural teeth & shaded upper/lower lips
    ctx.fillStyle = '#B86961';
    ctx.beginPath();
    ctx.moveTo(-11.5 * s, mouthY - 0.5 * s);
    ctx.quadraticCurveTo(-4 * s, mouthY - 4.2 * s, 0, mouthY - 2.6 * s);
    ctx.quadraticCurveTo(4 * s, mouthY - 4.2 * s, 11.5 * s, mouthY - 0.5 * s);
    ctx.quadraticCurveTo(0, mouthY + 1.2 * s, -11.5 * s, mouthY - 0.5 * s);
    ctx.closePath();
    ctx.fill();

    // Soft open mouth cavity & subtle ivory teeth
    ctx.fillStyle = '#7E3C39';
    ctx.beginPath();
    ctx.moveTo(-10 * s, mouthY);
    ctx.quadraticCurveTo(0, mouthY + 10.5 * s, 10 * s, mouthY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#F7F3EE';
    ctx.beginPath();
    ctx.moveTo(-8.5 * s, mouthY + 0.3 * s);
    ctx.quadraticCurveTo(0, mouthY + 4.4 * s, 8.5 * s, mouthY + 0.3 * s);
    ctx.closePath();
    ctx.fill();

    // Lower lip fullness
    ctx.fillStyle = '#D18278';
    ctx.beginPath();
    ctx.moveTo(-10 * s, mouthY + 1.2 * s);
    ctx.quadraticCurveTo(0, mouthY + 12.2 * s, 10 * s, mouthY + 1.2 * s);
    ctx.quadraticCurveTo(0, mouthY + 8.5 * s, -10 * s, mouthY + 1.2 * s);
    ctx.closePath();
    ctx.fill();
  } else if (expr === 'question') {
    // Subtle parted lips for questioning NMM
    ctx.fillStyle = '#C4776E';
    ctx.beginPath();
    ctx.ellipse(0, mouthY + 0.5 * s, 6.2 * s, 3.8 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8B4946';
    ctx.beginPath();
    ctx.ellipse(0, mouthY + 0.8 * s, 3.2 * s, 1.8 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const cornerDy =
      expr === 'smile' || expr === 'gentle' || expr === 'nod'
        ? -2.6 * s
        : expr === 'apologetic'
          ? 2.2 * s
          : 0.2 * s;
    const widthM = expr === 'smile' ? 10.5 * s : 9.2 * s;

    // Upper lip (Cupid's bow)
    ctx.fillStyle = '#BC6F67';
    ctx.beginPath();
    ctx.moveTo(-widthM, mouthY + cornerDy);
    ctx.quadraticCurveTo(-widthM * 0.36, mouthY - 3.4 * s, 0, mouthY - 2.0 * s);
    ctx.quadraticCurveTo(widthM * 0.36, mouthY - 3.4 * s, widthM, mouthY + cornerDy);
    ctx.quadraticCurveTo(0, mouthY + 1.3 * s, -widthM, mouthY + cornerDy);
    ctx.closePath();
    ctx.fill();

    // Lower lip (fuller, warmer, with soft highlight)
    ctx.fillStyle = '#D58B80';
    ctx.beginPath();
    ctx.moveTo(-widthM * 0.92, mouthY + cornerDy + 0.3 * s);
    ctx.quadraticCurveTo(0, mouthY + 6.4 * s, widthM * 0.92, mouthY + cornerDy + 0.3 * s);
    ctx.quadraticCurveTo(0, mouthY + 1.1 * s, -widthM * 0.92, mouthY + cornerDy + 0.3 * s);
    ctx.closePath();
    ctx.fill();

    // Soft lip highlight
    ctx.fillStyle = 'rgba(255, 240, 236, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, mouthY + 2.8 * s, 3.8 * s, 1.05 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle lip parting line
    ctx.strokeStyle = 'rgba(118, 56, 52, 0.52)';
    ctx.lineWidth = 0.9 * s;
    ctx.beginPath();
    ctx.moveTo(-widthM, mouthY + cornerDy);
    ctx.quadraticCurveTo(0, mouthY + 1.3 * s, widthM, mouthY + cornerDy);
    ctx.stroke();
  }

  // Subtle shadow beneath lower lip (mentolabial crease)
  const chinShade = ctx.createRadialGradient(0, mouthY + 8.5 * s, 0.5 * s, 0, mouthY + 8.5 * s, 7.5 * s);
  chinShade.addColorStop(0, 'rgba(138, 82, 58, 0.2)');
  chinShade.addColorStop(1, 'rgba(138, 82, 58, 0)');
  ctx.fillStyle = chinShade;
  ctx.fillRect(-9 * s, mouthY + 4 * s, 18 * s, 9 * s);
  ctx.restore();

  // 8. Modern Japanese Natural 7:3 Layered Jet-Black Short Hair & Silky Crown Sheen (NMM eyebrows 100% unobstructed!)
  const hairGrad = ctx.createLinearGradient(-32 * s, -57 * s, 32 * s, -4 * s);
  hairGrad.addColorStop(0, '#262B36');
  hairGrad.addColorStop(0.45, '#151820');
  hairGrad.addColorStop(1, '#0C0E14');
  ctx.fillStyle = hairGrad;

  ctx.beginPath();
  ctx.moveTo(-36.5 * s, 1 * s);
  ctx.bezierCurveTo(-41 * s, -32 * s, -26 * s, -58 * s, 0, -58.5 * s);
  ctx.bezierCurveTo(26 * s, -58 * s, 41 * s, -32 * s, 36.5 * s, 1 * s);
  // Tapered two-block sides + effortless 7:3 natural Japanese side-swept layered fringe (stays strictly above y = -22*s for NMM!)
  ctx.quadraticCurveTo(34 * s, -12 * s, 29 * s, -22.5 * s);
  ctx.quadraticCurveTo(21 * s, -21.5 * s, 13 * s, -26 * s);
  ctx.quadraticCurveTo(9.5 * s, -32 * s, 7.5 * s, -35 * s); // airy off-center 7:3 part
  ctx.quadraticCurveTo(1 * s, -24.5 * s, -8 * s, -22.5 * s);
  ctx.quadraticCurveTo(-19 * s, -21.5 * s, -28 * s, -22.5 * s);
  ctx.quadraticCurveTo(-34 * s, -13 * s, -36.5 * s, 1 * s);
  ctx.closePath();
  ctx.fill();

  // Soft wispy layered front locks draping gently across upper forehead (kept >= 22*s above eye center -> zero eyebrow overlap!)
  ctx.fillStyle = '#11141B';
  ctx.beginPath();
  ctx.moveTo(7.5 * s, -34 * s);
  ctx.quadraticCurveTo(-2 * s, -23.5 * s, -13 * s, -22.0 * s);
  ctx.quadraticCurveTo(-4 * s, -27 * s, 4.5 * s, -35.5 * s);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(9.5 * s, -33.5 * s);
  ctx.quadraticCurveTo(17.5 * s, -23.5 * s, 25.5 * s, -22.0 * s);
  ctx.quadraticCurveTo(19.5 * s, -27 * s, 12.5 * s, -34.5 * s);
  ctx.closePath();
  ctx.fill();

  // Subtle silky crown sheen arc
  const sheen = ctx.createLinearGradient(-22 * s, -48 * s, 24 * s, -36 * s);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0)');
  sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0.13)');
  sheen.addColorStop(0.74, 'rgba(210, 224, 245, 0.06)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.strokeStyle = sheen;
  ctx.lineWidth = 3.6 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-20 * s, -40 * s);
  ctx.quadraticCurveTo(0, -50 * s, 22 * s, -39 * s);
  ctx.stroke();
}

export interface RenderSignOptions {
  width: number;
  height: number;
  sign: SignEntry;
  progress: number;
  mirror?: boolean;
  showArrows?: boolean;
  showTrail?: boolean;
  showCaption?: boolean;
  subtitleText?: string;
  badgeText?: string;
  continuousTimeSec?: number;
}

export interface RenderSignTransitionOptions {
  width: number;
  height: number;
  fromSign: SignEntry;
  fromProgress: number;
  fromSnapshot?: Avatar3DStateSnapshot;
  toSign: SignEntry;
  toProgress: number;
  transitionT: number;
  mirror?: boolean;
  showCaption?: boolean;
  subtitleText?: string;
  badgeText?: string;
  continuousTimeSec?: number;
}

/**
 * Renders a silky-smooth coarticulation bridge frame between two signs (or live snapshot -> sign)
 * so combinations NEVER teleport hands, fingers, head, or facial expressions!
 */
export function renderSignTransitionFrame(
  ctx: CanvasRenderingContext2D,
  opts: RenderSignTransitionOptions
) {
  const {
    width,
    height,
    fromSign,
    fromProgress,
    fromSnapshot,
    toSign,
    toProgress,
    transitionT,
    mirror = false,
    showCaption = false,
    subtitleText,
    badgeText,
    continuousTimeSec,
  } = opts;

  const toPose = sampleSignPose(toSign, toProgress);
  const u = clamp(transitionT, 0, 1);

  ctx.save();
  const rendered3D =
    fromSnapshot && fromSnapshot.valid
      ? renderAvatar3DTransitionFromSnapshotToCanvas(
          ctx,
          width,
          height,
          fromSnapshot,
          toSign,
          toPose,
          toProgress,
          u,
          mirror,
          continuousTimeSec
        )
      : renderAvatar3DTransitionToCanvas(
          ctx,
          width,
          height,
          fromSign,
          sampleSignPose(fromSign, fromProgress),
          fromProgress,
          toSign,
          toPose,
          toProgress,
          u,
          mirror,
          continuousTimeSec
        );

  if (!rendered3D) {
    const fromPose = sampleSignPose(fromSign, fromProgress);
    // Graceful smooth 2D fallback interpolation while 3D GLB loads
    const s = smootherstep01(u);
    const blendedSign: SignEntry = {
      ...(s < 0.5 ? fromSign : toSign),
      keyframes: [
        {
          t: 0,
          left: {
            x: lerp(fromPose.left.x, toPose.left.x, s),
            y: lerp(fromPose.left.y, toPose.left.y, s),
            rot: lerp(fromPose.left.rot, toPose.left.rot, s),
            shape: s < 0.5 ? fromPose.left.shape : toPose.left.shape,
          },
          right: {
            x: lerp(fromPose.right.x, toPose.right.x, s),
            y: lerp(fromPose.right.y, toPose.right.y, s),
            rot: lerp(fromPose.right.rot, toPose.right.rot, s),
            shape: s < 0.5 ? fromPose.right.shape : toPose.right.shape,
          },
          headTilt: lerp(fromPose.headTilt, toPose.headTilt, s),
          headNod: lerp(fromPose.headNod, toPose.headNod, s),
        },
      ],
    };
    ctx.restore();
    renderSignFrame(ctx, {
      width,
      height,
      sign: blendedSign,
      progress: 0,
      mirror,
      showArrows: false,
      showTrail: false,
      showCaption,
      subtitleText,
      badgeText,
      continuousTimeSec,
    });
    return;
  }

  if (badgeText) {
    ctx.save();
    ctx.fillStyle = 'rgba(224, 90, 71, 0.92)';
    const bw = Math.max(150, badgeText.length * 15 + 32);
    drawRoundedRect(ctx, width - bw - 20, 20, bw, 38, 19);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 16px "Noto Sans JP", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, width - bw / 2 - 20, 39);
    ctx.restore();
  }

  if (showCaption) {
    const barH = Math.max(54, height * 0.13);
    ctx.fillStyle = 'rgba(22, 29, 41, 0.9)';
    ctx.fillRect(0, height - barH, width, barH);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(barH * 0.4)}px "Noto Sans JP", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(subtitleText || (u < 0.5 ? fromSign.word : toSign.word), width / 2, height - barH / 2);
  }

  ctx.restore();
}

/**
 * Renders the studio-lit realistic human JSL instructor performing `sign`
 * at normalized time `progress` (0..1) onto any Canvas2D context.
 * Used identically across live animation, 3-step diagrams, card PNGs, and HD videos!
 */
export function renderSignFrame(ctx: CanvasRenderingContext2D, opts: RenderSignOptions) {
  const {
    width,
    height,
    sign,
    progress,
    mirror = false,
    showArrows = true,
    showTrail = true,
    showCaption = false,
    subtitleText,
    badgeText,
    continuousTimeSec,
  } = opts;
  const pose = sampleSignPose(sign, progress);

  ctx.save();

  const scale = Math.min(width * 1.12, height) / 375;
  const cx = width / 2;
  const shoulderY = height * 0.54;

  // Render high-resolution photorealistic 3D human instructor (WebGL2 PBR + 30 finger bones + 72 ARKit blendshapes)
  // Falls back seamlessly to Canvas2D studio portrait while 3D GLB preloads or if WebGL is unavailable.
  const rendered3D = renderAvatar3DToCanvas(
    ctx,
    width,
    height,
    sign,
    pose,
    progress,
    mirror,
    continuousTimeSec
  );

  if (rendered3D) {
    // Overlay sleek translucent arrows on top of the 3D render (respecting mirror)
    if (showArrows) {
      ctx.save();
      if (mirror) {
        ctx.translate(width, 0);
        ctx.scale(-1, 1);
      }
      drawMotionArrow(ctx, sign.motionArrow, cx, shoulderY + 26 * scale, scale * 0.92, progress);
      ctx.restore();
    }
  } else {
    // Clean photographic studio cyclorama backdrop with soft directional key-light vignette
    const bgGrad = ctx.createRadialGradient(
      width * 0.46,
      height * 0.38,
      Math.min(width, height) * 0.06,
      width * 0.5,
      height * 0.52,
      Math.max(width, height) * 0.72
    );
    bgGrad.addColorStop(0, '#FAF8F4');
    bgGrad.addColorStop(0.58, '#EEEAE2');
    bgGrad.addColorStop(1, '#DDD8CE');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    if (mirror) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }

    // Subtle hand trajectory ribbon behind hands
    if (showTrail && progress > 0.04) {
      const steps = 10;
      ctx.save();
      ctx.lineCap = 'round';
      for (const side of ['left', 'right'] as const) {
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const pt = Math.max(0, progress - ((steps - i) / steps) * 0.34);
          const p = sampleSignPose(sign, pt)[side];
          const px = cx + p.x * 138 * scale;
          const py = shoulderY + p.y * 124 * scale;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle =
          side === 'right' ? 'rgba(224, 90, 71, 0.2)' : 'rgba(42, 140, 130, 0.18)';
        ctx.lineWidth = 8.5 * scale;
        ctx.stroke();
      }
      ctx.restore();
    }

  // Refined matte charcoal-graphite tailored blazer over crisp off-white ribbed crew-neck tee (exact z-order!)
  const torsoGrad = ctx.createLinearGradient(cx - 100 * scale, shoulderY - 12 * scale, cx + 102 * scale, height);
  torsoGrad.addColorStop(0, '#323743');
  torsoGrad.addColorStop(0.36, '#242832');
  torsoGrad.addColorStop(0.76, '#1B1E26');
  torsoGrad.addColorStop(1, '#14171E');

  ctx.fillStyle = torsoGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 76 * scale, height + 10);
  ctx.bezierCurveTo(
    cx - 78 * scale, shoulderY + 72 * scale,
    cx - 93 * scale, shoulderY + 26 * scale,
    cx - 87 * scale, shoulderY + 4 * scale
  );
  // Naturally draped structured blazer shoulder line into stand collar base
  ctx.bezierCurveTo(
    cx - 80 * scale, shoulderY - 8 * scale,
    cx - 52 * scale, shoulderY - 14 * scale,
    cx - 24 * scale, shoulderY - 20 * scale
  );
  ctx.lineTo(cx + 24 * scale, shoulderY - 20 * scale);
  ctx.bezierCurveTo(
    cx + 52 * scale, shoulderY - 14 * scale,
    cx + 80 * scale, shoulderY - 8 * scale,
    cx + 87 * scale, shoulderY + 4 * scale
  );
  ctx.bezierCurveTo(
    cx + 93 * scale, shoulderY + 26 * scale,
    cx + 78 * scale, shoulderY + 72 * scale,
    cx + 76 * scale, height + 10
  );
  ctx.closePath();
  ctx.fill();

  // Raised tailored blazer stand-collar behind neck (visible framing the neck sides!)
  ctx.fillStyle = '#1E222B';
  ctx.beginPath();
  ctx.moveTo(cx - 25 * scale, shoulderY - 18 * scale);
  ctx.quadraticCurveTo(cx - 22 * scale, shoulderY - 29 * scale, cx - 15 * scale, shoulderY - 31 * scale);
  ctx.lineTo(cx + 15 * scale, shoulderY - 31 * scale);
  ctx.quadraticCurveTo(cx + 22 * scale, shoulderY - 29 * scale, cx + 25 * scale, shoulderY - 18 * scale);
  ctx.closePath();
  ctx.fill();

  // Subtle fabric shoulder highlight & clean tailored side darts
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 2.0 * scale;
  ctx.beginPath();
  ctx.moveTo(cx - 81 * scale, shoulderY + 3 * scale);
  ctx.quadraticCurveTo(cx - 52 * scale, shoulderY - 11 * scale, cx - 23 * scale, shoulderY - 18 * scale);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(10, 12, 18, 0.24)';
  ctx.lineWidth = 1.6 * scale;
  ctx.beginPath();
  ctx.moveTo(cx - 64 * scale, shoulderY + 34 * scale);
  ctx.quadraticCurveTo(cx - 60 * scale, shoulderY + 90 * scale, cx - 64 * scale, height);
  ctx.moveTo(cx + 64 * scale, shoulderY + 34 * scale);
  ctx.quadraticCurveTo(cx + 60 * scale, shoulderY + 90 * scale, cx + 64 * scale, height);
  ctx.stroke();

  // Crisp studio off-white combed-cotton inner crew-neck T-shirt (higher V-stance for dark hand-contrast!)
  const vBottomY = shoulderY + 56 * scale;
  const teeGrad = ctx.createLinearGradient(cx - 21 * scale, shoulderY - 16 * scale, cx + 21 * scale, vBottomY);
  teeGrad.addColorStop(0, '#F1F3F6');
  teeGrad.addColorStop(0.65, '#E7EAEF');
  teeGrad.addColorStop(1, '#D8DDE6');
  ctx.fillStyle = teeGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 21.5 * scale, shoulderY - 17 * scale);
  ctx.lineTo(cx + 21.5 * scale, shoulderY - 17 * scale);
  ctx.lineTo(cx, vBottomY + 1 * scale);
  ctx.closePath();
  ctx.fill();

  // Anatomical neck drawn cleanly BEHIND blazer lapels & ABOVE back collar, with clipped cast chin shadow
  const neckPath = () => {
    ctx.beginPath();
    ctx.moveTo(cx - 14.5 * scale, shoulderY - 42 * scale);
    ctx.lineTo(cx + 14.5 * scale, shoulderY - 42 * scale);
    ctx.quadraticCurveTo(cx + 16.0 * scale, shoulderY - 24 * scale, cx + 19.5 * scale, shoulderY - 15 * scale);
    ctx.quadraticCurveTo(cx, shoulderY - 6.5 * scale, cx - 19.5 * scale, shoulderY - 15 * scale);
    ctx.quadraticCurveTo(cx - 16.0 * scale, shoulderY - 24 * scale, cx - 14.5 * scale, shoulderY - 42 * scale);
    ctx.closePath();
  };
  const neckGrad = ctx.createLinearGradient(cx - 16 * scale, shoulderY - 40 * scale, cx + 16 * scale, shoulderY - 10 * scale);
  neckGrad.addColorStop(0, '#ECC1A3');
  neckGrad.addColorStop(0.55, '#E1B090');
  neckGrad.addColorStop(1, '#C58D6E');
  neckPath();
  ctx.fillStyle = neckGrad;
  ctx.fill();

  ctx.save();
  neckPath();
  ctx.clip();
  const chinShadow = ctx.createRadialGradient(cx, shoulderY - 42 * scale, 4 * scale, cx, shoulderY - 34 * scale, 21 * scale);
  chinShadow.addColorStop(0, 'rgba(104, 56, 38, 0.38)');
  chinShadow.addColorStop(1, 'rgba(104, 56, 38, 0)');
  ctx.fillStyle = chinShadow;
  ctx.fillRect(cx - 20 * scale, shoulderY - 44 * scale, 40 * scale, 26 * scale);
  ctx.restore();

  // Ribbed off-white crew-neck collar hugging the anatomical neck base cleanly (ZERO gap!)
  ctx.strokeStyle = '#F5F7FA';
  ctx.lineWidth = 3.4 * scale;
  ctx.beginPath();
  ctx.ellipse(cx, shoulderY - 16.5 * scale, 20.5 * scale, 8.6 * scale, 0, 0.08 * Math.PI, 0.92 * Math.PI);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(155, 166, 182, 0.55)';
  ctx.lineWidth = 1.0 * scale;
  ctx.beginPath();
  ctx.ellipse(cx, shoulderY - 14.5 * scale, 21.0 * scale, 9.6 * scale, 0, 0.10 * Math.PI, 0.90 * Math.PI);
  ctx.stroke();

  // Bespoke 2D stand-collar-to-notched-lapels drawn cleanly ON TOP of neck sides & white tee!
  for (const dir of [-1, 1] as const) {
    // Soft lapel drop shadow on chest
    ctx.fillStyle = 'rgba(8, 10, 16, 0.32)';
    ctx.beginPath();
    ctx.moveTo(cx + dir * 21 * scale, shoulderY - 26 * scale);
    ctx.lineTo(cx + dir * 39 * scale, shoulderY + 4 * scale);
    ctx.lineTo(cx + dir * 32 * scale, shoulderY + 8 * scale);
    ctx.lineTo(cx + dir * 43 * scale, shoulderY + 16 * scale);
    ctx.lineTo(cx + dir * 2 * scale, vBottomY + 2 * scale);
    ctx.lineTo(cx, vBottomY);
    ctx.closePath();
    ctx.fill();

    // Matte charcoal-slate tailored lapel face
    const lapGrad = ctx.createLinearGradient(cx, shoulderY - 24 * scale, cx + dir * 40 * scale, vBottomY);
    lapGrad.addColorStop(0, '#3A404E');
    lapGrad.addColorStop(0.55, '#2A2F3B');
    lapGrad.addColorStop(1, '#20242E');
    ctx.fillStyle = lapGrad;
    ctx.beginPath();
    ctx.moveTo(cx + dir * 18.5 * scale, shoulderY - 27 * scale);
    ctx.lineTo(cx + dir * 25.5 * scale, shoulderY - 19 * scale);
    ctx.lineTo(cx + dir * 37 * scale, shoulderY + 2 * scale);
    ctx.lineTo(cx + dir * 30 * scale, shoulderY + 6.5 * scale);
    ctx.lineTo(cx + dir * 40.5 * scale, shoulderY + 14.5 * scale);
    ctx.lineTo(cx, vBottomY + 1 * scale);
    ctx.closePath();
    ctx.fill();

    // Crisp subtle lapel roll highlight along inner fold
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
    ctx.lineWidth = 1.1 * scale;
    ctx.beginPath();
    ctx.moveTo(cx + dir * 19 * scale, shoulderY - 24 * scale);
    ctx.lineTo(cx, vBottomY);
    ctx.stroke();
  }

  // Single-breasted center seam, tailored breast welt pocket & 2 matte dark horn buttons
  ctx.strokeStyle = 'rgba(8, 10, 16, 0.45)';
  ctx.lineWidth = 1.5 * scale;
  ctx.beginPath();
  ctx.moveTo(cx, vBottomY);
  ctx.lineTo(cx, height + 4);
  ctx.stroke();

  // Breast welt pocket (viewer-right chest = avatar left chest)
  ctx.fillStyle = '#313744';
  ctx.strokeStyle = 'rgba(8, 10, 16, 0.40)';
  ctx.lineWidth = 1.0 * scale;
  ctx.beginPath();
  ctx.moveTo(cx + 32 * scale, shoulderY + 28 * scale);
  ctx.lineTo(cx + 57 * scale, shoulderY + 25 * scale);
  ctx.lineTo(cx + 57 * scale, shoulderY + 30 * scale);
  ctx.lineTo(cx + 32 * scale, shoulderY + 33 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Two refined matte charcoal horn buttons
  for (const by of [vBottomY + 5 * scale, vBottomY + 42 * scale]) {
    ctx.fillStyle = '#161921';
    ctx.beginPath();
    ctx.arc(cx + 1.5 * scale, by, 3.6 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 0.8 * scale;
    ctx.stroke();
  }
  ctx.restore();

  // Head
  ctx.save();
  const headY = shoulderY - 82 * scale + pose.headNod * 11 * scale;
  ctx.translate(cx, headY);
  ctx.rotate((pose.headTilt * Math.PI) / 180);
  drawRealisticHead(ctx, scale, sign.expression, progress);
  ctx.restore();

  // Anatomical 2-Bone IK Arms (Shoulder -> Natural Lower Elbow -> Ribbed Cuff -> Wrist -> Hand Base)
  const leftHandX = cx + pose.left.x * 136 * scale;
  const leftHandY = shoulderY + pose.left.y * 122 * scale;
  const rightHandX = cx + pose.right.x * 136 * scale;
  const rightHandY = shoulderY + pose.right.y * 122 * scale;

  const computeWristAnchor = (hx: number, hy: number, rotDeg: number, shape: HandShapeType, isLeft: boolean) => {
    const rad = (rotDeg * Math.PI) / 180;
    // Flat horizontal hand connects at the outer side edge; vertical hands connect at bottom wrist base
    const localX = shape === 'flat' ? (isLeft ? -22 * scale : 22 * scale) : 0;
    const localY = shape === 'flat' ? 2 * scale : 15 * scale;
    return {
      wx: hx + localX * Math.cos(rad) - localY * Math.sin(rad),
      wy: hy + localX * Math.sin(rad) + localY * Math.cos(rad),
    };
  };

  const drawIkArm = (
    sx: number,
    sy: number,
    hx: number,
    hy: number,
    rotDeg: number,
    shape: HandShapeType,
    sideSign: -1 | 1
  ) => {
    const { wx, wy } = computeWristAnchor(hx, hy, rotDeg, shape, sideSign === -1);
    const upperLen = 80 * scale;
    const foreLen = 74 * scale;
    const { ex, ey } = solveTwoBoneIK(sx, sy, wx, wy, upperLen, foreLen, sideSign);

    // Upper arm blended seamlessly into tailored charcoal jacket shoulder, forearm casting subtle 3D depth shadow
    ctx.save();
    drawTaperedLimb(ctx, sx, sy, 16.8 * scale, ex, ey, 13.2 * scale, '#323743', '#242832', '#161920');
    ctx.shadowColor = 'rgba(10, 14, 22, 0.26)';
    ctx.shadowBlur = 8 * scale;
    ctx.shadowOffsetY = 3 * scale;
    drawTaperedLimb(ctx, ex, ey, 13.0 * scale, wx, wy, 9.6 * scale, '#373D4A', '#252A34', '#171A22');
    ctx.restore();

    // Clean tailored jacket sleeve cuff & smooth anatomical wrist bridge into palm base
    const dx = wx - ex;
    const dy = wy - ey;
    const dLen = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / dLen;
    const uy = dy / dLen;
    const cuffX = wx - ux * 7.5 * scale;
    const cuffY = wy - uy * 7.5 * scale;
    ctx.save();
    ctx.translate(cuffX, cuffY);
    ctx.rotate(Math.atan2(uy, ux));
    ctx.fillStyle = '#181B23';
    drawRoundedRect(ctx, -3.5 * scale, -9.8 * scale, 6.5 * scale, 19.6 * scale, 3 * scale);
    ctx.fill();
    ctx.fillStyle = '#E6B99B';
    drawRoundedRect(ctx, 2.2 * scale, -6.0 * scale, 8.5 * scale, 12.0 * scale, 3.2 * scale);
    ctx.fill();
    ctx.restore();
  };

  drawIkArm(cx - 76 * scale, shoulderY + 18 * scale, leftHandX, leftHandY, pose.left.rot, pose.left.shape, -1);
  drawIkArm(cx + 76 * scale, shoulderY + 18 * scale, rightHandX, rightHandY, pose.right.rot, pose.right.shape, 1);

  drawRealisticHand(ctx, leftHandX, leftHandY, pose.left.rot, pose.left.shape, true, scale * 0.94);
  drawRealisticHand(ctx, rightHandX, rightHandY, pose.right.rot, pose.right.shape, false, scale * 0.94);

  if (showArrows) {
    drawMotionArrow(ctx, sign.motionArrow, cx, shoulderY + 26 * scale, scale, progress);
  }

  ctx.restore();
  }

  // Optional corner badge (e.g. "0.6x スロー再生")
  if (badgeText) {
    ctx.save();
    ctx.fillStyle = 'rgba(224, 90, 71, 0.92)';
    const bw = Math.max(150, badgeText.length * 15 + 32);
    drawRoundedRect(ctx, width - bw - 20, 20, bw, 38, 19);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 16px "Noto Sans JP", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, width - bw / 2 - 20, 39);
    ctx.restore();
  }

  // Subtitle bar
  if (showCaption) {
    const barH = Math.max(54, height * 0.13);
    ctx.fillStyle = 'rgba(22, 29, 41, 0.9)';
    ctx.fillRect(0, height - barH, width, barH);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(barH * 0.4)}px "Noto Sans JP", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(subtitleText || sign.word, width / 2, height - barH / 2);
  }

  ctx.restore();
}

/**
 * Renders an inline 3-step illustrated diagram (①構え -> ②動き -> ③仕上げ)
 * directly onto a Canvas2D context using the EXACT SAME realistic human renderer
 * so「アニメ」and「図解」maintain 100% unified art style across all 7,000 words!
 */
export function renderSignDiagramCanvas(
  ctx: CanvasRenderingContext2D,
  opts: {
    width: number;
    height: number;
    sign: SignEntry;
    mirror?: boolean;
    showArrows?: boolean;
  }
) {
  const { width, height, sign, mirror = false, showArrows = true } = opts;

  ctx.save();
  ctx.fillStyle = '#F2F4F8';
  ctx.fillRect(0, 0, width, height);

  const topPad = Math.round(height * 0.14);
  const bottomBarH = Math.round(height * 0.19);
  const sidePad = 14;
  const gap = 10;
  const panelW = Math.floor((width - sidePad * 2 - gap * 2) / 3);
  const panelH = Math.max(120, height - topPad - bottomBarH - 12);

  const steps = [
    { num: '① 構え', progress: 0.06, arrow: false, trail: false },
    { num: '② 動き', progress: 0.5, arrow: showArrows, trail: true },
    { num: '③ 仕上げ', progress: 0.94, arrow: false, trail: true },
  ];

  const off = document.createElement('canvas');
  off.width = panelW * 2;
  off.height = panelH * 2;
  const offCtx = off.getContext('2d');

  try {
    steps.forEach((st, idx) => {
      const px = sidePad + idx * (panelW + gap);
      const py = topPad;
      if (offCtx) {
        renderSignFrame(offCtx, {
          width: off.width,
          height: off.height,
          sign,
          progress: st.progress,
          mirror,
          showArrows: st.arrow,
          showTrail: st.trail,
          showCaption: false,
        });
        ctx.save();
        drawRoundedRect(ctx, px, py, panelW, panelH, 12);
        ctx.clip();
        ctx.drawImage(off, px, py, panelW, panelH);
        ctx.restore();

        ctx.strokeStyle = idx === 1 ? '#E05A47' : '#CFD6E0';
        ctx.lineWidth = idx === 1 ? 2.2 : 1.2;
        drawRoundedRect(ctx, px, py, panelW, panelH, 12);
        ctx.stroke();

        // Step pill
        ctx.fillStyle = idx === 1 ? '#E05A47' : 'rgba(27, 34, 48, 0.85)';
        drawRoundedRect(ctx, px + 8, py + 8, 68, 22, 11);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 11px "Noto Sans JP", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(st.num, px + 42, py + 19);
      }
    });
  } finally {
    // Release offscreen backing store immediately
    off.width = 0;
    off.height = 0;
  }

  // Compact bottom guide bar
  const footY = topPad + panelH + 8;
  const footW = width - sidePad * 2;
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#DCE2EB';
  ctx.lineWidth = 1.2;
  drawRoundedRect(ctx, sidePad, footY, footW, bottomBarH - 6, 10);
  ctx.fill();
  ctx.stroke();

  const clipText = (txt: string, maxChars: number) =>
    txt.length > maxChars ? `${txt.slice(0, maxChars - 1)}…` : txt;
  const maxTextW = Math.max(80, footW - 24);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1B2230';
  ctx.font = '700 12px "Noto Sans JP", sans-serif';
  ctx.fillText(clipText(`手形：${sign.handshapeTip}`, 38), sidePad + 12, footY + (bottomBarH - 6) * 0.34, maxTextW);
  ctx.fillStyle = '#4A5568';
  ctx.font = '500 11px "Noto Sans JP", sans-serif';
  ctx.fillText(clipText(`動き：${sign.motionTip} ／ 表情：${sign.nmmTip}`, 46), sidePad + 12, footY + (bottomBarH - 6) * 0.72, maxTextW);

  ctx.restore();
}

/**
 * Generates a high-resolution single square PNG card (960x960).
 */
export function exportSignCardPng(
  sign: SignEntry,
  opts?: { mirror?: boolean; showArrows?: boolean }
): string {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 960;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    renderSignFrame(ctx, {
      width: 960,
      height: 960,
      sign,
      progress: 0.48,
      mirror: opts?.mirror ?? false,
      showArrows: opts?.showArrows ?? true,
      showTrail: true,
      showCaption: true,
      subtitleText: sign.word,
    });
    return canvas.toDataURL('image/png');
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Generates a publication-grade 3-Step Illustrated JSL Storyboard Poster PNG (1500x880)
 * using the unified realistic human renderer. 100% API-free!
 */
export function exportSignStoryboardPng(
  sign: SignEntry,
  opts?: { mirror?: boolean; showArrows?: boolean }
): string {
  const W = 1500;
  const H = 880;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const panelCanvas = document.createElement('canvas');
  const mirror = opts?.mirror ?? false;
  const showArrows = opts?.showArrows ?? true;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    ctx.fillStyle = '#F3F5F9';
    ctx.fillRect(0, 0, W, H);

    // Header band
    ctx.fillStyle = '#1B2230';
    ctx.fillRect(0, 0, W, 118);

    ctx.fillStyle = '#E05A47';
    drawRoundedRect(ctx, 42, 32, 16, 54, 8);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 42px "Noto Sans JP", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${sign.word}`, 74, 52);

    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = '500 22px "Noto Sans JP", sans-serif';
    ctx.fillText('てわことば 日本手話 3ステップ図解', 76, 92);

    const steps = [
      { label: 'STEP 1  構え', progress: 0.05 },
      { label: 'STEP 2  動き（ポイント）', progress: 0.5 },
      { label: 'STEP 3  仕上げ・表情', progress: 0.94 },
    ];

    const panelW = 446;
    const panelH = 446;
    const gap = 36;
    const startX = (W - (panelW * 3 + gap * 2)) / 2;
    const startY = 154;

    panelCanvas.width = panelW;
    panelCanvas.height = panelH;
    const pCtx = panelCanvas.getContext('2d');

    steps.forEach((step, idx) => {
      const px = startX + idx * (panelW + gap);
      if (pCtx) {
        renderSignFrame(pCtx, {
          width: panelW,
          height: panelH,
          sign,
          progress: step.progress,
          mirror,
          showArrows: showArrows && idx === 1,
          showTrail: idx >= 1,
          showCaption: false,
        });
        ctx.save();
        drawRoundedRect(ctx, px, startY, panelW, panelH, 20);
        ctx.clip();
        ctx.drawImage(panelCanvas, px, startY);
        ctx.restore();

        ctx.strokeStyle = idx === 1 ? '#E05A47' : '#CFD6E0';
        ctx.lineWidth = idx === 1 ? 4 : 2;
        drawRoundedRect(ctx, px, startY, panelW, panelH, 20);
        ctx.stroke();

        ctx.fillStyle = idx === 1 ? '#E05A47' : '#1B2230';
        drawRoundedRect(ctx, px + 16, startY + 16, 220, 36, 18);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 17px "Noto Sans JP", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(step.label, px + 126, startY + 34);
        ctx.textAlign = 'left';
      }
    });

    const footY = 636;
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#D8E0EA';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, startX, footY, panelW * 3 + gap * 2, 206, 20);
    ctx.fill();
    ctx.stroke();

    const tips = [
      { tag: '手の形', text: sign.handshapeTip, color: '#3B4D73' },
      { tag: '動かし方', text: sign.motionTip, color: '#E05A47' },
      { tag: '表情(NMM)', text: sign.nmmTip, color: '#2A8C82' },
    ];

    tips.forEach((tip, i) => {
      const ty = footY + 42 + i * 56;
      ctx.fillStyle = tip.color;
      drawRoundedRect(ctx, startX + 26, ty - 16, 126, 32, 10);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 16px "Noto Sans JP", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tip.tag, startX + 89, ty);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#1B2230';
      ctx.font = '500 20px "Noto Sans JP", sans-serif';
      const clipped = tip.text.length > 56 ? `${tip.text.slice(0, 56)}…` : tip.text;
      ctx.fillText(clipped, startX + 170, ty);
    });

    return canvas.toDataURL('image/png');
  } finally {
    panelCanvas.width = 0;
    panelCanvas.height = 0;
    canvas.width = 0;
    canvas.height = 0;
  }
}

export interface StudioVideoOptions {
  width?: number;
  height?: number;
  fps?: number;
  includeIntro?: boolean;
  includeSlowReplay?: boolean;
  includeAudioCues?: boolean;
  titlePhrase?: string;
}

/**
 * Generates an HD (720p/1080p) instructional sign language video with intro title slate,
 * motion trails, optional slow-motion practice replay, and synthesized WebAudio pacing cues.
 * Runs 100% locally in-browser with ZERO API key!
 */
export async function generateSignWebMVideo(
  signs: SignEntry[],
  options?: StudioVideoOptions
): Promise<{ blob: Blob; url: string; mimeType: string; ext: 'mp4' | 'webm' }> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('お使いのブラウザは動画生成（MediaRecorder）に対応していません。');
  }
  const width = options?.width ?? 1280;
  const height = options?.height ?? 720;
  const fps = options?.fps ?? 30;
  const includeIntro = options?.includeIntro ?? true;
  const includeSlowReplay = options?.includeSlowReplay ?? false;
  const includeAudioCues = options?.includeAudioCues ?? true;

  // Ensure 3D photorealistic avatar is preloaded before recording starts (prevents mid-video 2D->3D jump)
  await preloadAvatar3D();

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.width = 0;
    canvas.height = 0;
    throw new Error('Canvasコンテキストの初期化に失敗しました。');
  }

  const videoStream = canvas.captureStream(fps);
  let audioCtx: AudioContext | null = null;
  let playChime: (freq?: number) => void = () => {};
  const combinedStream = new MediaStream([...videoStream.getVideoTracks()]);
  let hasAudioTrack = false;

  if (includeAudioCues && typeof AudioContext !== 'undefined') {
    try {
      audioCtx = new AudioContext();
      const dest = audioCtx.createMediaStreamDestination();
      dest.stream.getAudioTracks().forEach((t) => {
        combinedStream.addTrack(t);
        hasAudioTrack = true;
      });
      playChime = (freq = 587.33) => {
        if (!audioCtx) return;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.001, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.09, audioCtx.currentTime + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.28);
        osc.connect(gain);
        gain.connect(dest);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.3);
      };
    } catch {
      // Proceed video-only if audio context is restricted
    }
  }

  // Use spec-compliant H.264 Level 4.0 (avc1.640028 / 42E028) for 1080p and Level 3.1 (avc1.42E01F) for 720p,
  // matching audio codecs strictly to whether an audio track exists in combinedStream!
  const h264Profile = width >= 1920 ? 'avc1.640028' : 'avc1.42E01F';
  const h264Fallback = width >= 1920 ? 'avc1.42E028' : 'avc1.64001F';
  const candidateMimes = hasAudioTrack
    ? [
        { mime: `video/mp4;codecs=${h264Profile},mp4a.40.2`, ext: 'mp4' as const },
        { mime: `video/mp4;codecs=${h264Fallback},mp4a.40.2`, ext: 'mp4' as const },
        { mime: 'video/mp4', ext: 'mp4' as const },
        { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' as const },
        { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' as const },
        { mime: 'video/webm', ext: 'webm' as const },
      ]
    : [
        { mime: `video/mp4;codecs=${h264Profile}`, ext: 'mp4' as const },
        { mime: `video/mp4;codecs=${h264Fallback}`, ext: 'mp4' as const },
        { mime: 'video/mp4', ext: 'mp4' as const },
        { mime: 'video/webm;codecs=vp9', ext: 'webm' as const },
        { mime: 'video/webm;codecs=vp8', ext: 'webm' as const },
        { mime: 'video/webm', ext: 'webm' as const },
      ];
  const chosen = candidateMimes.find((c) => MediaRecorder.isTypeSupported(c.mime)) || {
    mime: 'video/webm',
    ext: 'webm' as const,
  };

  const recorder = new MediaRecorder(combinedStream, {
    mimeType: chosen.mime,
    videoBitsPerSecond: width >= 1920 ? 6_000_000 : width >= 1280 ? 3_800_000 : 2_200_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const cleanupStreams = () => {
    audioCtx?.close().catch(() => {});
    combinedStream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // ignore
      }
    });
    canvas.width = 0;
    canvas.height = 0;
  };

  const donePromise = new Promise<{ blob: Blob; url: string; mimeType: string; ext: 'mp4' | 'webm' }>(
    (resolve, reject) => {
      recorder.onstop = () => {
        cleanupStreams();
        const blob = new Blob(chunks, { type: chosen.mime });
        const url = URL.createObjectURL(blob);
        resolve({ blob, url, mimeType: chosen.mime, ext: chosen.ext });
      };
      recorder.onerror = () => {
        cleanupStreams();
        reject(new Error('動画エンコード中にエラーが発生しました。'));
      };
    }
  );

  const waitNextFrame = (frameStart: number, targetMs: number) => {
    const remaining = Math.max(4, Math.round(targetMs - (performance.now() - frameStart)));
    return new Promise((r) => setTimeout(r, remaining));
  };

  activeVideoExports += 1;
  try {
    recorder.start();
    const frameMs = 1000 / fps;

    if (includeIntro) {
      playChime(523.25);
      const introFrames = Math.round(fps * 0.9);
      const title = options?.titlePhrase || signs.map((s) => s.word).join(' ・ ');
      for (let f = 0; f < introFrames; f++) {
        const t0 = performance.now();
        const alpha = Math.min(1, f / (fps * 0.25));
        ctx.fillStyle = '#1B2230';
        ctx.fillRect(0, 0, width, height);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#E05A47';
        ctx.font = `700 ${Math.round(height * 0.04)}px "Noto Sans JP", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('てわことば  日本手話お手本動画', width / 2, height * 0.4);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${Math.round(height * 0.075)}px "Noto Sans JP", sans-serif`;
        ctx.fillText(title, width / 2, height * 0.54);
        ctx.restore();
        await waitNextFrame(t0, frameMs);
      }
    }

    const passes: Array<{ speed: number; badge?: string }> = [{ speed: 1.0, badge: '通常速度 1.0x' }];
    if (includeSlowReplay) {
      passes.push({ speed: 0.6, badge: '練習スロー 0.6x' });
    }

    let videoTimeSec = 0;
    let prevPlayedSign: SignEntry | null = null;
    let prevPlayedBadge: string | undefined;
    let prevPlayedSubtitle = '';
    for (const pass of passes) {
      for (let sIdx = 0; sIdx < signs.length; sIdx++) {
        const sign = signs[sIdx];
        const curSubtitle = `${sIdx + 1}/${signs.length}  ${sign.word}`;
        // Smooth 320ms coarticulation transition between consecutive signs (zero teleport in HD videos!)
        if (prevPlayedSign) {
          const transFrames = Math.max(6, Math.round((0.32 / pass.speed) * fps));
          for (let tf = 1; tf < transFrames; tf++) {
            const t0 = performance.now();
            videoTimeSec += 1 / fps;
            const u = tf / transFrames;
            renderSignTransitionFrame(ctx, {
              width,
              height,
              fromSign: prevPlayedSign,
              fromProgress: 1,
              toSign: sign,
              toProgress: 0,
              transitionT: u,
              showCaption: true,
              badgeText: u < 0.5 ? prevPlayedBadge : pass.badge,
              subtitleText: u < 0.5 ? prevPlayedSubtitle : curSubtitle,
              continuousTimeSec: videoTimeSec,
            });
            await waitNextFrame(t0, frameMs);
          }
        }
        playChime(pass.speed < 1 ? 493.88 : 659.25);
        const duration = Math.max(950, sign.durationMs / pass.speed);
        const totalFrames = Math.ceil((duration / 1000) * fps);
        for (let f = 0; f <= totalFrames; f++) {
          const t0 = performance.now();
          videoTimeSec += 1 / fps;
          renderSignFrame(ctx, {
            width,
            height,
            sign,
            progress: f / totalFrames,
            showArrows: true,
            showTrail: true,
            showCaption: true,
            badgeText: pass.badge,
            subtitleText: curSubtitle,
            continuousTimeSec: videoTimeSec,
          });
          await waitNextFrame(t0, frameMs);
        }
        prevPlayedSign = sign;
        prevPlayedBadge = pass.badge;
        prevPlayedSubtitle = curSubtitle;
      }
    }

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    return await donePromise;
  } catch (err) {
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    cleanupStreams();
    throw err;
  } finally {
    activeVideoExports = Math.max(0, activeVideoExports - 1);
  }
}
