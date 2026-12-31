# sherpa-onnx (vendored)

Unmodified files from the official browser build
[`sherpa-onnx-wasm-2.0.4-vad-asr-sense-voice-int8-silero-vad.tar.bz2`](https://github.com/k2-fsa/sherpa-onnx/releases/tag/v2.0.4)
(archive SHA-256 `839728551f3f3abbe05fba8e8e47e17756648298c9ac5fb59cf0f1e740ebd37b`).

| File | Purpose | License |
| --- | --- | --- |
| `sherpa-onnx-wasm-main-vad-asr.{js,wasm}`, `sherpa-onnx-asr.js`, `sherpa-onnx-vad.js` | Speech recognition runtime | Apache-2.0 (`LICENSE`) |
| `silero_vad.onnx` | Voice activity detection ([Silero VAD](https://github.com/snakers4/silero-vad)) | MIT |
| `tokens.txt` | Vocabulary of the SenseVoice model | See below |

The archive's `.data` package is left out. It is the SenseVoice model, `silero_vad.onnx`
and `tokens.txt` joined together, and `offscreen/asr-worker.js` rebuilds it in memory.

The SenseVoice Small model itself is downloaded at runtime (`offscreen/asr-model.js`). It is
made by the FunASR project (FunAudioLLM / Alibaba) and used under the
[FunASR Model License](https://github.com/modelscope/FunASR/blob/main/MODEL_LICENSE).
