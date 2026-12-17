import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat

class LiveTranslateService : Service() {

    companion object {
        const val ACTION_STOP = "com.oshilive.action.STOP_OVERLAY"
        // 在 MainActivity 建立 WebView 時綁定：LiveTranslateService.onOverlayClosed = { ... }
        var onOverlayClosed: (() -> Unit)? = null
    }

    private var windowManager: WindowManager? = null
    private var overlayView: View? = null
    private var isStopping = false

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // 1. 接收來自通知欄按鈕或外部的關閉指令
        if (intent?.action == ACTION_STOP) {
            stopOverlayAndService()
            return START_NOT_STICKY
        }

        // 建立前台通知時加上「關閉懸浮窗」Action
        startForegroundWithStopAction()
        showOverlayIfNeeded()
        return START_STICKY
    }

    private fun startForegroundWithStopAction() {
        val stopIntent = Intent(this, LiveTranslateService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPendingIntent = PendingIntent.getService(
            this,
            0,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(this, "oshi_live_channel") // 沿用你原本的 channelId
            .setSmallIcon(android.R.drawable.ic_btn_speak_now) // 沿用你原本的圖示
            .setContentTitle("OshiLive 懸浮字幕執行中")
            .setContentText("點擊「關閉懸浮窗」可直接停止")
            .setOngoing(true)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "關閉懸浮窗", stopPendingIntent)
            .build()

        startForeground(1001, notification) // 沿用你原本的 notificationId
    }

    private fun showOverlayIfNeeded() {
        if (overlayView != null) return
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(12), dp(8), dp(8), dp(8))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#E6121620"))
                cornerRadius = dp(12).toFloat()
                setStroke(dp(1), Color.parseColor("#6638BDF8"))
            }
        }

        val subtitleText = TextView(this).apply {
            text = "等待字幕..."
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }

        // 右上角／右側關閉按鈕（觸控區 36dp 避免手機上不好點）
        val closeBtn = TextView(this).apply {
            text = "✕"
            gravity = Gravity.CENTER
            setTextColor(Color.parseColor("#FCA5A5"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            layoutParams = LinearLayout.LayoutParams(dp(36), dp(36)).apply {
                marginStart = dp(8)
            }
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#33F43F5E"))
                cornerRadius = dp(8).toFloat()
                setStroke(dp(1), Color.parseColor("#80F87171"))
            }
            setOnClickListener {
                stopOverlayAndService()
            }
        }

        container.addView(subtitleText)
        container.addView(closeBtn)

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            else
                @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE,
            // 關鍵：保留 FLAG_NOT_FOCUSABLE（不搶底層鍵盤/操作焦點），但不要加 FLAG_NOT_TOUCHABLE，否則 X 點不到
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            y = dp(48)
        }

        // 若你原本有自訂拖曳 OnTouchListener，掛在 container 或 subtitleText 上即可，不會攔截 closeBtn 的點擊
        overlayView = container
        windowManager?.addView(container, params)
    }

    private fun stopOverlayAndService() {
        if (isStopping) return
        isStopping = true
        removeOverlaySafely()
        // 在這裡呼叫你原本停止 MediaProjection / AudioRecord / 協程的清理函式
        stopForeground(STOP_FOREGROUND_REMOVE)
        onOverlayClosed?.invoke()
        stopSelf()
    }

    private fun removeOverlaySafely() {
        val view = overlayView ?: return
        overlayView = null
        if (view.isAttachedToWindow) {
            runCatching { windowManager?.removeView(view) }
        }
    }

    override fun onDestroy() {
        removeOverlaySafely()
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value.toFloat(), resources.displayMetrics).toInt()
}
