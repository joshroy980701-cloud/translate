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
import android.os.Bundle
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView

    private var pendingMode = LiveTranslateService.MODE_STREAM
    private var pendingSrc = "auto"
    private var pendingTgt = "zh"
    private var pendingShowOrig = true
    private var pendingFontIdx = 1
    private var pendingGlossary = ""

    private val audioPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            requestScreenCapture()
        } else {
            notifyWebStatus("● 錯誤：需要允許音訊權限才能進行耳機系統內錄")
        }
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
            ContextCompat.startForegroundService(this, serviceIntent)
            notifyWebStatus("● 運行中：已啟動低延遲繁中懸浮翻譯（請切換至直播或社群）")
        } else {
            notifyWebStatus("● 已取消：請在系統彈窗選擇「整個螢幕」並點立即開始")
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.mainWebView)
        webView.setBackgroundColor(Color.parseColor("#090B10"))
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = true
            cacheMode = WebSettings.LOAD_DEFAULT
        }
        webView.webViewClient = WebViewClient()
        webView.webChromeClient = WebChromeClient()
        webView.addJavascriptInterface(WebAppBridge(), "OshiBridge")
        webView.loadUrl("file:///android_asset/www/index.html")
    }

    private fun requestScreenCapture() {
        val projectionManager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        screenCaptureLauncher.launch(projectionManager.createScreenCaptureIntent())
    }

    private fun notifyWebStatus(message: String) {
        val escaped = message.replace("'", "\\'")
        runOnUiThread {
            webView.evaluateJavascript("if(window.onNativeStatusUpdate){window.onNativeStatusUpdate('$escaped');}", null)
        }
    }

    inner class WebAppBridge {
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
                    val intent = Intent(
                        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                        Uri.parse("package:$packageName")
                    )
                    startActivity(intent)
                    return@runOnUiThread
                }

                if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO)
                    != PackageManager.PERMISSION_GRANTED
                ) {
                    audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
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
