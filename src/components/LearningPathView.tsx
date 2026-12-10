import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Flame,
  Heart,
  Zap,
  Star,
  Check,
  Gift,
  Trophy,
  BookOpen,
  Lock,
  KeyRound,
  X,
  Dumbbell,
  Search,
  ChevronLeft,
  ChevronRight,
  Layers,
  RotateCcw,
} from 'lucide-react';
import { SIGN_DICTIONARY } from '../data/signDictionary';
import {
  ALL_NODES,
  CURRICULUM_UNITS,
  claimChestReward,
  createJumpAheadExamNode,
  createUnitVocabDrillNode,
  getDailyQuests,
  getLeagueInfo,
  getUnitSigns,
  isNodeUnlocked,
  isUnitUnlocked,
  saveGamificationProfile,
  type CurriculumUnit,
  type GamificationProfile,
  type LessonNode,
} from '../data/learningCurriculum';
import { playChestSound, playTapSound } from '../utils/soundEffects';

interface LearningPathViewProps {
  profile: GamificationProfile;
  focusUnitId?: string | null;
  resetEpoch?: number;
  onConsumeFocusUnit?: () => void;
  onUpdateProfile: (next: GamificationProfile) => void;
  onStartLesson: (node: LessonNode) => void;
  onRequestReset?: () => void;
}

const SNAKE_OFFSETS = [0, -54, -76, -28, 44, 68, 24];
const GUIDE_PAGE_SIZE = 20;

export const LearningPathView: React.FC<LearningPathViewProps> = ({
  profile,
  focusUnitId,
  resetEpoch = 0,
  onConsumeFocusUnit,
  onUpdateProfile,
  onStartLesson,
  onRequestReset,
}) => {
  const activeNode = useMemo(
    () =>
      ALL_NODES.find(
        (n) => isNodeUnlocked(n, profile) && !profile.completedNodeIds.includes(n.id)
      ) || ALL_NODES[ALL_NODES.length - 1],
    [profile]
  );

  const [selectedNode, setSelectedNode] = useState<LessonNode | null>(null);
  const [guidebookUnit, setGuidebookUnit] = useState<CurriculumUnit | null>(null);
  const [guideQuery, setGuideQuery] = useState('');
  const [guidePage, setGuidePage] = useState(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const masteredSet = useMemo(() => new Set(profile.masteredSignIds), [profile.masteredSignIds]);

  const masteredByUnit = useMemo(() => {
    const counts = new Map<string, number>();
    for (const unit of CURRICULUM_UNITS) {
      let c = 0;
      for (const s of getUnitSigns(unit)) {
        if (masteredSet.has(s.id)) c++;
      }
      counts.set(unit.id, c);
    }
    return counts;
  }, [masteredSet]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (resetEpoch <= 0) return;
    setSelectedNode(null);
    setGuidebookUnit(null);
    setGuideQuery('');
    setGuidePage(0);
    setToastMsg('学習記録をリセットしました');
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToastMsg(null);
    }, 2400);
  }, [resetEpoch]);

  useEffect(() => {
    if (!guidebookUnit) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGuidebookUnit(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [guidebookUnit]);

  useEffect(() => {
    if (!focusUnitId) return;
    const rafId = requestAnimationFrame(() => {
      const el = document.getElementById(focusUnitId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      onConsumeFocusUnit?.();
    });
    return () => cancelAnimationFrame(rafId);
  }, [focusUnitId, onConsumeFocusUnit]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToastMsg(null);
    }, 2400);
  };

  const guideFilteredSigns = useMemo(() => {
    if (!guidebookUnit) return [];
    const list = getUnitSigns(guidebookUnit);
    const q = guideQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.word.toLowerCase().includes(q) ||
        (s.compoundGloss && s.compoundGloss.toLowerCase().includes(q)) ||
        s.aliases.some((a) => a.toLowerCase().includes(q))
    );
  }, [guidebookUnit, guideQuery]);

  const guideTotalPages = Math.max(1, Math.ceil(guideFilteredSigns.length / GUIDE_PAGE_SIZE));
  const safeGuidePage = Math.min(guidePage, guideTotalPages - 1);
  const guidePageSigns = useMemo(
    () =>
      guideFilteredSigns.slice(
        safeGuidePage * GUIDE_PAGE_SIZE,
        (safeGuidePage + 1) * GUIDE_PAGE_SIZE
      ),
    [guideFilteredSigns, safeGuidePage]
  );

  const handleNodeClick = (node: LessonNode, unitUnlocked: boolean) => {
    const unlocked = isNodeUnlocked(node, profile);
    if (!unitUnlocked) {
      playTapSound();
      setSelectedNode((prev) => (prev?.id === node.id ? null : node));
      return;
    }
    if (!unlocked) {
      showToast('前のレッスンをクリアしよう');
      return;
    }
    if (node.kind === 'chest') {
      if (profile.completedNodeIds.includes(node.id)) {
        showToast('獲得済み');
        return;
      }
      playChestSound();
      onUpdateProfile(claimChestReward(profile, node));
      showToast(`🎁 +${node.xpReward} XP`);
      return;
    }

    playTapSound();
    setSelectedNode((prev) => (prev?.id === node.id ? null : node));
  };

  const handleClaimQuest = (questId: string, rewardXp: number) => {
    if (profile.claimedQuestIds.includes(questId)) return;
    playChestSound();
    const next: GamificationProfile = {
      ...profile,
      xp: profile.xp + rewardXp,
      todayXp: profile.todayXp + rewardXp,
      claimedQuestIds: [...profile.claimedQuestIds, questId],
    };
    saveGamificationProfile(next);
    onUpdateProfile(next);
    showToast(`🏆 +${rewardXp} XP`);
  };

  const handleRefillHearts = () => {
    playChestSound();
    const next: GamificationProfile = { ...profile, hearts: profile.maxHearts };
    saveGamificationProfile(next);
    onUpdateProfile(next);
    showToast('❤️ 回復');
  };

  const league = getLeagueInfo(profile.xp);
  const quests = getDailyQuests(profile);

  return (
    <div className="duo-path-layout">
      {/* Center Winding Path (All 18 Units A1 -> C2) */}
      <div className="duo-path-column">
        {toastMsg && (
          <div className="duo-toast" role="status">
            {toastMsg}
          </div>
        )}

        {CURRICULUM_UNITS.map((unit, unitIdx) => {
          const unitUnlocked = isUnitUnlocked(unitIdx, profile);
          const unitMastered = masteredByUnit.get(unit.id) || 0;

          return (
            <section key={unit.id} id={unit.id} className="duo-unit-section">
              <div
                className="duo-unit-banner"
                style={{
                  background: unitUnlocked ? unit.accentColor : '#8B95A5',
                  borderBottomColor: unitUnlocked ? unit.accentDark : '#6B7585',
                }}
              >
                <div>
                  <div className="duo-unit-eyebrow">
                    UNIT {unit.number} ・ {unit.cefr} ・ {unitMastered}/{unit.totalWords}語
                  </div>
                  <h2 className="duo-unit-title">{unit.title}</h2>
                </div>
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                  {!unitUnlocked ? (
                    <button
                      type="button"
                      className="duo-guide-btn"
                      style={{ background: '#FFC800', color: '#1B2230', borderColor: '#D49E00' }}
                      onClick={() => {
                        playTapSound();
                        onStartLesson(createJumpAheadExamNode(unit));
                      }}
                    >
                      <KeyRound size={15} /> 飛び級試験
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="duo-guide-btn"
                      onClick={() => {
                        playTapSound();
                        onStartLesson(createUnitVocabDrillNode(unit, masteredSet));
                      }}
                      title="未習得語彙を集中練習"
                    >
                      <Layers size={15} /> 語彙ドリル
                    </button>
                  )}
                  <button
                    type="button"
                    className="duo-guide-btn"
                    onClick={() => {
                      playTapSound();
                      setGuidebookUnit(unit);
                      setGuideQuery('');
                      setGuidePage(0);
                    }}
                  >
                    <BookOpen size={15} /> ガイド
                  </button>
                </div>
              </div>

              <div className="duo-snake-container">
                {unit.nodes.map((node, idx) => {
                  const offsetX = SNAKE_OFFSETS[idx % SNAKE_OFFSETS.length];
                  const completed = profile.completedNodeIds.includes(node.id);
                  const unlocked = isNodeUnlocked(node, profile);
                  const isCurrent = node.id === activeNode.id && unitUnlocked;
                  const isSelected = selectedNode?.id === node.id;

                  const nodeColor = completed
                    ? '#FFC800'
                    : unlocked
                      ? unit.accentColor
                      : '#E5E0D5';
                  const nodeShadow = completed
                    ? '#D49E00'
                    : unlocked
                      ? unit.accentDark
                      : '#C8C1B4';

                  return (
                    <div
                      key={node.id}
                      className="duo-node-wrapper"
                      style={{ transform: `translateX(${offsetX}px)` }}
                    >
                      {isCurrent && !isSelected && (
                        <div className="duo-start-pill" style={{ color: unit.accentDark }}>
                          スタート
                        </div>
                      )}

                      <button
                        type="button"
                        className={`duo-node-btn ${isCurrent ? 'current' : ''} ${completed ? 'completed' : ''} ${!unlocked ? 'locked' : ''}`}
                        style={{
                          background: nodeColor,
                          boxShadow: `0 7px 0 ${nodeShadow}`,
                          color: unlocked || completed ? '#FFFFFF' : '#94A3B8',
                        }}
                        onClick={() => handleNodeClick(node, unitUnlocked)}
                        aria-label={node.title}
                      >
                        {node.kind === 'chest' ? (
                          <Gift size={28} />
                        ) : node.kind === 'review' ? (
                          <Trophy size={26} />
                        ) : node.kind === 'practice' ? (
                          <Dumbbell size={26} />
                        ) : completed ? (
                          <Check size={30} strokeWidth={3.2} />
                        ) : !unlocked ? (
                          <Lock size={24} />
                        ) : (
                          <Star size={28} fill="currentColor" />
                        )}
                      </button>

                      <div className="duo-node-caption">{node.title}</div>

                      {isSelected && (
                        <div
                          className="duo-node-popover"
                          style={{ borderColor: unitUnlocked ? unit.accentColor : '#94A3B8' }}
                        >
                          <div className="duo-popover-title">{node.title}</div>
                          <div className="duo-popover-sub">{node.subtitle}</div>

                          {!unitUnlocked ? (
                            <button
                              type="button"
                              className="duo-cta-btn"
                              style={{
                                background: '#FFC800',
                                color: '#1B2230',
                                boxShadow: '0 4px 0 #D49E00',
                              }}
                              onClick={() => {
                                setSelectedNode(null);
                                onStartLesson(createJumpAheadExamNode(unit));
                              }}
                            >
                              <KeyRound size={16} /> 飛び級試験で解放
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="duo-cta-btn"
                              style={{
                                background: unit.accentColor,
                                boxShadow: `0 4px 0 ${unit.accentDark}`,
                              }}
                              onClick={() => {
                                setSelectedNode(null);
                                onStartLesson(node);
                              }}
                            >
                              {completed
                                ? `追加練習 (+${Math.round(node.xpReward / 2)} XP)`
                                : `開始 (+${node.xpReward} XP)`}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Right Compact Gamification Rail */}
      <aside className="duo-right-rail">
        <div className="duo-stats-strip">
          <div className="duo-stat-pill" title="連続日数">
            <Flame size={20} color="#FF9600" fill={profile.streakDays > 0 ? '#FF9600' : 'none'} />
            <span style={{ color: '#D97706' }}>{profile.streakDays}</span>
          </div>
          <div className="duo-stat-pill" title="XP">
            <Zap size={20} color="#1CB0F6" fill="#1CB0F6" />
            <span style={{ color: '#0284C7' }}>{profile.xp}</span>
          </div>
          <div className="duo-stat-pill" title="ハート">
            <Heart size={20} color="#FF4B4B" fill="#FF4B4B" />
            <span style={{ color: '#DC2626' }}>{profile.hearts}</span>
          </div>
        </div>

        {profile.hearts < profile.maxHearts && (
          <button
            type="button"
            className="duo-cta-btn"
            style={{ background: '#FF4B4B', boxShadow: '0 4px 0 #CC3333', fontSize: '0.86rem' }}
            onClick={handleRefillHearts}
          >
            ❤️ ハート回復
          </button>
        )}

        <div className="duo-rail-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span className="badge" style={{ background: league.bg, color: league.color, fontSize: '0.82rem' }}>
              🏆 {league.name}
            </span>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              {profile.masteredSignIds.length.toLocaleString()} / {SIGN_DICTIONARY.length.toLocaleString()} 語
            </span>
          </div>
          <div className="duo-xp-bar-track">
            <div
              className="duo-xp-bar-fill"
              style={{
                width: `${Math.min(
                  100,
                  profile.masteredSignIds.length > 0
                    ? Math.max(2, Math.round((profile.masteredSignIds.length / SIGN_DICTIONARY.length) * 100))
                    : 0
                )}%`,
                background: league.color,
              }}
            />
          </div>
        </div>

        <div className="duo-rail-card">
          <div style={{ fontWeight: 800, fontSize: '0.92rem', marginBottom: 10 }}>クエスト</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            {quests.map((q) => {
              const pct = Math.min(100, Math.round((q.current / q.target) * 100));
              const done = q.current >= q.target;
              const claimed = profile.claimedQuestIds.includes(q.id);
              return (
                <div key={q.id} className="duo-quest-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span>{q.emoji}</span>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 700 }}>
                        <span>{q.title}</span>
                        <span style={{ color: 'var(--text-muted)' }}>{q.current}/{q.target}</span>
                      </div>
                      <div className="duo-xp-bar-track" style={{ marginTop: 4, height: 9 }}>
                        <div
                          className="duo-xp-bar-fill"
                          style={{ width: `${pct}%`, background: done ? '#FFC800' : '#58CC02' }}
                        />
                      </div>
                    </div>
                  </div>
                  {done && !claimed && (
                    <button
                      type="button"
                      className="duo-cta-btn"
                      style={{
                        marginTop: 7,
                        padding: '6px 10px',
                        fontSize: '0.78rem',
                        background: '#FFC800',
                        color: '#1B2230',
                        boxShadow: '0 3px 0 #D49E00',
                      }}
                      onClick={() => handleClaimQuest(q.id, q.rewardXp)}
                    >
                      🎁 +{q.rewardXp} XP
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {onRequestReset && (
          <button
            type="button"
            className="btn btn-outline"
            style={{
              width: '100%',
              padding: '9px 12px',
              fontSize: '0.84rem',
              color: '#B42318',
              borderColor: '#F2C6C2',
              justifyContent: 'center',
            }}
            onClick={onRequestReset}
            data-testid="path-reset-btn"
          >
            <RotateCcw size={15} /> 学習進捗をリセット
          </button>
        )}
      </aside>

      {/* Paginated Searchable Unit Guidebook Modal */}
      {guidebookUnit && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setGuidebookUnit(null);
          }}
        >
          <div className="modal-panel" style={{ maxWidth: 560, maxHeight: '86vh', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                UNIT {guidebookUnit.number}：{guidebookUnit.title}（{guidebookUnit.cefr}・{guidebookUnit.totalWords}語）
              </h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setGuidebookUnit(null)}
                aria-label="閉じる"
              >
                <X size={16} />
              </button>
            </div>

            <div className="alert-box alert-info" style={{ marginTop: 0, padding: '8px 12px', fontWeight: 600 }}>
              {guidebookUnit.guideTip}
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div style={{ position: 'relative', flex: 1 }}>
                <Search
                  size={15}
                  style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
                />
                <input
                  type="text"
                  value={guideQuery}
                  onChange={(e) => {
                    setGuideQuery(e.target.value);
                    setGuidePage(0);
                  }}
                  placeholder="ユニット内を検索"
                  style={{
                    width: '100%',
                    padding: '8px 10px 8px 32px',
                    borderRadius: 10,
                    border: '1.5px solid var(--border-soft)',
                    fontSize: '0.86rem',
                  }}
                />
              </div>
              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                {guideFilteredSigns.length}語
              </span>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, minHeight: 220 }}>
              {guidePageSigns.length === 0 ? (
                <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '32px 12px', fontSize: '0.86rem' }}>
                  該当する語彙がありません
                </div>
              ) : (
                guidePageSigns.map((s) => {
                const isDone = masteredSet.has(s.id);
                return (
                  <div key={s.id} className="tip-item" style={{ padding: '8px 11px', background: isDone ? '#F2FBF0' : undefined }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ fontWeight: 800, fontSize: '0.92rem' }}>
                        {isDone && <span style={{ color: '#46A302', marginRight: 5 }}>✓</span>}
                        {s.word}
                      </div>
                      {s.compoundGloss && (
                        <span className="badge" style={{ background: '#EEF2FF', color: '#4338CA', fontSize: '0.68rem', whiteSpace: 'nowrap' }}>
                          {s.compoundGloss}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                      {s.handshapeTip} ／ {s.motionTip}
                    </div>
                  </div>
                );
              })
              )}
            </div>

            {guideTotalPages > 1 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                  disabled={safeGuidePage <= 0}
                  onClick={() => setGuidePage((p) => Math.max(0, p - 1))}
                >
                  <ChevronLeft size={14} /> 前
                </button>
                <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                  {safeGuidePage + 1} / {guideTotalPages}
                </span>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                  disabled={safeGuidePage >= guideTotalPages - 1}
                  onClick={() => setGuidePage((p) => Math.min(guideTotalPages - 1, p + 1))}
                >
                  次 <ChevronRight size={14} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
