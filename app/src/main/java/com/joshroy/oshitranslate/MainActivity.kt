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
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat

class MainActivity : AppCompatActivity() {

    private lateinit var tvStatus: TextView
    private lateinit var rgMode: RadioGroup
    private lateinit var rgLanguage: RadioGroup
    private lateinit var rgTargetLang: RadioGroup
    private lateinit var etGlossary: EditText

    private val screenCaptureLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val startMode = when (rgMode.checkedRadioButtonId) {
                R.id.rbModeStream -> LiveTranslateService.MODE_STREAM
                else -> LiveTranslateService.MODE_FEED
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

            val serviceIntent = Intent(this, LiveTranslateService::class.java).apply {
                putExtra("RESULT_CODE", result.resultCode)
                putExtra("DATA", result.data)
                putExtra("START_MODE", startMode)
                putExtra("SOURCE_LANG", sourceLang)
                putExtra("TARGET_LANG", targetLang)
                putExtra("GLOSSARY", etGlossary.text.toString())
            }
            ContextCompat.startForegroundService(this, serviceIntent)
            tvStatus.text = "● 狀態：懸浮翻譯已啟動！請切換至 X / Instagram / YouTube 開始使用"
        } else {
            Toast.makeText(this, "需要允許螢幕擷取才能進行畫面即時翻譯", Toast.LENGTH_SHORT).show()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        tvStatus = findViewById(R.id.tvModelStatus)
        rgMode = findViewById(R.id.rgMode)
        rgLanguage = findViewById(R.id.rgLanguage)
        rgTargetLang = findViewById(R.id.rgTargetLang)
        etGlossary = findViewById(R.id.etGlossary)

        findViewById<Button>(R.id.btnOverlayPerm).setOnClickListener {
            if (!Settings.canDrawOverlays(this)) {
                val intent = Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:$packageName")
                )
                startActivity(intent)
            } else {
                Toast.makeText(this, "懸浮視窗權限已開啟", Toast.LENGTH_SHORT).show()
            }
        }

        findViewById<Button>(R.id.btnStart).setOnClickListener {
            if (!Settings.canDrawOverlays(this)) {
                Toast.makeText(this, "請先點擊「步驟 A」開啟懸浮視窗權限", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED
            ) {
                ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.RECORD_AUDIO), 101)
                return@setOnClickListener
            }

            val projectionManager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            screenCaptureLauncher.launch(projectionManager.createScreenCaptureIntent())
        }

        findViewById<Button>(R.id.btnStop).setOnClickListener {
            stopService(Intent(this, LiveTranslateService::class.java))
            tvStatus.text = "● 狀態：已停止翻譯服務"
        }
    }
}
