// Google Gemini API Client for SuaraTeks
// Supports live model discovery, smart tier routing (Flagship Pro/Helium-class & Fast Flash),
// multimodal audio transcription + structured content tracking, transcript enrichment, and Q&A.

import {
  formatTime,
  parseFlexibleTimestamp,
  normalizeSegments,
  encodeWavFromPcm,
} from './utils.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const GEMINI_UPLOAD_BASE = 'https://generativelanguage.googleapis.com/upload/v1beta/files';

// Fallback candidates when /models discovery is unavailable or restricted
const DEFAULT_FLAGSHIP_CANDIDATES = [
  'gemini-2.5-pro',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
];

const DEFAULT_FAST_CANDIDATES = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-2.5-flash-lite',
];

const SUPPORTED_INLINE_AUDIO_MIMES = new Set([
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp3',
  'audio/mpeg',
  'audio/aac',
  'audio/ogg',
  'audio/opus',
  'audio/flac',
  'audio/x-flac',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/webm',
]);

// Cache discovered models per API key prefix in memory
const discoveredCache = new Map();

export function normalizeAudioMime(file) {
  const rawType = String(file?.type || '').split(';')[0].trim().toLowerCase();
  if (rawType === 'audio/x-wav' || rawType === 'audio/wave') return 'audio/wav';
  if (rawType === 'audio/mpeg') return 'audio/mp3';
  if (rawType === 'audio/x-m4a' || rawType === 'audio/m4a') return 'audio/mp4';
  if (rawType === 'audio/x-flac') return 'audio/flac';
  if (rawType === 'audio/opus') return 'audio/ogg';
  if (SUPPORTED_INLINE_AUDIO_MIMES.has(rawType)) return rawType;

  const name = String(file?.name || '').toLowerCase();
  if (name.endsWith('.mp3')) return 'audio/mp3';
  if (name.endsWith('.wav')) return 'audio/wav';
  if (name.endsWith('.m4a') || name.endsWith('.aac')) return 'audio/mp4';
  if (name.endsWith('.ogg') || name.endsWith('.opus')) return 'audio/ogg';
  if (name.endsWith('.flac')) return 'audio/flac';
  if (name.endsWith('.webm') && !rawType.startsWith('video/')) return 'audio/webm';
  return '';
}

function isExcludedModelId(id) {
  const lower = id.toLowerCase();
  return (
    lower.includes('tts') ||
    lower.includes('image') ||
    lower.includes('imagen') ||
    lower.includes('veo') ||
    lower.includes('embedding') ||
    lower.includes('aqa') ||
    lower.includes('lyria') ||
    lower.includes('robotics') ||
    lower.includes('computer-use') ||
    lower.includes('live') ||
    lower.includes('learnlm') ||
    lower.includes('gemma') ||
    lower.includes('1.0') ||
    lower.includes('1.5-flash-8b')
  );
}

function extractGenerationNumber(id) {
  const m = id.match(/gemini-(\d+(?:\.\d+)?)/i);
  return m ? Number(m[1]) : 2.0;
}

export function scoreModelForTier(modelId, tier = 'flagship') {
  const id = modelId.toLowerCase();
  if (isExcludedModelId(id)) return -1000;

  const gen = extractGenerationNumber(id);
  let score = gen * 100;

  const isHeliumOrGen4 =
    id.includes('helium') ||
    id.includes('carbon') ||
    id.includes('neon') ||
    id.includes('hydrogen');
  const isPro = id.includes('-pro') || id.includes('ultra');
  const isFlash = id.includes('-flash');
  const isLite = id.includes('lite') || id.includes('nano');
  const isExpOrPreview = id.includes('exp') || id.includes('preview');
  const isTranscribe = id.includes('transcribe');

  if (tier === 'flagship') {
    if (isHeliumOrGen4) score += 260;
    if (isPro) score += 180;
    else if (isTranscribe) score += 130;
    else if (isFlash && !isLite) score += 90;
    else if (isLite) score -= 40;
    // Prefer stable releases slightly over experimental snapshots within the same generation
    if (isExpOrPreview) score -= 8;
    if (/\d{2}-\d{2}|\d{4}/.test(id)) score -= 5;
  } else {
    // 'fast' tier: prioritize latest non-lite Flash, then transcribe, then lite, then pro
    if (isFlash && !isLite) score += 200;
    else if (isTranscribe) score += 170;
    else if (isHeliumOrGen4) score += 150;
    else if (isLite) score += 110;
    else if (isPro) score += 60;
    if (isExpOrPreview) score -= 8;
    if (/\d{2}-\d{2}|\d{4}/.test(id)) score -= 5;
  }

  return score;
}

export async function fetchGeminiModels(apiKey, signal) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) {
    throw new Error('Masukkan API Key Google Gemini terlebih dahulu.');
  }

  const cacheKey = cleanKey.slice(0, 12) + ':' + cleanKey.length;
  if (discoveredCache.has(cacheKey)) {
    return discoveredCache.get(cacheKey);
  }

  const url = `${GEMINI_API_BASE}/models?pageSize=100&key=${encodeURIComponent(cleanKey)}`;
  const res = await fetch(url, { method: 'GET', signal });

  if (!res.ok) {
    throw await parseGeminiHttpError(res);
  }

  const data = await res.json();
  const rawModels = Array.isArray(data?.models) ? data.models : [];

  const usable = rawModels
    .filter((m) => {
      const methods = m?.supportedGenerationMethods || [];
      return methods.includes('generateContent');
    })
    .map((m) => {
      const id = String(m.name || '').replace(/^models\//, '');
      return {
        id,
        displayName: m.displayName || id,
        description: m.description || '',
        inputTokenLimit: m.inputTokenLimit || 0,
      };
    })
    .filter((m) => m.id && !isExcludedModelId(m.id));

  // Deduplicate keeping order
  const seen = new Set();
  const unique = [];
  for (const item of usable) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      unique.push(item);
    }
  }

  unique.sort((a, b) => scoreModelForTier(b.id, 'flagship') - scoreModelForTier(a.id, 'flagship'));
  discoveredCache.set(cacheKey, unique);
  return unique;
}

export async function resolveGeminiCandidates(apiKey, tier, customModelId, signal) {
  const candidates = [];
  const pushUnique = (id) => {
    const clean = String(id || '').trim().replace(/^models\//, '');
    if (clean && !candidates.includes(clean)) candidates.push(clean);
  };

  if (tier === 'custom' && customModelId) {
    pushUnique(customModelId);
  }

  try {
    const discovered = await fetchGeminiModels(apiKey, signal);
    const sorted = [...discovered].sort(
      (a, b) => scoreModelForTier(b.id, tier === 'fast' ? 'fast' : 'flagship') -
        scoreModelForTier(a.id, tier === 'fast' ? 'fast' : 'flagship')
    );
    for (const m of sorted.slice(0, 5)) {
      pushUnique(m.id);
    }
  } catch (err) {
    // If key itself is invalid, surface immediately instead of guessing models
    if (err?.isAuthError) throw err;
  }

  const defaults = tier === 'fast' ? DEFAULT_FAST_CANDIDATES : DEFAULT_FLAGSHIP_CANDIDATES;
  for (const d of defaults) pushUnique(d);

  return candidates;
}

async function parseGeminiHttpError(res) {
  let detail = `HTTP ${res.status}`;
  let statusStr = '';
  try {
    const body = await res.json();
    detail = body?.error?.message || detail;
    statusStr = body?.error?.status || '';
  } catch {}

  const lower = `${detail} ${statusStr}`.toLowerCase();
  const err = new Error(detail);
  err.httpStatus = res.status;

  if (
    res.status === 400 &&
    (lower.includes('api_key_invalid') || lower.includes('api key not valid') || lower.includes('API key'))
  ) {
    err.message =
      'API Key Google Gemini tidak valid. Pastikan kode diawali "AIza..." dari aistudio.google.com/apikey.';
    err.isAuthError = true;
  } else if (res.status === 401 || (res.status === 403 && lower.includes('key'))) {
    err.message =
      'API Key Google Gemini ditolak atau belum aktif. Periksa kembali key Anda di Google AI Studio.';
    err.isAuthError = true;
  } else if (res.status === 429) {
    err.message = 'Batas kuota gratis model ini sedang penuh (429 Rate Limit).';
    err.isRetryableModelError = true;
  } else if (res.status === 404 || res.status === 503) {
    err.isRetryableModelError = true;
  } else if (res.status === 403) {
    err.isRetryableModelError = true;
  }

  return err;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const chunks = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    chunks.push(String.fromCharCode.apply(null, sub));
  }
  return btoa(chunks.join(''));
}

async function tryResumableFileUpload(apiKey, blob, mimeType, displayName, signal) {
  const startRes = await fetch(`${GEMINI_UPLOAD_BASE}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: {
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(blob.size),
      'X-Goog-Upload-Header-Content-Type': mimeType,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: displayName || 'audio' } }),
    signal,
  });

  if (!startRes.ok) {
    throw await parseGeminiHttpError(startRes);
  }

  const uploadUrl = startRes.headers.get('x-goog-upload-url');
  if (!uploadUrl) {
    throw new Error('Upload header not exposed by CORS');
  }

  const putRes = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Length': String(blob.size),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: blob,
    signal,
  });

  if (!putRes.ok) {
    throw await parseGeminiHttpError(putRes);
  }

  const info = await putRes.json();
  const fileObj = info?.file || info;
  if (!fileObj?.uri) {
    throw new Error('Gagal mendapatkan URI file dari Gemini Files API.');
  }

  return {
    fileData: {
      fileUri: fileObj.uri,
      mimeType: fileObj.mimeType || mimeType,
    },
  };
}

export async function prepareAudioPartForGemini({ file, pcm16k, apiKey, onStatus, signal }) {
  const INLINE_MAX_BYTES = 14.5 * 1024 * 1024; // ~14.5 MB raw -> ~19.3 MB base64 (safe under 20 MB limit)
  const detectedMime = normalizeAudioMime(file);

  // Case 1: Original file is already a compact, Gemini-supported audio container
  if (file && detectedMime && file.size <= INLINE_MAX_BYTES) {
    onStatus?.(`Menyiapkan file audio (${detectedMime.replace('audio/', '').toUpperCase()})…`);
    const buf = await file.arrayBuffer();
    return {
      inlineData: {
        mimeType: detectedMime,
        data: arrayBufferToBase64(buf),
      },
    };
  }

  // Case 2: Video file (MP4/WebM video) or large uncompressed audio -> compress from decoded mono PCM!
  if (pcm16k && pcm16k.length > 0) {
    // 16kHz 16-bit mono WAV = 32 KB/s (~7.5 mins fits in 14.5 MB).
    // For longer recordings (7.5 - 15 mins), downsample to 8kHz 16-bit mono WAV = 16 KB/s!
    const durationSec = pcm16k.length / 16000;
    const targetRate = durationSec > 440 ? 8000 : 16000;
    onStatus?.(`Mengompres jalur suara (${targetRate / 1000} kHz mono) agar pengiriman cepat…`);
    const wavBlob = encodeWavFromPcm(pcm16k, 16000, targetRate);

    if (wavBlob.size <= INLINE_MAX_BYTES) {
      const buf = await wavBlob.arrayBuffer();
      return {
        inlineData: {
          mimeType: 'audio/wav',
          data: arrayBufferToBase64(buf),
        },
      };
    }

    // Case 3: Very long audio (> 15 mins) -> try Gemini Files API resumable upload
    onStatus?.('Audio berdurasi panjang, mengunggah ke Gemini Files API…');
    try {
      const uploadBlob = detectedMime && file.size < wavBlob.size ? file : wavBlob;
      const uploadMime = detectedMime && file.size < wavBlob.size ? detectedMime : 'audio/wav';
      return await tryResumableFileUpload(apiKey, uploadBlob, uploadMime, file?.name, signal);
    } catch {
      throw new Error(
        'Durasi audio terlalu panjang untuk pengiriman langsung (>15 menit). Potong audio menjadi beberapa bagian atau kompres ke MP3 di bawah 14 MB.'
      );
    }
  }

  throw new Error('Data audio tidak ditemukan untuk dikirim ke Gemini.');
}

const TRACKING_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: {
      type: 'STRING',
      description: 'Judul singkat dan jelas (3-7 kata) yang menggambarkan topik utama audio.',
    },
    summary: {
      type: 'STRING',
      description: 'Ringkasan isi audio dalam 2-4 kalimat yang mudah dipahami.',
    },
    tone: {
      type: 'STRING',
      description: 'Jenis & suasana pembicaraan singkat, misal: "Rapat Tim · Serius" atau "Catatan Pribadi · Santai".',
    },
    detectedLanguage: {
      type: 'STRING',
      description: 'Bahasa utama di dalam audio, misal: "Bahasa Indonesia" atau "English".',
    },
    chapters: {
      type: 'ARRAY',
      description: 'Pembagian bab/topik berurutan dari awal sampai akhir audio untuk melacak isi.',
      items: {
        type: 'OBJECT',
        properties: {
          start: { type: 'NUMBER', description: 'Detik mulai bab (angka detik, misal 0 atau 42.5).' },
          end: { type: 'NUMBER', description: 'Detik selesai bab (angka detik).' },
          title: { type: 'STRING', description: 'Judul bab/topik singkat.' },
          summary: { type: 'STRING', description: 'Ringkasan 1 kalimat isi bab tersebut.' },
        },
        required: ['start', 'end', 'title', 'summary'],
      },
    },
    keyPoints: {
      type: 'ARRAY',
      description: 'Poin-poin penting, fakta, angka, atau kesimpulan utama beserta detik kemunculannya.',
      items: {
        type: 'OBJECT',
        properties: {
          time: { type: 'NUMBER', description: 'Detik kemunculan di audio.' },
          text: { type: 'STRING', description: 'Penjelasan poin penting secara ringkas.' },
        },
        required: ['time', 'text'],
      },
    },
    actionItems: {
      type: 'ARRAY',
      description: 'Daftar tugas, tindak lanjut, keputusan, atau janji jika ada di dalam audio (kosongkan jika tidak ada).',
      items: {
        type: 'OBJECT',
        properties: {
          time: { type: 'NUMBER', description: 'Detik ketika tugas/keputusan disebutkan.' },
          assignee: { type: 'STRING', description: 'Penanggung jawab atau pembicara (opsional, boleh string kosong).' },
          text: { type: 'STRING', description: 'Isi tugas atau tindak lanjut.' },
        },
        required: ['time', 'text'],
      },
    },
    keywords: {
      type: 'ARRAY',
      description: '5-12 kata kunci penting, nama orang, produk, angka, atau istilah utama yang benar-benar diucapkan di audio.',
      items: { type: 'STRING' },
    },
    segments: {
      type: 'ARRAY',
      description: 'Transkrip lengkap kata demi kata yang dibagi per kalimat/giliran bicara secara akurat.',
      items: {
        type: 'OBJECT',
        properties: {
          start: { type: 'NUMBER', description: 'Detik mulai kalimat (misal 0.0).' },
          end: { type: 'NUMBER', description: 'Detik selesai kalimat (misal 4.8).' },
          speaker: { type: 'STRING', description: 'Label pembicara, misal "Pembicara 1", "Pembicara 2", atau nama asli jika disebut.' },
          text: { type: 'STRING', description: 'Teks ucapan lengkap dengan tanda baca yang rapi.' },
        },
        required: ['start', 'end', 'speaker', 'text'],
      },
    },
  },
  required: [
    'title',
    'summary',
    'tone',
    'detectedLanguage',
    'chapters',
    'keyPoints',
    'actionItems',
    'keywords',
    'segments',
  ],
};

const INSIGHTS_ONLY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: TRACKING_RESPONSE_SCHEMA.properties.title,
    summary: TRACKING_RESPONSE_SCHEMA.properties.summary,
    tone: TRACKING_RESPONSE_SCHEMA.properties.tone,
    chapters: TRACKING_RESPONSE_SCHEMA.properties.chapters,
    keyPoints: TRACKING_RESPONSE_SCHEMA.properties.keyPoints,
    actionItems: TRACKING_RESPONSE_SCHEMA.properties.actionItems,
    keywords: TRACKING_RESPONSE_SCHEMA.properties.keywords,
  },
  required: ['title', 'summary', 'tone', 'chapters', 'keyPoints', 'actionItems', 'keywords'],
};

export function extractJsonObject(rawText) {
  const text = String(rawText || '').trim();
  if (!text) throw new Error('Respons Gemini kosong.');

  try {
    return JSON.parse(text);
  } catch {}

  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    try {
      return JSON.parse(fenced[1].trim());
    } catch {}
  }

  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      return JSON.parse(text.slice(firstBrace, lastBrace + 1));
    } catch {}
  }

  throw new Error('Format respons Gemini tidak dapat dibaca sebagai JSON.');
}

export function normalizeGeminiInsights(raw, totalDuration = 0, fallbackSegments = []) {
  const dur = Number.isFinite(totalDuration) && totalDuration > 0 ? totalDuration : 0;
  const clampTime = (val, def = 0) => {
    const parsed = parseFlexibleTimestamp(val, def);
    const safe = Number.isFinite(parsed) && parsed >= 0 ? parsed : def;
    return dur > 0 ? Math.min(dur, safe) : safe;
  };

  const chapters = Array.isArray(raw?.chapters)
    ? raw.chapters
        .map((c, idx) => {
          const title = String(c?.title || '').trim();
          const summary = String(c?.summary || '').trim();
          if (!title && !summary) return null;
          const start = clampTime(c?.start, idx === 0 ? 0 : NaN);
          let end = clampTime(c?.end, NaN);
          if (!Number.isFinite(start)) return null;
          if (!Number.isFinite(end) || end <= start) {
            end = dur > start ? dur : start + 5;
          }
          return {
            id: `ch-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            start: Number(start.toFixed(2)),
            end: Number(end.toFixed(2)),
            title: title || `Bagian ${idx + 1}`,
            summary,
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.start - b.start)
    : [];

  // Fix chapter end boundaries if any overlap or stop short on single chapter
  for (let i = 0; i < chapters.length; i++) {
    const next = chapters[i + 1];
    if (next && chapters[i].end > next.start && next.start > chapters[i].start) {
      chapters[i].end = next.start;
    }
    if (i === chapters.length - 1 && dur > chapters[i].start && chapters[i].end < dur * 0.85 && chapters.length === 1) {
      chapters[i].end = Number(dur.toFixed(2));
    }
  }

  const keyPoints = Array.isArray(raw?.keyPoints)
    ? raw.keyPoints
        .map((kp, idx) => {
          const text = String(kp?.text || '').trim();
          if (!text) return null;
          return {
            id: `kp-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            time: Number(clampTime(kp?.time, 0).toFixed(2)),
            text,
          };
        })
        .filter(Boolean)
    : [];

  const actionItems = Array.isArray(raw?.actionItems)
    ? raw.actionItems
        .map((ai, idx) => {
          const text = String(ai?.text || '').trim();
          if (!text) return null;
          return {
            id: `act-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            time: Number(clampTime(ai?.time, 0).toFixed(2)),
            assignee: String(ai?.assignee || '').trim(),
            text,
            done: Boolean(ai?.done),
          };
        })
        .filter(Boolean)
    : [];

  const keywords = Array.isArray(raw?.keywords)
    ? [...new Set(raw.keywords.map((k) => String(k || '').trim()).filter(Boolean))].slice(0, 16)
    : [];

  // Build segments if included
  let segments = fallbackSegments;
  if (Array.isArray(raw?.segments) && raw.segments.length > 0) {
    const preParsed = raw.segments.map((s) => ({
      start: parseFlexibleTimestamp(s?.start, NaN),
      end: parseFlexibleTimestamp(s?.end, NaN),
      speaker: String(s?.speaker || '').trim(),
      text: String(s?.text || '').trim(),
    }));
    segments = normalizeSegments(preParsed, dur);
  }

  return {
    title: String(raw?.title || '').trim(),
    detectedLanguage: String(raw?.detectedLanguage || '').trim(),
    segments,
    insights: {
      isAiGenerated: true,
      summary: String(raw?.summary || '').trim(),
      tone: String(raw?.tone || '').trim(),
      chapters,
      keyPoints,
      actionItems,
      keywords,
      qaHistory: [],
    },
  };
}

async function generateWithCandidateModels({
  apiKey,
  candidates,
  contents,
  generationConfig,
  systemInstruction,
  onModelTry,
  onNotice,
  signal,
}) {
  let lastError = null;

  for (let i = 0; i < candidates.length; i++) {
    const modelId = candidates[i];
    onModelTry?.(modelId, i);

    const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const payload = {
      contents,
      generationConfig,
    };
    if (systemInstruction) {
      payload.systemInstruction = { parts: [{ text: systemInstruction }] };
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });

    if (res.ok) {
      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const textPart = parts.find((p) => typeof p.text === 'string' && !p.thought) ||
        parts.find((p) => typeof p.text === 'string');
      const text = textPart?.text || '';
      if (!text) {
        const blockReason = data?.promptFeedback?.blockReason || data?.candidates?.[0]?.finishReason;
        throw new Error(
          blockReason
            ? `Respons Gemini dihentikan (${blockReason}).`
            : 'Gemini tidak mengembalikan teks hasil.'
        );
      }
      return { text, modelId };
    }

    const err = await parseGeminiHttpError(res);
    lastError = err;
    if (err.isAuthError) throw err;

    // If structured schema isn't supported by an older/specialized model (400), retry same model once without schema
    if (res.status === 400 && generationConfig?.responseSchema) {
      const simplerConfig = { ...generationConfig };
      delete simplerConfig.responseSchema;
      const retryRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, generationConfig: simplerConfig }),
        signal,
      });
      if (retryRes.ok) {
        const data = await retryRes.json();
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const textPart = parts.find((p) => typeof p.text === 'string' && !p.thought) ||
          parts.find((p) => typeof p.text === 'string');
        if (textPart?.text) return { text: textPart.text, modelId };
      }
    }

    if (err.isRetryableModelError && i < candidates.length - 1) {
      const nextModel = candidates[i + 1];
      onNotice?.(`Model ${modelId} sedang penuh/tidak tersedia di kuota ini, beralih ke ${nextModel}…`);
      continue;
    }

    throw err;
  }

  throw lastError || new Error('Tidak ada model Gemini yang berhasil dijalankan.');
}

export async function transcribeAndTrackWithGemini({
  apiKey,
  tier = 'flagship',
  customModelId = '',
  file,
  pcm16k,
  duration = 0,
  languageHint = 'auto',
  task = 'transcribe',
  enableDeepTracking = true,
  onStage,
  onDetail,
  onNotice,
  signal,
}) {
  onStage?.('Menghubungkan ke Google Gemini AI…');
  onDetail?.('Memilih model Gemini terbaik untuk akun Anda…');

  const candidates = await resolveGeminiCandidates(apiKey, tier, customModelId, signal);

  const audioPart = await prepareAudioPartForGemini({
    file,
    pcm16k,
    apiKey,
    onStatus: (msg) => onDetail?.(msg),
    signal,
  });

  const durInfo = duration > 0 ? `${duration.toFixed(2)} detik (${formatTime(duration)})` : 'tidak diketahui';
  const langInstruction =
    task === 'translate'
      ? 'Terjemahkan hasil transkrip ucapan ke dalam Bahasa Inggris (English), namun tulis ringkasan, judul bab, poin penting, dan tugas dalam Bahasa Indonesia agar mudah dipahami pengguna.'
      : languageHint && languageHint !== 'auto'
        ? `Bahasa utama audio adalah ${languageHint}. Transkripsikan ucapan sesuai bahasa aslinya dengan ejaan yang tepat, dan tulis ringkasan, bab, poin penting, serta tugas dalam Bahasa Indonesia yang mudah dipahami.`
        : 'Deteksi bahasa audio secara otomatis, transkripsikan ucapan sesuai bahasa aslinya, dan tulis ringkasan, judul bab, poin penting, serta tugas dalam Bahasa Indonesia yang mudah dipahami.';

  const trackingRule = enableDeepTracking
    ? 'Bagi alur pembicaraan menjadi bab-bab waktu (chapters) yang logis, ekstrak poin-poin penting beserta detiknya, catat daftar tugas/keputusan (actionItems) bila ada, serta ambil kata kunci/nama/angka penting yang benar-benar diucapkan.'
    : 'Isi ringkasan singkat (1-2 kalimat), buat 1 bab utama, dan fokuskan ketelitian pada segments transkrip.';

  const prompt = [
    `Anda adalah asisten transkripsi studio & pelacak isi audio berakurasi tinggi.`,
    `Durasi total audio ini adalah sekitar ${durInfo}.`,
    langInstruction,
    `Aturan penting:`,
    `1. Transkripsikan SELURUH ucapan di audio secara lengkap dan setia sesuai aslinya ke dalam "segments" tanpa mengarang kalimat yang tidak diucapkan.`,
    `2. Pisahkan "segments" per kalimat atau pergantian pembicara (idealnya setiap 2–12 detik) dengan angka detik "start" dan "end" yang akurat (tidak melebihi durasi audio) serta identifikasi "speaker" ("Pembicara 1", "Pembicara 2", atau nama asli jika terdengar jelas).`,
    `3. ${trackingRule}`,
    `4. Kembalikan HANYA objek JSON valid sesuai skema.`,
  ].join('\n');

  const { text, modelId } = await generateWithCandidateModels({
    apiKey,
    candidates,
    contents: [
      {
        role: 'user',
        parts: [audioPart, { text: prompt }],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: TRACKING_RESPONSE_SCHEMA,
    },
    onModelTry: (m) => {
      onStage?.(`Menganalisis suara dengan ${m}…`);
      onDetail?.('Menyusun transkrip, pembicara, peta bab waktu, & poin penting…');
    },
    onNotice,
    signal,
  });

  const parsed = extractJsonObject(text);
  const normalized = normalizeGeminiInsights(parsed, duration);
  return {
    ...normalized,
    modelId,
  };
}

export async function analyzeExistingTranscriptWithGemini({
  apiKey,
  tier = 'flagship',
  customModelId = '',
  segments,
  duration = 0,
  onStage,
  onNotice,
  signal,
}) {
  if (!Array.isArray(segments) || segments.length === 0) {
    throw new Error('Belum ada segmen transkrip untuk dianalisis.');
  }

  const candidates = await resolveGeminiCandidates(apiKey, tier, customModelId, signal);
  const formattedLines = segments
    .map(
      (s) =>
        `[${s.start.toFixed(1)}s - ${s.end.toFixed(1)}s]${s.speaker ? ` (${s.speaker})` : ''} ${s.text}`
    )
    .join('\n');

  const prompt = [
    `Analisis transkrip audio ber-timestamp berikut (durasi total: ${duration.toFixed(1)} detik) untuk membantu pengguna melacak isinya dengan mudah.`,
    `Buat judul singkat, ringkasan jelas dalam Bahasa Indonesia, suasana/kategori pembicaraan (tone), pembagian bab waktu (chapters) dengan detik start & end yang akurat sesuai transkrip, poin-poin penting (keyPoints) beserta detiknya, daftar tugas/tindak lanjut (actionItems) jika ada, dan kata kunci utama (keywords) yang benar-benar muncul di teks.`,
    `Kembalikan HANYA JSON valid sesuai skema.`,
    ``,
    `TRANSKRIP:`,
    formattedLines,
  ].join('\n');

  const { text, modelId } = await generateWithCandidateModels({
    apiKey,
    candidates,
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.15,
      responseMimeType: 'application/json',
      responseSchema: INSIGHTS_ONLY_SCHEMA,
    },
    onModelTry: (m) => onStage?.(`Melacak topik & poin penting dengan ${m}…`),
    onNotice,
    signal,
  });

  const parsed = extractJsonObject(text);
  const normalized = normalizeGeminiInsights(parsed, duration, segments);
  return {
    title: normalized.title,
    insights: normalized.insights,
    modelId,
  };
}

export async function askGeminiAboutTranscript({
  apiKey,
  tier = 'fast',
  customModelId = '',
  question,
  title = '',
  segments = [],
  insights = null,
  qaHistory = [],
  onNotice,
  signal,
}) {
  const q = String(question || '').trim();
  if (!q) throw new Error('Tulis pertanyaan terlebih dahulu.');

  const candidates = await resolveGeminiCandidates(apiKey, tier, customModelId, signal);
  const transcriptLines = segments
    .map(
      (s) =>
        `[${formatTime(s.start)}]${s.speaker ? ` ${s.speaker}:` : ''} ${s.text}`
    )
    .join('\n');

  const contextBlock = [
    `Judul Audio: ${title || 'Rekaman Audio'}`,
    insights?.summary ? `Ringkasan: ${insights.summary}` : '',
    `Transkrip Lengkap dengan Waktu:`,
    transcriptLines || '(Transkrip kosong)',
  ]
    .filter(Boolean)
    .join('\n');

  const historyLines = qaHistory
    .slice(-4)
    .map((item) => `Pengguna: ${item.question}\nAsisten: ${item.answer}`)
    .join('\n\n');

  const systemInstruction = [
    'Anda adalah asisten cerdas pelacak isi audio di aplikasi SuaraTeks.',
    'Jawab pertanyaan pengguna dalam Bahasa Indonesia yang ramah, ringkas, dan sangat mudah dipahami oleh orang awam.',
    'Wajib sertakan penanda waktu dalam format [MM:SS] (contoh: [00:12] atau [01:35]) setiap kali Anda merujuk bagian tertentu dari ucapan di transkrip agar pengguna bisa mengklik waktu tersebut untuk langsung mendengarkan buktinya.',
    'Jika informasi tidak disebutkan sama sekali di dalam transkrip, katakan dengan jujur bahwa hal itu tidak terdengar di dalam rekaman.',
  ].join(' ');

  const userPrompt = [
    contextBlock,
    historyLines ? `\nRiwayat Tanya Jawab Sebelumnya:\n${historyLines}` : '',
    `\nPertanyaan Pengguna: ${q}`,
  ].join('\n');

  const { text, modelId } = await generateWithCandidateModels({
    apiKey,
    candidates,
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    generationConfig: {
      temperature: 0.2,
    },
    systemInstruction,
    onNotice,
    signal,
  });

  return {
    answer: text.trim(),
    modelId,
  };
}
