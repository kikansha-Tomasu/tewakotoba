import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Sparkles,
  LayoutGrid,
  Image as ImageIcon,
  Film,
  Loader2,
  Volume2,
  Download,
  Cpu,
  RotateCcw,
} from 'lucide-react';
import {
  SIGN_BY_ID,
  createFingerspellSignEntry,
  translateTextToSignsLocal,
  type SignEntry,
} from '../data/signDictionary';
import { SignAvatarPlayer } from './SignAvatarPlayer';
import { ModelProgressCard } from './ModelProgressCard';
import {
  buildSignEntryFromAiDesign,
  exportSignCardPng,
  exportSignStoryboardPng,
  generateSignWebMVideo,
} from '../utils/signCanvasRenderer';
import { isAvatar3DReady, onAvatar3DReady } from '../utils/sign3dRenderer';
import {
  getSelectedLlmId,
  localAi,
  type LocalJslTranslationResult,
  type ModelLoadProgress,
} from '../utils/localAiEngine';

interface TranslateToSignViewProps {
  onOpenModels: () => void;
}

interface MediaItem {
  id: string;
  title: string;
  kind: 'video' | 'image';
  ext: string;
  url: string;
  tag: string;
}

const SAMPLE_PHRASES = [
  'こんにちは、ありがとう',
  '研究の発表をお願いします',
  '人工知能のアルゴリズムを実験で検証',
  '憲法改正と国際金融の統計分析',
  '質問があります、もう一度',
];

let STARTER_GALLERY_CACHE: MediaItem[] | null = null;
let STARTER_GALLERY_IS_3D = false;

export const TranslateToSignView: React.FC<TranslateToSignViewProps> = ({ onOpenModels }) => {
  const [inputText, setInputText] = useState('こんにちは、ありがとう');
  const [activeIndex, setActiveIndex] = useState(0);
  const [isListening, setIsListening] = useState(false);

  // On-device LLM
  const [aiTranslation, setAiTranslation] = useState<LocalJslTranslationResult | null>(null);
  const [customAiSign, setCustomAiSign] = useState<SignEntry | null>(null);
  const [isAiRunning, setIsAiRunning] = useState(false);
  const [loadProgress, setLoadProgress] = useState<ModelLoadProgress | null>(null);

  // Integrated Image & HD Video Studio
  const [resolution, setResolution] = useState<'720p' | '1080p'>('720p');
  const [includeSlowReplay, setIncludeSlowReplay] = useState(true);
  const [includeAudioCues, setIncludeAudioCues] = useState(true);
  const [isGenVideo, setIsGenVideo] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const blobUrlsRef = useRef<string[]>([]);
  const mediaSeqRef = useRef(0);
  const aiReqIdRef = useRef(0);
  const videoReqIdRef = useRef(0);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const isMountedRef = useRef(true);

  const [gallery, setGallery] = useState<MediaItem[]>(() => STARTER_GALLERY_CACHE || []);

  useEffect(() => {
    isMountedRef.current = true;
    const buildStarters = () => {
      const starterIds = ['arigatou', 'konnichiwa'];
      const seeded: MediaItem[] = [];
      for (const sid of starterIds) {
        const entry = SIGN_BY_ID.get(sid);
        if (!entry) continue;
        const url = exportSignStoryboardPng(entry);
        if (url) {
          seeded.push({
            id: `sample-${sid}`,
            title: entry.word,
            kind: 'image',
            ext: 'png',
            url,
            tag: '3コマ図解',
          });
        }
      }
      if (seeded.length > 0 && isMountedRef.current) {
        STARTER_GALLERY_CACHE = seeded;
        STARTER_GALLERY_IS_3D = isAvatar3DReady();
        setGallery((prev) => {
          const custom = prev.filter((item) => !item.id.startsWith('sample-'));
          return [...custom, ...seeded];
        });
      }
    };

    if (!STARTER_GALLERY_CACHE || (!STARTER_GALLERY_IS_3D && isAvatar3DReady())) {
      buildStarters();
    }
    const unsub3d = onAvatar3DReady(() => {
      if (!STARTER_GALLERY_IS_3D && isAvatar3DReady()) buildStarters();
    });
    return () => {
      isMountedRef.current = false;
      unsub3d();
    };
  }, []);

  useEffect(() => {
    const unsub = localAi.onProgress((p) => {
      if (p.target === 'llm') setLoadProgress(p);
    });
    return () => {
      unsub();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      blobUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const tokens = useMemo(() => translateTextToSignsLocal(inputText), [inputText]);

  const signSequence: SignEntry[] = useMemo(() => {
    if (customAiSign && customAiSign.word === inputText.trim()) {
      return [customAiSign];
    }
    return tokens.map((tok) =>
      tok.type === 'sign' && tok.sign
        ? tok.sign
        : createFingerspellSignEntry(tok.fingerspell!)
    );
  }, [tokens, customAiSign, inputText]);

  const activeSign = signSequence[Math.min(activeIndex, Math.max(0, signSequence.length - 1))];

  const pushMedia = (item: Omit<MediaItem, 'id'>) => {
    mediaSeqRef.current += 1;
    setGallery((prev) => [{ ...item, id: `${Date.now()}-${mediaSeqRef.current}` }, ...prev]);
  };

  const handleVoiceInput = () => {
    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      setIsListening(false);
      return;
    }
    const SpeechRecognitionCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognition; webkitSpeechRecognition?: new () => SpeechRecognition })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognition })
        .webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      setErrorMsg('音声入力非対応ブラウザ');
      return;
    }
    const recognition = new SpeechRecognitionCtor();
    recognitionRef.current = recognition;
    recognition.lang = 'ja-JP';
    recognition.interimResults = false;
    recognition.onstart = () => {
      if (recognitionRef.current !== recognition) return;
      setIsListening(true);
      setErrorMsg(null);
    };
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      if (recognitionRef.current !== recognition) return;
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) {
        setInputText(transcript);
        setActiveIndex(0);
        setAiTranslation(null);
        setCustomAiSign(null);
      }
    };
    recognition.onerror = () => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      setIsListening(false);
    };
    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      setIsListening(false);
    };
    recognition.start();
  };

  const handleSpeak = () => {
    if (!inputText.trim() || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(inputText);
    u.lang = 'ja-JP';
    window.speechSynthesis.speak(u);
  };

  const handleReset = () => {
    aiReqIdRef.current += 1;
    videoReqIdRef.current += 1;
    const activeRec = recognitionRef.current;
    recognitionRef.current = null;
    if (activeRec) {
      const abortable = activeRec as SpeechRecognition & { abort?: () => void };
      try {
        if (typeof abortable.abort === 'function') {
          abortable.abort();
        } else {
          activeRec.stop();
        }
      } catch {
        try {
          activeRec.stop();
        } catch {
          // ignore
        }
      }
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsListening(false);
    setInputText('');
    setActiveIndex(0);
    setAiTranslation(null);
    setCustomAiSign(null);
    setIsAiRunning(false);
    setLoadProgress(null);
    setErrorMsg(null);
  };

  const handleAiTranslate = async () => {
    const targetPhrase = inputText.trim();
    if (!targetPhrase || isAiRunning) return;
    const reqId = ++aiReqIdRef.current;
    setErrorMsg(null);
    setIsAiRunning(true);
    try {
      const modelId = getSelectedLlmId();
      const res = await localAi.translateToJsl(targetPhrase, modelId);
      if (aiReqIdRef.current !== reqId) return;
      setAiTranslation(res);
      if (tokens.every((t) => t.type === 'fingerspell') || tokens.length === 0) {
        const design = await localAi.designCustomSign(targetPhrase, modelId);
        if (aiReqIdRef.current !== reqId) return;
        const created = buildSignEntryFromAiDesign(targetPhrase, design);
        setCustomAiSign(created);
        setActiveIndex(0);
        const poster = exportSignStoryboardPng(created);
        if (poster) {
          pushMedia({ title: created.word, kind: 'image', ext: 'png', url: poster, tag: 'AI設計3コマ' });
        }
      }
    } catch (e) {
      if (aiReqIdRef.current === reqId) {
        setErrorMsg(e instanceof Error ? e.message : 'AI推論エラー');
      }
    } finally {
      if (aiReqIdRef.current === reqId) {
        setIsAiRunning(false);
        setLoadProgress(null);
      }
    }
  };

  const handleGenStoryboard = () => {
    if (!activeSign) return;
    const url = exportSignStoryboardPng(activeSign);
    if (url) pushMedia({ title: activeSign.word, kind: 'image', ext: 'png', url, tag: '3コマPNG' });
  };

  const handleGenCard = () => {
    if (!activeSign) return;
    const url = exportSignCardPng(activeSign);
    if (url) pushMedia({ title: activeSign.word, kind: 'image', ext: 'png', url, tag: 'カードPNG' });
  };

  const handleGenVideo = async () => {
    if (signSequence.length === 0 || isGenVideo) return;
    const reqId = ++videoReqIdRef.current;
    const phraseTitle = inputText.trim();
    setErrorMsg(null);
    setIsGenVideo(true);
    try {
      const MAX_VIDEO_SIGNS = 24;
      const cappedSeq = signSequence.slice(0, MAX_VIDEO_SIGNS);
      if (signSequence.length > MAX_VIDEO_SIGNS) {
        setErrorMsg(`先頭${MAX_VIDEO_SIGNS}語までを動画化します`);
      }
      const dims = resolution === '1080p' ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
      const { url, ext } = await generateSignWebMVideo(cappedSeq, {
        ...dims,
        fps: 30,
        includeIntro: true,
        includeSlowReplay,
        includeAudioCues,
        titlePhrase: phraseTitle.slice(0, 40),
      });
      if (!isMountedRef.current || videoReqIdRef.current !== reqId) {
        URL.revokeObjectURL(url);
        return;
      }
      blobUrlsRef.current.push(url);
      pushMedia({
        title: phraseTitle,
        kind: 'video',
        ext,
        url,
        tag: `${resolution} .${ext}`,
      });
    } catch (e) {
      if (isMountedRef.current && videoReqIdRef.current === reqId) {
        setErrorMsg(e instanceof Error ? e.message : '動画生成エラー');
      }
    } finally {
      if (isMountedRef.current) {
        setIsGenVideo(false);
      }
    }
  };

  const llmShort = getSelectedLlmId().split('/').pop() || 'Qwen3-4B';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="section-intro" style={{ marginBottom: 0 }}>
        <h1>テキスト → 手話</h1>
        <button type="button" className="btn btn-outline" style={{ padding: '7px 12px', fontSize: '0.82rem' }} onClick={onOpenModels}>
          <Cpu size={15} /> {llmShort}
        </button>
      </div>

      <div className="two-col-grid">
        {/* Left: Input + Tips + AI Grammar */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <textarea
              className="textarea-box"
              style={{ minHeight: 82 }}
              value={inputText}
              onChange={(e) => {
                aiReqIdRef.current += 1;
                setInputText(e.target.value);
                setActiveIndex(0);
                setAiTranslation(null);
                setCustomAiSign(null);
                setIsAiRunning(false);
              }}
              placeholder="日本語を入力（7,000語・日常〜専門学術対応）"
              aria-label="日本語入力"
            />

            <div className="preset-chips" style={{ margin: '10px 0 12px' }}>
              {SAMPLE_PHRASES.map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`chip-btn ${inputText === p ? 'active' : ''}`}
                  onClick={() => {
                    aiReqIdRef.current += 1;
                    setInputText(p);
                    setActiveIndex(0);
                    setAiTranslation(null);
                    setCustomAiSign(null);
                    setIsAiRunning(false);
                  }}
                >
                  {p}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn ${isListening ? 'btn-primary' : 'btn-secondary'}`}
                onClick={handleVoiceInput}
                title="音声入力"
              >
                {isListening ? <MicOff size={16} /> : <Mic size={16} />}
                {isListening ? '認識中' : '音声'}
              </button>
              <button type="button" className="btn btn-outline" onClick={handleSpeak} title="読み上げ">
                <Volume2 size={16} />
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={handleReset}
                disabled={!inputText && !aiTranslation && !customAiSign && !errorMsg && !isListening}
                title="入力をリセット"
                data-testid="to-sign-reset-btn"
              >
                <RotateCcw size={15} /> リセット
              </button>
              <button
                type="button"
                className="btn btn-teal"
                style={{ flex: 1 }}
                onClick={handleAiTranslate}
                disabled={isAiRunning || !inputText.trim()}
              >
                {isAiRunning ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
                {isAiRunning ? '解析中...' : 'AI JSL解析'}
              </button>
            </div>

            {isAiRunning && loadProgress && <ModelProgressCard progress={loadProgress} />}
            {errorMsg && <div className="alert-box alert-error">{errorMsg}</div>}
          </div>

          {activeSign && (
            <div className="card" style={{ padding: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                <strong style={{ fontSize: '1.06rem' }}>{activeSign.word}</strong>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {activeSign.compoundGloss && (
                    <span className="badge" style={{ background: '#EEF2FF', color: '#4338CA' }}>
                      {activeSign.compoundGloss}
                    </span>
                  )}
                  <span className="badge" style={{ background: '#E6F4F2', color: '#2A8C82' }}>
                    {activeSign.cefr}
                  </span>
                </div>
              </div>
              <div className="tip-list" style={{ marginTop: 0, gap: 7 }}>
                <div className="tip-item" style={{ padding: '8px 11px' }}>
                  <strong>手形：</strong>{activeSign.handshapeTip}
                </div>
                <div className="tip-item" style={{ padding: '8px 11px' }}>
                  <strong>動き：</strong>{activeSign.motionTip}
                </div>
                <div className="tip-item" style={{ padding: '8px 11px', background: '#F4FAF9' }}>
                  <strong>表情：</strong>{activeSign.nmmTip}
                </div>
              </div>
            </div>
          )}

          {aiTranslation && (
            <div className="card" style={{ padding: 16, borderColor: 'rgba(42, 140, 130, 0.45)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong style={{ color: '#2A8C82' }}>JSL語順：{aiTranslation.jslOrder}</strong>
                <span className="badge" style={{ background: '#E6F4F2', color: '#2A8C82' }}>
                  {aiTranslation.modelLabel}
                </span>
              </div>
              {aiTranslation.glosses?.map((g, i) => (
                <div key={`${g.word}-${i}`} className="tip-item" style={{ padding: '8px 10px', marginBottom: 6 }}>
                  <strong>{i + 1}. {g.word}</strong> — {g.handshape} / {g.nmm}
                </div>
              ))}
              {aiTranslation.nmmSummary && (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{aiTranslation.nmmSummary}</div>
              )}
            </div>
          )}
        </div>

        {/* Right: Avatar Player + Integrated Image & HD Video Generator */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <SignAvatarPlayer
            signs={signSequence}
            activeIndex={activeIndex}
            onActiveIndexChange={setActiveIndex}
            showExportControls={false}
          />

          <div className="card" style={{ padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              <strong style={{ fontSize: '0.94rem' }}>画像・HD動画生成</strong>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: '0.8rem' }}>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value as '720p' | '1080p')}
                  style={{ padding: '4px 7px', borderRadius: 8, border: '1px solid var(--border-soft)', background: '#fff' }}
                >
                  <option value="720p">720p</option>
                  <option value="1080p">1080p</option>
                </select>
                <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input type="checkbox" checked={includeSlowReplay} onChange={(e) => setIncludeSlowReplay(e.target.checked)} />
                  0.6x
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input type="checkbox" checked={includeAudioCues} onChange={(e) => setIncludeAudioCues(e.target.checked)} />
                  音
                </label>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.2fr', gap: 8 }}>
              <button type="button" className="btn btn-secondary" style={{ padding: '9px 10px', fontSize: '0.82rem' }} onClick={handleGenStoryboard} disabled={!activeSign}>
                <LayoutGrid size={15} /> 3コマPNG
              </button>
              <button type="button" className="btn btn-outline" style={{ padding: '9px 10px', fontSize: '0.82rem' }} onClick={handleGenCard} disabled={!activeSign}>
                <ImageIcon size={15} /> カードPNG
              </button>
              <button type="button" className="btn btn-primary" style={{ padding: '9px 10px', fontSize: '0.82rem' }} onClick={handleGenVideo} disabled={isGenVideo || signSequence.length === 0}>
                {isGenVideo ? <Loader2 size={15} className="spin" /> : <Film size={15} />}
                {isGenVideo ? '生成中...' : 'HD動画'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Generated Images & Videos Gallery */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 14 }}>
        {gallery.map((item) => (
          <div key={item.id} className="card" style={{ padding: 12 }}>
            <div className="media-preview-box" style={{ marginTop: 0, marginBottom: 8 }}>
              {item.kind === 'video' ? (
                <video src={item.url} controls loop playsInline />
              ) : (
                <img src={item.url} alt={item.title} />
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: '0.88rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.title}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{item.tag}</div>
              </div>
              <a
                href={item.url}
                download={`tewakotoba_${item.id}.${item.ext}`}
                className="icon-btn"
                title="保存"
                aria-label="保存"
              >
                <Download size={15} />
              </a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
