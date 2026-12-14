package com.joshroy.oshitranslate

import android.annotation.SuppressLint
import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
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
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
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
    }

    private var mediaProjection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null
    private var audioRecord: AudioRecord? = null
    private var recognizer: OfflineRecognizer? = null
    private var translator: OfflineTranslator? = null

    private lateinit var windowManager: WindowManager
    private var overlayView: View? = null
    private var overlayParams: WindowManager.LayoutParams? = null
    private val mainHandler = Handler(Looper.getMainLooper())

    @Volatile
    private var isRunning = false
    @Volatile
    private var currentMode = MODE_STREAM
    @Volatile
    private var isMinimized = false
    @Volatile
    private var showOriginal = true
    private var fontSizeIndex = 1

    private val isOcrBusy = AtomicBoolean(false)
    private var prevThumb: IntArray? = null
    private val seenStreamLines = ArrayDeque<String>()

    private val projectionCallback = object : MediaProjection.Callback() {
        override fun onStop() {
            isRunning = false
            updateStatusBadge("● 擷取已中斷")
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val resultCode = intent?.getIntExtra("RESULT_CODE", Activity.RESULT_CANCELED) ?: return START_NOT_STICKY
        val data = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra("DATA", Intent::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra("DATA")
        } ?: return START_NOT_STICKY

        cleanupResources()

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
        updateStatusBadge("⏳ 載入離線字典...")

        val projectionManager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        mediaProjection = projectionManager.getMediaProjection(resultCode, data)
        mediaProjection?.registerCallback(projectionCallback, mainHandler)

        translator = OfflineTranslator(sourceLang, targetLang, glossaryMap)
        translator?.prepareDefaultModel(
            onReady = {
                updateStatusBadge(if (currentMode == MODE_STREAM) "🎙️ 直播內錄" else "📱 社群滑動")
                isRunning = true
                startInternalAudioRecognition()
                startContinuousScreenOcr(sourceLang)
            },
            onError = { err ->
                updateStatusBadge("⚠️ 字典失敗")
                updateTranslatedText("離線字典下載失敗，請開啟網路連線後重試：$err", "")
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
        val channelId = "oshi_translate_channel"
        val manager = getSystemService(NotificationManager::class.java)
        val channel = NotificationChannel(channelId, "即時畫面與語音翻譯", NotificationManager.IMPORTANCE_LOW)
        manager.createNotificationChannel(channel)

        val notification: Notification = NotificationCompat.Builder(this, channelId)
            .setContentTitle("OshiLive 離線即時翻譯運行中")
            .setContentText("純內錄音訊與畫面轉譯（支援耳機收聽）")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .build()

        startForeground(
            1001,
            notification,
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        )
    }

    @SuppressLint("ClickableViewAccessibility", "InflateParams")
    private fun setupOverlayWindow() {
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        overlayView = LayoutInflater.from(this).inflate(R.layout.overlay_subtitle, null)

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            y = 120
        }
        overlayParams = params

        val cardExpanded = overlayView!!.findViewById<LinearLayout>(R.id.cardExpanded)
        val btnMiniBubble = overlayView!!.findViewById<TextView>(R.id.btnMiniBubble)
        val btnToggleMode = overlayView!!.findViewById<TextView>(R.id.btnToggleMode)
        val btnToggleOrig = overlayView!!.findViewById<TextView>(R.id.btnToggleOrig)
        val btnFontSize = overlayView!!.findViewById<TextView>(R.id.btnFontSize)
        val btnMinimize = overlayView!!.findViewById<TextView>(R.id.btnMinimize)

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
            btnMiniBubble.visibility = View.VISIBLE
            params.width = WindowManager.LayoutParams.WRAP_CONTENT
            params.gravity = Gravity.TOP or Gravity.END
            params.x = 24
            windowManager.updateViewLayout(overlayView, params)
            prevThumb = null
        }

        btnMiniBubble.setOnClickListener {
            isMinimized = false
            btnMiniBubble.visibility = View.GONE
            cardExpanded.visibility = View.VISIBLE
            params.width = WindowManager.LayoutParams.MATCH_PARENT
            params.gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            params.x = 0
            windowManager.updateViewLayout(overlayView, params)
            prevThumb = null
        }

        var initialX = 0
        var initialY = 0
        var initialTouchX = 0f
        var initialTouchY = 0f
        var isDragging = false

        val dragListener = View.OnTouchListener { v, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = params.x
                    initialY = params.y
                    initialTouchX = event.rawX
                    initialTouchY = event.rawY
                    isDragging = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - initialTouchX).toInt()
                    val dy = (event.rawY - initialTouchY).toInt()
                    if (abs(dx) > 8 || abs(dy) > 8) {
                        isDragging = true
                        if (isMinimized) {
                            params.x = initialX - dx
                        }
                        params.y = initialY + dy
                        windowManager.updateViewLayout(overlayView, params)
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (!isDragging && v.id == R.id.btnMiniBubble) {
                        v.performClick()
                    }
                    true
                }
                else -> false
            }
        }

        overlayView!!.setOnTouchListener(dragListener)
        btnMiniBubble.setOnTouchListener(dragListener)

        windowManager.addView(overlayView, params)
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
            val subSp = mainSp - 3.5f

            tvMain?.setTextSize(TypedValue.COMPLEX_UNIT_SP, mainSp)
            tvOrig?.setTextSize(TypedValue.COMPLEX_UNIT_SP, subSp)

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
                updateTranslatedText("等待主播語音（耳機純內錄中）...", "")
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
    private fun startInternalAudioRecognition() {
        thread(name = "InternalAudioThread") {
            try {
                val config = OfflineRecognizerConfig(
                    modelConfig = OfflineModelConfig(
                        senseVoice = OfflineSenseVoiceModelConfig(
                            model = "sense-voice/model.int8.onnx"
                        ),
                        tokens = "sense-voice/tokens.txt",
                        numThreads = 2,
                        debug = false
                    )
                )
                recognizer = OfflineRecognizer(assetManager = assets, config = config)

                val projection = mediaProjection ?: return@thread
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

                audioRecord = AudioRecord.Builder()
                    .setAudioFormat(audioFormat)
                    .setBufferSizeInBytes(minBuf * 2)
                    .setAudioPlaybackCaptureConfig(captureConfig)
                    .build()

                audioRecord?.startRecording()

                val readChunk = ShortArray(1600)
                val preRollBuffer = ArrayDeque<FloatArray>()
                val speechBuffer = mutableListOf<Float>()
                var isSpeaking = false
                var lastVoiceMs = System.currentTimeMillis()
                var chunkStartMs = System.currentTimeMillis()

                while (isRunning) {
                    if (currentMode != MODE_STREAM) {
                        speechBuffer.clear()
                        preRollBuffer.clear()
                        isSpeaking = false
                        Thread.sleep(250)
                        continue
                    }

                    val readCount = audioRecord?.read(readChunk, 0, readChunk.size) ?: 0
                    if (readCount <= 0) continue

                    var sumSq = 0.0
                    val floatChunk = FloatArray(readCount)
                    for (i in 0 until readCount) {
                        val normalized = readChunk[i] / 32768.0f
                        floatChunk[i] = normalized
                        sumSq += normalized * normalized
                    }
                    val rms = sqrt(sumSq / readCount)
                    val now = System.currentTimeMillis()

                    // 降低觸發門檻至 0.0015，確保戴耳機調低媒體音量時仍能穩定捕捉內音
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

                    if (isSpeaking && (now - lastVoiceMs >= 750 || now - chunkStartMs >= 4800)) {
                        val samples = speechBuffer.toFloatArray()
                        speechBuffer.clear()
                        isSpeaking = false

                        if (samples.size > sampleRate * 0.4) {
                            // 自動音量增益補償，解決耳機低音量造成辨識率低的問題
                            var peak = 0.001f
                            for (s in samples) {
                                peak = max(peak, abs(s))
                            }
                            val gain = (0.35f / peak).coerceIn(1.0f, 15.0f)
                            if (gain > 1.05f) {
                                for (i in samples.indices) {
                                    samples[i] = (samples[i] * gain).coerceIn(-1.0f, 1.0f)
                                }
                            }

                            val stream = recognizer?.createStream()
                            if (stream != null) {
                                stream.acceptWaveform(samples, sampleRate)
                                recognizer?.decode(stream)
                                val rawResult = recognizer?.getResult(stream)?.text ?: ""
                                stream.release()

                                val cleanSpeech = cleanSenseVoiceOutput(rawResult)
                                if (cleanSpeech.length >= 2 && currentMode == MODE_STREAM) {
                                    translator?.translateSmart(cleanSpeech, skipIfSameAsTarget = false) { translated ->
                                        if (!translated.isNullOrEmpty() && currentMode == MODE_STREAM) {
                                            updateTranslatedText(translated, cleanSpeech)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            } catch (t: Throwable) {
                updateTranslatedText("語音引擎啟動異常：${t.javaClass.simpleName} - ${t.message}", "")
            }
        }
    }

    private fun startContinuousScreenOcr(sourceLang: String) {
        try {
            val metrics = resources.displayMetrics
            val scale = 0.5f
            val width = (metrics.widthPixels * scale).toInt()
            val height = (metrics.heightPixels * scale).toInt()
            val density = metrics.densityDpi

            imageReader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2)
            virtualDisplay = mediaProjection?.createVirtualDisplay(
                "OshiScrollOcrDisplay",
                width,
                height,
                density,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                imageReader?.surface,
                null,
                mainHandler
            )

            val jaLatinRecognizer = TextRecognition.getClient(JapaneseTextRecognizerOptions.Builder().build())
            val koRecognizer = TextRecognition.getClient(KoreanTextRecognizerOptions.Builder().build())

            thread(name = "ScrollOcrThread") {
                while (isRunning) {
                    val sleepMs = if (currentMode == MODE_FEED) 450L else 1500L
                    Thread.sleep(sleepMs)

                    if (isMinimized || isOcrBusy.get()) continue

                    val image = imageReader?.acquireLatestImage() ?: continue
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

                        isOcrBusy.set(true)
                        processBitmapOcr(targetBitmap, sourceLang, jaLatinRecognizer, koRecognizer)
                    } catch (_: Throwable) {
                        isOcrBusy.set(false)
                    } finally {
                        image.close()
                    }
                }
                jaLatinRecognizer.close()
                koRecognizer.close()
            }
        } catch (t: Throwable) {
            updateTranslatedText("畫面擷取啟動異常：${t.javaClass.simpleName} - ${t.message}", "")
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
        val left = (loc[0] * scale).toInt()
        val top = (loc[1] * scale).toInt()
        val right = ((loc[0] + view.width) * scale).toInt()
        val bottom = ((loc[1] + view.height) * scale).toInt()
        canvas.drawRect(Rect(left, top, right, bottom), paint)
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

        val prev = prevThumb
        if (prev == null) {
            prevThumb = luma
            return true
        }

        var diffSum = 0L
        for (i in luma.indices) {
            diffSum += abs(luma[i] - prev[i])
        }
        val avgDiff = diffSum.toFloat() / luma.size
        return if (avgDiff >= 1.5f) {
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
                val isLatinBoundary = prevLast != null && currFirst != null &&
                        prevLast.code < 128 && currFirst.code < 128
                if (isLatinBoundary) sb.append(' ')
            }
            sb.append(line)
        }
        return sb.toString().trim()
    }

    private fun processBitmapOcr(
        bitmap: Bitmap,
        sourceLang: String,
        jaLatinRecognizer: com.google.mlkit.vision.text.TextRecognizer,
        koRecognizer: com.google.mlkit.vision.text.TextRecognizer
    ) {
        thread(name = "OcrWorker") {
            try {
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

                if (currentMode == MODE_FEED) {
                    handleFeedBlocks(extractedBlocks.toList())
                } else {
                    handleStreamChatBlocks(extractedBlocks.toList())
                }
            } catch (_: Throwable) {
            } finally {
                bitmap.recycle()
                isOcrBusy.set(false)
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

    private fun handleFeedBlocks(cleanBlocks: List<String>) {
        val mainPosts = cleanBlocks
            .filter { !isNoiseText(it) }
            .sortedByDescending { it.length }
            .take(2)

        if (mainPosts.isEmpty()) return
        val primaryPost = mainPosts.first()

        translator?.translateSmart(primaryPost, skipIfSameAsTarget = true) { translated ->
            if (!translated.isNullOrEmpty() && currentMode == MODE_FEED) {
                updateTranslatedText(translated, primaryPost)
            }
        }
    }

    private fun handleStreamChatBlocks(cleanBlocks: List<String>) {
        val newComments = mutableListOf<String>()
        for (line in cleanBlocks) {
            if (!isNoiseText(line) && !seenStreamLines.contains(line)) {
                if (seenStreamLines.size >= 30) seenStreamLines.removeFirst()
                seenStreamLines.addLast(line)
                newComments.add(line)
            }
        }
        val latestChat = newComments.lastOrNull() ?: return
        translator?.translateSmart(latestChat, skipIfSameAsTarget = false) { translated ->
            if (!translated.isNullOrEmpty() && currentMode == MODE_STREAM) {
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

    private fun cleanupResources() {
        isRunning = false
        try { audioRecord?.stop() } catch (_: Exception) {}
        try { audioRecord?.release() } catch (_: Exception) {}
        audioRecord = null
        try { virtualDisplay?.release() } catch (_: Exception) {}
        virtualDisplay = null
        try { imageReader?.close() } catch (_: Exception) {}
        imageReader = null
        try { mediaProjection?.unregisterCallback(projectionCallback) } catch (_: Exception) {}
        try { mediaProjection?.stop() } catch (_: Exception) {}
        mediaProjection = null
        try { recognizer?.release() } catch (_: Exception) {}
        recognizer = null
        try { translator?.close() } catch (_: Exception) {}
        translator = null
        overlayView?.let {
            try { windowManager.removeView(it) } catch (_: Exception) {}
        }
        overlayView = null
    }

    override fun onDestroy() {
        cleanupResources()
        super.onDestroy()
    }
}