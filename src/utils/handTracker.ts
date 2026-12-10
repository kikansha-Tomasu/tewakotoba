/**
 * Local GPU-accelerated Neural Hand Tracking (MediaPipe HandLandmarker float16)
 * + Dual-Hand Temporal JSL Motion Recognizer + Demo Hand Gesture Simulator.
 * Runs 100% on-device with zero external API keys.
 */
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

export interface HandLandmark {
  x: number;
  y: number;
  z: number;
}

export interface LocalRecognitionResult {
  gestureId: string;
  word: string;
  reading: string;
  confidence: number;
  handshapeLabel: string;
  motionSummary: string;
  tip: string;
  handsDetected: number;
}

let cachedVideoLandmarker: HandLandmarker | null = null;
let cachedImageLandmarker: HandLandmarker | null = null;
let cachedDelegate: 'GPU' | 'CPU' = 'GPU';

const LOCAL_WASM_DIR = '/models/mediapipe/wasm';
const LOCAL_MODEL_PATH = '/models/mediapipe/hand_landmarker.task';

async function createLandmarker(runningMode: 'VIDEO' | 'IMAGE'): Promise<HandLandmarker> {
  const vision = await FilesetResolver.forVisionTasks(LOCAL_WASM_DIR);
  for (const delegate of ['GPU', 'CPU'] as const) {
    try {
      const instance = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: LOCAL_MODEL_PATH,
          delegate,
        },
        runningMode,
        numHands: 2,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.5,
      });
      cachedDelegate = delegate;
      return instance;
    } catch {
      if (delegate === 'CPU') throw new Error('MediaPipe HandLandmarker の初期化に失敗しました。');
    }
  }
  throw new Error('MediaPipe HandLandmarker の初期化に失敗しました。');
}

export async function getVideoHandLandmarker(): Promise<{
  landmarker: HandLandmarker;
  delegate: 'GPU' | 'CPU';
}> {
  if (!cachedVideoLandmarker) {
    cachedVideoLandmarker = await createLandmarker('VIDEO');
  }
  return { landmarker: cachedVideoLandmarker, delegate: cachedDelegate };
}

export async function getImageHandLandmarker(): Promise<{
  landmarker: HandLandmarker;
  delegate: 'GPU' | 'CPU';
}> {
  if (!cachedImageLandmarker) {
    cachedImageLandmarker = await createLandmarker('IMAGE');
  }
  return { landmarker: cachedImageLandmarker, delegate: cachedDelegate };
}

function dist2D(a: HandLandmark, b: HandLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

interface FingerStates {
  thumbUp: boolean;
  indexUp: boolean;
  middleUp: boolean;
  ringUp: boolean;
  pinkyUp: boolean;
  okPinch: boolean;
  spreadRatio: number;
  palmCenter: { x: number; y: number };
  palmSize: number;
}

function analyzeSingleHand(lm: HandLandmark[]): FingerStates {
  const wrist = lm[0];
  const thumbIp = lm[3];
  const thumbTip = lm[4];
  const indexMcp = lm[5];
  const indexPip = lm[6];
  const indexTip = lm[8];
  const middleMcp = lm[9];
  const middlePip = lm[10];
  const middleTip = lm[12];
  const ringPip = lm[14];
  const ringTip = lm[16];
  const pinkyPip = lm[18];
  const pinkyTip = lm[20];

  const palmSize = Math.max(0.05, dist2D(wrist, middleMcp));
  const palmCenter = {
    x: (wrist.x + indexMcp.x + middleMcp.x + lm[17].x) / 4,
    y: (wrist.y + indexMcp.y + middleMcp.y + lm[17].y) / 4,
  };

  const indexUp = indexTip.y < indexPip.y - 0.018;
  const middleUp = middleTip.y < middlePip.y - 0.018;
  const ringUp = ringTip.y < ringPip.y - 0.018;
  const pinkyUp = pinkyTip.y < pinkyPip.y - 0.018;
  const thumbUp = thumbTip.y < thumbIp.y - 0.015 && dist2D(thumbTip, indexMcp) > palmSize * 0.55;
  const okPinch = dist2D(thumbTip, indexTip) < palmSize * 0.44;
  const spreadRatio = dist2D(indexTip, pinkyTip) / palmSize;

  return {
    thumbUp,
    indexUp,
    middleUp,
    ringUp,
    pinkyUp,
    okPinch,
    spreadRatio,
    palmCenter,
    palmSize,
  };
}

/**
 * Classifies single-frame 21-point hand landmarks (used both standalone and as fallback).
 */
export function classifyHandLandmarks(
  lm: HandLandmark[],
  allHands?: HandLandmark[][]
): LocalRecognitionResult | null {
  const hands = allHands && allHands.length > 0 ? allHands : lm.length >= 21 ? [lm] : [];
  if (hands.length === 0) return null;

  // Dual-hand JSL patterns first (higher specificity!)
  if (hands.length >= 2) {
    const h1 = analyzeSingleHand(hands[0]);
    const h2 = analyzeSingleHand(hands[1]);
    const handsDist = Math.hypot(
      h1.palmCenter.x - h2.palmCenter.x,
      h1.palmCenter.y - h2.palmCenter.y
    );

    // こんにちは: Both index fingers extended
    if (
      h1.indexUp && !h1.middleUp && !h1.ringUp &&
      h2.indexUp && !h2.middleUp && !h2.ringUp
    ) {
      return {
        gestureId: 'konnichiwa',
        word: 'こんにちは',
        reading: 'こんにちは',
        confidence: 0.94,
        handshapeLabel: '両手の人差し指立て（お辞儀形）',
        motionSummary: '両手を向かい合わせて挨拶の構えを検出',
        tip: '両手の人差し指を同時にお辞儀させると自然な「こんにちは」になります。',
        handsDetected: 2,
      };
    }

    // ありがとう: Two open/flat hands stacked vertically
    const allOpen1 = h1.indexUp && h1.middleUp && h1.ringUp && h1.pinkyUp;
    const allOpen2 = h2.indexUp && h2.middleUp && h2.ringUp && h2.pinkyUp;
    if (allOpen1 && allOpen2 && handsDist < 0.42 && Math.abs(h1.palmCenter.y - h2.palmCenter.y) > 0.06) {
      return {
        gestureId: 'arigatou',
        word: 'ありがとう',
        reading: 'ありがとう',
        confidence: 0.93,
        handshapeLabel: '両手のフラットハンド／手刀',
        motionSummary: '片手の甲の上からもう片手が上がる動きを検出',
        tip: '左手の甲から右手をまっすぐ上へ引き上げ、笑顔で軽くうなずきます。',
        handsDetected: 2,
      };
    }

    // 嬉しい・楽しい: Two open hands side by side
    if (allOpen1 && allOpen2) {
      return {
        gestureId: 'ureshii',
        word: '嬉しい・楽しい',
        reading: 'うれしい・たのしい',
        confidence: 0.9,
        handshapeLabel: '両手のひら開き（胸前）',
        motionSummary: '両手を開いた表現を検出',
        tip: '胸の前で両手を交互に軽やかに上下させ、明るい笑顔を添えましょう。',
        handsDetected: 2,
      };
    }

    // 助けて: One fist/thumbUp + one open hand close together
    const oneClosed = !h1.indexUp && !h1.middleUp;
    const twoClosed = !h2.indexUp && !h2.middleUp;
    if ((oneClosed && allOpen2) || (twoClosed && allOpen1)) {
      return {
        gestureId: 'tasukete',
        word: '助けて',
        reading: 'たすけて',
        confidence: 0.91,
        handshapeLabel: 'こぶし＋支える手のひら',
        motionSummary: '片手をもう片手で支える構えを検出',
        tip: '後ろの手のひらでこぶしを支えて前（または自分側）へ動かします。',
        handsDetected: 2,
      };
    }
  }

  // Single-hand classification
  const h = analyzeSingleHand(hands[0]);

  if (h.okPinch && h.middleUp && h.ringUp && h.pinkyUp) {
    return {
      gestureId: 'ok_sign',
      word: '大丈夫',
      reading: 'だいじょうぶ',
      confidence: 0.95,
      handshapeLabel: '親指と人差し指の輪（OK形）',
      motionSummary: '安定したOKハンドシェイプを検出',
      tip: 'うなずきながら胸を2回軽くたたくと日本手話の「大丈夫」になります。',
      handsDetected: hands.length,
    };
  }

  // ごめんなさい / 好き: Pinch near upper frame
  if (h.okPinch && !h.middleUp && !h.ringUp && !h.pinkyUp) {
    const isHigh = h.palmCenter.y < 0.42;
    return {
      gestureId: isHigh ? 'gomennasai' : 'suki',
      word: isHigh ? 'ごめんなさい' : '好き',
      reading: isHigh ? 'ごめんなさい' : 'すき',
      confidence: 0.9,
      handshapeLabel: '親指と人差し指のつまみ形',
      motionSummary: isHigh ? '顔・眉間付近の高い位置でつまみ形を検出' : 'あご〜胸付近でつまみ形を検出',
      tip: isHigh
        ? '眉間を軽くつまむ形にして申し訳ない表情で頭を少し下げます。'
        : 'あごの下から下へ動かしながら親指と人差し指を閉じます。',
      handsDetected: hands.length,
    };
  }

  if (h.thumbUp && !h.indexUp && !h.middleUp && !h.ringUp && !h.pinkyUp) {
    return {
      gestureId: 'thumbs_up',
      word: 'はい・すごい！',
      reading: 'はい・すごい',
      confidence: 0.93,
      handshapeLabel: 'サムズアップ（親指立て）',
      motionSummary: '明瞭な親指立てポーズを検出',
      tip: 'うなずきを添えると「はい」「素晴らしい！」がより伝わります。',
      handsDetected: hands.length,
    };
  }

  if (h.indexUp && h.middleUp && !h.ringUp && !h.pinkyUp) {
    return {
      gestureId: 'peace_two',
      word: '2・ピース',
      reading: 'に・ぴーす',
      confidence: 0.94,
      handshapeLabel: '2本指立て（人差し指＋中指）',
      motionSummary: '人差し指と中指の2本立てを検出',
      tip: '数字の「2」や指文字「う」「に」の基本形です。',
      handsDetected: hands.length,
    };
  }

  if (h.indexUp && !h.middleUp && !h.ringUp && !h.pinkyUp) {
    return {
      gestureId: 'point_one',
      word: 'もう一度・1',
      reading: 'もういちど',
      confidence: 0.91,
      handshapeLabel: '人差し指立て（1）',
      motionSummary: '人差し指1本の構えを検出',
      tip: '小さく円を描くと「もう一度」、両手で向かい合わせると「こんにちは」になります。',
      handsDetected: hands.length,
    };
  }

  if (h.indexUp && h.middleUp && h.ringUp && h.pinkyUp) {
    if (h.spreadRatio > 0.9) {
      return {
        gestureId: 'stop_palm',
        word: '待って・こんにちは',
        reading: 'まって・こんにちは',
        confidence: 0.92,
        handshapeLabel: '大きく開いた手のひら（パー）',
        motionSummary: '開いた手のひらを検出',
        tip: '前に向けると「待って」、左右に振ると「さようなら」になります。',
        handsDetected: hands.length,
      };
    }
    return {
      gestureId: 'flat_hand',
      word: 'ありがとう',
      reading: 'ありがとう',
      confidence: 0.9,
      handshapeLabel: '指をそろえた手刀（フラットハンド）',
      motionSummary: '指をそろえた手刀形を検出',
      tip: '左手の甲からまっすぐ上へ引き上げると「ありがとう」です。',
      handsDetected: hands.length,
    };
  }

  if (!h.indexUp && !h.middleUp && !h.ringUp && !h.pinkyUp) {
    return {
      gestureId: 'fist',
      word: 'お疲れ様・頑張る',
      reading: 'おつかれさま',
      confidence: 0.87,
      handshapeLabel: '握りこぶし（グー）',
      motionSummary: 'こぶしの構えを検出',
      tip: '左肩をトントンとたたくと「お疲れ様」、後ろから押すと「助けて」になります。',
      handsDetected: hands.length,
    };
  }

  return null;
}

/**
 * Sliding-window temporal motion classifier for live camera & video files.
 * Enhances static handshape detection with real velocity, wave oscillation,
 * upward lift, and downward sweep detection.
 */
export class TemporalSignRecognizer {
  private trail: Array<{ x: number; y: number; t: number }> = [];

  reset() {
    this.trail = [];
  }

  pushFrame(hands: HandLandmark[][], nowMs: number): LocalRecognitionResult | null {
    if (!hands || hands.length === 0) {
      if (this.trail.length > 0 && nowMs - this.trail[this.trail.length - 1].t > 600) {
        this.trail = [];
      }
      return null;
    }

    const base = classifyHandLandmarks(hands[0], hands);
    const primary = analyzeSingleHand(hands[0]);
    this.trail.push({ x: primary.palmCenter.x, y: primary.palmCenter.y, t: nowMs });
    if (this.trail.length > 22) this.trail.shift();

    if (!base) return null;
    if (this.trail.length < 8) return base;

    const first = this.trail[0];
    const last = this.trail[this.trail.length - 1];
    const dx = last.x - first.x;
    const dy = last.y - first.y;

    // Count horizontal direction reversals (wave motion -> さようなら)
    let reversals = 0;
    let prevSign = 0;
    for (let i = 1; i < this.trail.length; i++) {
      const stepX = this.trail[i].x - this.trail[i - 1].x;
      if (Math.abs(stepX) > 0.012) {
        const s = Math.sign(stepX);
        if (prevSign !== 0 && s !== prevSign) reversals++;
        prevSign = s;
      }
    }

    if (base.gestureId === 'stop_palm' && reversals >= 2) {
      return {
        ...base,
        gestureId: 'sayounara',
        word: 'さようなら',
        reading: 'さようなら',
        confidence: 0.94,
        motionSummary: `手のひらを左右に振る動きを検出（往復 ${reversals}回）`,
        tip: '笑顔で相手の目を見ながら柔らかく振ると自然です。',
      };
    }

    if ((base.gestureId === 'stop_palm' || base.gestureId === 'flat_hand') && dy > 0.12) {
      return {
        ...base,
        gestureId: 'wakarimashita',
        word: 'わかりました',
        reading: 'わかりました',
        confidence: 0.92,
        motionSummary: '胸の前を上から下へ撫で下ろす動きを検出',
        tip: 'はっきりとうなずくと「理解しました」がより明確になります。',
      };
    }

    if ((base.gestureId === 'flat_hand' || base.gestureId === 'stop_palm') && dy < -0.11) {
      return {
        ...base,
        gestureId: 'arigatou',
        word: 'ありがとう',
        reading: 'ありがとう',
        confidence: 0.94,
        motionSummary: '手刀をまっすぐ上へ引き上げる軌道を検出',
        tip: '左手の甲の上からスッと上へ上げ、穏やかな笑顔を添えましょう。',
      };
    }

    if (base.gestureId === 'stop_palm' && Math.abs(dx) > 0.16 && reversals < 2) {
      return {
        ...base,
        gestureId: 'wakarimasen',
        word: 'わかりません・いいえ',
        reading: 'わかりません・いいえ',
        confidence: 0.9,
        motionSummary: '手のひらを横へ払う軌道を検出',
        tip: '首を小さく横に振る（否定のNMM）とより正確に伝わります。',
      };
    }

    return base;
  }
}

/**
 * Runs local MediaPipe GPU HandLandmarker on an uploaded image or video file.
 * 100% offline & zero API key.
 */
export async function analyzeUploadedMediaLocally(file: File): Promise<{
  result: LocalRecognitionResult | null;
  previewDataUrl: string;
  delegate: 'GPU' | 'CPU';
  framesAnalyzed: number;
}> {
  const isVideo = file.type.startsWith('video/');

  if (!isVideo) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('画像の読み込みに失敗しました'));
      reader.readAsDataURL(file);
    });

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('画像のデコードに失敗しました'));
      el.src = dataUrl;
    });

    const { landmarker, delegate } = await getImageHandLandmarker();
    const detection = landmarker.detect(img);
    const hands = (detection.landmarks || []) as HandLandmark[][];
    const result = hands.length > 0 ? classifyHandLandmarks(hands[0], hands) : null;

    // Draw annotated preview canvas
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(800, img.naturalWidth || 640);
    canvas.height = Math.round(canvas.width * ((img.naturalHeight || 480) / (img.naturalWidth || 640)));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const h of hands) {
        drawHandSkeleton(ctx, h, canvas.width, canvas.height);
      }
    }

    return {
      result,
      previewDataUrl: canvas.toDataURL('image/jpeg', 0.9),
      delegate,
      framesAnalyzed: 1,
    };
  }

  // Video file: sample up to 12 frames with local MediaPipe HandLandmarker
  const blobUrl = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.src = blobUrl;
    video.muted = true;
    video.playsInline = true;
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('動画ファイルの読み込みに失敗しました'));
    });

    const { landmarker, delegate } = await getImageHandLandmarker();
    const recognizer = new TemporalSignRecognizer();
    const duration = Math.max(0.5, Math.min(12, video.duration || 2));
    const sampleCount = 12;

    let bestResult: LocalRecognitionResult | null = null;
    let previewDataUrl = '';
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = Math.round(640 * ((video.videoHeight || 480) / (video.videoWidth || 640)));
    const ctx = canvas.getContext('2d');

    for (let i = 0; i < sampleCount; i++) {
      const targetTime = (duration * i) / sampleCount;
      video.currentTime = targetTime;
      await new Promise<void>((resolve) => {
        video.onseeked = () => resolve();
      });
      if (!ctx) continue;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const detection = landmarker.detect(canvas);
      const hands = (detection.landmarks || []) as HandLandmark[][];
      const frameRes = recognizer.pushFrame(hands, Math.round(targetTime * 1000));
      if (frameRes && (!bestResult || frameRes.confidence >= bestResult.confidence)) {
        bestResult = frameRes;
        for (const h of hands) drawHandSkeleton(ctx, h, canvas.width, canvas.height);
        previewDataUrl = canvas.toDataURL('image/jpeg', 0.88);
      } else if (!previewDataUrl) {
        previewDataUrl = canvas.toDataURL('image/jpeg', 0.85);
      }
    }

    return {
      result: bestResult,
      previewDataUrl,
      delegate,
      framesAnalyzed: sampleCount,
    };
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

/**
 * Generates realistic 21-point hand landmarks for the interactive Demo Simulator.
 */
export function generateDemoHandLandmarks(
  preset: 'ok_sign' | 'thumbs_up' | 'peace_two' | 'point_one' | 'stop_palm' | 'flat_hand',
  timeSec: number
): HandLandmark[] {
  const swayX = Math.sin(timeSec * 2.2) * 0.015;
  const swayY = Math.cos(timeSec * 1.8) * 0.012;
  const cx = 0.5 + swayX;
  const cy = 0.72 + swayY;

  const base: HandLandmark[] = Array.from({ length: 21 }, () => ({ x: cx, y: cy, z: 0 }));
  base[0] = { x: cx, y: cy, z: 0 };

  const setFinger = (
    indices: [number, number, number, number],
    baseOffsetX: number,
    extended: boolean,
    spreadX: number
  ) => {
    const [mcp, pip, dip, tip] = indices;
    base[mcp] = { x: cx + baseOffsetX, y: cy - 0.16, z: 0 };
    if (extended) {
      base[pip] = { x: cx + baseOffsetX + spreadX * 0.4, y: cy - 0.27, z: 0 };
      base[dip] = { x: cx + baseOffsetX + spreadX * 0.75, y: cy - 0.36, z: 0 };
      base[tip] = { x: cx + baseOffsetX + spreadX, y: cy - 0.44, z: 0 };
    } else {
      base[pip] = { x: cx + baseOffsetX, y: cy - 0.21, z: 0 };
      base[dip] = { x: cx + baseOffsetX, y: cy - 0.16, z: 0 };
      base[tip] = { x: cx + baseOffsetX, y: cy - 0.11, z: 0 };
    }
  };

  base[1] = { x: cx - 0.06, y: cy - 0.05, z: 0 };
  base[2] = { x: cx - 0.11, y: cy - 0.12, z: 0 };

  if (preset === 'thumbs_up') {
    base[3] = { x: cx - 0.13, y: cy - 0.22, z: 0 };
    base[4] = { x: cx - 0.14, y: cy - 0.34, z: 0 };
    setFinger([5, 6, 7, 8], -0.05, false, 0);
    setFinger([9, 10, 11, 12], -0.01, false, 0);
    setFinger([13, 14, 15, 16], 0.03, false, 0);
    setFinger([17, 18, 19, 20], 0.07, false, 0);
  } else if (preset === 'ok_sign') {
    base[3] = { x: cx - 0.1, y: cy - 0.22, z: 0 };
    base[4] = { x: cx - 0.06, y: cy - 0.26, z: 0 };
    base[5] = { x: cx - 0.06, y: cy - 0.16, z: 0 };
    base[6] = { x: cx - 0.08, y: cy - 0.25, z: 0 };
    base[7] = { x: cx - 0.07, y: cy - 0.27, z: 0 };
    base[8] = { x: cx - 0.055, y: cy - 0.255, z: 0 };
    setFinger([9, 10, 11, 12], 0.0, true, 0.01);
    setFinger([13, 14, 15, 16], 0.05, true, 0.04);
    setFinger([17, 18, 19, 20], 0.09, true, 0.07);
  } else if (preset === 'peace_two') {
    base[3] = { x: cx - 0.04, y: cy - 0.15, z: 0 };
    base[4] = { x: cx + 0.01, y: cy - 0.15, z: 0 };
    setFinger([5, 6, 7, 8], -0.05, true, -0.04);
    setFinger([9, 10, 11, 12], 0.01, true, 0.04);
    setFinger([13, 14, 15, 16], 0.05, false, 0);
    setFinger([17, 18, 19, 20], 0.09, false, 0);
  } else if (preset === 'point_one') {
    base[3] = { x: cx - 0.04, y: cy - 0.15, z: 0 };
    base[4] = { x: cx + 0.01, y: cy - 0.15, z: 0 };
    setFinger([5, 6, 7, 8], -0.04, true, 0);
    setFinger([9, 10, 11, 12], 0.01, false, 0);
    setFinger([13, 14, 15, 16], 0.05, false, 0);
    setFinger([17, 18, 19, 20], 0.09, false, 0);
  } else if (preset === 'flat_hand') {
    base[3] = { x: cx - 0.09, y: cy - 0.2, z: 0 };
    base[4] = { x: cx - 0.08, y: cy - 0.28, z: 0 };
    setFinger([5, 6, 7, 8], -0.05, true, 0);
    setFinger([9, 10, 11, 12], -0.01, true, 0);
    setFinger([13, 14, 15, 16], 0.03, true, 0);
    setFinger([17, 18, 19, 20], 0.07, true, 0);
  } else {
    base[3] = { x: cx - 0.15, y: cy - 0.22, z: 0 };
    base[4] = { x: cx - 0.19, y: cy - 0.28, z: 0 };
    setFinger([5, 6, 7, 8], -0.06, true, -0.06);
    setFinger([9, 10, 11, 12], -0.01, true, -0.01);
    setFinger([13, 14, 15, 16], 0.04, true, 0.05);
    setFinger([17, 18, 19, 20], 0.09, true, 0.11);
  }

  return base;
}

export const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export function drawHandSkeleton(
  ctx: CanvasRenderingContext2D,
  landmarks: HandLandmark[],
  width: number,
  height: number,
  mirrored = false
) {
  ctx.save();
  ctx.strokeStyle = '#2A8C82';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';

  const px = (x: number) => (mirrored ? (1 - x) * width : x * width);
  const py = (y: number) => y * height;

  for (const [a, b] of HAND_CONNECTIONS) {
    const p1 = landmarks[a];
    const p2 = landmarks[b];
    if (!p1 || !p2) continue;
    ctx.beginPath();
    ctx.moveTo(px(p1.x), py(p1.y));
    ctx.lineTo(px(p2.x), py(p2.y));
    ctx.stroke();
  }

  for (let i = 0; i < landmarks.length; i++) {
    const p = landmarks[i];
    const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
    ctx.beginPath();
    ctx.arc(px(p.x), py(p.y), isTip ? 6 : 4, 0, Math.PI * 2);
    ctx.fillStyle = isTip ? '#E05A47' : '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#1B2230';
    ctx.stroke();
  }
  ctx.restore();
}
