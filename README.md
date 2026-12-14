# OshiLive 離線翻譯 (OshiLive Offline Translator)

![Platform](https://img.shields.io/badge/Platform-Android%2010%2B%20(API%2029%2B)-34D399?style=flat-square)
![Offline AI](https://img.shields.io/badge/AI%20Engine-100%25%20Offline%20On--Device-38BDF8?style=flat-square)
![Quota](https://img.shields.io/badge/API%20Key%20%26%20Quota-Zero%20Limit-FBBF24?style=flat-square)

專為追星、看國外直播與滑外文社群打造的 **Android 全離線即時翻譯工具**。所有語音辨識、畫面文字擷取與多語翻譯均在手機本地端完成，**免申請 API 金鑰、零額度上限、無需連網傳輸音訊或畫面**。

---

## ✨ 核心功能

* **🎙️ 耳機純內錄直播字幕**
  透過 Android 原生 `AudioPlaybackCapture` 直接擷取系統內部媒體音軌，不依賴實體麥克風收音。戴著有線或藍牙耳機觀看 YouTube、Twitch 直播時，也能精準捕捉並自動增益低音量語音。
* **📱 社群動態「邊划邊翻」**
  滑動 X (Twitter)、Threads、Instagram 時自動偵測畫面變動並即時轉譯外文貼文。內建 **懸浮框座標自動遮罩**（避免重複辨識自身譯文）與 **150 筆記憶體快取**（回滑秒出結果不卡頓）。
* **🇹🇼 100% 繁體中文與推活詞彙庫**
  內建 Android 原生 ICU 繁簡轉換引擎與台灣常用詞彙潤飾（如 `视频→影片`、`屏幕→螢幕`），自動過濾語音模型控制標籤，並支援自訂推活專屬詞彙替換（如 `推し=我推`、`スパチャ=SC超級留言`）。
* **💊 靈動字幕膠囊介面**
  採用「深夜應援舞台（Midnight Stage）」深色卡片設計，懸浮框支援一鍵切換 **「直播內錄 / 社群滑動」** 模式、開關原文對照、小／中／大三段字體切換，以及一鍵縮小為角落可拖曳的迷你 **`譯`** 圓球。

---

## 🛠️ 技術架構

| 模組 | 採用技術 | 說明 |
| :--- | :--- | :--- |
| **開發語言** | Kotlin / Android SDK 34 | 支援 Android 10 (API 29) 以上裝置 |
| **離線語音辨識** | `sherpa-onnx` (SenseVoice int8) | 端側即時語音活動偵測 (VAD) 與多語轉錄 |
| **離線畫面 OCR** | Google ML Kit Text Recognition | 支援日文、韓文、英文與漢字段落合併辨識 |
| **離線多語翻譯** | ML Kit Translate & Language ID | 自動語系偵測 + ICU 繁體中文轉換與快取 |
| **雲端自動編譯** | GitHub Actions | 推播程式碼後自動打包完整離線模型 APK |

---

## 📥 下載與安裝教學

### 1. 取得安裝檔 (APK)
1. 開啟本專案的 **Actions** 分頁，點選最新一筆帶有綠色勾勾（`✓`）的 **Build Offline Android APK** 紀錄。
2. 滑動至頁面最底部的 **Artifacts** 區塊，點擊 **`OshiLive-Translator-Offline`** 下載壓縮檔。
3. 使用手機檔案管理員解壓縮 `.zip`，點擊內部的 **`app-debug.apk`** 完成安裝。

### 2. 首次權限與使用設定
1. **解除受限制的設定（Android 13 以上機型）**：若開啟「顯示在其他應用程式上層」時開關呈現灰色，請前往手機 **設定 → 應用程式 → OshiLive 離線翻譯 → 右上角 `⋮` → 允許受限制的設定**，再開啟懸浮視窗權限。
2. **啟動即時翻譯**：開啟 App 點擊 **「▶ 啟動懸浮翻譯」**，允許錄音（系統內錄）權限後，於螢幕錄製彈窗上方下拉選單中**務必改選「整個螢幕」**（避免切換 App 時擷取中斷）再按「立即開始」。
3. **首次離線字典下載**：首次翻譯特定外語時需保持連網約 10～15 秒自動下載約 30MB 離線字典，完成後即可在完全離線環境下無限次使用。

---

## 📂 專案結構

```text
├── .github/workflows/android.yml                  # GitHub Actions 自動下載模型與編譯 APK 腳本
└── app/
    ├── build.gradle.kts                           # 離線 AI 與 ML Kit 依賴設定
    └── src/main/
        ├── AndroidManifest.xml                    # 前景服務與螢幕擷取權限宣告
        ├── java/com/joshroy/oshitranslate/
        │   ├── MainActivity.kt                    # 主控台設定與權限引導流程
        │   ├── LiveTranslateService.kt            # 系統音訊內錄、高頻畫面 OCR 與靈動懸浮視窗
        │   └── OfflineTranslator.kt               # 多語自動偵測、繁簡轉換、詞彙替換與 LRU 快取
        └── res/
            ├── drawable/                          # 深夜舞台卡片、毛玻璃膠囊與向量圖示前景/背景
            ├── layout/                            # 主畫面與懸浮字幕膠囊佈局
            └── mipmap-anydpi-v26/                 # Android 自適應啟動圖示設定
```
