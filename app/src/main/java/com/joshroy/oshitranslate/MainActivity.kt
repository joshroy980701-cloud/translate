package com.joshroy.oshitranslate

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var pendingWebPermissionRequest: PermissionRequest? = null
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingStartCaptureAfterPerm = false

    private var pendingMode = LiveTranslateService.MODE_STREAM
    private var pendingSrc = "auto"
    private var pendingTgt = "zh"
    private var pendingShowOrig = true
    private var pendingFontIdx = 1
    private var pendingGlossary = ""

    private val multiPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val camGranted = grants[Manifest.permission.CAMERA] == true ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        val micGranted = grants[Manifest.permission.RECORD_AUDIO] == true ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

        // 僅授予使用者實際允許的資源，避免單一權限通過時誤授權另一項
        pendingWebPermissionRequest?.let { req ->
            val grantedResources = req.resources.filter { res ->
                when (res) {
                    PermissionRequest.RESOURCE_VIDEO_CAPTURE -> camGranted
                    PermissionRequest.RESOURCE_AUDIO_CAPTURE -> micGranted
                    else -> false
                }
            }.toTypedArray()

            if (grantedResources.isNotEmpty()) {
                req.grant(grantedResources)
            } else {
                req.deny()
            }
            pendingWebPermissionRequest = null
        }

        runOnUiThread {
            if (!isDestroyed && !isFinishing && ::webView.isInitialized) {
                webView.evaluateJavascript(
                    "if(window.onNativePermissionsResult){window.onNativePermissionsResult($camGranted,$micGranted);}",
                    null
                )
            }
        }

        // 若是按下「開始擷取」後被導去補麥克風權限，授權後自動繼續啟動
        if (pendingStartCaptureAfterPerm) {
            pendingStartCaptureAfterPerm = false
            if (micGranted) {
                requestScreenCapture()
            } else {
                notifyWebStatus("● 缺少麥克風權限，無法啟動內錄翻譯")
            }
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val parsed = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        val results = if (parsed != null) {
            parsed
        } else if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val data = result.data!!
            when {
                data.data != null -> arrayOf(data.data!!)
                data.clipData != null -> {
                    val clip = data.clipData!!
                    (0 until clip.itemCount)
                        .mapNotNull { clip.getItemAt(it).uri }
                        .toTypedArray()
                        .takeIf { it.isNotEmpty() }
                }
                else -> null
            }
        } else {
            null
        }
        filePathCallback?.onReceiveValue(results)
        filePathCallback = null
    }

    private val screenCaptureLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val serviceIntent = Intent(this, LiveTranslateService::class.java).apply {
                putExtra("RESULT_CODE", result.resultCode)
                putExtra("DATA", result.data)
                putExtra("START_MODE", pendingMode)
                putExtra("SOURCE_LANG", pendingSrc)
                putExtra("TARGET_LANG", pendingTgt)
                putExtra("SHOW_ORIGINAL", pendingShowOrig)
                putExtra("FONT_SIZE_INDEX", pendingFontIdx)
                putExtra("GLOSSARY", pendingGlossary)
            }
            try {
                ContextCompat.startForegroundService(this, serviceIntent)
                notifyWebStatus("● 運行中：已啟動低延遲繁中懸浮翻譯")
            } catch (e: Exception) {
                notifyWebStatus("● 啟動服務失敗：${e.message ?: "系統限制背景啟動"}")
            }
        } else {
            notifyWebStatus("● 已取消：請選擇「整個螢幕」並點立即開始")
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.mainWebView)
        webView.setBackgroundColor(Color.parseColor("#0B0D13"))
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
        }
        webView.webViewClient = WebViewClient()
        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val needed = mutableListOf<String>()
                    if (request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE) &&
                        ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
                    ) {
                        needed.add(Manifest.permission.CAMERA)
                    }
                    if (request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) &&
                        ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
                    ) {
                        needed.add(Manifest.permission.RECORD_AUDIO)
                    }

                    if (needed.isEmpty()) {
                        request.grant(request.resources)
                    } else {
                        pendingWebPermissionRequest?.deny()
                        pendingWebPermissionRequest = request
                        multiPermissionLauncher.launch(needed.toTypedArray())
                    }
                }
            }

            override fun onPermissionRequestCanceled(request: PermissionRequest) {
                if (pendingWebPermissionRequest === request) {
                    pendingWebPermissionRequest = null
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback
                return try {
                    val accepts = fileChooserParams?.acceptTypes?.filter { it.isNotBlank() }.orEmpty()
                    // 字幕或文字檔（.srt/.vtt/.lrc/.md/.csv）在 Android 預設 createIntent() 下常會反灰無法選取，改用通用選檔器
                    val needsGenericPicker = accepts.isEmpty() || accepts.any {
                        val t = it.trim().lowercase()
                        t.startsWith(".") || t == "*/*" || t.startsWith("text/")
                    }
                    val intent = if (needsGenericPicker) {
                        Intent(Intent.ACTION_GET_CONTENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = "*/*"
                        }
                    } else {
                        fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = "*/*"
                        }
                    }
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Exception) {
                    filePathCallback = null
                    false
                }
            }
        }
        webView.addJavascriptInterface(WebAppBridge(), "OshiBridge")

        // 懸浮視窗從外部（✕ / 長按氣泡 / 通知欄 / 停止投影）關閉時，同步更新網頁 UI
        LiveTranslateService.onOverlayClosed = {
            runOnUiThread {
                if (!isDestroyed && !isFinishing && ::webView.isInitialized) {
                    webView.evaluateJavascript(
                        "if(window.onNativeCaptureStopped){window.onNativeCaptureStopped();}",
                        null
                    )
                }
            }
        }

        webView.loadUrl("file:///android_asset/www/index.html")
    }

    override fun onPause() {
        if (::webView.isInitialized) webView.onPause()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) webView.onResume()
    }

    override fun onDestroy() {
        LiveTranslateService.onOverlayClosed = null
        pendingWebPermissionRequest?.deny()
        pendingWebPermissionRequest = null
        filePathCallback?.onReceiveValue(null)
        filePathCallback = null
        if (::webView.isInitialized) {
            webView.removeJavascriptInterface("OshiBridge")
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }

    private fun buildRuntimePermissions(includeCamera: Boolean): Array<String> {
        val list = mutableListOf(Manifest.permission.RECORD_AUDIO)
        if (includeCamera) list.add(Manifest.permission.CAMERA)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            list.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        return list.toTypedArray()
    }

    private fun requestScreenCapture() {
        try {
            val projectionManager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            screenCaptureLauncher.launch(projectionManager.createScreenCaptureIntent())
        } catch (e: Exception) {
            notifyWebStatus("● 無法開啟螢幕擷取授權：${e.message ?: "裝置不支援"}")
        }
    }

    private fun notifyWebStatus(message: String) {
        val quoted = JSONObject.quote(message)
        runOnUiThread {
            if (!isDestroyed && !isFinishing && ::webView.isInitialized) {
                webView.evaluateJavascript(
                    "if(window.onNativeStatusUpdate){window.onNativeStatusUpdate($quoted);}",
                    null
                )
            }
        }
    }

    inner class WebAppBridge {
        @JavascriptInterface
        fun requestAllPermissions() {
            runOnUiThread {
                pendingStartCaptureAfterPerm = false
                multiPermissionLauncher.launch(buildRuntimePermissions(includeCamera = true))
            }
        }

        @JavascriptInterface
        fun startCapture(
            mode: String,
            sourceLang: String,
            targetLang: String,
            showOrig: Boolean,
            fontSizeIdx: Int,
            glossary: String
        ) {
            runOnUiThread {
                pendingMode = mode
                pendingSrc = sourceLang
                pendingTgt = targetLang
                pendingShowOrig = showOrig
                pendingFontIdx = fontSizeIdx
                pendingGlossary = glossary

                if (!Settings.canDrawOverlays(this@MainActivity)) {
                    Toast.makeText(this@MainActivity, "請開啟「顯示在其他應用程式上層」開關後返回", Toast.LENGTH_LONG).show()
                    runCatching {
                        startActivity(
                            Intent(
                                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                                Uri.parse("package:$packageName")
                            )
                        )
                    }
                    return@runOnUiThread
                }

                if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO)
                    != PackageManager.PERMISSION_GRANTED
                ) {
                    pendingStartCaptureAfterPerm = true
                    multiPermissionLauncher.launch(buildRuntimePermissions(includeCamera = true))
                    return@runOnUiThread
                }

                requestScreenCapture()
            }
        }

        @JavascriptInterface
        fun stopCapture() {
            runOnUiThread {
                stopService(Intent(this@MainActivity, LiveTranslateService::class.java))
            }
        }
    }
}
