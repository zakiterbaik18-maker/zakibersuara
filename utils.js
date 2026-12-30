// Pure helper utilities for SuaraTeks

export function formatTime(seconds) {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const total = Math.floor(safe);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${String(hrs).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function parseFlexibleTimestamp(value, fallback = NaN) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, value);
  }
  if (typeof value !== 'string') return fallback;
  const raw = value.trim().replace(/^\[|\]$/g, '').replace(',', '.');
  if (!raw) return fallback;

  if (/^\d+(\.\d+)?$/.test(raw)) {
    return Math.max(0, Number(raw));
  }

  const parts = raw.split(':').map((p) => Number(p.trim()));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return fallback;

  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return fallback;
}

function formatSubtitleTime(seconds, separator) {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalMs = Math.round(safe * 1000);
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return (
    `${String(hrs).padStart(2, '0')}:` +
    `${String(mins).padStart(2, '0')}:` +
    `${String(secs).padStart(2, '0')}${separator}` +
    `${String(ms).padStart(3, '0')}`
  );
}

export function formatSrtTime(seconds) {
  return formatSubtitleTime(seconds, ',');
}

export function formatVttTime(seconds) {
  return formatSubtitleTime(seconds, '.');
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, i);
  return `${value >= 10 || i === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[i]}`;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function highlightText(text, query) {
  const raw = String(text ?? '');
  const q = String(query ?? '').trim();
  if (!q) return { html: escapeHtml(raw), count: 0 };

  const regex = new RegExp(escapeRegExp(q), 'gi');
  let result = '';
  let lastIndex = 0;
  let count = 0;
  let match;

  while ((match = regex.exec(raw)) !== null) {
    if (match[0].length === 0) break;
    result += escapeHtml(raw.slice(lastIndex, match.index));
    result += `<mark>${escapeHtml(match[0])}</mark>`;
    lastIndex = regex.lastIndex;
    count += 1;
  }

  result += escapeHtml(raw.slice(lastIndex));
  return { html: result, count };
}

export function slugifyFilename(name) {
  const base = String(name || 'transkrip')
    .trim()
    .replace(/\.[^/.]+$/, '')
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .toLowerCase();
  return base || 'transkrip';
}

export function normalizeSegments(rawChunks, totalDuration = 0) {
  if (!Array.isArray(rawChunks) || rawChunks.length === 0) return [];

  const nonEmpty = rawChunks.filter((c) => String(c?.text ?? '').trim().length > 0);
  const cleaned = [];

  for (let i = 0; i < nonEmpty.length; i++) {
    const chunk = nonEmpty[i];
    const nextChunk = nonEmpty[i + 1];
    const text = String(chunk?.text ?? '').trim();

    const ts = Array.isArray(chunk.timestamp) ? chunk.timestamp : [chunk.start, chunk.end];
    const rawStart = Number(ts?.[0]);
    const rawEnd = ts?.[1] !== null && ts?.[1] !== undefined ? Number(ts[1]) : NaN;

    const prevEnd = cleaned.length > 0 ? cleaned[cleaned.length - 1].end : 0;
    const start = Number.isFinite(rawStart) && rawStart >= 0 ? rawStart : prevEnd;

    let end;
    if (Number.isFinite(rawEnd) && rawEnd > start) {
      end = rawEnd;
    } else if (i === nonEmpty.length - 1 && totalDuration > start) {
      // Final/single segment with missing closing timestamp ends at actual audio duration
      end = totalDuration;
    } else if (nextChunk) {
      const nextTs = Array.isArray(nextChunk.timestamp)
        ? nextChunk.timestamp
        : [nextChunk.start, nextChunk.end];
      const nextStart = Number(nextTs?.[0]);
      end = Number.isFinite(nextStart) && nextStart > start ? nextStart : start + 3;
    } else {
      end = totalDuration > start ? totalDuration : start + 3;
    }

    if (totalDuration > 0 && end > totalDuration) {
      end = totalDuration;
    }
    if (end <= start) {
      end = totalDuration > start ? totalDuration : start + 1;
    }

    cleaned.push({
      id: `seg-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      start: Number(start.toFixed(2)),
      end: Number(end.toFixed(2)),
      speaker: chunk.speaker ? String(chunk.speaker).trim() : '',
      text,
    });
  }

  // If Whisper returned a single segment covering the clip, align its end cleanly to the clip duration
  if (cleaned.length === 1 && totalDuration > cleaned[0].start && Math.abs(cleaned[0].end - totalDuration) <= 1.5) {
    cleaned[0].end = Number(totalDuration.toFixed(2));
  }

  return cleaned;
}

export function buildTxt(segments, includeTimestamps = false, fallbackText = '') {
  if (!segments.length) return fallbackText.trim();
  return segments
    .map((seg) => {
      const prefix = [];
      if (includeTimestamps) prefix.push(`[${formatTime(seg.start)} - ${formatTime(seg.end)}]`);
      if (seg.speaker) prefix.push(`${seg.speaker}:`);
      return prefix.length ? `${prefix.join(' ')} ${seg.text}` : seg.text;
    })
    .join(includeTimestamps ? '\n' : ' ')
    .trim();
}

export function buildSrt(segments, fallbackDuration = 0) {
  return segments
    .map((seg, idx) => {
      const next = segments[idx + 1];
      const start = Math.max(0, Number(seg.start) || 0);
      let end = Number(seg.end);
      if (!Number.isFinite(end) || end <= start) {
        end = next ? Math.max(start + 0.5, next.start) : Math.max(start + 2, fallbackDuration || start + 2);
      }
      const line = seg.speaker ? `${seg.speaker}: ${seg.text}` : seg.text;
      return `${idx + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${line}`;
    })
    .join('\n\n');
}

export function buildVtt(segments, fallbackDuration = 0) {
  const cues = segments
    .map((seg, idx) => {
      const next = segments[idx + 1];
      const start = Math.max(0, Number(seg.start) || 0);
      let end = Number(seg.end);
      if (!Number.isFinite(end) || end <= start) {
        end = next ? Math.max(start + 0.5, next.start) : Math.max(start + 2, fallbackDuration || start + 2);
      }
      const line = seg.speaker ? `<v ${seg.speaker}>${seg.text}` : seg.text;
      return `${idx + 1}\n${formatVttTime(start)} --> ${formatVttTime(end)}\n${line}`;
    })
    .join('\n\n');
  return `WEBVTT\n\n${cues}`;
}

export function buildJson(meta, segments) {
  return JSON.stringify(
    {
      title: meta.title || 'Transkrip',
      language: meta.language || 'auto',
      engine: meta.engine || 'unknown',
      duration: Number((meta.duration || 0).toFixed(2)),
      createdAt: meta.createdAt || new Date().toISOString(),
      insights: meta.insights
        ? {
            summary: meta.insights.summary || '',
            tone: meta.insights.tone || '',
            chapters: meta.insights.chapters || [],
            keyPoints: meta.insights.keyPoints || [],
            actionItems: meta.insights.actionItems || [],
            keywords: meta.insights.keywords || [],
          }
        : null,
      text: buildTxt(segments, false),
      segments: segments.map((s) => ({
        start: s.start,
        end: s.end,
        speaker: s.speaker || null,
        text: s.text,
      })),
    },
    null,
    2
  );
}

export function buildTrackingReport(meta, segments, insights) {
  const lines = [];
  lines.push(`# ${meta.title || 'Laporan Isi Audio'}`);
  lines.push(
    `Durasi: ${formatTime(meta.duration || 0)} | Mesin: ${meta.engine || '-'} | Bahasa: ${meta.language || 'auto'}`
  );
  if (insights?.tone) {
    lines.push(`Suasana / Kategori: ${insights.tone}`);
  }
  lines.push('');

  if (insights?.summary) {
    lines.push('## Ringkasan Isi Audio');
    lines.push(insights.summary);
    lines.push('');
  }

  if (insights?.chapters?.length) {
    lines.push('## Peta Bab & Alur Waktu');
    for (const ch of insights.chapters) {
      lines.push(
        `- [${formatTime(ch.start)} - ${formatTime(ch.end)}] ${ch.title}${ch.summary ? ` — ${ch.summary}` : ''}`
      );
    }
    lines.push('');
  }

  if (insights?.keyPoints?.length) {
    lines.push('## Poin-Poin Penting');
    for (const kp of insights.keyPoints) {
      lines.push(`- [${formatTime(kp.time)}] ${kp.text}`);
    }
    lines.push('');
  }

  if (insights?.actionItems?.length) {
    lines.push('## Tindak Lanjut & Keputusan');
    for (const act of insights.actionItems) {
      const check = act.done ? '[x]' : '[ ]';
      const who = act.assignee ? `(${act.assignee}) ` : '';
      lines.push(`- ${check} [${formatTime(act.time)}] ${who}${act.text}`);
    }
    lines.push('');
  }

  if (insights?.keywords?.length) {
    lines.push(`## Kata Kunci: ${insights.keywords.join(', ')}`);
    lines.push('');
  }

  lines.push('## Transkrip Lengkap');
  lines.push(buildTxt(segments, true, meta.paragraphText || ''));
  return lines.join('\n').trim();
}

export function computeSpeakerBreakdown(segments) {
  if (!Array.isArray(segments) || segments.length === 0) return [];
  const map = new Map();
  let totalDur = 0;

  for (const seg of segments) {
    const label = String(seg.speaker || '').trim();
    if (!label) continue;
    const dur = Math.max(0.5, (Number(seg.end) || 0) - (Number(seg.start) || 0));
    totalDur += dur;
    const prev = map.get(label) || { speaker: label, duration: 0, count: 0, firstTime: seg.start };
    prev.duration += dur;
    prev.count += 1;
    map.set(label, prev);
  }

  if (map.size === 0) return [];
  return [...map.values()]
    .sort((a, b) => b.duration - a.duration)
    .map((item) => ({
      ...item,
      duration: Number(item.duration.toFixed(1)),
      pct: totalDur > 0 ? Math.round((item.duration / totalDur) * 100) : 0,
    }));
}

const ID_STOPWORDS = new Set([
  'yang', 'dan', 'di', 'ke', 'dari', 'ini', 'itu', 'untuk', 'dengan', 'pada',
  'adalah', 'atau', 'juga', 'tidak', 'bisa', 'ada', 'saya', 'aku', 'kamu',
  'kita', 'kami', 'mereka', 'dia', 'jadi', 'kalau', 'karena', 'sudah', 'belum',
  'akan', 'lagi', 'saja', 'aja', 'kok', 'nih', 'dong', 'sih', 'nya', 'dalam',
  'oleh', 'sebagai', 'lebih', 'sangat', 'buat', 'sama', 'tapi', 'namun', 'the',
  'and', 'for', 'that', 'this', 'with', 'you', 'are', 'was', 'have', 'from',
]);

export function buildLocalFallbackInsights(segments, totalDuration = 0) {
  if (!Array.isArray(segments) || segments.length === 0) {
    return null;
  }

  // Extract frequent meaningful words & numbers as quick local keywords
  const freq = new Map();
  const fullText = segments.map((s) => s.text).join(' ');
  const tokens = fullText.match(/[\p{L}\p{N}][\p{L}\p{N}._-]{2,}/gu) || [];
  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (ID_STOPWORDS.has(lower)) continue;
    const prev = freq.get(lower) || { label: tok, count: 0 };
    prev.count += 1;
    freq.set(lower, prev);
  }
  const keywords = [...freq.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 10)
    .map((x) => x.label);

  // Build simple time-window chapters (~every 45s or up to 5 sections)
  const dur = totalDuration || segments.at(-1)?.end || 0;
  const bucketCount = Math.min(5, Math.max(1, Math.ceil(segments.length / 4)));
  const perBucket = Math.ceil(segments.length / bucketCount);
  const chapters = [];
  for (let i = 0; i < segments.length; i += perBucket) {
    const slice = segments.slice(i, i + perBucket);
    if (!slice.length) continue;
    const firstText = slice[0].text.split(/\s+/).slice(0, 7).join(' ');
    chapters.push({
      id: `local-ch-${i}`,
      start: slice[0].start,
      end: slice.at(-1).end,
      title: `Bagian ${chapters.length + 1}: ${firstText}${slice[0].text.split(/\s+/).length > 7 ? '…' : ''}`,
      summary: `${slice.length} segmen percakapan`,
    });
  }

  return {
    isAiGenerated: false,
    summary: '',
    tone: dur > 0 ? `Durasi ${formatTime(dur)}` : '',
    chapters,
    keyPoints: [],
    actionItems: [],
    keywords,
    qaHistory: [],
  };
}

export function encodeWavFromPcm(pcmFloat32, inputRate = 16000, targetRate = 16000) {
  let samples = pcmFloat32;
  if (targetRate < inputRate) {
    const ratio = inputRate / targetRate;
    const outLen = Math.max(1, Math.floor(pcmFloat32.length / ratio));
    samples = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      samples[i] = pcmFloat32[Math.min(pcmFloat32.length - 1, Math.floor(i * ratio))];
    }
  }

  const numChannels = 1;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = targetRate * blockAlign;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export function computeStats(text, segmentCount = 0) {
  const trimmed = String(text || '').trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const chars = trimmed.length;
  const readSeconds = words === 0 ? 0 : Math.max(1, Math.round((words / 180) * 60));
  const readMins = readSeconds === 0 ? 0 : Math.ceil(readSeconds / 60);
  const readLabel =
    readSeconds === 0
      ? '0 dtk baca'
      : readSeconds < 60
        ? `~${readSeconds} dtk baca`
        : `${readMins} mnt baca`;
  return { words, chars, segments: segmentCount, readSeconds, readMins, readLabel };
}

export function extractWaveformPeaks(audioBuffer, barCount = 120) {
  const channels = audioBuffer.numberOfChannels;
  const length = audioBuffer.length;
  const blockSize = Math.max(1, Math.floor(length / barCount));
  const peaks = new Float32Array(barCount);

  const channelData = [];
  for (let c = 0; c < channels; c++) {
    channelData.push(audioBuffer.getChannelData(c));
  }

  let maxPeak = 0.001;
  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = Math.min(length, start + blockSize);
    // Stride large blocks for snappy decoding on long audio files
    const stride = Math.max(1, Math.floor((end - start) / 256));
    let sumPeak = 0;
    for (let j = start; j < end; j += stride) {
      let sample = 0;
      for (let c = 0; c < channels; c++) {
        sample += Math.abs(channelData[c][j]);
      }
      sample /= channels;
      if (sample > sumPeak) sumPeak = sample;
    }
    peaks[i] = sumPeak;
    if (sumPeak > maxPeak) maxPeak = sumPeak;
  }

  for (let i = 0; i < barCount; i++) {
    peaks[i] = Math.max(0.06, peaks[i] / maxPeak);
  }
  return peaks;
}

export async function decodeAndPrepareAudio(blobOrFile, barCount = 120) {
  const arrayBuffer = await blobOrFile.arrayBuffer();
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Browser tidak mendukung Web Audio API untuk membaca file audio.');
  }

  const audioCtx = new AudioCtx();
  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    if (!decoded || decoded.duration <= 0 || decoded.length === 0) {
      throw new Error('File audio kosong atau tidak valid.');
    }

    const peaks = extractWaveformPeaks(decoded, barCount);

    // Resample cleanly to mono 16kHz Float32Array for Whisper
    const targetRate = 16000;
    const targetLength = Math.max(1, Math.ceil(decoded.duration * targetRate));
    const offlineCtx = new OfflineAudioContext(1, targetLength, targetRate);
    const source = offlineCtx.createBufferSource();
    source.buffer = decoded;
    source.connect(offlineCtx.destination);
    source.start(0);
    const rendered = await offlineCtx.startRendering();
    const pcm16k = rendered.getChannelData(0).slice();

    return {
      duration: decoded.duration,
      sampleRate: decoded.sampleRate,
      channels: decoded.numberOfChannels,
      peaks,
      pcm16k,
    };
  } finally {
    await audioCtx.close().catch(() => {});
  }
}

export function triggerDownload(content, filename, mimeType) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatRelativeDate(iso) {
  try {
    const date = new Date(iso);
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return '';
  }
}

export function capitalizeSentence(str) {
  const trimmed = String(str || '').trim();
  if (!trimmed) return '';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}
