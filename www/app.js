const state = {
  sourceLang: localStorage.getItem("oshi_src") || "ja",
  targetLang: localStorage.getItem("oshi_tgt") || "zh",
  showOrig: localStorage.getItem("oshi_orig") !== "false",
  fontSize: parseInt(localStorage.getItem("oshi_font") || "1", 10),
  glossary: localStorage.getItem("oshi_glossary") || "推し=我推\nスパチャ=SC超級留言\nてぇてぇ=尊死\n草=笑死"
};

const slangRules = [
  [/マジで/g, "本当に"],
  [/めっちゃ/g, "とても"],
  [/やばい|ヤバい/g, "すごい"],
  [/てぇてぇ/g, "尊死"],
  [/スパチャ/g, "SC超級留言"],
  [/진짜/g, "真的"],
  [/대박/g, "太厲害了"],
  [/えっと|あのー|なんか/g, ""]
];

const translateCache = new Map();
let recognition = null;
let isListening = false;
let pipWindow = null;
let typingTimer = null;

function preprocessText(raw) {
  let text = raw.trim();
  for (const [pattern, rep] of slangRules) {
    text = text.replace(pattern, rep);
  }
  const glossaryRaw = document.getElementById("glossaryInput").value;
  for (const line of glossaryRaw.split("\n")) {
    const idx = line.indexOf("=");
    if (idx > 0) {
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim();
      if (k) text = text.split(k).join(v);
    }
  }
  return text.trim();
}

async function translateInWeb(rawText) {
  const cleaned = preprocessText(rawText);
  if (!cleaned) return "";

  const cacheKey = `${state.sourceLang}|${state.targetLang}|${cleaned}`;
  if (translateCache.has(cacheKey)) {
    return translateCache.get(cacheKey);
  }

  const sl = state.sourceLang === "auto" ? "auto" : state.sourceLang;
  const tl = state.targetLang === "zh" ? "zh-TW" : state.targetLang;
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(cleaned)}`;

  const res = await fetch(url);
  const data = await res.json();
  if (!Array.isArray(data) || !Array.isArray(data[0])) return cleaned;

  const result = data[0].map((seg) => (seg && seg[0] ? seg[0] : "")).join("").trim();
  if (translateCache.size > 200) {
    const firstKey = translateCache.keys().next().value;
    translateCache.delete(firstKey);
  }
  translateCache.set(cacheKey, result);
  return result;
}

function renderSubtitle(translated, original) {
  const mainEl = document.getElementById("liveTranslated");
  const origEl = document.getElementById("liveOriginal");
  if (translated) mainEl.textContent = translated;
  origEl.textContent = original || "";
  origEl.style.display = state.showOrig && original ? "block" : "none";

  if (pipWindow && !pipWindow.closed) {
    const pipMain = pipWindow.document.getElementById("pipMain");
    const pipOrig = pipWindow.document.getElementById("pipOrig");
    if (pipMain && translated) pipMain.textContent = translated;
    if (pipOrig) {
      pipOrig.textContent = original || "";
      pipOrig.style.display = state.showOrig && original ? "block" : "none";
    }
  }
}

function applyTypography() {
  const mainEl = document.getElementById("liveTranslated");
  const origEl = document.getElementById("liveOriginal");
  const sizes = ["15px", "18px", "22px"];
  const labels = ["字:小", "字:中", "字:大"];
  mainEl.style.fontSize = sizes[state.fontSize];
  origEl.style.fontSize = state.fontSize === 2 ? "15px" : "13px";
  document.getElementById("btnFontSize").textContent = labels[state.fontSize];

  const origBtn = document.getElementById("btnToggleOrig");
  origBtn.textContent = state.showOrig ? "原文:開" : "原文:關";
  origBtn.classList.toggle("active", state.showOrig);
  origEl.style.display = state.showOrig && origEl.textContent ? "block" : "none";
}

function getSpeechLocale() {
  switch (state.sourceLang) {
    case "en": return "en-US";
    case "ko": return "ko-KR";
    default: return "ja-JP";
  }
}

function startWebSpeechTranslation() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    document.getElementById("statusDot").textContent = "● 此瀏覽器不支援即時語音（請使用貼文翻譯或改用 Chrome）";
    return;
  }

  stopWebSpeechTranslation();
  recognition = new SpeechRec();
  recognition.lang = getSpeechLocale();
  recognition.continuous = true;
  recognition.interimResults = true;
  isListening = true;

  document.getElementById("statusDot").textContent = `● 即時語音聆聽中 (${recognition.lang})`;
  renderSubtitle("正在聆聽語音，說話後將即時顯示繁體中文...", "");

  recognition.onresult = async (event) => {
    let interim = "";
    let finalSentence = "";

    for (let i = event.resultIndex; i < event.results.length; i++) {
      const transcript = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        finalSentence += transcript;
      } else {
        interim += transcript;
      }
    }

    if (interim) {
      renderSubtitle(null, `辨識中：${interim}`);
    }

    if (finalSentence.trim()) {
      const t0 = performance.now();
      try {
        const translated = await translateInWeb(finalSentence);
        const ms = Math.round(performance.now() - t0);
        document.getElementById("latencyTag").textContent = `延遲: ${ms} ms`;
        renderSubtitle(translated, finalSentence.trim());
      } catch (_) {
        renderSubtitle("翻譯連線異常，請確認網路狀態", finalSentence.trim());
      }
    }
  };

  recognition.onerror = (e) => {
    if (e.error === "not-allowed") {
      isListening = false;
      document.getElementById("statusDot").textContent = "● 請允許瀏覽器麥克風權限";
    }
  };

  recognition.onend = () => {
    if (isListening) {
      try {
        recognition.start();
      } catch (_) {}
    }
  };

  try {
    recognition.start();
  } catch (_) {}
}

function stopWebSpeechTranslation() {
  isListening = false;
  if (recognition) {
    try { recognition.stop(); } catch (_) {}
    recognition = null;
  }
  document.getElementById("statusDot").textContent = "● 已停止";
}

async function openPipSubtitleWindow() {
  if (!("documentPictureInPicture" in window)) {
    document.getElementById("statusDot").textContent = "● 手機瀏覽器不支援子母視窗，可直接使用上方字幕舞台";
    return;
  }
  try {
    pipWindow = await window.documentPictureInPicture.requestWindow({
      width: 420,
      height: 150
    });
    pipWindow.document.body.innerHTML = `
      <div style="background:#090b10;color:#fff;font-family:sans-serif;padding:14px;height:100vh;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;">
        <div id="pipMain" style="font-size:18px;font-weight:700;line-height:1.4;">${document.getElementById("liveTranslated").textContent}</div>
        <div id="pipOrig" style="font-size:13px;color:#94a3b8;margin-top:6px;">${document.getElementById("liveOriginal").textContent}</div>
      </div>
    `;
  } catch (_) {}
}

function bindPillGroup(groupId, stateKey, storageKey) {
  const group = document.getElementById(groupId);
  const buttons = group.querySelectorAll(".pill");
  buttons.forEach((btn) => {
    const val = btn.dataset.value;
    btn.classList.toggle("active", val === state[stateKey]);
    btn.addEventListener("click", () => {
      buttons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state[stateKey] = val;
      localStorage.setItem(storageKey, val);
      if (isListening && groupId === "sourceLangGroup") {
        startWebSpeechTranslation();
      }
    });
  });
}

async function handleTextTranslate(text) {
  const cleaned = text.trim();
  if (!cleaned) return;
  const t0 = performance.now();
  try {
    const translated = await translateInWeb(cleaned);
    const ms = Math.round(performance.now() - t0);
    document.getElementById("latencyTag").textContent = `延遲: ${ms} ms`;
    renderSubtitle(translated, cleaned);
  } catch (_) {
    renderSubtitle("翻譯失敗，請檢查網路連線", cleaned);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  bindPillGroup("sourceLangGroup", "sourceLang", "oshi_src");
  bindPillGroup("targetLangGroup", "targetLang", "oshi_tgt");
  applyTypography();

  const glossaryEl = document.getElementById("glossaryInput");
  glossaryEl.value = state.glossary;
  glossaryEl.addEventListener("input", () => {
    state.glossary = glossaryEl.value;
    localStorage.setItem("oshi_glossary", state.glossary);
    translateCache.clear();
  });

  document.getElementById("btnToggleOrig").addEventListener("click", () => {
    state.showOrig = !state.showOrig;
    localStorage.setItem("oshi_orig", String(state.showOrig));
    applyTypography();
  });

  document.getElementById("btnFontSize").addEventListener("click", () => {
    state.fontSize = (state.fontSize + 1) % 3;
    localStorage.setItem("oshi_font", String(state.fontSize));
    applyTypography();
  });

  document.getElementById("btnPip").addEventListener("click", openPipSubtitleWindow);

  document.getElementById("btnStart").addEventListener("click", () => {
    if (typeof window.OshiBridge !== "undefined") {
      window.OshiBridge.startCapture("stream", state.sourceLang, state.targetLang, state.showOrig, state.fontSize, state.glossary);
    } else {
      startWebSpeechTranslation();
    }
  });

  document.getElementById("btnStop").addEventListener("click", () => {
    if (typeof window.OshiBridge !== "undefined") {
      window.OshiBridge.stopCapture();
    }
    stopWebSpeechTranslation();
  });

  const feedInput = document.getElementById("feedInput");
  feedInput.addEventListener("input", () => {
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => handleTextTranslate(feedInput.value), 280);
  });

  document.getElementById("btnPasteTranslate").addEventListener("click", async () => {
    try {
      const clipText = await navigator.clipboard.readText();
      if (clipText && clipText.trim()) {
        feedInput.value = clipText.trim();
        await handleTextTranslate(clipText);
      } else {
        feedInput.focus();
      }
    } catch (_) {
      feedInput.focus();
      document.getElementById("statusDot").textContent = "● 請在下方輸入框長按並點選「貼上」即可自動翻譯";
    }
  });

  document.getElementById("btnClearText").addEventListener("click", () => {
    feedInput.value = "";
    renderSubtitle("已清空，請貼上外文或開始語音翻譯...", "");
  });
});
