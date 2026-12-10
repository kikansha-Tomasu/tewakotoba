import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  FlipHorizontal2,
  ArrowUpRight,
  Download,
  Film,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
} from 'lucide-react';
import type { SignEntry } from '../data/signDictionary';
import {
  exportSignCardPng,
  exportSignStoryboardPng,
  generateSignWebMVideo,
  isVideoExporting,
  renderSignDiagramCanvas,
  renderSignFrame,
  renderSignTransitionFrame,
} from '../utils/signCanvasRenderer';
import {
  captureAvatar3DState,
  createAvatar3DStateSnapshot,
  onAvatar3DReady,
  type Avatar3DStateSnapshot,
} from '../utils/sign3dRenderer';

function needsLoopBridge(sign: SignEntry): boolean {
  const kfs = sign.keyframes;
  if (!kfs || kfs.length < 2) return false;
  const a = kfs[0];
  const b = kfs[kfs.length - 1];
  if (a.left.shape !== b.left.shape || a.right.shape !== b.right.shape) return true;
  const distL = Math.hypot(a.left.x - b.left.x, a.left.y - b.left.y);
  const distR = Math.hypot(a.right.x - b.right.x, a.right.y - b.right.y);
  const rotDiff = Math.abs(a.left.rot - b.left.rot) + Math.abs(a.right.rot - b.right.rot);
  const headDiff = Math.abs((a.headNod ?? 0) - (b.headNod ?? 0)) + Math.abs((a.headTilt ?? 0) - (b.headTilt ?? 0)) * 0.05;
  return distL > 0.005 || distR > 0.005 || rotDiff > 1 || headDiff > 0.015;
}

interface TimelineState {
  phase: 'play' | 'transition';
  signIdx: number;
  progress: number;
  transitionT: number;
  transitionDurationMs: number;
  fromSign: SignEntry | null;
  fromProgress: number;
  fromSnapshot: Avatar3DStateSnapshot;
  useSnapshot: boolean;
  toSign: SignEntry | null;
  toIdx: number;
  notifiedMidpoint: boolean;
  continuousTimeSec: number;
  lastRenderedSign: SignEntry | null;
  lastRenderedProgress: number;
}

interface SignAvatarPlayerProps {
  signs: SignEntry[];
  activeIndex?: number;
  onActiveIndexChange?: (idx: number) => void;
  compact?: boolean;
  showExportControls?: boolean;
}

export const SignAvatarPlayer: React.FC<SignAvatarPlayerProps> = ({
  signs,
  activeIndex = 0,
  onActiveIndexChange,
  compact = false,
  showExportControls = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const exportTimerRef = useRef<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<number>(1);
  const [mirror, setMirror] = useState(false);
  const [showArrows, setShowArrows] = useState(true);
  const [currentIdx, setCurrentIdx] = useState(activeIndex);
  const [viewMode, setViewMode] = useState<'avatar' | 'diagram'>('avatar');
  const [replayNonce, setReplayNonce] = useState(0);
  const [avatar3dTick, setAvatar3dTick] = useState(0);
  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const safeIdx = Math.min(currentIdx, Math.max(0, signs.length - 1));
  const currentSign = signs[safeIdx];
  const isQuizHidden = Boolean(currentSign?.id.startsWith('quiz_hidden_'));
  const effectiveViewMode: 'avatar' | 'diagram' = isQuizHidden ? 'avatar' : viewMode;

  // Persistent refs for uninterrupted 60fps coarticulation timeline (no rAF reset on speed/mirror/chip change!)
  const signsRef = useRef(signs);
  signsRef.current = signs;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const mirrorRef = useRef(mirror);
  mirrorRef.current = mirror;
  const showArrowsRef = useRef(showArrows);
  showArrowsRef.current = showArrows;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const onActiveIndexChangeRef = useRef(onActiveIndexChange);
  onActiveIndexChangeRef.current = onActiveIndexChange;

  const timelineRef = useRef<TimelineState | null>(null);
  if (!timelineRef.current) {
    timelineRef.current = {
      phase: 'play',
      signIdx: safeIdx,
      progress: 0,
      transitionT: 0,
      transitionDurationMs: 320,
      fromSign: null,
      fromProgress: 1,
      fromSnapshot: createAvatar3DStateSnapshot(),
      useSnapshot: false,
      toSign: null,
      toIdx: safeIdx,
      notifiedMidpoint: false,
      continuousTimeSec: 0,
      lastRenderedSign: null,
      lastRenderedProgress: 0,
    };
  }

  const startSmoothJumpTo = (targetIdx: number, targetSign: SignEntry, durationMs = 280, forcePlay = false) => {
    const tl = timelineRef.current!;
    // When paused (and not explicitly hitting Replay), jump cleanly to the target sign's clear key pose
    // and force an immediate redraw so quiz questions & chip clicks NEVER freeze on the previous sign!
    if (!isPlayingRef.current && !forcePlay) {
      tl.phase = 'play';
      tl.signIdx = targetIdx;
      tl.progress = 0.48;
      tl.transitionT = 0;
      tl.useSnapshot = false;
      setReplayNonce((n) => n + 1);
      return;
    }

    const isSameAtStart =
      tl.phase === 'play' &&
      tl.lastRenderedSign &&
      tl.lastRenderedSign.id === targetSign.id &&
      tl.lastRenderedProgress <= 0.005;
    if (tl.lastRenderedSign && !isSameAtStart) {
      const captured = captureAvatar3DState(tl.fromSnapshot);
      tl.phase = 'transition';
      tl.fromSign = tl.lastRenderedSign;
      tl.fromProgress = tl.lastRenderedProgress;
      tl.useSnapshot = captured;
      tl.toSign = targetSign;
      tl.toIdx = targetIdx;
      tl.transitionT = 0;
      tl.transitionDurationMs = durationMs;
      tl.notifiedMidpoint = true; // UI badge already updates immediately on explicit jump
    } else {
      tl.phase = 'play';
      tl.signIdx = targetIdx;
      tl.progress = 0;
      tl.useSnapshot = false;
    }
  };

  const showTimedToast = (msg: string, ms = 2600) => {
    setExportMessage(msg);
    if (exportTimerRef.current !== null) window.clearTimeout(exportTimerRef.current);
    exportTimerRef.current = window.setTimeout(() => {
      exportTimerRef.current = null;
      setExportMessage(null);
    }, ms);
  };

  useEffect(() => onAvatar3DReady(() => setAvatar3dTick((t) => t + 1)), []);

  useEffect(
    () => () => {
      if (exportTimerRef.current !== null) window.clearTimeout(exportTimerRef.current);
    },
    []
  );

  // Sync external activeIndex / signs sequence changes smoothly without teleporting!
  const signsKey = signs.map((s) => s.id).join('|');
  const prevSignsKeyRef = useRef(signsKey);
  const prevActiveIndexRef = useRef(activeIndex);
  useEffect(() => {
    const clamped = Math.min(activeIndex, Math.max(0, signs.length - 1));
    const targetSign = signs[clamped];
    const sequenceChanged = prevSignsKeyRef.current !== signsKey;
    const indexChanged = prevActiveIndexRef.current !== activeIndex;
    prevSignsKeyRef.current = signsKey;
    prevActiveIndexRef.current = activeIndex;

    if (!targetSign) {
      const tl = timelineRef.current!;
      tl.phase = 'play';
      tl.signIdx = 0;
      tl.progress = 0;
      tl.fromSign = null;
      tl.toSign = null;
      tl.useSnapshot = false;
      tl.fromSnapshot.valid = false;
      tl.lastRenderedSign = null;
      tl.lastRenderedProgress = 0;
      setCurrentIdx(0);
      return;
    }

    if (!sequenceChanged && !indexChanged) return;

    setCurrentIdx(clamped);

    const tl = timelineRef.current!;
    if (sequenceChanged) {
      startSmoothJumpTo(clamped, targetSign, 260);
    } else if (tl.phase === 'play' && tl.signIdx !== clamped) {
      startSmoothJumpTo(clamped, targetSign, 260);
    } else if (tl.phase === 'transition' && tl.toIdx !== clamped) {
      startSmoothJumpTo(clamped, targetSign, 260);
    }
  }, [activeIndex, signsKey, signs]);

  useEffect(() => {
    if (isQuizHidden && viewMode === 'diagram') {
      setViewMode('avatar');
    }
  }, [isQuizHidden, viewMode]);

  // Unified 3-step illustrated diagram mode (never redundantly re-renders on speed/playback changes)
  useEffect(() => {
    if (!currentSign || effectiveViewMode !== 'diagram') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderSignDiagramCanvas(ctx, {
      width: canvas.width,
      height: canvas.height,
      sign: currentSign,
      mirror,
      showArrows,
    });
  }, [currentSign, effectiveViewMode, mirror, showArrows, avatar3dTick]);

  // Uninterrupted 60fps realistic animation loop with zero-teleport sign-to-sign & loop coarticulation
  useEffect(() => {
    if (signs.length === 0 || effectiveViewMode !== 'avatar') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastNow = performance.now();

    const drawCurrentFrame = () => {
      const seq = signsRef.current;
      if (seq.length === 0) return;
      const tl = timelineRef.current!;
      const mir = mirrorRef.current;
      const arr = showArrowsRef.current;

      if (tl.phase === 'transition' && tl.fromSign && tl.toSign) {
        renderSignTransitionFrame(ctx, {
          width: canvas.width,
          height: canvas.height,
          fromSign: tl.fromSign,
          fromProgress: tl.fromProgress,
          fromSnapshot: tl.useSnapshot ? tl.fromSnapshot : undefined,
          toSign: tl.toSign,
          toProgress: 0,
          transitionT: tl.transitionT,
          mirror: mir,
          showCaption: false,
          continuousTimeSec: tl.continuousTimeSec,
        });
        tl.lastRenderedSign = tl.transitionT < 0.5 ? tl.fromSign : tl.toSign;
        tl.lastRenderedProgress = tl.transitionT < 0.5 ? tl.fromProgress : 0;
      } else {
        const idx = Math.min(tl.signIdx, seq.length - 1);
        const active = seq[idx];
        const prog = tl.progress;
        renderSignFrame(ctx, {
          width: canvas.width,
          height: canvas.height,
          sign: active,
          progress: prog,
          mirror: mir,
          showArrows: arr,
          showTrail: true,
          showCaption: false,
          continuousTimeSec: tl.continuousTimeSec,
        });
        tl.lastRenderedSign = active;
        tl.lastRenderedProgress = prog;
      }
    };

    const tick = (now: number) => {
      // Yield singleton WebGL buffer cleanly while 720p/1080p HD video export is actively encoding
      if (isVideoExporting()) {
        lastNow = now;
        if (isPlayingRef.current) rafId = requestAnimationFrame(tick);
        return;
      }

      const dtMs = Math.max(0, Math.min(50, now - lastNow));
      lastNow = now;
      const seq = signsRef.current;
      const tl = timelineRef.current!;
      const sp = speedRef.current;

      if (isPlayingRef.current && seq.length > 0) {
        tl.continuousTimeSec += dtMs / 1000;

        if (tl.phase === 'transition' && tl.fromSign && tl.toSign) {
          const tDur = Math.max(150, tl.transitionDurationMs / Math.max(0.5, sp));
          tl.transitionT += dtMs / tDur;
          if (!tl.notifiedMidpoint && tl.transitionT >= 0.5) {
            tl.notifiedMidpoint = true;
            setCurrentIdx(tl.toIdx);
            onActiveIndexChangeRef.current?.(tl.toIdx);
          }
          if (tl.transitionT >= 1) {
            tl.phase = 'play';
            tl.signIdx = Math.min(tl.toIdx, seq.length - 1);
            tl.progress = 0;
            tl.transitionT = 0;
            tl.useSnapshot = false;
            if (!tl.notifiedMidpoint) {
              tl.notifiedMidpoint = true;
              setCurrentIdx(tl.signIdx);
              onActiveIndexChangeRef.current?.(tl.signIdx);
            }
          }
        } else {
          const idx = Math.min(tl.signIdx, seq.length - 1);
          const active = seq[idx];
          const duration = Math.max(600, active.durationMs / sp);
          tl.progress += dtMs / duration;

          if (tl.progress >= 1) {
            if (seq.length > 1) {
              const nextIdx = (idx + 1) % seq.length;
              tl.phase = 'transition';
              tl.fromSign = active;
              tl.fromProgress = 1;
              tl.useSnapshot = false;
              tl.toSign = seq[nextIdx];
              tl.toIdx = nextIdx;
              tl.transitionT = 0;
              tl.transitionDurationMs = nextIdx === 0 ? 360 : 320;
              tl.notifiedMidpoint = false;
              tl.progress = 1;
            } else if (needsLoopBridge(active)) {
              // Single-sign smooth loop return (eliminates end->start teleport!)
              tl.phase = 'transition';
              tl.fromSign = active;
              tl.fromProgress = 1;
              tl.useSnapshot = false;
              tl.toSign = active;
              tl.toIdx = 0;
              tl.transitionT = 0;
              tl.transitionDurationMs = 300;
              tl.notifiedMidpoint = true;
              tl.progress = 1;
            } else {
              tl.progress = tl.progress % 1;
            }
          }
        }
      }

      drawCurrentFrame();

      if (isPlayingRef.current) {
        rafId = requestAnimationFrame(tick);
      }
    };

    drawCurrentFrame();
    if (isPlaying) {
      rafId = requestAnimationFrame(tick);
    }

    return () => cancelAnimationFrame(rafId);
  }, [signsKey, signs.length, isPlaying, effectiveViewMode, replayNonce, avatar3dTick, mirror, showArrows]);

  const handleDownloadPng = () => {
    if (!currentSign) return;
    const dataUrl = exportSignCardPng(currentSign, { mirror, showArrows });
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `tewakotoba_${currentSign.romaji}.png`;
    a.click();
    if (!isExportingVideo) showTimedToast('PNGカード図解を保存しました');
  };

  const handleDownloadStoryboard = () => {
    if (!currentSign) return;
    const dataUrl = exportSignStoryboardPng(currentSign, { mirror, showArrows });
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `tewakotoba_${currentSign.romaji}_3step.png`;
    a.click();
    if (!isExportingVideo) showTimedToast('3ステップ図解ポスターを保存しました');
  };

  const handleExportVideo = async () => {
    if (signs.length === 0 || isExportingVideo) return;
    setIsExportingVideo(true);
    if (exportTimerRef.current !== null) {
      window.clearTimeout(exportTimerRef.current);
      exportTimerRef.current = null;
    }
    setExportMessage('HD手話動画を生成中...');
    try {
      const { url, ext } = await generateSignWebMVideo(signs, {
        width: 1280,
        height: 720,
        fps: 30,
        includeIntro: true,
        includeSlowReplay: signs.length <= 2,
        includeAudioCues: true,
      });
      const a = document.createElement('a');
      a.href = url;
      a.download = `tewakotoba_${signs[0].romaji}.${ext}`;
      a.click();
      showTimedToast(`HD動画(.${ext})をダウンロードしました！`, 3500);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (e) {
      showTimedToast(e instanceof Error ? e.message : '動画生成に失敗しました', 3500);
    } finally {
      setIsExportingVideo(false);
    }
  };

  if (!currentSign) {
    return (
      <div className="avatar-empty-state">
        <p>日本語を入力すると手話を実演します。</p>
      </div>
    );
  }

  return (
    <div className={`avatar-player-card ${compact ? 'compact' : ''}`}>
      <div className="avatar-stage">
        <canvas
          ref={canvasRef}
          width={compact ? 720 : 960}
          height={compact ? 560 : 720}
          className="avatar-canvas"
        />

        <div className="avatar-overlay-top">
          <span className="sign-pill-badge">{currentSign.word}</span>
          {!isQuizHidden && (
            <div className="mode-pill-switch" role="group" aria-label="表示切替">
              <button
                type="button"
                className={viewMode === 'avatar' ? 'active' : ''}
                onClick={() => setViewMode('avatar')}
              >
                <Film size={14} /> アニメ
              </button>
              <button
                type="button"
                className={viewMode === 'diagram' ? 'active' : ''}
                onClick={() => setViewMode('diagram')}
              >
                <LayoutGrid size={14} /> 図解
              </button>
            </div>
          )}
        </div>

        {signs.length > 1 && (
          <div className="sequence-strip">
            {signs.map((s, idx) => (
              <button
                key={`${s.id}-${idx}`}
                type="button"
                className={`seq-chip ${idx === safeIdx ? 'active' : ''}`}
                onClick={() => {
                  setCurrentIdx(idx);
                  onActiveIndexChange?.(idx);
                  if (signs[idx]) startSmoothJumpTo(idx, signs[idx], 260);
                }}
              >
                {s.word}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="avatar-controls">
        <div className="control-group">
          <button
            type="button"
            className="icon-btn primary-icon"
            onClick={() => {
              if (viewMode === 'diagram') {
                setViewMode('avatar');
                setIsPlaying(true);
              } else {
                setIsPlaying((p) => !p);
              }
            }}
            title={isPlaying && viewMode === 'avatar' ? '一時停止' : '再生'}
            aria-label={isPlaying && viewMode === 'avatar' ? '一時停止' : '再生'}
          >
            {isPlaying && viewMode === 'avatar' ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              setCurrentIdx(0);
              onActiveIndexChange?.(0);
              if (signs[0]) startSmoothJumpTo(0, signs[0], 260, true);
              setViewMode('avatar');
              setIsPlaying(true);
              setReplayNonce((n) => n + 1);
            }}
            title="最初から再生"
            aria-label="最初から再生"
          >
            <RotateCcw size={16} />
          </button>

          <div className="speed-group" aria-label="再生速度">
            {[0.5, 1, 1.5].map((sp) => (
              <button
                key={sp}
                type="button"
                className={`speed-btn ${speed === sp ? 'active' : ''}`}
                onClick={() => setSpeed(sp)}
              >
                {sp}x
              </button>
            ))}
          </div>
        </div>

        <div className="control-group">
          <button
            type="button"
            className={`toggle-btn ${mirror ? 'active' : ''}`}
            onClick={() => setMirror((m) => !m)}
            title="鏡モード（練習用に左右反転）"
          >
            <FlipHorizontal2 size={15} /> 鏡
          </button>
          <button
            type="button"
            className={`toggle-btn ${showArrows ? 'active' : ''}`}
            onClick={() => setShowArrows((a) => !a)}
            title="動きの矢印を表示"
          >
            <ArrowUpRight size={15} /> 矢印
          </button>
        </div>
      </div>

      {showExportControls && !isQuizHidden && (
        <div className="avatar-export-bar">
          <button type="button" className="export-btn" onClick={handleDownloadStoryboard}>
            <LayoutGrid size={15} /> 3ステップ図解PNG
          </button>
          <button type="button" className="export-btn" onClick={handleDownloadPng}>
            <ImageIcon size={15} /> カードPNG
          </button>
          <button
            type="button"
            className="export-btn accent"
            onClick={handleExportVideo}
            disabled={isExportingVideo}
          >
            {isExportingVideo ? <Loader2 size={15} className="spin" /> : <Download size={15} />}
            {isExportingVideo ? 'HD動画生成中...' : 'HDお手本動画を生成'}
          </button>
          {exportMessage && <span className="export-toast">{exportMessage}</span>}
        </div>
      )}
    </div>
  );
};
