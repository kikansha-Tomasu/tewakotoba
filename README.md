# てわことば (TewaKotoba) — 完全API不要・ローカルAI手話翻訳＆学習スタジオ

**外部APIキー完全不要・すべてローカルPC上で完結**する、日本手話（JSL）の双方向翻訳・学習・図解＆HD動画生成アプリケーションです。

## 搭載している高性能ローカルAIモデル（API不要）

1. **MediaPipe HandLandmarker (float16 GPU・アプリ本体に完全内蔵)**
   - 両手42点3DランドマークをWebカメラ・アップロード画像・動画からローカルGPUでリアルタイム解析。
   - スライディングウィンドウ軌道認識により、静止手形だけでなく「ありがとう」「こんにちは」「さようなら」「わかりました」「助けて」などの動的・両手手話もオフライン認識。

2. **オンデバイス高性能LLM（Transformers.js + WebGPU）**
   - **`onnx-community/Qwen3-4B-ONNX`**（推奨・RTX GPU最適 / Q4F16）
   - **`onnx-community/Qwen3-1.7B-ONNX`**（高速バランス）
   - **`onnx-community/Qwen2.5-1.5B-Instruct`**（軽量安定）
   - 自由な日本語文からの自然な日本手話（JSL）語順・非手指動作（NMM）解説、および辞書外フレーズの手話動作・図解の自動設計を実行（初回のみモデルをブラウザキャッシュへ自動保存し、2回目以降はオフライン動作）。

3. **オンデバイス高性能マルチモーダルVLM（Transformers.js + WebGPU）**
   - **`onnx-community/Qwen2.5-VL-3B-Instruct-ONNX`**（RTX GPU推奨）
   - **`HuggingFaceTB/SmolVLM-500M-Instruct`**（超軽量高速）
   - カメラ画面・画像から手の形や表情（NMM）を視覚的に詳細解析して日本語翻訳＆コーチングを生成。

4. **ローカル 3ステップ図解ポスター＆フルHD動画生成スタジオ**
   - 任意のフレーズから **1500×880 3ステップ図解ポスターPNG**（①構え→②動き→③仕上げ）、**960×960 イラストカードPNG**、および **720p/1080p HDお手本動画（MP4/WebM・スロー再生＆リズムガイド音付き）** を完全ローカルで生成・保存。

## スタンドアロン実行ファイル（`TewaKotoba.exe`）

- `TewaKotoba.exe` は Node.js ランタイム・サーバー・フロントエンド・MediaPipe GPUモデル（`hand_landmarker.task` ＋ WASM）・7,000語辞書を1ファイルに内蔵した Windows 実行ファイルです。
- ダブルクリックするだけで起動し、Microsoft Edge / Google Chrome のアプリウィンドウで自動的に開きます。

## 開発・ビルドコマンド

```powershell
# 開発サーバー起動
npm run dev

# 本番ビルド
npm run build

# スタンドアロン Windows 実行ファイル（TewaKotoba.exe）を再ビルド
npm run build:exe
```
