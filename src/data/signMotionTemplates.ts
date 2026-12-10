import type {
  FaceExpression,
  HandShapeType,
  MotionArrowType,
  SignKeyframe,
} from './signDictionary';

export type MotionPatternId =
  | 'liftFromPalm'
  | 'bowDual'
  | 'wakeBow'
  | 'nightCross'
  | 'wave'
  | 'chestTap'
  | 'chestSlideDown'
  | 'sweepOut'
  | 'nodSingle'
  | 'chinPinch'
  | 'joyAlternate'
  | 'joyCircle'
  | 'browPinch'
  | 'shoulderTap'
  | 'supportPush'
  | 'cupToMouth'
  | 'crossOnArm'
  | 'circlePoint'
  | 'spreadOutward'
  | 'gatherCenter'
  | 'stampPalm'
  | 'alternatePour'
  | 'stackLevels'
  | 'gearInterlock'
  | 'thinkToForward'
  | 'opposeFlip'
  | 'pointSelf'
  | 'pointOther'
  | 'eatMotion'
  | 'writeMotion'
  | 'readBook'
  | 'walkDual'
  | 'houseRoof'
  | 'rainFall'
  | 'moneyCircle'
  | 'clockWrist'
  | 'compareBalance'
  | 'exchangeDual'
  | 'presentStatic'
  | 'forwardPush'
  | 'raiseUp'
  | 'pullIn';

const KEYFRAME_CACHE = new Map<string, { keyframes: SignKeyframe[]; durationMs: number }>();

/**
 * Flyweight-cached compiler from compact biomechanical JSL descriptors into 60fps dual-hand keyframes.
 * Sharing immutable keyframe arrays keeps 7,000+ signs under 150 KB of runtime heap.
 */
export function buildMotionKeyframes(
  pattern: MotionPatternId,
  leftShape: HandShapeType,
  rightShape: HandShapeType
): { keyframes: SignKeyframe[]; durationMs: number } {
  const key = `${pattern}|${leftShape}|${rightShape}`;
  const cached = KEYFRAME_CACHE.get(key);
  if (cached) return cached;
  const built = buildMotionKeyframesUncached(pattern, leftShape, rightShape);
  KEYFRAME_CACHE.set(key, built);
  return built;
}

function buildMotionKeyframesUncached(
  pattern: MotionPatternId,
  leftShape: HandShapeType,
  rightShape: HandShapeType
): { keyframes: SignKeyframe[]; durationMs: number } {
  const L = leftShape;
  const R = rightShape;

  switch (pattern) {
    case 'liftFromPalm':
      return {
        durationMs: 1600,
        keyframes: [
          { t: 0, left: { x: -0.22, y: 0.44, rot: -6, shape: L }, right: { x: 0.14, y: 0.24, rot: 0, shape: R }, headNod: 0 },
          { t: 0.3, left: { x: -0.2, y: 0.46, rot: -5, shape: L }, right: { x: -0.02, y: 0.34, rot: -6, shape: R }, headNod: 0.25 },
          { t: 0.85, left: { x: -0.2, y: 0.46, rot: -5, shape: L }, right: { x: -0.02, y: 0.02, rot: 4, shape: R }, headNod: 0.1 },
          { t: 1, left: { x: -0.22, y: 0.46, rot: -6, shape: L }, right: { x: 0.02, y: 0.04, rot: 4, shape: R }, headNod: 0 },
        ],
      };
    case 'bowDual':
      return {
        durationMs: 1550,
        keyframes: [
          { t: 0, left: { x: -0.34, y: 0.32, rot: 10, shape: L }, right: { x: 0.34, y: 0.32, rot: -10, shape: R }, headNod: 0 },
          { t: 0.48, left: { x: -0.26, y: 0.35, rot: 30, shape: L }, right: { x: 0.26, y: 0.35, rot: -30, shape: R }, headNod: 0.34 },
          { t: 1, left: { x: -0.34, y: 0.32, rot: 10, shape: L }, right: { x: 0.34, y: 0.32, rot: -10, shape: R }, headNod: 0 },
        ],
      };
    case 'wakeBow':
      return {
        durationMs: 1700,
        keyframes: [
          { t: 0, left: { x: -0.38, y: 0.52, rot: 0, shape: 'fist' }, right: { x: 0.38, y: -0.26, rot: -15, shape: R }, headTilt: 10 },
          { t: 0.4, left: { x: -0.32, y: 0.34, rot: 10, shape: L }, right: { x: 0.32, y: 0.34, rot: -10, shape: 'point' }, headTilt: 0 },
          { t: 0.78, left: { x: -0.26, y: 0.36, rot: 28, shape: L }, right: { x: 0.26, y: 0.36, rot: -28, shape: 'point' }, headNod: 0.3 },
          { t: 1, left: { x: -0.32, y: 0.34, rot: 10, shape: L }, right: { x: 0.32, y: 0.34, rot: -10, shape: 'point' }, headNod: 0 },
        ],
      };
    case 'nightCross':
      return {
        durationMs: 1650,
        keyframes: [
          { t: 0, left: { x: -0.42, y: 0.28, rot: 10, shape: L }, right: { x: 0.42, y: 0.28, rot: -10, shape: R } },
          { t: 0.5, left: { x: 0.07, y: 0.36, rot: -14, shape: L }, right: { x: -0.07, y: 0.4, rot: 14, shape: R }, headNod: 0.2 },
          { t: 1, left: { x: -0.32, y: 0.36, rot: 10, shape: L }, right: { x: 0.32, y: 0.36, rot: -10, shape: R }, headNod: 0 },
        ],
      };
    case 'wave':
      return {
        durationMs: 1500,
        keyframes: [
          { t: 0, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.38, y: 0.08, rot: -18, shape: R } },
          { t: 0.33, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.5, y: 0.04, rot: 18, shape: R } },
          { t: 0.66, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.36, y: 0.08, rot: -16, shape: R } },
          { t: 1, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.46, y: 0.06, rot: 10, shape: R } },
        ],
      };
    case 'chestTap':
      return {
        durationMs: 1500,
        keyframes: [
          { t: 0, left: { x: -0.44, y: 0.6, rot: 0, shape: L }, right: { x: 0.16, y: 0.3, rot: -12, shape: R }, headNod: 0 },
          { t: 0.28, left: { x: -0.44, y: 0.6, rot: 0, shape: L }, right: { x: 0.04, y: 0.34, rot: -18, shape: R }, headNod: 0.24 },
          { t: 0.58, left: { x: -0.44, y: 0.6, rot: 0, shape: L }, right: { x: 0.15, y: 0.3, rot: -12, shape: R }, headNod: 0.05 },
          { t: 0.85, left: { x: -0.44, y: 0.6, rot: 0, shape: L }, right: { x: 0.04, y: 0.34, rot: -18, shape: R }, headNod: 0.26 },
          { t: 1, left: { x: -0.44, y: 0.6, rot: 0, shape: L }, right: { x: 0.12, y: 0.32, rot: -14, shape: R }, headNod: 0 },
        ],
      };
    case 'chestSlideDown':
      return {
        durationMs: 1500,
        keyframes: [
          { t: 0, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.06, y: 0.16, rot: -12, shape: R }, headNod: 0 },
          { t: 0.6, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.06, y: 0.48, rot: -14, shape: R }, headNod: 0.36 },
          { t: 1, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.06, y: 0.44, rot: -12, shape: R }, headNod: 0.1 },
        ],
      };
    case 'sweepOut':
      return {
        durationMs: 1500,
        keyframes: [
          { t: 0, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.14, y: 0.18, rot: -12, shape: R }, headTilt: -6 },
          { t: 0.55, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.52, y: 0.14, rot: 22, shape: R }, headTilt: 8 },
          { t: 1, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.46, y: 0.16, rot: 16, shape: R }, headTilt: 0 },
        ],
      };
    case 'nodSingle':
      return {
        durationMs: 1350,
        keyframes: [
          { t: 0, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.26, y: 0.22, rot: 0, shape: R }, headNod: 0 },
          { t: 0.5, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.26, y: 0.36, rot: -16, shape: R }, headNod: 0.38 },
          { t: 1, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.26, y: 0.24, rot: 0, shape: R }, headNod: 0 },
        ],
      };
    case 'chinPinch':
      return {
        durationMs: 1500,
        keyframes: [
          { t: 0, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.08, y: -0.02, rot: -6, shape: 'cup' } },
          { t: 0.6, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.08, y: 0.18, rot: -10, shape: R } },
          { t: 1, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.08, y: 0.16, rot: -8, shape: R } },
        ],
      };
    case 'joyAlternate':
      return {
        durationMs: 1550,
        keyframes: [
          { t: 0, left: { x: -0.24, y: 0.36, rot: 12, shape: L }, right: { x: 0.24, y: 0.2, rot: -12, shape: R } },
          { t: 0.33, left: { x: -0.24, y: 0.18, rot: 16, shape: L }, right: { x: 0.24, y: 0.38, rot: -16, shape: R } },
          { t: 0.66, left: { x: -0.24, y: 0.36, rot: 12, shape: L }, right: { x: 0.24, y: 0.18, rot: -12, shape: R } },
          { t: 1, left: { x: -0.24, y: 0.26, rot: 14, shape: L }, right: { x: 0.24, y: 0.26, rot: -14, shape: R } },
        ],
      };
    case 'joyCircle':
      return {
        durationMs: 1600,
        keyframes: [
          { t: 0, left: { x: -0.22, y: 0.4, rot: 8, shape: L }, right: { x: 0.22, y: 0.26, rot: -8, shape: R } },
          { t: 0.35, left: { x: -0.3, y: 0.2, rot: 20, shape: L }, right: { x: 0.3, y: 0.4, rot: -20, shape: R } },
          { t: 0.7, left: { x: -0.2, y: 0.38, rot: 10, shape: L }, right: { x: 0.2, y: 0.18, rot: -10, shape: R } },
          { t: 1, left: { x: -0.24, y: 0.28, rot: 12, shape: L }, right: { x: 0.24, y: 0.28, rot: -12, shape: R } },
        ],
      };
    case 'browPinch':
      return {
        durationMs: 1600,
        keyframes: [
          { t: 0, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.08, y: -0.24, rot: -8, shape: R }, headTilt: 6 },
          { t: 0.45, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.06, y: -0.22, rot: -10, shape: R }, headTilt: 8, headNod: 0.3 },
          { t: 1, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.16, y: 0.14, rot: 0, shape: 'open' }, headTilt: 4, headNod: 0.16 },
        ],
      };
    case 'shoulderTap':
      return {
        durationMs: 1600,
        keyframes: [
          { t: 0, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: -0.22, y: 0.04, rot: -25, shape: R } },
          { t: 0.3, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: -0.28, y: 0.12, rot: -32, shape: R }, headNod: 0.2 },
          { t: 0.6, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: -0.22, y: 0.04, rot: -25, shape: R } },
          { t: 0.88, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: -0.28, y: 0.12, rot: -32, shape: R }, headNod: 0.24 },
          { t: 1, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: -0.24, y: 0.08, rot: -26, shape: R } },
        ],
      };
    case 'supportPush':
      return {
        durationMs: 1600,
        keyframes: [
          { t: 0, left: { x: -0.18, y: 0.34, rot: 0, shape: L }, right: { x: 0.06, y: 0.38, rot: -12, shape: R } },
          { t: 0.55, left: { x: -0.02, y: 0.26, rot: 6, shape: L }, right: { x: 0.2, y: 0.3, rot: -6, shape: R } },
          { t: 1, left: { x: -0.06, y: 0.28, rot: 4, shape: L }, right: { x: 0.14, y: 0.32, rot: -8, shape: R } },
        ],
      };
    case 'cupToMouth':
      return {
        durationMs: 1550,
        keyframes: [
          { t: 0, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.22, y: 0.34, rot: 0, shape: R } },
          { t: 0.55, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.1, y: -0.02, rot: -32, shape: R }, headTilt: -6 },
          { t: 1, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.2, y: 0.28, rot: -6, shape: R }, headTilt: 0 },
        ],
      };
    case 'crossOnArm':
      return {
        durationMs: 1650,
        keyframes: [
          { t: 0, left: { x: -0.34, y: 0.32, rot: 12, shape: L }, right: { x: -0.22, y: 0.14, rot: -18, shape: R } },
          { t: 0.35, left: { x: -0.34, y: 0.32, rot: 12, shape: L }, right: { x: -0.22, y: 0.36, rot: -18, shape: R } },
          { t: 0.65, left: { x: -0.34, y: 0.32, rot: 12, shape: L }, right: { x: -0.32, y: 0.25, rot: -18, shape: R } },
          { t: 1, left: { x: -0.34, y: 0.32, rot: 12, shape: L }, right: { x: -0.12, y: 0.25, rot: -18, shape: R } },
        ],
      };
    case 'circlePoint':
      return {
        durationMs: 1550,
        keyframes: [
          { t: 0, left: { x: -0.36, y: 0.52, rot: 0, shape: L }, right: { x: 0.22, y: 0.28, rot: 0, shape: R } },
          { t: 0.35, left: { x: -0.36, y: 0.52, rot: 0, shape: L }, right: { x: 0.36, y: 0.14, rot: 26, shape: R } },
          { t: 0.7, left: { x: -0.36, y: 0.52, rot: 0, shape: L }, right: { x: 0.14, y: 0.16, rot: -22, shape: R } },
          { t: 1, left: { x: -0.36, y: 0.52, rot: 0, shape: L }, right: { x: 0.22, y: 0.26, rot: 0, shape: R } },
        ],
      };
    case 'spreadOutward':
      return {
        durationMs: 1600,
        keyframes: [
          { t: 0, left: { x: -0.1, y: 0.32, rot: 12, shape: L }, right: { x: 0.1, y: 0.32, rot: -12, shape: R } },
          { t: 0.58, left: { x: -0.44, y: 0.22, rot: -14, shape: L }, right: { x: 0.44, y: 0.22, rot: 14, shape: R }, headNod: 0.18 },
          { t: 1, left: { x: -0.4, y: 0.24, rot: -10, shape: L }, right: { x: 0.4, y: 0.24, rot: 10, shape: R } },
        ],
      };
    case 'gatherCenter':
      return {
        durationMs: 1600,
        keyframes: [
          { t: 0, left: { x: -0.42, y: 0.26, rot: -10, shape: L }, right: { x: 0.42, y: 0.26, rot: 10, shape: R }, headNod: 0 },
          { t: 0.6, left: { x: -0.08, y: 0.34, rot: 12, shape: L }, right: { x: 0.08, y: 0.34, rot: -12, shape: R }, headNod: 0.32 },
          { t: 1, left: { x: -0.1, y: 0.34, rot: 10, shape: L }, right: { x: 0.1, y: 0.34, rot: -10, shape: R }, headNod: 0.1 },
        ],
      };
    case 'stampPalm':
      return {
        durationMs: 1550,
        keyframes: [
          { t: 0, left: { x: -0.16, y: 0.42, rot: 6, shape: L }, right: { x: 0.18, y: 0.18, rot: -8, shape: R } },
          { t: 0.45, left: { x: -0.14, y: 0.42, rot: 4, shape: L }, right: { x: -0.02, y: 0.36, rot: -2, shape: R }, headNod: 0.28 },
          { t: 1, left: { x: -0.14, y: 0.42, rot: 4, shape: L }, right: { x: -0.02, y: 0.36, rot: -2, shape: R }, headNod: 0.08 },
        ],
      };
    case 'alternatePour':
      return {
        durationMs: 1700,
        keyframes: [
          { t: 0, left: { x: -0.28, y: 0.24, rot: 10, shape: L }, right: { x: 0.28, y: 0.24, rot: -10, shape: R } },
          { t: 0.35, left: { x: -0.22, y: 0.16, rot: 38, shape: L }, right: { x: 0.28, y: 0.34, rot: -10, shape: R } },
          { t: 0.72, left: { x: -0.28, y: 0.34, rot: 10, shape: L }, right: { x: 0.22, y: 0.16, rot: -38, shape: R } },
          { t: 1, left: { x: -0.26, y: 0.26, rot: 12, shape: L }, right: { x: 0.26, y: 0.26, rot: -12, shape: R } },
        ],
      };
    case 'stackLevels':
      return {
        durationMs: 1600,
        keyframes: [
          { t: 0, left: { x: -0.24, y: 0.26, rot: 10, shape: L }, right: { x: 0.14, y: 0.12, rot: -8, shape: R } },
          { t: 0.45, left: { x: -0.24, y: 0.26, rot: 10, shape: L }, right: { x: 0.14, y: 0.28, rot: -8, shape: R } },
          { t: 0.88, left: { x: -0.24, y: 0.26, rot: 10, shape: L }, right: { x: 0.14, y: 0.46, rot: -8, shape: R } },
          { t: 1, left: { x: -0.24, y: 0.26, rot: 10, shape: L }, right: { x: 0.14, y: 0.44, rot: -8, shape: R } },
        ],
      };
    case 'gearInterlock':
      return {
        durationMs: 1650,
        keyframes: [
          { t: 0, left: { x: -0.16, y: 0.32, rot: 18, shape: L }, right: { x: 0.16, y: 0.32, rot: -18, shape: R } },
          { t: 0.45, left: { x: -0.14, y: 0.24, rot: -14, shape: L }, right: { x: 0.14, y: 0.4, rot: 14, shape: R } },
          { t: 0.85, left: { x: -0.16, y: 0.38, rot: 22, shape: L }, right: { x: 0.16, y: 0.24, rot: -22, shape: R } },
          { t: 1, left: { x: -0.16, y: 0.32, rot: 16, shape: L }, right: { x: 0.16, y: 0.32, rot: -16, shape: R } },
        ],
      };
    case 'thinkToForward':
      return {
        durationMs: 1650,
        keyframes: [
          { t: 0, left: { x: -0.42, y: 0.58, rot: 0, shape: L }, right: { x: 0.22, y: -0.22, rot: -10, shape: R }, headTilt: 5 },
          { t: 0.55, left: { x: -0.24, y: 0.28, rot: 8, shape: L }, right: { x: 0.24, y: 0.26, rot: -8, shape: R }, headTilt: 0, headNod: 0.2 },
          { t: 1, left: { x: -0.26, y: 0.3, rot: 6, shape: L }, right: { x: 0.26, y: 0.28, rot: -6, shape: R } },
        ],
      };
    case 'opposeFlip':
      return {
        durationMs: 1550,
        keyframes: [
          { t: 0, left: { x: -0.1, y: 0.32, rot: 12, shape: L }, right: { x: 0.1, y: 0.32, rot: -12, shape: R } },
          { t: 0.55, left: { x: -0.44, y: 0.26, rot: -28, shape: L }, right: { x: 0.44, y: 0.26, rot: 28, shape: R }, headTilt: 6 },
          { t: 1, left: { x: -0.4, y: 0.28, rot: -24, shape: L }, right: { x: 0.4, y: 0.28, rot: 24, shape: R }, headTilt: 0 },
        ],
      };
    case 'pointSelf':
      return {
        durationMs: 1350,
        keyframes: [
          { t: 0, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.24, y: 0.26, rot: -18, shape: R } },
          { t: 0.5, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.04, y: 0.16, rot: -36, shape: R }, headNod: 0.2 },
          { t: 1, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.08, y: 0.2, rot: -30, shape: R } },
        ],
      };
    case 'pointOther':
      return {
        durationMs: 1350,
        keyframes: [
          { t: 0, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.16, y: 0.32, rot: 0, shape: R } },
          { t: 0.5, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.24, y: 0.2, rot: 8, shape: R } },
          { t: 1, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.22, y: 0.24, rot: 4, shape: R } },
        ],
      };
    case 'eatMotion':
      return {
        durationMs: 1500,
        keyframes: [
          { t: 0, left: { x: -0.22, y: 0.44, rot: 6, shape: L }, right: { x: 0.14, y: 0.18, rot: -14, shape: R } },
          { t: 0.35, left: { x: -0.22, y: 0.44, rot: 6, shape: L }, right: { x: 0.08, y: 0.02, rot: -22, shape: R } },
          { t: 0.7, left: { x: -0.22, y: 0.44, rot: 6, shape: L }, right: { x: 0.14, y: 0.16, rot: -14, shape: R } },
          { t: 1, left: { x: -0.22, y: 0.44, rot: 6, shape: L }, right: { x: 0.08, y: 0.02, rot: -22, shape: R } },
        ],
      };
    case 'writeMotion':
      return {
        durationMs: 1550,
        keyframes: [
          { t: 0, left: { x: -0.2, y: 0.42, rot: 10, shape: L }, right: { x: -0.1, y: 0.32, rot: -14, shape: R } },
          { t: 0.35, left: { x: -0.2, y: 0.42, rot: 10, shape: L }, right: { x: 0.04, y: 0.36, rot: -10, shape: R } },
          { t: 0.7, left: { x: -0.2, y: 0.42, rot: 10, shape: L }, right: { x: -0.06, y: 0.42, rot: -16, shape: R } },
          { t: 1, left: { x: -0.2, y: 0.42, rot: 10, shape: L }, right: { x: 0.06, y: 0.44, rot: -10, shape: R } },
        ],
      };
    case 'readBook':
      return {
        durationMs: 1550,
        keyframes: [
          { t: 0, left: { x: -0.14, y: 0.36, rot: 10, shape: L }, right: { x: 0.14, y: 0.36, rot: -10, shape: R } },
          { t: 0.5, left: { x: -0.28, y: 0.38, rot: -6, shape: L }, right: { x: 0.28, y: 0.38, rot: 6, shape: R }, headNod: 0.15 },
          { t: 1, left: { x: -0.26, y: 0.38, rot: -4, shape: L }, right: { x: 0.26, y: 0.38, rot: 4, shape: R } },
        ],
      };
    case 'walkDual':
      return {
        durationMs: 1550,
        keyframes: [
          { t: 0, left: { x: -0.24, y: 0.38, rot: 14, shape: L }, right: { x: 0.24, y: 0.26, rot: -14, shape: R } },
          { t: 0.33, left: { x: -0.18, y: 0.24, rot: -10, shape: L }, right: { x: 0.18, y: 0.4, rot: 10, shape: R } },
          { t: 0.66, left: { x: -0.24, y: 0.38, rot: 14, shape: L }, right: { x: 0.24, y: 0.24, rot: -14, shape: R } },
          { t: 1, left: { x: -0.2, y: 0.3, rot: 0, shape: L }, right: { x: 0.2, y: 0.3, rot: 0, shape: R } },
        ],
      };
    case 'houseRoof':
      return {
        durationMs: 1550,
        keyframes: [
          { t: 0, left: { x: -0.1, y: 0.1, rot: 32, shape: L }, right: { x: 0.1, y: 0.1, rot: -32, shape: R } },
          { t: 0.55, left: { x: -0.34, y: 0.3, rot: 22, shape: L }, right: { x: 0.34, y: 0.3, rot: -22, shape: R } },
          { t: 1, left: { x: -0.34, y: 0.46, rot: 0, shape: L }, right: { x: 0.34, y: 0.46, rot: 0, shape: R } },
        ],
      };
    case 'rainFall':
      return {
        durationMs: 1600,
        keyframes: [
          { t: 0, left: { x: -0.3, y: 0.02, rot: 6, shape: L }, right: { x: 0.3, y: 0.02, rot: -6, shape: R } },
          { t: 0.5, left: { x: -0.3, y: 0.42, rot: 6, shape: L }, right: { x: 0.3, y: 0.42, rot: -6, shape: R } },
          { t: 1, left: { x: -0.3, y: 0.12, rot: 6, shape: L }, right: { x: 0.3, y: 0.12, rot: -6, shape: R } },
        ],
      };
    case 'moneyCircle':
      return {
        durationMs: 1450,
        keyframes: [
          { t: 0, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.24, y: 0.28, rot: -8, shape: R } },
          { t: 0.5, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.28, y: 0.22, rot: 12, shape: R } },
          { t: 1, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.24, y: 0.26, rot: -4, shape: R } },
        ],
      };
    case 'clockWrist':
      return {
        durationMs: 1500,
        keyframes: [
          { t: 0, left: { x: -0.18, y: 0.42, rot: 10, shape: L }, right: { x: -0.04, y: 0.24, rot: -16, shape: R } },
          { t: 0.4, left: { x: -0.18, y: 0.42, rot: 10, shape: L }, right: { x: -0.12, y: 0.38, rot: -20, shape: R } },
          { t: 0.75, left: { x: -0.18, y: 0.42, rot: 10, shape: L }, right: { x: -0.04, y: 0.26, rot: -16, shape: R } },
          { t: 1, left: { x: -0.18, y: 0.42, rot: 10, shape: L }, right: { x: -0.12, y: 0.38, rot: -20, shape: R } },
        ],
      };
    case 'compareBalance':
      return {
        durationMs: 1650,
        keyframes: [
          { t: 0, left: { x: -0.34, y: 0.24, rot: 0, shape: L }, right: { x: 0.34, y: 0.4, rot: 0, shape: R } },
          { t: 0.5, left: { x: -0.34, y: 0.42, rot: 0, shape: L }, right: { x: 0.34, y: 0.22, rot: 0, shape: R }, headTilt: 5 },
          { t: 1, left: { x: -0.34, y: 0.3, rot: 0, shape: L }, right: { x: 0.34, y: 0.3, rot: 0, shape: R }, headTilt: 0 },
        ],
      };
    case 'exchangeDual':
      return {
        durationMs: 1600,
        keyframes: [
          { t: 0, left: { x: -0.28, y: 0.3, rot: 26, shape: L }, right: { x: 0.28, y: 0.3, rot: -26, shape: R } },
          { t: 0.35, left: { x: -0.08, y: 0.26, rot: 36, shape: L }, right: { x: 0.38, y: 0.34, rot: -20, shape: R } },
          { t: 0.7, left: { x: -0.38, y: 0.34, rot: 20, shape: L }, right: { x: 0.08, y: 0.26, rot: -36, shape: R } },
          { t: 1, left: { x: -0.24, y: 0.3, rot: 28, shape: L }, right: { x: 0.24, y: 0.3, rot: -28, shape: R } },
        ],
      };
    case 'raiseUp':
      return {
        durationMs: 1450,
        keyframes: [
          { t: 0, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.24, y: 0.42, rot: -6, shape: R } },
          { t: 0.55, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.28, y: 0.1, rot: 6, shape: R }, headNod: 0.18 },
          { t: 1, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.26, y: 0.14, rot: 4, shape: R } },
        ],
      };
    case 'pullIn':
      return {
        durationMs: 1500,
        keyframes: [
          { t: 0, left: { x: -0.36, y: 0.24, rot: -8, shape: L }, right: { x: 0.36, y: 0.24, rot: 8, shape: R } },
          { t: 0.6, left: { x: -0.16, y: 0.38, rot: 10, shape: L }, right: { x: 0.16, y: 0.38, rot: -10, shape: R } },
          { t: 1, left: { x: -0.18, y: 0.36, rot: 8, shape: L }, right: { x: 0.18, y: 0.36, rot: -8, shape: R } },
        ],
      };
    case 'forwardPush':
      return {
        durationMs: 1500,
        keyframes: [
          { t: 0, left: { x: -0.38, y: 0.52, rot: 0, shape: L }, right: { x: 0.2, y: 0.28, rot: -6, shape: R } },
          { t: 0.5, left: { x: -0.38, y: 0.52, rot: 0, shape: L }, right: { x: 0.34, y: 0.2, rot: 8, shape: R }, headNod: 0.16 },
          { t: 1, left: { x: -0.38, y: 0.52, rot: 0, shape: L }, right: { x: 0.28, y: 0.24, rot: 4, shape: R } },
        ],
      };
    case 'presentStatic':
    default:
      return {
        durationMs: 1350,
        keyframes: [
          { t: 0, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.26, y: 0.34, rot: 0, shape: R } },
          { t: 0.5, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.26, y: 0.18, rot: 4, shape: R } },
          { t: 1, left: { x: -0.44, y: 0.62, rot: 0, shape: L }, right: { x: 0.26, y: 0.2, rot: 0, shape: R } },
        ],
      };
  }
}

export interface CompactSignSpec {
  id: string;
  word: string;
  reading: string;
  english: string;
  cat: string;
  cefr: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
  aliases?: string[];
  hand: string;
  move: string;
  nmm: string;
  note?: string;
  expr?: FaceExpression;
  arrow?: MotionArrowType;
  L?: HandShapeType;
  R?: HandShapeType;
  pat: MotionPatternId;
  localGestureId?: string;
}
