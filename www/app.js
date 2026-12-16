const state = {
  mode: localStorage.getItem("oshi_mode") || "stream",
  sourceLang: localStorage.getItem("oshi_src") || "auto",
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

function bindPillGroup(groupId, stateKey, storageKey, isBool = false, isInt = false) {
  const group = document.getElementById(groupId);
  const buttons = group.querySelectorAll(".pill");
  buttons.forEach((btn) => {
    const val = btn.dataset.value;
    const currentStr = String(state[stateKey]);
    btn.classList.toggle("active", val === currentStr);

    btn.addEventListener("click", () => {
      buttons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      localStorage.setItem(storageKey, val);
      if (isBool) state[stateKey] = val === "true";
      else if (isInt) state[stateKey] = parseInt(val, 10);
      else state[stateKey] = val;
    });
  });
}

function preprocessText(raw) {
  let text = raw.trim();
  for (const [pattern, rep] of slangRules) {
    text = text.replace(pattern, rep);
  }
  const lines = document.getElementById("glossaryInput").value.split("\n");
  for (const line of lines) {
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
  const sl = state.sourceLang === "auto" ? "auto" : state.sourceLang;
  const tl = state.targetLang === "zh" ? "zh-TW" : state.targetLang;
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(cleaned)}`;

  const res = await fetch(url);
  const data = await res.json();
  if (!Array.isArray(data) || !Array.isArray(data[0])) return cleaned;
  return data[0].map((seg) => (seg && seg[0] ? seg[0] : "")).join("");
}

window.onNativeStatusUpdate = function (msg) {
  const banner = document.getElementById("statusBanner");
  if (banner) banner.textContent = msg;
};

document.addEventListener("DOMContentLoaded", () => {
  const hasNativeBridge = typeof window.OshiBridge !== "undefined";
  const envBadge = document.getElementById("envBadge");
  envBadge.textContent = hasNativeBridge ? "APK 混合封裝版" : "WEB 瀏覽器預覽";
  if (hasNativeBridge) {
    envBadge.style.borderColor = "#34d399";
    envBadge.style.color = "#34d399";
  }

  bindPillGroup("modeGroup", "mode", "oshi_mode");
  bindPillGroup("sourceLangGroup", "sourceLang", "oshi_src");
  bindPillGroup("targetLangGroup", "targetLang", "oshi_tgt");
  bindPillGroup("origGroup", "showOrig", "oshi_orig", true, false);
  bindPillGroup("fontGroup", "fontSize", "oshi_font", false, true);

  const glossaryEl = document.getElementById("glossaryInput");
  glossaryEl.value = state.glossary;
  glossaryEl.addEventListener("input", () => {
    state.glossary = glossaryEl.value;
    localStorage.setItem("oshi_glossary", state.glossary);
  });

  document.getElementById("btnStart").addEventListener("click", () => {
    if (!hasNativeBridge) {
      document.getElementById("statusBanner").textContent =
        "● 目前為純瀏覽器預覽：打包成 APK 後點擊此鈕即可開啟懸浮字幕與耳機內錄";
      return;
    }
    window.OshiBridge.startCapture(
      state.mode,
      state.sourceLang,
      state.targetLang,
      state.showOrig,
      state.fontSize,
      state.glossary
    );
  });

  document.getElementById("btnStop").addEventListener("click", () => {
    if (hasNativeBridge) {
      window.OshiBridge.stopCapture();
    }
    document.getElementById("statusBanner").textContent = "● 已停止翻譯服務";
  });

  document.getElementById("btnTestTranslate").addEventListener("click", async () => {
    const input = document.getElementById("testInput").value.trim();
    const outEl = document.getElementById("testOutput");
    const latEl = document.getElementById("latencyTag");
    if (!input) return;

    outEl.textContent = "翻譯中...";
    const t0 = performance.now();
    try {
      const translated = await translateInWeb(input);
      const ms = Math.round(performance.now() - t0);
      latEl.textContent = `延遲: ${ms} ms`;
      outEl.textContent = translated;
    } catch (e) {
      outEl.textContent = "翻譯失敗，請檢查網路連線";
    }
  });
});
