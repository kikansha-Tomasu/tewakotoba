import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Hand,
  Home,
  ArrowRightLeft,
  Camera,
  Cpu,
  X,
  CheckCircle2,
  DownloadCloud,
  Loader2,
  Volume2,
  VolumeX,
  RotateCcw,
} from 'lucide-react';
import { LearningPathView } from './components/LearningPathView';
import { LessonSessionView } from './components/LessonSessionView';
import { TranslateToSignView } from './components/TranslateToSignView';
import { TranslateFromSignView } from './components/TranslateFromSignView';
import { ModelProgressCard } from './components/ModelProgressCard';
import {
  applyLessonCompletion,
  loadGamificationProfile,
  resetGamificationProfile,
  type GamificationProfile,
  type LessonNode,
} from './data/learningCurriculum';
import {
  LOCAL_LLM_MODELS,
  LOCAL_VLM_MODELS,
  getSelectedLlmId,
  getSelectedVlmId,
  localAi,
  setSelectedLlmId,
  setSelectedVlmId,
  type LocalAiCapabilities,
  type ModelLoadProgress,
} from './utils/localAiEngine';
import { isSfxMuted, playTapSound, setSfxMuted } from './utils/soundEffects';
import { preloadAvatar3D } from './utils/sign3dRenderer';

type MainTab = 'path' | 'to-sign' | 'from-sign';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<MainTab>('path');
  const [profile, setProfile] = useState<GamificationProfile>(() => loadGamificationProfile());
  const [focusUnitId, setFocusUnitId] = useState<string | null>(null);
  const handleConsumeFocusUnit = useCallback(() => setFocusUnitId(null), []);
  const [activeLesson, setActiveLesson] = useState<LessonNode | null>(null);
  const [muted, setMuted] = useState(() => isSfxMuted());
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetEpoch, setResetEpoch] = useState(0);
  const resetCancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const resetTriggerElRef = useRef<HTMLElement | null>(null);

  const openResetModal = () => {
    resetTriggerElRef.current = document.activeElement as HTMLElement | null;
    playTapSound();
    setShowResetModal(true);
  };

  const closeResetModal = () => {
    setShowResetModal(false);
    const trigger = resetTriggerElRef.current;
    resetTriggerElRef.current = null;
    if (trigger && typeof trigger.focus === 'function') {
      requestAnimationFrame(() => trigger.focus());
    }
  };

  const [showModelsModal, setShowModelsModal] = useState(false);
  const [llmId, setLlmId] = useState(() => getSelectedLlmId());
  const [vlmId, setVlmId] = useState(() => getSelectedVlmId());
  const [caps, setCaps] = useState<LocalAiCapabilities | null>(null);
  const [preloading, setPreloading] = useState<'llm' | 'vlm' | null>(null);
  const [progress, setProgress] = useState<ModelLoadProgress | null>(null);
  const [modalMessage, setModalMessage] = useState<string | null>(null);

  const refreshCaps = async () => {
    try {
      setCaps(await localAi.probeCapabilities());
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    preloadAvatar3D();
    refreshCaps();
    return localAi.onProgress((p) => setProgress(p));
  }, []);

  useEffect(() => {
    if (!showModelsModal && !showResetModal) return;
    if (showResetModal) {
      requestAnimationFrame(() => resetCancelBtnRef.current?.focus());
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowModelsModal(false);
        if (showResetModal) closeResetModal();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showModelsModal, showResetModal]);

  const handleConfirmProgressReset = () => {
    playTapSound();
    const fresh = resetGamificationProfile();
    setProfile(fresh);
    setActiveLesson(null);
    setShowResetModal(false);
    setActiveTab('path');
    setFocusUnitId('unit-1');
    setResetEpoch((n) => n + 1);
  };

  const handleSelectLlm = (id: string) => {
    setLlmId(id);
    setSelectedLlmId(id);
  };

  const handleSelectVlm = (id: string) => {
    setVlmId(id);
    setSelectedVlmId(id);
  };

  const handlePreload = async (kind: 'llm' | 'vlm') => {
    if (preloading) return;
    setPreloading(kind);
    setModalMessage(null);
    setProgress(null);
    try {
      const res =
        kind === 'llm' ? await localAi.preloadLlm(llmId) : await localAi.preloadVlm(vlmId);
      setModalMessage(`${res.modelId.split('/').pop()} 完了 (${res.device.toUpperCase()})`);
      await refreshCaps();
    } catch (e) {
      setModalMessage(e instanceof Error ? e.message : '読込失敗');
    } finally {
      setPreloading(null);
    }
  };

  const handleSwitchTab = (tab: MainTab) => {
    playTapSound();
    setActiveTab(tab);
  };

  if (activeLesson) {
    return (
      <LessonSessionView
        key={activeLesson.id}
        node={activeLesson}
        initialHearts={profile.hearts}
        masteredSignIds={profile.masteredSignIds}
        isReplay={profile.completedNodeIds.includes(activeLesson.id)}
        onExit={() => {
          setFocusUnitId(activeLesson.unitId);
          setActiveLesson(null);
        }}
        onComplete={(res) => {
          const next = applyLessonCompletion(profile, {
            nodeId: res.nodeId,
            earnedXp: res.earnedXp,
            bestCombo: res.bestCombo,
            learnedSignIds: res.learnedSignIds,
            heartsRemaining: res.heartsRemaining,
            unlockedUnitId: res.unlockedUnitId,
          });
          setProfile(next);
          setFocusUnitId(res.unlockedUnitId || activeLesson.unitId);
          setActiveLesson(null);
        }}
      />
    );
  }

  return (
    <div className="duo-app-shell">
      <aside className="duo-sidebar" aria-label="ナビゲーション">
        <div className="duo-sidebar-brand">
          <div className="brand-mark" style={{ background: 'linear-gradient(135deg, #58CC02, #2A8C82)' }}>
            <Hand size={22} />
          </div>
          <div className="brand-title" style={{ color: '#46A302' }}>てわことば</div>
        </div>

        <nav className="duo-sidebar-nav">
          <button
            type="button"
            className={`duo-nav-item ${activeTab === 'path' ? 'active' : ''}`}
            onClick={() => handleSwitchTab('path')}
          >
            <Home size={20} />
            <span>学ぶ</span>
          </button>
          <button
            type="button"
            className={`duo-nav-item ${activeTab === 'to-sign' ? 'active' : ''}`}
            onClick={() => handleSwitchTab('to-sign')}
          >
            <ArrowRightLeft size={20} />
            <span>テキスト→手話</span>
          </button>
          <button
            type="button"
            className={`duo-nav-item ${activeTab === 'from-sign' ? 'active' : ''}`}
            onClick={() => handleSwitchTab('from-sign')}
          >
            <Camera size={20} />
            <span>手話→テキスト</span>
          </button>
        </nav>

        <div className="duo-sidebar-footer">
          <button
            type="button"
            className="api-status-btn"
            style={{ width: '100%', justifyContent: 'center' }}
            onClick={() => setShowModelsModal(true)}
          >
            <span className="status-dot connected" />
            <Cpu size={15} />
            {caps?.hasWebGpu ? 'WebGPU AI' : 'ローカルAI'}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            style={{ width: '100%', padding: '7px 10px', fontSize: '0.8rem' }}
            onClick={() => {
              const next = !muted;
              setMuted(next);
              setSfxMuted(next);
            }}
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            {muted ? '消音' : '効果音'}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            style={{ width: '100%', padding: '7px 10px', fontSize: '0.8rem', color: '#B42318', borderColor: '#F2C6C2' }}
            onClick={openResetModal}
            data-testid="sidebar-reset-btn"
          >
            <RotateCcw size={14} />
            リセット
          </button>
        </div>
      </aside>

      <main className="duo-main-content">
        {activeTab === 'path' && (
          <LearningPathView
            profile={profile}
            focusUnitId={focusUnitId}
            resetEpoch={resetEpoch}
            onConsumeFocusUnit={handleConsumeFocusUnit}
            onUpdateProfile={setProfile}
            onStartLesson={(node) => setActiveLesson(node)}
            onRequestReset={openResetModal}
          />
        )}
        {activeTab === 'to-sign' && (
          <TranslateToSignView onOpenModels={() => setShowModelsModal(true)} />
        )}
        {activeTab === 'from-sign' && (
          <TranslateFromSignView onOpenModels={() => setShowModelsModal(true)} />
        )}
      </main>

      {showModelsModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowModelsModal(false);
          }}
        >
          <div className="modal-panel" style={{ maxWidth: 520, maxHeight: '88vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                <Cpu size={18} color="#2A8C82" /> ローカルAI（{caps?.hasWebGpu ? 'WebGPU' : 'WASM'}）
              </h2>
              <button type="button" className="icon-btn" onClick={() => setShowModelsModal(false)} aria-label="閉じる">
                <X size={16} />
              </button>
            </div>

            <div style={{ marginBottom: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong style={{ fontSize: '0.88rem' }}>LLM（翻訳・動作設計）</strong>
                <button
                  type="button"
                  className="btn btn-teal"
                  style={{ padding: '5px 11px', fontSize: '0.78rem' }}
                  onClick={() => handlePreload('llm')}
                  disabled={Boolean(preloading)}
                >
                  {preloading === 'llm' ? <Loader2 size={13} className="spin" /> : <DownloadCloud size={13} />}
                  {caps?.loadedLlmId === llmId ? '済' : '読込'}
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {LOCAL_LLM_MODELS.map((m) => (
                  <label
                    key={m.id}
                    style={{
                      display: 'flex',
                      gap: 9,
                      alignItems: 'center',
                      padding: '9px 11px',
                      borderRadius: 11,
                      border: `1.5px solid ${llmId === m.id ? '#2A8C82' : 'var(--border-soft)'}`,
                      background: llmId === m.id ? '#F4FBF9' : '#fff',
                      cursor: 'pointer',
                      fontSize: '0.85rem',
                    }}
                  >
                    <input type="radio" name="llmModel" checked={llmId === m.id} onChange={() => handleSelectLlm(m.id)} />
                    <strong style={{ flex: 1 }}>{m.id.split('/').pop()}</strong>
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{m.sizeHint.replace(' (初回のみキャッシュ)', '')}</span>
                  </label>
                ))}
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong style={{ fontSize: '0.88rem' }}>VLM（カメラ画像解析）</strong>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ padding: '5px 11px', fontSize: '0.78rem' }}
                  onClick={() => handlePreload('vlm')}
                  disabled={Boolean(preloading)}
                >
                  {preloading === 'vlm' ? <Loader2 size={13} className="spin" /> : <DownloadCloud size={13} />}
                  {caps?.loadedVlmId === vlmId ? '済' : '読込'}
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {LOCAL_VLM_MODELS.map((m) => (
                  <label
                    key={m.id}
                    style={{
                      display: 'flex',
                      gap: 9,
                      alignItems: 'center',
                      padding: '9px 11px',
                      borderRadius: 11,
                      border: `1.5px solid ${vlmId === m.id ? '#E05A47' : 'var(--border-soft)'}`,
                      background: vlmId === m.id ? '#FFF9F8' : '#fff',
                      cursor: 'pointer',
                      fontSize: '0.85rem',
                    }}
                  >
                    <input type="radio" name="vlmModel" checked={vlmId === m.id} onChange={() => handleSelectVlm(m.id)} />
                    <strong style={{ flex: 1 }}>{m.id.split('/').pop()}</strong>
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{m.sizeHint.replace(' (初回のみキャッシュ)', '')}</span>
                  </label>
                ))}
              </div>
            </div>

            {preloading && progress && progress.target === preloading && (
              <ModelProgressCard progress={progress} />
            )}

            {modalMessage && (
              <div className="alert-box alert-info" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle2 size={15} /> {modalMessage}
              </div>
            )}
          </div>
        </div>
      )}

      {showResetModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeResetModal();
          }}
        >
          <div className="modal-panel" style={{ maxWidth: 420 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 id="reset-modal-title" className="card-title" style={{ marginBottom: 0 }}>
                <RotateCcw size={18} color="#D92D20" /> 学習記録をリセット
              </h2>
              <button type="button" className="icon-btn" onClick={closeResetModal} aria-label="閉じる">
                <X size={16} />
              </button>
            </div>
            <p style={{ margin: '0 0 18px', fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              XP・連続記録・レッスン進捗・習得語彙を初期状態に戻します。よろしいですか？
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                ref={resetCancelBtnRef}
                type="button"
                className="btn btn-outline"
                onClick={closeResetModal}
                data-testid="reset-cancel-btn"
              >
                キャンセル
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ background: '#D92D20', borderColor: '#B42318' }}
                onClick={handleConfirmProgressReset}
                data-testid="reset-confirm-btn"
              >
                <RotateCcw size={15} /> リセットする
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
