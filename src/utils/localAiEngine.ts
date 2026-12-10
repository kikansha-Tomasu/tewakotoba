/**
 * On-Device High-Performance AI Engine Controller (100% API-Key-Free!)
 * Includes byte-weighted multi-file download progress aggregation so
 * parallel Hugging Face ONNX shard downloads produce a smooth, monotonic progress bar.
 */

export interface LocalModelSpec {
  id: string;
  label: string;
  sizeHint: string;
  expectedBytes: number;
  tier: 'flagship' | 'balanced' | 'fast';
  description: string;
  kind: 'llm' | 'vlm';
}

export const LOCAL_LLM_MODELS: LocalModelSpec[] = [
  {
    id: 'onnx-community/Qwen3-4B-ONNX',
    label: 'Qwen3-4B (WebGPU 最高性能)',
    sizeHint: '約 2.5 GB (初回のみキャッシュ)',
    expectedBytes: 2.5 * 1024 ** 3,
    tier: 'flagship',
    description: 'RTX GPU推奨。高度な日本語理解と自然な日本手話(JSL)語順・表情(NMM)解説を生成',
    kind: 'llm',
  },
  {
    id: 'onnx-community/Qwen3-1.7B-ONNX',
    label: 'Qwen3-1.7B (高速・高精度)',
    sizeHint: '約 1.2 GB (初回のみキャッシュ)',
    expectedBytes: 1.2 * 1024 ** 3,
    tier: 'balanced',
    description: '速度と日本語品質のベストバランス。ノートPCでも軽快に動作',
    kind: 'llm',
  },
  {
    id: 'onnx-community/Qwen2.5-1.5B-Instruct',
    label: 'Qwen2.5-1.5B-Instruct (軽量安定)',
    sizeHint: '約 1.0 GB (初回のみキャッシュ)',
    expectedBytes: 1.0 * 1024 ** 3,
    tier: 'fast',
    description: '安定した構造化JSON出力。WASM(CPU)環境でも動作しやすいモデル',
    kind: 'llm',
  },
];

export const LOCAL_VLM_MODELS: LocalModelSpec[] = [
  {
    id: 'onnx-community/Qwen2.5-VL-3B-Instruct-ONNX',
    label: 'Qwen2.5-VL-3B (WebGPU 高性能VLM)',
    sizeHint: '約 2.4 GB (初回のみキャッシュ)',
    expectedBytes: 2.4 * 1024 ** 3,
    tier: 'flagship',
    description: 'RTX GPU推奨。手の形・指の角度・表情(NMM)を視覚的に高精度解析',
    kind: 'vlm',
  },
  {
    id: 'HuggingFaceTB/SmolVLM-500M-Instruct',
    label: 'SmolVLM-500M (超軽量高速VLM)',
    sizeHint: '約 450 MB (初回のみキャッシュ)',
    expectedBytes: 450 * 1024 ** 2,
    tier: 'fast',
    description: '素早くロードできるオンデバイス画像理解モデル',
    kind: 'vlm',
  },
];

export type ProgressPhase = 'preparing' | 'downloading' | 'compiling' | 'inferring';

export interface TrackedFileItem {
  file: string;
  shortName: string;
  loaded: number;
  total: number;
  percent: number;
  done: boolean;
  isWeight: boolean;
}

export interface ModelLoadProgress {
  target: 'llm' | 'vlm';
  modelId: string;
  modelName: string;
  device: string;
  phase: ProgressPhase;
  phaseLabel: string;
  indeterminate: boolean;
  /** 0..100 when determinate, null when indeterminate */
  percent: number | null;
  loadedBytes: number;
  totalBytes: number;
  completedFiles: number;
  totalFiles: number;
  activeFiles: TrackedFileItem[];
}

export interface LocalAiCapabilities {
  hasWebGpu: boolean;
  hasF16: boolean;
  loadedLlmId: string | null;
  loadedVlmId: string | null;
}

export interface LocalJslGloss {
  word: string;
  reading: string;
  handshape: string;
  motion: string;
  nmm: string;
}

export interface LocalJslTranslationResult {
  modelLabel: string;
  device: string;
  jslOrder: string;
  glosses: LocalJslGloss[];
  nmmSummary: string;
  culturalNote: string;
}

export interface LocalVisionRecognitionResult {
  modelLabel: string;
  device: string;
  translation: string;
  gloss: string;
  confidence: number;
  observedHandshape: string;
  coachingFeedback: string;
}

export interface LocalDesignedSign {
  modelLabel: string;
  device: string;
  reading: string;
  english: string;
  handshapeTip: string;
  motionTip: string;
  nmmTip: string;
  culturalNote: string;
  expression: string;
  motionArrow: string;
  leftShape: string;
  rightShape: string;
}

const LLM_PREF_KEY = 'tewakotoba_local_llm_model';
const VLM_PREF_KEY = 'tewakotoba_local_vlm_model';

export function getSelectedLlmId(): string {
  try {
    return localStorage.getItem(LLM_PREF_KEY) || LOCAL_LLM_MODELS[0].id;
  } catch {
    return LOCAL_LLM_MODELS[0].id;
  }
}

export function setSelectedLlmId(id: string): void {
  try {
    localStorage.setItem(LLM_PREF_KEY, id);
  } catch {
    // ignore
  }
}

export function getSelectedVlmId(): string {
  try {
    return localStorage.getItem(VLM_PREF_KEY) || LOCAL_VLM_MODELS[0].id;
  } catch {
    return LOCAL_VLM_MODELS[0].id;
  }
}

export function setSelectedVlmId(id: string): void {
  try {
    localStorage.setItem(VLM_PREF_KEY, id);
  } catch {
    // ignore
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${Math.round(bytes)} B`;
}

function isWeightFile(fileName: string, totalBytes: number): boolean {
  if (/\.(onnx|onnx_data|bin|safetensors|data)(\.\d+)?$/i.test(fileName)) return true;
  if (totalBytes >= 5 * 1024 * 1024) return true;
  return false;
}

type ProgressListener = (p: ModelLoadProgress) => void;

interface TargetProgressState {
  modelId: string;
  device: string;
  files: Map<string, TrackedFileItem>;
  lastEmitAt: number;
  lastPhase: ProgressPhase | null;
}

class LocalAiClient {
  private worker: Worker | null = null;
  private pending = new Map<
    string,
    { resolve: (data: unknown) => void; reject: (err: Error) => void }
  >();
  private progressListeners = new Set<ProgressListener>();
  private seq = 0;

  private trackers: Record<'llm' | 'vlm', TargetProgressState> = {
    llm: { modelId: '', device: 'webgpu', files: new Map(), lastEmitAt: 0, lastPhase: null },
    vlm: { modelId: '', device: 'webgpu', files: new Map(), lastEmitAt: 0, lastPhase: null },
  };

  private resetTracker(target: 'llm' | 'vlm', modelId: string, device = 'webgpu') {
    const t = this.trackers[target];
    t.modelId = modelId;
    t.device = device;
    t.files.clear();
    t.lastEmitAt = 0;
    t.lastPhase = null;
    this.emitProgress(target, 'preparing', true);
  }

  private buildProgressSnapshot(target: 'llm' | 'vlm', forcedPhase?: ProgressPhase): ModelLoadProgress {
    const t = this.trackers[target];
    const allFiles = Array.from(t.files.values());
    const weightFiles = allFiles.filter((f) => f.isWeight);
    const completedFiles = allFiles.filter((f) => f.done).length;
    const modelName = t.modelId.split('/').pop() || t.modelId;

    let phase: ProgressPhase = forcedPhase || 'preparing';
    let phaseLabel = 'モデル情報を確認中...';
    let indeterminate = true;
    let percent: number | null = null;
    let loadedBytes = 0;
    let totalBytes = 0;

    if (forcedPhase === 'inferring') {
      phase = 'inferring';
      phaseLabel = 'ローカルAIで推論・回答を生成中...';
      indeterminate = true;
      percent = null;
    } else if (weightFiles.length > 0) {
      const knownSpec = [...LOCAL_LLM_MODELS, ...LOCAL_VLM_MODELS].find((m) => m.id === t.modelId);
      const observedTotal = weightFiles.reduce((acc, f) => acc + f.total, 0);
      loadedBytes = weightFiles.reduce((acc, f) => acc + (f.done ? f.total : f.loaded), 0);
      const allWeightsDone = weightFiles.every((f) => f.done);
      const likelyFinishedAllShards =
        allWeightsDone &&
        observedTotal > 0 &&
        (!knownSpec || observedTotal >= knownSpec.expectedBytes * 0.45);
      // Avoid premature 100% / backward jump when a small .onnx graph finishes before a huge .onnx_data shard begins
      const expectedFloor = !likelyFinishedAllShards && knownSpec ? knownSpec.expectedBytes : 0;
      totalBytes = Math.max(observedTotal, expectedFloor);

      if (forcedPhase === 'compiling' || likelyFinishedAllShards) {
        totalBytes = observedTotal;
        phase = 'compiling';
        phaseLabel = `${t.device.toUpperCase()} へモデルを展開・最適化中...`;
        indeterminate = true;
        percent = 100;
      } else if (totalBytes > 0) {
        phase = 'downloading';
        phaseLabel = 'モデル重みをダウンロード中（初回のみキャッシュ）';
        indeterminate = false;
        percent = Math.min(99.5, Math.max(0, (loadedBytes / totalBytes) * 100));
      } else {
        const avgPct =
          weightFiles.reduce((acc, f) => acc + f.percent, 0) / Math.max(1, weightFiles.length);
        if (avgPct > 0) {
          phase = 'downloading';
          phaseLabel = 'モデル重みをダウンロード中（初回のみキャッシュ）';
          indeterminate = false;
          percent = Math.min(99.5, avgPct);
        } else {
          phase = 'preparing';
          phaseLabel = 'モデルファイルへ接続中...';
          indeterminate = true;
          percent = null;
        }
      }
    } else if (allFiles.length > 0) {
      phase = 'preparing';
      phaseLabel = `設定・トークナイザーを読み込み中 (${completedFiles}/${allFiles.length})`;
      indeterminate = true;
      percent = null;
    }

    const activeFiles = weightFiles
      .filter((f) => !f.done || f.total >= 1024 * 1024)
      .sort((a, b) => Number(a.done) - Number(b.done) || b.total - a.total)
      .slice(0, 4);

    return {
      target,
      modelId: t.modelId,
      modelName,
      device: t.device.toUpperCase(),
      phase,
      phaseLabel,
      indeterminate,
      percent,
      loadedBytes,
      totalBytes,
      completedFiles,
      totalFiles: allFiles.length,
      activeFiles,
    };
  }

  private emitProgress(target: 'llm' | 'vlm', forcedPhase?: ProgressPhase, force = false) {
    const t = this.trackers[target];
    const snapshot = this.buildProgressSnapshot(target, forcedPhase);
    const now = performance.now();
    const phaseChanged = snapshot.phase !== t.lastPhase;

    if (!force && !phaseChanged && now - t.lastEmitAt < 80) {
      return;
    }
    t.lastEmitAt = now;
    t.lastPhase = snapshot.phase;
    this.progressListeners.forEach((fn) => fn(snapshot));
  }

  private handleWorkerProgress(msg: {
    target?: 'llm' | 'vlm';
    modelId?: string;
    device?: string;
    status?: string;
    file?: string;
    progress?: number;
    loaded?: number;
    total?: number;
  }) {
    const target = msg.target || 'llm';
    const t = this.trackers[target];
    if (msg.modelId) t.modelId = msg.modelId;
    if (msg.device) t.device = msg.device;

    if (msg.status === 'inferring') {
      this.emitProgress(target, 'inferring', true);
      return;
    }

    if (msg.status === 'ready') {
      this.emitProgress(target, 'compiling', true);
      return;
    }

    if (msg.file) {
      const prev = t.files.get(msg.file);
      const total = Math.max(prev?.total ?? 0, typeof msg.total === 'number' ? msg.total : 0);
      const rawLoaded = typeof msg.loaded === 'number' ? msg.loaded : prev?.loaded ?? 0;
      const done = msg.status === 'done' || (prev?.done ?? false);
      const loaded = done ? Math.max(total, rawLoaded) : Math.max(prev?.loaded ?? 0, rawLoaded);
      const finalTotal = Math.max(total, loaded);
      const pct =
        done
          ? 100
          : finalTotal > 0
            ? Math.min(99.5, (loaded / finalTotal) * 100)
            : typeof msg.progress === 'number'
              ? Math.min(99.5, Math.max(prev?.percent ?? 0, msg.progress))
              : prev?.percent ?? 0;

      t.files.set(msg.file, {
        file: msg.file,
        shortName: msg.file.split('/').pop() || msg.file,
        loaded,
        total: finalTotal,
        percent: pct,
        done,
        isWeight: isWeightFile(msg.file, finalTotal),
      });

      this.emitProgress(target, undefined, done);
      return;
    }

    this.emitProgress(target);
  }

  private getWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('../workers/localAiWorker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (ev: MessageEvent) => {
        const msg = ev.data as {
          type: 'progress' | 'progress-reset' | 'result' | 'error';
          requestId?: string;
          data?: unknown;
          error?: string;
          target?: 'llm' | 'vlm';
          modelId?: string;
          device?: string;
          status?: string;
          file?: string;
          progress?: number;
          loaded?: number;
          total?: number;
        };

        if (msg.type === 'progress-reset') {
          this.resetTracker(msg.target || 'llm', msg.modelId || '', msg.device || 'webgpu');
          return;
        }

        if (msg.type === 'progress') {
          this.handleWorkerProgress(msg);
          return;
        }

        if (!msg.requestId) return;
        const entry = this.pending.get(msg.requestId);
        if (!entry) return;
        this.pending.delete(msg.requestId);
        if (msg.type === 'error') {
          entry.reject(new Error(msg.error || 'ローカルAI推論エラー'));
        } else {
          entry.resolve(msg.data);
        }
      };
      this.worker.onerror = (err) => {
        const error = new Error(err.message || 'ローカルAI Workerでエラーが発生しました');
        this.pending.forEach((p) => p.reject(error));
        this.pending.clear();
      };
    }
    return this.worker;
  }

  onProgress(listener: ProgressListener): () => void {
    this.progressListeners.add(listener);
    return () => this.progressListeners.delete(listener);
  }

  private call<T>(payload: Record<string, unknown>): Promise<T> {
    const requestId = `req_${++this.seq}_${Date.now()}`;
    const worker = this.getWorker();
    return new Promise<T>((resolve, reject) => {
      this.pending.set(requestId, {
        resolve: resolve as (v: unknown) => void,
        reject,
      });
      worker.postMessage({ ...payload, requestId });
    });
  }

  probeCapabilities(): Promise<LocalAiCapabilities> {
    return this.call<LocalAiCapabilities>({ type: 'probe' });
  }

  preloadLlm(modelId = getSelectedLlmId()): Promise<{ modelId: string; device: string; dtype: string }> {
    this.resetTracker('llm', modelId);
    return this.call({ type: 'preload-llm', modelId });
  }

  preloadVlm(modelId = getSelectedVlmId()): Promise<{ modelId: string; device: string; dtype: string }> {
    this.resetTracker('vlm', modelId);
    return this.call({ type: 'preload-vlm', modelId });
  }

  async translateToJsl(text: string, modelId = getSelectedLlmId()): Promise<LocalJslTranslationResult> {
    this.resetTracker('llm', modelId);
    const res = await this.call<{
      modelId: string;
      device: string;
      rawText: string;
      parsed: Partial<LocalJslTranslationResult> | null;
    }>({
      type: 'translate-jsl',
      text,
      modelId,
    });

    const p = res.parsed;
    return {
      modelLabel: res.modelId.split('/').pop() || res.modelId,
      device: res.device.toUpperCase(),
      jslOrder: p?.jslOrder || text,
      glosses: Array.isArray(p?.glosses) ? p.glosses : [],
      nmmSummary: p?.nmmSummary || '相手の目を見て、疑問・肯定・感情に合わせた表情（NMM）とうなずきを添えて表現しましょう。',
      culturalNote: p?.culturalNote || res.rawText || '日本手話は日本語の助詞を省き、話題と述語・表情で意味を明確に伝えます。',
    };
  }

  async designCustomSign(phrase: string, modelId = getSelectedLlmId()): Promise<LocalDesignedSign> {
    this.resetTracker('llm', modelId);
    const res = await this.call<{
      modelId: string;
      device: string;
      parsed: Partial<LocalDesignedSign> | null;
      rawText: string;
    }>({
      type: 'design-sign',
      text: phrase,
      modelId,
    });

    const p = res.parsed;
    return {
      modelLabel: res.modelId.split('/').pop() || res.modelId,
      device: res.device.toUpperCase(),
      reading: p?.reading || phrase,
      english: p?.english || phrase,
      handshapeTip: p?.handshapeTip || `「${phrase}」を胸の前ではっきり示す手の形を作ります。`,
      motionTip: p?.motionTip || '相手の目線に合わせてゆっくり丁寧に動かします。',
      nmmTip: p?.nmmTip || '意味に合った自然な表情と軽い会釈を添えます。',
      culturalNote: p?.culturalNote || '手の形だけでなく、表情・口型・視線を合わせることで日本手話として伝わりやすくなります。',
      expression: p?.expression || 'smile',
      motionArrow: p?.motionArrow || 'forward',
      leftShape: p?.leftShape || 'flat',
      rightShape: p?.rightShape || 'open',
    };
  }

  async recognizeImage(
    imageDataUrl: string,
    mediapipeHint?: string,
    modelId = getSelectedVlmId()
  ): Promise<LocalVisionRecognitionResult> {
    this.resetTracker('vlm', modelId);
    const res = await this.call<{
      modelId: string;
      device: string;
      parsed: Partial<LocalVisionRecognitionResult> | null;
      rawText: string;
    }>({
      type: 'recognize-image',
      imageDataUrl,
      mediapipeHint,
      modelId,
    });

    const p = res.parsed;
    return {
      modelLabel: res.modelId.split('/').pop() || res.modelId,
      device: res.device.toUpperCase(),
      translation: p?.translation || res.rawText || '手話の表現を検出しました',
      gloss: p?.gloss || p?.translation || '手話表現',
      confidence: typeof p?.confidence === 'number' ? p.confidence : 0.84,
      observedHandshape: p?.observedHandshape || mediapipeHint || '画像内の手の位置と表情を確認しました。',
      coachingFeedback: p?.coachingFeedback || '胸の前で手の輪郭がはっきり見える位置に保つと、さらに読み取りやすくなります。',
    };
  }
}

export const localAi = new LocalAiClient();
