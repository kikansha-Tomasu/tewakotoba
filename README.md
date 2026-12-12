# TewaKotoba — Local AI Japanese Sign Language Studio

[日本語はこちら](README.ja.md)

An application for bidirectional Japanese Sign Language (JSL) translation, learning, illustrated guides, and HD video generation. **No external API keys are required; everything runs locally on your PC.**

## Local AI models

1. **MediaPipe HandLandmarker (float16 GPU, bundled with the app)**
   - Analyzes 3D landmarks for both hands (42 points total) in real time from a webcam, uploaded images, or video, using the local GPU.
   - Sliding-window trajectory recognition supports dynamic and two-handed signs offline, including “Thank you,” “Hello,” “Goodbye,” “I understand,” and “Help me.”

2. **On-device LLM (Transformers.js + WebGPU)**
   - **`onnx-community/Qwen3-4B-ONNX`** (recommended; optimized for RTX GPUs / Q4F16)
   - **`onnx-community/Qwen3-1.7B-ONNX`** (balanced performance)
   - **`onnx-community/Qwen2.5-1.5B-Instruct`** (lightweight and stable)
   - Converts free-form Japanese into natural JSL word order with non-manual marker (NMM) explanations, and automatically designs sign motions and illustrations for phrases not in the dictionary. Models are cached in the browser on first use and work offline on subsequent uses.

3. **On-device multimodal VLM (Transformers.js + WebGPU)**
   - **`onnx-community/Qwen2.5-VL-3B-Instruct-ONNX`** (RTX GPU recommended)
   - **`HuggingFaceTB/SmolVLM-500M-Instruct`** (ultra-lightweight)
   - Visually analyzes hand shapes and facial expressions (NMM) from the camera or images to provide Japanese translations and coaching.

4. **Local illustrated-guide and HD video studio**
   - From any phrase, generate and save a **1500×880 three-step illustrated poster PNG** (① setup → ② movement → ③ finish), a **960×960 illustration card PNG**, and **720p/1080p example videos** (MP4/WebM with slow playback and an audio rhythm guide), entirely on your PC.

## Standalone executable (`TewaKotoba.exe`)

- `TewaKotoba.exe` is a single Windows executable containing the Node.js runtime, server, frontend, MediaPipe GPU model (`hand_landmarker.task` and WASM), and 7,000-word dictionary.
- Double-click it to launch the app, which opens automatically in an app window in Microsoft Edge or Google Chrome.

## Development and build commands

```powershell
# Start the development server
npm run dev

# Build for production
npm run build

# Rebuild the standalone Windows executable (TewaKotoba.exe)
npm run build:exe
```
