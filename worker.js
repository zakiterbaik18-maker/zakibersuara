// Dedicated Web Worker for local Whisper ASR via Transformers.js
import {
  pipeline,
  env,
  WhisperTextStreamer,
} from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';

// Guard against Transformers.js WhisperTextStreamer passing empty token_cache
// to tokenizer.decode([]) on timestamp tokens, which throws:
// "token_ids must be a non-empty array of integers."
class SafeWhisperTextStreamer extends WhisperTextStreamer {
  put(value) {
    if (!Array.isArray(value) || value.length !== 1) return;
    const tokens = value[0];
    if (!Array.isArray(tokens) || tokens.length === 0) return;

    if (tokens.length === 1) {
      const offset = Number(tokens[0]) - this.timestamp_begin;
      if (offset >= 0) {
        const time = offset * this.time_precision;
        if (this.waiting_for_timestamp) {
          this.on_chunk_end?.(time);
        } else {
          this.on_chunk_start?.(time);
        }
        this.waiting_for_timestamp = !this.waiting_for_timestamp;
        // Skip calling super.put([[]]) so tokenizer.decode([]) is never invoked
        return;
      }
    }

    try {
      return super.put(value);
    } catch {
      // Never abort transcription because of live preview decoding
    }
  }

  end() {
    try {
      if (Array.isArray(this.token_cache) && this.token_cache.length > 0) {
        super.end();
      } else {
        this.next_tokens_are_prompt = true;
        this.on_finalize?.();
      }
    } catch {
      this.token_cache = [];
      this.print_len = 0;
      this.next_tokens_are_prompt = true;
      this.on_finalize?.();
    }
  }
}

env.allowLocalModels = false;
env.useBrowserCache = true;

if (env.backends?.onnx?.wasm) {
  env.backends.onnx.wasm.numThreads = self.crossOriginIsolated
    ? Math.min(4, self.navigator?.hardwareConcurrency || 2)
    : 1;
}

let cachedPipeline = null;
let cachedKey = '';

async function detectWebGPU() {
  try {
    if (!self.navigator?.gpu) return false;
    const adapter = await self.navigator.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

function getDtypeForDevice(device, preferCompact = true) {
  // WebGPU uses fp16 to stay smaller than fp32+q4 and avoid q8 shader bugs.
  if (device === 'webgpu') {
    return {
      encoder_model: 'fp16',
      decoder_model_merged: 'fp16',
    };
  }
  // WASM defaults to full q8 quantization (tiny ~39 MB, base ~73 MB, small ~238 MB)
  if (preferCompact) {
    return {
      encoder_model: 'q8',
      decoder_model_merged: 'q8',
    };
  }
  return {
    encoder_model: 'fp32',
    decoder_model_merged: 'q8',
  };
}

async function loadModel(modelId, requestedDevice) {
  const hasGpu = requestedDevice === 'wasm' ? false : await detectWebGPU();
  const resolvedDevice =
    requestedDevice === 'webgpu'
      ? hasGpu
        ? 'webgpu'
        : 'wasm'
      : requestedDevice === 'auto'
        ? hasGpu
          ? 'webgpu'
          : 'wasm'
        : 'wasm';

  if (requestedDevice === 'webgpu' && !hasGpu) {
    self.postMessage({
      type: 'notice',
      message: 'WebGPU tidak tersedia di perangkat ini, otomatis beralih ke mode hemat (CPU).',
    });
  }

  const key = `${modelId}::${resolvedDevice}`;
  if (cachedPipeline && cachedKey === key) {
    return { transcriber: cachedPipeline, device: resolvedDevice };
  }

  const fileProgress = new Map();

  const tryCreate = async (device, preferCompact = true) => {
    fileProgress.clear();
    const label = modelId.split('/').pop();
    self.postMessage({
      type: 'stage',
      stage:
        device === 'wasm' && preferCompact
          ? `Mengunduh / memuat otak AI ${label} (versi hemat)…`
          : `Memuat otak AI ${label} (${device.toUpperCase()})…`,
    });

    const instance = await pipeline('automatic-speech-recognition', modelId, {
      device,
      dtype: getDtypeForDevice(device, preferCompact),
      progress_callback: (info) => {
        if (!info) return;
        if (info.status === 'progress' && info.file) {
          fileProgress.set(info.file, {
            loaded: info.loaded || 0,
            total: info.total || 0,
            progress: info.progress || 0,
          });
          let totalLoaded = 0;
          let totalSize = 0;
          for (const entry of fileProgress.values()) {
            totalLoaded += entry.loaded;
            totalSize += entry.total;
          }
          const pct = totalSize > 0 ? Math.min(100, (totalLoaded / totalSize) * 100) : info.progress || 0;
          self.postMessage({
            type: 'download-progress',
            file: info.file,
            loaded: totalLoaded,
            total: totalSize,
            progress: pct,
          });
        } else if (info.status === 'initiate' && info.file) {
          self.postMessage({
            type: 'model-status',
            detail: `Menyiapkan komponen AI: ${info.file.split('/').pop()}…`,
          });
        } else if (info.status === 'done' && info.file) {
          self.postMessage({
            type: 'model-status',
            detail: `Selesai menyiapkan ${info.file.split('/').pop()}`,
          });
        }
      },
    });
    return instance;
  };

  try {
    const instance = await tryCreate(resolvedDevice, true);
    cachedPipeline = instance;
    cachedKey = key;
    return { transcriber: instance, device: resolvedDevice };
  } catch (err) {
    if (resolvedDevice === 'webgpu') {
      self.postMessage({
        type: 'notice',
        message: 'Mode GPU tidak kompatibel, otomatis beralih ke mode hemat (CPU)…',
      });
      const fallback = await tryCreate('wasm', true);
      cachedPipeline = fallback;
      cachedKey = `${modelId}::wasm`;
      return { transcriber: fallback, device: 'wasm' };
    }
    // Safety fallback if a model/runtime combo hits an int8 encoder issue
    self.postMessage({
      type: 'notice',
      message: 'Versi hemat gagal dimuat di browser ini, mencoba mode kompatibilitas…',
    });
    const fallback = await tryCreate('wasm', false);
    cachedPipeline = fallback;
    cachedKey = `${modelId}::wasm`;
    return { transcriber: fallback, device: 'wasm' };
  }
}

self.onmessage = async (event) => {
  const data = event.data || {};
  if (data.type !== 'transcribe') return;

  const { audio, duration, modelId, device, language, task } = data;

  try {
    const { transcriber, device: activeDevice } = await loadModel(modelId, device);

    self.postMessage({
      type: 'stage',
      stage: `Mentranskripsi audio (${activeDevice.toUpperCase()})…`,
      device: activeDevice,
      indeterminate: true,
    });

    const isEnglishOnly = modelId.endsWith('.en');
    const options = {
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: true,
    };

    if (!isEnglishOnly) {
      if (language && language !== 'auto') {
        options.language = language;
      }
      options.task = task === 'translate' ? 'translate' : 'transcribe';
    }

    // Stream partial text preview safely
    let streamedText = '';
    try {
      const featureConfig = transcriber.processor?.feature_extractor?.config;
      const modelConfig = transcriber.model?.config;
      const timePrecision =
        featureConfig?.chunk_length && modelConfig?.max_source_positions
          ? featureConfig.chunk_length / modelConfig.max_source_positions
          : 0.02;

      const streamer = new SafeWhisperTextStreamer(transcriber.tokenizer, {
        time_precision: timePrecision,
        on_chunk_start: (startTime) => {
          if (Number.isFinite(startTime) && duration > 0) {
            const pct = Math.min(99, Math.max(0, (startTime / duration) * 100));
            self.postMessage({
              type: 'transcribe-progress',
              progress: pct,
              currentTime: startTime,
              duration,
            });
          }
        },
        callback_function: (text) => {
          if (!text) return;
          streamedText = (streamedText + text).slice(-1200);
          self.postMessage({
            type: 'stream',
            text: streamedText,
          });
        },
      });
      options.streamer = streamer;
    } catch {
      // Streaming preview is optional; continue cleanly without it
    }

    let result;
    try {
      result = await transcriber(audio, options);
    } catch (runErr) {
      const msg = String(runErr?.message || runErr || '');
      if (options.streamer && msg.includes('token_ids')) {
        // Retry once without live preview streamer
        delete options.streamer;
        result = await transcriber(audio, options);
      } else if (options.return_timestamps && msg.includes('token_ids')) {
        // Retry once without timestamps (e.g. silent / very short clip)
        delete options.streamer;
        options.return_timestamps = false;
        result = await transcriber(audio, options);
      } else {
        throw runErr;
      }
    }

    const rawChunks = Array.isArray(result?.chunks) ? result.chunks : [];
    const safeChunks =
      rawChunks.length > 0
        ? rawChunks
        : result?.text?.trim()
          ? [{ timestamp: [0, duration > 0 ? duration : null], text: result.text.trim() }]
          : [];

    self.postMessage({
      type: 'complete',
      device: activeDevice,
      result: {
        text: result?.text || '',
        chunks: safeChunks,
      },
    });
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err?.message || 'Terjadi kesalahan saat memproses audio di Whisper lokal.',
    });
  }
};
