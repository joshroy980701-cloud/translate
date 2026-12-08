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
import android.graphics.PixelFormat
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
import android.widget.TextView
import androidx.core.app.NotificationCompat
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions
import com.google.mlkit.vision.text.korean.KoreanTextRecognizerOptions
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.k2fsa.sherpa.onnx.OfflineModelConfig
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig
import com.k2fsa.sherpa.onnx.OfflineSenseVoiceModelConfig
import kotlin.concurrent.thread
import kotlin.math.sqrt

class LiveTranslateService : Service() {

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
    private var ocrEnabled = true
    private val seenLines = ArrayDeque<String>()

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val resultCode = intent?.getIntExtra("RESULT_CODE", Activity.RESULT_CANCELED) ?: return START_NOT_STICKY
        val data = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra("DATA", Intent::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra("DATA")
        } ?: return START_NOT_STICKY

        val sourceLang = intent.getStringExtra("SOURCE_LANG") ?: "ja"
        val glossaryRaw = intent.getStringExtra("GLOSSARY") ?: ""
        val glossaryMap = parseGlossary(glossaryRaw)

        startForegroundNotification()
        setupOverlayWindow()

        val projectionManager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        mediaProjection = projectionManager.getMediaProjection(resultCode, data)

        translator = OfflineTranslator(sourceLang, glossaryMap)
        translator?.prepareModel(
            onReady = {
                updateVoiceText("[系統] 離線引擎已就緒，開始擷取直播聲音與畫面...")
                isRunning = true
                startOfflineSpeechRecognition()
                startScreenChatOcr(sourceLang)
            },
            onError = { err ->
                updateVoiceText("[錯誤] 語言包下載失敗: $err")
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
        val channel = NotificationChannel(channelId, "直播即時翻譯", NotificationManager.IMPORTANCE_LOW)
        manager.createNotificationChannel(channel)

        val notification: Notification = NotificationCompat.Builder(this, channelId)
            .setContentTitle("OshiLive 離線翻譯運行中")
            .setContentText("正在即時翻譯直播語音與畫面留言")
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
            y = 140
        }

        val btnToggleOcr = overlayView!!.findViewById<TextView>(R.id.btnToggleOcr)
        btnToggleOcr.setOnClickListener {
            ocrEnabled = !ocrEnabled
            btnToggleOcr.text = if (ocrEnabled) "留言翻譯: 開" else "留言翻譯: 關"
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

                val readChunk = ShortArray(1600) // 每 0.1 秒讀取一次
                val speechBuffer = mutableListOf<Float>()
                var isSpeaking = false
                var lastVoiceMs = System.currentTimeMillis()
                var chunkStartMs = System.currentTimeMillis()

                while (isRunning) {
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

                                if (rawText.isNotEmpty()) {
                                    translator?.translate(rawText) { translated ->
                                        updateVoiceText("[語音] $rawText\n👉 $translated")
                                    }
                                }
                            }
                        }
                    }
                }
            } catch (e: Exception) {
                updateVoiceText("[語音錯誤] ${e.message}")
            }
        }
    }

    private fun startScreenChatOcr(sourceLang: String) {
        val metrics = resources.displayMetrics
        val width = metrics.widthPixels / 2
        val height = metrics.heightPixels / 2
        val density = metrics.densityDpi

        imageReader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2)
        virtualDisplay = mediaProjection?.createVirtualDisplay(
            "OshiOcrDisplay",
            width,
            height,
            density,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            imageReader?.surface,
            null,
            null
        )

        val textRecognizer = when (sourceLang) {
            "ko" -> TextRecognition.getClient(KoreanTextRecognizerOptions.Builder().build())
            "en" -> TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
            else -> TextRecognition.getClient(JapaneseTextRecognizerOptions.Builder().build())
        }

        thread(name = "OfflineOcrThread") {
            while (isRunning) {
                Thread.sleep(1500)
                if (!ocrEnabled) continue

                val image = imageReader?.acquireLatestImage() ?: continue
                try {
                    val plane = image.planes[0]
                    val buffer = plane.buffer
                    val pixelStride = plane.pixelStride
                    val rowStride = plane.rowStride
                    val rowPadding = rowStride - pixelStride * width

                    val fullBitmap = Bitmap.createBitmap(
                        width + rowPadding / pixelStride,
                        height,
                        Bitmap.Config.ARGB_8888
                    )
                    fullBitmap.copyPixelsFromBuffer(buffer)

                    // 僅裁切螢幕下半部（直式觀看直播時的留言區位置），降低誤判與耗電
                    val cropTop = height / 2
                    val chatBitmap = Bitmap.createBitmap(fullBitmap, 0, cropTop, width, height - cropTop)
                    fullBitmap.recycle()

                    val inputImage = InputImage.fromBitmap(chatBitmap, 0)
                    textRecognizer.process(inputImage)
                        .addOnSuccessListener { visionText ->
                            val newComments = mutableListOf<String>()
                            for (block in visionText.textBlocks) {
                                val line = block.text.replace("\n", " ").trim()
                                if (line.length >= 2 && !seenLines.contains(line)) {
                                    if (seenLines.size >= 30) seenLines.removeFirst()
                                    seenLines.addLast(line)
                                    newComments.add(line)
                                }
                            }
                            if (newComments.isNotEmpty()) {
                                val batch = newComments.takeLast(3).joinToString(" | ")
                                translator?.translate(batch) { translated ->
                                    updateChatText("[留言] $translated")
                                }
                            }
                            chatBitmap.recycle()
                        }
                        .addOnFailureListener {
                            chatBitmap.recycle()
                        }
                } catch (_: Exception) {
                } finally {
                    image.close()
                }
            }
        }
    }

    private fun updateVoiceText(text: String) {
        mainHandler.post {
            overlayView?.findViewById<TextView>(R.id.tvVoiceSub)?.text = text
        }
    }

    private fun updateChatText(text: String) {
        mainHandler.post {
            overlayView?.findViewById<TextView>(R.id.tvChatSub)?.text = text
        }
    }

    override fun onDestroy() {
        isRunning = false
        audioRecord?.stop()
        audioRecord?.release()
        virtualDisplay?.release()
        imageReader?.close()
        mediaProjection?.stop()
        recognizer?.release()
        translator?.close()
        overlayView?.let { windowManager.removeView(it) }
        super.onDestroy()
    }
}
