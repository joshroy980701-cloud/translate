const STORAGE_RECORDS = "oshi_records_v3";
const STORAGE_PREFS = "oshi_prefs_v3";
const MAX_CACHE_ENTRIES = 300;
const MAX_RECORDS = 120;

const defaultPrefs = {
  srcLang: "ja",
  tgtLang: "zh",
  engineMode: "fast", // 預設極速神經，避免 3.5s 逾時卡頓
  showOrig: true,
  autoSpeak: false,
  fontSize: 1,
  glossary: "推し=我推\nスパチャ=SC超級留言\nてぇてぇ=尊死\n草=笑死",
  sttEndpoint: "",
  sttModel: "whisper-1",
  sttKey: "",
  llmEndpoint: "",
  llmModel: "",
  llmKey: "",
  ocrKey: ""
};

function safeReadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

let prefs = { ...defaultPrefs, ...safeReadJson(STORAGE_PREFS, {}) };
// 相容舊版 "ai" 設定值
if (prefs.engineMode === "ai") prefs.engineMode = "hybrid";

let records = safeReadJson(STORAGE_RECORDS, null) || [
  {
    id: "seed-1",
    type: "同步口譯",
    title: "無標題 2026/12/16 15:49",
    date: "2026-12-16",
    orig: "今日も配信来てくれてありがとう！マジで助かる！",
    zh: "今天也謝謝大家來看直播！真的幫大忙了！"
  },
  {
    id: "seed-2",
    type: "同步口譯",
    title: "動畫中變成植物的說法討論",
    date: "2026-12-16",
    orig: "アニメで植物になる表現についての議論",
    zh: "關於動畫中變成植物的表達方式討論"
  },
  {
    id: "seed-3",
    type: "對話翻譯",
    title: "無標題 2026/12/16 15:31",
    date: "2026-12-16",
    orig: "次のコラボ配信は来週の金曜日です",
    zh: "下次的聯動直播是在下週五"
  }
];

// 統一邊框化 SVG 線條圖示庫（零 Emoji）
const ICON_PATHS = {
  cpu: `<rect x="6" y="6" width="12" height="12" rx="2.5"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>`,
  bolt: `<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/>`,
  sparkles: `<path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z"/>`,
  mic: `<rect x="9" y="3" width="6" height="10" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>`,
  stop: `<rect x="6" y="6" width="12" height="12" rx="2"/>`,
  pin: `<path d="M9 4h6l-1 5 3 3v2H7v-2l3-3-1-5z"/><path d="M12 14v6"/>`,
  send: `<path d="M4 12h14M13 6l6 6-6 6"/>`,
  speaker: `<path d="M5 9v6h4l5 4V5L9 9H5z"/><path d="M17 9a4 4 0 0 1 0 6"/>`,
  image: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 16l-5-5-6 6-2-2-5 5"/>`,
  camera: `<path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8z"/><circle cx="12" cy="12.5" r="3"/>`,
  lock: `<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>`,
  scan: `<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M4 12h16"/>`,
  folder: `<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>`,
  subtitle: `<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M7 12h4M13 12h4M7 15.5h6"/>`,
  file: `<path d="M6 3h8l4 4v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M14 3v4h4M8 12h8M8 16h5"/>`,
  download: `<path d="M12 4v11M8 11l4 4 4-4M5 19h14"/>`,
  clipboard: `<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/>`,
  copy: `<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>`,
  star: `<path d="M12 3.5l2.6 5.3 5.9.8-4.3 4.2 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.2 5.9-.8L12 3.5z"/>`,
  trash: `<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>`,
  check: `<path d="M5 12.5l4.5 4.5L19 7.5"/>`,
  x: `<path d="M6 6l12 12M18 6L6 18"/>`,
  alert: `<path d="M12 4l9 16H3L12 4z"/><path d="M12 10v4M12 17h.01"/>`,
  chat: `<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6l-4 4v-4H6a2 2 0 0 1-2-2V6z"/>`,
  video: `<rect x="3" y="6" width="13" height="12" rx="2.5"/><path d="M16 10.5l5-3v9l-5-3v-3z"/>`,
  audio: `<path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/>`,
  meeting: `<rect x="4" y="7" width="16" height="11" rx="3"/><path d="M12 3v4M9 12h.01M15 12h.01M9.5 15h5"/>`,
  phone: `<path d="M6.5 4h3l1.5 4-2 1.5a12 12 0 0 0 5.5 5.5L16 13l4 1.5v3a2 2 0 0 1-2.2 2A15.5 15.5 0 0 1 4.5 6.2 2 2 0 0 1 6.5 4z"/>`,
  book: `<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M9 8h6M9 12h6M9 16h3"/>`,
  radio: `<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>`,
  upload: `<path d="M12 19V8M8 12l4-4 4 4M5 19h14"/>`,
  refresh: `<path d="M20 12a8 8 0 1 1-2.3-5.6L20 8M20 4v4h-4"/>`
};

const TOOL_TITLES = {
  conv: "對話翻譯",
  image: "圖片翻譯",
  simultaneous: "同步口譯",
  scan: "掃一掃",
  video: "影片翻譯",
  audio: "音訊翻譯",
  doc: "文件翻譯",
  meeting: "線上會議",
  phone: "電話翻譯",
  selection: "劃詞翻譯",
  live: "懸浮字幕 / 直播翻譯"
};

// 僅於繁體中文譯後做台灣用語校正（避免改壞外文原文）
const twLocalizationMap = [
  ["视频", "影片"],
  ["音频", "音訊"],
  ["软件", "軟體"],
  ["硬件", "硬體"],
  ["网络", "網路"],
  ["默认", "預設"],
  ["信息", "訊息"],
  ["屏幕", "螢幕"],
  ["点赞", "按讚"],
  ["关注", "追蹤"],
  ["直播间", "直播間"],
  ["刷屏", "洗版"],
  ["高清", "高畫質"],
  ["内存", "記憶體"],
  ["缓存", "快取"],
  ["权限", "權限"],
  ["麦克风", "麥克風"],
  ["截图", "截圖"],
  ["链接", "連結"],
  ["在线", "線上"],
  ["离线", "離線"],
  ["刷新", "重新整理"],
  ["评论区", "留言區"]
];

// 有上限的 LRU 翻譯快取 + 進行中請求去重
const translateCache = new Map();
const inFlightTranslations = new Map();
const slotControllers = new Map();
const slotSeq = new Map();

// 全域狀態與資源追蹤（防止洩漏）
let currentTab = "home";
let dirtyTabs = { home: false, history: true, calendar: true };
let activeTool = null;
let speechRec = null;
let isListening = false;
let recRetryCount = 0;
let lastFinalTranscript = "";
let micStream = null;
let mediaRecorder = null;
let recordedChunks = [];
let cameraStream = null;
let audioCtx = null;
let vuTimer = null;
let pipWin = null;
let isNativeCaptureActive = false;
let suppressNextNativeStop = false;
let nativeStopResetTimer = null;
let activeModalRecordId = null;
let activeImgObjUrl = null;
let activeMediaObjUrl = null;
let docCancelFlag = false;
let mediaCancelFlag = false;
let sessionUnsavedLog = [];
let activeSessionType = "";
let activeSessionTitleGetter = null;
let clearConfirmTimer = null;
let toastTimer = null;
let selectionListener = null;
let pendingAfterNativePerm = null;

// Tesseract Worker 重用與自動回收
let tessWorker = null;
let tessWorkerLang = "";
let tessIdleTimer = null;

const today = new Date();
let calYear = today.getFullYear();
let calMonth = today.getMonth();
let selectedCalDate = formatDateStr(today);

// ==========================================
// 工具函式
// ==========================================
function framedIcon(name, frameClass = "btn-icon-frame") {
  const path = ICON_PATHS[name] || ICON_PATHS.mic;
  return `<span class="${frameClass}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${path}</svg></span>`;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getRecordIconName(type) {
  const map = {
    "對話翻譯": "chat",
    "圖片翻譯": "image",
    "同步口譯": "mic",
    "掃一掃": "scan",
    "影片翻譯": "video",
    "音訊翻譯": "audio",
    "文件翻譯": "file",
    "線上會議": "meeting",
    "電話翻譯": "phone",
    "劃詞翻譯": "book",
    "懸浮字幕 / 直播翻譯": "radio"
  };
  return map[type] || "mic";
}

function showToast(msg, ms = 2200) {
  const bar = document.getElementById("toastBar");
  if (!bar) return;
  bar.textContent = msg;
  bar.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => bar.classList.add("hidden"), ms);
}

function formatDateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatNowTitle() {
  const d = new Date();
  return `無標題 ${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function formatTimestampShort() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

function formatSecLabel(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function formatSrtTime(sec) {
  const totalMs = Math.max(0, Math.round((sec || 0) * 1000));
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

function revokeUrl(url) {
  if (url) {
    try { URL.revokeObjectURL(url); } catch (_) {}
  }
}

function closePipWindowSafely() {
  if (!pipWin) return;
  const w = pipWin;
  pipWin = null;
  if (!w.closed) {
    try { w.close(); } catch (_) {}
  }
}

function stopNativeCaptureFromApp() {
  if (typeof window.OshiBridge === "undefined") return;
  if (isNativeCaptureActive) {
    suppressNextNativeStop = true;
    clearTimeout(nativeStopResetTimer);
    nativeStopResetTimer = setTimeout(() => {
      suppressNextNativeStop = false;
    }, 1500);
  }
  isNativeCaptureActive = false;
  window.OshiBridge.stopCapture();
}

function triggerDownload(content, filename, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => revokeUrl(url), 1500);
}

function cacheSet(key, val) {
  if (translateCache.has(key)) translateCache.delete(key);
  translateCache.set(key, val);
  if (translateCache.size > MAX_CACHE_ENTRIES) {
    const oldest = translateCache.keys().next().value;
    translateCache.delete(oldest);
  }
  updateCacheLabel();
}

function updateCacheLabel() {
  const el = document.getElementById("cacheCountLabel");
  if (el) el.textContent = `翻譯快取：${translateCache.size} 筆`;
}

// ==========================================
// 裝置權限檢查與授權（避免與 SpeechRecognition 互搶麥克風）
// ==========================================
async function queryPermState(name) {
  if (!navigator.permissions || !navigator.permissions.query) return "prompt";
  try {
    const res = await navigator.permissions.query({ name });
    return res.state;
  } catch (_) {
    return "prompt";
  }
}

async function refreshPermissionBadges() {
  const envEl = document.getElementById("permEnvTag");
  if (envEl) {
    envEl.textContent = typeof window.OshiBridge !== "undefined" ? "APK 原生橋接環境" : "HTTPS 網頁環境";
  }
  if (navigator.permissions && navigator.permissions.query) {
    for (const [permName, elId] of [["camera", "statusPermCam"], ["microphone", "statusPermMic"], ["clipboard-read", "statusPermClip"]]) {
      try {
        const status = await navigator.permissions.query({ name: permName });
        setPermBadge(elId, status.state);
        status.onchange = () => setPermBadge(elId, status.state);
      } catch (_) {}
    }
  }
}

function setPermBadge(elId, state) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (state === "granted") {
    el.innerHTML = `${framedIcon("check", "mini-icon-frame")}<span>已授權</span>`;
    el.style.borderColor = "#34d399";
    el.style.color = "#34d399";
  } else if (state === "denied") {
    el.innerHTML = `${framedIcon("x", "mini-icon-frame")}<span>已被封鎖</span>`;
    el.style.borderColor = "#f87171";
    el.style.color = "#fca5a5";
  } else {
    el.innerHTML = `${framedIcon("alert", "mini-icon-frame")}<span>待授權</span>`;
    el.style.borderColor = "#fbbf24";
    el.style.color = "#fbbf24";
  }
}

async function requestExplicitPermissions(needCamera = true, needMic = true) {
  if (typeof window.OshiBridge !== "undefined" && window.OshiBridge.requestAllPermissions) {
    window.OshiBridge.requestAllPermissions();
  }
  const results = { camera: false, microphone: false, error: "" };

  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    if (needCamera) {
      try {
        const sCam = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        sCam.getTracks().forEach((t) => t.stop());
        results.camera = true;
        setPermBadge("statusPermCam", "granted");
      } catch (e) {
        results.error = e.name || "CameraDenied";
        setPermBadge("statusPermCam", "denied");
      }
    }
    if (needMic) {
      try {
        const sMic = await navigator.mediaDevices.getUserMedia({ audio: true });
        sMic.getTracks().forEach((t) => t.stop());
        results.microphone = true;
        setPermBadge("statusPermMic", "granted");
      } catch (e) {
        results.error = e.name || "MicDenied";
        setPermBadge("statusPermMic", "denied");
      }
    }
  } else {
    results.error = "InsecureContext";
  }
  return results;
}

window.onNativePermissionsResult = function (camGranted, micGranted) {
  setPermBadge("statusPermCam", camGranted ? "granted" : "denied");
  setPermBadge("statusPermMic", micGranted ? "granted" : "denied");
  if (pendingAfterNativePerm) {
    const cb = pendingAfterNativePerm;
    pendingAfterNativePerm = null;
    cb(camGranted, micGranted);
  }
};

window.onNativeStatusUpdate = function (msg) {
  const text = String(msg || "");
  if (text.includes("運行中")) {
    isNativeCaptureActive = true;
  } else if (
    text.includes("已取消") ||
    text.includes("失敗") ||
    text.includes("缺少") ||
    text.includes("無法")
  ) {
    isNativeCaptureActive = false;
  }
  const el = document.getElementById("stageZh");
  if (el && activeTool === "live") {
    el.textContent = text;
  } else if (text) {
    showToast(text);
  }
};

window.onNativeCaptureStopped = function () {
  const fromAppStop = suppressNextNativeStop;
  suppressNextNativeStop = false;
  clearTimeout(nativeStopResetTimer);
  isNativeCaptureActive = false;
  closePipWindowSafely();
  document.getElementById("pinnedSubtitleBar")?.classList.add("hidden");
  if (fromAppStop) return;
  if (activeTool === "live") {
    stopAllStreams();
    const saved = flushUnsavedSession();
    const stageZh = document.getElementById("stageZh");
    if (stageZh) {
      stageZh.textContent = saved
        ? "已從懸浮視窗停止並儲存記錄"
        : "已從懸浮視窗停止並關閉";
    }
  }
  showToast("已關閉懸浮視窗");
};

// ==========================================
// 偏好設定與歷史紀錄（延遲渲染降低消耗）
// ==========================================
function savePrefs() {
  try {
    localStorage.setItem(STORAGE_PREFS, JSON.stringify(prefs));
  } catch (_) {}
  syncEngineBadges();
}

function saveRecords() {
  if (records.length > MAX_RECORDS) records.length = MAX_RECORDS;
  try {
    localStorage.setItem(STORAGE_RECORDS, JSON.stringify(records));
  } catch (_) {}
  dirtyTabs.home = true;
  dirtyTabs.history = true;
  dirtyTabs.calendar = true;
  renderActiveTabIfDirty();
}

function renderActiveTabIfDirty() {
  if (currentTab === "home" && dirtyTabs.home) {
    renderRecentRecords();
    dirtyTabs.home = false;
  } else if (currentTab === "history" && dirtyTabs.history) {
    renderHistoryList();
    dirtyTabs.history = false;
  } else if (currentTab === "calendar" && dirtyTabs.calendar) {
    renderCalendar();
    dirtyTabs.calendar = false;
  }
}

function addRecord(type, orig, zh, customTitle = "") {
  if (!zh || !zh.trim()) return;
  records.unshift({
    id: "rec-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
    type,
    title: (customTitle || "").trim() || formatNowTitle(),
    date: formatDateStr(new Date()),
    orig: (orig || "").trim().slice(0, 1000),
    zh: zh.trim().slice(0, 1000)
  });
  saveRecords();
}

function flushUnsavedSession() {
  if (sessionUnsavedLog.length > 0 && activeSessionType) {
    const last = sessionUnsavedLog[sessionUnsavedLog.length - 1];
    const customTitle = activeSessionTitleGetter ? activeSessionTitleGetter() : "";
    const origMerged = sessionUnsavedLog.map((x) => x.orig).filter(Boolean).slice(-20).join(" / ");
    addRecord(activeSessionType, origMerged, last.zh, customTitle);
    sessionUnsavedLog = [];
    return true;
  }
  return false;
}

// ==========================================
// 精準低延遲翻譯核心（不混雜來源語言＋佔位符詞彙保護）
// ==========================================
function detectLikelyLang(text) {
  if (/[\u3040-\u30ff]/.test(text)) return "ja";
  if (/[\uac00-\ud7af\u1100-\u11ff]/.test(text)) return "ko";
  if (/[\u4e00-\u9fff]/.test(text)) return "zh";
  return "en";
}

function cleanInputOnly(raw) {
  let text = String(raw || "").trim();
  // 只移除日文純猶豫口頭禪，不改寫實義字，保留完整上下文給翻譯引擎
  text = text.replace(/^(えっと|えーと|あのー|そのー)[、,\s]+/g, "");
  return text.replace(/[ \t]{2,}/g, " ").trim();
}

function parseGlossaryEntries() {
  const list = [];
  const seen = new Set();
  for (const line of String(prefs.glossary || "").split(/\r?\n/)) {
    const idx = line.indexOf("=");
    if (idx <= 0) continue;
    const k = line.slice(0, idx).trim();
    const v = line.slice(idx + 1).trim();
    if (!k || !v || seen.has(k)) continue;
    seen.add(k);
    list.push([k, v]);
  }
  list.sort((a, b) => b[0].length - a[0].length);
  return list;
}

function applyGlossaryPlaceholders(text, tl) {
  if (tl !== "zh-TW") return { text, tokens: [] };
  const entries = parseGlossaryEntries();
  if (!entries.length) return { text, tokens: [] };
  let out = text;
  const tokens = [];
  for (const [k, v] of entries) {
    if (out.includes(k)) {
      const idx = tokens.length;
      const token = `[[${idx}]]`;
      out = out.split(k).join(token);
      tokens.push({ idx, token, val: v, re: new RegExp(`\\[\\[\\s*${idx}\\s*\\]\\]`, "g") });
    }
  }
  return { text: out, tokens };
}

function restoreGlossaryPlaceholders(text, tokens) {
  if (!tokens.length) return text;
  let out = text;
  for (const t of tokens) {
    out = out.replace(t.re, () => t.val);
  }
  return out;
}

function localizeTaiwanZh(text) {
  let out = text;
  for (const [sc, tw] of twLocalizationMap) {
    if (out.includes(sc)) out = out.split(sc).join(tw);
  }
  return out;
}

function getLangName(code) {
  if (code === "zh" || code === "zh-TW") return "自然道地的台灣繁體中文";
  if (code === "ja") return "自然日文";
  if (code === "ko") return "自然韓文";
  return "自然英文";
}

async function fetchGoogleGtx(text, sl, tl, signal) {
  const base = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t`;
  let res;
  if (text.length > 420) {
    res = await fetch(base, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body: new URLSearchParams({ q: text }).toString(),
      signal
    });
  } else {
    res = await fetch(`${base}&q=${encodeURIComponent(text)}`, { signal });
  }
  if (!res.ok) throw new Error(`GTX_${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data) || !Array.isArray(data[0])) throw new Error("GTX_PARSE");
  return data[0].map((s) => (s && s[0] ? s[0] : "")).join("").trim();
}

async function fetchMyMemory(text, sl, tl, signal) {
  const realSl = sl === "auto" ? detectLikelyLang(text) : sl;
  const pairSl = realSl === "zh" ? "zh-TW" : realSl;
  if (pairSl === tl) return text;
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(pairSl)}|${encodeURIComponent(tl)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`MM_${res.status}`);
  const json = await res.json();
  const out = json?.responseData?.translatedText || "";
  if (!out || /MYMEMORY WARNING|PLEASE SELECT/i.test(out)) throw new Error("MM_LIMIT");
  return out.trim();
}

async function fetchNeuralWithFallback(text, sl, tl, signal) {
  try {
    return await fetchGoogleGtx(text, sl, tl, signal);
  } catch (err) {
    if (err.name === "AbortError") throw err;
    return await fetchMyMemory(text, sl, tl, signal);
  }
}

async function fetchCustomLlmTranslate(text, sl, tl, signal) {
  if (!prefs.llmEndpoint || !prefs.llmKey) return null;
  const glossaryHint = tl === "zh-TW" && prefs.glossary.trim()
    ? `\n專有名詞請依下列對照翻譯：\n${prefs.glossary.trim().slice(0, 600)}`
    : "";
  const sysPrompt = `你是專業台灣口譯員。將使用者文字精準翻成${getLangName(tl)}（保留原意與口語自然感，只輸出譯文，不加引號或解釋）。${glossaryHint}`;
  const res = await fetch(prefs.llmEndpoint.trim(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${prefs.llmKey.trim()}`
    },
    body: JSON.stringify({
      model: (prefs.llmModel || "gpt-4o-mini").trim(),
      temperature: 0.2,
      messages: [
        { role: "system", content: sysPrompt },
        { role: "user", content: text }
      ]
    }),
    signal
  });
  if (!res.ok) throw new Error(`LLM_${res.status}`);
  const data = await res.json();
  let out = data?.choices?.[0]?.message?.content?.trim() || "";
  out = out.replace(/^["「『]+|["」』]+$/g, "").trim();
  if (tl === "zh-TW") out = localizeTaiwanZh(out);
  return out || null;
}

async function fetchQuickPollinationsRefine(text, tl, signal) {
  const prompt = `將以下外文翻成自然道地的${getLangName(tl)}（只輸出譯文）：\n${text}`;
  const url = `https://text.pollinations.ai/${encodeURIComponent(prompt)}?model=openai`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("AI_BUSY");
  let out = (await res.text()).trim().replace(/^["「『]+|["」』]+$/g, "").trim();
  if (!out || out.length > text.length * 4 + 35) throw new Error("AI_INVALID");
  if (tl === "zh-TW") out = localizeTaiwanZh(out);
  return out;
}

function updateLatencyBadge(ms, label = "") {
  const latEl = document.getElementById("wsLatency");
  if (latEl) latEl.textContent = label ? `${ms} ms · ${label}` : `${ms} ms`;
}

/**
 * 統一翻譯入口：
 * opts: { overrideSrc, overrideTgt, slot, updatePin, onRefined, skipAi }
 */
async function translateText(rawText, overrideSrc = null, overrideTgt = null, opts = {}) {
  const cleaned = cleanInputOnly(rawText);
  if (!cleaned) return "";

  const slRaw = overrideSrc || prefs.srcLang || "auto";
  const tgtCode = overrideTgt || prefs.tgtLang || "zh";
  const sl = slRaw === "auto" ? "auto" : (slRaw === "zh" ? "zh-TW" : slRaw);
  const tl = tgtCode === "zh" ? "zh-TW" : tgtCode;

  // 若來源與目標相同，直接回傳
  if (sl !== "auto" && sl === tl) return cleaned;

  // 若整句剛好命中詞彙庫，0ms 直接返回
  if (tl === "zh-TW") {
    const exactMatch = parseGlossaryEntries().find(([k]) => k === cleaned);
    if (exactMatch) {
      updateLatencyBadge(0, "詞彙");
      if (opts.updatePin) updatePinnedBar(exactMatch[1], rawText.trim());
      return exactMatch[1];
    }
  }

  const mode = opts.skipAi ? "fast" : prefs.engineMode;
  const cacheKey = `${mode === "custom" ? "custom" : "fast"}|${sl}|${tl}|${prefs.glossary}|${cleaned}`;
  if (translateCache.has(cacheKey)) {
    const hit = translateCache.get(cacheKey);
    updateLatencyBadge(0, "快取");
    if (opts.updatePin) updatePinnedBar(hit, rawText.trim());
    return hit;
  }

  // 若指定 slot（例如即時字幕/輸入框），取消過期請求防止舊結果覆蓋新文字
  let signal;
  let mySeq = 0;
  if (opts.slot) {
    const prevCtrl = slotControllers.get(opts.slot);
    if (prevCtrl) prevCtrl.abort();
    const ctrl = new AbortController();
    slotControllers.set(opts.slot, ctrl);
    signal = ctrl.signal;
    mySeq = (slotSeq.get(opts.slot) || 0) + 1;
    slotSeq.set(opts.slot, mySeq);
  }

  // 同文字進行中請求直接共享 Promise，不重複打 API
  const dedupKey = `${cacheKey}`;
  if (!opts.slot && inFlightTranslations.has(dedupKey)) {
    return inFlightTranslations.get(dedupKey);
  }

  const t0 = performance.now();
  const work = (async () => {
    // 1. 自訂 LLM 模式（已填 Key）
    if (mode === "custom" && prefs.llmEndpoint && prefs.llmKey) {
      try {
        const customOut = await fetchCustomLlmTranslate(cleaned, sl, tl, signal);
        if (customOut) {
          cacheSet(cacheKey, customOut);
          updateLatencyBadge(Math.round(performance.now() - t0), "LLM");
          if (opts.updatePin) updatePinnedBar(customOut, rawText.trim());
          return customOut;
        }
      } catch (e) {
        if (e.name === "AbortError") throw e;
      }
    }

    // 2. 極速神經主路徑（佔位符保護詞彙）
    const { text: protectedText, tokens } = applyGlossaryPlaceholders(cleaned, tl);
    let neuralOut = await fetchNeuralWithFallback(protectedText, sl, tl, signal);
    neuralOut = restoreGlossaryPlaceholders(neuralOut, tokens);
    if (tl === "zh-TW") neuralOut = localizeTaiwanZh(neuralOut);

    cacheSet(cacheKey, neuralOut);
    updateLatencyBadge(Math.round(performance.now() - t0), "神經");
    if (opts.updatePin) updatePinnedBar(neuralOut, rawText.trim());

    // 3. 雙階段潤飾（不阻塞畫面！先秒出，背景嘗試精修）
    if (mode === "hybrid" && typeof opts.onRefined === "function" && cleaned.length >= 4 && cleaned.length <= 240) {
      const bgCtrl = new AbortController();
      const bgTimer = setTimeout(() => bgCtrl.abort(), 2200);
      const refineFn = (prefs.llmEndpoint && prefs.llmKey)
        ? () => fetchCustomLlmTranslate(cleaned, sl, tl, bgCtrl.signal)
        : () => fetchQuickPollinationsRefine(cleaned, tl, bgCtrl.signal);
      refineFn()
        .then((refined) => {
          clearTimeout(bgTimer);
          if (!refined || refined === neuralOut) return;
          if (opts.slot && slotSeq.get(opts.slot) !== mySeq) return;
          updateLatencyBadge(Math.round(performance.now() - t0), "潤飾");
          if (opts.updatePin) updatePinnedBar(refined, rawText.trim());
          opts.onRefined(refined);
        })
        .catch(() => clearTimeout(bgTimer));
    }

    return neuralOut;
  })();

  if (!opts.slot) {
    inFlightTranslations.set(dedupKey, work);
    work.finally(() => inFlightTranslations.delete(dedupKey));
  }
  return work;
}

function updatePinnedBar(zh, orig) {
  // 先同步 Document PiP 小視窗（即使頂部字幕條隱藏中也能即時更新）
  if (pipWin && !pipWin.closed) {
    try {
      const pipZh = pipWin.document.getElementById("pipZh");
      const pipOrig = pipWin.document.getElementById("pipOrig");
      if (zh && pipZh) pipZh.textContent = zh;
      if (pipOrig && orig !== null && orig !== undefined) {
        pipOrig.textContent = orig || "";
        pipOrig.style.display = prefs.showOrig && orig ? "block" : "none";
      }
    } catch (_) {}
  }

  const bar = document.getElementById("pinnedSubtitleBar");
  if (!bar || bar.classList.contains("hidden")) return;
  if (zh) document.getElementById("pinnedZh").textContent = zh;
  const origEl = document.getElementById("pinnedOrig");
  if (orig !== null && orig !== undefined) {
    origEl.textContent = orig || "";
    origEl.style.display = prefs.showOrig && orig ? "block" : "none";
  }
}

// ==========================================
// TTS 朗讀修正（兼容 Android Chrome/WebView）
// ==========================================
function speakText(text, langCode) {
  if (!("speechSynthesis" in window) || !text) {
    showToast("此裝置不支援語音朗讀");
    return;
  }
  try {
    window.speechSynthesis.cancel();
    window.speechSynthesis.resume();
    const utter = new SpeechSynthesisUtterance(text);
    const targetTag = langCode === "zh" ? "zh-TW" : langCode === "ja" ? "ja-JP" : langCode === "ko" ? "ko-KR" : "en-US";
    utter.lang = targetTag;
    const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    const exact = voices.find((v) => v.lang && v.lang.toLowerCase() === targetTag.toLowerCase());
    const prefix = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(targetTag.slice(0, 2).toLowerCase()));
    if (exact || prefix) utter.voice = exact || prefix;
    window.speechSynthesis.speak(utter);
  } catch (_) {}
}

// ==========================================
// 串流與硬體資源管理（零洩漏・低耗電）
// ==========================================
function stopAllStreams() {
  isListening = false;
  recRetryCount = 0;
  docCancelFlag = true;
  mediaCancelFlag = true;
  pendingAfterNativePerm = null;
  closePipWindowSafely();

  if (selectionListener) {
    document.removeEventListener("selectionchange", selectionListener);
    selectionListener = null;
  }

  if (speechRec) {
    try { speechRec.onend = null; speechRec.onerror = null; speechRec.stop(); } catch (_) {}
    speechRec = null;
  }

  if (mediaRecorder && mediaRecorder.state !== "inactive") {
    try { mediaRecorder.stop(); } catch (_) {}
  }
  mediaRecorder = null;
  recordedChunks = [];

  if (vuTimer) {
    clearInterval(vuTimer);
    vuTimer = null;
  }
  const vuBar = document.getElementById("vuBar");
  if (vuBar) {
    vuBar.classList.remove("active-pulse");
    vuBar.style.transform = "scaleX(0.03)";
  }

  if (micStream) {
    micStream.getTracks().forEach((t) => t.stop());
    micStream = null;
  }
  if (audioCtx) {
    try { audioCtx.close(); } catch (_) {}
    audioCtx = null;
  }
  if (cameraStream) {
    cameraStream.getTracks().forEach((t) => t.stop());
    cameraStream = null;
  }
  if ("speechSynthesis" in window) {
    try { window.speechSynthesis.cancel(); } catch (_) {}
  }
}

function getSpeechLocale(code) {
  if (code === "en") return "en-US";
  if (code === "ko") return "ko-KR";
  if (code === "zh") return "zh-TW";
  return "ja-JP";
}

// 低耗電音量顯示（10 FPS、fftSize=64、僅改變 scaleX 不觸發 layout reflow）
function startLowPowerVuMeter(stream, barEl) {
  if (!barEl || !stream) return;
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const src = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 64;
    src.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    vuTimer = setInterval(() => {
      if (!audioCtx || !barEl.isConnected) {
        clearInterval(vuTimer);
        vuTimer = null;
        return;
      }
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i];
      const level = Math.min(1, Math.max(0.04, (sum / data.length) / 95));
      barEl.style.transform = `scaleX(${level.toFixed(2)})`;
    }, 100);
  } catch (_) {}
}

/**
 * 連續語音辨識：
 * - 不會另外開 getUserMedia 搶佔麥克風
 * - 帶重試退避上限，杜絕無限重啟耗電
 * - 自動去重並只翻譯最終句（節流 interim 更新）
 */
async function startContinuousSpeech(onUpdate, langOverride = null, vuBarEl = null, slotName = "speech") {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    onUpdate("此瀏覽器／WebView 不支援網頁即時語音辨識。建議改用 Android Chrome 開啟，或至「我」設定 STT API Key 使用錄音直譯。", "", false);
    return false;
  }

  stopAllStreams();
  lastFinalTranscript = "";
  recRetryCount = 0;

  // 若尚未取得麥克風權限，才單次請求並立即釋放
  const micState = await queryPermState("microphone");
  if (micState === "denied") {
    setPermBadge("statusPermMic", "denied");
    onUpdate("麥克風權限已被封鎖，請至網址列左側設定重新開啟", "", false);
    return false;
  }
  if (micState !== "granted" && typeof window.OshiBridge !== "undefined") {
    window.OshiBridge.requestAllPermissions();
  }

  speechRec = new SR();
  speechRec.lang = getSpeechLocale(langOverride || (prefs.srcLang === "auto" ? "ja" : prefs.srcLang));
  speechRec.continuous = true;
  speechRec.interimResults = true;
  isListening = true;

  if (vuBarEl) vuBarEl.classList.add("active-pulse");

  let lastInterimPaint = 0;

  speechRec.onresult = async (event) => {
    recRetryCount = 0;
    let interim = "";
    let finalStr = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const txt = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalStr += txt;
      else interim += txt;
    }

    const now = performance.now();
    if (interim && now - lastInterimPaint > 160) {
      lastInterimPaint = now;
      onUpdate(null, `辨識中：${interim}`, false);
    }

    const cleanedFinal = finalStr.trim();
    if (cleanedFinal && cleanedFinal !== lastFinalTranscript) {
      lastFinalTranscript = cleanedFinal;
      try {
        const translated = await translateText(cleanedFinal, langOverride || prefs.srcLang, null, {
          slot: slotName,
          updatePin: true,
          onRefined: (refined) => onUpdate(refined, cleanedFinal, false, true)
        });
        onUpdate(translated, cleanedFinal, true);
      } catch (e) {
        if (e.name !== "AbortError") onUpdate("翻譯暫時失敗，請檢查網路連線", cleanedFinal, false);
      }
    }
  };

  speechRec.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") {
      stopAllStreams();
      setPermBadge("statusPermMic", "denied");
      onUpdate("麥克風權限被拒絕或裝置不支援語音服務", "", false);
    } else if (e.error === "audio-capture") {
      stopAllStreams();
      onUpdate("麥克風正被其他程式佔用或無法擷取音訊", "", false);
    }
  };

  speechRec.onend = () => {
    if (!isListening) return;
    recRetryCount++;
    if (recRetryCount > 3) {
      stopAllStreams();
      onUpdate("長時間無語音或連線中斷，已自動停止省電", "", false);
      return;
    }
    setTimeout(() => {
      if (isListening && speechRec) {
        try { speechRec.start(); } catch (_) {}
      }
    }, 350 * recRetryCount);
  };

  try {
    speechRec.start();
    return true;
  } catch (_) {
    stopAllStreams();
    onUpdate("語音辨識啟動失敗，請重新點擊一次", "", false);
    return false;
  }
}

// ==========================================
// 真正可用的音檔轉文字（STT API，支援 mp3/wav/m4a/webm）
// ==========================================
async function transcribeAudioFileWithApi(fileOrBlob, filename = "audio.webm") {
  if (!prefs.sttEndpoint || !prefs.sttKey) {
    throw new Error("NO_STT_KEY");
  }
  const fd = new FormData();
  fd.append("file", fileOrBlob, filename);
  fd.append("model", (prefs.sttModel || "whisper-1").trim());
  const hintLang = prefs.srcLang && prefs.srcLang !== "auto" ? prefs.srcLang : "";
  if (hintLang) fd.append("language", hintLang);

  const res = await fetch(prefs.sttEndpoint.trim(), {
    method: "POST",
    headers: { Authorization: `Bearer ${prefs.sttKey.trim()}` },
    body: fd
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`STT_${res.status}:${errText.slice(0, 80)}`);
  }
  const data = await res.json();
  return (data.text || "").trim();
}

// ==========================================
// 最佳化 OCR（Native TextDetector → 灰階縮圖 → OCR.space → 快取 Tesseract）
// ==========================================
function preprocessImageForOcr(source, maxDim = 1024) {
  return new Promise((resolve) => {
    const drawToCanvas = (imgOrCanvas, w, h) => {
      if (w > maxDim || h > maxDim) {
        if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
        else { w = Math.round((w * maxDim) / h); h = maxDim; }
      }
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(imgOrCanvas, 0, 0, w, h);
      // 柔和灰階＋輕微對比拉升，提升文字辨識率並壓低上傳體積
      try {
        const imgData = ctx.getImageData(0, 0, w, h);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          const cVal = Math.min(255, Math.max(0, (gray - 128) * 1.18 + 128));
          d[i] = d[i + 1] = d[i + 2] = cVal;
        }
        ctx.putImageData(imgData, 0, 0);
      } catch (_) {}
      c.toBlob((blob) => resolve({ blob, canvas: c }), "image/jpeg", 0.8);
    };

    if (source instanceof HTMLCanvasElement) {
      drawToCanvas(source, source.width, source.height);
      return;
    }
    const tmpUrl = URL.createObjectURL(source);
    const img = new Image();
    img.onload = () => {
      drawToCanvas(img, img.width, img.height);
      revokeUrl(tmpUrl);
    };
    img.onerror = () => {
      revokeUrl(tmpUrl);
      resolve({ blob: source, canvas: null });
    };
    img.src = tmpUrl;
  });
}

async function releaseTessWorker() {
  clearTimeout(tessIdleTimer);
  tessIdleTimer = null;
  if (tessWorker) {
    try { await tessWorker.terminate(); } catch (_) {}
    tessWorker = null;
    tessWorkerLang = "";
  }
}

async function runSmartOcr(fileOrCanvas, onProgress) {
  onProgress?.("最佳化影像對比度...");
  const { blob, canvas } = await preprocessImageForOcr(fileOrCanvas, 1024);

  // 1. 優先嘗試瀏覽器原生硬體加速 TextDetector（0 網路延遲、極省電）
  if (canvas && "TextDetector" in window) {
    try {
      const detector = new window.TextDetector();
      const blocks = await detector.detect(canvas);
      const text = blocks.map((b) => b.rawValue).join("\n").trim();
      if (text.length >= 2) return text;
    } catch (_) {}
  }

  // 2. OCR.space（若使用者有填自訂 Key，直接走高速雲端；未填則以 3.5s 逾時快速嘗試）
  try {
    onProgress?.("正在辨識文字...");
    const ocrLang = prefs.srcLang === "ko" ? "kor" : prefs.srcLang === "en" ? "eng" : prefs.srcLang === "zh" ? "cht" : "jpn";
    const fd = new FormData();
    fd.append("file", blob, "scan.jpg");
    fd.append("apikey", (prefs.ocrKey || "helloworld").trim());
    fd.append("language", ocrLang);
    fd.append("OCREngine", "2");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), prefs.ocrKey ? 7000 : 3500);
    const res = await fetch("https://api.ocr.space/parse/image", {
      method: "POST",
      body: fd,
      signal: controller.signal
    });
    clearTimeout(timer);
    if (res.ok) {
      const json = await res.json();
      const parsedText = json?.ParsedResults?.[0]?.ParsedText?.trim();
      if (parsedText && parsedText.length >= 2) return parsedText;
    }
  } catch (_) {}

  // 3. 本機快取 Tesseract.js 離線辨識（閒置 90 秒自動釋放記憶體）
  try {
    if (!window.Tesseract) {
      onProgress?.("首次載入本機 OCR 引擎...");
      await new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
      });
    }
    const tessLang = prefs.srcLang === "ko" ? "kor+eng" : prefs.srcLang === "en" ? "eng" : prefs.srcLang === "zh" ? "chi_tra+eng" : "jpn+eng";
    if (!tessWorker || tessWorkerLang !== tessLang) {
      await releaseTessWorker();
      tessWorker = await window.Tesseract.createWorker(tessLang, 1, {
        logger: (m) => {
          if (m.status === "recognizing text") {
            onProgress?.(`本機 OCR 進度：${Math.round((m.progress || 0) * 100)}%`);
          }
        }
      });
      tessWorkerLang = tessLang;
    }
    const ret = await tessWorker.recognize(blob);
    clearTimeout(tessIdleTimer);
    tessIdleTimer = setTimeout(releaseTessWorker, 90000);
    return (ret.data.text || "").trim();
  } catch (_) {
    return "";
  }
}

// ==========================================
// 字幕解析器（完整支援 .srt / .vtt / .lrc）
// ==========================================
function parseTimeSec(t) {
  const clean = String(t || "").trim().replace(",", ".");
  const parts = clean.split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function stripSubTags(s) {
  return String(s || "")
    .replace(/\{\\[^}]*\}/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseSubtitles(rawText, ext = "") {
  const text = String(rawText || "").replace(/^\uFEFF/, "").trim();
  const cues = [];

  // 支援 .lrc 歌詞時間軸格式
  if (ext === "lrc" || /^\[\d{1,2}:\d{2}(\.\d{1,3})?\]/m.test(text)) {
    const lines = text.split(/\r?\n/);
    for (const line of lines) {
      const matches = [...line.matchAll(/\[(\d{1,2}:\d{2}(?:\.\d{1,3})?)\]/g)];
      if (!matches.length) continue;
      const body = stripSubTags(line.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, ""));
      if (!body) continue;
      for (const m of matches) {
        cues.push({ start: parseTimeSec(m[1]), end: 0, text: body, zh: "" });
      }
    }
    cues.sort((a, b) => a.start - b.start);
    for (let i = 0; i < cues.length; i++) {
      cues[i].end = i < cues.length - 1 ? Math.max(cues[i].start + 0.5, cues[i + 1].start) : cues[i].start + 5;
    }
    return cues;
  }

  // 支援 .srt 與 .vtt
  const blocks = text.split(/\r?\n\r?\n/);
  for (const b of blocks) {
    const lines = b.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (/^(WEBVTT|NOTE|STYLE|REGION)\b/i.test(lines[0])) continue;
    const tIdx = lines.findIndex((l) => l.includes("-->"));
    if (tIdx === -1) continue;
    const [startRaw, endFull] = lines[tIdx].split("-->");
    const endRaw = (endFull || "").trim().split(/\s+/)[0];
    const body = stripSubTags(lines.slice(tIdx + 1).join(" "));
    if (!body) continue;
    cues.push({ start: parseTimeSec(startRaw), end: parseTimeSec(endRaw), text: body, zh: "" });
  }
  return cues;
}

// ==========================================
// 批次文件翻譯（行數防錯位校驗）
// ==========================================
async function translateLinesAligned(texts, sl, tl, signal) {
  const joined = texts.join("\n");
  try {
    const { text: protectedText, tokens } = applyGlossaryPlaceholders(joined, tl);
    let blockOut = await fetchNeuralWithFallback(protectedText, sl, tl, signal);
    blockOut = restoreGlossaryPlaceholders(blockOut, tokens);
    if (tl === "zh-TW") blockOut = localizeTaiwanZh(blockOut);
    const parts = blockOut.split(/\r?\n/);
    if (parts.length === texts.length) return parts;
  } catch (e) {
    if (e.name === "AbortError") throw e;
  }

  // 若翻譯引擎合併或拆開換行，自動退回逐行翻譯確保 100% 不錯位
  const fixed = [];
  for (let i = 0; i < texts.length; i += 2) {
    const pair = texts.slice(i, i + 2);
    const res = await Promise.all(
      pair.map((line) => translateText(line, sl, tl === "zh-TW" ? "zh" : tl, { skipAi: true }).catch(() => line))
    );
    fixed.push(...res);
  }
  return fixed;
}

// ==========================================
// 相機預覽初始化（防止 Android 授權競態失敗）
// ==========================================
async function initCameraPreview(videoEl, statusEl) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    statusEl.textContent = "目前環境不支援即時鏡頭預覽，請改用「系統相機」拍照";
    return;
  }
  const camState = await queryPermState("camera");
  if (typeof window.OshiBridge !== "undefined" && camState !== "granted") {
    statusEl.textContent = "等待 Android 系統授予相機權限...";
    pendingAfterNativePerm = (camGranted) => {
      if (camGranted) startCameraStream(videoEl, statusEl);
      else statusEl.textContent = "相機權限被拒絕，請改用「系統相機」或開啟權限";
    };
    window.OshiBridge.requestAllPermissions();
    return;
  }
  await startCameraStream(videoEl, statusEl);
}

async function startCameraStream(videoEl, statusEl) {
  try {
    if (cameraStream) cameraStream.getTracks().forEach((t) => t.stop());
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    cameraStream = stream;
    videoEl.srcObject = stream;
    try { await videoEl.play(); } catch (_) {}
    setPermBadge("statusPermCam", "granted");
    statusEl.textContent = "相機已就緒，對準外文後點「擷取翻譯」";
  } catch (err) {
    setPermBadge("statusPermCam", "denied");
    statusEl.textContent = `相機無法開啟（${err.name || "NotAllowed"}），請點「請求權限」或改用「系統相機」`;
  }
}

// ==========================================
// 動態工作區（全部 11 項功能修復完整版）
// ==========================================
function openWorkspace(toolKey) {
  flushUnsavedSession();
  stopAllStreams();
  activeTool = toolKey;

  document.querySelectorAll(".tile-card").forEach((el) => {
    el.classList.toggle("active-tool", el.dataset.tool === toolKey);
  });

  const card = document.getElementById("workspaceCard");
  const badge = document.getElementById("wsBadge");
  const body = document.getElementById("workspaceBody");
  card.classList.remove("hidden");
  badge.textContent = TOOL_TITLES[toolKey] || "即時翻譯";

  const fontPx = prefs.fontSize === 0 ? "15px" : prefs.fontSize === 2 ? "21px" : "17px";

  if (toolKey === "simultaneous" || toolKey === "live" || toolKey === "meeting") {
    activeSessionType = TOOL_TITLES[toolKey];
    sessionUnsavedLog = [];
    body.innerHTML = `
      <input id="wsSessionTitle" type="text" class="dark-input" placeholder="自訂記錄標題（留空自動以時間命名）" />
      <div class="vu-wrap"><div id="vuBar" class="vu-fill"></div></div>
      <div class="subtitle-stage-box mt-8">
        <div id="stageZh" class="stage-zh" style="font-size:${fontPx}">點擊「開始轉譯」即時輸出譯文，或使用下方文字秒翻</div>
        <div id="stageOrig" class="stage-orig" style="display:${prefs.showOrig ? "block" : "none"}"></div>
      </div>
      <div class="btn-row">
        <button type="button" id="btnWsStart" class="grad-action-btn emerald">${framedIcon("mic")}<span>開始轉譯</span></button>
        <button type="button" id="btnWsFloat" class="grad-action-btn blue">${framedIcon("pin")}<span>懸浮條</span></button>
        <button type="button" id="btnWsStop" class="grad-action-btn rose">${framedIcon("stop")}<span>停止並儲存</span></button>
      </div>
      ${toolKey === "meeting" ? `
        <div class="btn-row mt-8">
          <button type="button" id="btnExportMeeting" class="outline-btn">${framedIcon("download", "mini-icon-frame")}<span>匯出會議紀錄 (.txt)</span></button>
        </div>
        <div id="meetingLogBox" class="cue-list"></div>
      ` : ""}
      <div class="btn-row mt-8">
        <input id="quickLiveText" type="text" class="dark-input" placeholder="貼上台詞直接翻譯..." />
        <button type="button" id="btnQuickLiveSend" class="outline-btn">${framedIcon("send", "mini-icon-frame")}<span>翻譯</span></button>
      </div>
    `;

    activeSessionTitleGetter = () => document.getElementById("wsSessionTitle")?.value || "";

    const appendMeetingRow = (orig, zh) => {
      const box = document.getElementById("meetingLogBox");
      if (!box) return;
      const div = document.createElement("div");
      div.className = "cue-item";
      div.innerHTML = `<div class="cue-time">[${formatTimestampShort()}]</div><div class="cue-zh">${escapeHtml(zh)}</div><div class="cue-orig">${escapeHtml(orig)}</div>`;
      box.prepend(div);
    };

    document.getElementById("btnWsStart").onclick = () => {
      if (toolKey === "live" && typeof window.OshiBridge !== "undefined") {
        isNativeCaptureActive = true;
        suppressNextNativeStop = false;
        window.OshiBridge.startCapture("stream", prefs.srcLang, prefs.tgtLang, prefs.showOrig, prefs.fontSize, prefs.glossary);
        document.getElementById("stageZh").textContent = "正在請求系統螢幕擷取與懸浮窗授權...";
        return;
      }
      document.getElementById("stageZh").textContent = "正在啟動語音辨識...";
      startContinuousSpeech((zh, orig, isFinal, isRefine) => {
        const stageZh = document.getElementById("stageZh");
        const stageOrig = document.getElementById("stageOrig");
        if (zh && stageZh) stageZh.textContent = zh;
        if (orig !== null && stageOrig) stageOrig.textContent = orig;
        updatePinnedBar(zh, orig);
        if (isFinal && zh) {
          sessionUnsavedLog.push({ ts: formatTimestampShort(), orig, zh });
          appendMeetingRow(orig, zh);
        } else if (isRefine && zh && sessionUnsavedLog.length > 0) {
          sessionUnsavedLog[sessionUnsavedLog.length - 1].zh = zh;
        }
      }, null, document.getElementById("vuBar"), "live");
    };

    document.getElementById("btnWsFloat").onclick = async () => {
      document.getElementById("pinnedSubtitleBar").classList.remove("hidden");
      if ("documentPictureInPicture" in window) {
        try {
          if (pipWin && !pipWin.closed) {
            pipWin.focus();
            showToast("懸浮小視窗已開啟");
            return;
          }
          pipWin = await window.documentPictureInPicture.requestWindow({ width: 420, height: 156 });
          const currentZh = document.getElementById("stageZh")?.textContent || "";
          const currentOrig = document.getElementById("stageOrig")?.textContent || "";
          pipWin.document.body.style.cssText = "margin:0;background:#0b0d13;color:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Noto Sans TC',sans-serif;height:100vh;box-sizing:border-box;padding:12px;display:flex;flex-direction:column;gap:6px;overflow:hidden;";
          pipWin.document.body.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-shrink:0;">
              <span style="font-size:11px;font-weight:700;color:#34d399;letter-spacing:0.3px;">OshiLive 即時字幕</span>
              <button type="button" id="btnPipClose" style="background:linear-gradient(180deg,#f43f5e 0%,#9f1239 100%);border:1px solid rgba(251,113,133,0.65);color:#fff1f2;font-size:11px;font-weight:700;padding:4px 9px;border-radius:7px;cursor:pointer;display:inline-flex;align-items:center;gap:4px;">
                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
                <span>關閉</span>
              </button>
            </div>
            <div id="pipZh" style="font-size:18px;font-weight:700;line-height:1.35;color:#fff;overflow:auto;flex:1;">${escapeHtml(currentZh)}</div>
            <div id="pipOrig" style="font-size:12px;color:#9ca3af;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:${prefs.showOrig && currentOrig ? "block" : "none"};">${escapeHtml(currentOrig)}</div>
          `;

          const shutdownFromPip = () => {
            closePipWindowSafely();
            if (toolKey === "live" || isNativeCaptureActive) {
              stopNativeCaptureFromApp();
            }
            stopAllStreams();
            const saved = flushUnsavedSession();
            document.getElementById("pinnedSubtitleBar")?.classList.add("hidden");
            const stageZh = document.getElementById("stageZh");
            if (stageZh && (activeTool === "live" || activeTool === "simultaneous" || activeTool === "meeting")) {
              stageZh.textContent = saved ? "已從懸浮窗停止並儲存記錄" : "已從懸浮窗停止並關閉";
            }
            showToast("已關閉懸浮視窗");
          };

          const myPip = pipWin;
          myPip.document.getElementById("btnPipClose").onclick = shutdownFromPip;
          // 使用者改點瀏覽器內建 PiP 右上角 X 時，同步停止收音與原生擷取
          myPip.addEventListener("pagehide", () => {
            if (pipWin !== myPip) return;
            pipWin = null;
            shutdownFromPip();
          });
        } catch (_) {}
      }
      showToast("已開啟懸浮字幕（可直接點右上關閉）");
    };

    document.getElementById("btnWsStop").onclick = () => {
      if (toolKey === "live" || isNativeCaptureActive) {
        stopNativeCaptureFromApp();
      }
      stopAllStreams();
      const saved = flushUnsavedSession();
      document.getElementById("pinnedSubtitleBar")?.classList.add("hidden");
      document.getElementById("stageZh").textContent = saved
        ? "已停止並儲存至「最近的對話、同傳記錄」"
        : "已停止轉譯";
    };

    const btnExp = document.getElementById("btnExportMeeting");
    if (btnExp) {
      btnExp.onclick = () => {
        if (!sessionUnsavedLog.length) return showToast("目前尚無可匯出的會議內容");
        const content = sessionUnsavedLog.map((x) => `[${x.ts}] ${x.zh}\n(${x.orig})`).join("\n\n");
        triggerDownload(content, `meeting_${formatDateStr(new Date())}.txt`);
      };
    }

    const sendQuickLive = async () => {
      const inp = document.getElementById("quickLiveText");
      const val = inp.value.trim();
      if (!val) return;
      try {
        const zh = await translateText(val, null, null, {
          slot: "live-txt",
          updatePin: true,
          onRefined: (r) => { document.getElementById("stageZh").textContent = r; }
        });
        document.getElementById("stageZh").textContent = zh;
        document.getElementById("stageOrig").textContent = val;
        sessionUnsavedLog.push({ ts: formatTimestampShort(), orig: val, zh });
        appendMeetingRow(val, zh);
        inp.value = "";
      } catch (e) {
        if (e.name !== "AbortError") showToast("翻譯失敗，請檢查網路");
      }
    };
    document.getElementById("btnQuickLiveSend").onclick = sendQuickLive;
    document.getElementById("quickLiveText").onkeydown = (e) => {
      if (e.key === "Enter") { e.preventDefault(); sendQuickLive(); }
    };
  } else if (toolKey === "conv" || toolKey === "phone") {
    const isPhone = toolKey === "phone";
    body.innerHTML = `
      <div id="chatStream" class="chat-stream">
        <div class="chat-bubble">${isPhone ? "電話雙向即時互譯模式：支援語音自動朗讀給對方聽與快捷禮貌用語" : "輸入文字或點「語音」，支援雙向即時互譯與一鍵朗讀／複製"}</div>
      </div>
      ${isPhone ? `
        <div class="btn-row mt-8">
          <button type="button" class="mini-icon-btn quick-phrase" data-txt="請稍等一下，我正在使用翻譯軟體">稍等一下</button>
          <button type="button" class="mini-icon-btn quick-phrase" data-txt="可以請您再說一次慢一點嗎？">請再說一次</button>
          <button type="button" class="mini-icon-btn quick-phrase" data-txt="謝謝您的協助，我了解了">謝謝了解</button>
        </div>
      ` : ""}
      <textarea id="convText" class="dark-textarea mt-10" rows="2" placeholder="輸入要翻譯的內容（Enter 送出）..."></textarea>
      <div class="btn-row">
        <button type="button" id="btnToZh" class="grad-action-btn emerald">${framedIcon("send")}<span>外文轉繁中</span></button>
        <button type="button" id="btnToForeign" class="grad-action-btn blue">${framedIcon("speaker")}<span>繁中轉外文</span></button>
        <button type="button" id="btnConvMic" class="grad-action-btn rose">${framedIcon("mic")}<span>語音</span></button>
      </div>
    `;

    let convBusy = false;
    const appendChat = (orig, translated, isMine, speakLang) => {
      const box = document.getElementById("chatStream");
      const item = document.createElement("div");
      item.className = `chat-bubble ${isMine ? "mine" : ""}`;
      item.innerHTML = `
        <div style="font-size:15px;font-weight:700;color:#fff;">${escapeHtml(translated)}</div>
        <div style="font-size:12px;color:#9ca3af;margin-top:3px;">${escapeHtml(orig)}</div>
        <div class="mini-action-row">
          <button type="button" class="mini-icon-btn bubble-speak">${framedIcon("speaker", "mini-icon-frame")}<span>朗讀</span></button>
          <button type="button" class="mini-icon-btn bubble-copy">${framedIcon("copy", "mini-icon-frame")}<span>複製</span></button>
        </div>
      `;
      item.querySelector(".bubble-speak").onclick = () => speakText(translated, speakLang);
      item.querySelector(".bubble-copy").onclick = () => {
        navigator.clipboard?.writeText(translated).then(() => showToast("已複製譯文")).catch(() => showToast("複製失敗"));
      };
      box.appendChild(item);
      box.scrollTop = box.scrollHeight;
      addRecord(TOOL_TITLES[toolKey], orig, translated);
    };

    const pickForeignLang = () => {
      if (prefs.srcLang !== "zh" && prefs.srcLang !== "auto") return prefs.srcLang;
      if (prefs.tgtLang !== "zh") return prefs.tgtLang;
      return "ja";
    };

    const runConv = async (toZh, forceText = null) => {
      if (convBusy) return;
      const inp = document.getElementById("convText");
      const txt = (forceText !== null ? forceText : inp.value).trim();
      if (!txt) return;
      convBusy = true;
      const btnZh = document.getElementById("btnToZh");
      const btnFg = document.getElementById("btnToForeign");
      btnZh.disabled = btnFg.disabled = true;
      try {
        if (toZh) {
          const sl = prefs.srcLang === "zh" ? "auto" : prefs.srcLang;
          const zh = await translateText(txt, sl, "zh");
          appendChat(txt, zh, false, "zh");
          if (prefs.autoSpeak || isPhone) speakText(zh, "zh");
        } else {
          const target = pickForeignLang();
          const out = await translateText(txt, "zh", target);
          appendChat(txt, out, true, target);
          if (prefs.autoSpeak || isPhone) speakText(out, target);
        }
        if (forceText === null) inp.value = "";
      } catch (_) {
        showToast("翻譯失敗，請檢查網路");
      } finally {
        convBusy = false;
        btnZh.disabled = btnFg.disabled = false;
      }
    };

    document.getElementById("btnToZh").onclick = () => runConv(true);
    document.getElementById("btnToForeign").onclick = () => runConv(false);
    document.getElementById("convText").onkeydown = (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        runConv(detectLikelyLang(e.target.value) !== "zh");
      }
    };

    body.querySelectorAll(".quick-phrase").forEach((btn) => {
      btn.onclick = () => runConv(false, btn.dataset.txt);
    });

    document.getElementById("btnConvMic").onclick = () => {
      const btn = document.getElementById("btnConvMic");
      if (isListening) {
        stopAllStreams();
        btn.innerHTML = `${framedIcon("mic")}<span>語音</span>`;
        return;
      }
      btn.innerHTML = `${framedIcon("stop")}<span>停止</span>`;
      const sl = prefs.srcLang === "zh" ? "ja" : prefs.srcLang;
      startContinuousSpeech((zh, orig, isFinal) => {
        if (isFinal && zh) {
          appendChat(orig, zh, false, "zh");
          if (prefs.autoSpeak || isPhone) speakText(zh, "zh");
        }
      }, sl, null, "conv");
    };
  } else if (toolKey === "image" || toolKey === "scan") {
    const isScan = toolKey === "scan";
    body.innerHTML = `
      ${isScan
        ? `<video id="scanVideo" autoplay playsinline muted style="width:100%;max-height:190px;border-radius:12px;background:#000;object-fit:cover;"></video>`
        : `<img id="imgPreview" class="hidden" style="width:100%;max-height:180px;object-fit:contain;border-radius:10px;background:#0c0e14;" />`
      }
      <div class="btn-row">
        ${isScan ? `
          <button type="button" id="btnGrantCam" class="grad-action-btn blue">${framedIcon("lock")}<span>請求權限</span></button>
          <button type="button" id="btnSnapScan" class="grad-action-btn emerald">${framedIcon("scan")}<span>擷取翻譯</span></button>
          <label class="grad-action-btn rose">${framedIcon("camera")}<span>系統相機</span><input type="file" id="imgCamInput" accept="image/*" capture="environment" style="display:none;" /></label>
        ` : `
          <label class="grad-action-btn emerald">${framedIcon("image")}<span>選擇圖片 / 截圖</span><input type="file" id="imgFileInput" accept="image/*" style="display:none;" /></label>
          <label class="grad-action-btn blue">${framedIcon("camera")}<span>拍照辨識</span><input type="file" id="imgCamInput" accept="image/*" capture="environment" style="display:none;" /></label>
        `}
      </div>
      <div class="subtitle-stage-box mt-10">
        <div id="stageZh" class="stage-zh" style="font-size:${fontPx}">${isScan ? "正在準備相機..." : "選擇截圖或拍照後辨識並翻譯"}</div>
      </div>
      <div class="field-label mt-8">辨識原文（若少數文字有誤，可直接修改後點重翻）</div>
      <textarea id="ocrEditInput" class="dark-textarea mt-6" rows="2" placeholder="OCR 辨識文字會顯示於此..."></textarea>
      <div class="btn-row">
        <button type="button" id="btnRetranslateOcr" class="outline-btn">${framedIcon("refresh", "mini-icon-frame")}<span>修正後重新翻譯</span></button>
        <button type="button" id="btnCopyOcrZh" class="outline-btn">${framedIcon("copy", "mini-icon-frame")}<span>複製譯文</span></button>
      </div>
    `;

    const statusEl = document.getElementById("stageZh");
    const editEl = document.getElementById("ocrEditInput");

    const handleOcrSource = async (src, previewBlob = null) => {
      if (previewBlob && !isScan) {
        const prev = document.getElementById("imgPreview");
        revokeUrl(activeImgObjUrl);
        activeImgObjUrl = URL.createObjectURL(previewBlob);
        prev.src = activeImgObjUrl;
        prev.classList.remove("hidden");
      }
      const extracted = await runSmartOcr(src, (msg) => {
        statusEl.textContent = msg;
      });
      if (!extracted) {
        statusEl.textContent = "未辨識到清晰文字，請靠近一點或手動輸入上方原文";
        return;
      }
      editEl.value = extracted;
      const zh = await translateText(extracted, null, null, { slot: "ocr" });
      statusEl.textContent = zh;
      addRecord(TOOL_TITLES[toolKey], extracted, zh);
    };

    if (isScan) {
      const videoEl = document.getElementById("scanVideo");
      initCameraPreview(videoEl, statusEl);
      document.getElementById("btnGrantCam").onclick = () => initCameraPreview(videoEl, statusEl);
      document.getElementById("btnSnapScan").onclick = () => {
        if (!videoEl.videoWidth) {
          statusEl.textContent = "相機尚未就緒，請先點「請求權限」或改用「系統相機」";
          return;
        }
        const canvas = document.createElement("canvas");
        canvas.width = videoEl.videoWidth;
        canvas.height = videoEl.videoHeight;
        canvas.getContext("2d").drawImage(videoEl, 0, 0);
        handleOcrSource(canvas);
      };
    } else {
      document.getElementById("imgFileInput").onchange = (e) => {
        if (e.target.files[0]) handleOcrSource(e.target.files[0], e.target.files[0]);
      };
    }

    document.getElementById("imgCamInput").onchange = (e) => {
      if (e.target.files[0]) handleOcrSource(e.target.files[0], e.target.files[0]);
    };

    document.getElementById("btnRetranslateOcr").onclick = async () => {
      const fixed = editEl.value.trim();
      if (!fixed) return showToast("請先輸入或辨識原文");
      const zh = await translateText(fixed, null, null, { slot: "ocr" });
      statusEl.textContent = zh;
      addRecord(TOOL_TITLES[toolKey], fixed, zh);
    };
    document.getElementById("btnCopyOcrZh").onclick = () => {
      navigator.clipboard?.writeText(statusEl.textContent).then(() => showToast("已複製譯文")).catch(() => showToast("複製失敗"));
    };
  } else if (toolKey === "video" || toolKey === "audio") {
    const isVideo = toolKey === "video";
    const acceptType = isVideo ? "video/*" : "audio/*";
    const hasSttKey = Boolean(prefs.sttEndpoint && prefs.sttKey);
    body.innerHTML = `
      <div class="btn-row">
        <label class="grad-action-btn emerald">${framedIcon("folder")}<span>選擇${isVideo ? "影片" : "音訊"}檔</span><input type="file" id="mediaFileInput" accept="${acceptType}" style="display:none;" /></label>
        <label class="grad-action-btn blue">${framedIcon("subtitle")}<span>載入 .srt / .vtt / .lrc</span><input type="file" id="srtFileInput" accept=".srt,.vtt,.lrc,.txt" style="display:none;" /></label>
      </div>
      <div class="btn-row mt-8">
        <button type="button" id="btnSttDirect" class="grad-action-btn blue">${framedIcon("upload")}<span>${hasSttKey ? "直譯音檔文字 (STT)" : "直譯音檔（需填 STT Key）"}</span></button>
        <button type="button" id="btnExportSub" class="outline-btn hidden">${framedIcon("download", "mini-icon-frame")}<span>匯出雙語 .srt</span></button>
      </div>
      <div id="mediaPlayerWrap" class="mt-10"></div>
      <div id="mediaProgWrap" class="prog-wrap hidden"><div id="mediaProgFill" class="prog-fill"></div></div>
      <div class="subtitle-stage-box mt-10">
        <div id="stageZh" class="stage-zh" style="font-size:${fontPx}">匯入${isVideo ? "影片" : "音訊"}後，可搭配字幕檔 0ms 同步雙語、使用 STT 直譯，或開啟擴音聽寫</div>
        <div id="stageOrig" class="stage-orig"></div>
      </div>
      <div class="btn-row">
        <button type="button" id="btnMediaListen" class="grad-action-btn emerald">${framedIcon("mic")}<span>擴音聽寫</span></button>
        <button type="button" id="btnMediaStop" class="grad-action-btn rose">${framedIcon("stop")}<span>停止</span></button>
      </div>
      <div class="btn-row mt-8">
        <button type="button" class="mini-icon-btn media-rate" data-rate="0.75">0.75x</button>
        <button type="button" class="mini-icon-btn media-rate" data-rate="1">1.0x</button>
        <button type="button" class="mini-icon-btn media-rate" data-rate="1.25">1.25x</button>
      </div>
      <div class="tip-line">說明：瀏覽器無法直接讀取檔案音軌給內建語音辨識；無字幕檔時，可至「我 → 進階 API 設定」填入 Whisper 相容 STT Key 直接轉譯音檔，或用「擴音聽寫」透過麥克風收音。</div>
      <div id="mediaCueList" class="cue-list hidden"></div>
    `;

    let selectedFile = null;
    let cues = [];
    let lastCueIdx = -1;
    let activeMediaEl = null;

    const renderCueList = () => {
      const box = document.getElementById("mediaCueList");
      if (!cues.length) {
        box.classList.add("hidden");
        return;
      }
      box.classList.remove("hidden");
      box.innerHTML = cues.map((c, i) => `
        <button type="button" class="cue-item" data-idx="${i}">
          <div class="cue-time">${formatSecLabel(c.start)}</div>
          <div class="cue-zh">${escapeHtml(c.zh || "翻譯中...")}</div>
          <div class="cue-orig">${escapeHtml(c.text)}</div>
        </button>
      `).join("");
      box.querySelectorAll(".cue-item").forEach((el) => {
        el.onclick = () => {
          const i = Number(el.dataset.idx);
          const cue = cues[i];
          if (cue && activeMediaEl) {
            activeMediaEl.currentTime = cue.start;
            activeMediaEl.play().catch(() => {});
          }
          if (cue) {
            document.getElementById("stageZh").textContent = cue.zh || cue.text;
            document.getElementById("stageOrig").textContent = cue.text;
          }
        };
      });
    };

    const batchPretranslateCues = async () => {
      mediaCancelFlag = false;
      const progWrap = document.getElementById("mediaProgWrap");
      const progFill = document.getElementById("mediaProgFill");
      progWrap.classList.remove("hidden");
      const sl = prefs.srcLang === "auto" ? "auto" : (prefs.srcLang === "zh" ? "zh-TW" : prefs.srcLang);
      const tl = prefs.tgtLang === "zh" ? "zh-TW" : prefs.tgtLang;
      const chunkSize = 10;
      for (let i = 0; i < cues.length; i += chunkSize) {
        if (mediaCancelFlag) break;
        const slice = cues.slice(i, i + chunkSize).map((c) => c.text);
        const translatedSlice = await translateLinesAligned(slice, sl, tl);
        for (let k = 0; k < translatedSlice.length; k++) {
          if (cues[i + k]) cues[i + k].zh = translatedSlice[k];
        }
        progFill.style.transform = `scaleX(${Math.min(1, (i + chunkSize) / cues.length).toFixed(2)})`;
        renderCueList();
      }
      progWrap.classList.add("hidden");
      document.getElementById("btnExportSub").classList.remove("hidden");
      document.getElementById("stageZh").textContent = `已完成 ${cues.length} 句雙語預先翻譯，播放時 0ms 同步顯示`;
    };

    document.getElementById("mediaFileInput").onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      selectedFile = file;
      revokeUrl(activeMediaObjUrl);
      activeMediaObjUrl = URL.createObjectURL(file);
      const wrap = document.getElementById("mediaPlayerWrap");
      wrap.innerHTML = isVideo
        ? `<video id="activeMediaEl" src="${activeMediaObjUrl}" controls playsinline style="width:100%;max-height:190px;border-radius:12px;background:#000;"></video>`
        : `<audio id="activeMediaEl" src="${activeMediaObjUrl}" controls style="width:100%;"></audio>`;

      activeMediaEl = document.getElementById("activeMediaEl");
      activeMediaEl.ontimeupdate = () => {
        if (!cues.length) return;
        const t = activeMediaEl.currentTime;
        const idx = cues.findIndex((c) => t >= c.start && t <= c.end);
        if (idx !== -1 && idx !== lastCueIdx) {
          lastCueIdx = idx;
          const cue = cues[idx];
          document.getElementById("stageOrig").textContent = cue.text;
          document.getElementById("stageZh").textContent = cue.zh || "翻譯中...";
          const listBox = document.getElementById("mediaCueList");
          listBox.querySelectorAll(".cue-item.active").forEach((el) => el.classList.remove("active"));
          const activeBtn = listBox.querySelector(`[data-idx="${idx}"]`);
          if (activeBtn) {
            activeBtn.classList.add("active");
            activeBtn.scrollIntoView({ block: "nearest", behavior: "smooth" });
          }
        }
      };
      showToast(`已載入：${file.name}`);
    };

    document.getElementById("srtFileInput").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const ext = (file.name.split(".").pop() || "").toLowerCase();
      cues = parseSubtitles(await file.text(), ext);
      if (!cues.length) {
        document.getElementById("stageZh").textContent = "無法解析此字幕檔，請確認為標準 .srt / .vtt / .lrc 格式";
        return;
      }
      lastCueIdx = -1;
      document.getElementById("stageZh").textContent = `已解析 ${cues.length} 句字幕，正在預先批次翻譯...`;
      await batchPretranslateCues();
    };

    document.getElementById("btnSttDirect").onclick = async () => {
      if (!prefs.sttEndpoint || !prefs.sttKey) {
        switchTab("me");
        const det = document.getElementById("apiDetailsBox");
        if (det) det.open = true;
        showToast("請先在此填入 STT 端點與 API Key");
        return;
      }
      if (!selectedFile) return showToast("請先選擇要轉譯的音訊或影片檔");
      if (selectedFile.size > 24 * 1024 * 1024) {
        return showToast("檔案超過 24MB，建議先壓縮為 mp3/m4a 再轉譯");
      }
      const btn = document.getElementById("btnSttDirect");
      btn.disabled = true;
      document.getElementById("stageZh").textContent = "正在上傳音檔進行 STT 語音轉文字...";
      try {
        const transcript = await transcribeAudioFileWithApi(selectedFile, selectedFile.name);
        if (!transcript) {
          document.getElementById("stageZh").textContent = "未偵測到有效語音內容";
          return;
        }
        document.getElementById("stageOrig").textContent = transcript;
        document.getElementById("stageZh").textContent = "正在精準翻譯轉錄全文...";
        const sl = prefs.srcLang === "auto" ? "auto" : (prefs.srcLang === "zh" ? "zh-TW" : prefs.srcLang);
        const tl = prefs.tgtLang === "zh" ? "zh-TW" : prefs.tgtLang;
        const lines = transcript.split(/(?<=[。！？.!?])\s+/).filter(Boolean);
        const zhLines = await translateLinesAligned(lines, sl, tl);
        const fullZh = zhLines.join("\n");
        document.getElementById("stageZh").textContent = fullZh;
        addRecord(TOOL_TITLES[toolKey], selectedFile.name, fullZh.slice(0, 120));
      } catch (err) {
        document.getElementById("stageZh").textContent = `直譯失敗：${err.message || "請確認端點、Key 或 CORS 設定"}`;
      } finally {
        btn.disabled = false;
      }
    };

    document.getElementById("btnExportSub").onclick = () => {
      if (!cues.length) return;
      const srtOut = cues.map((c, idx) => `${idx + 1}\n${formatSrtTime(c.start)} --> ${formatSrtTime(c.end)}\n${c.zh || ""}\n${c.text}`).join("\n\n");
      triggerDownload(srtOut, `bilingual_${prefs.tgtLang}.srt`);
    };

    body.querySelectorAll(".media-rate").forEach((btn) => {
      btn.onclick = () => {
        if (activeMediaEl) {
          activeMediaEl.playbackRate = Number(btn.dataset.rate || 1);
          showToast(`播放速度：${btn.dataset.rate}x`);
        }
      };
    });

    document.getElementById("btnMediaListen").onclick = () => {
      if (activeMediaEl && activeMediaEl.paused) {
        activeMediaEl.play().catch(() => {});
      }
      document.getElementById("stageZh").textContent = "擴音聽寫已啟動，請開啟手機喇叭讓麥克風收音...";
      startContinuousSpeech((zh, orig, isFinal) => {
        if (zh) document.getElementById("stageZh").textContent = zh;
        if (orig !== null) document.getElementById("stageOrig").textContent = orig;
        if (isFinal && zh) addRecord(TOOL_TITLES[toolKey], orig, zh);
      }, null, null, "media-mic");
    };

    document.getElementById("btnMediaStop").onclick = () => {
      mediaCancelFlag = true;
      stopAllStreams();
      if (activeMediaEl) activeMediaEl.pause();
    };
  } else if (toolKey === "doc") {
    body.innerHTML = `
      <label class="grad-action-btn emerald" style="width:100%;">
        ${framedIcon("file")}<span>選擇文件 (.txt / .srt / .vtt / .lrc / .md / .csv)</span>
        <input type="file" id="docFileInput" accept=".txt,.srt,.vtt,.lrc,.md,.csv" style="display:none;" />
      </label>
      <div id="docProgWrap" class="prog-wrap hidden"><div id="docProgFill" class="prog-fill"></div></div>
      <div class="subtitle-stage-box mt-10">
        <div id="stageZh" class="stage-zh" style="font-size:14px;max-height:190px;overflow:auto;">批次翻譯並自動校驗行數對齊，保留字幕時間軸與段落</div>
      </div>
      <div class="btn-row">
        <button type="button" id="btnDocCancel" class="grad-action-btn rose hidden">${framedIcon("stop")}<span>取消翻譯</span></button>
        <button type="button" id="btnDownloadDoc" class="grad-action-btn blue hidden">${framedIcon("download")}<span>下載譯文</span></button>
        <button type="button" id="btnDownloadBilingual" class="outline-btn hidden">${framedIcon("subtitle", "mini-icon-frame")}<span>雙語對照</span></button>
      </div>
    `;
    let translatedDocContent = "";
    let bilingualDocContent = "";
    let outBaseName = "translated";
    let outExt = "txt";

    document.getElementById("btnDocCancel").onclick = () => {
      docCancelFlag = true;
      showToast("已中止翻譯");
    };

    document.getElementById("docFileInput").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      docCancelFlag = false;

      const dotIdx = file.name.lastIndexOf(".");
      outBaseName = dotIdx > 0 ? file.name.slice(0, dotIdx) : file.name;
      outExt = dotIdx > 0 ? file.name.slice(dotIdx + 1).toLowerCase() : "txt";

      const raw = (await file.text()).replace(/^\uFEFF/, "");
      const lines = raw.split(/\r?\n/);
      const outLines = [...lines];
      const biLines = [...lines];

      const batchIndices = [];
      const batchTexts = [];
      for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trim();
        const nextLine = (lines[i + 1] || "").trim();
        const isSrtIndex = /^\d+$/.test(trimmed) && nextLine.includes("-->");
        const isSkip = !trimmed ||
          isSrtIndex ||
          trimmed.includes("-->") ||
          /^(WEBVTT|NOTE|STYLE|REGION)\b/i.test(trimmed) ||
          /^https?:\/\/\S+$/.test(trimmed);
        if (!isSkip) {
          batchIndices.push(i);
          batchTexts.push(trimmed);
        }
      }

      if (!batchTexts.length) {
        document.getElementById("stageZh").textContent = "檔案內沒有可翻譯的文字行";
        return;
      }

      const progWrap = document.getElementById("docProgWrap");
      const progFill = document.getElementById("docProgFill");
      const btnCancel = document.getElementById("btnDocCancel");
      progWrap.classList.remove("hidden");
      btnCancel.classList.remove("hidden");
      document.getElementById("btnDownloadDoc").classList.add("hidden");
      document.getElementById("btnDownloadBilingual").classList.add("hidden");

      const sl = prefs.srcLang === "auto" ? "auto" : (prefs.srcLang === "zh" ? "zh-TW" : prefs.srcLang);
      const tl = prefs.tgtLang === "zh" ? "zh-TW" : prefs.tgtLang;
      const chunkSize = 10;

      for (let start = 0; start < batchTexts.length; start += chunkSize) {
        if (docCancelFlag) break;
        const sliceTexts = batchTexts.slice(start, start + chunkSize);
        document.getElementById("stageZh").textContent = `翻譯進度：${Math.min(start + chunkSize, batchTexts.length)} / ${batchTexts.length} 行（${file.name}）`;
        const translatedSlice = await translateLinesAligned(sliceTexts, sl, tl);
        for (let k = 0; k < sliceTexts.length; k++) {
          const targetIdx = batchIndices[start + k];
          const zhLine = translatedSlice[k] ?? sliceTexts[k];
          outLines[targetIdx] = zhLine;
          biLines[targetIdx] = `${zhLine}\n${sliceTexts[k]}`;
        }
        progFill.style.transform = `scaleX(${Math.min(1, (start + chunkSize) / batchTexts.length).toFixed(2)})`;
      }

      progWrap.classList.add("hidden");
      btnCancel.classList.add("hidden");

      if (!docCancelFlag) {
        translatedDocContent = outLines.join("\n");
        bilingualDocContent = biLines.join("\n");
        document.getElementById("stageZh").textContent = translatedDocContent.slice(0, 750);
        document.getElementById("btnDownloadDoc").classList.remove("hidden");
        document.getElementById("btnDownloadBilingual").classList.remove("hidden");
        addRecord("文件翻譯", file.name, translatedDocContent.slice(0, 80));
      } else {
        document.getElementById("stageZh").textContent = "已取消文件翻譯";
      }
    };

    document.getElementById("btnDownloadDoc").onclick = () => {
      triggerDownload(translatedDocContent, `${outBaseName}.${prefs.tgtLang}.${outExt}`);
    };
    document.getElementById("btnDownloadBilingual").onclick = () => {
      triggerDownload(bilingualDocContent, `${outBaseName}.bilingual.${outExt}`);
    };
  } else {
    // 劃詞翻譯（修復手機反白選取偵測與剪貼簿容錯）
    body.innerHTML = `
      <textarea id="selInput" class="dark-textarea" rows="3" placeholder="貼上外文後，可用手指反白任一單字或片語，即自動翻譯選取部分..."></textarea>
      <div class="btn-row">
        <button type="button" id="btnPasteSel" class="grad-action-btn blue">${framedIcon("clipboard")}<span>貼上</span></button>
        <button type="button" id="btnRunSel" class="grad-action-btn emerald">${framedIcon("send")}<span>翻譯</span></button>
        <button type="button" id="btnSpeakSel" class="outline-btn">${framedIcon("speaker", "mini-icon-frame")}<span>朗讀</span></button>
        <button type="button" id="btnCopySel" class="outline-btn">${framedIcon("copy", "mini-icon-frame")}<span>複製</span></button>
        <button type="button" id="btnSaveGlossary" class="grad-action-btn rose">${framedIcon("star")}<span>存詞彙</span></button>
      </div>
      <div class="subtitle-stage-box mt-10">
        <div id="stageZh" class="stage-zh" style="font-size:${fontPx}">整段或反白劃詞譯文將顯示於此...</div>
        <div id="stageOrig" class="stage-orig"></div>
      </div>
    `;
    const selInput = document.getElementById("selInput");
    let debounceTimer = null;
    let lastTargetSource = "";

    const runSelectionOrFull = async (force = false) => {
      const start = selInput.selectionStart;
      const end = selInput.selectionEnd;
      const selectedPart = start !== end ? selInput.value.slice(start, end).trim() : "";
      const targetText = selectedPart || selInput.value.trim();
      if (!targetText || (!force && targetText === lastTargetSource)) return;
      lastTargetSource = targetText;
      try {
        const zh = await translateText(targetText, null, null, {
          slot: "sel",
          onRefined: (r) => { document.getElementById("stageZh").textContent = r; }
        });
        document.getElementById("stageZh").textContent = zh;
        document.getElementById("stageOrig").textContent = selectedPart ? `劃詞選取：${selectedPart}` : targetText;
      } catch (e) {
        if (e.name !== "AbortError") showToast("翻譯失敗，請檢查網路");
      }
    };

    selInput.oninput = () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => runSelectionOrFull(false), 320);
    };

    selectionListener = () => {
      if (document.activeElement !== selInput) return;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => runSelectionOrFull(false), 260);
    };
    document.addEventListener("selectionchange", selectionListener);

    document.getElementById("btnRunSel").onclick = () => runSelectionOrFull(true);

    document.getElementById("btnPasteSel").onclick = async () => {
      try {
        if (!navigator.clipboard || !navigator.clipboard.readText) throw new Error("NO_CLIP");
        const clip = await navigator.clipboard.readText();
        setPermBadge("statusPermClip", "granted");
        if (clip) {
          selInput.value = clip;
          await runSelectionOrFull(true);
          addRecord("劃詞翻譯", clip, document.getElementById("stageZh").textContent);
        }
      } catch (_) {
        selInput.focus();
        showToast("目前環境限制讀取剪貼簿，請長按輸入框手動貼上");
      }
    };

    document.getElementById("btnSpeakSel").onclick = () => {
      const txt = lastTargetSource || selInput.value.trim();
      speakText(txt, detectLikelyLang(txt));
    };

    document.getElementById("btnCopySel").onclick = () => {
      navigator.clipboard?.writeText(document.getElementById("stageZh").textContent).then(() => showToast("已複製譯文")).catch(() => showToast("複製失敗"));
    };

    document.getElementById("btnSaveGlossary").onclick = () => {
      const orig = (lastTargetSource || selInput.value).trim();
      const zh = document.getElementById("stageZh").textContent.trim();
      if (!orig || !zh || orig.length > 24 || orig.includes("=")) {
        return showToast("請先反白 24 字以內的詞彙再儲存");
      }
      const existing = parseGlossaryEntries();
      if (existing.some(([k]) => k === orig)) {
        return showToast(`詞彙「${orig}」已存在`);
      }
      prefs.glossary = `${prefs.glossary.trim()}\n${orig}=${zh}`;
      document.getElementById("glossaryInput").value = prefs.glossary;
      savePrefs();
      showToast(`已新增詞彙：${orig} = ${zh}`);
    };
  }
}

// ==========================================
// 輕量化瀑布入場（僅初回執行，不觸發強制重排）
// ==========================================
function runInitialWaterfallOnce() {
  const grid = document.getElementById("featureGrid");
  if (!grid) return;
  grid.querySelectorAll(".tile-card").forEach((tile) => {
    const row = Number(tile.dataset.row || 1);
    const col = Number(tile.dataset.col || 1);
    tile.style.setProperty("--wf-delay", `${(3 - row) * 55 + (col - 1) * 24}ms`);
  });
  grid.classList.add("wf-ready");
  setTimeout(() => grid.classList.remove("wf-ready"), 650);
}

// ==========================================
// 紀錄／歷史／日曆渲染（僅更新當前可見分頁）
// ==========================================
function createRecordRowHTML(rec) {
  const iconName = getRecordIconName(rec.type);
  return `
    <div class="record-item" data-id="${escapeHtml(rec.id)}">
      <span class="record-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          ${ICON_PATHS[iconName]}
        </svg>
      </span>
      <div class="record-info">
        <div class="record-title">${escapeHtml(rec.title)}</div>
        <div class="record-sub">${escapeHtml(rec.type)} • ${escapeHtml(rec.zh)}</div>
      </div>
    </div>
  `;
}

function bindRecordItemClicks(container) {
  container.querySelectorAll(".record-item").forEach((el) => {
    el.onclick = () => openRecordModal(el.dataset.id);
  });
}

function openRecordModal(recId) {
  const rec = records.find((r) => r.id === recId);
  if (!rec) return;
  activeModalRecordId = recId;
  document.getElementById("modalTypeBadge").textContent = rec.type;
  document.getElementById("modalTitleInput").value = rec.title;
  document.getElementById("modalZhText").textContent = rec.zh;
  document.getElementById("modalOrigText").textContent = rec.orig;
  document.getElementById("recordModal").classList.remove("hidden");
}

function renderRecentRecords() {
  const container = document.getElementById("recentList");
  const top3 = records.slice(0, 3);
  container.innerHTML = top3.length
    ? top3.map(createRecordRowHTML).join("")
    : `<div class="record-sub">尚無翻譯記錄，點擊上方功能卡片開始使用</div>`;
  bindRecordItemClicks(container);
}

function renderHistoryList() {
  const kw = (document.getElementById("historySearch")?.value || "").trim().toLowerCase();
  const filtered = kw
    ? records.filter((r) => r.title.toLowerCase().includes(kw) || r.zh.toLowerCase().includes(kw) || r.orig.toLowerCase().includes(kw))
    : records;
  const container = document.getElementById("fullHistoryList");
  container.innerHTML = filtered.length
    ? filtered.map(createRecordRowHTML).join("")
    : `<div class="record-sub">找不到符合的歷史記錄</div>`;
  bindRecordItemClicks(container);
}

function renderCalendar() {
  document.getElementById("calendarMonthLabel").textContent = `${calYear}年 ${calMonth + 1}月`;
  const grid = document.getElementById("calendarGrid");
  const firstDay = new Date(calYear, calMonth, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const activeDates = new Set(records.map((r) => r.date));

  let html = "";
  for (let i = 0; i < firstDay; i++) html += `<div></div>`;
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isSel = dateStr === selectedCalDate;
    const hasRec = activeDates.has(dateStr);
    html += `
      <div class="cal-cell ${isSel ? "selected" : ""}" data-date="${dateStr}">
        <span>${d}</span>
        ${hasRec ? '<span class="cal-dot"></span>' : ""}
      </div>
    `;
  }
  grid.innerHTML = html;

  grid.querySelectorAll(".cal-cell").forEach((cell) => {
    cell.onclick = () => {
      selectedCalDate = cell.dataset.date;
      renderCalendar();
    };
  });

  document.getElementById("selectedDateTitle").textContent = `${selectedCalDate} 的翻譯記錄`;
  const dayRecs = records.filter((r) => r.date === selectedCalDate);
  const dayBox = document.getElementById("calendarDayRecords");
  dayBox.innerHTML = dayRecs.length
    ? dayRecs.map(createRecordRowHTML).join("")
    : `<div class="record-sub">當日無翻譯記錄</div>`;
  bindRecordItemClicks(dayBox);
}

function syncEngineBadges() {
  const modeMeta = {
    fast: { icon: "bolt", full: "極速神經模式", short: "極速神經" },
    hybrid: { icon: "sparkles", full: "雙階段潤飾", short: "雙階段" },
    custom: { icon: "cpu", full: "自訂 LLM 精準", short: "自訂 LLM" }
  };
  const info = modeMeta[prefs.engineMode] || modeMeta.fast;
  const topBtn = document.getElementById("btnModelToggle");
  const wsTag = document.getElementById("wsEngineTag");
  const selEl = document.getElementById("selEngineMode");
  if (topBtn) topBtn.innerHTML = `${framedIcon(info.icon, "mini-icon-frame")}<span>${info.full}</span>`;
  if (wsTag) wsTag.textContent = info.short;
  if (selEl && selEl.value !== prefs.engineMode) selEl.value = prefs.engineMode;
}

function switchTab(tabName) {
  currentTab = tabName;
  document.querySelectorAll(".tab-view").forEach((v) => v.classList.remove("active"));
  document.getElementById(`tab-${tabName}`).classList.add("active");
  document.querySelectorAll(".nav-item").forEach((n) => {
    n.classList.toggle("active", n.dataset.tab === tabName);
  });
  renderActiveTabIfDirty();
  if (tabName === "me") {
    refreshPermissionBadges();
    updateCacheLabel();
  }
}

// ==========================================
// 啟動與事件綁定
// ==========================================
document.addEventListener("DOMContentLoaded", () => {
  runInitialWaterfallOnce();
  syncEngineBadges();
  updateCacheLabel();
  renderRecentRecords();
  dirtyTabs.home = false;

  // 背景分頁時釋放高耗資源（不中斷懸浮窗與原生擷取）
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (cameraStream) {
        cameraStream.getTracks().forEach((t) => t.stop());
        cameraStream = null;
      }
      if (vuTimer) {
        clearInterval(vuTimer);
        vuTimer = null;
      }
    }
  });
  window.addEventListener("pagehide", () => {
    flushUnsavedSession();
    stopAllStreams();
    revokeUrl(activeImgObjUrl);
    revokeUrl(activeMediaObjUrl);
  });

  // 權限按鈕
  document.getElementById("btnRequestAllPerms").onclick = async () => {
    const btn = document.getElementById("btnRequestAllPerms");
    btn.disabled = true;
    btn.innerHTML = `${framedIcon("lock")}<span>正在請求系統授權...</span>`;
    await requestExplicitPermissions(true, true);
    btn.innerHTML = `${framedIcon("lock")}<span>立即向系統請求全部權限</span>`;
    btn.disabled = false;
  };

  // 引擎模式切換
  const cycleOrder = ["fast", "hybrid", "custom"];
  document.getElementById("btnModelToggle").onclick = () => {
    const nextIdx = (cycleOrder.indexOf(prefs.engineMode) + 1) % cycleOrder.length;
    const nextMode = cycleOrder[nextIdx];
    if (nextMode === "custom" && (!prefs.llmEndpoint || !prefs.llmKey)) {
      showToast("尚未填入自訂 LLM API，將暫用神經翻譯");
    }
    prefs.engineMode = nextMode;
    savePrefs();
  };

  document.getElementById("selEngineMode").onchange = (e) => {
    prefs.engineMode = e.target.value;
    if (prefs.engineMode === "custom" && (!prefs.llmEndpoint || !prefs.llmKey)) {
      const det = document.getElementById("apiDetailsBox");
      if (det) det.open = true;
      showToast("請於下方填入自訂 LLM 端點與 Key");
    }
    savePrefs();
  };

  // 語言列
  const srcSel = document.getElementById("quickSrcLang");
  const tgtSel = document.getElementById("quickTgtLang");
  srcSel.value = prefs.srcLang;
  tgtSel.value = prefs.tgtLang;
  srcSel.onchange = () => { prefs.srcLang = srcSel.value; savePrefs(); };
  tgtSel.onchange = () => { prefs.tgtLang = tgtSel.value; savePrefs(); };

  document.getElementById("btnSwapLang").onclick = () => {
    if (srcSel.value === "auto") {
      srcSel.value = tgtSel.value;
      tgtSel.value = srcSel.value === "zh" ? "ja" : "zh";
    } else {
      const tmp = srcSel.value;
      srcSel.value = tgtSel.value;
      tgtSel.value = tmp;
    }
    prefs.srcLang = srcSel.value;
    prefs.tgtLang = tgtSel.value;
    savePrefs();
  };

  // 首頁功能卡片與關閉工作區
  document.querySelectorAll(".tile-card").forEach((btn) => {
    btn.onclick = () => openWorkspace(btn.dataset.tool);
  });

  document.getElementById("btnCloseWorkspace").onclick = () => {
    flushUnsavedSession();
    stopAllStreams();
    revokeUrl(activeImgObjUrl);
    revokeUrl(activeMediaObjUrl);
    activeImgObjUrl = null;
    activeMediaObjUrl = null;
    document.getElementById("workspaceCard").classList.add("hidden");
    document.querySelectorAll(".tile-card").forEach((el) => el.classList.remove("active-tool"));
  };

  // 懸浮條
  document.getElementById("btnPinOrig").onclick = () => {
    prefs.showOrig = !prefs.showOrig;
    document.getElementById("btnPinOrig").textContent = prefs.showOrig ? "原文:開" : "原文:關";
    savePrefs();
    updatePinnedBar(null, document.getElementById("pinnedOrig").textContent);
  };
  document.getElementById("btnPinFont").onclick = () => {
    prefs.fontSize = (prefs.fontSize + 1) % 3;
    const labels = ["字:小", "字:中", "字:大"];
    const sizes = ["14px", "16px", "20px"];
    document.getElementById("btnPinFont").textContent = labels[prefs.fontSize];
    document.getElementById("pinnedZh").style.fontSize = sizes[prefs.fontSize];
    savePrefs();
  };
  document.getElementById("btnPinClose").onclick = () => {
    document.getElementById("pinnedSubtitleBar").classList.add("hidden");
    closePipWindowSafely();
  };

  // 導覽列
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.onclick = () => switchTab(btn.dataset.tab);
  });
  document.getElementById("btnGoHistory").onclick = () => switchTab("history");

  // 歷史搜尋（防抖 180ms 降低 CPU）
  let histDebounce = null;
  document.getElementById("historySearch").oninput = () => {
    clearTimeout(histDebounce);
    histDebounce = setTimeout(renderHistoryList, 180);
  };

  // 清空全部（防誤觸兩段確認）
  const btnClearHist = document.getElementById("btnClearHistory");
  let clearArmed = false;
  btnClearHist.onclick = () => {
    if (!clearArmed) {
      clearArmed = true;
      btnClearHist.innerHTML = `${framedIcon("alert", "mini-icon-frame")}<span>再按確認清空</span>`;
      clearTimeout(clearConfirmTimer);
      clearConfirmTimer = setTimeout(() => {
        clearArmed = false;
        btnClearHist.innerHTML = `${framedIcon("trash", "mini-icon-frame")}<span>清空全部</span>`;
      }, 3000);
      return;
    }
    clearArmed = false;
    clearTimeout(clearConfirmTimer);
    records = [];
    saveRecords();
    btnClearHist.innerHTML = `${framedIcon("trash", "mini-icon-frame")}<span>清空全部</span>`;
    showToast("已清空全部歷史記錄");
  };

  // 日曆切換
  document.getElementById("btnPrevMonth").onclick = () => {
    calMonth--;
    if (calMonth < 0) { calMonth = 11; calYear--; }
    renderCalendar();
  };
  document.getElementById("btnNextMonth").onclick = () => {
    calMonth++;
    if (calMonth > 11) { calMonth = 0; calYear++; }
    renderCalendar();
  };

  // 設定頁按鈕
  const btnPrefOrig = document.getElementById("btnPrefOrig");
  btnPrefOrig.textContent = prefs.showOrig ? "已開啟" : "已關閉";
  btnPrefOrig.classList.toggle("active", prefs.showOrig);
  btnPrefOrig.onclick = () => {
    prefs.showOrig = !prefs.showOrig;
    btnPrefOrig.textContent = prefs.showOrig ? "已開啟" : "已關閉";
    btnPrefOrig.classList.toggle("active", prefs.showOrig);
    savePrefs();
  };

  const btnAutoSpeak = document.getElementById("btnPrefAutoSpeak");
  btnAutoSpeak.textContent = prefs.autoSpeak ? "已開啟" : "已關閉";
  btnAutoSpeak.classList.toggle("active", prefs.autoSpeak);
  btnAutoSpeak.onclick = () => {
    prefs.autoSpeak = !prefs.autoSpeak;
    btnAutoSpeak.textContent = prefs.autoSpeak ? "已開啟" : "已關閉";
    btnAutoSpeak.classList.toggle("active", prefs.autoSpeak);
    savePrefs();
  };

  document.querySelectorAll("#prefFontGroup .outline-btn").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.size) === prefs.fontSize);
    btn.onclick = () => {
      prefs.fontSize = Number(btn.dataset.size);
      document.querySelectorAll("#prefFontGroup .outline-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      savePrefs();
    };
  });

  document.getElementById("btnClearCache").onclick = () => {
    translateCache.clear();
    updateCacheLabel();
    showToast("已清除翻譯快取");
  };

  // 載入／儲存進階 API 設定
  document.getElementById("sttEndpointInput").value = prefs.sttEndpoint;
  document.getElementById("sttModelInput").value = prefs.sttModel;
  document.getElementById("sttKeyInput").value = prefs.sttKey;
  document.getElementById("llmEndpointInput").value = prefs.llmEndpoint;
  document.getElementById("llmModelInput").value = prefs.llmModel;
  document.getElementById("llmKeyInput").value = prefs.llmKey;
  document.getElementById("ocrKeyInput").value = prefs.ocrKey;

  document.getElementById("btnSaveApiCfg").onclick = () => {
    prefs.sttEndpoint = document.getElementById("sttEndpointInput").value.trim();
    prefs.sttModel = document.getElementById("sttModelInput").value.trim() || "whisper-1";
    prefs.sttKey = document.getElementById("sttKeyInput").value.trim();
    prefs.llmEndpoint = document.getElementById("llmEndpointInput").value.trim();
    prefs.llmModel = document.getElementById("llmModelInput").value.trim();
    prefs.llmKey = document.getElementById("llmKeyInput").value.trim();
    prefs.ocrKey = document.getElementById("ocrKeyInput").value.trim();
    savePrefs();
    showToast("已儲存本機 API 設定");
  };

  const glossaryInput = document.getElementById("glossaryInput");
  glossaryInput.value = prefs.glossary;
  glossaryInput.oninput = () => {
    prefs.glossary = glossaryInput.value;
    savePrefs();
    translateCache.clear();
    updateCacheLabel();
  };

  // 詳情彈窗
  const closeModalAndSave = () => {
    if (activeModalRecordId) {
      const rec = records.find((r) => r.id === activeModalRecordId);
      const newTitle = document.getElementById("modalTitleInput").value.trim();
      if (rec && newTitle && newTitle !== rec.title) {
        rec.title = newTitle;
        saveRecords();
      }
    }
    document.getElementById("recordModal").classList.add("hidden");
  };
  document.getElementById("btnCloseModal").onclick = closeModalAndSave;
  document.getElementById("modalTitleInput").onkeydown = (e) => {
    if (e.key === "Enter") closeModalAndSave();
  };
  document.getElementById("recordModal").onclick = (e) => {
    if (e.target.id === "recordModal") closeModalAndSave();
  };
  document.getElementById("btnModalSpeak").onclick = () => {
    speakText(document.getElementById("modalZhText").textContent, prefs.tgtLang);
  };
  document.getElementById("btnModalCopy").onclick = () => {
    const copyBtn = document.getElementById("btnModalCopy");
    navigator.clipboard?.writeText(document.getElementById("modalZhText").textContent)
      .then(() => {
        copyBtn.innerHTML = `${framedIcon("check")}<span>已複製</span>`;
        setTimeout(() => { copyBtn.innerHTML = `${framedIcon("copy")}<span>複製</span>`; }, 1200);
      })
      .catch(() => showToast("複製失敗"));
  };
  document.getElementById("btnModalDelete").onclick = () => {
    records = records.filter((r) => r.id !== activeModalRecordId);
    saveRecords();
    document.getElementById("recordModal").classList.add("hidden");
    showToast("已刪除記錄");
  };
});
