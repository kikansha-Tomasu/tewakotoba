import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Heart,
  Flame,
  CheckCircle2,
  XCircle,
  Turtle,
  Play,
  Volume2,
  VolumeX,
  Camera,
  Sparkles,
  Trophy,
  Zap,
  Target,
  SkipForward,
  KeyRound,
  RotateCcw,
} from 'lucide-react';
import {
  SIGN_DICTIONARY,
  SIGNS_BY_CATEGORY,
  SIGNS_BY_CEFR,
  type SignEntry,
} from '../data/signDictionary';
import {
  getSignById,
  getSignVisualSignature,
  type LessonNode,
} from '../data/learningCurriculum';
import { SignAvatarPlayer } from './SignAvatarPlayer';
import { renderSignFrame } from '../utils/signCanvasRenderer';
import { onAvatar3DReady } from '../utils/sign3dRenderer';
import {
  TemporalSignRecognizer,
  classifyHandLandmarks,
  drawHandSkeleton,
  generateDemoHandLandmarks,
  getVideoHandLandmarker,
  type HandLandmark,
} from '../utils/handTracker';
import { TewaMascot } from './TewaMascot';
import {
  isSfxMuted,
  playCorrectSound,
  playLessonCompleteSound,
  playMatchSound,
  playTapSound,
  playWrongSound,
  setSfxMuted,
} from '../utils/soundEffects';

type Exercise =
  | { kind: 'introduce'; id: string; sign: SignEntry }
  | { kind: 'watch-to-meaning'; id: string; target: SignEntry; options: SignEntry[] }
  | { kind: 'word-to-sign'; id: string; target: SignEntry; options: SignEntry[] }
  | { kind: 'match-pairs'; id: string; signs: SignEntry[] }
  | { kind: 'practice-sign'; id: string; sign: SignEntry };

export const getVisualSignature = getSignVisualSignature;

function hashText(str: string, seed: number): number {
  let h = (seed * 2654435761) >>> 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0);
  }
  return h;
}

function shuffleDeterministic(items: SignEntry[], seed: number): SignEntry[] {
  return [...items].sort((a, b) => {
    const ha = hashText(a.id, seed);
    const hb = hashText(b.id, seed);
    return ha !== hb ? ha - hb : a.id.localeCompare(b.id);
  });
}

function buildDerangedPairs(left: SignEntry[], seedStr: string): SignEntry[] {
  const n = left.length;
  if (n <= 1) return [...left];
  const seed = hashText(seedStr, 97);
  const base = shuffleDeterministic(left, seed);
  // Ensure NO tile aligns straight across with its matching left-side row
  for (let shift = 0; shift < n; shift++) {
    const candidate = base.map((_, idx) => base[(idx + shift) % n]);
    if (candidate.every((s, idx) => s.id !== left[idx].id)) {
      return candidate;
    }
  }
  // Fallback cyclic shift of left by 1 (mathematically guaranteed 0 fixed points for n >= 2)
  return left.map((_, idx) => left[(idx + 1) % n]);
}

function pickVisuallyDistinct(sources: SignEntry[][], maxCount: number): SignEntry[] {
  const picked: SignEntry[] = [];
  const seenIds = new Set<string>();
  const seenWords = new Set<string>();
  const seenSigs = new Set<string>();

  for (const src of sources) {
    for (const s of src) {
      if (picked.length >= maxCount) return picked;
      const sig = getVisualSignature(s);
      if (seenIds.has(s.id) || seenWords.has(s.word) || seenSigs.has(sig)) continue;
      seenIds.add(s.id);
      seenWords.add(s.word);
      seenSigs.add(sig);
      picked.push(s);
    }
  }
  return picked;
}

export function pickDistractors(
  target: SignEntry,
  count: number,
  seed: number,
  allowedPool?: SignEntry[]
): SignEntry[] {
  const targetSig = getVisualSignature(target);
  const picked: SignEntry[] = [];
  const seenIds = new Set<string>([target.id]);
  const seenWords = new Set<string>([target.word]);
  const seenSigs = new Set<string>([targetSig]);

  // Strict taught-only mode (for all lessons, practices, vocab drills, and unit reviews):
  // NEVER leak an untaught word into distractors!
  if (allowedPool) {
    const len = allowedPool.length;
    if (len === 0) return picked;
    const start = hashText(target.id, seed) % len;
    for (let step = 0; step < len && picked.length < count; step++) {
      const candidate = allowedPool[(start + step) % len];
      if (!candidate) continue;
      const sig = getVisualSignature(candidate);
      if (!seenIds.has(candidate.id) && !seenWords.has(candidate.word) && !seenSigs.has(sig)) {
        seenIds.add(candidate.id);
        seenWords.add(candidate.word);
        seenSigs.add(sig);
        picked.push(candidate);
      }
    }
    return picked;
  }

  // Unrestricted mode (Jump-Ahead placement exam only)
  const catPool = SIGNS_BY_CATEGORY.get(target.category) || [];
  const cefrPool = SIGNS_BY_CEFR.get(target.cefr) || [];
  const pools = [catPool, cefrPool, SIGN_DICTIONARY];
  const hash = hashText(target.id, seed) % 1000003;

  for (const pool of pools) {
    if (picked.length >= count || pool.length === 0) continue;
    const len = pool.length;
    const stride = Math.max(1, Math.floor(len / (count + 11)));
    const maxProbes = Math.min(len, 180);
    for (let step = 0; step < maxProbes && picked.length < count; step++) {
      const candidate = pool[(hash + step * stride + step) % len];
      if (!candidate) continue;
      const sig = getVisualSignature(candidate);
      if (!seenIds.has(candidate.id) && !seenWords.has(candidate.word) && !seenSigs.has(sig)) {
        seenIds.add(candidate.id);
        seenWords.add(candidate.word);
        seenSigs.add(sig);
        picked.push(candidate);
      }
    }
  }

  if (picked.length < count) {
    for (const s of SIGN_DICTIONARY) {
      if (picked.length >= count) break;
      const sig = getVisualSignature(s);
      if (!seenIds.has(s.id) && !seenWords.has(s.word) && !seenSigs.has(sig)) {
        seenIds.add(s.id);
        seenWords.add(s.word);
        seenSigs.add(sig);
        picked.push(s);
      }
    }
  }
  return picked;
}

export function buildLessonExercises(
  node: LessonNode,
  masteredSignIds: string[]
): { exercises: Exercise[]; sessionSignIds: string[] } {
  const allNodeSigns = node.signIds
    .map((id) => getSignById(id))
    .filter((s): s is SignEntry => Boolean(s));

  const masteredSet = new Set(masteredSignIds);
  const masteredAllSigns = masteredSignIds
    .map((id) => getSignById(id))
    .filter((s): s is SignEntry => Boolean(s));
  const unitCatKey = allNodeSigns[0]?.category;
  const unitAllSigns = unitCatKey ? SIGNS_BY_CATEGORY.get(unitCatKey) || [] : [];
  const unitMasteredSigns = unitAllSigns.filter((s) => masteredSet.has(s.id));

  const exercises: Exercise[] = [];
  const testedSignIds = new Set<string>();

  // Jump-Ahead Placement Exam: 6 strict graded sign-language questions (NO English pairs, NO answer leaks)
  if (node.kind === 'jump-exam') {
    const coreSigns = pickVisuallyDistinct([allNodeSigns, unitAllSigns, SIGN_DICTIONARY], 6);

    const watchTargets = coreSigns.slice(0, 3);
    watchTargets.forEach((sign, idx) => {
      const distractors = pickDistractors(sign, 3, idx + 5);
      const options = shuffleDeterministic([sign, ...distractors], idx + 101);
      exercises.push({ kind: 'watch-to-meaning', id: `exam-w-${sign.id}-${idx}`, target: sign, options });
      testedSignIds.add(sign.id);
    });

    // Disjoint untested targets for word-to-sign (indices 3..4)
    const visualTargets =
      coreSigns.length >= 5 ? coreSigns.slice(3, 5) : coreSigns.slice(Math.max(0, coreSigns.length - 2));
    visualTargets.forEach((sign, idx) => {
      const distractors = pickDistractors(sign, 3, idx + 23);
      const options = shuffleDeterministic([sign, ...distractors], idx + 211);
      exercises.push({ kind: 'word-to-sign', id: `exam-v-${sign.id}-${idx}`, target: sign, options });
      testedSignIds.add(sign.id);
    });

    // Final graded question: 4-pair Sign Visual <-> Japanese Word matching (100% sign language)
    const pairSigns = coreSigns.length >= 6 ? coreSigns.slice(2, 6) : coreSigns.slice(0, 4);
    if (pairSigns.length >= 2) {
      exercises.push({ kind: 'match-pairs', id: `exam-pairs-${node.id}`, signs: pairSigns });
      pairSigns.forEach((s) => testedSignIds.add(s.id));
    }

    return { exercises, sessionSignIds: Array.from(testedSignIds) };
  }

  // Standard Lesson / Practice / Vocab Drill / Unit Boss Review:
  // STRICT TAUGHT-ONLY GUARANTEE — every untaught word is introduced FIRST,
  // and distractors NEVER include any untaught word!
  const unmasteredInNode = allNodeSigns.filter((s) => !masteredSet.has(s.id));
  const masteredInNode = allNodeSigns.filter((s) => masteredSet.has(s.id));

  let coreSigns: SignEntry[];
  if (node.kind === 'review') {
    // Unit review tests words the learner ALREADY learned in this unit first
    const rotatedMastered =
      masteredInNode.length > 4
        ? (() => {
            const off = Math.floor(Date.now() / 60000) % masteredInNode.length;
            return [...masteredInNode.slice(off), ...masteredInNode.slice(0, off)];
          })()
        : masteredInNode;
    coreSigns = pickVisuallyDistinct(
      [rotatedMastered, unitMasteredSigns, unmasteredInNode, unitAllSigns, SIGN_DICTIONARY],
      4
    );
  } else if (unmasteredInNode.length > 0) {
    // Focus on unmastered signs in this node; if fewer than 4 distinct poses remain,
    // top up with already-mastered signs so we never duplicate poses or leak untaught words
    coreSigns = pickVisuallyDistinct(
      [unmasteredInNode, masteredInNode, unitMasteredSigns, masteredAllSigns],
      4
    );
  } else if (masteredInNode.length > 0) {
    const off = Math.floor(Date.now() / 60000) % masteredInNode.length;
    const rotated = [...masteredInNode.slice(off), ...masteredInNode.slice(0, off)];
    coreSigns = pickVisuallyDistinct([rotated, unitMasteredSigns, masteredAllSigns], 4);
  } else {
    coreSigns = pickVisuallyDistinct([allNodeSigns, SIGN_DICTIONARY], 4);
  }

  // Mandatory introduction for EVERY sign in coreSigns that has not been mastered yet!
  coreSigns.forEach((sign, idx) => {
    if (!masteredSet.has(sign.id)) {
      exercises.push({ kind: 'introduce', id: `intro-${sign.id}-${idx}`, sign });
    }
  });

  // Build strict taught-only pool (ONLY signs just introduced in coreSigns OR previously mastered!)
  const taughtPool: SignEntry[] = [];
  const seenTaught = new Set<string>();
  for (const s of [...coreSigns, ...unitMasteredSigns, ...masteredAllSigns]) {
    if (seenTaught.has(s.id)) continue;
    seenTaught.add(s.id);
    taughtPool.push(s);
  }

  // 1. Watch 3D sign animation -> choose Japanese meaning (taught words only!)
  const watchSplit = coreSigns.length >= 4 ? 2 : Math.max(1, coreSigns.length - 1);
  const watchTargets = coreSigns.slice(0, watchSplit);
  watchTargets.forEach((sign, idx) => {
    const distractors = pickDistractors(sign, 3, idx + 1, taughtPool);
    if (distractors.length >= 1) {
      const options = shuffleDeterministic([sign, ...distractors], idx + 31);
      exercises.push({ kind: 'watch-to-meaning', id: `watch-${sign.id}-${idx}`, target: sign, options });
      testedSignIds.add(sign.id);
    }
  });

  // 2. Read Japanese word -> choose matching 3D sign visual (taught words only!)
  const visualTargets = coreSigns.slice(watchSplit);
  visualTargets.forEach((sign, idx) => {
    const distractors = pickDistractors(sign, 3, idx + 19, taughtPool);
    if (distractors.length >= 1) {
      const options = shuffleDeterministic([sign, ...distractors], idx + 67);
      exercises.push({ kind: 'word-to-sign', id: `word2sign-${sign.id}-${idx}`, target: sign, options });
      testedSignIds.add(sign.id);
    }
  });

  // 3. Visual Sign <-> Japanese Word matching (100% sign language, 100% taught & visually distinct!)
  if (coreSigns.length >= 2) {
    exercises.push({ kind: 'match-pairs', id: `pairs-${node.id}`, signs: coreSigns });
    coreSigns.forEach((s) => testedSignIds.add(s.id));
  }

  // 4. Optional live camera gesture practice for one of the taught signs (or already-mastered gesture sign in this unit)
  const practiceSign =
    coreSigns.find((s) => Boolean(s.localGestureId)) ||
    (node.kind === 'practice'
      ? allNodeSigns.find((s) => Boolean(s.localGestureId) && masteredSet.has(s.id)) ||
        unitMasteredSigns.find((s) => Boolean(s.localGestureId))
      : undefined);
  if (practiceSign) {
    exercises.push({ kind: 'practice-sign', id: `practice-${practiceSign.id}`, sign: practiceSign });
    testedSignIds.add(practiceSign.id);
  }

  // If a tiny 1-word edge case had no quiz, still track the introduced sign
  if (testedSignIds.size === 0 && coreSigns.length > 0) {
    coreSigns.forEach((s) => testedSignIds.add(s.id));
  }

  return { exercises, sessionSignIds: Array.from(testedSignIds) };
}

const MiniSignCanvas: React.FC<{ sign: SignEntry }> = ({ sign }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const [avatar3dTick, setAvatar3dTick] = useState(0);
  useEffect(() => onAvatar3DReady(() => setAvatar3dTick((t) => t + 1)), []);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderSignFrame(ctx, {
      width: canvas.width,
      height: canvas.height,
      sign,
      progress: 0.5,
      showArrows: true,
      showTrail: true,
      showCaption: false,
    });
  }, [sign, avatar3dTick]);

  return <canvas ref={ref} width={480} height={360} className="duo-mini-sign-canvas" />;
};

interface LessonSessionViewProps {
  node: LessonNode;
  initialHearts: number;
  masteredSignIds: string[];
  isReplay?: boolean;
  onExit: () => void;
  onComplete: (result: {
    nodeId: string;
    earnedXp: number;
    accuracy: number;
    bestCombo: number;
    learnedSignIds: string[];
    heartsRemaining: number;
    unlockedUnitId?: string;
  }) => void;
}

export const LessonSessionView: React.FC<LessonSessionViewProps> = ({
  node,
  initialHearts,
  masteredSignIds,
  isReplay = false,
  onExit,
  onComplete,
}) => {
  const isJumpExam = node.kind === 'jump-exam';
  const { exercises: initialQueue, sessionSignIds } = useMemo(
    () => buildLessonExercises(node, masteredSignIds),
    // Snapshot once per mounted session (App passes key={activeLesson.id})
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [node]
  );

  const [queue, setQueue] = useState<Exercise[]>(initialQueue);
  const [stepIdx, setStepIdx] = useState(0);
  const [hearts, setHearts] = useState(isJumpExam ? 3 : Math.max(1, initialHearts));
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [gradedCount, setGradedCount] = useState(0);
  const [muted, setMuted] = useState(() => isSfxMuted());

  const [selectedChoice, setSelectedChoice] = useState<string | number | null>(null);
  const [feedback, setFeedback] = useState<null | { ok: boolean; title: string; detail: string }>(null);
  const [watchSlow, setWatchSlow] = useState(false);

  const [pairLeftSel, setPairLeftSel] = useState<string | null>(null);
  const [pairRightSel, setPairRightSel] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [pairMismatch, setPairMismatch] = useState(false);
  const mismatchTimerRef = useRef<number | null>(null);
  const feedbackRef = useRef(feedback);
  feedbackRef.current = feedback;
  const comboRef = useRef(combo);
  comboRef.current = combo;

  const [practiceCameraOn, setPracticeCameraOn] = useState(false);
  const [practiceDetected, setPracticeDetected] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [outcome, setOutcome] = useState<'playing' | 'passed' | 'failed'>('playing');

  const current = queue[stepIdx];
  const progressPct =
    outcome === 'passed' ? 100 : Math.round((stepIdx / Math.max(1, queue.length)) * 100);

  const stopPracticeCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setPracticeCameraOn(false);
  };

  const clearMismatchTimer = () => {
    if (mismatchTimerRef.current !== null) {
      window.clearTimeout(mismatchTimerRef.current);
      mismatchTimerRef.current = null;
    }
  };

  useEffect(
    () => () => {
      clearMismatchTimer();
      stopPracticeCamera();
    },
    []
  );

  useEffect(() => {
    clearMismatchTimer();
    setSelectedChoice(null);
    setFeedback(null);
    setWatchSlow(false);
    setPairLeftSel(null);
    setPairRightSel(null);
    setMatchedIds([]);
    setPairMismatch(false);
    setPracticeDetected(null);
    stopPracticeCamera();
  }, [stepIdx]);

  const shuffledRightPairs = useMemo(() => {
    if (!current || current.kind !== 'match-pairs') return [];
    return buildDerangedPairs(current.signs, current.id);
  }, [current]);

  useEffect(() => {
    if (!current || current.kind !== 'practice-sign' || !practiceCameraOn) return;
    let cancelled = false;
    let rafId = 0;
    const recognizer = new TemporalSignRecognizer();

    (async () => {
      try {
        const { landmarker } = await getVideoHandLandmarker();
        const loop = (now: number) => {
          if (cancelled) return;
          const v = videoRef.current;
          const c = overlayRef.current;
          if (v && c && v.readyState >= 2) {
            const targetW = v.videoWidth || 640;
            const targetH = v.videoHeight || 480;
            if (c.width !== targetW) c.width = targetW;
            if (c.height !== targetH) c.height = targetH;
            const ctx = c.getContext('2d');
            if (ctx) {
              ctx.clearRect(0, 0, c.width, c.height);
              const det = landmarker.detectForVideo(v, now);
              const hands = (det.landmarks || []) as HandLandmark[][];
              for (const h of hands) drawHandSkeleton(ctx, h, c.width, c.height, true);
              const rec = recognizer.pushFrame(hands, now);
              if (rec) {
                setPracticeDetected(rec.word);
                if (
                  !feedbackRef.current &&
                  (rec.gestureId === current.sign.localGestureId ||
                    rec.word.includes(current.sign.word))
                ) {
                  playCorrectSound();
                  const nextCombo = comboRef.current + 1;
                  setCorrectCount((x) => x + 1);
                  setGradedCount((x) => x + 1);
                  setCombo(nextCombo);
                  setBestCombo((b) => Math.max(b, nextCombo));
                  setFeedback({ ok: true, title: 'OK！', detail: current.sign.word });
                }
              }
            }
          }
          rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);
      } catch {
        // ignore
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [current, practiceCameraOn]);

  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandlerRef.current = (e: KeyboardEvent) => {
    if (outcome !== 'playing' || !current) return;
    if (e.key === 'Enter') {
      // Avoid double-triggering when a native button/link already has focus
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'BUTTON' || activeTag === 'A' || activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
        return;
      }
      e.preventDefault();
      if (feedback) handleNext();
      else if (current.kind === 'introduce') handleNext();
      else if (selectedChoice !== null) handleCheck();
      return;
    }
    if (!feedback && ['1', '2', '3', '4'].includes(e.key)) {
      const idx = Number(e.key) - 1;
      if (current.kind === 'watch-to-meaning' || current.kind === 'word-to-sign') {
        const opt = current.options[idx];
        if (opt) {
          playTapSound();
          setSelectedChoice(opt.id);
        }
      }
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => keyHandlerRef.current(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleCheck = () => {
    if (!current || feedback) return;
    let isCorrect = false;
    let correctLabel = '';
    let detail = '';

    if (current.kind === 'watch-to-meaning' || current.kind === 'word-to-sign') {
      isCorrect = selectedChoice === current.target.id;
      correctLabel = current.target.word;
      detail = `${current.target.handshapeTip} ／ ${current.target.nmmTip}`;
    }

    setGradedCount((g) => g + 1);
    if (isCorrect) {
      playCorrectSound();
      const nextCombo = comboRef.current + 1;
      setCorrectCount((c) => c + 1);
      setCombo(nextCombo);
      setBestCombo((b) => Math.max(b, nextCombo));
      setFeedback({ ok: true, title: '正解！', detail });
    } else {
      playWrongSound();
      setCombo(0);
      const nextHearts = isJumpExam ? Math.max(0, hearts - 1) : Math.max(1, hearts - 1);
      setHearts(nextHearts);

      if (!isJumpExam) {
        setQueue((prev) =>
          prev.length < initialQueue.length + 3
            ? [...prev, { ...current, id: `${current.id}-retry-${prev.length}` }]
            : prev
        );
      }

      setFeedback({ ok: false, title: `正解：${correctLabel}`, detail });
    }
  };

  const handleNext = () => {
    playTapSound();
    if (isJumpExam && hearts <= 0) {
      setOutcome('failed');
      return;
    }
    if (stepIdx + 1 >= queue.length) {
      playLessonCompleteSound();
      setOutcome('passed');
      return;
    }
    setStepIdx((i) => i + 1);
  };

  const handleRetryExam = () => {
    clearMismatchTimer();
    setQueue(initialQueue);
    setStepIdx(0);
    setHearts(3);
    setCombo(0);
    setBestCombo(0);
    setCorrectCount(0);
    setGradedCount(0);
    setFeedback(null);
    setSelectedChoice(null);
    setWatchSlow(false);
    setPairLeftSel(null);
    setPairRightSel(null);
    setMatchedIds([]);
    setPairMismatch(false);
    setOutcome('playing');
  };

  const handlePairTap = (side: 'left' | 'right', id: string) => {
    if (
      !current ||
      current.kind !== 'match-pairs' ||
      pairMismatch ||
      feedback ||
      outcome !== 'playing' ||
      matchedIds.includes(id)
    ) {
      return;
    }
    playTapSound();
    const nextLeft = side === 'left' ? (pairLeftSel === id ? null : id) : pairLeftSel;
    const nextRight = side === 'right' ? (pairRightSel === id ? null : id) : pairRightSel;
    setPairLeftSel(nextLeft);
    setPairRightSel(nextRight);

    if (nextLeft && nextRight) {
      if (nextLeft === nextRight) {
        playMatchSound();
        const updated = [...matchedIds, nextLeft];
        setMatchedIds(updated);
        setPairLeftSel(null);
        setPairRightSel(null);
        if (updated.length === current.signs.length) {
          const nextCombo = comboRef.current + 1;
          setGradedCount((g) => g + 1);
          setCorrectCount((c) => c + 1);
          setCombo(nextCombo);
          setBestCombo((b) => Math.max(b, nextCombo));
          setFeedback({ ok: true, title: 'コンプリート！', detail: '' });
        }
      } else {
        playWrongSound();
        setGradedCount((g) => g + 1);
        setCombo(0);
        const nextHearts = isJumpExam ? Math.max(0, hearts - 1) : hearts;
        if (isJumpExam) {
          setHearts(nextHearts);
        }
        setPairMismatch(true);
        clearMismatchTimer();
        mismatchTimerRef.current = window.setTimeout(() => {
          mismatchTimerRef.current = null;
          setPairMismatch(false);
          setPairLeftSel(null);
          setPairRightSel(null);
          if (isJumpExam && nextHearts <= 0) {
            setOutcome('failed');
          }
        }, 380);
      }
    }
  };

  const handleStartPracticeCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 640, height: 480 },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setPracticeCameraOn(true);
    } catch {
      setPracticeDetected('カメラ未検出 — デモ判定を利用可能');
    }
  };

  const handleDemoPracticePass = () => {
    if (!current || current.kind !== 'practice-sign' || feedback) return;
    const preset = (current.sign.localGestureId || 'flat_hand') as
      | 'ok_sign'
      | 'thumbs_up'
      | 'peace_two'
      | 'point_one'
      | 'stop_palm'
      | 'flat_hand';
    const res = classifyHandLandmarks(generateDemoHandLandmarks(preset, 0));
    playCorrectSound();
    const nextCombo = comboRef.current + 1;
    setCorrectCount((c) => c + 1);
    setGradedCount((g) => g + 1);
    setCombo(nextCombo);
    setBestCombo((b) => Math.max(b, nextCombo));
    setFeedback({ ok: true, title: 'OK！', detail: res?.handshapeLabel || current.sign.word });
  };

  // Exam Failed Screen
  if (outcome === 'failed') {
    return (
      <div className="duo-lesson-shell">
        <div className="duo-complete-screen">
          <TewaMascot mood="encouraging" size={132} />
          <h1 className="duo-complete-title" style={{ color: '#DC2626' }}>
            飛び級試験 不合格
          </h1>
          <p className="duo-complete-sub">3回ミスで終了。前のユニットで練習するか再挑戦しよう。</p>
          <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>
            <button
              type="button"
              className="duo-cta-btn"
              style={{ width: 180, background: '#1CB0F6', boxShadow: '0 4px 0 #1488C4' }}
              onClick={handleRetryExam}
            >
              <RotateCcw size={16} /> 再挑戦
            </button>
            <button
              type="button"
              className="btn btn-outline"
              style={{ minWidth: 140 }}
              onClick={onExit}
            >
              戻る
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Lesson / Exam Complete Screen
  if (outcome === 'passed') {
    const accuracy = gradedCount > 0 ? Math.round((correctCount / gradedCount) * 100) : 100;
    const comboBonus = Math.min(15, bestCombo * 3);
    const baseReward = isReplay ? Math.round(node.xpReward / 2) : node.xpReward;
    const earnedXp = baseReward + comboBonus;

    return (
      <div className="duo-lesson-shell">
        <div className="duo-complete-screen">
          <TewaMascot mood="cheering" size={138} />
          <h1 className="duo-complete-title">
            {isJumpExam ? '飛び級試験 合格！' : 'クリア！'}
          </h1>

          <div className="duo-complete-cards">
            <div className="duo-score-box gold">
              <div className="duo-score-label">XP</div>
              <div className="duo-score-val">
                <Zap size={20} fill="currentColor" /> +{earnedXp}
              </div>
            </div>
            <div className="duo-score-box green">
              <div className="duo-score-label">正確率</div>
              <div className="duo-score-val">
                <Target size={20} /> {accuracy}%
              </div>
            </div>
            <div className="duo-score-box orange">
              <div className="duo-score-label">コンボ</div>
              <div className="duo-score-val">
                <Flame size={20} fill="currentColor" /> {bestCombo}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="duo-cta-btn"
            style={{
              maxWidth: 300,
              background: '#58CC02',
              boxShadow: '0 5px 0 #46A302',
              fontSize: '1.02rem',
              padding: '14px 22px',
            }}
            onClick={() =>
              onComplete({
                nodeId: node.id,
                earnedXp,
                accuracy,
                bestCombo,
                learnedSignIds: sessionSignIds,
                heartsRemaining: hearts,
                unlockedUnitId: node.targetUnitId,
              })
            }
          >
            {isJumpExam ? <KeyRound size={18} /> : <Trophy size={18} />}
            {isJumpExam ? '次のユニットへ' : '続ける'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="duo-lesson-shell">
      <header className="duo-lesson-header">
        <button type="button" className="icon-btn" onClick={onExit} aria-label="終了">
          <X size={20} />
        </button>

        <div className="duo-lesson-progress-track">
          <div
            className="duo-lesson-progress-fill"
            style={{
              width: `${Math.max(6, progressPct)}%`,
              background: isJumpExam ? '#FFC800' : '#58CC02',
            }}
          >
            <div className="duo-lesson-progress-shine" />
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {isJumpExam && (
            <span className="badge" style={{ background: '#FFF4E0', color: '#B45309' }}>
              <KeyRound size={13} /> 飛び級試験
            </span>
          )}
          {combo >= 2 && (
            <span className="duo-combo-badge">
              <Flame size={14} fill="currentColor" /> {combo}
            </span>
          )}
          <span className="duo-heart-badge">
            <Heart size={18} color="#FF4B4B" fill="#FF4B4B" /> {hearts}
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              setSfxMuted(next);
            }}
            aria-label="効果音切替"
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>
      </header>

      <main className="duo-lesson-body">
        {current?.kind === 'introduce' && (
          <div className="duo-exercise-wrap">
            <h2 className="duo-exercise-heading">{current.sign.word}</h2>
            <div className="two-col-grid">
              <SignAvatarPlayer signs={[current.sign]} showExportControls={false} />
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {current.sign.compoundGloss && (
                  <div className="tip-item" style={{ background: '#EEF2FF', borderColor: '#C7D2FE' }}>
                    <div className="tip-label" style={{ color: '#4338CA' }}>複合手話</div>
                    <div style={{ fontWeight: 700 }}>{current.sign.compoundGloss}</div>
                  </div>
                )}
                <div className="tip-item">
                  <div className="tip-label">手形</div>
                  <div>{current.sign.handshapeTip}</div>
                </div>
                <div className="tip-item">
                  <div className="tip-label">動き</div>
                  <div>{current.sign.motionTip}</div>
                </div>
                <div className="tip-item" style={{ background: '#EFFAE6', borderColor: '#B8E986' }}>
                  <div className="tip-label" style={{ color: '#46A302' }}>表情 (NMM)</div>
                  <div>{current.sign.nmmTip}</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {current?.kind === 'watch-to-meaning' && (
          <div className="duo-exercise-wrap">
            <h2 className="duo-exercise-heading">この手話は？</h2>
            <div className="duo-watch-grid">
              <div>
                <SignAvatarPlayer
                  key="watch-to-meaning-player"
                  signs={[
                    {
                      ...current.target,
                      id: `quiz_hidden_${current.id}`,
                      word: '？',
                      reading: '',
                      durationMs: watchSlow ? current.target.durationMs * 1.9 : current.target.durationMs,
                    },
                  ]}
                  compact
                  showExportControls={false}
                />
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <button
                    type="button"
                    className={`btn ${!watchSlow ? 'btn-teal' : 'btn-outline'}`}
                    style={{ flex: 1 }}
                    onClick={() => setWatchSlow(false)}
                  >
                    <Play size={15} /> 1.0x
                  </button>
                  <button
                    type="button"
                    className={`btn ${watchSlow ? 'btn-primary' : 'btn-outline'}`}
                    style={{ flex: 1 }}
                    onClick={() => setWatchSlow(true)}
                  >
                    <Turtle size={16} /> 0.5x
                  </button>
                </div>
              </div>

              <div className="duo-choices-grid">
                {current.options.map((opt, idx) => {
                  const isSel = selectedChoice === opt.id;
                  const showCorrect = feedback && opt.id === current.target.id;
                  const showWrong = feedback && isSel && opt.id !== current.target.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={Boolean(feedback)}
                      className={`duo-choice-tile ${isSel ? 'selected' : ''} ${showCorrect ? 'correct' : ''} ${showWrong ? 'wrong' : ''}`}
                      onClick={() => {
                        playTapSound();
                        setSelectedChoice(opt.id);
                      }}
                    >
                      <span className="duo-key-cap">{idx + 1}</span>
                      <span style={{ fontWeight: 800, fontSize: '1.08rem' }}>{opt.word}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {current?.kind === 'word-to-sign' && (
          <div className="duo-exercise-wrap">
            <h2 className="duo-exercise-heading">
              「<span style={{ color: '#E05A47' }}>{current.target.word}</span>」はどれ？
            </h2>
            <div className="duo-visual-choices-grid">
              {current.options.map((opt, idx) => {
                const isSel = selectedChoice === opt.id;
                const showCorrect = feedback && opt.id === current.target.id;
                const showWrong = feedback && isSel && opt.id !== current.target.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={Boolean(feedback)}
                    className={`duo-visual-tile ${isSel ? 'selected' : ''} ${showCorrect ? 'correct' : ''} ${showWrong ? 'wrong' : ''}`}
                    onClick={() => {
                      playTapSound();
                      setSelectedChoice(opt.id);
                    }}
                  >
                    <MiniSignCanvas sign={opt} />
                    <div className="duo-visual-tile-foot">
                      <span className="duo-key-cap">{idx + 1}</span>
                      <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                        {Array.from(new Set([opt.word, ...opt.aliases.filter((a) => a.length >= 2)]))
                          .sort((a, b) => b.length - a.length)
                          .reduce((acc, term) => acc.split(term).join('○○'), opt.handshapeTip)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {current?.kind === 'match-pairs' && (
          <div className="duo-exercise-wrap">
            <h2 className="duo-exercise-heading">単語と手話のペアを選ぼう</h2>
            <div className={`duo-pairs-grid duo-pairs-visual-layout ${pairMismatch ? 'shake' : ''}`}>
              <div className="duo-pairs-col duo-pairs-words">
                {current.signs.map((s) => {
                  const matched = matchedIds.includes(s.id);
                  const active = pairLeftSel === s.id;
                  const wrong = pairMismatch && active;
                  return (
                    <button
                      key={`l-${s.id}`}
                      type="button"
                      disabled={matched}
                      aria-pressed={active}
                      className={`duo-choice-tile ${active && !wrong ? 'selected' : ''} ${wrong ? 'wrong' : ''} ${matched ? 'matched' : ''}`}
                      onClick={() => handlePairTap('left', s.id)}
                    >
                      <span className="duo-pair-word-label">{s.word}</span>
                    </button>
                  );
                })}
              </div>
              <div className="duo-pairs-visuals">
                {shuffledRightPairs.map((s, idx) => {
                  const matched = matchedIds.includes(s.id);
                  const active = pairRightSel === s.id;
                  const wrong = pairMismatch && active;
                  return (
                    <button
                      key={`r-${s.id}`}
                      type="button"
                      disabled={matched}
                      aria-pressed={active}
                      aria-label={matched ? `${s.word}（一致）` : `手話カード ${idx + 1}`}
                      className={`duo-pair-visual-tile ${active && !wrong ? 'selected' : ''} ${wrong ? 'wrong' : ''} ${matched ? 'matched' : ''}`}
                      onClick={() => handlePairTap('right', s.id)}
                    >
                      <MiniSignCanvas sign={s} />
                      {matched && (
                        <span className="duo-pair-matched-pill">✓ {s.word}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {current?.kind === 'practice-sign' && (
          <div className="duo-exercise-wrap">
            <h2 className="duo-exercise-heading">「{current.sign.word}」をやってみよう</h2>
            <div className="two-col-grid">
              <SignAvatarPlayer signs={[current.sign]} compact showExportControls={false} />
              <div className="card">
                <div className="camera-stage" style={{ aspectRatio: '4 / 3' }}>
                  <video ref={videoRef} className="camera-video" muted playsInline />
                  <canvas ref={overlayRef} className="camera-overlay-canvas" />
                  {!practiceCameraOn && (
                    <div style={{ textAlign: 'center', color: '#fff', padding: 16, zIndex: 2 }}>
                      <TewaMascot mood="happy" size={70} />
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, marginTop: 6 }}>
                        {current.sign.handshapeTip}
                      </div>
                    </div>
                  )}
                </div>

                {practiceDetected && (
                  <div className="alert-box alert-info" style={{ marginTop: 10 }}>
                    {practiceDetected}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                  {!practiceCameraOn && (
                    <button type="button" className="btn btn-teal" style={{ flex: 1 }} onClick={handleStartPracticeCamera}>
                      <Camera size={16} /> カメラ
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: 1 }}
                    onClick={handleDemoPracticePass}
                    disabled={Boolean(feedback)}
                  >
                    <Sparkles size={16} /> デモ判定
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      <footer
        className={`duo-lesson-footer ${feedback ? (feedback.ok ? 'feedback-ok' : 'feedback-ng') : ''}`}
      >
        <div className="duo-footer-inner">
          {feedback ? (
            <>
              <div className="duo-feedback-content">
                {feedback.ok ? (
                  <CheckCircle2 size={30} color="#46A302" />
                ) : (
                  <XCircle size={30} color="#EA2B2B" />
                )}
                <div>
                  <div className="duo-feedback-title">{feedback.title}</div>
                  {feedback.detail && <div className="duo-feedback-detail">{feedback.detail}</div>}
                </div>
              </div>
              <button
                type="button"
                className="duo-cta-btn"
                style={{
                  width: 'auto',
                  minWidth: 160,
                  background: feedback.ok ? '#58CC02' : '#FF4B4B',
                  boxShadow: `0 4px 0 ${feedback.ok ? '#46A302' : '#CC3333'}`,
                }}
                onClick={handleNext}
              >
                次へ
              </button>
            </>
          ) : current?.kind === 'introduce' ? (
            <button
              type="button"
              className="duo-cta-btn"
              style={{ marginLeft: 'auto', width: 'auto', minWidth: 170, background: '#58CC02', boxShadow: '0 4px 0 #46A302' }}
              onClick={handleNext}
            >
              次へ
            </button>
          ) : current?.kind === 'practice-sign' ? (
            <button type="button" className="btn btn-outline" onClick={handleNext}>
              <SkipForward size={16} /> スキップ
            </button>
          ) : current?.kind === 'match-pairs' ? (
            <div style={{ width: '100%', textAlign: 'center', fontWeight: 700, color: 'var(--text-secondary)' }}>
              残り {current.signs.length - matchedIds.length} ペア
            </div>
          ) : (
            <button
              type="button"
              className="duo-cta-btn"
              disabled={selectedChoice === null}
              style={{
                marginLeft: 'auto',
                width: 'auto',
                minWidth: 170,
                background: selectedChoice !== null ? '#58CC02' : '#E5E0D5',
                color: selectedChoice !== null ? '#FFFFFF' : '#94A3B8',
                boxShadow: selectedChoice !== null ? '0 4px 0 #46A302' : 'none',
              }}
              onClick={handleCheck}
            >
              確認
            </button>
          )}
        </div>
      </footer>
    </div>
  );
};
