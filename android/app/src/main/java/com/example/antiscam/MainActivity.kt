package com.example.antiscam

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.lifecycleScope
import com.example.antiscam.data.AntiScamApiClient
import com.example.antiscam.data.LocalStore
import com.example.antiscam.model.AlertHistoryItem
import com.example.antiscam.model.AnalysisResult
import com.example.antiscam.model.AppRole
import com.example.antiscam.model.AppSettings
import com.example.antiscam.model.DEFAULT_SERVER_URL
import com.example.antiscam.model.RiskLevel
import com.example.antiscam.model.SmsAlertResult
import com.example.antiscam.model.ThemePreference
import com.example.antiscam.overlay.FloatingBubbleService
import com.example.antiscam.overlay.ScreenCaptureBridge
import com.example.antiscam.service.AntiScamNotificationListenerService
import com.example.antiscam.ui.components.ConfirmWarningModal
import com.example.antiscam.ui.screens.CameraCaptureScreen
import com.example.antiscam.ui.screens.CheckInputMode
import com.example.antiscam.ui.screens.CheckInputScreen
import com.example.antiscam.ui.screens.ElderHomeScreen
import com.example.antiscam.ui.screens.GuardianHomeScreen
import com.example.antiscam.ui.screens.OnboardingScreen
import com.example.antiscam.ui.screens.ResultScreen
import com.example.antiscam.ui.screens.SettingsScreen
import com.example.antiscam.ui.theme.AntiScamTheme
import com.example.antiscam.util.ImageUtils
import com.example.antiscam.util.TtsHelper
import com.example.antiscam.util.VoiceRecorderHelper
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale

private enum class ElderRoute {
    HOME,
    CHECK,
    RESULT,
    SETTINGS,
}

private enum class AppUiStage {
    ONBOARDING,
    GUARDIAN_HOME,
    ELDER_HOME,
    ELDER_CHECK,
    ELDER_RESULT,
    SETTINGS,
}

class MainActivity : ComponentActivity() {
    private lateinit var store: LocalStore
    private lateinit var tts: TtsHelper
    private val apiClient = AntiScamApiClient()
    private val voiceRecorder = VoiceRecorderHelper()

    private val sharedTextState = mutableStateOf<String?>(null)
    private val sharedImageDataUriState = mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = LocalStore(this)
        tts = TtsHelper(this)
        handleIncomingIntent(intent)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(
                android.graphics.Color.WHITE,
                android.graphics.Color.WHITE,
            ),
            navigationBarStyle = SystemBarStyle.light(
                android.graphics.Color.WHITE,
                android.graphics.Color.WHITE,
            ),
        )

        setContent {
            var settings by remember { mutableStateOf(store.loadSettings()) }
            var isOnboardingIntroVisible by remember(settings.onboarded) { mutableStateOf(!settings.onboarded) }
            val systemDark = isSystemInDarkTheme()
            val useDark = when (settings.themePreference) {
                ThemePreference.LIGHT -> false
                ThemePreference.DARK -> true
                ThemePreference.SYSTEM -> systemDark
            }
            val darkBars = useDark || isOnboardingIntroVisible
            LaunchedEffect(darkBars) {
                enableEdgeToEdge(
                    statusBarStyle = if (darkBars) {
                        SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
                    } else {
                        SystemBarStyle.light(android.graphics.Color.WHITE, android.graphics.Color.WHITE)
                    },
                    navigationBarStyle = if (darkBars) {
                        SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
                    } else {
                        SystemBarStyle.light(android.graphics.Color.WHITE, android.graphics.Color.WHITE)
                    },
                )
            }

            AntiScamTheme(themePreference = settings.themePreference) {
                val scope = rememberCoroutineScope()
                var history by remember { mutableStateOf(store.loadHistory()) }
                var elderRoute by remember { mutableStateOf(ElderRoute.HOME) }
                var elderCheckMode by remember { mutableStateOf(CheckInputMode.IMAGE_QR) }
                var showCameraScreen by remember { mutableStateOf(false) }
                var serverOk by remember { mutableStateOf<Boolean?>(null) }
                var notifListenerGranted by remember {
                    mutableStateOf(AntiScamNotificationListenerService.isPermissionGranted(this@MainActivity))
                }

                var checkText by remember { mutableStateOf("") }
                var checkImageDataUri by remember { mutableStateOf<String?>(null) }
                var isAnalyzing by remember { mutableStateOf(false) }
                var isListeningVoice by remember { mutableStateOf(false) }
                var isTranscribingVoice by remember { mutableStateOf(false) }
                var checkError by remember { mutableStateOf<String?>(null) }

                var activeResult by remember { mutableStateOf<AnalysisResult?>(null) }
                var smsAlertResult by remember { mutableStateOf<SmsAlertResult?>(null) }
                var smsError by remember { mutableStateOf<String?>(null) }
                var isSendingSms by remember { mutableStateOf(false) }
                var showOverlayPermissionDialog by remember { mutableStateOf(false) }

                val bubbleRunning by ScreenCaptureBridge.bubbleRunning.collectAsState()
                val latestBubbleResult by ScreenCaptureBridge.latestBubbleResult.collectAsState()
                val historyVersion by ScreenCaptureBridge.historyVersion.collectAsState()
                val notifListenerConnected by ScreenCaptureBridge.notifListenerConnected.collectAsState()
                val lastNotifStatus by ScreenCaptureBridge.lastNotifStatus.collectAsState()
                val animationsEnabled = remember {
                    runCatching {
                        Settings.Global.getFloat(
                            contentResolver,
                            Settings.Global.ANIMATOR_DURATION_SCALE,
                            1f,
                        ) > 0f
                    }.getOrDefault(true)
                }
                val latestSettings by rememberUpdatedState(settings)

                LaunchedEffect(historyVersion) {
                    history = withContext(Dispatchers.IO) { store.loadHistory() }
                }

                BackHandler(
                    enabled = showCameraScreen ||
                        elderRoute == ElderRoute.RESULT ||
                        elderRoute == ElderRoute.SETTINGS ||
                        (settings.onboarded && settings.role == AppRole.ELDER && elderRoute != ElderRoute.HOME),
                ) {
                    if (showCameraScreen) {
                        showCameraScreen = false
                    } else {
                        tts.stop()
                        elderRoute = ElderRoute.HOME
                    }
                }

                val syncPushToken: (AppSettings, Boolean) -> Unit = { current, showErrorToast ->
                    if (current.onboarded) {
                        FirebaseMessaging.getInstance().token
                            .addOnSuccessListener { token ->
                                if (!token.isNullOrBlank()) {
                                    scope.launch {
                                        val ok = runCatching {
                                            apiClient.registerPushToken(
                                                baseUrl = current.serverUrl,
                                                apiKey = current.apiKey,
                                                token = token,
                                                role = if (current.role == AppRole.GUARDIAN) "guardian" else "elder",
                                                familyCode = current.familyCode,
                                                label = current.guardianName,
                                            )
                                        }.getOrDefault(false)
                                        if (!ok && showErrorToast) {
                                            Toast.makeText(
                                                this@MainActivity,
                                                "Chưa đăng ký được thiết bị nhận FCM lên máy chủ.",
                                                Toast.LENGTH_SHORT,
                                            ).show()
                                        }
                                    }
                                }
                            }
                            .addOnFailureListener { err ->
                                if (showErrorToast) {
                                    Toast.makeText(
                                        this@MainActivity,
                                        "Lỗi Firebase FCM: ${err.message}",
                                        Toast.LENGTH_LONG,
                                    ).show()
                                }
                            }
                    }
                }

                val refreshHealth: (AppSettings) -> Unit = { current ->
                    scope.launch {
                        val ok = runCatching {
                            apiClient.checkHealth(current.serverUrl, current.apiKey).ok
                        }.getOrDefault(false)
                        serverOk = ok
                        if (ok) {
                            syncPushToken(current, current.role == AppRole.GUARDIAN)
                            val localPhones = current.smsRecipients
                                .split(",", ";")
                                .map { it.trim() }
                                .filter { it.isNotBlank() }
                            if (localPhones.isNotEmpty()) {
                                runCatching {
                                    apiClient.saveRecipients(current.serverUrl, current.apiKey, localPhones)
                                }
                            } else {
                                val remote = runCatching {
                                    apiClient.getRecipients(current.serverUrl, current.apiKey)
                                }.getOrNull().orEmpty()
                                if (remote.isNotEmpty()) {
                                    val merged = settings.copy(smsRecipients = remote.joinToString(", "))
                                    settings = merged
                                    store.saveSettings(merged)
                                }
                            }
                        }
                    }
                }

                val saveAndSyncSettings: (AppSettings, Boolean) -> Unit = { updated, exitSettings ->
                    val cleanUpdated = updated.copy(
                        serverUrl = updated.serverUrl.trim(),
                        apiKey = updated.apiKey.trim(),
                        guardianName = updated.guardianName.trim().ifBlank { "Con" },
                        guardianPhone = updated.guardianPhone.trim(),
                        familyCode = updated.familyCode.trim(),
                        smsRecipients = updated.smsRecipients.trim(),
                    )
                    settings = cleanUpdated
                    store.saveSettings(cleanUpdated)
                    if (exitSettings) {
                        elderRoute = ElderRoute.HOME
                    }
                    scope.launch {
                        val phones = cleanUpdated.smsRecipients
                            .split(",", ";")
                            .map { it.trim() }
                            .filter { it.isNotBlank() }
                        val healthOk = runCatching {
                            apiClient.checkHealth(cleanUpdated.serverUrl, cleanUpdated.apiKey).ok
                        }.getOrDefault(false)
                        serverOk = healthOk

                        var toastText = "Đã lưu cài đặt."
                        if (healthOk) {
                            syncPushToken(cleanUpdated, cleanUpdated.role == AppRole.GUARDIAN)
                        }
                        if (healthOk && phones.isNotEmpty()) {
                            runCatching {
                                apiClient.saveRecipients(cleanUpdated.serverUrl, cleanUpdated.apiKey, phones)
                            }.onSuccess { synced ->
                                val normalizedText = synced.joinToString(", ")
                                if (normalizedText.isNotBlank() && normalizedText != cleanUpdated.smsRecipients) {
                                    val syncedSettings = cleanUpdated.copy(smsRecipients = normalizedText)
                                    settings = syncedSettings
                                    store.saveSettings(syncedSettings)
                                }
                                toastText = "Đã lưu và đồng bộ ${synced.size} SĐT SMS lên máy chủ."
                            }.onFailure { err ->
                                toastText = "Đã lưu trên máy, lỗi đồng bộ SĐT SMS: ${err.message}"
                            }
                        } else if (!healthOk && phones.isNotEmpty()) {
                            toastText = "Đã lưu trên máy. Chưa kết nối được máy chủ để đồng bộ SĐT SMS."
                        }
                        Toast.makeText(this@MainActivity, toastText, Toast.LENGTH_SHORT).show()
                    }
                }

                val runAnalyze: () -> Unit = {
                    scope.launch {
                        isAnalyzing = true
                        checkError = null
                        try {
                            val result = apiClient.analyze(
                                baseUrl = settings.serverUrl,
                                apiKey = settings.apiKey,
                                rawText = checkText.takeIf { it.isNotBlank() },
                                imageBase64 = checkImageDataUri,
                            )
                            val primaryReason = result.reasons.firstOrNull()?.message ?: result.headline
                            history = store.prependHistory(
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
                            activeResult = result
                            smsAlertResult = null
                            smsError = null
                            elderRoute = ElderRoute.RESULT
                            if (settings.role == AppRole.ELDER && settings.autoPushOnRed && result.level == RiskLevel.RED) {
                                scope.launch {
                                    val pushed = runCatching {
                                        apiClient.sendPushOnly(
                                            baseUrl = settings.serverUrl,
                                            apiKey = settings.apiKey,
                                            requestId = result.requestId,
                                            familyCode = settings.familyCode,
                                        )
                                    }.getOrDefault(false)
                                    if (pushed && activeResult?.requestId == result.requestId && smsAlertResult == null) {
                                        smsAlertResult = SmsAlertResult(
                                            triggered = true,
                                            status = "auto_push_sent",
                                            recipients = 1,
                                        )
                                    }
                                }
                            }
                        } catch (err: Exception) {
                            checkError = err.message ?: "Chưa kiểm tra được. Vui lòng thử lại."
                        } finally {
                            isAnalyzing = false
                        }
                    }
                }

                val pickImageLauncher = rememberLauncherForActivityResult(
                    ActivityResultContracts.GetContent(),
                ) { uri ->
                    if (uri != null) {
                        scope.launch {
                            val dataUri = ImageUtils.uriToDataUri(this@MainActivity, uri)
                            if (dataUri != null) {
                                checkImageDataUri = dataUri
                                checkError = null
                                showCameraScreen = false
                            } else {
                                checkError = "Không đọc được ảnh đã chọn."
                            }
                        }
                    }
                }

                val stopAndTranscribeRecording: () -> Unit = {
                    if (isListeningVoice) {
                        isListeningVoice = false
                        scope.launch {
                            isTranscribingVoice = true
                            checkError = null
                            try {
                                val recorded = voiceRecorder.stopAndBuildWav()
                                val wavUri = recorded.wavDataUri
                                if (wavUri == null) {
                                    Toast.makeText(
                                        this@MainActivity,
                                        recorded.errorMessage ?: "Chưa thu được âm thanh.",
                                        Toast.LENGTH_LONG,
                                    ).show()
                                } else {
                                    val transcribed = apiClient.transcribeAudio(
                                        baseUrl = settings.serverUrl,
                                        apiKey = settings.apiKey,
                                        audioDataUri = wavUri,
                                        language = "vi",
                                    )
                                    if (transcribed.isNotBlank()) {
                                        checkText = transcribed
                                    } else {
                                        Toast.makeText(
                                            this@MainActivity,
                                            "Không nghe thấy lời nói rõ ràng trong đoạn ghi âm.",
                                            Toast.LENGTH_SHORT,
                                        ).show()
                                    }
                                }
                            } catch (err: Exception) {
                                Toast.makeText(
                                    this@MainActivity,
                                    err.message ?: "Chưa bóc tách được giọng nói. Kiểm tra kết nối máy chủ.",
                                    Toast.LENGTH_LONG,
                                ).show()
                            } finally {
                                isTranscribingVoice = false
                            }
                        }
                    }
                }

                val toggleMediaRecording: () -> Unit = {
                    if (isListeningVoice) {
                        stopAndTranscribeRecording()
                    } else if (!isTranscribingVoice) {
                        val startError = voiceRecorder.start(scope) {
                            if (isListeningVoice) {
                                stopAndTranscribeRecording()
                            }
                        }
                        if (startError != null) {
                            isListeningVoice = false
                            Toast.makeText(this@MainActivity, startError, Toast.LENGTH_LONG).show()
                        } else {
                            isListeningVoice = true
                            Toast.makeText(
                                this@MainActivity,
                                "Đang ghi âm, nói xong hãy bấm lại để dừng.",
                                Toast.LENGTH_SHORT,
                            ).show()
                        }
                    }
                }

                val audioPermissionLauncher = rememberLauncherForActivityResult(
                    ActivityResultContracts.RequestPermission(),
                ) { granted ->
                    if (granted) {
                        toggleMediaRecording()
                    } else {
                        Toast.makeText(
                            this@MainActivity,
                            "Cần cấp quyền Micro để dùng chức năng ghi âm.",
                            Toast.LENGTH_SHORT,
                        ).show()
                    }
                }

                val launchVoiceInput: () -> Unit = {
                    if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        toggleMediaRecording()
                    } else {
                        audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                    }
                }

                val mediaProjectionLauncher = rememberLauncherForActivityResult(
                    ActivityResultContracts.StartActivityForResult(),
                ) { res ->
                    if (res.resultCode == RESULT_OK && res.data != null) {
                        ScreenCaptureBridge.permissionResultCode = res.resultCode
                        ScreenCaptureBridge.permissionData = res.data
                        val serviceIntent = Intent(this@MainActivity, FloatingBubbleService::class.java)
                        ContextCompat.startForegroundService(this@MainActivity, serviceIntent)
                    } else {
                        Toast.makeText(
                            this@MainActivity,
                            "Cần cấp quyền chụp màn hình để dùng bong bóng bảo vệ.",
                            Toast.LENGTH_SHORT,
                        ).show()
                    }
                }

                val notifPermissionLauncher = rememberLauncherForActivityResult(
                    ActivityResultContracts.RequestPermission(),
                ) {
                    val mgr = getSystemService(MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
                    mediaProjectionLauncher.launch(mgr.createScreenCaptureIntent())
                }

                val startBubbleFlow: () -> Unit = {
                    if (!Settings.canDrawOverlays(this@MainActivity)) {
                        showOverlayPermissionDialog = true
                    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                        ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                    ) {
                        notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                    } else {
                        val mgr = getSystemService(MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
                        mediaProjectionLauncher.launch(mgr.createScreenCaptureIntent())
                    }
                }

                val appNotifPermissionLauncher = rememberLauncherForActivityResult(
                    ActivityResultContracts.RequestPermission(),
                ) { }

                val ensureAppNotifPermission: () -> Unit = {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                        ContextCompat.checkSelfPermission(
                            this@MainActivity,
                            Manifest.permission.POST_NOTIFICATIONS,
                        ) != PackageManager.PERMISSION_GRANTED
                    ) {
                        appNotifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                    }
                }

                DisposableEffect(this@MainActivity) {
                    val observer = LifecycleEventObserver { _, event ->
                        if (event == Lifecycle.Event.ON_RESUME) {
                            val granted = AntiScamNotificationListenerService.isPermissionGranted(this@MainActivity)
                            notifListenerGranted = granted
                            val current = latestSettings
                            if (granted && current.notificationWatchEnabled) {
                                AntiScamNotificationListenerService.ensureRebound(this@MainActivity)
                            }
                            if (current.onboarded) {
                                refreshHealth(current)
                            }
                        }
                    }
                    this@MainActivity.lifecycle.addObserver(observer)
                    onDispose { this@MainActivity.lifecycle.removeObserver(observer) }
                }

                LaunchedEffect(
                    settings.onboarded,
                    settings.role,
                    settings.notificationWatchEnabled,
                    settings.serverUrl,
                    settings.apiKey,
                    settings.familyCode,
                ) {
                    refreshHealth(settings)
                    if (settings.onboarded && (settings.role == AppRole.GUARDIAN || settings.notificationWatchEnabled)) {
                        ensureAppNotifPermission()
                    }
                    if (settings.notificationWatchEnabled && notifListenerGranted) {
                        AntiScamNotificationListenerService.ensureRebound(this@MainActivity)
                    }
                }

                LaunchedEffect(smsAlertResult?.status, activeResult?.requestId) {
                    val reqId = activeResult?.requestId ?: return@LaunchedEffect
                    if (smsAlertResult?.status != "waiting_ack") return@LaunchedEffect
                    repeat(20) {
                        delay(2000)
                        val updatedStatus = apiClient.pollAlertStatus(settings.serverUrl, settings.apiKey, reqId)
                        if (updatedStatus != "waiting_ack" && updatedStatus != "unknown") {
                            smsAlertResult = smsAlertResult?.copy(status = updatedStatus)
                            return@LaunchedEffect
                        }
                    }
                }

                val pendingSharedText by sharedTextState
                val pendingSharedImage by sharedImageDataUriState
                LaunchedEffect(pendingSharedText, pendingSharedImage) {
                    if (!pendingSharedText.isNullOrBlank() || !pendingSharedImage.isNullOrBlank()) {
                        checkText = pendingSharedText.orEmpty()
                        checkImageDataUri = pendingSharedImage
                        sharedTextState.value = null
                        sharedImageDataUriState.value = null
                        if (!settings.onboarded) {
                            settings = settings.copy(onboarded = true)
                            store.saveSettings(settings)
                        }
                        if (settings.role == AppRole.ELDER) {
                            elderCheckMode = if (!checkImageDataUri.isNullOrBlank()) {
                                CheckInputMode.IMAGE_QR
                            } else {
                                CheckInputMode.TEXT_LINK
                            }
                            elderRoute = ElderRoute.CHECK
                        }
                        runAnalyze()
                    }
                }

                LaunchedEffect(latestBubbleResult) {
                    val res = latestBubbleResult ?: return@LaunchedEffect
                    ScreenCaptureBridge.consumeBubbleResult()
                    history = store.loadHistory()
                    activeResult = res
                    smsAlertResult = null
                    smsError = null
                    elderRoute = ElderRoute.RESULT
                }

                if (showOverlayPermissionDialog) {
                    ConfirmWarningModal(
                        title = "Cấp quyền hiện bong bóng nổi?",
                        message = "AntiScam cần quyền hiển thị trên ứng dụng khác để đặt nút tròn nhỏ giúp bạn chụp và kiểm tra tin nhắn Zalo.",
                        confirmActionLabel = "Mở cài đặt cấp quyền",
                        keepSafeLabel = "Để sau",
                        onKeepSafe = { showOverlayPermissionDialog = false },
                        onConfirmAction = {
                            showOverlayPermissionDialog = false
                            val intent = Intent(
                                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                                Uri.parse("package:$packageName"),
                            )
                            startActivity(intent)
                        },
                    )
                }

                val toggleBubble: (Boolean) -> Unit = { enable ->
                    if (enable) {
                        startBubbleFlow()
                    } else {
                        stopService(Intent(this@MainActivity, FloatingBubbleService::class.java))
                    }
                }

                val openNotifListenerSettings: () -> Unit = {
                    ensureAppNotifPermission()
                    runCatching {
                        startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
                    }.onFailure {
                        Toast.makeText(
                            this@MainActivity,
                            "Không mở được mục Quyền truy cập thông báo.",
                            Toast.LENGTH_SHORT,
                        ).show()
                    }
                }

                val openAppInfoSettings: () -> Unit = {
                    runCatching {
                        startActivity(
                            Intent(
                                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                Uri.parse("package:$packageName"),
                            ),
                        )
                    }.onFailure {
                        Toast.makeText(
                            this@MainActivity,
                            "Không mở được mục Cài đặt ứng dụng.",
                            Toast.LENGTH_SHORT,
                        ).show()
                    }
                }

                val currentStage = when {
                    !settings.onboarded -> AppUiStage.ONBOARDING
                    activeResult != null && elderRoute == ElderRoute.RESULT -> AppUiStage.ELDER_RESULT
                    elderRoute == ElderRoute.SETTINGS -> AppUiStage.SETTINGS
                    settings.role == AppRole.GUARDIAN -> AppUiStage.GUARDIAN_HOME
                    elderRoute == ElderRoute.CHECK -> AppUiStage.ELDER_CHECK
                    else -> AppUiStage.ELDER_HOME
                }

                Box(modifier = Modifier.fillMaxSize()) {
                    AnimatedContent(
                        targetState = currentStage,
                        transitionSpec = {
                            if (!animationsEnabled) {
                                EnterTransition.None togetherWith ExitTransition.None
                            } else {
                                val goingBack =
                                    targetState == AppUiStage.ONBOARDING ||
                                        (
                                            initialState == AppUiStage.SETTINGS &&
                                                targetState != AppUiStage.ONBOARDING
                                            ) ||
                                        (
                                            initialState == AppUiStage.ELDER_CHECK &&
                                                targetState == AppUiStage.ELDER_HOME
                                            ) ||
                                        (
                                            initialState == AppUiStage.ELDER_RESULT &&
                                                targetState != AppUiStage.SETTINGS
                                            )

                                if (goingBack) {
                                    slideInHorizontally(tween(250)) { -it } togetherWith
                                        slideOutHorizontally(tween(250)) { it }
                                } else {
                                    slideInHorizontally(tween(250)) { it } togetherWith
                                        slideOutHorizontally(tween(250)) { -it }
                                }
                            }
                        },
                        label = "app_stage",
                    ) { stage ->
                        when (stage) {
                            AppUiStage.ONBOARDING -> OnboardingScreen(
                                initialServerUrl = settings.serverUrl,
                                initialGuardianName = settings.guardianName,
                                initialGuardianPhone = settings.guardianPhone,
                                initialFamilyCode = settings.familyCode,
                                onIntroVisibilityChanged = { isOnboardingIntroVisible = it },
                                onFinish = { role, sUrl, gName, gPhone, fCode ->
                                    val cleanPhone = gPhone.trim()
                                    val updated = settings.copy(
                                        onboarded = true,
                                        role = role,
                                        serverUrl = sUrl.trim().ifBlank { settings.serverUrl.ifBlank { DEFAULT_SERVER_URL } },
                                        guardianName = gName.trim().ifBlank { "Con" },
                                        guardianPhone = cleanPhone,
                                        familyCode = fCode.trim(),
                                        smsRecipients = settings.smsRecipients.ifBlank { cleanPhone },
                                    )
                                    saveAndSyncSettings(updated, false)
                                },
                            )

                            AppUiStage.ELDER_RESULT -> {
                                val currentResult = activeResult
                                if (currentResult != null) {
                                    ResultScreen(
                                        result = currentResult,
                                        settings = settings,
                                        smsAlertResult = smsAlertResult,
                                        smsError = smsError,
                                        isSendingSms = isSendingSms,
                                        onSpeak = { tts.speak(it) },
                                        onSendAlertSms = {
                                            scope.launch {
                                                isSendingSms = true
                                                smsError = null
                                                try {
                                                    smsAlertResult = apiClient.sendAlert(
                                                        settings.serverUrl,
                                                        settings.apiKey,
                                                        currentResult.requestId,
                                                        settings.familyCode,
                                                    )
                                                } catch (err: Exception) {
                                                    smsError = err.message ?: "Chưa gửi được tin nhắn SMS."
                                                } finally {
                                                    isSendingSms = false
                                                }
                                            }
                                        },
                                        onOpenSettings = { elderRoute = ElderRoute.SETTINGS },
                                        onBack = {
                                            tts.stop()
                                            elderRoute = ElderRoute.HOME
                                        },
                                    )
                                }
                            }

                            AppUiStage.SETTINGS -> SettingsScreen(
                                settings = settings,
                                serverOk = serverOk,
                                bubbleRunning = bubbleRunning,
                                notifListenerGranted = notifListenerGranted,
                                notifListenerConnected = notifListenerConnected,
                                lastNotifStatus = lastNotifStatus,
                                onBack = { elderRoute = ElderRoute.HOME },
                                onSaveSettings = { updated ->
                                    val isFunctionToggleOnly = updated.role == settings.role &&
                                        updated.serverUrl == settings.serverUrl &&
                                        updated.apiKey == settings.apiKey &&
                                        updated.guardianName == settings.guardianName &&
                                        updated.guardianPhone == settings.guardianPhone &&
                                        updated.familyCode == settings.familyCode &&
                                        updated.smsRecipients == settings.smsRecipients &&
                                        (
                                            updated.themePreference != settings.themePreference ||
                                                updated.autoPushOnRed != settings.autoPushOnRed ||
                                                updated.autoSpeakOnRed != settings.autoSpeakOnRed ||
                                                updated.notificationWatchEnabled != settings.notificationWatchEnabled
                                        )
                                    if (updated.notificationWatchEnabled && !settings.notificationWatchEnabled) {
                                        ensureAppNotifPermission()
                                    }
                                    saveAndSyncSettings(updated, !isFunctionToggleOnly)
                                },
                                onToggleBubble = toggleBubble,
                                onOpenNotifListenerSettings = openNotifListenerSettings,
                                onOpenAppInfoSettings = openAppInfoSettings,
                                onRegenerateFamilyCode = {
                                    val code = store.regenerateFamilyCode()
                                    settings = settings.copy(familyCode = code)
                                },
                                onTestConnection = { draft ->
                                    saveAndSyncSettings(draft, false)
                                },
                                onReopenOnboarding = {
                                    val resetOnboarding = settings.copy(onboarded = false)
                                    settings = resetOnboarding
                                    store.saveSettings(resetOnboarding)
                                    elderRoute = ElderRoute.HOME
                                },
                            )

                            AppUiStage.GUARDIAN_HOME -> GuardianHomeScreen(
                                history = history,
                                checkText = checkText,
                                checkImageDataUri = checkImageDataUri,
                                isAnalyzing = isAnalyzing,
                                isListeningVoice = isListeningVoice,
                                isTranscribingVoice = isTranscribingVoice,
                                checkError = checkError,
                                onTextChange = { checkText = it },
                                onOpenImageCapture = { showCameraScreen = true },
                                onPickGallery = { pickImageLauncher.launch("image/*") },
                                onStartVoiceInput = launchVoiceInput,
                                onClearImage = { checkImageDataUri = null },
                                onAnalyze = runAnalyze,
                                onDeleteHistory = { id ->
                                    history = store.deleteHistoryItem(id)
                                },
                                onOpenSettings = { elderRoute = ElderRoute.SETTINGS },
                            )

                            AppUiStage.ELDER_HOME -> ElderHomeScreen(
                                settings = settings,
                                bubbleRunning = bubbleRunning,
                                onToggleBubble = toggleBubble,
                                onOpenCheckImage = {
                                    checkText = ""
                                    checkError = null
                                    elderCheckMode = CheckInputMode.IMAGE_QR
                                    elderRoute = ElderRoute.CHECK
                                    showCameraScreen = true
                                },
                                onOpenCheckText = {
                                    checkImageDataUri = null
                                    checkError = null
                                    elderCheckMode = CheckInputMode.TEXT_LINK
                                    elderRoute = ElderRoute.CHECK
                                },
                                onOpenCheckVoice = {
                                    checkImageDataUri = null
                                    checkError = null
                                    elderCheckMode = CheckInputMode.VOICE
                                    elderRoute = ElderRoute.CHECK
                                },
                                onOpenSettings = { elderRoute = ElderRoute.SETTINGS },
                            )

                            AppUiStage.ELDER_CHECK -> CheckInputScreen(
                                mode = elderCheckMode,
                                textValue = checkText,
                                imageDataUri = checkImageDataUri,
                                isAnalyzing = isAnalyzing,
                                isListeningVoice = isListeningVoice,
                                isTranscribingVoice = isTranscribingVoice,
                                errorMessage = checkError,
                                showTopBackButton = true,
                                onBack = { elderRoute = ElderRoute.HOME },
                                onTextChange = { checkText = it },
                                onOpenImageCapture = { showCameraScreen = true },
                                onPickGallery = { pickImageLauncher.launch("image/*") },
                                onStartVoiceInput = launchVoiceInput,
                                onClearImage = { checkImageDataUri = null },
                                onAnalyze = runAnalyze,
                            )
                        }
                    }

                    AnimatedVisibility(
                        visible = showCameraScreen,
                        enter = if (animationsEnabled) slideInVertically(tween(250)) { it } else EnterTransition.None,
                        exit = if (animationsEnabled) slideOutVertically(tween(230)) { it } else ExitTransition.None,
                    ) {
                        CameraCaptureScreen(
                            onCapturedDataUri = { dataUri ->
                                checkImageDataUri = dataUri
                                checkError = null
                                showCameraScreen = false
                                if (settings.role == AppRole.ELDER) {
                                    elderCheckMode = CheckInputMode.IMAGE_QR
                                    elderRoute = ElderRoute.CHECK
                                }
                            },
                            onPickFromGallery = { pickImageLauncher.launch("image/*") },
                            onClose = { showCameraScreen = false },
                        )
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent?.action != Intent.ACTION_SEND) return
        val type = intent.type.orEmpty()
        if (type.startsWith("text/")) {
            val shared = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim()
            if (!shared.isNullOrBlank()) {
                sharedTextState.value = shared
            }
        } else if (type.startsWith("image/")) {
            @Suppress("DEPRECATION")
            val uri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                intent.getParcelableExtra(Intent.EXTRA_STREAM)
            }
            if (uri != null) {
                lifecycleScope.launch {
                    val dataUri = ImageUtils.uriToDataUri(this@MainActivity, uri)
                    if (dataUri != null) {
                        sharedImageDataUriState.value = dataUri
                    }
                }
            }
        }
    }

    override fun onDestroy() {
        voiceRecorder.stopSilently()
        tts.shutdown()
        super.onDestroy()
    }
}
