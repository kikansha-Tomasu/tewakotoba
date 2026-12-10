/// <reference lib="webworker" />
import {
  AutoModelForImageTextToText,
  AutoProcessor,
  env,
  load_image,
  pipeline,
  type PreTrainedModel,
  type Processor,
} from '@huggingface/transformers';

// Always run fully client-side with browser Cache API persistence (offline after first load)
env.allowLocalModels = false;
env.useBrowserCache = true;

type TextGenPipe = Awaited<ReturnType<typeof pipeline<'text-generation'>>>;

let loadedLlmId: string | null = null;
let llmPipe: TextGenPipe | null = null;

let loadedVlmId: string | null = null;
let vlmProcessor: Processor | null = null;
let vlmModel: PreTrainedModel | null = null;

async function detectWebGpuSupport(): Promise<{ hasWebGpu: boolean; hasF16: boolean }> {
  try {
    const gpu = (
      self.navigator as unknown as {
        gpu?: { requestAdapter: () => Promise<{ features: Set<string> } | null> };
      }
    ).gpu;
    if (!gpu) return { hasWebGpu: false, hasF16: false };
    const adapter = await gpu.requestAdapter();
    if (!adapter) return { hasWebGpu: false, hasF16: false };
    return {
      hasWebGpu: true,
      hasF16: adapter.features?.has('shader-f16') ?? false,
    };
  } catch {
    return { hasWebGpu: false, hasF16: false };
  }
}

function stripThinkBlocks(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const clean = stripThinkBlocks(raw);
  const fenced = clean.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() || clean;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function extractAssistantText(output: unknown): string {
  const arr = Array.isArray(output) ? output : [output];
  const first = arr[0] as { generated_text?: unknown } | undefined;
  const gen = first?.generated_text;
  if (typeof gen === 'string') return gen;
  if (Array.isArray(gen)) {
    const last = gen[gen.length - 1] as { content?: unknown } | undefined;
    if (typeof last?.content === 'string') return last.content;
    if (Array.isArray(last?.content)) {
      return last.content
        .map((c) => (typeof c === 'string' ? c : (c as { text?: string }).text || ''))
        .join('');
    }
  }
  return '';
}

async function ensureLlm(
  modelId: string,
  requestId: string
): Promise<{ pipe: TextGenPipe; device: string; dtype: string }> {
  const { hasWebGpu, hasF16 } = await detectWebGpuSupport();
  const device: 'webgpu' | 'wasm' = hasWebGpu ? 'webgpu' : 'wasm';
  const dtype: 'q4f16' | 'q4' = hasWebGpu ? (hasF16 ? 'q4f16' : 'q4') : 'q4';

  if (llmPipe && loadedLlmId === modelId) {
    return { pipe: llmPipe, device, dtype };
  }

  llmPipe = null;
  loadedLlmId = null;

  const loadWith = async (dev: 'webgpu' | 'wasm', dt: 'q4f16' | 'q4') => {
    self.postMessage({
      type: 'progress-reset',
      requestId,
      target: 'llm',
      modelId,
      device: dev,
    });
    return pipeline('text-generation', modelId, {
      device: dev,
      dtype: dt,
      progress_callback: (info: Record<string, unknown>) => {
        self.postMessage({
          type: 'progress',
          requestId,
          target: 'llm',
          modelId,
          device: dev,
          ...info,
        });
      },
    });
  };

  try {
    llmPipe = await loadWith(device, dtype);
    loadedLlmId = modelId;
    return { pipe: llmPipe, device, dtype };
  } catch {
    try {
      llmPipe = await loadWith(device, 'q4');
      loadedLlmId = modelId;
      return { pipe: llmPipe, device, dtype: 'q4' };
    } catch {
      llmPipe = await loadWith('wasm', 'q4');
      loadedLlmId = modelId;
      return { pipe: llmPipe, device: 'wasm', dtype: 'q4' };
    }
  }
}

async function ensureVlm(
  modelId: string,
  requestId: string
): Promise<{ processor: Processor; model: PreTrainedModel; device: string; dtype: string }> {
  const { hasWebGpu, hasF16 } = await detectWebGpuSupport();
  const device: 'webgpu' | 'wasm' = hasWebGpu ? 'webgpu' : 'wasm';
  const dtype: 'q4f16' | 'q4' = hasWebGpu ? (hasF16 ? 'q4f16' : 'q4') : 'q4';

  if (vlmProcessor && vlmModel && loadedVlmId === modelId) {
    return { processor: vlmProcessor, model: vlmModel, device, dtype };
  }

  vlmProcessor = null;
  vlmModel = null;
  loadedVlmId = null;

  const progressCb = (dev: string) => (info: Record<string, unknown>) => {
    self.postMessage({
      type: 'progress',
      requestId,
      target: 'vlm',
      modelId,
      device: dev,
      ...info,
    });
  };

  const processor = await AutoProcessor.from_pretrained(modelId, {
    progress_callback: progressCb(device),
  });

  const loadModelWith = async (
    dev: 'webgpu' | 'wasm',
    dt?: 'q4f16' | 'q4' | Record<string, 'fp16' | 'q4f16' | 'q4' | 'fp32'>
  ) => {
    self.postMessage({
      type: 'progress-reset',
      requestId,
      target: 'vlm',
      modelId,
      device: dev,
    });
    return AutoModelForImageTextToText.from_pretrained(modelId, {
      device: dev,
      ...(dt ? { dtype: dt } : {}),
      progress_callback: progressCb(dev),
    });
  };

  let model: PreTrainedModel;
  let usedDevice = device;
  let usedDtype: string = dtype;
  const attempts: Array<{
    dev: 'webgpu' | 'wasm';
    dt?: 'q4f16' | 'q4' | Record<string, 'fp16' | 'q4f16' | 'q4' | 'fp32'>;
    label: string;
  }> = [
    ...(hasWebGpu
      ? [
          {
            dev: 'webgpu' as const,
            dt: {
              embed_tokens: hasF16 ? ('fp16' as const) : ('fp32' as const),
              vision_encoder: hasF16 ? ('fp16' as const) : ('q4' as const),
              decoder_model_merged: hasF16 ? ('q4f16' as const) : ('q4' as const),
            },
            label: hasF16 ? 'fp16+q4f16' : 'q4',
          },
          { dev: 'webgpu' as const, dt: dtype, label: dtype },
          { dev: 'webgpu' as const, dt: 'q4' as const, label: 'q4' },
          { dev: 'webgpu' as const, dt: undefined, label: 'auto' },
        ]
      : []),
    { dev: 'wasm', dt: 'q4', label: 'q4' },
    { dev: 'wasm', dt: undefined, label: 'auto' },
  ];

  let lastErr: unknown = null;
  let loaded: PreTrainedModel | null = null;
  for (const a of attempts) {
    try {
      loaded = await loadModelWith(a.dev, a.dt);
      usedDevice = a.dev;
      usedDtype = a.label;
      break;
    } catch (e) {
      lastErr = e;
    }
  }
  if (!loaded) {
    throw lastErr instanceof Error ? lastErr : new Error('VLMモデルの読み込みに失敗しました');
  }
  model = loaded;

  vlmProcessor = processor;
  vlmModel = model;
  loadedVlmId = modelId;
  return { processor, model, device: usedDevice, dtype: usedDtype };
}

self.onmessage = async (event: MessageEvent) => {
  const msg = event.data as {
    type: 'probe' | 'preload-llm' | 'preload-vlm' | 'translate-jsl' | 'recognize-image' | 'design-sign';
    requestId: string;
    modelId?: string;
    text?: string;
    imageDataUrl?: string;
    mediapipeHint?: string;
  };

  const { type, requestId } = msg;

  try {
    if (type === 'probe') {
      const caps = await detectWebGpuSupport();
      self.postMessage({
        type: 'result',
        requestId,
        data: {
          ...caps,
          loadedLlmId,
          loadedVlmId,
        },
      });
      return;
    }

    if (type === 'preload-llm') {
      const modelId = msg.modelId || 'onnx-community/Qwen3-4B-ONNX';
      const info = await ensureLlm(modelId, requestId);
      self.postMessage({
        type: 'result',
        requestId,
        data: { modelId, device: info.device, dtype: info.dtype },
      });
      return;
    }

    if (type === 'preload-vlm') {
      const modelId = msg.modelId || 'onnx-community/Qwen2.5-VL-3B-Instruct-ONNX';
      const info = await ensureVlm(modelId, requestId);
      self.postMessage({
        type: 'result',
        requestId,
        data: { modelId, device: info.device, dtype: info.dtype },
      });
      return;
    }

    if (type === 'translate-jsl') {
      const modelId = msg.modelId || 'onnx-community/Qwen3-4B-ONNX';
      const inputText = (msg.text || '').trim();
      const { pipe, device } = await ensureLlm(modelId, requestId);

      const messages = [
        {
          role: 'system',
          content:
            'あなたは日本手話（JSL）の専門通訳士です。必ず有効なJSONオブジェクトのみを日本語で出力してください。余計な前置きや思考文は出力しないでください。',
        },
        {
          role: 'user',
          content: `/no_think
次の日本語を自然な日本手話（JSL）の語順と単語列に翻訳し、以下のJSON形式のみで返答してください。
入力文: "${inputText}"

出力JSON:
{
  "jslOrder": "単語1 / 単語2 / 単語3",
  "glosses": [
    {
      "word": "手話単語",
      "handshape": "手の形と位置（簡潔に1文）",
      "motion": "動かし方（簡潔に1文）",
      "nmm": "表情・うなずき・視線（簡潔に1文）"
    }
  ],
  "nmmSummary": "文全体の表情・うなずき・眉のコツ（1文）",
  "culturalNote": "自然な日本手話表現のポイント（1文）"
}`,
        },
      ];

      self.postMessage({
        type: 'progress',
        requestId,
        target: 'llm',
        modelId,
        device,
        status: 'inferring',
      });

      const output = await pipe(messages, {
        max_new_tokens: 520,
        do_sample: false,
      });

      const rawText = extractAssistantText(output);
      const parsed = extractJsonObject(rawText);

      self.postMessage({
        type: 'result',
        requestId,
        data: {
          modelId,
          device,
          rawText: stripThinkBlocks(rawText),
          parsed,
        },
      });
      return;
    }

    if (type === 'design-sign') {
      const modelId = msg.modelId || 'onnx-community/Qwen3-4B-ONNX';
      const phrase = (msg.text || '').trim();
      const { pipe, device } = await ensureLlm(modelId, requestId);

      const messages = [
        {
          role: 'system',
          content:
            'あなたは日本手話（JSL）の教材設計者です。指定フレーズの手話表現をJSONのみで出力してください。',
        },
        {
          role: 'user',
          content: `/no_think
日本語フレーズ「${phrase}」の手話教材データを作成し、以下のJSON形式のみで返してください。
{
  "handshapeTip": "手の形と位置のわかりやすい説明（1文）",
  "motionTip": "動かし方のわかりやすい説明（1文）",
  "nmmTip": "表情・うなずき・視線のコツ（1文）",
  "culturalNote": "手話表現の豆知識（1文）",
  "expression": "smile | joy | gentle | apologetic | earnest | question | nod | neutral のいずれか1つ",
  "motionArrow": "up | down | forward | bow | circle | tap | wave | outward | nod のいずれか1つ",
  "leftShape": "open | flat | blade | fist | point | pinch | ok | peace | thumbUp | cup のいずれか1つ",
  "rightShape": "open | flat | blade | fist | point | pinch | ok | peace | thumbUp | cup のいずれか1つ"
}`,
        },
      ];

      self.postMessage({
        type: 'progress',
        requestId,
        target: 'llm',
        modelId,
        device,
        status: 'inferring',
      });

      const output = await pipe(messages, {
        max_new_tokens: 420,
        do_sample: false,
      });

      const rawText = extractAssistantText(output);
      const parsed = extractJsonObject(rawText);

      self.postMessage({
        type: 'result',
        requestId,
        data: { modelId, device, parsed, rawText: stripThinkBlocks(rawText) },
      });
      return;
    }

    if (type === 'recognize-image') {
      const modelId = msg.modelId || 'onnx-community/Qwen2.5-VL-3B-Instruct-ONNX';
      const imageDataUrl = msg.imageDataUrl || '';
      const hint = msg.mediapipeHint || '';
      const { processor, model, device } = await ensureVlm(modelId, requestId);

      const image = await load_image(imageDataUrl);
      const messages = [
        {
          role: 'user',
          content: [
            { type: 'image' },
            {
              type: 'text',
              text: `あなたは日本手話（JSL）の通訳士です。この画像に写っている手の形・位置・表情を観察し、表している手話やジェスチャーの意味を日本語で答えてください。${
                hint ? `（参考・3D骨格センサー検出: ${hint}）` : ''
              }
以下のJSON形式のみで返答してください:
{
  "translation": "翻訳された日本語",
  "gloss": "手話単語",
  "confidence": 0.85,
  "observedHandshape": "観察された手の形と表情",
  "coachingFeedback": "より伝わりやすくするアドバイス（1文）"
}`,
            },
          ],
        },
      ];

      const prompt = processor.apply_chat_template(messages as unknown as Parameters<typeof processor.apply_chat_template>[0], {
        add_generation_prompt: true,
      });
      const inputs = await processor(prompt, [image]);
      self.postMessage({
        type: 'progress',
        requestId,
        target: 'vlm',
        modelId,
        device,
        status: 'inferring',
      });

      const generated = (await model.generate({
        ...inputs,
        max_new_tokens: 260,
        do_sample: false,
      })) as { slice: (a: null, b: [number, null]) => unknown };

      const inputLen = (inputs.input_ids?.dims?.at(-1) as number | undefined) ?? 0;
      const trimmed = inputLen > 0 && typeof generated.slice === 'function'
        ? generated.slice(null, [inputLen, null])
        : generated;

      const decodedList = processor.batch_decode(trimmed as Parameters<typeof processor.batch_decode>[0], {
        skip_special_tokens: true,
      });
      const rawText = Array.isArray(decodedList) ? decodedList.join('') : String(decodedList || '');
      const parsed = extractJsonObject(rawText);

      self.postMessage({
        type: 'result',
        requestId,
        data: { modelId, device, parsed, rawText: stripThinkBlocks(rawText) },
      });
      return;
    }
  } catch (err) {
    self.postMessage({
      type: 'error',
      requestId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
