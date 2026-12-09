package com.joshroy.oshitranslate

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.widget.Button
import android.widget.EditText
import android.widget.RadioGroup
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

class MainActivity : AppCompatActivity() {

    private lateinit var tvStatus: TextView
    private lateinit var rgMode: RadioGroup
    private lateinit var rgLanguage: RadioGroup
    private lateinit var rgTargetLang: RadioGroup
    private lateinit var rgDisplayPref: RadioGroup
    private lateinit var rgFontSize: RadioGroup
    private lateinit var etGlossary: EditText

    private val audioPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            requestScreenCapture()
        } else {
            Toast.makeText(this, "需要允許系統音訊擷取權限才能內錄直播聲音", Toast.LENGTH_LONG).show()
        }
    }

    private val screenCaptureLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val startMode = when (rgMode.checkedRadioButtonId) {
                R.id.rbModeFeed -> LiveTranslateService.MODE_FEED
                else -> LiveTranslateService.MODE_STREAM
            }
            val sourceLang = when (rgLanguage.checkedRadioButtonId) {
                R.id.rbJapanese -> "ja"
                R.id.rbEnglish -> "en"
                R.id.rbKorean -> "ko"
                else -> "auto"
            }
            val targetLang = when (rgTargetLang.checkedRadioButtonId) {
                R.id.rbTargetEn -> "en"
                R.id.rbTargetJa -> "ja"
                R.id.rbTargetKo -> "ko"
                else -> "zh"
            }
            val showOriginal = rgDisplayPref.checkedRadioButtonId == R.id.rbShowOrigYes
            val fontSizeIndex = when (rgFontSize.checkedRadioButtonId) {
                R.id.rbFontSmall -> 0
                R.id.rbFontLarge -> 2
                else -> 1
            }

            val serviceIntent = Intent(this, LiveTranslateService::class.java).apply {
                putExtra("RESULT_CODE", result.resultCode)
                putExtra("DATA", result.data)
                putExtra("START_MODE", startMode)
                putExtra("SOURCE_LANG", sourceLang)
                putExtra("TARGET_LANG", targetLang)
                putExtra("SHOW_ORIGINAL", showOriginal)
                putExtra("FONT_SIZE_INDEX", fontSizeIndex)
                putExtra("GLOSSARY", etGlossary.text.toString())
            }
            ContextCompat.startForegroundService(this, serviceIntent)
            tvStatus.text = "● 運行中：已啟用耳機純內錄與繁體中文懸浮翻譯"
        } else {
            Toast.makeText(this, "請在彈窗中選擇「整個螢幕」並點選立即開始", Toast.LENGTH_SHORT).show()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        tvStatus = findViewById(R.id.tvModelStatus)
        rgMode = findViewById(R.id.rgMode)
        rgLanguage = findViewById(R.id.rgLanguage)
        rgTargetLang = findViewById(R.id.rgTargetLang)
        rgDisplayPref = findViewById(R.id.rgDisplayPref)
        rgFontSize = findViewById(R.id.rgFontSize)
        etGlossary = findViewById(R.id.etGlossary)

        findViewById<Button>(R.id.btnStart).setOnClickListener {
            if (!Settings.canDrawOverlays(this)) {
                Toast.makeText(this, "請先開啟「顯示在其他應用程式上層」開關後返回", Toast.LENGTH_LONG).show()
                val intent = Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:$packageName")
                )
                startActivity(intent)
                return@setOnClickListener
            }

            if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED
            ) {
                audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                return@setOnClickListener
            }

            requestScreenCapture()
        }

        findViewById<Button>(R.id.btnStop).setOnClickListener {
            stopService(Intent(this, LiveTranslateService::class.java))
            tvStatus.text = "● 已停止：點擊上方綠色按鈕可隨時重新啟動"
        }
    }

    private fun requestScreenCapture() {
        val projectionManager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        screenCaptureLauncher.launch(projectionManager.createScreenCaptureIntent())
    }
}
