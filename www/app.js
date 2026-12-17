const STORAGE_RECORDS = "oshi_records_v3";
const STORAGE_PREFS = "oshi_prefs_v3";

const defaultPrefs = {
  srcLang: "ja",
  tgtLang: "zh",
  engineMode: "ai",
  showOrig: true,
  fontSize: 1,
  glossary: "推し=我推\nスパチャ=SC超級留言\nてぇてぇ=尊死\n草=笑死"
};

let prefs = { ...defaultPrefs, ...JSON.parse(localStorage.getItem(STORAGE_PREFS) || "{}") };
let records = JSON.parse(localStorage.getItem(STORAGE_RECORDS) || "null") || [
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

// 統一邊框化 SVG 線條圖示庫（取代全部 Emoji）
const ICON_PATHS = {
  cpu: `<rect x="6" y="6" width="12" height="12" rx="2.5"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>`,
  bolt: `<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/>`,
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
  radio: `<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>`
};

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

const colloquialRules = [
  [/マジで/g, "本当に"],
  [/めっちゃ|めっさ/g, "とても"],
  [/やばい|ヤバい/g, "すごい"],
  [/てぇてぇ/g, "尊死"],
  [/スパチャ/g, "SC超級留言"],
  [/配信/g, "ライブ配信"],
  [/推し/g, "一番好きな推し"],
  [/初見/g, "初めて見に来た"],
  [/お疲れ様です|おつかれさま/g, "お疲れ様"],
  [/えっと|あのー|なんか|そのー/g, ""],
  [/진짜/g, "真的"],
  [/대박/g, "太厲害了"],
  [/헐/g, "天啊"],
  [/ㅋㅋ+/g, "哈哈"]
];

const twLocalizationMap = [
  ["视频", "影片"],
  ["软件", "軟體"],
  ["硬件", "硬體"],
  ["网络", "網路"],
  ["默认", "預設"],
  ["信息", "訊息"],
  ["屏幕", "螢幕"],
  ["点赞", "按讚"],
  ["评论", "留言"],
  ["关注", "追蹤"],
  ["博主", "推主"],
  ["直播间", "直播間"],
  ["刷屏", "洗版"],
  ["高清", "高畫質"],
  ["牛逼", "超強"],
  ["卧槽", "天啊"],
  ["早上好", "早安"],
  ["晚上好", "晚安"]
];

const translateCache = new Map();
let activeTool = null;
let speechRec = null;
let isListening = false;
let micStream = null;
let audioCtx = null;
let vuRaf = null;
let cameraStream = null;
let pipWin = null;
let activeModalRecordId = null;

const today = new Date();
let calYear = today.getFullYear();
let calMonth = today.getMonth();
let selectedCalDate = formatDateStr(today);

// ==========================================
// 裝置權限檢查與主動向系統請求授權模組
// ==========================================
async function refreshPermissionBadges() {
  const envEl = document.getElementById("permEnvTag");
  if (envEl) {
    envEl.textContent = typeof window.OshiBridge !== "undefined" ? "APK 原生橋接環境" : "HTTPS 網頁安全環境";
  }

  if (navigator.permissions && navigator.permissions.query) {
    try {
      const cam = await navigator.permissions.query({ name: "camera" });
      setPermBadge("statusPermCam", cam.state);
      cam.onchange = () => setPermBadge("statusPermCam", cam.state);
    } catch (_) {}

    try {
      const mic = await navigator.permissions.query({ name: "microphone" });
      setPermBadge("statusPermMic", mic.state);
      mic.onchange = () => setPermBadge("statusPermMic", mic.state);
    } catch (_) {}

    try {
      const clip = await navigator.permissions.query({ name: "clipboard-read" });
      setPermBadge("statusPermClip", clip.state);
      clip.onchange = () => setPermBadge("statusPermClip", clip.state);
    } catch (_) {}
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

  try {
    if (navigator.clipboard && navigator.clipboard.readText) {
      await navigator.clipboard.readText();
      setPermBadge("statusPermClip", "granted");
    }
  } catch (_) {}

  await refreshPermissionBadges();
  return results;
}

window.onNativePermissionsResult = function (camGranted, micGranted) {
  setPermBadge("statusPermCam", camGranted ? "granted" : "denied");
  setPermBadge("statusPermMic", micGranted ? "granted" : "denied");
};

window.onNativeStatusUpdate = function (msg) {
  const el = document.getElementById("stageZh");
  if (el) el.textContent = msg;
};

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

function savePrefs() {
  localStorage.setItem(STORAGE_PREFS, JSON.stringify(prefs));
  syncEngineBadges();
}

function saveRecords() {
  localStorage.setItem(STORAGE_RECORDS, JSON.stringify(records));
  renderRecentRecords();
  renderHistoryList();
  renderCalendar();
}

function addRecord(type, orig, zh, customTitle = "") {
  if (!zh || !zh.trim()) return;
  records.unshift({
    id: "rec-" + Date.now(),
    type,
    title: customTitle.trim() || formatNowTitle(),
    date: formatDateStr(new Date()),
    orig: orig.trim(),
    zh: zh.trim()
  });
  if (records.length > 120) records.pop();
  saveRecords();
}

function preprocessText(raw) {
  let text = raw.trim();
  for (const [pattern, rep] of colloquialRules) {
    text = text.replace(pattern, rep);
  }
  for (const line of prefs.glossary.split("\n")) {
    const idx = line.indexOf("=");
    if (idx > 0) {
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim();
      if (k) text = text.split(k).join(v);
    }
  }
  return text.replace(/\s+/g, " ").trim();
}

function localizeTaiwanZh(text) {
  let out = text;
  for (const [sc, tw] of twLocalizationMap) {
    if (out.includes(sc)) out = out.split(sc).join(tw);
  }
  return out;
}

async function fetchNeuralTranslate(cleaned, sl, tl) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(cleaned)}`;
  const res = await fetch(url);
  const data = await res.json();
  if (!Array.isArray(data) || !Array.isArray(data[0])) return cleaned;
  let out = data[0].map((s) => (s && s[0] ? s[0] : "")).join("").trim();
  if (tl === "zh-TW") out = localizeTaiwanZh(out);
  return out;
}

async function fetchAiPrecisionTranslate(cleaned, tgtLabel) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const prompt = `你是專業台灣口譯員。請將以下外文精準翻譯成自然、道地的${tgtLabel}（保留直播口語與推活語氣，只輸出譯文，不要任何解釋或引號）：\n${cleaned}`;
    const url = `https://text.pollinations.ai/${encodeURIComponent(prompt)}?model=openai`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error("AI endpoint busy");
    let text = (await res.text()).trim();
    text = text.replace(/^["「『]+|["」』]+$/g, "").trim();
    if (!text || text.length > cleaned.length * 5 + 40) throw new Error("Invalid AI output");
    if (tgtLabel.includes("繁體中文")) text = localizeTaiwanZh(text);
    return text;
  } catch (_) {
    clearTimeout(timer);
    return null;
  }
}

async function translateText(rawText, overrideSrc = null, overrideTgt = null) {
  const cleaned = preprocessText(rawText);
  if (!cleaned) return "";

  const sl = overrideSrc || (prefs.srcLang === "auto" ? "auto" : prefs.srcLang);
  const tgtCode = overrideTgt || prefs.tgtLang;
  const tl = tgtCode === "zh" ? "zh-TW" : tgtCode;
  const key = `${prefs.engineMode}|${sl}|${tl}|${cleaned}`;

  if (translateCache.has(key)) return translateCache.get(key);

  const t0 = performance.now();
  let finalResult = "";

  if (prefs.engineMode === "ai" && cleaned.length >= 3 && cleaned.length <= 280) {
    const tgtName = tl === "zh-TW" ? "台灣繁體中文" : tl === "ja" ? "自然日文" : tl === "ko" ? "自然韓文" : "自然英文";
    const aiOut = await fetchAiPrecisionTranslate(cleaned, tgtName);
    if (aiOut) finalResult = aiOut;
  }

  if (!finalResult) {
    finalResult = await fetchNeuralTranslate(cleaned, sl, tl);
  }

  const ms = Math.round(performance.now() - t0);
  const latEl = document.getElementById("wsLatency");
  if (latEl) latEl.textContent = `${ms} ms`;

  updatePinnedBar(finalResult, rawText.trim());
  translateCache.set(key, finalResult);
  return finalResult;
}

function updatePinnedBar(zh, orig) {
  const bar = document.getElementById("pinnedSubtitleBar");
  if (bar.classList.contains("hidden")) return;
  if (zh) document.getElementById("pinnedZh").textContent = zh;
  const origEl = document.getElementById("pinnedOrig");
  origEl.textContent = orig || "";
  origEl.style.display = prefs.showOrig && orig ? "block" : "none";
}

function speakText(text, langCode) {
  if (!("speechSynthesis" in window) || !text) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = langCode === "zh" ? "zh-TW" : langCode === "ja" ? "ja-JP" : langCode === "ko" ? "ko-KR" : "en-US";
  window.speechSynthesis.speak(utter);
}

function stopAllStreams() {
  isListening = false;
  if (speechRec) {
    try { speechRec.stop(); } catch (_) {}
    speechRec = null;
  }
  if (vuRaf) {
    cancelAnimationFrame(vuRaf);
    vuRaf = null;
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
}

function getSpeechLocale(code) {
  if (code === "en") return "en-US";
  if (code === "ko") return "ko-KR";
  if (code === "zh") return "zh-TW";
  return "ja-JP";
}

async function startMicVisualizer(barEl) {
  if (!barEl || !navigator.mediaDevices?.getUserMedia) return;
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    setPermBadge("statusPermMic", "granted");
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const src = audioCtx.createMediaStreamSource(micStream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      if (!isListening) return;
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i];
      const avg = sum / data.length;
      barEl.style.width = `${Math.min(100, Math.max(5, avg * 2.2))}%`;
      vuRaf = requestAnimationFrame(tick);
    };
    tick();
  } catch (_) {}
}

async function startContinuousSpeech(onUpdate, langOverride = null, vuBarEl = null) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    onUpdate("此瀏覽器不支援網頁即時語音辨識，請改用 Android Chrome 或直接於下方輸入文字翻譯", "", false);
    return;
  }
  stopAllStreams();

  const perm = await requestExplicitPermissions(false, true);
  if (!perm.microphone && perm.error === "NotAllowedError") {
    const convBtn = document.getElementById("btnConvMic");
    if (convBtn) convBtn.innerHTML = `${framedIcon("mic")}<span>語音</span>`;
    onUpdate("麥克風權限被拒絕，請點擊瀏覽器網址列左側圖示允許麥克風", "", false);
    return;
  }

  speechRec = new SR();
  speechRec.lang = getSpeechLocale(langOverride || prefs.srcLang);
  speechRec.continuous = true;
  speechRec.interimResults = true;
  isListening = true;

  if (vuBarEl) startMicVisualizer(vuBarEl);

  speechRec.onresult = async (event) => {
    let interim = "";
    let finalStr = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const txt = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalStr += txt;
      else interim += txt;
    }
    if (interim) onUpdate(null, `辨識中：${interim}`, false);
    if (finalStr.trim()) {
      const translated = await translateText(finalStr);
      onUpdate(translated, finalStr.trim(), true);
    }
  };

  speechRec.onerror = (e) => {
    if (e.error === "not-allowed") {
      isListening = false;
      setPermBadge("statusPermMic", "denied");
      const convBtn = document.getElementById("btnConvMic");
      if (convBtn) convBtn.innerHTML = `${framedIcon("mic")}<span>語音</span>`;
      onUpdate("請在瀏覽器網址列左側開啟「麥克風」權限後再試", "", false);
    }
  };

  speechRec.onend = () => {
    if (isListening) {
      try { speechRec.start(); } catch (_) {}
    }
  };

  try { speechRec.start(); } catch (_) {}
}

async function runSmartOcr(fileOrBlob, onProgress) {
  const compressedBlob = await compressImageToBlob(fileOrBlob, 1280);

  try {
    onProgress?.("正在高速辨識圖片文字...");
    const ocrLang = prefs.srcLang === "ko" ? "kor" : prefs.srcLang === "en" ? "eng" : "jpn";
    const fd = new FormData();
    fd.append("file", compressedBlob, "scan.jpg");
    fd.append("apikey", "helloworld");
    fd.append("language", ocrLang);
    fd.append("OCREngine", "2");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    const res = await fetch("https://api.ocr.space/parse/image", {
      method: "POST",
      body: fd,
      signal: controller.signal
    });
    clearTimeout(timer);
    const json = await res.json();
    const parsedText = json?.ParsedResults?.[0]?.ParsedText?.replace(/\s+/g, " ")?.trim();
    if (parsedText && parsedText.length >= 2) {
      return parsedText;
    }
  } catch (_) {}

  try {
    if (!window.Tesseract) {
      onProgress?.("首次載入離線 OCR 引擎中...");
      await new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
      });
    }
    const tessLang = prefs.srcLang === "ko" ? "kor+eng" : prefs.srcLang === "en" ? "eng" : "jpn+eng";
    const worker = await window.Tesseract.createWorker(tessLang, 1, {
      logger: (m) => {
        if (m.status === "recognizing text") {
          onProgress?.(`本機辨識進度：${Math.round((m.progress || 0) * 100)}%`);
        }
      }
    });
    const ret = await worker.recognize(compressedBlob);
    await worker.terminate();
    return (ret.data.text || "").replace(/\s+/g, " ").trim();
  } catch (_) {
    return "";
  }
}

function compressImageToBlob(source, maxDim) {
  return new Promise((resolve) => {
    if (source instanceof HTMLCanvasElement) {
      source.toBlob((b) => resolve(b), "image/jpeg", 0.85);
      return;
    }
    const img = new Image();
    img.onload = () => {
      let w = img.width;
      let h = img.height;
      if (w > maxDim || h > maxDim) {
        if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
        else { w = Math.round((w * maxDim) / h); h = maxDim; }
      }
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, w, h);
      c.toBlob((b) => resolve(b || source), "image/jpeg", 0.85);
    };
    img.onerror = () => resolve(source);
    img.src = URL.createObjectURL(source);
  });
}

function parseSrtSubtitles(srtText) {
  const blocks = srtText.trim().split(/\r?\n\r?\n/);
  const cues = [];
  for (const b of blocks) {
    const lines = b.split(/\r?\n/);
    const timeLine = lines.find((l) => l.includes("-->"));
    if (!timeLine) continue;
    const [startStr, endStr] = timeLine.split("-->").map((s) => s.trim());
    const text = lines.slice(lines.indexOf(timeLine) + 1).join(" ").trim();
    cues.push({ start: parseTimeSec(startStr), end: parseTimeSec(endStr), text });
  }
  return cues;
}

function parseTimeSec(t) {
  const parts = t.replace(",", ".").split(":");
  if (parts.length === 3) return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  if (parts.length === 2) return Number(parts[0]) * 60 + Number(parts[1]);
  return 0;
}

async function initCameraPreview(videoEl, statusEl) {
  if (typeof window.OshiBridge !== "undefined" && window.OshiBridge.requestAllPermissions) {
    window.OshiBridge.requestAllPermissions();
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    statusEl.textContent = "目前環境不支援即時相機串流，請點擊「系統相機」拍照";
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });
    cameraStream = stream;
    videoEl.srcObject = stream;
    setPermBadge("statusPermCam", "granted");
    statusEl.textContent = "相機已就緒，對準外文後點擊「擷取翻譯」";
  } catch (err) {
    setPermBadge("statusPermCam", "denied");
    statusEl.textContent = `相機權限未開啟（${err.name || "NotAllowed"}），請點「請求權限」或改用系統相機`;
  }
}

function openWorkspace(toolKey) {
  stopAllStreams();
  activeTool = toolKey;

  document.querySelectorAll(".tile-card").forEach((el) => {
    el.classList.toggle("active-tool", el.dataset.tool === toolKey);
  });

  const card = document.getElementById("workspaceCard");
  const badge = document.getElementById("wsBadge");
  const body = document.getElementById("workspaceBody");
  card.classList.remove("hidden");

  const titles = {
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
  badge.textContent = titles[toolKey] || "即時翻譯";
  const fontPx = prefs.fontSize === 0 ? "15px" : prefs.fontSize === 2 ? "21px" : "17px";

  if (toolKey === "simultaneous" || toolKey === "live" || toolKey === "meeting") {
    body.innerHTML = `
      <input id="wsSessionTitle" type="text" class="dark-input" placeholder="自訂記錄標題（留空自動以日期時間命名）" />
      <div class="vu-wrap"><div id="vuBar" class="vu-fill"></div></div>
      <div class="subtitle-stage-box mt-8">
        <div id="stageZh" class="stage-zh" style="font-size:${fontPx}">點擊「開始轉譯」將自動請求麥克風權限並輸出繁中字幕...</div>
        <div id="stageOrig" class="stage-orig" style="display:${prefs.showOrig ? "block" : "none"}"></div>
      </div>
      <div class="btn-row">
        <button type="button" id="btnWsStart" class="grad-action-btn emerald waterfall-btn" style="--stagger:1">${framedIcon("mic")}<span>開始轉譯</span></button>
        <button type="button" id="btnWsFloat" class="grad-action-btn blue waterfall-btn" style="--stagger:2">${framedIcon("pin")}<span>懸浮條</span></button>
        <button type="button" id="btnWsStop" class="grad-action-btn rose waterfall-btn" style="--stagger:3">${framedIcon("stop")}<span>停止</span></button>
      </div>
      <div class="btn-row mt-8">
        <input id="quickLiveText" type="text" class="dark-input" placeholder="無麥克風時可直接貼上直播台詞秒翻..." />
        <button type="button" id="btnQuickLiveSend" class="outline-btn">${framedIcon("send", "mini-icon-frame")}<span>翻譯</span></button>
      </div>
    `;

    let sessionLog = [];
    document.getElementById("btnWsStart").onclick = () => {
      if (toolKey === "live" && typeof window.OshiBridge !== "undefined") {
        window.OshiBridge.startCapture("stream", prefs.srcLang, prefs.tgtLang, prefs.showOrig, prefs.fontSize, prefs.glossary);
        document.getElementById("stageZh").textContent = "已啟動系統耳機純內錄與跨 App 懸浮框";
        return;
      }
      document.getElementById("stageZh").textContent = "正在請求麥克風權限並開始聆聽...";
      startContinuousSpeech((zh, orig, isFinal) => {
        if (zh) {
          document.getElementById("stageZh").textContent = zh;
          if (pipWin && !pipWin.closed) pipWin.document.getElementById("pipZh").textContent = zh;
        }
        if (orig !== null) document.getElementById("stageOrig").textContent = orig;
        if (isFinal && zh) sessionLog.push({ orig, zh });
      }, null, document.getElementById("vuBar"));
    };

    document.getElementById("btnWsFloat").onclick = async () => {
      document.getElementById("pinnedSubtitleBar").classList.remove("hidden");
      if ("documentPictureInPicture" in window) {
        try {
          pipWin = await window.documentPictureInPicture.requestWindow({ width: 420, height: 140 });
          pipWin.document.body.innerHTML = `<div style="background:#0b0d13;color:#fff;font-family:sans-serif;padding:14px;height:100vh;box-sizing:border-box;"><div id="pipZh" style="font-size:18px;font-weight:700;">${escapeHtml(document.getElementById("stageZh").textContent)}</div></div>`;
        } catch (_) {}
      }
    };

    document.getElementById("btnWsStop").onclick = () => {
      if (typeof window.OshiBridge !== "undefined") window.OshiBridge.stopCapture();
      stopAllStreams();
      if (sessionLog.length > 0) {
        const last = sessionLog[sessionLog.length - 1];
        const customTitle = document.getElementById("wsSessionTitle").value;
        addRecord(titles[toolKey], sessionLog.map((x) => x.orig).join(" / "), last.zh, customTitle);
        sessionLog = [];
        document.getElementById("stageZh").textContent = "已停止並儲存至「最近的對話、同傳記錄」";
      } else {
        document.getElementById("stageZh").textContent = "已停止轉譯";
      }
    };

    document.getElementById("btnQuickLiveSend").onclick = async () => {
      const inp = document.getElementById("quickLiveText");
      const val = inp.value.trim();
      if (!val) return;
      const zh = await translateText(val);
      document.getElementById("stageZh").textContent = zh;
      document.getElementById("stageOrig").textContent = val;
      sessionLog.push({ orig: val, zh });
      inp.value = "";
    };
  } else if (toolKey === "conv" || toolKey === "phone") {
    body.innerHTML = `
      <div id="chatStream" class="chat-stream">
        <div class="chat-bubble">輸入或點擊「語音」授權麥克風，支援雙向即時互譯與語音自動念出</div>
      </div>
      <textarea id="convText" class="dark-textarea mt-10" rows="2" placeholder="輸入要翻譯的內容..."></textarea>
      <div class="btn-row">
        <button type="button" id="btnToZh" class="grad-action-btn emerald waterfall-btn" style="--stagger:1">${framedIcon("send")}<span>外文轉繁中</span></button>
        <button type="button" id="btnToForeign" class="grad-action-btn blue waterfall-btn" style="--stagger:2">${framedIcon("speaker")}<span>繁中轉外文並朗讀</span></button>
        <button type="button" id="btnConvMic" class="grad-action-btn rose waterfall-btn" style="--stagger:3">${framedIcon("mic")}<span>語音</span></button>
      </div>
    `;

    const appendChat = (orig, translated, isMine) => {
      const box = document.getElementById("chatStream");
      const item = document.createElement("div");
      item.className = `chat-bubble ${isMine ? "mine" : ""}`;
      item.innerHTML = `<div style="font-size:15px;font-weight:700;color:#fff;">${escapeHtml(translated)}</div><div style="font-size:12px;color:#9ca3af;margin-top:3px;">${escapeHtml(orig)}</div>`;
      box.appendChild(item);
      box.scrollTop = box.scrollHeight;
      addRecord(titles[toolKey], orig, translated);
    };

    document.getElementById("btnToZh").onclick = async () => {
      const txt = document.getElementById("convText").value.trim();
      if (!txt) return;
      const zh = await translateText(txt, prefs.srcLang, "zh");
      appendChat(txt, zh, false);
      document.getElementById("convText").value = "";
    };

    document.getElementById("btnToForeign").onclick = async () => {
      const txt = document.getElementById("convText").value.trim();
      if (!txt) return;
      const target = prefs.srcLang === "auto" ? "ja" : prefs.srcLang;
      const out = await translateText(txt, "zh", target);
      appendChat(txt, out, true);
      speakText(out, target);
      document.getElementById("convText").value = "";
    };

    document.getElementById("btnConvMic").onclick = () => {
      const btn = document.getElementById("btnConvMic");
      if (isListening) {
        stopAllStreams();
        btn.innerHTML = `${framedIcon("mic")}<span>語音</span>`;
        return;
      }
      btn.innerHTML = `${framedIcon("stop")}<span>停止</span>`;
      startContinuousSpeech((zh, orig, isFinal) => {
        if (isFinal && zh) appendChat(orig, zh, false);
      });
    };
  } else if (toolKey === "image") {
    body.innerHTML = `
      <div class="btn-row">
        <label class="grad-action-btn emerald waterfall-btn" style="--stagger:1">
          ${framedIcon("image")}<span>選擇相簿圖片 / 截圖</span>
          <input type="file" id="imgFileInput" accept="image/*" style="display:none;" />
        </label>
        <label class="grad-action-btn blue waterfall-btn" style="--stagger:2">
          ${framedIcon("camera")}<span>直接拍照辨識</span>
          <input type="file" id="imgCamInput" accept="image/*" capture="environment" style="display:none;" />
        </label>
      </div>
      <img id="imgPreview" class="hidden mt-10" style="width:100%;max-height:170px;object-fit:contain;border-radius:10px;background:#0c0e14;" />
      <div class="subtitle-stage-box mt-10">
        <div id="stageZh" class="stage-zh" style="font-size:${fontPx}">選擇截圖或直接拍照後自動辨識並翻譯</div>
        <div id="stageOrig" class="stage-orig"></div>
      </div>
    `;

    const handleImageBlob = async (file) => {
      const prev = document.getElementById("imgPreview");
      prev.src = URL.createObjectURL(file);
      prev.classList.remove("hidden");
      const extracted = await runSmartOcr(file, (msg) => {
        document.getElementById("stageZh").textContent = msg;
      });
      if (!extracted) {
        document.getElementById("stageZh").textContent = "未偵測到清晰文字，請換一張截圖或確認網路連線";
        return;
      }
      const zh = await translateText(extracted);
      document.getElementById("stageZh").textContent = zh;
      document.getElementById("stageOrig").textContent = extracted;
      addRecord("圖片翻譯", extracted, zh);
    };

    document.getElementById("imgFileInput").onchange = (e) => {
      if (e.target.files[0]) handleImageBlob(e.target.files[0]);
    };
    document.getElementById("imgCamInput").onchange = (e) => {
      if (e.target.files[0]) handleImageBlob(e.target.files[0]);
    };
  } else if (toolKey === "scan") {
    body.innerHTML = `
      <video id="scanVideo" autoplay playsinline muted style="width:100%;max-height:190px;border-radius:12px;background:#000;object-fit:cover;"></video>
      <div class="btn-row">
        <button type="button" id="btnGrantCam" class="grad-action-btn blue waterfall-btn" style="--stagger:1">${framedIcon("lock")}<span>請求權限</span></button>
        <button type="button" id="btnSnapScan" class="grad-action-btn emerald waterfall-btn" style="--stagger:2">${framedIcon("scan")}<span>擷取翻譯</span></button>
        <label class="grad-action-btn rose waterfall-btn" style="--stagger:3">
          ${framedIcon("camera")}<span>系統相機</span>
          <input type="file" id="nativeCamInput" accept="image/*" capture="environment" style="display:none;" />
        </label>
      </div>
      <div class="subtitle-stage-box mt-10">
        <div id="stageZh" class="stage-zh" style="font-size:${fontPx}">正在請求相機權限，若未跳出請點「請求權限」</div>
        <div id="stageOrig" class="stage-orig"></div>
      </div>
    `;

    const videoEl = document.getElementById("scanVideo");
    const statusEl = document.getElementById("stageZh");
    initCameraPreview(videoEl, statusEl);

    document.getElementById("btnGrantCam").onclick = () => {
      initCameraPreview(videoEl, statusEl);
    };

    const processScanSource = async (src) => {
      const extracted = await runSmartOcr(src, (msg) => {
        statusEl.textContent = msg;
      });
      if (!extracted) {
        statusEl.textContent = "未辨識到文字，請靠近一點再拍一次";
        return;
      }
      const zh = await translateText(extracted);
      statusEl.textContent = zh;
      document.getElementById("stageOrig").textContent = extracted;
      addRecord("掃一掃", extracted, zh);
    };

    document.getElementById("btnSnapScan").onclick = () => {
      if (!videoEl.videoWidth) {
        statusEl.textContent = "相機尚未就緒，請先點「請求權限」或改用「系統相機」";
        return;
      }
      const canvas = document.createElement("canvas");
      canvas.width = videoEl.videoWidth;
      canvas.height = videoEl.videoHeight;
      canvas.getContext("2d").drawImage(videoEl, 0, 0);
      processScanSource(canvas);
    };

    document.getElementById("nativeCamInput").onchange = (e) => {
      if (e.target.files[0]) processScanSource(e.target.files[0]);
    };
  } else if (toolKey === "video" || toolKey === "audio") {
    const acceptType = toolKey === "video" ? "video/*" : "audio/*";
    body.innerHTML = `
      <div class="btn-row">
        <label class="grad-action-btn emerald waterfall-btn" style="--stagger:1">
          ${framedIcon("folder")}<span>選擇${toolKey === "video" ? "影片" : "音訊"}檔</span>
          <input type="file" id="mediaFileInput" accept="${acceptType}" style="display:none;" />
        </label>
        <label class="grad-action-btn blue waterfall-btn" style="--stagger:2">
          ${framedIcon("subtitle")}<span>載入 .srt 字幕</span>
          <input type="file" id="srtFileInput" accept=".srt,.vtt" style="display:none;" />
        </label>
      </div>
      <div id="mediaPlayerWrap" class="mt-10"></div>
      <div class="subtitle-stage-box mt-10">
        <div id="stageZh" class="stage-zh" style="font-size:${fontPx}">匯入${toolKey === "video" ? "影片" : "音訊"}播放，支援同步字幕軌或開啟即時聽寫</div>
        <div id="stageOrig" class="stage-orig"></div>
      </div>
      <div class="btn-row">
        <button type="button" id="btnMediaListen" class="grad-action-btn emerald waterfall-btn" style="--stagger:3">${framedIcon("mic")}<span>同步聽寫語音</span></button>
        <button type="button" id="btnMediaStop" class="grad-action-btn rose waterfall-btn" style="--stagger:4">${framedIcon("stop")}<span>停止</span></button>
      </div>
    `;

    let cues = [];
    let lastCueIdx = -1;

    document.getElementById("mediaFileInput").onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      const wrap = document.getElementById("mediaPlayerWrap");
      wrap.innerHTML = toolKey === "video"
        ? `<video id="activeMediaEl" src="${url}" controls playsinline style="width:100%;max-height:190px;border-radius:12px;"></video>`
        : `<audio id="activeMediaEl" src="${url}" controls style="width:100%;"></audio>`;

      const mediaEl = document.getElementById("activeMediaEl");
      mediaEl.ontimeupdate = async () => {
        if (!cues.length) return;
        const t = mediaEl.currentTime;
        const idx = cues.findIndex((c) => t >= c.start && t <= c.end);
        if (idx !== -1 && idx !== lastCueIdx) {
          lastCueIdx = idx;
          const orig = cues[idx].text;
          document.getElementById("stageOrig").textContent = orig;
          const zh = await translateText(orig);
          document.getElementById("stageZh").textContent = zh;
        }
      };
    };

    document.getElementById("srtFileInput").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      cues = parseSrtSubtitles(await file.text());
      document.getElementById("stageZh").textContent = `已載入 ${cues.length} 句時間軸字幕，播放即自動雙語同步`;
    };

    document.getElementById("btnMediaListen").onclick = () => {
      document.getElementById("stageZh").textContent = "正在請求麥克風權限並聽寫播放中的語音...";
      startContinuousSpeech((zh, orig, isFinal) => {
        if (zh) document.getElementById("stageZh").textContent = zh;
        if (orig !== null) document.getElementById("stageOrig").textContent = orig;
        if (isFinal && zh) addRecord(titles[toolKey], orig, zh);
      });
    };
    document.getElementById("btnMediaStop").onclick = stopAllStreams;
  } else if (toolKey === "doc") {
    body.innerHTML = `
      <label class="grad-action-btn emerald waterfall-btn" style="--stagger:1;width:100%;">
        ${framedIcon("file")}<span>選擇文件檔 (.txt / .srt / .vtt / .md)</span>
        <input type="file" id="docFileInput" accept=".txt,.srt,.vtt,.md,.csv" style="display:none;" />
      </label>
      <div class="subtitle-stage-box mt-10">
        <div id="stageZh" class="stage-zh" style="font-size:14px;max-height:170px;overflow:auto;">批次分段高速翻譯整份文件，保留原有段落與字幕時間軸</div>
      </div>
      <div class="btn-row">
        <button type="button" id="btnDownloadDoc" class="grad-action-btn blue waterfall-btn hidden" style="--stagger:2">${framedIcon("download")}<span>下載繁中譯文檔</span></button>
      </div>
    `;
    let translatedDocContent = "";
    document.getElementById("docFileInput").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const raw = await file.text();
      const lines = raw.split(/\r?\n/);
      document.getElementById("stageZh").textContent = `正在高速翻譯 ${file.name}（共 ${lines.length} 行）...`;

      const outLines = [...lines];
      const batchIndices = [];
      const batchTexts = [];
      for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trim();
        if (trimmed && !/^[0-9:.,\-\s>]+$/.test(trimmed)) {
          batchIndices.push(i);
          batchTexts.push(trimmed);
        }
      }

      const chunkSize = 12;
      for (let start = 0; start < batchTexts.length; start += chunkSize) {
        const sliceTexts = batchTexts.slice(start, start + chunkSize);
        const joined = sliceTexts.join("\n");
        const translatedBlock = await fetchNeuralTranslate(
          preprocessText(joined),
          prefs.srcLang === "auto" ? "auto" : prefs.srcLang,
          prefs.tgtLang === "zh" ? "zh-TW" : prefs.tgtLang
        );
        const splitOut = translatedBlock.split(/\r?\n/);
        for (let k = 0; k < sliceTexts.length; k++) {
          const targetIdx = batchIndices[start + k];
          outLines[targetIdx] = splitOut[k] || sliceTexts[k];
        }
      }

      translatedDocContent = outLines.join("\n");
      document.getElementById("stageZh").textContent = translatedDocContent.slice(0, 700);
      document.getElementById("btnDownloadDoc").classList.remove("hidden");
      addRecord("文件翻譯", file.name, translatedDocContent.slice(0, 60));
    };

    document.getElementById("btnDownloadDoc").onclick = () => {
      const blob = new Blob([translatedDocContent], { type: "text/plain;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "translated_zh-TW.txt";
      a.click();
    };
  } else {
    body.innerHTML = `
      <textarea id="selInput" class="dark-textarea" rows="3" placeholder="貼上整段社群貼文後，可用手指反白選取其中任一單字或片語單獨翻譯..."></textarea>
      <div class="btn-row">
        <button type="button" id="btnPasteSel" class="grad-action-btn blue waterfall-btn" style="--stagger:1">${framedIcon("clipboard")}<span>貼上</span></button>
        <button type="button" id="btnSpeakSel" class="grad-action-btn emerald waterfall-btn" style="--stagger:2">${framedIcon("speaker")}<span>朗讀</span></button>
        <button type="button" id="btnSaveGlossary" class="grad-action-btn rose waterfall-btn" style="--stagger:3">${framedIcon("star")}<span>存詞彙</span></button>
      </div>
      <div class="subtitle-stage-box mt-10">
        <div id="stageZh" class="stage-zh" style="font-size:${fontPx}">整段或反白劃詞譯文將即時顯示於此...</div>
        <div id="stageOrig" class="stage-orig"></div>
      </div>
    `;
    const selInput = document.getElementById("selInput");
    let timer = null;
    let lastTargetSource = "";

    const runSelectionOrFull = async () => {
      const start = selInput.selectionStart;
      const end = selInput.selectionEnd;
      const selectedPart = start !== end ? selInput.value.slice(start, end).trim() : "";
      const targetText = selectedPart || selInput.value.trim();
      if (!targetText || targetText === lastTargetSource) return;
      lastTargetSource = targetText;
      const zh = await translateText(targetText);
      document.getElementById("stageZh").textContent = zh;
      document.getElementById("stageOrig").textContent = selectedPart ? `劃詞選取：${selectedPart}` : targetText;
    };

    selInput.oninput = () => {
      clearTimeout(timer);
      timer = setTimeout(runSelectionOrFull, 260);
    };
    selInput.onselect = runSelectionOrFull;
    selInput.ontouchend = () => setTimeout(runSelectionOrFull, 80);

    document.getElementById("btnPasteSel").onclick = async () => {
      try {
        const clip = await navigator.clipboard.readText();
        setPermBadge("statusPermClip", "granted");
        if (clip) {
          selInput.value = clip;
          lastTargetSource = "";
          await runSelectionOrFull();
          addRecord("劃詞翻譯", clip, document.getElementById("stageZh").textContent);
        }
      } catch (_) {
        selInput.focus();
      }
    };

    document.getElementById("btnSpeakSel").onclick = () => {
      speakText(selInput.value.trim(), prefs.srcLang);
    };

    document.getElementById("btnSaveGlossary").onclick = () => {
      const orig = lastTargetSource || selInput.value.trim();
      const zh = document.getElementById("stageZh").textContent.trim();
      if (orig && zh && orig.length <= 24) {
        prefs.glossary += `\n${orig}=${zh}`;
        document.getElementById("glossaryInput").value = prefs.glossary;
        savePrefs();
        document.getElementById("stageOrig").textContent = `已加入推活詞彙庫：${orig} = ${zh}`;
      }
    };
  }
}

function applyBottomUpWaterfall() {
  const tiles = document.querySelectorAll("#featureGrid .tile-card");
  tiles.forEach((tile) => {
    const row = Number(tile.dataset.row || 1);
    const col = Number(tile.dataset.col || 1);
    const reverseRow = 3 - row;
    const delayMs = reverseRow * 85 + (col - 1) * 35;
    tile.style.animation = "none";
    tile.offsetHeight;
    tile.style.setProperty("--wf-delay", `${delayMs}ms`);
    tile.style.animation = "";
  });
}

function createRecordRowHTML(rec, index) {
  const iconName = getRecordIconName(rec.type);
  return `
    <div class="record-item" data-id="${escapeHtml(rec.id)}" style="--wf-delay:${index * 45}ms">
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
    ? top3.map((r, i) => createRecordRowHTML(r, i)).join("")
    : `<div class="record-sub">尚無翻譯記錄，點擊上方功能卡片開始使用</div>`;
  bindRecordItemClicks(container);
}

function renderHistoryList() {
  const kw = (document.getElementById("historySearch")?.value || "").trim().toLowerCase();
  const filtered = records.filter(
    (r) => r.title.toLowerCase().includes(kw) || r.zh.toLowerCase().includes(kw) || r.orig.toLowerCase().includes(kw)
  );
  const container = document.getElementById("fullHistoryList");
  container.innerHTML = filtered.length
    ? filtered.map((r, i) => createRecordRowHTML(r, i)).join("")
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
    ? dayRecs.map((r, i) => createRecordRowHTML(r, i)).join("")
    : `<div class="record-sub">當日無翻譯記錄</div>`;
  bindRecordItemClicks(dayBox);
}

function syncEngineBadges() {
  const isAi = prefs.engineMode === "ai";
  const topBtn = document.getElementById("btnModelToggle");
  const prefBtn = document.getElementById("btnPrefEngine");
  const wsTag = document.getElementById("wsEngineTag");
  const iconKey = isAi ? "cpu" : "bolt";
  if (topBtn) {
    topBtn.innerHTML = `${framedIcon(iconKey, "mini-icon-frame")}<span>${isAi ? "AI 精準模式" : "極速神經模式"}</span>`;
  }
  if (prefBtn) {
    prefBtn.innerHTML = `${framedIcon(iconKey, "btn-icon-frame")}<span>${isAi ? "AI 語境精準" : "極速神經網路"}</span>`;
  }
  if (wsTag) {
    wsTag.textContent = isAi ? "AI 精準" : "極速神經";
  }
}

function switchTab(tabName) {
  document.querySelectorAll(".tab-view").forEach((v) => v.classList.remove("active"));
  document.getElementById(`tab-${tabName}`).classList.add("active");
  document.querySelectorAll(".nav-item").forEach((n) => {
    n.classList.toggle("active", n.dataset.tab === tabName);
  });
  if (tabName === "home") applyBottomUpWaterfall();
  if (tabName === "me") refreshPermissionBadges();
}

document.addEventListener("DOMContentLoaded", () => {
  applyBottomUpWaterfall();
  syncEngineBadges();
  refreshPermissionBadges();

  document.getElementById("btnRequestAllPerms").onclick = async () => {
    const btn = document.getElementById("btnRequestAllPerms");
    btn.innerHTML = `${framedIcon("lock")}<span>正在請求系統授權...</span>`;
    await requestExplicitPermissions(true, true);
    btn.innerHTML = `${framedIcon("lock")}<span>立即向系統請求全部權限</span>`;
  };

  const toggleEngine = () => {
    prefs.engineMode = prefs.engineMode === "ai" ? "fast" : "ai";
    savePrefs();
  };
  document.getElementById("btnModelToggle").onclick = toggleEngine;
  document.getElementById("btnPrefEngine").onclick = toggleEngine;

  const srcSel = document.getElementById("quickSrcLang");
  const tgtSel = document.getElementById("quickTgtLang");
  srcSel.value = prefs.srcLang;
  tgtSel.value = prefs.tgtLang;
  srcSel.onchange = () => { prefs.srcLang = srcSel.value; savePrefs(); };
  tgtSel.onchange = () => { prefs.tgtLang = tgtSel.value; savePrefs(); };

  document.getElementById("btnSwapLang").onclick = () => {
    if (srcSel.value === "auto") return;
    const tmp = srcSel.value;
    srcSel.value = tgtSel.value;
    tgtSel.value = tmp;
    prefs.srcLang = srcSel.value;
    prefs.tgtLang = tgtSel.value;
    savePrefs();
  };

  document.querySelectorAll(".tile-card").forEach((btn) => {
    btn.onclick = () => openWorkspace(btn.dataset.tool);
  });

  document.getElementById("btnCloseWorkspace").onclick = () => {
    stopAllStreams();
    document.getElementById("workspaceCard").classList.add("hidden");
    document.querySelectorAll(".tile-card").forEach((el) => el.classList.remove("active-tool"));
  };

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
  };

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.onclick = () => switchTab(btn.dataset.tab);
  });

  document.getElementById("btnGoHistory").onclick = () => switchTab("history");
  document.getElementById("historySearch").oninput = renderHistoryList;
  document.getElementById("btnClearHistory").onclick = () => {
    records = [];
    saveRecords();
  };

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

  const btnPrefOrig = document.getElementById("btnPrefOrig");
  btnPrefOrig.textContent = prefs.showOrig ? "已開啟" : "已關閉";
  btnPrefOrig.classList.toggle("active", prefs.showOrig);
  btnPrefOrig.onclick = () => {
    prefs.showOrig = !prefs.showOrig;
    btnPrefOrig.textContent = prefs.showOrig ? "已開啟" : "已關閉";
    btnPrefOrig.classList.toggle("active", prefs.showOrig);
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

  const glossaryInput = document.getElementById("glossaryInput");
  glossaryInput.value = prefs.glossary;
  glossaryInput.oninput = () => {
    prefs.glossary = glossaryInput.value;
    savePrefs();
    translateCache.clear();
  };

  document.getElementById("btnCloseModal").onclick = () => {
    if (activeModalRecordId) {
      const rec = records.find((r) => r.id === activeModalRecordId);
      const newTitle = document.getElementById("modalTitleInput").value.trim();
      if (rec && newTitle) {
        rec.title = newTitle;
        saveRecords();
      }
    }
    document.getElementById("recordModal").classList.add("hidden");
  };
  document.getElementById("btnModalSpeak").onclick = () => {
    speakText(document.getElementById("modalZhText").textContent, prefs.tgtLang);
  };
  document.getElementById("btnModalCopy").onclick = () => {
    const copyBtn = document.getElementById("btnModalCopy");
    navigator.clipboard?.writeText(document.getElementById("modalZhText").textContent);
    copyBtn.innerHTML = `${framedIcon("check")}<span>已複製</span>`;
    setTimeout(() => {
      copyBtn.innerHTML = `${framedIcon("copy")}<span>複製</span>`;
    }, 1200);
  };
  document.getElementById("btnModalDelete").onclick = () => {
    records = records.filter((r) => r.id !== activeModalRecordId);
    saveRecords();
    document.getElementById("recordModal").classList.add("hidden");
  };

  renderRecentRecords();
  renderHistoryList();
  renderCalendar();
});
