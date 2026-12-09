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
    private val mainHandler = Handler(Looper.getMainLooper())

    @Volatile
    private var isRunning = false
    @Volatile
    private var currentMode = MODE_FEED
    @Volatile
    private var isCollapsed = false

    private val isOcrBusy = AtomicBoolean(false)
    private var prevThumb: IntArray? = null
    private val recentFeedItems = ArrayDeque<String>()
    private val seenStreamLines = ArrayDeque<String>()

    private val projectionCallback = object : MediaProjection.Callback() {
        override fun onStop() {
            isRunning = false
            updateStatusTitle("● 螢幕擷取已由系統停止")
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

        val sourceLang = intent.getStringExtra("SOURCE_LANG") ?: "auto"
        val targetLang = intent.getStringExtra("TARGET_LANG") ?: "zh"
        currentMode = intent.getStringExtra("START_MODE") ?: MODE_FEED
        val glossaryRaw = intent.getStringExtra("GLOSSARY") ?: ""
        val glossaryMap = parseGlossary(glossaryRaw)

        startForegroundNotification()
        setupOverlayWindow()
        refreshModeUI()
        updateStatusTitle("● 正在準備離線字典 (首次約10秒)...")

        val projectionManager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        mediaProjection = projectionManager.getMediaProjection(resultCode, data)
        // Android 14/15 強制要求：建立 VirtualDisplay 或擷取音訊前必須先註冊 Callback
        mediaProjection?.registerCallback(projectionCallback, mainHandler)

        translator = OfflineTranslator(sourceLang, targetLang, glossaryMap)
        translator?.prepareDefaultModel(
            onReady = {
                updateStatusTitle(
                    if (currentMode == MODE_FEED) "● 邊划邊翻運行中" else "● 直播雙軌運行中"
                )
                isRunning = true
                startOfflineSpeechRecognition()
                startContinuousScreenOcr(sourceLang)
            },
            onError = { err ->
                updateStatusTitle("● 離線字典準備失敗")
                updatePrimaryText("[錯誤] 請確認網路連線以完成首次字典下載: $err")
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
            .setContentText("支援社群滑動邊划邊翻與直播雙軌字幕")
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
            y = 110
        }

        val btnToggleMode = overlayView!!.findViewById<TextView>(R.id.btnToggleMode)
        val btnClearFeed = overlayView!!.findViewById<TextView>(R.id.btnClearFeed)
        val btnToggleCollapse = overlayView!!.findViewById<TextView>(R.id.btnToggleCollapse)
        val layoutBody = overlayView!!.findViewById<LinearLayout>(R.id.layoutOverlayBody)

        btnToggleMode.setOnClickListener {
            currentMode = if (currentMode == MODE_FEED) MODE_STREAM else MODE_FEED
            prevThumb = null
            recentFeedItems.clear()
            seenStreamLines.clear()
            refreshModeUI()
        }

        btnClearFeed.setOnClickListener {
            recentFeedItems.clear()
            seenStreamLines.clear()
            prevThumb = null
            updatePrimaryText(
                if (currentMode == MODE_FEED) "已清空，繼續滑動頁面即可即時翻譯..."
                else "[語音] 等待主播說話..."
            )
            updateSecondaryText("")
        }

        btnToggleCollapse.setOnClickListener {
            isCollapsed = !isCollapsed
            layoutBody.visibility = if (isCollapsed) View.GONE else View.VISIBLE
            btnToggleCollapse.text = if (isCollapsed) "展開" else "收合"
            prevThumb = null
        }

        var initialY = 0
        var initialTouchY = 0f
        overlayView!!.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialY = params.y
                    initialTouchY = event.rawY
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    params.y = initialY + (event.rawY - initialTouchY).toInt()
                    windowManager.updateViewLayout(overlayView, params)
                    true
                }
                else -> false
            }
        }

        windowManager.addView(overlayView, params)
    }

    private fun refreshModeUI() {
        mainHandler.post {
            val btnToggleMode = overlayView?.findViewById<TextView>(R.id.btnToggleMode)
            if (currentMode == MODE_FEED) {
                btnToggleMode?.text = "模式: 社群滑動"
                updateStatusTitle("● 邊划邊翻運行中")
                updatePrimaryText("滑動社群頁面，外文貼文將即時翻譯於此...")
                updateSecondaryText("")
            } else {
                btnToggleMode?.text = "模式: 直播雙軌"
                updateStatusTitle("● 直播雙軌運行中")
                updatePrimaryText("[語音] 等待主播說話...")
                updateSecondaryText("[留言] 等待螢幕留言更新...")
            }
        }
    }

    @SuppressLint("MissingPermission")
    private fun startOfflineSpeechRecognition() {
        thread(name = "OfflineAudioThread") {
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
                val speechBuffer = mutableListOf<Float>()
                var isSpeaking = false
                var lastVoiceMs = System.currentTimeMillis()
                var chunkStartMs = System.currentTimeMillis()

                while (isRunning) {
                    if (currentMode != MODE_STREAM) {
                        speechBuffer.clear()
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

                    if (rms > 0.012) {
                        if (!isSpeaking) {
                            isSpeaking = true
                            chunkStartMs = now
                        }
                        lastVoiceMs = now
                        for (sample in floatChunk) speechBuffer.add(sample)
                    } else if (isSpeaking) {
                        for (sample in floatChunk) speechBuffer.add(sample)
                    }

                    if (isSpeaking && (now - lastVoiceMs >= 650 || now - chunkStartMs >= 3800)) {
                        val samples = speechBuffer.toFloatArray()
                        speechBuffer.clear()
                        isSpeaking = false

                        if (samples.size > sampleRate * 0.4) {
                            val stream = recognizer?.createStream()
                            if (stream != null) {
                                stream.acceptWaveform(samples, sampleRate)
                                recognizer?.decode(stream)
                                val rawText = recognizer?.getResult(stream)?.text?.trim() ?: ""
                                stream.release()

                                if (rawText.isNotEmpty() && currentMode == MODE_STREAM) {
                                    translator?.translateSmart(rawText, skipIfSameAsTarget = false) { translated ->
                                        if (!translated.isNullOrEmpty() && currentMode == MODE_STREAM) {
                                            updatePrimaryText("[語音] $rawText\n👉 $translated")
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            } catch (e: Exception) {
                if (currentMode == MODE_STREAM) {
                    updatePrimaryText("[語音錯誤] ${e.message}")
                }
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
                    val sleepMs = if (currentMode == MODE_FEED) 400L else 1400L
                    Thread.sleep(sleepMs)

                    if (isCollapsed || isOcrBusy.get()) continue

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
                            val cropTop = height / 2
                            val chatBmp = Bitmap.createBitmap(screenBitmap, 0, cropTop, width, height - cropTop)
                            screenBitmap.recycle()
                            chatBmp
                        } else {
                            val topMargin = (height * 0.05f).toInt()
                            val feedBmp = Bitmap.createBitmap(screenBitmap, 0, topMargin, width, height - topMargin)
                            screenBitmap.recycle()
                            feedBmp
                        }

                        isOcrBusy.set(true)
                        processBitmapOcr(targetBitmap, sourceLang, jaLatinRecognizer, koRecognizer)
                    } catch (_: Exception) {
                        isOcrBusy.set(false)
                    } finally {
                        image.close()
                    }
                }
                jaLatinRecognizer.close()
                koRecognizer.close()
            }
        } catch (e: Exception) {
            updatePrimaryText("[畫面擷取錯誤] ${e.message}")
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
        val left = (loc[0] * scale).toFloat()
        val top = (loc[1] * scale).toFloat()
        val right = ((loc[0] + view.width) * scale).toFloat()
        val bottom = ((loc[1] + view.height) * scale).toFloat()
        canvas.drawRect(Rect(left.toInt(), top.toInt(), right.toInt(), bottom.toInt()), paint)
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
        return if (avgDiff >= 1.8f) {
            prevThumb = luma
            true
        } else {
            false
        }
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
                    res.textBlocks.forEach { extractedBlocks.add(it.text) }
                } else if (sourceLang == "auto") {
                    val resJa = Tasks.await(jaLatinRecognizer.process(inputImage))
                    resJa.textBlocks.forEach { extractedBlocks.add(it.text) }
                    if (resJa.text.any { it in '\uAC00'..'\uD7AF' }) {
                        val resKo = Tasks.await(koRecognizer.process(inputImage))
                        resKo.textBlocks.forEach { extractedBlocks.add(it.text) }
                    }
                } else {
                    val res = Tasks.await(jaLatinRecognizer.process(inputImage))
                    res.textBlocks.forEach { extractedBlocks.add(it.text) }
                }

                if (currentMode == MODE_FEED) {
                    handleFeedBlocks(extractedBlocks.toList())
                } else {
                    handleStreamChatBlocks(extractedBlocks.toList())
                }
            } catch (_: Exception) {
            } finally {
                bitmap.recycle()
                isOcrBusy.set(false)
            }
        }
    }

    private fun isNoiseText(text: String): Boolean {
        if (text.length < 3) return true
        if (text.matches(Regex("^[0-9.,KkMmWw萬億:：/\\-\\s]+$"))) return true
        if (text.matches(Regex("^[0-9]+[smhd分時天]$"))) return true
        if (text.startsWith("@") && !text.contains(" ")) return true
        if (text.startsWith("http://") || text.startsWith("https://")) return true
        return false
    }

    private fun handleFeedBlocks(rawBlocks: List<String>) {
        val candidateParagraphs = rawBlocks
            .map { it.replace("\n", " ").replace(Regex("\\s+"), " ").trim() }
            .filter { !isNoiseText(it) }
            .take(5)

        for (paragraph in candidateParagraphs) {
            if (currentMode != MODE_FEED) break
            translator?.translateSmart(paragraph, skipIfSameAsTarget = true) { translated ->
                if (!translated.isNullOrEmpty() && currentMode == MODE_FEED) {
                    val previewOrig = if (paragraph.length > 26) paragraph.take(26) + "…" else paragraph
                    val cardEntry = "▸ $translated\n   ($previewOrig)"

                    synchronized(recentFeedItems) {
                        if (recentFeedItems.none { it.startsWith("▸ $translated") }) {
                            if (recentFeedItems.size >= 3) recentFeedItems.removeFirst()
                            recentFeedItems.addLast(cardEntry)

                            val latest = recentFeedItems.lastOrNull() ?: ""
                            val older = recentFeedItems.dropLast(1).reversed().joinToString("\n")
                            updatePrimaryText(latest)
                            updateSecondaryText(older)
                        }
                    }
                }
            }
        }
    }

    private fun handleStreamChatBlocks(rawBlocks: List<String>) {
        val newComments = mutableListOf<String>()
        for (block in rawBlocks) {
            val line = block.replace("\n", " ").trim()
            if (!isNoiseText(line) && !seenStreamLines.contains(line)) {
                if (seenStreamLines.size >= 30) seenStreamLines.removeFirst()
                seenStreamLines.addLast(line)
                newComments.add(line)
            }
        }
        if (newComments.isNotEmpty()) {
            val batch = newComments.takeLast(3).joinToString(" | ")
            translator?.translateSmart(batch, skipIfSameAsTarget = false) { translated ->
                if (!translated.isNullOrEmpty() && currentMode == MODE_STREAM) {
                    updateSecondaryText("[留言] $translated")
                }
            }
        }
    }

    private fun updateStatusTitle(text: String) {
        mainHandler.post {
            overlayView?.findViewById<TextView>(R.id.tvOverlayTitle)?.text = text
        }
    }

    private fun updatePrimaryText(text: String) {
        mainHandler.post {
            overlayView?.findViewById<TextView>(R.id.tvPrimarySub)?.text = text
        }
    }

    private fun updateSecondaryText(text: String) {
        mainHandler.post {
            val tv = overlayView?.findViewById<TextView>(R.id.tvSecondarySub)
            tv?.visibility = if (text.isEmpty()) View.GONE else View.VISIBLE
            tv?.text = text
        }
    }

    override fun onDestroy() {
        isRunning = false
        audioRecord?.stop()
        audioRecord?.release()
        virtualDisplay?.release()
        imageReader?.close()
        mediaProjection?.unregisterCallback(projectionCallback)
        mediaProjection?.stop()
        recognizer?.release()
        translator?.close()
        overlayView?.let { windowManager.removeView(it) }
        super.onDestroy()
    }
}
