package com.example.antiscam.overlay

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
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.DisplayMetrics
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.ImageView
import android.widget.Toast
import androidx.core.app.NotificationCompat
import com.example.antiscam.MainActivity
import com.example.antiscam.R
import com.example.antiscam.data.AntiScamApiClient
import com.example.antiscam.data.LocalStore
import com.example.antiscam.model.AlertHistoryItem
import com.example.antiscam.model.AppRole
import com.example.antiscam.model.RiskLevel
import com.example.antiscam.util.ImageUtils
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.abs
import kotlin.math.roundToInt

class FloatingBubbleService : Service() {
    companion object {
        const val ACTION_STOP = "com.example.antiscam.STOP_BUBBLE"
        private const val CHANNEL_ID = "antiscam_bubble_channel"
        private const val NOTIF_ID = 2001
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val apiClient = AntiScamApiClient()
    private lateinit var store: LocalStore
    private lateinit var windowManager: WindowManager

    private var bubbleView: ImageView? = null
    private var bubbleParams: WindowManager.LayoutParams? = null
    private var mediaProjection: MediaProjection? = null
    private var persistentDisplay: VirtualDisplay? = null
    private var persistentReader: ImageReader? = null
    private var captureWidth = 0
    private var captureHeight = 0
    private var isScanning = false

    override fun onCreate() {
        super.onCreate()
        store = LocalStore(this)
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }

        val notif = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIF_ID,
                notif,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION,
            )
        } else {
            startForeground(NOTIF_ID, notif)
        }

        if (mediaProjection == null) {
            val code = ScreenCaptureBridge.permissionResultCode
            val data = ScreenCaptureBridge.permissionData
            if (code != Activity.RESULT_OK || data == null) {
                Toast.makeText(this, "Cần cấp quyền chụp màn hình để bật bong bóng.", Toast.LENGTH_SHORT).show()
                stopSelf()
                return START_NOT_STICKY
            }
            val mgr = getSystemService(MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            val proj = mgr.getMediaProjection(code, data)
            if (proj == null) {
                stopSelf()
                return START_NOT_STICKY
            }
            proj.registerCallback(
                object : MediaProjection.Callback() {
                    override fun onStop() {
                        mediaProjection = null
                        stopSelf()
                    }
                },
                Handler(Looper.getMainLooper()),
            )
            mediaProjection = proj
        }

        showBubbleIfNeeded()
        ScreenCaptureBridge.setBubbleRunning(true)
        return START_NOT_STICKY
    }

    private fun showBubbleIfNeeded() {
        if (bubbleView != null) return
        val density = resources.displayMetrics.density
        val sizePx = (56 * density).roundToInt()

        val bg = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.parseColor("#1D4ED8"))
            setStroke((3 * density).roundToInt(), Color.WHITE)
        }

        val view = ImageView(this).apply {
            background = bg
            setImageResource(android.R.drawable.ic_lock_idle_lock)
            setColorFilter(Color.WHITE)
            val pad = (14 * density).roundToInt()
            setPadding(pad, pad, pad, pad)
            elevation = 8 * density
            contentDescription = "Chạm để kiểm tra màn hình AntiScam"
        }

        val params = WindowManager.LayoutParams(
            sizePx,
            sizePx,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = 16
            y = (resources.displayMetrics.heightPixels * 0.38f).roundToInt()
        }

        var startX = 0
        var startY = 0
        var touchX = 0f
        var touchY = 0f
        var moved = false

        view.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    startX = params.x
                    startY = params.y
                    touchX = event.rawX
                    touchY = event.rawY
                    moved = false
                    true
                }

                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - touchX).roundToInt()
                    val dy = (event.rawY - touchY).roundToInt()
                    if (abs(dx) > 10 || abs(dy) > 10) moved = true
                    params.x = startX + dx
                    params.y = startY + dy
                    windowManager.updateViewLayout(view, params)
                    true
                }

                MotionEvent.ACTION_UP -> {
                    if (!moved) {
                        onBubbleTapped()
                    } else {
                        val screenW = resources.displayMetrics.widthPixels
                        params.x = if (params.x + sizePx / 2 < screenW / 2) 12 else screenW - sizePx - 12
                        windowManager.updateViewLayout(view, params)
                    }
                    true
                }

                else -> false
            }
        }

        windowManager.addView(view, params)
        bubbleView = view
        bubbleParams = params
    }

    private fun onBubbleTapped() {
        if (isScanning) return
        val proj = mediaProjection ?: run {
            Toast.makeText(this, "Hãy bật lại bong bóng bảo vệ.", Toast.LENGTH_SHORT).show()
            stopSelf()
            return
        }

        isScanning = true
        val view = bubbleView
        Toast.makeText(this, "Đang xem màn hình...", Toast.LENGTH_SHORT).show()

        scope.launch {
            try {
                view?.visibility = View.INVISIBLE
                delay(150)
                val dataUri = captureScreenDataUri(proj)
                view?.visibility = View.VISIBLE
                setBubbleLoadingColor(true)

                if (dataUri == null) {
                    Toast.makeText(this@FloatingBubbleService, "Chưa chụp được màn hình. Thử lại nhé.", Toast.LENGTH_SHORT).show()
                    return@launch
                }

                val settings = store.loadSettings()
                val result = apiClient.analyze(
                    baseUrl = settings.serverUrl,
                    apiKey = settings.apiKey,
                    imageBase64 = dataUri,
                )

                val primaryReason = result.reasons.firstOrNull()?.message ?: result.headline
                store.prependHistory(
                    AlertHistoryItem(
                        requestId = result.requestId,
                        createdAtMs = System.currentTimeMillis(),
                        level = result.level,
                        headline = result.headline,
                        scenarioName = result.scenario?.name,
                        primaryReason = primaryReason,
                        adviceSummary = result.advice.firstOrNull().orEmpty(),
                    ),
                )
                ScreenCaptureBridge.notifyHistoryChanged()

                if (result.level == RiskLevel.RED && settings.role == AppRole.ELDER && settings.autoPushOnRed) {
                    launch(Dispatchers.IO) {
                        apiClient.sendPushOnly(
                            baseUrl = settings.serverUrl,
                            apiKey = settings.apiKey,
                            requestId = result.requestId,
                            familyCode = settings.familyCode,
                        )
                    }
                }

                if (result.level == RiskLevel.GREEN) {
                    Toast.makeText(
                        this@FloatingBubbleService,
                        "Chưa thấy dấu hiệu đáng ngờ trên màn hình.",
                        Toast.LENGTH_LONG,
                    ).show()
                } else {
                    vibrateAlert(result.level == RiskLevel.RED)
                    ScreenCaptureBridge.publishBubbleResult(result)
                    val openIntent = Intent(this@FloatingBubbleService, MainActivity::class.java).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                    }
                    startActivity(openIntent)
                }
            } catch (err: Exception) {
                Toast.makeText(
                    this@FloatingBubbleService,
                    err.message ?: "Chưa kết nối được máy chủ.",
                    Toast.LENGTH_LONG,
                ).show()
            } finally {
                view?.visibility = View.VISIBLE
                setBubbleLoadingColor(false)
                isScanning = false
            }
        }
    }

    private fun setBubbleLoadingColor(loading: Boolean) {
        val bg = bubbleView?.background as? GradientDrawable ?: return
        bg.setColor(Color.parseColor(if (loading) "#B45309" else "#1D4ED8"))
    }

    private suspend fun captureScreenDataUri(projection: MediaProjection): String? = withContext(Dispatchers.IO) {
        val metrics = DisplayMetrics()
        @Suppress("DEPRECATION")
        windowManager.defaultDisplay.getRealMetrics(metrics)
        val width = (metrics.widthPixels / 2).coerceAtLeast(360)
        val height = (metrics.heightPixels / 2).coerceAtLeast(640)
        val density = metrics.densityDpi

        if (persistentDisplay == null || persistentReader == null || captureWidth != width || captureHeight != height) {
            persistentDisplay?.release()
            persistentReader?.close()
            captureWidth = width
            captureHeight = height
            val reader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2)
            persistentReader = reader
            persistentDisplay = projection.createVirtualDisplay(
                "AntiScamCapture",
                width,
                height,
                density,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                reader.surface,
                null,
                null,
            )
            delay(120)
        }

        val reader = persistentReader ?: return@withContext null
        // Xả khung hình cũ trước khi đợi khung hình mới nhất
        reader.acquireLatestImage()?.close()
        delay(80)

        var image = reader.acquireLatestImage()
        var attempts = 0
        while (image == null && attempts < 12) {
            delay(60)
            image = reader.acquireLatestImage()
            attempts++
        }
        if (image == null) return@withContext null

        image.use { img ->
            val plane = img.planes[0]
            val buffer = plane.buffer
            val pixelStride = plane.pixelStride
            val rowStride = plane.rowStride
            val rowPadding = rowStride - pixelStride * width
            val rawBitmap = Bitmap.createBitmap(
                width + rowPadding / pixelStride,
                height,
                Bitmap.Config.ARGB_8888,
            )
            rawBitmap.copyPixelsFromBuffer(buffer)
            val cropped = if (rawBitmap.width > width) {
                Bitmap.createBitmap(rawBitmap, 0, 0, width, height).also { rawBitmap.recycle() }
            } else {
                rawBitmap
            }
            try {
                ImageUtils.bitmapToDataUri(cropped)
            } finally {
                cropped.recycle()
            }
        }
    }

    private fun vibrateAlert(strong: Boolean) {
        runCatching {
            val duration = if (strong) 450L else 200L
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val mgr = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
                mgr.defaultVibrator.vibrate(VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                val vib = getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
                vib.vibrate(VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE))
            }
        }
    }

    private fun createNotificationChannel() {
        val mgr = getSystemService(NotificationManager::class.java)
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Bong bóng bảo vệ AntiScam",
            NotificationManager.IMPORTANCE_LOW,
        )
        mgr.createNotificationChannel(channel)
    }

    private fun buildNotification(): Notification {
        val openAppIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE,
        )
        val stopIntent = PendingIntent.getService(
            this,
            1,
            Intent(this, FloatingBubbleService::class.java).apply { action = ACTION_STOP },
            PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("AntiScam đang bảo vệ màn hình")
            .setContentText("Chạm vào nút tròn nổi để kiểm tra ảnh hoặc tin nhắn.")
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentIntent(openAppIntent)
            .addAction(0, "Tắt bong bóng", stopIntent)
            .setOngoing(true)
            .build()
    }

    override fun onDestroy() {
        ScreenCaptureBridge.setBubbleRunning(false)
        bubbleView?.let { runCatching { windowManager.removeView(it) } }
        bubbleView = null
        persistentDisplay?.release()
        persistentDisplay = null
        persistentReader?.close()
        persistentReader = null
        mediaProjection?.stop()
        mediaProjection = null
        scope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
