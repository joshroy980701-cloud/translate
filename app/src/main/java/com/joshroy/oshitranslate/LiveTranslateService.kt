package com.joshroy.oshitranslate

import android.annotation.SuppressLint
import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.drawable.GradientDrawable
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Process
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions
import com.google.mlkit.vision.text.korean.KoreanTextRecognizerOptions
import com.k2fsa.sherpa.onnx.OfflineModelConfig
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig
import com.k2fsa.sherpa.onnx.OfflineSenseVoiceModelConfig
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.sqrt

class LiveTranslateService : Service() {

    companion object {
        const val MODE_FEED = "feed"
        const val MODE_STREAM = "stream"
        const val ACTION_STOP = "com.joshroy.oshitranslate.action.STOP_OVERLAY"
        private const val NOTIFICATION_ID = 1001
        private const val CHANNEL_ID = "oshi_translate_channel"

        // 供 MainActivity 綁定：懸浮窗被外部關閉時同步通知網頁 UI
        var onOverlayClosed: (() -> Unit)? = null
    }

    private var mediaProjection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null
    @Volatile
    private var activeAudioRecord: AudioRecord? = null
    private var translator: OfflineTranslator? = null
    private var audioThread: Thread? = null
    private var ocrThread: Thread? = null

    private lateinit var windowManager: WindowManager
    private var overlayView: View? = null
    private var overlayParams: WindowManager.LayoutParams? = null
    private var fallbackCloseView: View? = null
    private var longPressCloseRunnable: Runnable? = null
    private val mainHandler = Handler(Looper.getMainLooper())

    @Volatile
    private var isRunning = false
    @Volatile
    private var isStopping = false
    @Volatile
    private var sessionGen = 0
    @Volatile
    private var currentMode = MODE_STREAM
    @Volatile
    private var isMinimized = false
    @Volatile
    private var showOriginal = true
    private var fontSizeIndex = 1

    private var prevThumb: IntArray? = null
    private val seenStreamLines = ArrayDeque<String>()

    private val projectionCallback = object : MediaProjection.Callback() {
        override fun onStop() {
            // Android 15+ 點擊狀態列停止投影膠囊或鎖屏時，一併關閉懸浮窗與前景服務
            stopOverlayAndService()
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // 優先處理來自通知欄「關閉懸浮窗」的停止指令
        if (intent?.action == ACTION_STOP) {
            stopOverlayAndService()
            return START_NOT_STICKY
        }

        val resultCode = intent?.getIntExtra("RESULT_CODE", Activity.RESULT_CANCELED)
            ?: return START_NOT_STICKY
        val data = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra("DATA", Intent::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra("DATA")
        } ?: return START_NOT_STICKY

        cleanupResources()
        isStopping = false
        isMinimized = false
        prevThumb = null
        seenStreamLines.clear()
        val myGen = ++sessionGen

        val sourceLang = intent.getStringExtra("SOURCE_LANG") ?: "auto"
        val targetLang = intent.getStringExtra("TARGET_LANG") ?: "zh"
        currentMode = intent.getStringExtra("START_MODE") ?: MODE_STREAM
        showOriginal = intent.getBooleanExtra("SHOW_ORIGINAL", true)
        fontSizeIndex = intent.getIntExtra("FONT_SIZE_INDEX", 1)
        val glossaryRaw = intent.getStringExtra("GLOSSARY") ?: ""
        val glossaryMap = parseGlossary(glossaryRaw)

        startForegroundNotification()
        setupOverlayWindow()
        refreshModeUI()

        val projectionManager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        val projection = projectionManager.getMediaProjection(resultCode, data)
        if (projection == null) {
            stopOverlayAndService()
            return START_NOT_STICKY
        }
        mediaProjection = projection
        projection.registerCallback(projectionCallback, mainHandler)

        val localTranslator = OfflineTranslator(sourceLang, targetLang, glossaryMap)
        translator = localTranslator
        localTranslator.prepareDefaultModel(
            onReady = {
                if (isStopping || myGen != sessionGen) return@prepareDefaultModel
                updateStatusBadge(if (currentMode == MODE_STREAM) "🎙️ 直播內錄" else "📱 社群滑動")
                isRunning = true
                startInternalAudioRecognition(myGen, projection, localTranslator)
                startContinuousScreenOcr(myGen, projection, localTranslator, sourceLang)
            },
            onError = { err ->
                if (isStopping || myGen != sessionGen) return@prepareDefaultModel
                updateTranslatedText("引擎初始化異常：$err", "")
            }
        )

        return START_NOT_STICKY
    }

    private fun parseGlossary(raw: String): Map<String, String> {
        val map = mutableMapOf<String, String>()
        raw.lines().forEach { line ->
            val parts = line.split("=", limit = 2)
            if (parts.size == 2 && parts[0].isNotBlank()) {
                map[parts[0].trim()] = parts[1].trim()
            }
        }
        return map
    }

    private fun startForegroundNotification() {
        val manager = getSystemService(NotificationManager::class.java)
        val channel = NotificationChannel(
            CHANNEL_ID,
            "即時畫面與語音翻譯",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            setShowBadge(false)
        }
        manager.createNotificationChannel(channel)

        val stopIntent = Intent(this, LiveTranslateService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPendingIntent = PendingIntent.getService(
            this,
            0,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification: Notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("OshiLive 低延遲即時翻譯運行中")
            .setContentText("點視窗 ✕、長按氣泡，或按下方按鈕即可直接關閉")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .addAction(
                android.R.drawable.ic_menu_close_clear_cancel,
                "關閉懸浮窗",
                stopPendingIntent
            )
            .build()

        startForeground(
            NOTIFICATION_ID,
            notification,
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        )
    }

    @SuppressLint("ClickableViewAccessibility", "InflateParams", "DiscouragedApi")
    private fun setupOverlayWindow() {
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        val inflated = LayoutInflater.from(this).inflate(R.layout.overlay_subtitle, null)
        fallbackCloseView = null

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            y = 110
        }
        overlayParams = params

        val cardExpanded = inflated.findViewById<LinearLayout>(R.id.cardExpanded)
        val btnMiniBubble = inflated.findViewById<TextView>(R.id.btnMiniBubble)
        val btnToggleMode = inflated.findViewById<TextView>(R.id.btnToggleMode)
        val btnToggleOrig = inflated.findViewById<TextView>(R.id.btnToggleOrig)
        val btnFontSize = inflated.findViewById<TextView>(R.id.btnFontSize)
        val btnMinimize = inflated.findViewById<TextView>(R.id.btnMinimize)

        // 若 overlay_subtitle.xml 已自訂 btnCloseOverlay 就直接綁定；否則自動補上右上角 ✕ 按鈕
        val rootView: View = attachCloseButton(inflated, btnMinimize)
        overlayView = rootView

        applyFontAndOriginalPref()

        btnToggleMode.setOnClickListener {
            currentMode = if (currentMode == MODE_STREAM) MODE_FEED else MODE_STREAM
            prevThumb = null
            seenStreamLines.clear()
            refreshModeUI()
        }

        btnToggleOrig.setOnClickListener {
            showOriginal = !showOriginal
            applyFontAndOriginalPref()
        }

        btnFontSize.setOnClickListener {
            fontSizeIndex = (fontSizeIndex + 1) % 3
            applyFontAndOriginalPref()
        }

        btnMinimize.setOnClickListener {
            isMinimized = true
            cardExpanded.visibility = View.GONE
            fallbackCloseView?.visibility = View.GONE
            btnMiniBubble.visibility = View.VISIBLE
            params.width = WindowManager.LayoutParams.WRAP_CONTENT
            params.gravity = Gravity.TOP or Gravity.END
            params.x = 24
            safeUpdateLayout()
            prevThumb = null
        }

        btnMiniBubble.setOnClickListener {
            isMinimized = false
            btnMiniBubble.visibility = View.GONE
            cardExpanded.visibility = View.VISIBLE
            fallbackCloseView?.visibility = View.VISIBLE
            params.width = WindowManager.LayoutParams.MATCH_PARENT
            params.gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            params.x = 0
            safeUpdateLayout()
            prevThumb = null
        }

        val touchSlop = ViewConfiguration.get(this).scaledTouchSlop
        val longPressTimeoutMs = ViewConfiguration.getLongPressTimeout().toLong().coerceAtLeast(500L)
        var initialX = 0
        var initialY = 0
        var initialTouchX = 0f
        var initialTouchY = 0f
        var isDragging = false
        var longPressTriggered = false

        val dragListener = View.OnTouchListener { v, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = params.x
                    initialY = params.y
                    initialTouchX = event.rawX
                    initialTouchY = event.rawY
                    isDragging = false
                    longPressTriggered = false
                    cancelLongPressClose()
                    if (v.id == R.id.btnMiniBubble) {
                        val runnable = Runnable {
                            if (!isDragging && isMinimized && !isStopping) {
                                longPressTriggered = true
                                v.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
                                stopOverlayAndService()
                            }
                        }
                        longPressCloseRunnable = runnable
                        mainHandler.postDelayed(runnable, longPressTimeoutMs)
                    }
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - initialTouchX).toInt()
                    val dy = (event.rawY - initialTouchY).toInt()
                    if (abs(dx) > touchSlop || abs(dy) > touchSlop) {
                        isDragging = true
                        cancelLongPressClose()
                        if (isMinimized) params.x = initialX - dx
                        params.y = initialY + dy
                        safeUpdateLayout()
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    cancelLongPressClose()
                    if (!isDragging && !longPressTriggered && v.id == R.id.btnMiniBubble) {
                        v.performClick()
                    }
                    true
                }
                MotionEvent.ACTION_CANCEL -> {
                    cancelLongPressClose()
                    true
                }
                else -> false
            }
        }

        rootView.setOnTouchListener(dragListener)
        btnMiniBubble.setOnTouchListener(dragListener)
        windowManager.addView(rootView, params)
    }

    @SuppressLint("DiscouragedApi")
    private fun attachCloseButton(inflated: View, btnMinimize: View): View {
        val customCloseId = resources.getIdentifier("btnCloseOverlay", "id", packageName)
        if (customCloseId != 0) {
            val xmlCloseBtn = inflated.findViewById<View?>(customCloseId)
            if (xmlCloseBtn != null) {
                xmlCloseBtn.setOnClickListener { stopOverlayAndService() }
                return inflated
            }
        }

        val closeBtn = createCloseButtonView()
        val parent = btnMinimize.parent
        if (parent is LinearLayout && parent.orientation == LinearLayout.HORIZONTAL) {
            val lp = LinearLayout.LayoutParams(dp(28), dp(28)).apply {
                marginStart = dp(6)
                gravity = Gravity.CENTER_VERTICAL
            }
            val insertIndex = (parent.indexOfChild(btnMinimize) + 1).coerceAtMost(parent.childCount)
            parent.addView(closeBtn, insertIndex, lp)
            return inflated
        }

        // 若版面不是水平 LinearLayout，外包一層 FrameLayout 將 ✕ 疊在右上角
        val wrapper = FrameLayout(this)
        wrapper.addView(
            inflated,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT
            )
        )
        val badgeLp = FrameLayout.LayoutParams(dp(28), dp(28), Gravity.TOP or Gravity.END).apply {
            topMargin = dp(6)
            marginEnd = dp(6)
        }
        closeBtn.elevation = dp(6).toFloat()
        wrapper.addView(closeBtn, badgeLp)
        fallbackCloseView = closeBtn
        return wrapper
    }

    private fun createCloseButtonView(): TextView {
        return TextView(this).apply {
            text = "✕"
            gravity = Gravity.CENTER
            contentDescription = "關閉懸浮視窗"
            setTextColor(Color.parseColor("#FCA5A5"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#33F43F5E"))
                cornerRadius = dp(7).toFloat()
                setStroke(dp(1), Color.parseColor("#99F87171"))
            }
            setOnClickListener { stopOverlayAndService() }
        }
    }

    private fun cancelLongPressClose() {
        longPressCloseRunnable?.let { mainHandler.removeCallbacks(it) }
        longPressCloseRunnable = null
    }

    private fun safeUpdateLayout() {
        val view = overlayView ?: return
        val params = overlayParams ?: return
        if (::windowManager.isInitialized && view.isAttachedToWindow) {
            runCatching { windowManager.updateViewLayout(view, params) }
        }
    }

    private fun stopOverlayAndService() {
        if (isStopping) return
        isStopping = true
        cleanupResources()
        stopForeground(STOP_FOREGROUND_REMOVE)
        mainHandler.post { onOverlayClosed?.invoke() }
        stopSelf()
    }

    private fun applyFontAndOriginalPref() {
        mainHandler.post {
            val tvMain = overlayView?.findViewById<TextView>(R.id.tvPrimarySub)
            val tvOrig = overlayView?.findViewById<TextView>(R.id.tvOriginalSub)
            val btnOrig = overlayView?.findViewById<TextView>(R.id.btnToggleOrig)
            val btnFont = overlayView?.findViewById<TextView>(R.id.btnFontSize)

            val mainSp = when (fontSizeIndex) {
                0 -> 14f
                2 -> 19f
                else -> 16f
            }
            tvMain?.setTextSize(TypedValue.COMPLEX_UNIT_SP, mainSp)
            tvOrig?.setTextSize(TypedValue.COMPLEX_UNIT_SP, mainSp - 3.5f)

            btnOrig?.text = if (showOriginal) "原文:開" else "原文:關"
            btnOrig?.setTextColor(if (showOriginal) Color.parseColor("#38BDF8") else Color.parseColor("#64748B"))

            btnFont?.text = when (fontSizeIndex) {
                0 -> "字:小"
                2 -> "字:大"
                else -> "字:中"
            }

            if (!showOriginal) {
                tvOrig?.visibility = View.GONE
            } else if (!tvOrig?.text.isNullOrEmpty()) {
                tvOrig?.visibility = View.VISIBLE
            }
        }
    }

    private fun refreshModeUI() {
        mainHandler.post {
            val btnToggleMode = overlayView?.findViewById<TextView>(R.id.btnToggleMode)
            if (currentMode == MODE_STREAM) {
                btnToggleMode?.text = "🎙️ 直播內錄"
                updateTranslatedText("低延遲串流就緒，等待主播語音...", "")
                updateChatText("")
            } else {
                btnToggleMode?.text = "📱 社群滑動"
                updateTranslatedText("滑動頁面，外文貼文將即時翻為繁體中文...", "")
                updateChatText("")
            }
        }
    }

    private fun cleanSenseVoiceOutput(raw: String): String {
        if (raw.contains("<|Music|>") || raw.contains("<|Applause|>") || raw.contains("<|Laughter|>")) {
            val withoutTags = raw.replace(Regex("<\\|[^|]+\\|>"), "").trim()
            if (withoutTags.length < 2) return ""
        }
        return raw.replace(Regex("<\\|[^|]+\\|>"), "")
            .replace(Regex("\\s+"), " ")
            .trim()
    }

    @SuppressLint("MissingPermission")
    private fun startInternalAudioRecognition(
        myGen: Int,
        projection: MediaProjection,
        localTranslator: OfflineTranslator
    ) {
        audioThread = thread(name = "FastAudioThread") {
            var localRecognizer: OfflineRecognizer? = null
            var localRecord: AudioRecord? = null
            try {
                val config = OfflineRecognizerConfig(
                    modelConfig = OfflineModelConfig(
                        senseVoice = OfflineSenseVoiceModelConfig(
                            model = "sense-voice/model.int8.onnx"
                        ),
                        tokens = "sense-voice/tokens.txt",
                        numThreads = 4,
                        debug = false
                    )
                )
                localRecognizer = OfflineRecognizer(assetManager = assets, config = config)

                val captureConfig = AudioPlaybackCaptureConfiguration.Builder(projection)
                    .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
                    .addMatchingUsage(AudioAttributes.USAGE_GAME)
                    .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
                    .excludeUid(Process.myUid())
                    .build()

                val sampleRate = 16000
                val audioFormat = AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(sampleRate)
                    .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
                    .build()

                val minBuf = AudioRecord.getMinBufferSize(
                    sampleRate,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT
                )

                localRecord = AudioRecord.Builder()
                    .setAudioFormat(audioFormat)
                    .setBufferSizeInBytes(minBuf * 2)
                    .setAudioPlaybackCaptureConfig(captureConfig)
                    .build()

                activeAudioRecord = localRecord
                if (!isRunning || myGen != sessionGen) return@thread
                localRecord.startRecording()

                val readChunk = ShortArray(1600)
                val preRollBuffer = ArrayDeque<FloatArray>()
                val speechBuffer = mutableListOf<Float>()
                var isSpeaking = false
                var lastVoiceMs = System.currentTimeMillis()
                var chunkStartMs = System.currentTimeMillis()

                while (isRunning && myGen == sessionGen) {
                    if (currentMode != MODE_STREAM) {
                        speechBuffer.clear()
                        preRollBuffer.clear()
                        isSpeaking = false
                        try {
                            Thread.sleep(200)
                        } catch (_: InterruptedException) {
                            break
                        }
                        continue
                    }

                    val readCount = localRecord.read(readChunk, 0, readChunk.size)
                    if (readCount <= 0) {
                        if (!isRunning || myGen != sessionGen) break
                        continue
                    }

                    var sumSq = 0.0
                    val floatChunk = FloatArray(readCount)
                    for (i in 0 until readCount) {
                        val normalized = readChunk[i] / 32768.0f
                        floatChunk[i] = normalized
                        sumSq += normalized * normalized
                    }
                    val rms = sqrt(sumSq / readCount)
                    val now = System.currentTimeMillis()

                    if (rms > 0.0015) {
                        if (!isSpeaking) {
                            isSpeaking = true
                            chunkStartMs = now
                            for (pre in preRollBuffer) {
                                for (s in pre) speechBuffer.add(s)
                            }
                            preRollBuffer.clear()
                        }
                        lastVoiceMs = now
                        for (sample in floatChunk) speechBuffer.add(sample)
                    } else if (isSpeaking) {
                        for (sample in floatChunk) speechBuffer.add(sample)
                    } else {
                        if (preRollBuffer.size >= 2) preRollBuffer.removeFirst()
                        preRollBuffer.addLast(floatChunk)
                    }

                    // 低延遲切分：停頓 380ms 或連續說話滿 2.2 秒立即輸出翻譯
                    if (isSpeaking && (now - lastVoiceMs >= 380 || now - chunkStartMs >= 2200)) {
                        val samples = speechBuffer.toFloatArray()
                        speechBuffer.clear()
                        isSpeaking = false

                        if (samples.size > sampleRate * 0.35 && isRunning && myGen == sessionGen) {
                            var peak = 0.001f
                            for (s in samples) peak = max(peak, abs(s))
                            val gain = (0.35f / peak).coerceIn(1.0f, 15.0f)
                            if (gain > 1.05f) {
                                for (i in samples.indices) {
                                    samples[i] = (samples[i] * gain).coerceIn(-1.0f, 1.0f)
                                }
                            }

                            val stream = localRecognizer.createStream()
                            stream.acceptWaveform(samples, sampleRate)
                            localRecognizer.decode(stream)
                            val rawResult = localRecognizer.getResult(stream)?.text ?: ""
                            stream.release()

                            val cleanSpeech = cleanSenseVoiceOutput(rawResult)
                            if (cleanSpeech.length >= 2 && currentMode == MODE_STREAM && isRunning && myGen == sessionGen) {
                                localTranslator.translateSmart(cleanSpeech, skipIfSameAsTarget = false) { translated ->
                                    if (!translated.isNullOrEmpty() && currentMode == MODE_STREAM && isRunning && myGen == sessionGen) {
                                        updateTranslatedText(translated, cleanSpeech)
                                    }
                                }
                            }
                        }
                    }
                }
            } catch (t: Throwable) {
                if (isRunning && myGen == sessionGen) {
                    updateTranslatedText("內錄音訊異常：${t.message}", "")
                }
            } finally {
                // 在同一條執行緒安全釋放，避免關閉當下正在 decode 造成閃退
                if (activeAudioRecord === localRecord) activeAudioRecord = null
                runCatching { localRecord?.stop() }
                runCatching { localRecord?.release() }
                runCatching { localRecognizer?.release() }
            }
        }
    }

    private fun startContinuousScreenOcr(
        myGen: Int,
        projection: MediaProjection,
        localTranslator: OfflineTranslator,
        sourceLang: String
    ) {
        try {
            val metrics = resources.displayMetrics
            val scale = 0.5f
            val width = (metrics.widthPixels * scale).toInt()
            val height = (metrics.heightPixels * scale).toInt()
            val density = metrics.densityDpi

            val localReader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2)
            imageReader = localReader
            virtualDisplay = projection.createVirtualDisplay(
                "OshiScrollOcrDisplay",
                width,
                height,
                density,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                localReader.surface,
                null,
                mainHandler
            )

            val jaLatinRecognizer = TextRecognition.getClient(JapaneseTextRecognizerOptions.Builder().build())
            val koRecognizer = TextRecognition.getClient(KoreanTextRecognizerOptions.Builder().build())
            val ocrBusy = AtomicBoolean(false)

            ocrThread = thread(name = "FastOcrThread") {
                try {
                    while (isRunning && myGen == sessionGen) {
                        val sleepMs = if (currentMode == MODE_FEED) 300L else 1200L
                        try {
                            Thread.sleep(sleepMs)
                        } catch (_: InterruptedException) {
                            break
                        }

                        if (!isRunning || myGen != sessionGen || isMinimized || ocrBusy.get()) continue

                        val image = try {
                            localReader.acquireLatestImage()
                        } catch (_: Throwable) {
                            null
                        } ?: continue

                        try {
                            val plane = image.planes[0]
                            val buffer = plane.buffer
                            val pixelStride = plane.pixelStride
                            val rowStride = plane.rowStride
                            val rowPadding = rowStride - pixelStride * width

                            val rawBitmap = Bitmap.createBitmap(
                                width + rowPadding / pixelStride,
                                height,
                                Bitmap.Config.ARGB_8888
                            )
                            rawBitmap.copyPixelsFromBuffer(buffer)

                            val screenBitmap = Bitmap.createBitmap(rawBitmap, 0, 0, width, height)
                            rawBitmap.recycle()

                            maskOverlayArea(screenBitmap, scale)

                            if (!hasFrameChanged(screenBitmap)) {
                                screenBitmap.recycle()
                                continue
                            }

                            val targetBitmap = if (currentMode == MODE_STREAM) {
                                val cropTop = (height * 0.52f).toInt()
                                val chatBmp = Bitmap.createBitmap(screenBitmap, 0, cropTop, width, height - cropTop)
                                screenBitmap.recycle()
                                chatBmp
                            } else {
                                val topMargin = (height * 0.06f).toInt()
                                val bottomMargin = (height * 0.94f).toInt()
                                val feedBmp = Bitmap.createBitmap(screenBitmap, 0, topMargin, width, bottomMargin - topMargin)
                                screenBitmap.recycle()
                                feedBmp
                            }

                            ocrBusy.set(true)
                            processBitmapOcr(
                                myGen,
                                targetBitmap,
                                sourceLang,
                                localTranslator,
                                jaLatinRecognizer,
                                koRecognizer,
                                ocrBusy
                            )
                        } catch (_: Throwable) {
                            ocrBusy.set(false)
                        } finally {
                            image.close()
                        }
                    }
                } finally {
                    jaLatinRecognizer.close()
                    koRecognizer.close()
                }
            }
        } catch (t: Throwable) {
            if (isRunning && myGen == sessionGen) {
                updateTranslatedText("畫面擷取異常：${t.message}", "")
            }
        }
    }

    private fun maskOverlayArea(bitmap: Bitmap, scale: Float) {
        val view = overlayView ?: return
        val loc = IntArray(2)
        view.getLocationOnScreen(loc)
        if (view.width <= 0 || view.height <= 0) return

        val canvas = Canvas(bitmap)
        val paint = Paint().apply {
            color = Color.BLACK
            style = Paint.Style.FILL
        }
        canvas.drawRect(
            Rect(
                (loc[0] * scale).toInt(),
                (loc[1] * scale).toInt(),
                ((loc[0] + view.width) * scale).toInt(),
                ((loc[1] + view.height) * scale).toInt()
            ),
            paint
        )
    }

    private fun hasFrameChanged(bitmap: Bitmap): Boolean {
        val thumb = Bitmap.createScaledBitmap(bitmap, 32, 64, false)
        val pixels = IntArray(32 * 64)
        thumb.getPixels(pixels, 0, 32, 0, 0, 32, 64)
        thumb.recycle()

        val luma = IntArray(pixels.size) { i ->
            val p = pixels[i]
            (((p shr 16) and 0xFF) + ((p shr 8) and 0xFF) + (p and 0xFF)) / 3
        }

        val prev = prevThumb ?: run {
            prevThumb = luma
            return true
        }

        var diffSum = 0L
        for (i in luma.indices) diffSum += abs(luma[i] - prev[i])
        return if (diffSum.toFloat() / luma.size >= 1.5f) {
            prevThumb = luma
            true
        } else {
            false
        }
    }

    private fun mergeLinesNaturally(rawBlock: String): String {
        val lines = rawBlock.lines().map { it.trim() }.filter { it.isNotEmpty() }
        if (lines.isEmpty()) return ""
        val sb = StringBuilder()
        for (i in lines.indices) {
            val line = lines[i]
            if (i > 0) {
                val prevLast = sb.lastOrNull()
                val currFirst = line.firstOrNull()
                if (prevLast != null && currFirst != null && prevLast.code < 128 && currFirst.code < 128) {
                    sb.append(' ')
                }
            }
            sb.append(line)
        }
        return sb.toString().trim()
    }

    private fun processBitmapOcr(
        myGen: Int,
        bitmap: Bitmap,
        sourceLang: String,
        localTranslator: OfflineTranslator,
        jaLatinRecognizer: com.google.mlkit.vision.text.TextRecognizer,
        koRecognizer: com.google.mlkit.vision.text.TextRecognizer,
        ocrBusy: AtomicBoolean
    ) {
        thread(name = "OcrWorker") {
            try {
                if (!isRunning || myGen != sessionGen) return@thread
                val inputImage = InputImage.fromBitmap(bitmap, 0)
                val extractedBlocks = LinkedHashSet<String>()

                if (sourceLang == "ko") {
                    val res = Tasks.await(koRecognizer.process(inputImage))
                    res.textBlocks.forEach { extractedBlocks.add(mergeLinesNaturally(it.text)) }
                } else if (sourceLang == "auto") {
                    val resJa = Tasks.await(jaLatinRecognizer.process(inputImage))
                    resJa.textBlocks.forEach { extractedBlocks.add(mergeLinesNaturally(it.text)) }
                    if (resJa.text.any { it in '\uAC00'..'\uD7AF' }) {
                        val resKo = Tasks.await(koRecognizer.process(inputImage))
                        resKo.textBlocks.forEach { extractedBlocks.add(mergeLinesNaturally(it.text)) }
                    }
                } else {
                    val res = Tasks.await(jaLatinRecognizer.process(inputImage))
                    res.textBlocks.forEach { extractedBlocks.add(mergeLinesNaturally(it.text)) }
                }

                if (!isRunning || myGen != sessionGen) return@thread
                if (currentMode == MODE_FEED) {
                    handleFeedBlocks(myGen, localTranslator, extractedBlocks.toList())
                } else {
                    handleStreamChatBlocks(myGen, localTranslator, extractedBlocks.toList())
                }
            } catch (_: Throwable) {
            } finally {
                bitmap.recycle()
                ocrBusy.set(false)
            }
        }
    }

    private fun isNoiseText(text: String): Boolean {
        if (text.length < 3) return true
        if (text.matches(Regex("^[0-9.,KkMmWw萬億:：/\\-\\s]+$"))) return true
        if (text.matches(Regex("^[0-9]+[smhd分時天前]+$"))) return true
        if (text.startsWith("@") && !text.contains(" ")) return true
        if (text.startsWith("http://") || text.startsWith("https://")) return true
        if (text.all { it.code < 128 } && text.length < 8) return true
        return false
    }

    private fun handleFeedBlocks(
        myGen: Int,
        localTranslator: OfflineTranslator,
        cleanBlocks: List<String>
    ) {
        val primaryPost = cleanBlocks
            .filter { !isNoiseText(it) }
            .maxByOrNull { it.length } ?: return

        localTranslator.translateSmart(primaryPost, skipIfSameAsTarget = true) { translated ->
            if (!translated.isNullOrEmpty() && currentMode == MODE_FEED && isRunning && myGen == sessionGen) {
                updateTranslatedText(translated, primaryPost)
            }
        }
    }

    private fun handleStreamChatBlocks(
        myGen: Int,
        localTranslator: OfflineTranslator,
        cleanBlocks: List<String>
    ) {
        val newComments = mutableListOf<String>()
        for (line in cleanBlocks) {
            if (!isNoiseText(line) && !seenStreamLines.contains(line)) {
                if (seenStreamLines.size >= 30) seenStreamLines.removeFirst()
                seenStreamLines.addLast(line)
                newComments.add(line)
            }
        }
        val latestChat = newComments.lastOrNull() ?: return
        localTranslator.translateSmart(latestChat, skipIfSameAsTarget = false) { translated ->
            if (!translated.isNullOrEmpty() && currentMode == MODE_STREAM && isRunning && myGen == sessionGen) {
                updateChatText("💬 $translated")
            }
        }
    }

    private fun updateStatusBadge(text: String) {
        mainHandler.post {
            overlayView?.findViewById<TextView>(R.id.btnToggleMode)?.text = text
        }
    }

    private fun updateTranslatedText(translated: String, original: String) {
        mainHandler.post {
            overlayView?.findViewById<TextView>(R.id.tvPrimarySub)?.text = translated
            val tvOrig = overlayView?.findViewById<TextView>(R.id.tvOriginalSub)
            tvOrig?.text = original
            tvOrig?.visibility = if (showOriginal && original.isNotEmpty()) View.VISIBLE else View.GONE
        }
    }

    private fun updateChatText(chatLine: String) {
        mainHandler.post {
            val tvChat = overlayView?.findViewById<TextView>(R.id.tvChatSub)
            tvChat?.text = chatLine
            tvChat?.visibility = if (chatLine.isEmpty()) View.GONE else View.VISIBLE
        }
    }

    private fun removeOverlaySafely() {
        val view = overlayView ?: return
        overlayView = null
        fallbackCloseView = null
        val removeBlock = {
            if (::windowManager.isInitialized && view.isAttachedToWindow) {
                runCatching { windowManager.removeView(view) }
            }
        }
        if (Looper.myLooper() == Looper.getMainLooper()) {
            removeBlock()
        } else {
            mainHandler.post(removeBlock)
        }
    }

    private fun cleanupResources() {
        isRunning = false
        sessionGen++
        cancelLongPressClose()
        removeOverlaySafely()

        val oldAudioRecord = activeAudioRecord
        activeAudioRecord = null
        val oldAudioThread = audioThread
        audioThread = null
        val oldOcrThread = ocrThread
        ocrThread = null
        val oldTranslator = translator
        translator = null

        runCatching { oldAudioRecord?.stop() }
        oldAudioThread?.interrupt()
        oldOcrThread?.interrupt()

        runCatching { virtualDisplay?.release() }
        virtualDisplay = null
        runCatching { imageReader?.close() }
        imageReader = null
        runCatching { mediaProjection?.unregisterCallback(projectionCallback) }
        runCatching { mediaProjection?.stop() }
        mediaProjection = null

        if (oldTranslator != null) {
            thread(name = "OshiCleanupThread", isDaemon = true) {
                runCatching { oldAudioThread?.join(800) }
                runCatching { oldOcrThread?.join(500) }
                runCatching { oldTranslator.close() }
            }
        }
    }

    override fun onDestroy() {
        val shouldNotify = !isStopping
        isStopping = true
        cleanupResources()
        stopForeground(STOP_FOREGROUND_REMOVE)
        if (shouldNotify) {
            onOverlayClosed?.invoke()
        }
        super.onDestroy()
    }

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()
}
