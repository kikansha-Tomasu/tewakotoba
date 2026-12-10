import React from 'react';
import { CheckCircle2, Cpu, Loader2 } from 'lucide-react';
import { formatBytes, type ModelLoadProgress } from '../utils/localAiEngine';

interface ModelProgressCardProps {
  progress: ModelLoadProgress;
}

export const ModelProgressCard: React.FC<ModelProgressCardProps> = ({ progress }) => {
  const showBytes = progress.totalBytes > 0 && progress.phase === 'downloading';
  const displayPercent = progress.percent !== null ? `${progress.percent.toFixed(1)}%` : null;

  const shortPhase =
    progress.phase === 'downloading'
      ? 'モデル取得中'
      : progress.phase === 'compiling'
        ? 'GPU最適化中'
        : progress.phase === 'inferring'
          ? '推論中'
          : '準備中';

  return (
    <div className="model-progress-card" role="status" aria-live="polite">
      <div className="model-progress-header">
        <div className="model-progress-title">
          <Loader2 size={15} className="spin" />
          <span>{shortPhase}</span>
        </div>
        <div className="model-progress-meta">
          <span className="model-progress-badge">
            <Cpu size={12} /> {progress.modelName}
          </span>
          {displayPercent && !progress.indeterminate && (
            <span className="model-progress-pct">{displayPercent}</span>
          )}
        </div>
      </div>

      <div className="progress-track">
        {progress.indeterminate ? (
          <div className="progress-bar-indeterminate" />
        ) : (
          <div
            className="progress-bar-fill"
            style={{ width: `${Math.max(2, Math.min(100, progress.percent ?? 0))}%` }}
          />
        )}
      </div>

      <div className="model-progress-sub">
        <span>
          {showBytes
            ? `${formatBytes(progress.loadedBytes)} / ${formatBytes(progress.totalBytes)}`
            : `${progress.device}`}
        </span>
        {progress.totalFiles > 0 && (
          <span className="model-progress-files-count">
            {progress.completedFiles}/{progress.totalFiles}
          </span>
        )}
      </div>

      {progress.activeFiles.length > 0 && progress.phase === 'downloading' && (
        <div className="model-progress-file-list">
          {progress.activeFiles.map((f) => (
            <div key={f.file} className="model-progress-file-row">
              <span className="file-name" title={f.file}>
                {f.done ? (
                  <CheckCircle2 size={12} color="#2A8C82" style={{ flexShrink: 0 }} />
                ) : (
                  <span className="file-dot" />
                )}
                <span className="file-name-text">{f.shortName}</span>
              </span>
              <span className="file-stat">
                {f.total > 0 ? `${Math.round(f.percent)}%` : '...'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
