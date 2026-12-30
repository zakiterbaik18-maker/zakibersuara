import {
  formatTime,
  parseFlexibleTimestamp,
  formatBytes,
  escapeHtml,
  highlightText,
  slugifyFilename,
  normalizeSegments,
  buildTxt,
  buildSrt,
  buildVtt,
  buildJson,
  buildTrackingReport,
  computeSpeakerBreakdown,
  buildLocalFallbackInsights,
  computeStats,
  decodeAndPrepareAudio,
  triggerDownload,
  formatRelativeDate,
  capitalizeSentence,
} from './utils.js';

import {
  fetchGeminiModels,
  scoreModelForTier,
  transcribeAndTrackWithGemini,
  analyzeExistingTranscriptWithGemini,
  askGeminiAboutTranscript,
} from './gemini.js';

import { buildTranscriptDocxBlob } from './docx.js';

const STORAGE_KEYS = {
  theme: 'suarateks_theme',
  history: 'suarateks_history_v1',
  apiConfig: 'suarateks_api_config_v1',
  geminiConfig: 'suarateks_gemini_config_v1',
};

const API_PRESETS = {
  groq: {
    endpoint: 'https://api.groq.com/openai/v1/audio/transcriptions',
    model: 'whisper-large-v3-turbo',
  },
  openai: {
    endpoint: 'https://api.openai.com/v1/audio/transcriptions',
    model: 'whisper-1',
  },
};

const SAMPLE_AUDIO_URL =
  'https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/jfk.wav';

// DOM helper
const $ = (id) => document.getElementById(id);

const els = {
  protocolBanner: $('protocolBanner'),
  dismissProtocolBanner: $('dismissProtocolBanner'),
  privacyBadge: $('privacyBadge'),
  privacyBadgeText: $('privacyBadgeText'),
  tabUpload: $('tabUpload'),
  tabRecord: $('tabRecord'),
  tabLive: $('tabLive'),
  panelUpload: $('panelUpload'),
  panelRecord: $('panelRecord'),
  panelLive: $('panelLive'),
  openShareBtn: $('openShareBtn'),
  onlineDot: $('onlineDot'),
  openHistoryBtn: $('openHistoryBtn'),
  historyCount: $('historyCount'),
  openShortcutsBtn: $('openShortcutsBtn'),
  themeToggleBtn: $('themeToggleBtn'),

  dropzone: $('dropzone'),
  fileInput: $('fileInput'),
  loadSampleBtn: $('loadSampleBtn'),

  recordCanvas: $('recordCanvas'),
  recordOverlay: $('recordOverlay'),
  recIndicator: $('recIndicator'),
  recStatusLabel: $('recStatusLabel'),
  recordTimer: $('recordTimer'),
  recordStartBtn: $('recordStartBtn'),
  recordPauseBtn: $('recordPauseBtn'),
  recordPauseLabel: $('recordPauseLabel'),
  recordStopBtn: $('recordStopBtn'),

  liveIndicator: $('liveIndicator'),
  liveStatusText: $('liveStatusText'),
  liveUnsupported: $('liveUnsupported'),
  liveLangSelect: $('liveLangSelect'),
  liveAutoPunctuate: $('liveAutoPunctuate'),
  liveInterimText: $('liveInterimText'),
  liveToggleBtn: $('liveToggleBtn'),
  liveToggleLabel: $('liveToggleLabel'),

  audioCard: $('audioCard'),
  audioFileName: $('audioFileName'),
  audioFileMeta: $('audioFileMeta'),
  clearAudioBtn: $('clearAudioBtn'),
  waveformWrap: $('waveformWrap'),
  waveformCanvas: $('waveformCanvas'),
  waveformPlayhead: $('waveformPlayhead'),
  waveformChapterWrap: $('waveformChapterWrap'),
  waveformChapterBar: $('waveformChapterBar'),
  activeChapterNow: $('activeChapterNow'),
  audioElement: $('audioElement'),
  seekBackBtn: $('seekBackBtn'),
  playPauseBtn: $('playPauseBtn'),
  seekFwdBtn: $('seekFwdBtn'),
  currentTimeLabel: $('currentTimeLabel'),
  durationLabel: $('durationLabel'),
  speedSelect: $('speedSelect'),

  enginePanel: $('enginePanel'),
  gpuStatusPill: $('gpuStatusPill'),
  engineSelect: $('engineSelect'),
  geminiSettings: $('geminiSettings'),
  geminiTierSelect: $('geminiTierSelect'),
  geminiCustomModelField: $('geminiCustomModelField'),
  geminiCustomModelInput: $('geminiCustomModelInput'),
  geminiModelDatalist: $('geminiModelDatalist'),
  geminiLanguageSelect: $('geminiLanguageSelect'),
  geminiTaskSelect: $('geminiTaskSelect'),
  geminiKeyInput: $('geminiKeyInput'),
  toggleGeminiKeyBtn: $('toggleGeminiKeyBtn'),
  verifyGeminiKeyBtn: $('verifyGeminiKeyBtn'),
  geminiKeyStatus: $('geminiKeyStatus'),
  geminiDeepTrackCheck: $('geminiDeepTrackCheck'),
  localSettings: $('localSettings'),
  modelSelect: $('modelSelect'),
  languageSelect: $('languageSelect'),
  taskSelect: $('taskSelect'),
  deviceSelect: $('deviceSelect'),
  apiSettings: $('apiSettings'),
  apiPresetSelect: $('apiPresetSelect'),
  apiEndpointInput: $('apiEndpointInput'),
  apiModelInput: $('apiModelInput'),
  apiLangSelect: $('apiLangSelect'),
  apiKeyInput: $('apiKeyInput'),
  toggleApiKeyBtn: $('toggleApiKeyBtn'),
  transcribeBtn: $('transcribeBtn'),
  transcribeBtnLabel: $('transcribeBtnLabel'),
  cancelBtn: $('cancelBtn'),

  progressCard: $('progressCard'),
  progressStage: $('progressStage'),
  progressPct: $('progressPct'),
  progressBarFill: $('progressBarFill'),
  progressDetail: $('progressDetail'),
  progressElapsed: $('progressElapsed'),
  streamPreview: $('streamPreview'),

  transcriptTitle: $('transcriptTitle'),
  saveState: $('saveState'),
  searchInput: $('searchInput'),
  searchCount: $('searchCount'),
  viewTrackerBtn: $('viewTrackerBtn'),
  trackerReadyDot: $('trackerReadyDot'),
  viewSegmentsBtn: $('viewSegmentsBtn'),
  viewParagraphBtn: $('viewParagraphBtn'),
  autoFollowBtn: $('autoFollowBtn'),
  copyBtn: $('copyBtn'),
  exportDocxBtn: $('exportDocxBtn'),
  exportDropdown: $('exportDropdown'),
  exportToggleBtn: $('exportToggleBtn'),
  exportMenu: $('exportMenu'),
  clearTranscriptBtn: $('clearTranscriptBtn'),

  studioBody: $('studioBody'),
  emptyState: $('emptyState'),
  trackerView: $('trackerView'),
  trackerUpgradeBanner: $('trackerUpgradeBanner'),
  enrichWithGeminiBtn: $('enrichWithGeminiBtn'),
  trackerSummaryCard: $('trackerSummaryCard'),
  trackerToneBadge: $('trackerToneBadge'),
  trackerSourceBadge: $('trackerSourceBadge'),
  copySummaryBtn: $('copySummaryBtn'),
  trackerSummaryText: $('trackerSummaryText'),
  trackerChaptersList: $('trackerChaptersList'),
  trackerKeyPointsCard: $('trackerKeyPointsCard'),
  trackerKeyPointsList: $('trackerKeyPointsList'),
  trackerActionsCard: $('trackerActionsCard'),
  trackerActionsList: $('trackerActionsList'),
  trackerSpeakersList: $('trackerSpeakersList'),
  trackerKeywordsList: $('trackerKeywordsList'),
  trackerQaCard: $('trackerQaCard'),
  clearQaBtn: $('clearQaBtn'),
  qaSuggestions: $('qaSuggestions'),
  qaMessages: $('qaMessages'),
  qaForm: $('qaForm'),
  qaInput: $('qaInput'),
  qaSendBtn: $('qaSendBtn'),
  speakerFilterBar: $('speakerFilterBar'),
  segmentsList: $('segmentsList'),
  paragraphView: $('paragraphView'),
  paragraphEditor: $('paragraphEditor'),

  statWords: $('statWords'),
  statChars: $('statChars'),
  statSegments: $('statSegments'),
  statReadTime: $('statReadTime'),
  addSegmentBtn: $('addSegmentBtn'),
  saveHistoryBtn: $('saveHistoryBtn'),

  historyBackdrop: $('historyBackdrop'),
  historyDrawer: $('historyDrawer'),
  historyList: $('historyList'),
  closeHistoryBtn: $('closeHistoryBtn'),
  clearAllHistoryBtn: $('clearAllHistoryBtn'),

  shortcutsModal: $('shortcutsModal'),
  closeShortcutsBtn: $('closeShortcutsBtn'),
  shareModal: $('shareModal'),
  closeShareBtn: $('closeShareBtn'),
  livePublicUrlBox: $('livePublicUrlBox'),
  publicUrlInput: $('publicUrlInput'),
  copyPublicUrlBtn: $('copyPublicUrlBtn'),
  toastWrap: $('toastWrap'),
};

const state = {
  mode: 'upload', // 'upload' | 'record' | 'live'
  view: 'segments', // 'tracker' | 'segments' | 'paragraph'
  isProcessing: false,
  isAskingQa: false,
  autoFollow: true,
  speakerFilter: '',
  searchQuery: '',

  audio: {
    file: null,
    url: null,
    duration: 0,
    sampleRate: 0,
    peaks: null,
    pcm16k: null,
  },

  transcript: {
    id: null,
    title: 'Transkrip Baru',
    language: 'indonesian',
    engine: 'gemini',
    duration: 0,
    createdAt: null,
    segments: [],
    insights: null,
    paragraphText: '',
    paragraphDirty: false,
    activeSegIndex: -1,
    activeChapterIndex: -1,
  },

  worker: null,
  apiAbort: null,
  progressTimer: null,
  progressStartedAt: 0,
  rafPlayhead: null,

  recorder: {
    mediaRecorder: null,
    stream: null,
    audioCtx: null,
    analyser: null,
    chunks: [],
    rafId: null,
    timerId: null,
    startedAt: 0,
    accumulatedMs: 0,
    isRecording: false,
    isPaused: false,
  },

  live: {
    recognition: null,
    active: false,
    sessionStartMs: 0,
    lastResultEndSec: 0,
    errorCount: 0,
  },

  history: [],
};

// =========================================================
// Initialization
// =========================================================
function init() {
  if (window.location.protocol === 'file:') {
    els.protocolBanner.classList.remove('hidden');
  }

  loadApiConfig();
  loadGeminiConfig();
  syncEnginePanels();
  loadHistory();
  detectWebGpuSupport();
  checkLiveSpeechSupport();
  updatePrivacyBadge();
  updateToolbarButtons();
  updateStats();
  drawIdleRecorderCanvas();
  bindEvents();
  checkPublicOnlineStatus();
}

function bindEvents() {
  els.dismissProtocolBanner.addEventListener('click', () => {
    els.protocolBanner.classList.add('hidden');
  });

  // Theme toggle
  els.themeToggleBtn.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(STORAGE_KEYS.theme, next);
    } catch {}
    drawWaveform();
    if (!state.recorder.isRecording) drawIdleRecorderCanvas();
  });

  // Mode switching
  [els.tabUpload, els.tabRecord, els.tabLive].forEach((btn) => {
    btn.addEventListener('click', () => switchMode(btn.dataset.mode));
  });

  // Dropzone & file input
  els.dropzone.addEventListener('click', () => els.fileInput.click());
  els.dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      els.fileInput.click();
    }
  });
  els.fileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleAudioFile(file);
    e.target.value = '';
  });

  ['dragenter', 'dragover'].forEach((evt) => {
    els.dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      els.dropzone.classList.add('is-dragover');
    });
  });
  ['dragleave', 'drop'].forEach((evt) => {
    els.dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      els.dropzone.classList.remove('is-dragover');
    });
  });
  els.dropzone.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) handleAudioFile(file);
  });

  // Sample audio
  els.loadSampleBtn.addEventListener('click', loadSampleAudio);

  // Recorder controls
  els.recordStartBtn.addEventListener('click', startRecording);
  els.recordPauseBtn.addEventListener('click', togglePauseRecording);
  els.recordStopBtn.addEventListener('click', stopRecording);

  // Live dictation
  els.liveToggleBtn.addEventListener('click', toggleLiveDictation);
  els.liveLangSelect.addEventListener('change', () => {
    if (state.live.active && state.live.recognition) {
      state.live.recognition.lang = els.liveLangSelect.value;
      toast(`Bahasa dikte diubah ke ${els.liveLangSelect.value}. Mulai ulang dikte bila perlu.`);
    }
  });

  // Audio player
  els.clearAudioBtn.addEventListener('click', clearAudio);
  els.playPauseBtn.addEventListener('click', togglePlayPause);
  els.seekBackBtn.addEventListener('click', () => seekBy(-5));
  els.seekFwdBtn.addEventListener('click', () => seekBy(5));
  els.speedSelect.addEventListener('change', () => {
    els.audioElement.playbackRate = Number(els.speedSelect.value) || 1;
  });

  els.audioElement.addEventListener('play', () => {
    updatePlayIcon(true);
    startPlayheadLoop();
  });
  els.audioElement.addEventListener('pause', () => {
    updatePlayIcon(false);
    stopPlayheadLoop();
    syncPlayheadAndSegment();
  });
  els.audioElement.addEventListener('ended', () => {
    updatePlayIcon(false);
    stopPlayheadLoop();
    syncPlayheadAndSegment();
  });
  els.audioElement.addEventListener('timeupdate', () => {
    if (els.audioElement.paused) syncPlayheadAndSegment();
  });
  els.audioElement.addEventListener('loadedmetadata', () => {
    const dur =
      state.audio.duration > 0
        ? state.audio.duration
        : Number.isFinite(els.audioElement.duration)
          ? els.audioElement.duration
          : 0;
    if (dur > 0) {
      els.durationLabel.textContent = formatTime(dur);
    }
  });

  // Waveform scrub
  let isScrubbing = false;
  const scrubAtEvent = (e) => {
    if (!state.audio.url || !state.audio.duration) return;
    const rect = els.waveformWrap.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    els.audioElement.currentTime = ratio * state.audio.duration;
    syncPlayheadAndSegment();
  };
  els.waveformWrap.addEventListener('pointerdown', (e) => {
    if (!state.audio.url) return;
    isScrubbing = true;
    els.waveformWrap.setPointerCapture(e.pointerId);
    scrubAtEvent(e);
  });
  els.waveformWrap.addEventListener('pointermove', (e) => {
    if (isScrubbing) scrubAtEvent(e);
  });
  els.waveformWrap.addEventListener('pointerup', () => {
    isScrubbing = false;
  });

  // Engine settings
  els.engineSelect.addEventListener('change', () => {
    syncEnginePanels();
    saveGeminiConfig();
    updatePrivacyBadge();
  });

  els.geminiTierSelect.addEventListener('change', () => {
    els.geminiCustomModelField.classList.toggle('hidden', els.geminiTierSelect.value !== 'custom');
    saveGeminiConfig();
  });

  [
    els.geminiCustomModelInput,
    els.geminiLanguageSelect,
    els.geminiTaskSelect,
    els.geminiKeyInput,
    els.geminiDeepTrackCheck,
  ].forEach((el) => {
    el.addEventListener('change', saveGeminiConfig);
    el.addEventListener('input', saveGeminiConfig);
  });

  els.toggleGeminiKeyBtn.addEventListener('click', () => {
    const isPass = els.geminiKeyInput.type === 'password';
    els.geminiKeyInput.type = isPass ? 'text' : 'password';
  });

  els.verifyGeminiKeyBtn.addEventListener('click', verifyAndSyncGeminiKey);

  els.apiPresetSelect.addEventListener('change', () => {
    const preset = API_PRESETS[els.apiPresetSelect.value];
    if (preset) {
      els.apiEndpointInput.value = preset.endpoint;
      els.apiModelInput.value = preset.model;
    }
    saveApiConfig();
  });

  [els.apiEndpointInput, els.apiModelInput, els.apiLangSelect, els.apiKeyInput].forEach((el) => {
    el.addEventListener('change', saveApiConfig);
    el.addEventListener('input', saveApiConfig);
  });

  els.toggleApiKeyBtn.addEventListener('click', () => {
    const isPass = els.apiKeyInput.type === 'password';
    els.apiKeyInput.type = isPass ? 'text' : 'password';
  });

  // Transcribe & cancel
  els.transcribeBtn.addEventListener('click', startTranscription);
  els.cancelBtn.addEventListener('click', cancelTranscription);

  // Studio toolbar
  els.transcriptTitle.addEventListener('input', () => {
    state.transcript.title = els.transcriptTitle.value.trim() || 'Transkrip Baru';
    markUnsaved();
  });

  els.searchInput.addEventListener('input', () => {
    state.searchQuery = els.searchInput.value;
    if (state.view === 'tracker' && state.searchQuery.trim() && hasTranscriptContent()) {
      switchView('segments');
      return;
    }
    if (state.view === 'segments') {
      renderSegments();
    } else if (state.view === 'paragraph') {
      updateParagraphSearchCount();
    }
  });

  els.viewTrackerBtn.addEventListener('click', () => switchView('tracker'));
  els.viewSegmentsBtn.addEventListener('click', () => switchView('segments'));
  els.viewParagraphBtn.addEventListener('click', () => switchView('paragraph'));

  els.autoFollowBtn.addEventListener('click', () => {
    state.autoFollow = !state.autoFollow;
    els.autoFollowBtn.classList.toggle('is-active-toggle', state.autoFollow);
    els.autoFollowBtn.setAttribute('aria-pressed', String(state.autoFollow));
    toast(state.autoFollow ? 'Ikuti audio otomatis: Aktif' : 'Ikuti audio otomatis: Nonaktif');
  });

  els.enrichWithGeminiBtn.addEventListener('click', enrichCurrentTranscriptWithGemini);
  els.copySummaryBtn.addEventListener('click', () => {
    const summary = state.transcript.insights?.summary;
    if (!summary) return;
    navigator.clipboard?.writeText(summary).then(
      () => toast('Ringkasan disalin ke clipboard!', 'success'),
      () => toast('Gagal menyalin ringkasan.', 'error')
    );
  });

  els.qaSuggestions.addEventListener('click', (e) => {
    const chip = e.target.closest('button[data-q]');
    if (!chip) return;
    els.qaInput.value = chip.dataset.q;
    handleAskGemini(chip.dataset.q);
  });

  els.qaForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleAskGemini(els.qaInput.value);
  });

  els.clearQaBtn.addEventListener('click', () => {
    if (!state.transcript.insights) return;
    state.transcript.insights.qaHistory = [];
    renderQaMessages();
    markUnsaved();
  });

  els.paragraphEditor.addEventListener('input', () => {
    state.transcript.paragraphText = els.paragraphEditor.value;
    state.transcript.paragraphDirty = true;
    markUnsaved();
    updateStats();
    updateToolbarButtons();
    updateParagraphSearchCount();
  });

  els.copyBtn.addEventListener('click', () => copyTranscript(false));
  els.exportDocxBtn.addEventListener('click', () => handleExport('docx'));

  // Export dropdown
  els.exportToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = !els.exportMenu.classList.contains('hidden');
    els.exportMenu.classList.toggle('hidden', isOpen);
    els.exportToggleBtn.setAttribute('aria-expanded', String(!isOpen));
  });

  els.exportMenu.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-export]');
    if (!btn) return;
    handleExport(btn.dataset.export);
    closeExportMenu();
  });

  document.addEventListener('click', (e) => {
    if (!els.exportDropdown.contains(e.target)) closeExportMenu();
  });

  els.clearTranscriptBtn.addEventListener('click', () => {
    if (!hasTranscriptContent()) return;
    if (!confirm('Hapus seluruh teks transkrip dari editor saat ini?')) return;
    resetTranscript();
    toast('Editor dibersihkan.');
  });

  els.addSegmentBtn.addEventListener('click', addManualSegment);
  els.saveHistoryBtn.addEventListener('click', () => saveCurrentToHistory(true));

  // History drawer
  els.openHistoryBtn.addEventListener('click', openHistoryDrawer);
  els.closeHistoryBtn.addEventListener('click', closeHistoryDrawer);
  els.historyBackdrop.addEventListener('click', closeHistoryDrawer);
  els.clearAllHistoryBtn.addEventListener('click', () => {
    if (!state.history.length) return;
    if (!confirm('Hapus seluruh riwayat transkrip tersimpan?')) return;
    state.history = [];
    persistHistory();
    renderHistory();
    toast('Seluruh riwayat dihapus.');
  });

  // Shortcuts & Share Online modals
  els.openShortcutsBtn.addEventListener('click', () => els.shortcutsModal.classList.remove('hidden'));
  els.closeShortcutsBtn.addEventListener('click', () => els.shortcutsModal.classList.add('hidden'));
  els.shortcutsModal.addEventListener('click', (e) => {
    if (e.target === els.shortcutsModal) els.shortcutsModal.classList.add('hidden');
  });

  els.openShareBtn.addEventListener('click', async () => {
    await checkPublicOnlineStatus();
    els.shareModal.classList.remove('hidden');
  });
  els.closeShareBtn.addEventListener('click', () => els.shareModal.classList.add('hidden'));
  els.shareModal.addEventListener('click', (e) => {
    if (e.target === els.shareModal) els.shareModal.classList.add('hidden');
  });
  els.copyPublicUrlBtn.addEventListener('click', () => {
    const url = els.publicUrlInput.value.trim();
    if (!url) return;
    navigator.clipboard?.writeText(url).then(
      () => toast('Link publik disalin! Siap dikirim ke WhatsApp / orang lain.', 'success'),
      () => {
        els.publicUrlInput.select();
        document.execCommand('copy');
        toast('Link publik disalin!', 'success');
      }
    );
  });

  // Global keyboard shortcuts
  document.addEventListener('keydown', handleGlobalKeydown);

  // Redraw waveform on window resize
  window.addEventListener('resize', () => {
    if (state.audio.peaks) drawWaveform();
    if (!state.recorder.isRecording) drawIdleRecorderCanvas();
  });
}

function handleGlobalKeydown(e) {
  if (e.key === 'Escape') {
    closeExportMenu();
    closeHistoryDrawer();
    els.shortcutsModal.classList.add('hidden');
    els.shareModal.classList.add('hidden');
    return;
  }

  const target = e.target;
  const isTyping =
    target instanceof HTMLElement &&
    (target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable);

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    els.searchInput.focus();
    els.searchInput.select();
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (hasTranscriptContent()) saveCurrentToHistory(true);
    return;
  }

  if (isTyping) return;

  if (e.key === '?') {
    els.shortcutsModal.classList.remove('hidden');
    return;
  }

  if (!state.audio.url || state.mode === 'live') return;

  if (e.code === 'Space' && !(target instanceof HTMLButtonElement)) {
    e.preventDefault();
    togglePlayPause();
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    seekBy(-5);
  } else if (e.key === 'ArrowRight') {
    e.preventDefault();
    seekBy(5);
  }
}

// =========================================================
// Mode & Badge Helpers
// =========================================================
function switchMode(mode) {
  if (state.mode === mode) return;
  if (state.mode === 'live' && state.live.active) {
    stopLiveDictation();
  }

  state.mode = mode;

  [
    [els.tabUpload, els.panelUpload, 'upload'],
    [els.tabRecord, els.panelRecord, 'record'],
    [els.tabLive, els.panelLive, 'live'],
  ].forEach(([tab, panel, key]) => {
    const active = key === mode;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
    panel.classList.toggle('hidden', !active);
  });

  const isLive = mode === 'live';
  els.enginePanel.classList.toggle('hidden', isLive);
  els.audioCard.classList.toggle('hidden', isLive || !state.audio.url);

  if (mode === 'record' && !state.recorder.isRecording) {
    drawIdleRecorderCanvas();
  }
  if (!isLive && state.audio.peaks) {
    drawWaveform();
  }

  updatePrivacyBadge();
}

function syncEnginePanels() {
  const engine = els.engineSelect.value;
  els.geminiSettings.classList.toggle('hidden', engine !== 'gemini');
  els.localSettings.classList.toggle('hidden', engine !== 'local');
  els.apiSettings.classList.toggle('hidden', engine !== 'api');
  els.gpuStatusPill.classList.toggle('hidden', engine !== 'local');
  els.geminiCustomModelField.classList.toggle(
    'hidden',
    els.geminiTierSelect.value !== 'custom'
  );
  els.transcribeBtnLabel.textContent =
    engine === 'gemini' ? 'Transkrip & Lacak dengan Gemini' : 'Mulai Transkripsi';
}

function updatePrivacyBadge() {
  els.privacyBadge.classList.remove('badge--api', 'badge--gemini');
  if (state.mode === 'live') {
    els.privacyBadge.classList.add('badge--api');
    els.privacyBadgeText.textContent = 'Web Speech Browser';
  } else if (els.engineSelect.value === 'gemini') {
    els.privacyBadge.classList.add('badge--gemini');
    els.privacyBadgeText.textContent = 'Google Gemini AI';
  } else if (els.engineSelect.value === 'api') {
    els.privacyBadge.classList.add('badge--api');
    els.privacyBadgeText.textContent = 'API Eksternal';
  } else {
    els.privacyBadgeText.textContent = 'Lokal & Privat';
  }
}

async function detectWebGpuSupport() {
  try {
    if (navigator.gpu) {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        els.gpuStatusPill.textContent = 'WebGPU siap';
        els.gpuStatusPill.classList.add('mini-pill--gpu');
        return;
      }
    }
  } catch {}
  els.gpuStatusPill.textContent = 'Mode CPU (WASM)';
}

// =========================================================
// Audio Loading, Decoding & Waveform Player
// =========================================================
async function loadSampleAudio() {
  els.loadSampleBtn.disabled = true;
  const origText = els.loadSampleBtn.querySelector('span').textContent;
  els.loadSampleBtn.querySelector('span').textContent = 'Mengunduh contoh…';

  try {
    const res = await fetch(SAMPLE_AUDIO_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const file = new File([blob], 'jfk-sample.wav', { type: 'audio/wav' });
    els.languageSelect.value = 'english';
    els.geminiLanguageSelect.value = 'English';
    els.apiLangSelect.value = 'en';
    await handleAudioFile(file);
    els.transcriptTitle.value = 'Contoh Pidato JFK';
    state.transcript.title = 'Contoh Pidato JFK';
    toast('Audio contoh siap. Klik "Mulai Transkripsi" untuk mencoba.');
  } catch {
    toast('Gagal mengunduh audio contoh. Pastikan koneksi internet aktif.', 'error');
  } finally {
    els.loadSampleBtn.disabled = false;
    els.loadSampleBtn.querySelector('span').textContent = origText;
  }
}

async function handleAudioFile(file) {
  if (!file) return;

  const isAudioLike =
    file.type.startsWith('audio/') ||
    file.type.startsWith('video/') ||
    /\.(mp3|wav|m4a|ogg|flac|webm|aac|opus|mp4|mkv)$/i.test(file.name);

  if (!isAudioLike) {
    toast('Format file tidak dikenali. Pilih file audio atau video.', 'error');
    return;
  }

  toast('Membaca dan menyiapkan gelombang audio…');

  try {
    const prepared = await decodeAndPrepareAudio(file, 110);

    if (state.audio.url) {
      URL.revokeObjectURL(state.audio.url);
    }

    const url = URL.createObjectURL(file);
    state.audio = {
      file,
      url,
      duration: prepared.duration,
      sampleRate: prepared.sampleRate,
      peaks: prepared.peaks,
      pcm16k: prepared.pcm16k,
    };

    els.audioElement.src = url;
    els.audioElement.playbackRate = Number(els.speedSelect.value) || 1;
    els.audioFileName.textContent = file.name;
    els.audioFileMeta.textContent = `${formatTime(prepared.duration)} · ${formatBytes(file.size)} · ${(prepared.sampleRate / 1000).toFixed(1)} kHz`;
    els.currentTimeLabel.textContent = '00:00';
    els.durationLabel.textContent = formatTime(prepared.duration);
    els.waveformPlayhead.style.left = '0%';

    if (state.mode !== 'live') {
      els.audioCard.classList.remove('hidden');
    }

    if (!hasTranscriptContent()) {
      const cleanTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      if (cleanTitle) {
        state.transcript.title = cleanTitle;
        els.transcriptTitle.value = cleanTitle;
      }
    }

    els.transcribeBtn.disabled = state.isProcessing;
    requestAnimationFrame(drawWaveform);

    if (prepared.duration > 3600) {
      toast('Audio berdurasi > 1 jam. Mode API Eksternal lebih disarankan agar cepat.', 'error');
    }
  } catch (err) {
    console.error(err);
    toast(
      err?.message?.includes('Unable to decode')
        ? 'Codec file tidak didukung oleh browser ini. Coba konversi ke MP3 atau WAV.'
        : err?.message || 'Gagal membaca file audio.',
      'error'
    );
  }
}

function clearAudio() {
  if (state.isProcessing) {
    cancelTranscription();
  }
  els.audioElement.pause();
  els.audioElement.removeAttribute('src');
  els.audioElement.load();
  if (state.audio.url) {
    URL.revokeObjectURL(state.audio.url);
  }
  state.audio = { file: null, url: null, duration: 0, sampleRate: 0, peaks: null, pcm16k: null };
  els.audioCard.classList.add('hidden');
  els.waveformChapterWrap.classList.add('hidden');
  els.transcribeBtn.disabled = true;
  state.transcript.activeSegIndex = -1;
  state.transcript.activeChapterIndex = -1;
  highlightActiveSegment();
  highlightActiveChapter();
}

function togglePlayPause() {
  if (!state.audio.url) return;
  if (els.audioElement.paused) {
    els.audioElement.play().catch(() => {});
  } else {
    els.audioElement.pause();
  }
}

function seekBy(delta) {
  if (!state.audio.url || !state.audio.duration) return;
  els.audioElement.currentTime = Math.min(
    state.audio.duration,
    Math.max(0, els.audioElement.currentTime + delta)
  );
  syncPlayheadAndSegment();
}

function seekTo(seconds, autoPlay = true) {
  if (!state.audio.url) return;
  els.audioElement.currentTime = Math.min(state.audio.duration || seconds, Math.max(0, seconds));
  syncPlayheadAndSegment();
  if (autoPlay && els.audioElement.paused) {
    els.audioElement.play().catch(() => {});
  }
}

function updatePlayIcon(isPlaying) {
  els.playPauseBtn.querySelector('.icon-play').classList.toggle('hidden', isPlaying);
  els.playPauseBtn.querySelector('.icon-pause').classList.toggle('hidden', !isPlaying);
}

function startPlayheadLoop() {
  stopPlayheadLoop();
  const tick = () => {
    syncPlayheadAndSegment();
    if (!els.audioElement.paused) {
      state.rafPlayhead = requestAnimationFrame(tick);
    }
  };
  state.rafPlayhead = requestAnimationFrame(tick);
}

function stopPlayheadLoop() {
  if (state.rafPlayhead) {
    cancelAnimationFrame(state.rafPlayhead);
    state.rafPlayhead = null;
  }
}

function syncPlayheadAndSegment() {
  const duration = state.audio.duration || els.audioElement.duration || 0;
  const current = els.audioElement.currentTime || 0;
  const ratio = duration > 0 ? Math.min(1, Math.max(0, current / duration)) : 0;

  els.currentTimeLabel.textContent = formatTime(current);
  els.waveformPlayhead.style.left = `${(ratio * 100).toFixed(2)}%`;

  if (state.audio.peaks) {
    drawWaveform(ratio);
  }

  // Find active segment
  if (state.transcript.segments.length) {
    const idx = state.transcript.segments.findIndex(
      (s) => current >= s.start && current < s.end
    );
    if (idx !== state.transcript.activeSegIndex) {
      state.transcript.activeSegIndex = idx;
      if (state.view === 'segments') {
        highlightActiveSegment();
      }
    }
  }

  // Sync active chapter on waveform strip & Lacak Isi cards
  const chapters = state.transcript.insights?.chapters;
  if (Array.isArray(chapters) && chapters.length) {
    const chIdx = chapters.findIndex((c) => current >= c.start && current < c.end);
    if (chIdx !== state.transcript.activeChapterIndex) {
      state.transcript.activeChapterIndex = chIdx;
      highlightActiveChapter();
    }
  }
}

function highlightActiveSegment() {
  const items = els.segmentsList.querySelectorAll('.seg-item');
  items.forEach((node) => {
    const idx = Number(node.dataset.index);
    const active = idx === state.transcript.activeSegIndex;
    node.classList.toggle('is-active', active);
    if (active && state.autoFollow && !els.audioElement.paused) {
      const focused = document.activeElement;
      if (!focused || !node.contains(focused)) {
        node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  });
}

function highlightActiveChapter() {
  const chapters = state.transcript.insights?.chapters || [];
  const activeIdx = state.transcript.activeChapterIndex;

  els.waveformChapterBar.querySelectorAll('.chapter-strip__seg').forEach((segEl) => {
    segEl.classList.toggle('is-active', Number(segEl.dataset.index) === activeIdx);
  });

  if (activeIdx >= 0 && chapters[activeIdx]) {
    const ch = chapters[activeIdx];
    els.activeChapterNow.textContent = `Sedang diputar: ${ch.title} (${formatTime(ch.start)} – ${formatTime(ch.end)})`;
  } else if (chapters.length) {
    els.activeChapterNow.textContent = `${chapters.length} bab terdeteksi · klik batang di atas untuk lompat bab`;
  } else {
    els.activeChapterNow.textContent = '';
  }

  els.trackerChaptersList.querySelectorAll('.chapter-card').forEach((cardEl) => {
    const active = Number(cardEl.dataset.index) === activeIdx;
    cardEl.classList.toggle('is-active', active);
    if (active && state.autoFollow && state.view === 'tracker' && !els.audioElement.paused) {
      cardEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });
}

function drawWaveform(progressRatio) {
  const peaks = state.audio.peaks;
  if (!peaks) return;

  const canvas = els.waveformCanvas;
  const rect = els.waveformWrap.getBoundingClientRect();
  const width = Math.max(120, Math.floor(rect.width || 360));
  const height = Math.max(40, Math.floor(rect.height || 72));
  const dpr = window.devicePixelRatio || 1;

  if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
    canvas.width = width * dpr;
    canvas.height = height * dpr;
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const styles = getComputedStyle(document.documentElement);
  const playedColor = styles.getPropertyValue('--wave-played').trim() || '#0f766e';
  const unplayedColor = styles.getPropertyValue('--wave-unplayed').trim() || '#cbd5e1';

  const duration = state.audio.duration || 1;
  const ratio =
    typeof progressRatio === 'number'
      ? progressRatio
      : Math.min(1, Math.max(0, (els.audioElement.currentTime || 0) / duration));

  const barCount = peaks.length;
  const step = width / barCount;
  const barWidth = Math.max(1.5, step * 0.6);
  const midY = height / 2;
  const maxAmp = height * 0.84;

  for (let i = 0; i < barCount; i++) {
    const x = i * step + (step - barWidth) / 2;
    const h = Math.max(3, peaks[i] * maxAmp);
    ctx.fillStyle = i / barCount <= ratio ? playedColor : unplayedColor;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(x, midY - h / 2, barWidth, h, 2);
    } else {
      ctx.rect(x, midY - h / 2, barWidth, h);
    }
    ctx.fill();
  }
}

// =========================================================
// Audio Recorder (MediaRecorder + Live Visualizer)
// =========================================================
function drawIdleRecorderCanvas() {
  const canvas = els.recordCanvas;
  const parent = canvas.parentElement;
  const width = Math.max(120, Math.floor(parent.clientWidth || 360));
  const height = Math.max(60, Math.floor(parent.clientHeight || 92));
  const dpr = window.devicePixelRatio || 1;

  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const lineColor =
    getComputedStyle(document.documentElement).getPropertyValue('--border-strong').trim() ||
    '#cbd5e1';
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.moveTo(16, height / 2);
  ctx.lineTo(width - 16, height / 2);
  ctx.stroke();
}

function getSupportedRecorderMime() {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  for (const type of candidates) {
    if (window.MediaRecorder && MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia) {
    toast('Browser tidak mendukung perekaman mikrofon (butuh localhost / HTTPS).', 'error');
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    const mimeType = getSupportedRecorderMime();
    const recOpts = { audioBitsPerSecond: 16000 };
    if (mimeType) recOpts.mimeType = mimeType;
    let mr;
    try {
      mr = new MediaRecorder(stream, recOpts);
    } catch {
      mr = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const audioCtx = new AudioCtx();
    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 128;
    source.connect(analyser);

    state.recorder = {
      mediaRecorder: mr,
      stream,
      audioCtx,
      analyser,
      chunks: [],
      rafId: null,
      timerId: null,
      startedAt: Date.now(),
      accumulatedMs: 0,
      isRecording: true,
      isPaused: false,
    };

    mr.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        state.recorder.chunks.push(e.data);
      }
    };

    mr.onstop = async () => {
      const mime = mr.mimeType || 'audio/webm';
      const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
      const blob = new Blob(state.recorder.chunks, { type: mime });
      cleanupRecorderResources();

      if (blob.size > 0) {
        const now = new Date();
        const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}`;
        const file = new File([blob], `Rekaman-${stamp}.${ext}`, { type: mime });
        await handleAudioFile(file);
        toast(`Rekaman selesai (${formatBytes(blob.size)})! Tekan "Mulai Transkripsi".`, 'success');
      }
    };

    mr.start(250);
    updateRecorderUI();
    drawLiveRecorderVisualizer();
    state.recorder.timerId = setInterval(updateRecorderTimer, 200);
  } catch (err) {
    console.error(err);
    toast(
      err?.name === 'NotAllowedError'
        ? 'Izin mikrofon ditolak. Aktifkan izin mikrofon di browser.'
        : 'Tidak dapat mengakses mikrofon.',
      'error'
    );
  }
}

function togglePauseRecording() {
  const mr = state.recorder.mediaRecorder;
  if (!mr || !state.recorder.isRecording) return;

  if (!state.recorder.isPaused) {
    mr.pause();
    state.recorder.accumulatedMs += Date.now() - state.recorder.startedAt;
    state.recorder.isPaused = true;
  } else {
    mr.resume();
    state.recorder.startedAt = Date.now();
    state.recorder.isPaused = false;
  }
  updateRecorderUI();
}

function stopRecording() {
  const mr = state.recorder.mediaRecorder;
  if (!mr) return;
  if (mr.state !== 'inactive') {
    mr.stop();
  } else {
    cleanupRecorderResources();
  }
}

function cleanupRecorderResources() {
  if (state.recorder.rafId) cancelAnimationFrame(state.recorder.rafId);
  if (state.recorder.timerId) clearInterval(state.recorder.timerId);
  if (state.recorder.stream) {
    state.recorder.stream.getTracks().forEach((t) => t.stop());
  }
  if (state.recorder.audioCtx) {
    state.recorder.audioCtx.close().catch(() => {});
  }
  state.recorder.isRecording = false;
  state.recorder.isPaused = false;
  state.recorder.mediaRecorder = null;
  state.recorder.stream = null;
  state.recorder.audioCtx = null;
  state.recorder.analyser = null;
  els.recordTimer.textContent = '00:00';
  updateRecorderUI();
  drawIdleRecorderCanvas();
}

function updateRecorderTimer() {
  if (!state.recorder.isRecording) return;
  const elapsedMs = state.recorder.isPaused
    ? state.recorder.accumulatedMs
    : state.recorder.accumulatedMs + (Date.now() - state.recorder.startedAt);
  els.recordTimer.textContent = formatTime(elapsedMs / 1000);
}

function updateRecorderUI() {
  const { isRecording, isPaused } = state.recorder;
  els.recordStartBtn.classList.toggle('hidden', isRecording);
  els.recordPauseBtn.classList.toggle('hidden', !isRecording);
  els.recordStopBtn.classList.toggle('hidden', !isRecording);
  els.recordOverlay.classList.toggle('hidden', isRecording);

  els.recIndicator.classList.toggle('is-active', isRecording && !isPaused);
  els.recIndicator.classList.toggle('is-paused', isRecording && isPaused);

  if (!isRecording) {
    els.recStatusLabel.textContent = 'Siap merekam';
  } else if (isPaused) {
    els.recStatusLabel.textContent = 'Dijeda';
    els.recordPauseLabel.textContent = 'Lanjut';
  } else {
    els.recStatusLabel.textContent = 'Merekam…';
    els.recordPauseLabel.textContent = 'Jeda';
  }
}

function drawLiveRecorderVisualizer() {
  if (!state.recorder.isRecording || !state.recorder.analyser) return;

  const canvas = els.recordCanvas;
  const parent = canvas.parentElement;
  const width = Math.max(120, Math.floor(parent.clientWidth || 360));
  const height = Math.max(60, Math.floor(parent.clientHeight || 92));
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
    canvas.width = width * dpr;
    canvas.height = height * dpr;
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const analyser = state.recorder.analyser;
  const data = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(data);

  const accent = state.recorder.isPaused
    ? '#d97706'
    : getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#0f766e';

  const bars = 42;
  const step = width / bars;
  const barW = Math.max(2, step * 0.56);
  const midY = height / 2;

  ctx.fillStyle = accent;
  for (let i = 0; i < bars; i++) {
    const val = state.recorder.isPaused ? 0.05 : data[Math.floor((i / bars) * data.length)] / 255;
    const h = Math.max(4, val * height * 0.85);
    const x = i * step + (step - barW) / 2;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(x, midY - h / 2, barW, h, 2);
    } else {
      ctx.rect(x, midY - h / 2, barW, h);
    }
    ctx.fill();
  }

  state.recorder.rafId = requestAnimationFrame(drawLiveRecorderVisualizer);
}

// =========================================================
// Live Dictation (Web Speech API)
// =========================================================
function getSpeechRecognitionCtor() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function checkLiveSpeechSupport() {
  const supported = Boolean(getSpeechRecognitionCtor());
  els.liveUnsupported.classList.toggle('hidden', supported);
  els.liveToggleBtn.disabled = !supported;
}

function toggleLiveDictation() {
  if (state.live.active) {
    stopLiveDictation();
  } else {
    startLiveDictation();
  }
}

function startLiveDictation() {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) return;

  const rec = new Ctor();
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = els.liveLangSelect.value;

  state.live.recognition = rec;
  state.live.active = true;
  state.live.sessionStartMs = Date.now();
  state.live.lastResultEndSec = state.transcript.segments.length
    ? state.transcript.segments[state.transcript.segments.length - 1].end
    : 0;
  state.live.errorCount = 0;

  rec.onresult = (event) => {
    state.live.errorCount = 0;
    let interim = '';

    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      const text = result[0]?.transcript || '';
      if (result.isFinal) {
        const cleaned = els.liveAutoPunctuate.checked ? capitalizeSentence(text) : text.trim();
        if (cleaned) {
          const nowSec = Math.max(
            state.live.lastResultEndSec + 0.5,
            (Date.now() - state.live.sessionStartMs) / 1000
          );
          const startSec = state.live.lastResultEndSec;
          state.live.lastResultEndSec = Number(nowSec.toFixed(2));

          state.transcript.segments.push({
            id: `live-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            start: Number(startSec.toFixed(2)),
            end: state.live.lastResultEndSec,
            speaker: '',
            text: cleaned,
          });
          state.transcript.engine = 'web-speech-api';
          state.transcript.language = els.liveLangSelect.value;
          state.transcript.duration = state.live.lastResultEndSec;
          if (!state.transcript.createdAt) state.transcript.createdAt = new Date().toISOString();
          if (!state.transcript.insights?.isAiGenerated) {
            state.transcript.insights = buildLocalFallbackInsights(
              state.transcript.segments,
              state.transcript.duration
            );
          }
          state.transcript.paragraphDirty = false;
          syncParagraphFromSegments();
          renderTranscript();
          markUnsaved();
        }
      } else {
        interim += text;
      }
    }

    els.liveInterimText.textContent = interim.trim() || 'Mendengarkan…';
  };

  rec.onerror = (event) => {
    const code = event.error;
    if (code === 'no-speech') return;
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      toast('Izin mikrofon ditolak untuk dikte langsung.', 'error');
      stopLiveDictation();
      return;
    }
    if (code === 'audio-capture') {
      toast('Mikrofon tidak ditemukan.', 'error');
      stopLiveDictation();
      return;
    }
    state.live.errorCount += 1;
    if (code === 'network') {
      toast('Koneksi jaringan dibutuhkan untuk Web Speech API.', 'error');
      if (state.live.errorCount >= 2) stopLiveDictation();
    }
  };

  rec.onend = () => {
    if (state.live.active && state.live.errorCount < 3) {
      try {
        rec.start();
      } catch {
        stopLiveDictation();
      }
    } else {
      updateLiveUI(false);
    }
  };

  try {
    rec.start();
    updateLiveUI(true);
    els.liveInterimText.textContent = 'Mendengarkan… silakan berbicara.';
  } catch {
    toast('Gagal memulai dikte langsung.', 'error');
    stopLiveDictation();
  }
}

function stopLiveDictation() {
  state.live.active = false;
  if (state.live.recognition) {
    try {
      state.live.recognition.onend = null;
      state.live.recognition.stop();
    } catch {}
    state.live.recognition = null;
  }
  updateLiveUI(false);
  els.liveInterimText.textContent = 'Dikte dihentikan. Klik "Mulai Dikte" untuk melanjutkan.';
}

function updateLiveUI(isActive) {
  els.liveIndicator.classList.toggle('is-active', isActive);
  els.liveStatusText.textContent = isActive ? 'Aktif' : 'Nonaktif';
  els.liveToggleLabel.textContent = isActive ? 'Hentikan Dikte' : 'Mulai Dikte Langsung';
  els.liveToggleBtn.classList.toggle('btn--danger', isActive);
  els.liveToggleBtn.classList.toggle('btn--primary', !isActive);
}

// =========================================================
// Transcription Orchestration (Local Whisper & External API)
// =========================================================
async function startTranscription() {
  if (!state.audio.file || !state.audio.pcm16k) {
    toast('Unggah atau rekam audio terlebih dahulu.', 'error');
    return;
  }

  const engine = els.engineSelect.value;
  if (engine === 'gemini') {
    await runGeminiTranscription();
  } else if (engine === 'api') {
    await runExternalApiTranscription();
  } else {
    runLocalWhisperTranscription();
  }
}

async function verifyAndSyncGeminiKey() {
  const apiKey = els.geminiKeyInput.value.trim();
  if (!apiKey) {
    els.geminiKeyStatus.textContent = 'Masukkan kode API Key Google Gemini terlebih dahulu.';
    els.geminiKeyStatus.className = 'key-status key-status--error';
    els.geminiKeyStatus.classList.remove('hidden');
    els.geminiKeyInput.focus();
    const helpDetails = els.geminiSettings.querySelector('.help-box');
    if (helpDetails) helpDetails.open = true;
    return;
  }

  els.verifyGeminiKeyBtn.disabled = true;
  els.verifyGeminiKeyBtn.textContent = 'Mengecek…';
  els.geminiKeyStatus.classList.remove('hidden', 'key-status--error');
  els.geminiKeyStatus.textContent = 'Menghubungi Google AI Studio…';

  try {
    const models = await fetchGeminiModels(apiKey);
    if (models.length > 0) {
      els.geminiModelDatalist.innerHTML = '';
      for (const m of models) {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.label = m.displayName;
        els.geminiModelDatalist.appendChild(opt);
      }
      const bestPro = [...models].sort(
        (a, b) => scoreModelForTier(b.id, 'flagship') - scoreModelForTier(a.id, 'flagship')
      )[0];
      els.geminiKeyStatus.textContent = `✓ Key aktif · ${models.length} model Gemini siap (flagship: ${bestPro.id})`;
      toast(`API Key Gemini aktif! Model terbaik: ${bestPro.id}`, 'success');
    } else {
      els.geminiKeyStatus.textContent = '✓ Key aktif, siap digunakan.';
    }
    saveGeminiConfig();
  } catch (err) {
    els.geminiKeyStatus.className = 'key-status key-status--error';
    els.geminiKeyStatus.textContent = err.message || 'Gagal memverifikasi API Key.';
    toast(err.message || 'API Key Gemini tidak valid.', 'error');
  } finally {
    els.verifyGeminiKeyBtn.disabled = false;
    els.verifyGeminiKeyBtn.textContent = 'Cek Key';
  }
}

async function runGeminiTranscription() {
  const apiKey = els.geminiKeyInput.value.trim();
  if (!apiKey) {
    const helpDetails = els.geminiSettings.querySelector('.help-box');
    if (helpDetails) helpDetails.open = true;
    els.geminiKeyInput.focus();
    toast(
      'Tempel API Key Google Gemini (AIza...) dulu, atau ganti Mesin AI ke Whisper Lokal jika ingin tanpa key.',
      'error'
    );
    return;
  }

  const tier = els.geminiTierSelect.value;
  const customModelId = els.geminiCustomModelInput.value.trim();
  const languageHint = els.geminiLanguageSelect.value;
  const task = els.geminiTaskSelect.value;
  const enableDeepTracking = els.geminiDeepTrackCheck.checked;

  setProcessingState(
    true,
    'Menghubungkan ke Google Gemini AI…',
    'Menyiapkan audio & pelacak isi pintar…'
  );
  els.progressPct.textContent = 'AI';

  const controller = new AbortController();
  state.apiAbort = controller;

  try {
    const out = await transcribeAndTrackWithGemini({
      apiKey,
      tier,
      customModelId,
      file: state.audio.file,
      pcm16k: state.audio.pcm16k,
      duration: state.audio.duration,
      languageHint,
      task,
      enableDeepTracking,
      onStage: (s) => {
        els.progressStage.textContent = s;
      },
      onDetail: (d) => {
        els.progressDetail.textContent = d;
      },
      onNotice: (msg) => toast(msg),
      signal: controller.signal,
    });

    const elapsedSec = Math.round((Date.now() - state.progressStartedAt) / 1000);
    setProcessingState(false);

    applyTranscriptionResult({
      text: buildTxt(out.segments, false),
      segmentsOverride: out.segments,
      insights: out.insights,
      suggestedTitle: out.title,
      engine: `Gemini (${out.modelId})`,
      language: out.detectedLanguage || languageHint,
      preferTrackerView: enableDeepTracking,
    });

    toast(`Selesai ditranskrip & dilacak dengan ${out.modelId} (${formatTime(elapsedSec)})!`, 'success');
  } catch (err) {
    if (err.name === 'AbortError') return;
    setProcessingState(false);
    toast(err.message || 'Gagal memproses audio dengan Gemini.', 'error');
  } finally {
    state.apiAbort = null;
  }
}

async function enrichCurrentTranscriptWithGemini() {
  if (!state.transcript.segments.length) {
    toast('Belum ada transkrip untuk dianalisis.', 'error');
    return;
  }

  const apiKey = els.geminiKeyInput.value.trim();
  if (!apiKey) {
    els.engineSelect.value = 'gemini';
    syncEnginePanels();
    updatePrivacyBadge();
    const helpDetails = els.geminiSettings.querySelector('.help-box');
    if (helpDetails) helpDetails.open = true;
    els.geminiKeyInput.focus();
    toast('Masukkan API Key Google Gemini di panel kiri terlebih dahulu.', 'error');
    return;
  }

  els.enrichWithGeminiBtn.disabled = true;
  const origLabel = els.enrichWithGeminiBtn.textContent;
  els.enrichWithGeminiBtn.textContent = 'Menganalisis…';

  try {
    const out = await analyzeExistingTranscriptWithGemini({
      apiKey,
      tier: els.geminiTierSelect.value,
      customModelId: els.geminiCustomModelInput.value.trim(),
      segments: state.transcript.segments,
      duration: state.transcript.duration || state.audio.duration || 0,
      onNotice: (msg) => toast(msg),
    });

    state.transcript.insights = out.insights;
    if (
      out.title &&
      (!state.transcript.title ||
        state.transcript.title === 'Transkrip Baru' ||
        state.transcript.title.startsWith('Rekaman-'))
    ) {
      state.transcript.title = out.title;
      els.transcriptTitle.value = out.title;
    }

    renderWaveformChapters();
    renderTranscript();
    saveCurrentToHistory(false);
    toast(`Pelacakan isi selesai dengan ${out.modelId}!`, 'success');
  } catch (err) {
    toast(err.message || 'Gagal menganalisis transkrip dengan Gemini.', 'error');
  } finally {
    els.enrichWithGeminiBtn.disabled = false;
    els.enrichWithGeminiBtn.textContent = origLabel;
  }
}

async function handleAskGemini(rawQuestion) {
  const question = String(rawQuestion || '').trim();
  if (!question || state.isAskingQa) return;

  if (!state.transcript.segments.length && !state.transcript.paragraphText.trim()) {
    toast('Transkripsikan audio terlebih dahulu sebelum bertanya.', 'error');
    return;
  }

  const apiKey = els.geminiKeyInput.value.trim();
  if (!apiKey) {
    els.engineSelect.value = 'gemini';
    syncEnginePanels();
    updatePrivacyBadge();
    const helpDetails = els.geminiSettings.querySelector('.help-box');
    if (helpDetails) helpDetails.open = true;
    els.geminiKeyInput.focus();
    toast('Tempel API Key Google Gemini di panel kiri agar bisa tanya-jawab tentang audio.', 'error');
    return;
  }

  state.isAskingQa = true;
  els.qaSendBtn.disabled = true;
  els.qaSendBtn.textContent = '…';
  els.qaInput.value = '';

  if (!state.transcript.insights) {
    state.transcript.insights =
      buildLocalFallbackInsights(state.transcript.segments, state.transcript.duration) || {
        isAiGenerated: false,
        summary: '',
        tone: '',
        chapters: [],
        keyPoints: [],
        actionItems: [],
        keywords: [],
        qaHistory: [],
      };
  }
  if (!Array.isArray(state.transcript.insights.qaHistory)) {
    state.transcript.insights.qaHistory = [];
  }

  const pendingEntry = { question, answer: 'Sedang memeriksa isi transkrip…', pending: true };
  state.transcript.insights.qaHistory.push(pendingEntry);
  renderQaMessages();

  try {
    const res = await askGeminiAboutTranscript({
      apiKey,
      tier: els.geminiTierSelect.value,
      customModelId: els.geminiCustomModelInput.value.trim(),
      question,
      title: state.transcript.title,
      segments: state.transcript.segments,
      insights: state.transcript.insights,
      qaHistory: state.transcript.insights.qaHistory.slice(0, -1),
      onNotice: (m) => toast(m),
    });

    pendingEntry.answer = res.answer;
    pendingEntry.pending = false;
    pendingEntry.modelId = res.modelId;
    renderQaMessages();
    saveCurrentToHistory(false);
  } catch (err) {
    state.transcript.insights.qaHistory.pop();
    renderQaMessages();
    toast(err.message || 'Gagal meminta jawaban ke Gemini.', 'error');
  } finally {
    state.isAskingQa = false;
    els.qaSendBtn.disabled = false;
    els.qaSendBtn.textContent = 'Tanya';
  }
}

function setProcessingState(active, stage = '', detail = '') {
  state.isProcessing = active;
  els.transcribeBtn.disabled = active || !state.audio.file;
  els.cancelBtn.classList.toggle('hidden', !active);
  els.progressCard.classList.toggle('hidden', !active);
  els.streamPreview.classList.toggle('hidden', true);
  els.streamPreview.textContent = '';

  if (active) {
    els.progressStage.textContent = stage || 'Memproses…';
    els.progressDetail.textContent = detail || 'Mohon tunggu…';
    els.progressPct.textContent = '0%';
    els.progressBarFill.style.width = '0%';
    els.progressBarFill.classList.add('is-indeterminate');
    state.progressStartedAt = Date.now();
    els.progressElapsed.textContent = '00:00';
    clearInterval(state.progressTimer);
    state.progressTimer = setInterval(() => {
      els.progressElapsed.textContent = formatTime((Date.now() - state.progressStartedAt) / 1000);
    }, 500);
  } else {
    clearInterval(state.progressTimer);
    state.progressTimer = null;
    els.progressBarFill.classList.remove('is-indeterminate');
  }
}

function ensureWorker() {
  if (state.worker) return state.worker;

  const worker = new Worker('./worker.js', { type: 'module' });
  worker.onmessage = handleWorkerMessage;
  worker.onerror = (err) => {
    console.error('Worker error:', err);
    setProcessingState(false);
    toast(
      'Gagal memuat Whisper Worker. Pastikan Anda membuka web lewat http://localhost (jalankan.bat) dan terhubung ke internet.',
      'error'
    );
    state.worker?.terminate();
    state.worker = null;
  };
  state.worker = worker;
  return worker;
}

function runLocalWhisperTranscription() {
  setProcessingState(
    true,
    'Menyiapkan Whisper lokal…',
    'Memuat pustaka AI di latar belakang (Web Worker)'
  );

  const worker = ensureWorker();
  const audioCopy = state.audio.pcm16k.slice();

  worker.postMessage(
    {
      type: 'transcribe',
      audio: audioCopy,
      duration: state.audio.duration,
      modelId: els.modelSelect.value,
      device: els.deviceSelect.value,
      language: els.languageSelect.value,
      task: els.taskSelect.value,
    },
    [audioCopy.buffer]
  );
}

function handleWorkerMessage(e) {
  const msg = e.data || {};
  if (msg.type === 'stage') {
    els.progressStage.textContent = msg.stage;
    if (msg.indeterminate) {
      els.progressBarFill.classList.add('is-indeterminate');
      els.progressPct.textContent = '…';
      els.progressDetail.textContent = 'Sedang menganalisis suara…';
    }
  } else if (msg.type === 'download-progress') {
    els.progressBarFill.classList.remove('is-indeterminate');
    const pct = Math.round(msg.progress || 0);
    els.progressBarFill.style.width = `${pct}%`;
    els.progressPct.textContent = `${pct}%`;
    els.progressStage.textContent = 'Mengunduh otak AI (hanya 1 kali)…';
    els.progressDetail.textContent =
      msg.total > 0
        ? `Otak AI: ${formatBytes(msg.loaded)} / ${formatBytes(msg.total)} (bukan ukuran rekamanmu)`
        : 'Menyiapkan file otak AI…';
  } else if (msg.type === 'model-status') {
    els.progressDetail.textContent = msg.detail;
  } else if (msg.type === 'transcribe-progress') {
    els.progressBarFill.classList.remove('is-indeterminate');
    const pct = Math.round(msg.progress || 0);
    els.progressBarFill.style.width = `${pct}%`;
    els.progressPct.textContent = `${pct}%`;
    els.progressDetail.textContent = `Memproses ${formatTime(msg.currentTime)} / ${formatTime(msg.duration)}`;
  } else if (msg.type === 'stream') {
    if (msg.text) {
      els.streamPreview.classList.remove('hidden');
      els.streamPreview.textContent = msg.text;
      els.streamPreview.scrollTop = els.streamPreview.scrollHeight;
    }
  } else if (msg.type === 'notice') {
    toast(msg.message);
  } else if (msg.type === 'complete') {
    const elapsedSec = Math.round((Date.now() - state.progressStartedAt) / 1000);
    setProcessingState(false);
    applyTranscriptionResult({
      text: msg.result?.text || '',
      chunks: msg.result?.chunks || [],
      engine: `${els.modelSelect.value.split('/').pop()} (${(msg.device || 'wasm').toUpperCase()})`,
      language: els.languageSelect.value,
    });
    toast(`Transkripsi selesai dalam ${formatTime(elapsedSec)}!`, 'success');
  } else if (msg.type === 'error') {
    setProcessingState(false);
    toast(msg.message || 'Gagal melakukan transkripsi lokal.', 'error');
  }
}

async function runExternalApiTranscription() {
  const endpoint = els.apiEndpointInput.value.trim();
  const model = els.apiModelInput.value.trim();
  const apiKey = els.apiKeyInput.value.trim();
  const lang = els.apiLangSelect.value;

  if (!endpoint || !model || !apiKey) {
    toast('Lengkapi URL endpoint, model, dan API Key terlebih dahulu.', 'error');
    return;
  }

  if (state.audio.file.size > 25 * 1024 * 1024) {
    toast('Ukuran file melebihi batas umum 25 MB untuk API Groq/OpenAI.', 'error');
    return;
  }

  setProcessingState(true, 'Mengirim audio ke API…', `${model} · ${formatBytes(state.audio.file.size)}`);
  const controller = new AbortController();
  state.apiAbort = controller;

  try {
    const form = new FormData();
    form.append('file', state.audio.file, state.audio.file.name);
    form.append('model', model);
    form.append('response_format', 'verbose_json');
    if (lang) form.append('language', lang);
    form.append('timestamp_granularities[]', 'segment');

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
      signal: controller.signal,
    });

    if (!res.ok) {
      let errMsg = `HTTP ${res.status}`;
      try {
        const errBody = await res.json();
        errMsg = errBody?.error?.message || errMsg;
      } catch {}
      throw new Error(errMsg);
    }

    const data = await res.json();
    const elapsedSec = Math.round((Date.now() - state.progressStartedAt) / 1000);
    setProcessingState(false);

    applyTranscriptionResult({
      text: data.text || '',
      chunks: Array.isArray(data.segments) ? data.segments : [],
      engine: `API (${model})`,
      language: data.language || lang || 'auto',
    });
    toast(`Transkripsi API selesai dalam ${formatTime(elapsedSec)}!`, 'success');
  } catch (err) {
    if (err.name === 'AbortError') return;
    setProcessingState(false);
    toast(`Gagal memanggil API: ${err.message}`, 'error');
  } finally {
    state.apiAbort = null;
  }
}

function cancelTranscription() {
  if (state.apiAbort) {
    state.apiAbort.abort();
    state.apiAbort = null;
  }
  if (state.worker) {
    state.worker.terminate();
    state.worker = null;
  }
  setProcessingState(false);
  toast('Proses transkripsi dibatalkan.');
}

function applyTranscriptionResult({
  text,
  chunks,
  segmentsOverride = null,
  insights = null,
  suggestedTitle = '',
  engine,
  language,
  preferTrackerView = false,
}) {
  let segments = Array.isArray(segmentsOverride)
    ? segmentsOverride
    : normalizeSegments(chunks, state.audio.duration);

  if (!segments.length && text.trim()) {
    segments = [
      {
        id: `seg-${Date.now()}-0`,
        start: 0,
        end: Math.max(1, Number((state.audio.duration || 5).toFixed(2))),
        speaker: '',
        text: text.trim(),
      },
    ];
  }

  const totalDur = state.audio.duration || (segments.at(-1)?.end ?? 0);
  const currentTitle = els.transcriptTitle.value.trim();
  const isGenericTitle =
    !currentTitle ||
    currentTitle === 'Transkrip Baru' ||
    currentTitle.startsWith('Rekaman-') ||
    currentTitle === state.audio.file?.name?.replace(/\.[^/.]+$/, '');

  const finalTitle =
    suggestedTitle && isGenericTitle
      ? suggestedTitle
      : currentTitle || suggestedTitle || state.audio.file?.name || 'Transkrip Baru';

  els.transcriptTitle.value = finalTitle;
  state.speakerFilter = '';

  state.transcript = {
    id: `tr-${Date.now()}`,
    title: finalTitle,
    language,
    engine,
    duration: totalDur,
    createdAt: new Date().toISOString(),
    segments,
    insights: insights || buildLocalFallbackInsights(segments, totalDur),
    paragraphText: '',
    paragraphDirty: false,
    activeSegIndex: -1,
    activeChapterIndex: -1,
  };

  syncParagraphFromSegments();
  renderWaveformChapters();

  if (preferTrackerView && state.transcript.insights?.isAiGenerated) {
    state.view = 'tracker';
  }
  updateViewToggleUI();
  renderTranscript();
  saveCurrentToHistory(false);
}

// =========================================================
// Transcript & Audio Tracker Rendering, Editing & Search
// =========================================================
function hasTranscriptContent() {
  return (
    state.transcript.segments.length > 0 ||
    state.transcript.paragraphText.trim().length > 0
  );
}

function syncParagraphFromSegments() {
  state.transcript.paragraphText = buildTxt(state.transcript.segments, false);
  els.paragraphEditor.value = state.transcript.paragraphText;
}

function updateViewToggleUI() {
  els.viewTrackerBtn.classList.toggle('is-active', state.view === 'tracker');
  els.viewSegmentsBtn.classList.toggle('is-active', state.view === 'segments');
  els.viewParagraphBtn.classList.toggle('is-active', state.view === 'paragraph');
}

function switchView(view) {
  state.view = view;
  updateViewToggleUI();

  if (view === 'paragraph' && !state.transcript.paragraphDirty) {
    syncParagraphFromSegments();
  }
  renderTranscript();
}

function renderWaveformChapters() {
  const chapters = state.transcript.insights?.chapters || [];
  const totalDur = state.audio.duration || state.transcript.duration || 0;

  if (!state.audio.url || chapters.length < 1 || totalDur <= 0) {
    els.waveformChapterWrap.classList.add('hidden');
    els.waveformChapterBar.innerHTML = '';
    els.activeChapterNow.textContent = '';
    return;
  }

  els.waveformChapterBar.innerHTML = '';
  chapters.forEach((ch, idx) => {
    const spanDur = Math.max(0.5, (ch.end || totalDur) - ch.start);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chapter-strip__seg';
    btn.dataset.index = String(idx);
    btn.style.flexGrow = String(Math.max(1, Math.round((spanDur / totalDur) * 100)));
    btn.title = `${formatTime(ch.start)} – ${formatTime(ch.end)} · ${ch.title}`;
    btn.setAttribute('aria-label', `Bab ${idx + 1}: ${ch.title}`);
    btn.addEventListener('click', () => seekTo(ch.start, true));
    els.waveformChapterBar.appendChild(btn);
  });

  els.waveformChapterWrap.classList.remove('hidden');
  highlightActiveChapter();
}

function renderTranscript() {
  updateViewToggleUI();
  const hasContent = hasTranscriptContent();
  const hasAiTracker = Boolean(state.transcript.insights?.isAiGenerated);
  els.trackerReadyDot.classList.toggle('hidden', !hasAiTracker);

  els.emptyState.classList.toggle('hidden', hasContent);
  els.trackerView.classList.toggle('hidden', !hasContent || state.view !== 'tracker');
  els.speakerFilterBar.classList.toggle(
    'hidden',
    !hasContent || state.view !== 'segments'
  );
  els.segmentsList.classList.toggle('hidden', !hasContent || state.view !== 'segments');
  els.paragraphView.classList.toggle('hidden', !hasContent || state.view !== 'paragraph');
  els.addSegmentBtn.classList.toggle('hidden', state.view !== 'segments' || !hasContent);

  if (hasContent && state.view === 'tracker') {
    els.searchCount.classList.add('hidden');
    renderTrackerView();
  } else if (hasContent && state.view === 'segments') {
    renderSpeakerFilterBar();
    renderSegments();
  } else if (hasContent && state.view === 'paragraph') {
    els.paragraphEditor.value = state.transcript.paragraphText;
    updateParagraphSearchCount();
  } else {
    els.searchCount.classList.add('hidden');
  }

  updateStats();
  updateToolbarButtons();
}

function renderTrackerView() {
  if (!state.transcript.insights && state.transcript.segments.length) {
    state.transcript.insights = buildLocalFallbackInsights(
      state.transcript.segments,
      state.transcript.duration || state.audio.duration
    );
  }

  const ins = state.transcript.insights || {
    isAiGenerated: false,
    summary: '',
    tone: '',
    chapters: [],
    keyPoints: [],
    actionItems: [],
    keywords: [],
    qaHistory: [],
  };

  // Show upgrade banner if transcript wasn't analyzed by Gemini yet
  els.trackerUpgradeBanner.classList.toggle('hidden', Boolean(ins.isAiGenerated));
  els.trackerSourceBadge.textContent = ins.isAiGenerated ? 'Gemini AI' : 'Pelacak Lokal';
  els.trackerSourceBadge.classList.toggle('mini-pill--gpu', Boolean(ins.isAiGenerated));

  if (ins.tone) {
    els.trackerToneBadge.textContent = ins.tone;
    els.trackerToneBadge.classList.remove('hidden');
  } else {
    els.trackerToneBadge.classList.add('hidden');
  }

  if (ins.summary) {
    els.trackerSummaryText.textContent = ins.summary;
    els.copySummaryBtn.classList.remove('hidden');
  } else {
    const previewWords = buildTxt(state.transcript.segments, false).slice(0, 260);
    els.trackerSummaryText.textContent = previewWords
      ? `Cuplikan awal: "${previewWords}${previewWords.length >= 260 ? '…' : ''}"`
      : 'Belum ada ringkasan AI. Klik "Analisis dengan Gemini" di atas untuk membuat ringkasan otomatis.';
    els.copySummaryBtn.classList.add('hidden');
  }

  // Chapters
  els.trackerChaptersList.innerHTML = '';
  if (ins.chapters?.length) {
    ins.chapters.forEach((ch, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chapter-card';
      btn.dataset.index = String(idx);
      if (idx === state.transcript.activeChapterIndex) btn.classList.add('is-active');

      const top = document.createElement('div');
      top.className = 'chapter-card__top';

      const title = document.createElement('span');
      title.className = 'chapter-card__title';
      title.textContent = ch.title;

      const time = document.createElement('span');
      time.className = 'chapter-card__time';
      time.textContent = `${formatTime(ch.start)} – ${formatTime(ch.end)}`;

      top.append(title, time);
      btn.appendChild(top);

      if (ch.summary) {
        const desc = document.createElement('p');
        desc.className = 'chapter-card__desc';
        desc.textContent = ch.summary;
        btn.appendChild(desc);
      }

      btn.addEventListener('click', () => {
        if (state.audio.url) {
          seekTo(ch.start, true);
        } else {
          switchView('segments');
        }
      });
      els.trackerChaptersList.appendChild(btn);
    });
  } else {
    els.trackerChaptersList.innerHTML =
      '<p class="tracker-empty-note">Belum ada pembagian bab waktu.</p>';
  }

  // Key Points
  els.trackerKeyPointsList.innerHTML = '';
  if (ins.keyPoints?.length) {
    ins.keyPoints.forEach((kp) => {
      const row = document.createElement('div');
      row.className = 'keypoint-row';

      const ts = document.createElement('button');
      ts.type = 'button';
      ts.className = 'ts-btn';
      ts.textContent = formatTime(kp.time);
      ts.title = `Putar detik ${formatTime(kp.time)}`;
      ts.addEventListener('click', () => {
        if (state.audio.url) seekTo(kp.time, true);
        else toast('Muat file audio untuk memutar detik ini.');
      });

      const txt = document.createElement('span');
      txt.textContent = kp.text;

      row.append(ts, txt);
      els.trackerKeyPointsList.appendChild(row);
    });
  } else {
    els.trackerKeyPointsList.innerHTML =
      '<p class="tracker-empty-note">Gunakan Google Gemini AI untuk mengekstrak poin-poin penting beserta detiknya.</p>';
  }

  // Action Items
  els.trackerActionsList.innerHTML = '';
  if (ins.actionItems?.length) {
    els.trackerActionsCard.classList.remove('hidden');
    ins.actionItems.forEach((act) => {
      const row = document.createElement('label');
      row.className = `action-row${act.done ? ' is-done' : ''}`;

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = Boolean(act.done);
      cb.addEventListener('change', () => {
        act.done = cb.checked;
        row.classList.toggle('is-done', act.done);
        saveCurrentToHistory(false);
      });

      const body = document.createElement('div');
      body.className = 'action-row__body';
      if (act.assignee) {
        const who = document.createElement('span');
        who.className = 'assignee-tag';
        who.textContent = act.assignee;
        body.appendChild(who);
      }
      const span = document.createElement('span');
      span.className = 'action-row__text';
      span.textContent = act.text;
      body.appendChild(span);

      const ts = document.createElement('button');
      ts.type = 'button';
      ts.className = 'ts-btn';
      ts.textContent = formatTime(act.time);
      ts.addEventListener('click', (e) => {
        e.preventDefault();
        if (state.audio.url) seekTo(act.time, true);
        else toast('Muat file audio untuk memutar detik ini.');
      });

      row.append(cb, body, ts);
      els.trackerActionsList.appendChild(row);
    });
  } else {
    els.trackerActionsCard.classList.add('hidden');
  }

  // Speakers Breakdown
  els.trackerSpeakersList.innerHTML = '';
  const speakers = computeSpeakerBreakdown(state.transcript.segments);
  if (speakers.length) {
    speakers.forEach((sp) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'speaker-bar-btn';
      btn.title = `Klik untuk menampilkan ucapan ${sp.speaker} saja`;

      const top = document.createElement('div');
      top.className = 'speaker-bar-btn__top';

      const name = document.createElement('span');
      name.className = 'speaker-bar-btn__name';
      name.textContent = sp.speaker;

      const meta = document.createElement('span');
      meta.className = 'speaker-bar-btn__meta';
      meta.textContent = `${sp.pct}% · ${formatTime(sp.duration)} · ${sp.count} segmen`;

      top.append(name, meta);

      const track = document.createElement('div');
      track.className = 'speaker-bar-track';
      const fill = document.createElement('div');
      fill.className = 'speaker-bar-fill';
      fill.style.width = `${Math.max(4, sp.pct)}%`;
      track.appendChild(fill);

      btn.append(top, track);
      btn.addEventListener('click', () => {
        state.speakerFilter = sp.speaker;
        switchView('segments');
        toast(`Menampilkan ucapan: ${sp.speaker}`);
      });
      els.trackerSpeakersList.appendChild(btn);
    });
  } else {
    els.trackerSpeakersList.innerHTML =
      '<p class="tracker-empty-note">Belum ada label pembicara. Gemini mendeteksi pembicara otomatis, atau klik "+ Pembicara" di tab Segmen.</p>';
  }

  // Keywords
  els.trackerKeywordsList.innerHTML = '';
  if (ins.keywords?.length) {
    ins.keywords.forEach((kw) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'keyword-chip';
      chip.textContent = kw;
      chip.addEventListener('click', () => {
        state.speakerFilter = '';
        state.searchQuery = kw;
        els.searchInput.value = kw;
        switchView('segments');
      });
      els.trackerKeywordsList.appendChild(chip);
    });
  } else {
    els.trackerKeywordsList.innerHTML =
      '<p class="tracker-empty-note">Belum ada kata kunci terdeteksi.</p>';
  }

  renderQaMessages();
}

function formatQaAnswerHtml(answerText) {
  const safe = escapeHtml(answerText);
  // Turn [MM:SS] or [HH:MM:SS] into clickable timestamp jump buttons
  return safe.replace(/\[(\d{1,2}:\d{2}(?::\d{2})?)\]/g, (_, timeLabel) => {
    const secs = parseFlexibleTimestamp(timeLabel, NaN);
    if (!Number.isFinite(secs)) return `[${timeLabel}]`;
    return `<button type="button" class="inline-ts" data-seek="${secs}" title="Putar detik ${timeLabel}">${timeLabel}</button>`;
  });
}

function renderQaMessages() {
  const history = state.transcript.insights?.qaHistory || [];
  els.qaMessages.innerHTML = '';
  els.qaMessages.classList.toggle('hidden', history.length === 0);
  els.clearQaBtn.classList.toggle('hidden', history.length === 0);

  if (!history.length) return;

  history.forEach((turn) => {
    const wrap = document.createElement('div');
    wrap.className = 'qa-turn';

    const qEl = document.createElement('div');
    qEl.className = 'qa-q';
    qEl.textContent = turn.question;

    const aEl = document.createElement('div');
    aEl.className = 'qa-a';
    aEl.innerHTML = formatQaAnswerHtml(turn.answer);
    aEl.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-seek]');
      if (!btn) return;
      const secs = Number(btn.dataset.seek);
      if (state.audio.url && Number.isFinite(secs)) {
        seekTo(secs, true);
      } else {
        toast('Muat file audio untuk melompat ke detik tersebut.');
      }
    });

    wrap.append(qEl, aEl);
    els.qaMessages.appendChild(wrap);
  });

  els.qaMessages.scrollTop = els.qaMessages.scrollHeight;
}

function renderSpeakerFilterBar() {
  const speakers = computeSpeakerBreakdown(state.transcript.segments);
  if (speakers.length < 2 && !state.speakerFilter) {
    els.speakerFilterBar.classList.add('hidden');
    els.speakerFilterBar.innerHTML = '';
    return;
  }

  els.speakerFilterBar.classList.remove('hidden');
  els.speakerFilterBar.innerHTML = '';

  const label = document.createElement('span');
  label.className = 'speaker-filter-label';
  label.textContent = 'Filter Pembicara:';
  els.speakerFilterBar.appendChild(label);

  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = `filter-pill${!state.speakerFilter ? ' is-active' : ''}`;
  allBtn.textContent = `Semua (${state.transcript.segments.length})`;
  allBtn.addEventListener('click', () => {
    state.speakerFilter = '';
    renderSpeakerFilterBar();
    renderSegments();
  });
  els.speakerFilterBar.appendChild(allBtn);

  speakers.forEach((sp) => {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = `filter-pill${state.speakerFilter === sp.speaker ? ' is-active' : ''}`;
    pill.textContent = `${sp.speaker} (${sp.count})`;
    pill.addEventListener('click', () => {
      state.speakerFilter = state.speakerFilter === sp.speaker ? '' : sp.speaker;
      renderSpeakerFilterBar();
      renderSegments();
    });
    els.speakerFilterBar.appendChild(pill);
  });
}

function renderSegments() {
  const query = state.searchQuery.trim();
  let totalMatches = 0;
  els.segmentsList.innerHTML = '';

  const frag = document.createDocumentFragment();

  state.transcript.segments.forEach((seg, idx) => {
    if (state.speakerFilter && seg.speaker !== state.speakerFilter) {
      return;
    }

    const row = document.createElement('div');
    row.className = 'seg-item';
    row.dataset.index = String(idx);
    if (idx === state.transcript.activeSegIndex) {
      row.classList.add('is-active');
    }

    // Meta column (timestamp + speaker)
    const meta = document.createElement('div');
    meta.className = 'seg-item__meta';

    const tsBtn = document.createElement('button');
    tsBtn.type = 'button';
    tsBtn.className = 'ts-btn';
    const startLabel = formatTime(seg.start);
    const endLabel = formatTime(seg.end);
    tsBtn.title = `Lompat ke ${startLabel} (durasi segmen ${startLabel} – ${endLabel})`;
    tsBtn.textContent = seg.end > seg.start ? `${startLabel} – ${endLabel}` : startLabel;
    tsBtn.addEventListener('click', () => {
      if (state.audio.url) {
        seekTo(seg.start, true);
      } else {
        toast('Tidak ada audio yang dimuat untuk diputar.');
      }
    });

    const speakerBtn = document.createElement('button');
    speakerBtn.type = 'button';
    speakerBtn.className = 'speaker-tag';
    speakerBtn.textContent = seg.speaker || '+ Pembicara';
    speakerBtn.title = 'Klik untuk menambah atau mengubah label pembicara';
    speakerBtn.addEventListener('click', () => editSpeakerInline(speakerBtn, idx));

    meta.append(tsBtn, speakerBtn);

    // Editable text column
    const textEl = document.createElement('p');
    textEl.className = 'seg-item__text';
    textEl.contentEditable = 'true';
    textEl.spellcheck = true;
    textEl.setAttribute('aria-label', `Teks segmen ${idx + 1}`);

    const highlighted = highlightText(seg.text, query);
    totalMatches += highlighted.count;
    textEl.innerHTML = highlighted.html;

    textEl.addEventListener('focus', () => {
      textEl.textContent = seg.text;
    });

    textEl.addEventListener('blur', () => {
      const updated = textEl.textContent.replace(/\r?\n/g, ' ').trim();
      if (updated !== seg.text) {
        state.transcript.segments[idx].text = updated;
        state.transcript.paragraphDirty = false;
        syncParagraphFromSegments();
        markUnsaved();
        updateStats();
      }
      if (state.searchQuery.trim()) {
        textEl.innerHTML = highlightText(state.transcript.segments[idx].text, state.searchQuery).html;
        updateSearchCountFromDom();
      }
    });

    // Actions column
    const actions = document.createElement('div');
    actions.className = 'seg-item__actions';

    if (idx < state.transcript.segments.length - 1) {
      const mergeBtn = document.createElement('button');
      mergeBtn.type = 'button';
      mergeBtn.className = 'icon-btn icon-btn--xs';
      mergeBtn.title = 'Gabung dengan segmen berikutnya';
      mergeBtn.setAttribute('aria-label', 'Gabung segmen');
      mergeBtn.innerHTML =
        '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/></svg>';
      mergeBtn.addEventListener('click', () => mergeWithNextSegment(idx));
      actions.appendChild(mergeBtn);
    }

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'icon-btn icon-btn--xs';
    delBtn.title = 'Hapus segmen';
    delBtn.setAttribute('aria-label', 'Hapus segmen');
    delBtn.innerHTML =
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
    delBtn.addEventListener('click', () => deleteSegment(idx));
    actions.appendChild(delBtn);

    row.append(meta, textEl, actions);
    frag.appendChild(row);
  });

  els.segmentsList.appendChild(frag);

  if (query) {
    els.searchCount.textContent = String(totalMatches);
    els.searchCount.classList.remove('hidden');
  } else {
    els.searchCount.classList.add('hidden');
  }
}

function editSpeakerInline(btn, idx) {
  const current = state.transcript.segments[idx].speaker || '';
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'input';
  input.style.height = '24px';
  input.style.fontSize = '11.5px';
  input.style.padding = '0 6px';
  input.value = current;
  input.placeholder = 'Pembicara 1';

  let settled = false;
  const commit = () => {
    if (settled) return;
    settled = true;
    state.transcript.segments[idx].speaker = input.value.trim();
    markUnsaved();
    renderSegments();
  };

  const cancel = () => {
    if (settled) return;
    settled = true;
    renderSegments();
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
    }
  });
  input.addEventListener('blur', commit);

  btn.replaceWith(input);
  input.focus();
  input.select();
}

function mergeWithNextSegment(idx) {
  const current = state.transcript.segments[idx];
  const next = state.transcript.segments[idx + 1];
  if (!current || !next) return;
  current.text = `${current.text} ${next.text}`.trim();
  current.end = Math.max(current.end, next.end);
  state.transcript.segments.splice(idx + 1, 1);
  state.transcript.paragraphDirty = false;
  syncParagraphFromSegments();
  markUnsaved();
  renderTranscript();
}

function deleteSegment(idx) {
  state.transcript.segments.splice(idx, 1);
  state.transcript.paragraphDirty = false;
  syncParagraphFromSegments();
  markUnsaved();
  renderTranscript();
}

function addManualSegment() {
  const lastEnd = state.transcript.segments.at(-1)?.end ?? 0;
  state.transcript.segments.push({
    id: `seg-${Date.now()}-manual`,
    start: Number(lastEnd.toFixed(2)),
    end: Number((lastEnd + 5).toFixed(2)),
    speaker: '',
    text: 'Teks baru…',
  });
  state.transcript.paragraphDirty = false;
  syncParagraphFromSegments();
  markUnsaved();
  renderTranscript();
  const lastEl = els.segmentsList.lastElementChild?.querySelector('.seg-item__text');
  if (lastEl) lastEl.focus();
}

function updateSearchCountFromDom() {
  const q = state.searchQuery.trim();
  if (!q) {
    els.searchCount.classList.add('hidden');
    return;
  }
  const marks = els.segmentsList.querySelectorAll('mark').length;
  els.searchCount.textContent = String(marks);
  els.searchCount.classList.remove('hidden');
}

function updateParagraphSearchCount() {
  const q = state.searchQuery.trim();
  if (!q) {
    els.searchCount.classList.add('hidden');
    return;
  }
  const count = highlightText(state.transcript.paragraphText, q).count;
  els.searchCount.textContent = String(count);
  els.searchCount.classList.remove('hidden');
}

function resetTranscript() {
  state.speakerFilter = '';
  state.transcript = {
    id: null,
    title: 'Transkrip Baru',
    language: els.languageSelect.value,
    engine: '',
    duration: state.audio.duration || 0,
    createdAt: null,
    segments: [],
    insights: null,
    paragraphText: '',
    paragraphDirty: false,
    activeSegIndex: -1,
    activeChapterIndex: -1,
  };
  els.transcriptTitle.value = 'Transkrip Baru';
  els.paragraphEditor.value = '';
  els.saveState.textContent = '';
  renderWaveformChapters();
  renderTranscript();
}

function updateStats() {
  const text =
    state.view === 'paragraph' || state.transcript.paragraphDirty
      ? state.transcript.paragraphText
      : buildTxt(state.transcript.segments, false);
  const stats = computeStats(text, state.transcript.segments.length);
  els.statWords.textContent = stats.words.toLocaleString('id-ID');
  els.statChars.textContent = stats.chars.toLocaleString('id-ID');
  els.statSegments.textContent = stats.segments.toLocaleString('id-ID');
  const audioDur = state.audio.duration || state.transcript.duration || 0;
  els.statReadTime.textContent =
    audioDur > 0
      ? `Audio ${formatTime(audioDur)} · ${stats.readLabel}`
      : stats.readLabel;
}

function updateToolbarButtons() {
  const enabled = hasTranscriptContent();
  els.copyBtn.disabled = !enabled;
  els.exportDocxBtn.disabled = !enabled;
  els.exportToggleBtn.disabled = !enabled;
  els.clearTranscriptBtn.disabled = !enabled;
  els.saveHistoryBtn.disabled = !enabled;
}

function markUnsaved() {
  if (hasTranscriptContent()) {
    els.saveState.textContent = 'Belum disimpan';
  }
}

// =========================================================
// Copy & Export
// =========================================================
function closeExportMenu() {
  els.exportMenu.classList.add('hidden');
  els.exportToggleBtn.setAttribute('aria-expanded', 'false');
}

function getExportPlainText(includeTimestamps = false) {
  if (!includeTimestamps && state.transcript.paragraphDirty) {
    return state.transcript.paragraphText.trim();
  }
  return buildTxt(
    state.transcript.segments,
    includeTimestamps,
    state.transcript.paragraphText
  );
}

async function copyTranscript(includeTimestamps) {
  const text = getExportPlainText(includeTimestamps);
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    toast(
      includeTimestamps
        ? 'Teks beserta timestamp disalin ke clipboard!'
        : 'Teks transkrip disalin ke clipboard!',
      'success'
    );
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    toast('Teks disalin ke clipboard!', 'success');
  }
}

function handleExport(kind) {
  if (!hasTranscriptContent()) return;
  const slug = slugifyFilename(state.transcript.title);

  switch (kind) {
    case 'docx': {
      const docxBlob = buildTranscriptDocxBlob(
        state.transcript,
        state.transcript.segments,
        state.transcript.insights
      );
      triggerDownload(
        docxBlob,
        `${slug}-tabel.docx`,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      toast(`Mengunduh Word Tabel (${slug}-tabel.docx)`, 'success');
      break;
    }
    case 'copy-ts':
      copyTranscript(true);
      break;
    case 'report':
      triggerDownload(
        buildTrackingReport(
          state.transcript,
          state.transcript.segments,
          state.transcript.insights
        ),
        `${slug}-laporan.md`,
        'text/markdown;charset=utf-8'
      );
      toast(`Mengunduh ${slug}-laporan.md`);
      break;
    case 'txt':
      triggerDownload(getExportPlainText(false), `${slug}.txt`, 'text/plain;charset=utf-8');
      toast(`Mengunduh ${slug}.txt`);
      break;
    case 'txt-ts':
      triggerDownload(getExportPlainText(true), `${slug}-timestamp.txt`, 'text/plain;charset=utf-8');
      toast(`Mengunduh ${slug}-timestamp.txt`);
      break;
    case 'srt':
      triggerDownload(
        buildSrt(state.transcript.segments, state.transcript.duration),
        `${slug}.srt`,
        'application/x-subrip;charset=utf-8'
      );
      toast(`Mengunduh ${slug}.srt`);
      break;
    case 'vtt':
      triggerDownload(
        buildVtt(state.transcript.segments, state.transcript.duration),
        `${slug}.vtt`,
        'text/vtt;charset=utf-8'
      );
      toast(`Mengunduh ${slug}.vtt`);
      break;
    case 'json':
      triggerDownload(
        buildJson(state.transcript, state.transcript.segments),
        `${slug}.json`,
        'application/json;charset=utf-8'
      );
      toast(`Mengunduh ${slug}.json`);
      break;
  }
}

// =========================================================
// History Persistence (localStorage)
// =========================================================
function loadHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.history);
    const parsed = raw ? JSON.parse(raw) : [];
    state.history = Array.isArray(parsed) ? parsed : [];
  } catch {
    state.history = [];
  }
  updateHistoryBadge();
}

function persistHistory() {
  try {
    localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(state.history.slice(0, 30)));
  } catch {
    toast('Penyimpanan lokal penuh. Hapus beberapa riwayat lama.', 'error');
  }
  updateHistoryBadge();
}

function updateHistoryBadge() {
  const count = state.history.length;
  els.historyCount.textContent = String(count);
  els.historyCount.classList.toggle('hidden', count === 0);
}

function saveCurrentToHistory(showToast = true) {
  if (!hasTranscriptContent()) return;

  const id = state.transcript.id || `tr-${Date.now()}`;
  state.transcript.id = id;
  if (!state.transcript.createdAt) state.transcript.createdAt = new Date().toISOString();

  const snapshot = {
    id,
    title: els.transcriptTitle.value.trim() || state.transcript.title || 'Transkrip Baru',
    language: state.transcript.language,
    engine: state.transcript.engine,
    duration: state.transcript.duration || state.audio.duration || 0,
    createdAt: state.transcript.createdAt,
    updatedAt: new Date().toISOString(),
    segments: state.transcript.segments.map((s) => ({ ...s })),
    insights: state.transcript.insights
      ? JSON.parse(JSON.stringify(state.transcript.insights))
      : null,
    paragraphText: state.transcript.paragraphText,
    paragraphDirty: state.transcript.paragraphDirty,
  };

  const existingIdx = state.history.findIndex((item) => item.id === id);
  if (existingIdx >= 0) {
    state.history.splice(existingIdx, 1);
  }
  state.history.unshift(snapshot);
  state.history = state.history.slice(0, 30);
  persistHistory();
  els.saveState.textContent = 'Tersimpan';

  if (showToast) toast('Transkrip disimpan ke riwayat.', 'success');
}

function openHistoryDrawer() {
  renderHistory();
  els.historyBackdrop.classList.remove('hidden');
  els.historyDrawer.classList.remove('hidden');
}

function closeHistoryDrawer() {
  els.historyBackdrop.classList.add('hidden');
  els.historyDrawer.classList.add('hidden');
}

function renderHistory() {
  els.historyList.innerHTML = '';
  if (!state.history.length) {
    const empty = document.createElement('p');
    empty.className = 'history-empty';
    empty.textContent = 'Belum ada transkrip tersimpan. Hasil transkripsi Anda akan muncul otomatis di sini.';
    els.historyList.appendChild(empty);
    return;
  }

  state.history.forEach((item) => {
    const card = document.createElement('article');
    card.className = 'history-card';

    const top = document.createElement('div');
    top.className = 'history-card__top';

    const title = document.createElement('h3');
    title.className = 'history-card__title';
    title.textContent = item.title || 'Transkrip';

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'icon-btn icon-btn--xs';
    delBtn.title = 'Hapus dari riwayat';
    delBtn.setAttribute('aria-label', 'Hapus riwayat');
    delBtn.innerHTML =
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.history = state.history.filter((h) => h.id !== item.id);
      persistHistory();
      renderHistory();
    });

    top.append(title, delBtn);

    const previewText = item.paragraphDirty
      ? item.paragraphText
      : buildTxt(item.segments || [], false, item.paragraphText || '');
    const stats = computeStats(previewText, item.segments?.length || 0);

    const meta = document.createElement('p');
    meta.className = 'history-card__meta mono';
    meta.textContent = `${formatRelativeDate(item.updatedAt || item.createdAt)} · ${stats.words} kata${item.duration ? ` · ${formatTime(item.duration)}` : ''}`;

    const preview = document.createElement('p');
    preview.className = 'history-card__preview';
    preview.textContent = previewText || '(Kosong)';

    card.append(top, meta, preview);

    card.addEventListener('click', () => {
      state.speakerFilter = '';
      state.transcript = {
        id: item.id,
        title: item.title || 'Transkrip',
        language: item.language || 'auto',
        engine: item.engine || '',
        duration: item.duration || 0,
        createdAt: item.createdAt,
        segments: (item.segments || []).map((s) => ({ ...s })),
        insights: item.insights ? JSON.parse(JSON.stringify(item.insights)) : null,
        paragraphText: item.paragraphText || '',
        paragraphDirty: Boolean(item.paragraphDirty),
        activeSegIndex: -1,
        activeChapterIndex: -1,
      };
      els.transcriptTitle.value = state.transcript.title;
      els.saveState.textContent = 'Dari riwayat';
      if (!state.transcript.paragraphDirty) syncParagraphFromSegments();
      if (state.transcript.insights?.isAiGenerated) {
        state.view = 'tracker';
        updateViewToggleUI();
      }
      renderWaveformChapters();
      renderTranscript();
      closeHistoryDrawer();
      toast('Transkrip dimuat dari riwayat.');
    });

    els.historyList.appendChild(card);
  });
}

// =========================================================
// External API Config Persistence
// =========================================================
function loadApiConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.apiConfig);
    if (!raw) return;
    const cfg = JSON.parse(raw);
    if (cfg.preset) els.apiPresetSelect.value = cfg.preset;
    if (cfg.endpoint) els.apiEndpointInput.value = cfg.endpoint;
    if (cfg.model) els.apiModelInput.value = cfg.model;
    if (typeof cfg.lang === 'string') els.apiLangSelect.value = cfg.lang;
    if (typeof cfg.key === 'string') els.apiKeyInput.value = cfg.key;
  } catch {}
}

function saveApiConfig() {
  try {
    localStorage.setItem(
      STORAGE_KEYS.apiConfig,
      JSON.stringify({
        preset: els.apiPresetSelect.value,
        endpoint: els.apiEndpointInput.value.trim(),
        model: els.apiModelInput.value.trim(),
        lang: els.apiLangSelect.value,
        key: els.apiKeyInput.value.trim(),
      })
    );
  } catch {}
}

function loadGeminiConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.geminiConfig);
    if (!raw) return;
    const cfg = JSON.parse(raw);
    if (cfg.engine && ['gemini', 'local', 'api'].includes(cfg.engine)) {
      els.engineSelect.value = cfg.engine;
    }
    if (cfg.tier && ['flagship', 'fast', 'custom'].includes(cfg.tier)) {
      els.geminiTierSelect.value = cfg.tier;
    }
    if (cfg.customModel) els.geminiCustomModelInput.value = cfg.customModel;
    if (cfg.lang) els.geminiLanguageSelect.value = cfg.lang;
    if (cfg.task) els.geminiTaskSelect.value = cfg.task;
    if (typeof cfg.deepTrack === 'boolean') els.geminiDeepTrackCheck.checked = cfg.deepTrack;
    if (typeof cfg.key === 'string') els.geminiKeyInput.value = cfg.key;
  } catch {}
}

function saveGeminiConfig() {
  try {
    localStorage.setItem(
      STORAGE_KEYS.geminiConfig,
      JSON.stringify({
        engine: els.engineSelect.value,
        tier: els.geminiTierSelect.value,
        customModel: els.geminiCustomModelInput.value.trim(),
        lang: els.geminiLanguageSelect.value,
        task: els.geminiTaskSelect.value,
        deepTrack: els.geminiDeepTrackCheck.checked,
        key: els.geminiKeyInput.value.trim(),
      })
    );
  } catch {}
}

async function checkPublicOnlineStatus() {
  const host = window.location.hostname;
  const isLocal =
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.startsWith('192.168.') ||
    host.startsWith('10.');

  if (!isLocal && window.location.protocol.startsWith('http')) {
    const publicUrl = window.location.origin + window.location.pathname;
    els.publicUrlInput.value = publicUrl;
    els.livePublicUrlBox.classList.remove('hidden');
    els.onlineDot.classList.remove('hidden');
    return;
  }

  try {
    const res = await fetch('./__public_url.json', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (data?.url && data.url.startsWith('https://')) {
        els.publicUrlInput.value = data.url;
        els.livePublicUrlBox.classList.remove('hidden');
        els.onlineDot.classList.remove('hidden');
        return;
      }
    }
  } catch {}

  els.livePublicUrlBox.classList.add('hidden');
  els.onlineDot.classList.add('hidden');
}

// =========================================================
// Toast Notifications
// =========================================================
function toast(message, variant = 'default') {
  const el = document.createElement('div');
  el.className = `toast${variant !== 'default' ? ` toast--${variant}` : ''}`;
  el.textContent = message;
  els.toastWrap.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 3200);
}

init();
