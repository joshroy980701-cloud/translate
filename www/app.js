const STORAGE_RECORDS = "oshi_records_v2";
const STORAGE_PREFS = "oshi_prefs_v2";

const defaultPrefs = {
  srcLang: "ja",
  tgtLang: "zh",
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
    orig: "今日も配信来てくれてありがとう！",
    zh: "今天也謝謝大家來看直播！"
  },
  {
    id: "seed-2",
    type: "同步口譯",
    title: "動畫中變成植物的說法討論",
    date: "2026-12-16",
    orig: "アニメで植物になる表現についての議論",
    zh: "動畫中變成植物的說法討論"
  },
  {
    id: "seed-3",
    type: "對話翻譯",
    title: "無標題 2026/12/16 15:31",
    date: "2026-12-16",
    orig: "次のコラボ配信は来週の金曜日です",
    zh: "下次聯動直播在下週五"
  }
];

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
let activeTool = null;
let speechRec = null;
let isListening = false;
let cameraStream = null;
let pipWin = null;
let calYear = 2026;
let calMonth = 11; // 0-indexed: 11 = 12月
let selectedCalDate = formatDateStr(new Date());

function formatDateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatNowTitle() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `無標題 ${y}/${m}/${day} ${hh}:${mm}`;
}

function savePrefs() {
  localStorage.setItem(STORAGE_PREFS, JSON.stringify(prefs));
}

function saveRecords() {
  localStorage.setItem(STORAGE_RECORDS, JSON.stringify(records));
  renderRecentRecords();
  renderHistoryList();
  renderCalendar();
}

function addRecord(type, orig, zh, customTitle = "") {
  if (!zh || !zh.trim()) return;
  const nowStr = formatDateStr(new Date());
  records.unshift({
    id: "rec-" + Date.now(),
    type,
    title: customTitle.trim() || formatNowTitle(),
    date: nowStr,
    orig: orig.trim(),
    zh: zh.trim()
  });
  if (records.length > 100) records.pop();
  saveRecords();
}

function preprocessText(raw) {
  let text = raw.trim();
  for (const [pattern, rep] of slangRules) {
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
  return text.trim();
}

async function translateText(rawText, overrideSrc = null, overrideTgt = null) {
  const cleaned = preprocessText(rawText);
  if (!cleaned) return "";

  const sl = overrideSrc || (prefs.srcLang === "auto" ? "auto" : prefs.srcLang);
  const tgtCode = overrideTgt || prefs.tgtLang;
  const tl = tgtCode === "zh" ? "zh-TW" : tgtCode;
  const key = `${sl}|${tl}|${cleaned}`;

  if (translateCache.has(key)) return translateCache.get(key);

  const t0 = performance.now();
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(cleaned)}`;
  const res = await fetch(url);
  const data = await res.json();
  const ms = Math.round(performance.now() - t0);
  const latEl = document.getElementById("wsLatency");
  if (latEl) latEl.textContent = `延遲: ${ms} ms`;

  if (!Array.isArray(data) || !Array.isArray(data[0])) return cleaned;
  const out = data[0].map((s) => (s && s[0] ? s[0] : "")).join("").trim();
  translateCache.set(key, out);
  return out;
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

function startContinuousSpeech(onUpdate, langOverride = null) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    onUpdate("此瀏覽器不支援即時語音，請改用 Android Chrome", "");
    return;
  }
  stopAllStreams();
  speechRec = new SR();
  speechRec.lang = getSpeechLocale(langOverride || prefs.srcLang);
  speechRec.continuous = true;
  speechRec.interimResults = true;
  isListening = true;

  speechRec.onresult = async (event) => {
    let interim = "";
    let finalStr = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const txt = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalStr += txt;
      else interim += txt;
    }
    if (interim) onUpdate(null, `辨識中：${interim}`);
    if (finalStr.trim()) {
      const translated = await translateText(finalStr);
      onUpdate(translated, finalStr.trim(), true);
    }
  };

  speechRec.onend = () => {
    if (isListening) {
      try { speechRec.start(); } catch (_) {}
    }
  };

  try { speechRec.start(); } catch (_) {}
}

async function runClientOcr(imageSource) {
  if (!window.Tesseract) {
    await new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }
  const tessLang = prefs.srcLang === "ko" ? "kor+eng" : prefs.srcLang === "en" ? "eng" : "jpn+eng";
  const worker = await window.Tesseract.createWorker(tessLang);
  const ret = await worker.recognize(imageSource);
  await worker.terminate();
  return (ret.data.text || "").replace(/\s+/g, " ").trim();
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
      <input id="wsSessionTitle" type="text" class="dark-input" placeholder="輸入本次記錄標題（留空則自動以時間命名）" />
      <div class="subtitle-stage-box mt-10">
        <div id="stageZh" class="stage-zh" style="font-size:${fontPx}">點擊下方開始按鈕，即時輸出繁體中文字幕...</div>
        <div id="stageOrig" class="stage-orig" style="display:${prefs.showOrig ? "block" : "none"}"></div>
      </div>
      <div class="btn-row">
        <button type="button" id="btnWsStart" class="action-btn">開始即時轉譯</button>
        <button type="button" id="btnWsPip" class="action-btn blue">懸浮子母窗</button>
        <button type="button" id="btnWsStop" class="action-btn danger">停止</button>
      </div>
    `;

    let sessionLog = [];
    document.getElementById("btnWsStart").onclick = () => {
      if (toolKey === "live" && typeof window.OshiBridge !== "undefined") {
        window.OshiBridge.startCapture("stream", prefs.srcLang, prefs.tgtLang, prefs.showOrig, prefs.fontSize, prefs.glossary);
        document.getElementById("stageZh").textContent = "已啟動系統耳機純內錄與跨 App 懸浮框！";
        return;
      }
      document.getElementById("stageZh").textContent = "正在聆聽語音，說話後秒出繁體中文...";
      startContinuousSpeech((zh, orig, isFinal) => {
        if (zh) {
          document.getElementById("stageZh").textContent = zh;
          if (pipWin && !pipWin.closed) {
            pipWin.document.getElementById("pipZh").textContent = zh;
          }
        }
        if (orig !== null) {
          document.getElementById("stageOrig").textContent = orig;
        }
        if (isFinal && zh) {
          sessionLog.push({ orig, zh });
        }
      });
    };

    document.getElementById("btnWsStop").onclick = () => {
      if (typeof window.OshiBridge !== "undefined") window.OshiBridge.stopCapture();
      stopAllStreams();
      if (sessionLog.length > 0) {
        const last = sessionLog[sessionLog.length - 1];
        const customTitle = document.getElementById("wsSessionTitle").value;
        addRecord(titles[toolKey], sessionLog.map((x) => x.orig).join(" / "), last.zh, customTitle);
        sessionLog = [];
      }
      document.getElementById("stageZh").textContent = "已停止並儲存至最近記錄";
    };

    document.getElementById("btnWsPip").onclick = async () => {
      if (!("documentPictureInPicture" in window)) {
        document.getElementById("stageZh").textContent = "手機瀏覽器請直接使用上方全寬字幕框，或以 APK 模式開啟系統懸浮窗";
        return;
      }
      pipWin = await window.documentPictureInPicture.requestWindow({ width: 420, height: 140 });
      pipWin.document.body.innerHTML = `<div style="background:#0c0e14;color:#fff;font-family:sans-serif;padding:14px;height:100vh;box-sizing:border-box;"><div id="pipZh" style="font-size:18px;font-weight:700;">${document.getElementById("stageZh").textContent}</div></div>`;
    };
  } else if (toolKey === "conv" || toolKey === "phone") {
    body.innerHTML = `
      <div class="subtitle-stage-box">
        <div id="stageZh" class="stage-zh" style="font-size:${fontPx}">輸入或說出內容，支援雙向互譯與語音朗讀</div>
        <div id="stageOrig" class="stage-orig"></div>
      </div>
      <textarea id="convText" class="dark-textarea mt-10" rows="2" placeholder="輸入要翻譯並朗讀的句子..."></textarea>
      <div class="btn-row">
        <button type="button" id="btnToZh" class="action-btn">對方語言 → 繁中</button>
        <button type="button" id="btnToForeign" class="action-btn blue">中文 → 對方語言並朗讀</button>
      </div>
    `;

    document.getElementById("btnToZh").onclick = async () => {
      const txt = document.getElementById("convText").value.trim();
      if (!txt) return;
      const zh = await translateText(txt, prefs.srcLang, "zh");
      document.getElementById("stageZh").textContent = zh;
      document.getElementById("stageOrig").textContent = txt;
      addRecord(titles[toolKey], txt, zh);
    };

    document.getElementById("btnToForeign").onclick = async () => {
      const txt = document.getElementById("convText").value.trim();
      if (!txt) return;
      const target = prefs.srcLang === "auto" ? "ja" : prefs.srcLang;
      const out = await translateText(txt, "zh", target);
      document.getElementById("stageZh").textContent = out;
      document.getElementById("stageOrig").textContent = txt;
      speakText(out, target);
      addRecord(titles[toolKey], txt, out);
    };
  } else if (toolKey === "image") {
    body.innerHTML = `
      <input type="file" id="imgFileInput" accept="image/*" class="dark-input" />
      <div class="subtitle-stage-box mt-10">
        <div id="stageZh" class="stage-zh" style="font-size:${fontPx}">選擇圖片或截圖後將自動辨識文字並翻成繁體中文</div>
        <div id="stageOrig" class="stage-orig"></div>
      </div>
    `;
    document.getElementById("imgFileInput").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      document.getElementById("stageZh").textContent = "正在離線辨識圖片文字（首次需載入 OCR 引擎約 5 秒）...";
      const extracted = await runClientOcr(file);
      if (!extracted) {
        document.getElementById("stageZh").textContent = "未偵測到清晰文字，請換一張截圖重試";
        return;
      }
      const zh = await translateText(extracted);
      document.getElementById("stageZh").textContent = zh;
      document.getElementById("stageOrig").textContent = extracted;
      addRecord("圖片翻譯", extracted, zh);
    };
  } else if (toolKey === "scan") {
    body.innerHTML = `
      <video id="scanVideo" autoplay playsinline style="width:100%;max-height:200px;border-radius:12px;background:#000;object-fit:cover;"></video>
      <div class="btn-row">
        <button type="button" id="btnSnapScan" class="action-btn">拍照擷取並翻譯</button>
      </div>
      <div class="subtitle-stage-box mt-10">
        <div id="stageZh" class="stage-zh" style="font-size:${fontPx}">對準外文菜單、海報或螢幕後點擊「拍照擷取並翻譯」</div>
        <div id="stageOrig" class="stage-orig"></div>
      </div>
    `;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } })
      .then((stream) => {
        cameraStream = stream;
        document.getElementById("scanVideo").srcObject = stream;
      })
      .catch(() => {
        document.getElementById("stageZh").textContent = "無法開啟相機，請確認瀏覽器相機權限或改用「圖片翻譯」";
      });

    document.getElementById("btnSnapScan").onclick = async () => {
      const video = document.getElementById("scanVideo");
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      canvas.getContext("2d").drawImage(video, 0, 0);
      document.getElementById("stageZh").textContent = "正在辨識畫面文字...";
      const extracted = await runClientOcr(canvas);
      const zh = extracted ? await translateText(extracted) : "未辨識到文字";
      document.getElementById("stageZh").textContent = zh;
      document.getElementById("stageOrig").textContent = extracted;
      if (extracted) addRecord("掃一掃", extracted, zh);
    };
  } else if (toolKey === "video" || toolKey === "audio") {
    const acceptType = toolKey === "video" ? "video/*" : "audio/*";
    body.innerHTML = `
      <input type="file" id="mediaFileInput" accept="${acceptType}" class="dark-input" />
      <div id="mediaPlayerWrap" class="mt-10"></div>
      <div class="subtitle-stage-box mt-10">
        <div id="stageZh" class="stage-zh" style="font-size:${fontPx}">匯入本機${toolKey === "video" ? "影片" : "音訊"}檔案並播放，即可即時轉譯字幕</div>
        <div id="stageOrig" class="stage-orig"></div>
      </div>
      <div class="btn-row">
        <button type="button" id="btnMediaListen" class="action-btn">開啟即時聽寫翻譯</button>
        <button type="button" id="btnMediaStop" class="action-btn danger">停止</button>
      </div>
    `;
    document.getElementById("mediaFileInput").onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      document.getElementById("mediaPlayerWrap").innerHTML = toolKey === "video"
        ? `<video src="${url}" controls playsinline style="width:100%;max-height:190px;border-radius:12px;"></video>`
        : `<audio src="${url}" controls style="width:100%;"></audio>`;
    };
    document.getElementById("btnMediaListen").onclick = () => {
      startContinuousSpeech((zh, orig, isFinal) => {
        if (zh) document.getElementById("stageZh").textContent = zh;
        if (orig !== null) document.getElementById("stageOrig").textContent = orig;
        if (isFinal && zh) addRecord(titles[toolKey], orig, zh);
      });
    };
    document.getElementById("btnMediaStop").onclick = stopAllStreams;
  } else if (toolKey === "doc") {
    body.innerHTML = `
      <input type="file" id="docFileInput" accept=".txt,.srt,.vtt,.md,.csv" class="dark-input" />
      <div class="subtitle-stage-box mt-10">
        <div id="stageZh" class="stage-zh" style="font-size:14px;max-height:160px;overflow:auto;">支援 .txt / .srt / .vtt / .md 純文字與字幕檔整份翻譯</div>
      </div>
      <div class="btn-row">
        <button type="button" id="btnDownloadDoc" class="action-btn blue hidden">下載繁中譯文檔</button>
      </div>
    `;
    let translatedDocContent = "";
    document.getElementById("docFileInput").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const raw = await file.text();
      const lines = raw.split(/\r?\n/);
      document.getElementById("stageZh").textContent = `正在翻譯 ${file.name}（共 ${lines.length} 行）...`;
      const outLines = [];
      for (const line of lines) {
        if (!line.trim() || /^[0-9:.,\-\s>]+$/.test(line.trim())) {
          outLines.push(line);
        } else {
          outLines.push(await translateText(line));
        }
      }
      translatedDocContent = outLines.join("\n");
      document.getElementById("stageZh").textContent = translatedDocContent.slice(0, 600);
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
    // 劃詞翻譯
    body.innerHTML = `
      <textarea id="selInput" class="dark-textarea" rows="3" placeholder="貼上或輸入社群貼文、單字或句子，自動翻譯為繁體中文..."></textarea>
      <div class="btn-row">
        <button type="button" id="btnPasteSel" class="action-btn blue">一鍵貼上並翻譯</button>
        <button type="button" id="btnSaveGlossary" class="action-btn">存為詞彙</button>
      </div>
      <div class="subtitle-stage-box mt-10">
        <div id="stageZh" class="stage-zh" style="font-size:${fontPx}">譯文將即時顯示於此...</div>
        <div id="stageOrig" class="stage-orig"></div>
      </div>
    `;
    const selInput = document.getElementById("selInput");
    let timer = null;
    selInput.oninput = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const txt = selInput.value.trim();
        if (!txt) return;
        const zh = await translateText(txt);
        document.getElementById("stageZh").textContent = zh;
        document.getElementById("stageOrig").textContent = txt;
      }, 250);
    };
    document.getElementById("btnPasteSel").onclick = async () => {
      try {
        const clip = await navigator.clipboard.readText();
        if (clip) {
          selInput.value = clip;
          const zh = await translateText(clip);
          document.getElementById("stageZh").textContent = zh;
          document.getElementById("stageOrig").textContent = clip;
          addRecord("劃詞翻譯", clip, zh);
        }
      } catch (_) {
        selInput.focus();
      }
    };
    document.getElementById("btnSaveGlossary").onclick = () => {
      const orig = selInput.value.trim();
      const zh = document.getElementById("stageZh").textContent.trim();
      if (orig && zh && orig.length <= 20) {
        prefs.glossary += `\n${orig}=${zh}`;
        document.getElementById("glossaryInput").value = prefs.glossary;
        savePrefs();
        document.getElementById("stageOrig").textContent = `已加入詞彙庫：${orig} = ${zh}`;
      }
    };
  }
}

function createRecordRowHTML(rec) {
  return `
    <div class="record-item" data-id="${rec.id}">
      <span class="record-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <rect x="9" y="3" width="6" height="10" rx="3"/>
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>
        </svg>
      </span>
      <div class="record-info">
        <div class="record-title">${rec.title}</div>
        <div class="record-sub">${rec.type} • ${rec.zh}</div>
      </div>
    </div>
  `;
}

function renderRecentRecords() {
  const container = document.getElementById("recentList");
  const top3 = records.slice(0, 3);
  container.innerHTML = top3.length
    ? top3.map(createRecordRowHTML).join("")
    : `<div class="record-sub">尚無翻譯記錄，點擊上方功能卡片開始使用</div>`;
}

function renderHistoryList() {
  const kw = (document.getElementById("historySearch")?.value || "").trim().toLowerCase();
  const filtered = records.filter(
    (r) => r.title.toLowerCase().includes(kw) || r.zh.toLowerCase().includes(kw) || r.orig.toLowerCase().includes(kw)
  );
  const container = document.getElementById("fullHistoryList");
  container.innerHTML = filtered.length
    ? filtered.map(createRecordRowHTML).join("")
    : `<div class="record-sub">找不到符合的歷史記錄</div>`;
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
  document.getElementById("calendarDayRecords").innerHTML = dayRecs.length
    ? dayRecs.map(createRecordRowHTML).join("")
    : `<div class="record-sub">當日無翻譯記錄</div>`;
}

function switchTab(tabName) {
  document.querySelectorAll(".tab-view").forEach((v) => v.classList.remove("active"));
  document.getElementById(`tab-${tabName}`).classList.add("active");
  document.querySelectorAll(".nav-item").forEach((n) => {
    n.classList.toggle("active", n.dataset.tab === tabName);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const srcSel = document.getElementById("quickSrcLang");
  const tgtSel = document.getElementById("quickTgtLang");
  srcSel.value = prefs.srcLang;
  tgtSel.value = prefs.tgtLang;
  srcSel.onchange = () => { prefs.srcLang = srcSel.value; savePrefs(); };
  tgtSel.onchange = () => { prefs.tgtLang = tgtSel.value; savePrefs(); };

  document.querySelectorAll(".tile-card").forEach((btn) => {
    btn.onclick = () => openWorkspace(btn.dataset.tool);
  });

  document.getElementById("btnCloseWorkspace").onclick = () => {
    stopAllStreams();
    document.getElementById("workspaceCard").classList.add("hidden");
    document.querySelectorAll(".tile-card").forEach((el) => el.classList.remove("active-tool"));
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

  // 設定頁互動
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

  renderRecentRecords();
  renderHistoryList();
  renderCalendar();
});
