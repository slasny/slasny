#!/bin/sh
# Тягне MediaPipe і модель пози (~16 МБ) для режиму "Тест хіта по людині".
set -e
cd "$(dirname "$0")"
mkdir -p vendor
NPM=https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21
curl -fsSL "$NPM/vision_bundle.mjs" | sed '/sourceMappingURL/d' > vendor/vision_bundle.mjs
curl -fsSL -o vendor/vision_wasm_internal.js "$NPM/wasm/vision_wasm_internal.js"
curl -fsSL -o vendor/vision_wasm_internal.wasm "$NPM/wasm/vision_wasm_internal.wasm"
curl -fsSL -o vendor/pose_landmarker_lite.bin https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task
