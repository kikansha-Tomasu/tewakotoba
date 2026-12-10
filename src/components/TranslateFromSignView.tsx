import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Sparkles,
  Upload,
  Volume2,
  Trash2,
  Loader2,
  PlayCircle,
  Cpu,
  RotateCcw,
} from 'lucide-react';
import {
  TemporalSignRecognizer,
  analyzeUploadedMediaLocally,
  classifyHandLandmarks,
  drawHandSkeleton,
  generateDemoHandLandmarks,
  getVideoHandLandmarker,
  type HandLandmark,
  type LocalRecognitionResult,
} from '../utils/handTracker';
import {
  getSelectedVlmId,
  localAi,
  type LocalVisionRecognitionResult,
  type ModelLoadProgress,
} from '../utils/localAiEngine';
import { ModelProgressCard } from './ModelProgressCard';

interface TranslateFromSignViewProps {
  onOpenModels: () => void;
}

type DemoPreset = 'ok_sign' | 'thumbs_up' | 'peace_two' | 'point_one' | 'stop_palm' | 'flat_hand';

const DEMO_PRESETS: Array<{ id: DemoPreset; label: string }> = [
  { id: 'flat_hand', label: 'ありがとう' },
  { id: 'ok_sign', label: '大丈夫' },
  { id: 'thumbs_up', label: 'はい' },
  { id: 'stop_palm', label: '待って' },
  { id: 'peace_two', label: '2' },
  { id: 'point_one', label: 'もう一度' },
];

interface HistoryItem {
  id: string;
  text: string;
  source: 'mediapipe' | 'vlm';
  time: string;
}

export const TranslateFromSignView: React.FC<TranslateFromSignViewProps> = ({ onOpenModels }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recognizerRef = useRef(new TemporalSignRecognizer());
  const analysisReqIdRef = useRef(0);
  const cameraReqIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const resetNoticeTimerRef = useRef<number | null>(null);
  const lastDemoKeyRef = useRef('');

  const [mode, setMode] = useState<'demo' | 'camera'>('demo');
  const [demoPreset, setDemoPreset] = useState<DemoPreset>('flat_hand');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStatus, setCameraStatus] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  const [liveResult, setLiveResult] = useState<LocalRecognitionResult | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const autoSpeakRef = useRef(autoSpeak);
  autoSpeakRef.current = autoSpeak;
  const [history, setHistory] = useState<HistoryItem[]>([]);

  const [vlmResult, setVlmResult] = useState<LocalVisionRecognitionResult | null>(null);
  const [uploadPreviewUrl, setUploadPreviewUrl] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [vlmProgress, setVlmProgress] = useState<ModelLoadProgress | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  useEffect(() => {
    return localAi.onProgress((p) => {
      if (p.target === 'vlm') setVlmProgress(p);
    });
  }, []);

  const speakText = (text: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ja-JP';
    window.speechSynthesis.speak(u);
  };

  const addHistory = (text: string, source: 'mediapipe' | 'vlm') => {
    setHistory((prev) => {
      if (prev[0]?.text === text && prev[0]?.source === source) return prev;
      const now = new Date();
      const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      return [{ id: `${Date.now()}`, text, source, time }, ...prev].slice(0, 10);
    });
    if (autoSpeakRef.current) speakText(text);
  };

  useEffect(() => {
    if (mode !== 'demo') return;
    let rafId = 0;
    const start = performance.now();
    lastDemoKeyRef.current = '';

    const loop = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.fillStyle = '#141923';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          const landmarks = generateDemoHandLandmarks(demoPreset, (now - start) / 1000);
          drawHandSkeleton(ctx, landmarks, canvas.width, canvas.height, false);
          const classified = classifyHandLandmarks(landmarks);
          if (classified) {
            const key = `${classified.word}:${Math.round(classified.confidence * 100)}`;
            if (key !== lastDemoKeyRef.current) {
              lastDemoKeyRef.current = key;
              setLiveResult(classified);
            }
          }
        }
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [mode, demoPreset]);

  useEffect(() => {
    if (mode !== 'camera' || !cameraActive) return;
    let cancelled = false;
    let rafId = 0;
    let lastVideoTime = -1;
    let lastCommitTime = 0;

    recognizerRef.current.reset();

    (async () => {
      setCameraStatus('GPU 初期化中...');
      try {
        const { landmarker, delegate } = await getVideoHandLandmarker();
        if (cancelled) return;
        setCameraStatus(`MediaPipe ${delegate}`);

        const loop = (now: number) => {
          if (cancelled) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (video && canvas && video.readyState >= 2) {
            if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
              canvas.width = video.videoWidth || 640;
              canvas.height = video.videoHeight || 480;
            }
            const ctx = canvas.getContext('2d');
            if (ctx && video.currentTime !== lastVideoTime) {
              lastVideoTime = video.currentTime;
              ctx.clearRect(0, 0, canvas.width, canvas.height);
              const detection = landmarker.detectForVideo(video, now);
              const hands = (detection.landmarks || []) as HandLandmark[][];
              for (const hand of hands) drawHandSkeleton(ctx, hand, canvas.width, canvas.height, true);
              const recognized = recognizerRef.current.pushFrame(hands, now);
              if (recognized) {
                setLiveResult(recognized);
                if (now - lastCommitTime > 2200) {
                  lastCommitTime = now;
                  addHistory(recognized.word, 'mediapipe');
                }
              }
            }
          }
          rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);
      } catch (err) {
        if (!cancelled) setCameraError(err instanceof Error ? err.message : '認識エラー');
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [mode, cameraActive]);

  const stopCamera = () => {
    cameraReqIdRef.current += 1;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setCameraStatus('');
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (resetNoticeTimerRef.current !== null) window.clearTimeout(resetNoticeTimerRef.current);
      stopCamera();
    };
  }, []);

  const startCamera = async () => {
    const reqId = ++cameraReqIdRef.current;
    setCameraError(null);
    setMode('camera');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 640, height: 480 },
        audio: false,
      });
      if (!isMountedRef.current || cameraReqIdRef.current !== reqId) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      if (!isMountedRef.current || cameraReqIdRef.current !== reqId) {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        return;
      }
      setCameraActive(true);
    } catch {
      if (!isMountedRef.current || cameraReqIdRef.current !== reqId) return;
      setCameraError('カメラ未接続');
      setMode('demo');
    }
  };

  const handleRunVlm = async () => {
    if (isAnalyzing) return;
    const reqId = ++analysisReqIdRef.current;
    setAnalysisError(null);
    setIsAnalyzing(true);
    try {
      let dataUrl = '';
      if (mode === 'camera' && videoRef.current && cameraActive) {
        const snap = document.createElement('canvas');
        snap.width = Math.min(512, videoRef.current.videoWidth || 512);
        snap.height = Math.round(snap.width * ((videoRef.current.videoHeight || 384) / (videoRef.current.videoWidth || 512)));
        snap.getContext('2d')?.drawImage(videoRef.current, 0, 0, snap.width, snap.height);
        dataUrl = snap.toDataURL('image/jpeg', 0.85);
      } else if (canvasRef.current) {
        dataUrl = canvasRef.current.toDataURL('image/png');
      }
      if (!dataUrl) throw new Error('画像取得失敗');
      const hint = liveResult ? `${liveResult.word} (${liveResult.handshapeLabel})` : undefined;
      const res = await localAi.recognizeImage(dataUrl, hint, getSelectedVlmId());
      if (analysisReqIdRef.current !== reqId) return;
      setVlmResult(res);
      addHistory(res.translation, 'vlm');
    } catch (e) {
      if (analysisReqIdRef.current === reqId) {
        setAnalysisError(e instanceof Error ? e.message : 'VLMエラー');
      }
    } finally {
      if (analysisReqIdRef.current === reqId) {
        setIsAnalyzing(false);
        setVlmProgress(null);
      }
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reqId = ++analysisReqIdRef.current;
    setAnalysisError(null);
    setIsAnalyzing(true);
    try {
      const analyzed = await analyzeUploadedMediaLocally(file);
      if (analysisReqIdRef.current !== reqId) return;
      setUploadPreviewUrl(analyzed.previewDataUrl);
      if (analyzed.result) {
        setLiveResult(analyzed.result);
        addHistory(analyzed.result.word, 'mediapipe');
      } else {
        setAnalysisError('手を検出できませんでした');
      }
    } catch (err) {
      if (analysisReqIdRef.current === reqId) {
        setAnalysisError(err instanceof Error ? err.message : '解析エラー');
      }
    } finally {
      if (analysisReqIdRef.current === reqId) {
        setIsAnalyzing(false);
      }
      e.target.value = '';
    }
  };

  const handleReset = () => {
    analysisReqIdRef.current += 1;
    if (!cameraActive) {
      cameraReqIdRef.current += 1;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    recognizerRef.current.reset();
    lastDemoKeyRef.current = '';
    if (mode === 'camera' && canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
    setIsAnalyzing(false);
    setVlmProgress(null);
    setLiveResult(null);
    setVlmResult(null);
    setUploadPreviewUrl(null);
    setAnalysisError(null);
    setCameraError(null);
    setHistory([]);
    if (mode === 'demo') {
      setDemoPreset('flat_hand');
    }
    setResetNotice('リセットしました');
    if (resetNoticeTimerRef.current !== null) window.clearTimeout(resetNoticeTimerRef.current);
    resetNoticeTimerRef.current = window.setTimeout(() => {
      resetNoticeTimerRef.current = null;
      setResetNotice(null);
    }, 1800);
  };

  const vlmShort = getSelectedVlmId().split('/').pop() || 'Qwen2.5-VL';

  return (
    <div>
      <div className="section-intro">
        <h1>手話 → テキスト</h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn ${mode === 'demo' ? 'btn-primary' : 'btn-outline'}`}
            style={{ padding: '7px 12px', fontSize: '0.84rem' }}
            onClick={() => {
              stopCamera();
              setMode('demo');
            }}
          >
            <PlayCircle size={15} /> デモ
          </button>
          <button
            type="button"
            className={`btn ${mode === 'camera' && cameraActive ? 'btn-teal' : 'btn-outline'}`}
            style={{ padding: '7px 12px', fontSize: '0.84rem' }}
            onClick={cameraActive ? stopCamera : startCamera}
          >
            {cameraActive ? <CameraOff size={15} /> : <Camera size={15} />}
            {cameraActive ? '停止' : 'カメラ'}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            style={{ padding: '7px 12px', fontSize: '0.84rem' }}
            onClick={handleReset}
            title="認識状態と履歴をリセット"
            data-testid="from-sign-reset-btn"
          >
            <RotateCcw size={15} /> リセット
          </button>
          <button
            type="button"
            className="btn btn-outline"
            style={{ padding: '7px 12px', fontSize: '0.84rem' }}
            onClick={onOpenModels}
          >
            <Cpu size={15} /> {vlmShort}
          </button>
        </div>
      </div>

      <div className="two-col-grid">
        <div className="card">
          <div className="camera-stage">
            {mode === 'camera' && <video ref={videoRef} className="camera-video" muted playsInline />}
            <canvas
              ref={canvasRef}
              width={640}
              height={480}
              className="camera-overlay-canvas"
              style={{ pointerEvents: 'none' }}
            />
            <div
              style={{
                position: 'absolute',
                top: 10,
                left: 10,
                background: 'rgba(20, 25, 35, 0.8)',
                color: '#fff',
                padding: '4px 10px',
                borderRadius: 999,
                fontSize: '0.75rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span className="status-dot connected" />
              {mode === 'camera' && cameraActive ? cameraStatus || 'GPU' : 'デモ'}
            </div>
          </div>

          {cameraError && <div className="alert-box alert-error">{cameraError}</div>}
          {resetNotice && <div className="alert-box alert-info" role="status">{resetNotice}</div>}

          {mode === 'demo' && (
            <div className="preset-chips" style={{ margin: '12px 0 0' }}>
              {DEMO_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`chip-btn ${demoPreset === p.id ? 'active' : ''}`}
                  onClick={() => {
                    setDemoPreset(p.id);
                    const sample = classifyHandLandmarks(generateDemoHandLandmarks(p.id, 0));
                    if (sample) addHistory(sample.word, 'mediapipe');
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
            <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={handleRunVlm} disabled={isAnalyzing}>
              {isAnalyzing ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
              {isAnalyzing ? '解析中...' : 'VLM解析'}
            </button>
            <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
              <Upload size={15} /> 画像・動画
              <input type="file" accept="image/*,video/*" onChange={handleFileUpload} style={{ display: 'none' }} />
            </label>
          </div>

          {isAnalyzing && vlmProgress && <ModelProgressCard progress={vlmProgress} />}
          {analysisError && <div className="alert-box alert-error">{analysisError}</div>}
          {uploadPreviewUrl && (
            <div className="media-preview-box">
              <img src={uploadPreviewUrl} alt="解析結果" />
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: '0.94rem' }}>認識結果</strong>
              <label style={{ fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input type="checkbox" checked={autoSpeak} onChange={(e) => setAutoSpeak(e.target.checked)} />
                読上
              </label>
            </div>

            {liveResult && (
              <div className="recognition-banner" style={{ marginTop: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div className="recognition-word">{liveResult.word}</div>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => speakText(liveResult.word)}
                    aria-label="読み上げ"
                  >
                    <Volume2 size={16} />
                  </button>
                </div>
                <div className="confidence-bar">
                  <div className="confidence-fill" style={{ width: `${Math.round(liveResult.confidence * 100)}%` }} />
                </div>
                <div style={{ fontSize: '0.8rem', color: '#1D5E57' }}>
                  {liveResult.handshapeLabel} ・ {Math.round(liveResult.confidence * 100)}%
                </div>
              </div>
            )}

            {vlmResult && (
              <div className="tip-item" style={{ marginTop: 12, borderColor: '#2A8C82', background: '#F4FAF9' }}>
                <div style={{ fontSize: '1.15rem', fontWeight: 800 }}>{vlmResult.translation}</div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                  {vlmResult.coachingFeedback}
                </div>
              </div>
            )}
          </div>

          {history.length > 0 && (
            <div className="card" style={{ padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong style={{ fontSize: '0.88rem' }}>履歴</strong>
                <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => setHistory([])} aria-label="クリア">
                  <Trash2 size={13} />
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="chip-btn"
                    onClick={() => speakText(item.text)}
                  >
                    {item.text}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
