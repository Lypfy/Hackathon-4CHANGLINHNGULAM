package com.example.antiscam

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.speech.RecognizerIntent
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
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
import com.example.antiscam.model.RiskLevel
import com.example.antiscam.model.SmsAlertResult
import com.example.antiscam.overlay.FloatingBubbleService
import com.example.antiscam.overlay.ScreenCaptureBridge
import com.example.antiscam.ui.components.ConfirmWarningModal
import com.example.antiscam.ui.screens.CheckInputScreen
import com.example.antiscam.ui.screens.ElderHomeScreen
import com.example.antiscam.ui.screens.GuardianHomeScreen
import com.example.antiscam.ui.screens.OnboardingScreen
import com.example.antiscam.ui.screens.ResultScreen
import com.example.antiscam.ui.screens.SettingsScreen
import com.example.antiscam.ui.theme.AntiScamTheme
import com.example.antiscam.util.ImageUtils
import com.example.antiscam.util.TtsHelper
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.Locale

private enum class ElderRoute {
    HOME,
    CHECK,
    RESULT,
    SETTINGS,
}

class MainActivity : ComponentActivity() {
    private lateinit var store: LocalStore
    private lateinit var tts: TtsHelper
    private val apiClient = AntiScamApiClient()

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
            AntiScamTheme {
                val scope = rememberCoroutineScope()
                var settings by remember { mutableStateOf(store.loadSettings()) }
                var history by remember { mutableStateOf(store.loadHistory()) }
                var elderRoute by remember { mutableStateOf(ElderRoute.HOME) }
                var serverOk by remember { mutableStateOf<Boolean?>(null) }

                var checkText by remember { mutableStateOf("") }
                var checkImageDataUri by remember { mutableStateOf<String?>(null) }
                var isAnalyzing by remember { mutableStateOf(false) }
                var checkError by remember { mutableStateOf<String?>(null) }

                var activeResult by remember { mutableStateOf<AnalysisResult?>(null) }
                var smsAlertResult by remember { mutableStateOf<SmsAlertResult?>(null) }
                var smsError by remember { mutableStateOf<String?>(null) }
                var isSendingSms by remember { mutableStateOf(false) }
                var showOverlayPermissionDialog by remember { mutableStateOf(false) }

                val bubbleRunning by ScreenCaptureBridge.bubbleRunning.collectAsState()
                val latestBubbleResult by ScreenCaptureBridge.latestBubbleResult.collectAsState()
                val historyVersion by ScreenCaptureBridge.historyVersion.collectAsState()

                LaunchedEffect(historyVersion) {
                    history = store.loadHistory()
                }

                BackHandler(
                    enabled = settings.onboarded && settings.role == AppRole.ELDER && elderRoute != ElderRoute.HOME,
                ) {
                    tts.stop()
                    elderRoute = ElderRoute.HOME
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
                            } else {
                                checkError = "Không đọc được ảnh đã chọn."
                            }
                        }
                    }
                }

                val takePhotoLauncher = rememberLauncherForActivityResult(
                    ActivityResultContracts.TakePicturePreview(),
                ) { bitmap ->
                    if (bitmap != null) {
                        checkImageDataUri = ImageUtils.bitmapToDataUri(bitmap)
                        checkError = null
                    }
                }

                val voiceLauncher = rememberLauncherForActivityResult(
                    ActivityResultContracts.StartActivityForResult(),
                ) { res ->
                    if (res.resultCode == RESULT_OK) {
                        val spoken = res.data
                            ?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                            ?.firstOrNull()
                            ?.trim()
                        if (!spoken.isNullOrBlank()) {
                            checkText = spoken
                            checkError = null
                            if (settings.role == AppRole.ELDER) {
                                elderRoute = ElderRoute.CHECK
                            }
                        } else {
                            Toast.makeText(
                                this@MainActivity,
                                "Chưa nghe rõ nội dung, vui lòng nói lại gần mic hơn.",
                                Toast.LENGTH_SHORT,
                            ).show()
                        }
                    } else if (res.resultCode != RESULT_CANCELED) {
                        Toast.makeText(
                            this@MainActivity,
                            "Không nhận diện được giọng nói (mã ${res.resultCode}). Kiểm tra mic hoặc giọng nói Google.",
                            Toast.LENGTH_LONG,
                        ).show()
                    }
                }

                val launchVoiceInput: () -> Unit = {
                    val voiceIntent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE, "vi-VN")
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "vi-VN")
                        putExtra(RecognizerIntent.EXTRA_PROMPT, "Kể lại nội dung người lạ vừa nói...")
                    }
                    runCatching { voiceLauncher.launch(voiceIntent) }.onFailure {
                        Toast.makeText(
                            this@MainActivity,
                            "Máy chưa hỗ trợ nhận diện giọng nói. Hãy bật ứng dụng Google.",
                            Toast.LENGTH_LONG,
                        ).show()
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

                val guardianNotifLauncher = rememberLauncherForActivityResult(
                    ActivityResultContracts.RequestPermission(),
                ) { }

                DisposableEffect(this@MainActivity, settings) {
                    val observer = LifecycleEventObserver { _, event ->
                        if (event == Lifecycle.Event.ON_RESUME && settings.onboarded) {
                            refreshHealth(settings)
                        }
                    }
                    this@MainActivity.lifecycle.addObserver(observer)
                    onDispose { this@MainActivity.lifecycle.removeObserver(observer) }
                }

                LaunchedEffect(settings.onboarded, settings.role, settings.serverUrl, settings.apiKey, settings.familyCode) {
                    refreshHealth(settings)
                    if (settings.onboarded && settings.role == AppRole.GUARDIAN &&
                        Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                        ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                    ) {
                        guardianNotifLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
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

                if (!settings.onboarded) {
                    OnboardingScreen(
                        initialServerUrl = settings.serverUrl,
                        initialGuardianName = settings.guardianName,
                        initialGuardianPhone = settings.guardianPhone,
                        initialFamilyCode = settings.familyCode,
                        onFinish = { role, sUrl, gName, gPhone, fCode ->
                            val cleanPhone = gPhone.trim()
                            val updated = settings.copy(
                                onboarded = true,
                                role = role,
                                serverUrl = sUrl.trim().ifBlank { settings.serverUrl },
                                guardianName = gName.trim().ifBlank { "Con" },
                                guardianPhone = cleanPhone,
                                familyCode = fCode.trim(),
                                smsRecipients = settings.smsRecipients.ifBlank { cleanPhone },
                            )
                            saveAndSyncSettings(updated, false)
                        },
                    )
                } else if (activeResult != null && elderRoute == ElderRoute.RESULT) {
                    val currentResult = activeResult!!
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
                } else if (settings.role == AppRole.GUARDIAN) {
                    GuardianHomeScreen(
                        settings = settings,
                        serverOk = serverOk,
                        history = history,
                        checkText = checkText,
                        checkImageDataUri = checkImageDataUri,
                        isAnalyzing = isAnalyzing,
                        checkError = checkError,
                        onTextChange = { checkText = it },
                        onPickImage = { pickImageLauncher.launch("image/*") },
                        onTakePhoto = { takePhotoLauncher.launch(null) },
                        onStartVoiceInput = launchVoiceInput,
                        onClearImage = { checkImageDataUri = null },
                        onAnalyze = runAnalyze,
                        onMarkResolved = { id ->
                            history = store.updateHistoryItem(id) { it.copy(resolved = !it.resolved) }
                        },
                        onToggleBlockLocal = { id ->
                            history = store.updateHistoryItem(id) { it.copy(blockedLocal = !it.blockedLocal) }
                        },
                        onSaveSettings = { updated ->
                            saveAndSyncSettings(updated, false)
                        },
                        onRegenerateFamilyCode = {
                            val code = store.regenerateFamilyCode()
                            settings = settings.copy(familyCode = code)
                        },
                        onTestConnection = { draft ->
                            saveAndSyncSettings(draft, false)
                        },
                    )
                } else {
                    when (elderRoute) {
                        ElderRoute.HOME, ElderRoute.RESULT -> ElderHomeScreen(
                            settings = settings,
                            serverOk = serverOk,
                            bubbleRunning = bubbleRunning,
                            onToggleBubble = { enable ->
                                if (enable) {
                                    startBubbleFlow()
                                } else {
                                    stopService(Intent(this@MainActivity, FloatingBubbleService::class.java))
                                }
                            },
                            onOpenCheckImage = {
                                elderRoute = ElderRoute.CHECK
                                pickImageLauncher.launch("image/*")
                            },
                            onOpenCheckText = {
                                elderRoute = ElderRoute.CHECK
                            },
                            onStartVoiceCheck = launchVoiceInput,
                            onOpenSettings = { elderRoute = ElderRoute.SETTINGS },
                        )

                        ElderRoute.CHECK -> CheckInputScreen(
                            textValue = checkText,
                            imageDataUri = checkImageDataUri,
                            isAnalyzing = isAnalyzing,
                            errorMessage = checkError,
                            showTopBackButton = true,
                            onBack = { elderRoute = ElderRoute.HOME },
                            onTextChange = { checkText = it },
                            onPickImage = { pickImageLauncher.launch("image/*") },
                            onTakePhoto = { takePhotoLauncher.launch(null) },
                            onStartVoiceInput = launchVoiceInput,
                            onClearImage = { checkImageDataUri = null },
                            onAnalyze = runAnalyze,
                        )

                        ElderRoute.SETTINGS -> SettingsScreen(
                            settings = settings,
                            serverOk = serverOk,
                            onBack = { elderRoute = ElderRoute.HOME },
                            onSaveSettings = { updated ->
                                saveAndSyncSettings(updated, true)
                            },
                            onRegenerateFamilyCode = {
                                val code = store.regenerateFamilyCode()
                                settings = settings.copy(familyCode = code)
                            },
                            onTestConnection = { draft ->
                                saveAndSyncSettings(draft, false)
                            },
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
        tts.shutdown()
        super.onDestroy()
    }
}
