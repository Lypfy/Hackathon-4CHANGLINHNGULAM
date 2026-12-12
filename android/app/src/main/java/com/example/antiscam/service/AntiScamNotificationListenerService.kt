package com.example.antiscam.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Telephony
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.example.antiscam.MainActivity
import com.example.antiscam.data.AntiScamApiClient
import com.example.antiscam.data.LocalStore
import com.example.antiscam.model.AlertHistoryItem
import com.example.antiscam.model.AppRole
import com.example.antiscam.model.RiskLevel
import com.example.antiscam.overlay.ScreenCaptureBridge
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Tự động theo dõi thông báo Zalo, Messenger, Telegram và SMS đến để lọc dấu hiệu lừa đảo trước khi gửi lên Backend.
 */
class AntiScamNotificationListenerService : NotificationListenerService() {
    companion object {
        private const val CHANNEL_ID = "antiscam_notif_watch_alerts"
        private const val DEDUP_WINDOW_MS = 60_000L

        private val WATCHED_PACKAGES = setOf(
            "com.zing.zalo",
            "com.zing.zalolite",
            "com.facebook.orca",
            "org.telegram.messenger",
            "org.telegram.messenger.web",
            "com.viber.voip",
            "com.google.android.apps.messaging",
            "com.samsung.android.messaging",
            "com.android.mms",
        )

        private val URL_REGEX = Regex("""https?://\S+|www\.\S+|(?:bit\.ly|tinyurl\.com|t\.co)/\S+""", RegexOption.IGNORE_CASE)
        private val LONG_DIGIT_REGEX = Regex("""\b\d{8,16}\b""")
        private val PHONE_REGEX = Regex("""(?:\+?84|0)[35789]\d{8}\b""")
        private val SUSPICIOUS_TERMS = listOf(
            "otp",
            "mã xác nhận",
            "ma xac nhan",
            "mã xác thực",
            "ma xac thuc",
            "mật khẩu",
            "mat khau",
            "chuyển khoản",
            "chuyen khoan",
            "chuyển tiền",
            "chuyen tien",
            "công an",
            "cong an",
            "tòa án",
            "toa an",
            "viện kiểm sát",
            "vien kiem sat",
            "vneid",
            "tài khoản",
            "tai khoan",
            "khóa tài khoản",
            "khoa tai khoan",
            "sinh trắc",
            "sinh trac",
            "trúng thưởng",
            "trung thuong",
            "nhận quà",
            "nhan qua",
            "cộng tác viên",
            "cong tac vien",
            "vay nhanh",
            "giải ngân",
            "giai ngan",
            "phạt nguội",
            "phat nguoi",
            "bảo hiểm xã hội",
            "bao hiem xa hoi",
            "đăng nhập",
            "dang nhap",
            "xác minh",
            "xac minh",
            "stk",
            "bấm vào link",
            "bam vao link",
            "nhận tiền",
            "nhan tien",
        )

        fun isPermissionGranted(context: Context): Boolean =
            NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)

        fun ensureRebound(context: Context) {
            if (!isPermissionGranted(context)) return
            runCatching {
                requestRebind(ComponentName(context, AntiScamNotificationListenerService::class.java))
            }
        }
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val apiClient = AntiScamApiClient()
    private val recentHashes = LinkedHashMap<String, Long>()
    private lateinit var store: LocalStore
    private var defaultSmsPkg: String? = null

    override fun onCreate() {
        super.onCreate()
        store = LocalStore(applicationContext)
        defaultSmsPkg = runCatching { Telephony.Sms.getDefaultSmsPackage(this) }.getOrNull()
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        ScreenCaptureBridge.setNotifListenerConnected(true)
        ScreenCaptureBridge.updateLastNotifStatus("Dịch vụ đọc thông báo đang hoạt động")
    }

    override fun onListenerDisconnected() {
        ScreenCaptureBridge.setNotifListenerConnected(false)
        super.onListenerDisconnected()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val notification = sbn?.notification ?: return
        val pkg = sbn.packageName ?: return
        if (pkg == packageName) return
        if ((notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return
        if ((notification.flags and Notification.FLAG_ONGOING_EVENT) != 0) return

        val isWatched = pkg in WATCHED_PACKAGES || (!defaultSmsPkg.isNullOrBlank() && pkg == defaultSmsPkg)
        if (!isWatched) return

        val settings = store.loadSettings()
        if (!settings.onboarded || !settings.notificationWatchEnabled) return

        val extras = notification.extras ?: return
        val combined = extractNotificationText(extras)
        if (combined.length < 6) return
        if (!shouldAnalyzeLocally(combined)) return

        val dedupKey = "$pkg|$combined"
        val now = System.currentTimeMillis()
        synchronized(recentHashes) {
            val prev = recentHashes[dedupKey]
            if (prev != null && now - prev < DEDUP_WINDOW_MS) return
            recentHashes[dedupKey] = now
            if (recentHashes.size > 40) {
                val oldest = recentHashes.keys.firstOrNull()
                if (oldest != null) recentHashes.remove(oldest)
            }
        }

        ScreenCaptureBridge.updateLastNotifStatus("Đang kiểm tra tin nhắn đến từ ${appLabelForPackage(pkg)}...")

        scope.launch {
            runCatching {
                val result = apiClient.analyze(
                    baseUrl = settings.serverUrl,
                    apiKey = settings.apiKey,
                    rawText = combined,
                    source = "mobile",
                )

                if (result.level == RiskLevel.GREEN) {
                    ScreenCaptureBridge.updateLastNotifStatus("Đã kiểm tra tin nhắn ${appLabelForPackage(pkg)}: An toàn")
                    return@runCatching
                }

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
                ScreenCaptureBridge.updateLastNotifStatus(
                    if (result.level == RiskLevel.RED) {
                        "Phát hiện tin nhắn ĐỎ từ ${appLabelForPackage(pkg)}"
                    } else {
                        "Phát hiện tin nhắn nghi ngờ từ ${appLabelForPackage(pkg)}"
                    },
                )

                if (result.level == RiskLevel.RED && settings.role == AppRole.ELDER && settings.autoPushOnRed) {
                    apiClient.sendPushOnly(
                        baseUrl = settings.serverUrl,
                        apiKey = settings.apiKey,
                        requestId = result.requestId,
                        familyCode = settings.familyCode,
                    )
                }

                vibrateWarning(isRed = result.level == RiskLevel.RED)
                showAlertNotification(
                    requestId = result.requestId,
                    level = result.level,
                    appLabel = appLabelForPackage(pkg),
                    headline = result.headline,
                    detail = result.scenario?.name ?: primaryReason,
                )
            }.onFailure { err ->
                ScreenCaptureBridge.updateLastNotifStatus("Lỗi kiểm tra thông báo: ${err.message ?: "Mạng"}")
            }
        }
    }

    private fun extractNotificationText(extras: Bundle): String {
        val title = extras.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE)?.toString()?.trim()
            ?.takeIf { it.isNotBlank() }
            ?: extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()

        val parts = LinkedHashSet<String>()
        if (title.isNotBlank()) parts.add(title)

        @Suppress("DEPRECATION")
        val rawMessages = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            extras.getParcelableArray(Notification.EXTRA_MESSAGES, Bundle::class.java)
        } else {
            extras.getParcelableArray(Notification.EXTRA_MESSAGES)
        }
        if (rawMessages != null && rawMessages.isNotEmpty()) {
            rawMessages.takeLast(3).forEach { parcel ->
                val bundle = parcel as? Bundle ?: return@forEach
                val msgText = bundle.getCharSequence("text")?.toString()?.trim().orEmpty()
                val sender = bundle.getCharSequence("sender")?.toString()?.trim().orEmpty()
                if (msgText.isNotBlank()) {
                    parts.add(if (sender.isNotBlank() && sender != title) "$sender: $msgText" else msgText)
                }
            }
        }

        val textLines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
        if (textLines != null && textLines.isNotEmpty()) {
            textLines.takeLast(3).forEach { line ->
                val clean = line?.toString()?.trim().orEmpty()
                if (clean.isNotBlank()) parts.add(clean)
            }
        }

        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim().orEmpty()
        val rawText = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim().orEmpty()
        val subText = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()?.trim().orEmpty()
        if (bigText.isNotBlank()) parts.add(bigText)
        if (rawText.isNotBlank()) parts.add(rawText)
        if (subText.isNotBlank()) parts.add(subText)

        return parts.joinToString(" | ").take(2000)
    }

    private fun appLabelForPackage(pkg: String): String = when {
        pkg.contains("zalo") -> "Zalo"
        pkg == "com.facebook.orca" -> "Messenger"
        pkg.contains("telegram") -> "Telegram"
        pkg.contains("viber") -> "Viber"
        else -> "SMS"
    }

    private fun shouldAnalyzeLocally(text: String): Boolean {
        val lower = text.lowercase()
        if (URL_REGEX.containsMatchIn(lower)) return true
        if (SUSPICIOUS_TERMS.any { lower.contains(it) }) return true
        if (LONG_DIGIT_REGEX.containsMatchIn(lower) &&
            (lower.contains("stk") || lower.contains("ck") || lower.contains("bank") || lower.contains("ngân hàng") || lower.contains("ngan hang"))
        ) {
            return true
        }
        return PHONE_REGEX.containsMatchIn(lower) && (lower.contains("gọi") || lower.contains("liên hệ") || lower.contains("nhận") || lower.contains("hỗ trợ"))
    }

    private fun vibrateWarning(isRed: Boolean) {
        runCatching {
            val pattern = if (isRed) longArrayOf(0, 260, 120, 260) else longArrayOf(0, 180)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val mgr = getSystemService(VibratorManager::class.java)
                mgr?.defaultVibrator?.vibrate(VibrationEffect.createWaveform(pattern, -1))
            } else {
                @Suppress("DEPRECATION")
                val vibrator = getSystemService(VIBRATOR_SERVICE) as? Vibrator
                vibrator?.vibrate(VibrationEffect.createWaveform(pattern, -1))
            }
        }
    }

    private fun showAlertNotification(
        requestId: String,
        level: RiskLevel,
        appLabel: String,
        headline: String,
        detail: String,
    ) {
        val mgr = getSystemService(NotificationManager::class.java)
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Cảnh báo tin nhắn đến AntiScam",
            NotificationManager.IMPORTANCE_HIGH,
        )
        mgr.createNotificationChannel(channel)

        val openIntent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        val pendingIntent = PendingIntent.getActivity(
            this,
            requestId.hashCode(),
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val title = if (level == RiskLevel.RED) {
            "CẢNH BÁO ĐỎ từ tin nhắn $appLabel"
        } else {
            "Tin nhắn $appLabel có dấu hiệu nghi ngờ"
        }

        val notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle(title)
            .setContentText(headline)
            .setStyle(NotificationCompat.BigTextStyle().bigText("$headline\n$detail"))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(pendingIntent)
            .setAutoCancel(true)
            .build()

        mgr.notify(requestId.hashCode(), notification)
    }

    override fun onDestroy() {
        ScreenCaptureBridge.setNotifListenerConnected(false)
        scope.cancel()
        super.onDestroy()
    }
}
