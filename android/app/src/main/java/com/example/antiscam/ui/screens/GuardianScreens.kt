package com.example.antiscam.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.AdminPanelSettings
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.RestartAlt
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SecondaryTabRow
import androidx.compose.material3.SmallFloatingActionButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.example.antiscam.model.AlertHistoryItem
import com.example.antiscam.model.AppRole
import com.example.antiscam.model.AppSettings
import com.example.antiscam.model.DEFAULT_SERVER_URL
import com.example.antiscam.model.RiskLevel
import com.example.antiscam.model.ThemePreference
import com.example.antiscam.ui.components.ConfirmWarningModal
import com.example.antiscam.ui.components.RoleHighlightBanner
import com.example.antiscam.ui.components.StatusPill
import com.example.antiscam.ui.components.riskStyleFor
import com.example.antiscam.ui.theme.AntiScamTheme
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GuardianHomeScreen(
    history: List<AlertHistoryItem>,
    checkText: String,
    checkImageDataUri: String?,
    isAnalyzing: Boolean,
    isListeningVoice: Boolean = false,
    isTranscribingVoice: Boolean = false,
    checkError: String?,
    onTextChange: (String) -> Unit,
    onOpenImageCapture: () -> Unit,
    onPickGallery: () -> Unit,
    onStartVoiceInput: () -> Unit,
    onClearImage: () -> Unit,
    onAnalyze: () -> Unit,
    onDeleteHistory: (requestId: String) -> Unit,
    onOpenSettings: () -> Unit,
) {
    var selectedTab by remember { mutableIntStateOf(0) }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            Column {
                TopAppBar(
                    title = {
                        Text(
                            text = if (selectedTab == 0) "Kiểm tra nhanh" else "Lịch sử cảnh báo",
                            style = MaterialTheme.typography.titleLarge,
                        )
                    },
                    actions = {
                        IconButton(
                            onClick = onOpenSettings,
                            modifier = Modifier
                                .padding(end = 4.dp)
                                .size(48.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Settings,
                                contentDescription = "Cài đặt",
                                tint = MaterialTheme.colorScheme.onBackground,
                                modifier = Modifier.size(26.dp),
                            )
                        }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = MaterialTheme.colorScheme.background,
                        titleContentColor = MaterialTheme.colorScheme.onBackground,
                        navigationIconContentColor = MaterialTheme.colorScheme.onBackground,
                        actionIconContentColor = MaterialTheme.colorScheme.onBackground,
                    ),
                )
                HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.5f))
            }
        },
        bottomBar = {
            val navColors = NavigationBarItemDefaults.colors(
                selectedIconColor = MaterialTheme.colorScheme.primary,
                selectedTextColor = MaterialTheme.colorScheme.primary,
                indicatorColor = MaterialTheme.colorScheme.primaryContainer,
                unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                NavigationBarItem(
                    selected = selectedTab == 0,
                    onClick = { selectedTab = 0 },
                    icon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                    label = { Text("Kiểm tra", maxLines = 1, softWrap = false) },
                    colors = navColors,
                )
                NavigationBarItem(
                    selected = selectedTab == 1,
                    onClick = { selectedTab = 1 },
                    icon = { Icon(Icons.Rounded.History, contentDescription = null) },
                    label = { Text("Lịch sử", maxLines = 1, softWrap = false) },
                    colors = navColors,
                )
            }
        },
    ) { innerPadding ->
        AnimatedContent(
            targetState = selectedTab,
            transitionSpec = {
                if (targetState > initialState) {
                    slideInHorizontally(tween(220)) { it } togetherWith
                        slideOutHorizontally(tween(220)) { -it }
                } else {
                    slideInHorizontally(tween(220)) { -it } togetherWith
                        slideOutHorizontally(tween(220)) { it }
                }
            },
            label = "guardian_tab",
        ) { tab ->
            if (tab == 0) {
                Column(modifier = Modifier.padding(innerPadding)) {
                    CheckInputScreen(
                        mode = CheckInputMode.ALL,
                        textValue = checkText,
                        imageDataUri = checkImageDataUri,
                        isAnalyzing = isAnalyzing,
                        isListeningVoice = isListeningVoice,
                        isTranscribingVoice = isTranscribingVoice,
                        errorMessage = checkError,
                        showTopBackButton = false,
                        onBack = {},
                        onTextChange = onTextChange,
                        onOpenImageCapture = onOpenImageCapture,
                        onPickGallery = onPickGallery,
                        onStartVoiceInput = onStartVoiceInput,
                        onClearImage = onClearImage,
                        onAnalyze = onAnalyze,
                    )
                }
            } else {
                GuardianHistoryTab(
                    history = history,
                    onDeleteHistory = onDeleteHistory,
                    modifier = Modifier.padding(innerPadding),
                )
            }
        }
    }
}

@Composable
private fun GuardianHistoryTab(
    history: List<AlertHistoryItem>,
    onDeleteHistory: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (history.isEmpty()) {
        Column(
            modifier = modifier
                .fillMaxSize()
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            RoleHighlightBanner(
                text = "Chưa có lịch sử cảnh báo nào trên máy này. Khi có lượt quét, nhận thông báo đẩy hoặc theo dõi tin nhắn đáng ngờ, bản tóm tắt sẽ hiện ở đây.",
            )
        }
        return
    }

    val formatter = remember { SimpleDateFormat("HH:mm · dd/MM", Locale.getDefault()) }

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp),
        contentPadding = PaddingValues(vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        items(history, key = { it.requestId }) { item ->
            val style = riskStyleFor(item.level)
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(
                    width = 1.dp,
                    color = if (item.level == RiskLevel.RED) style.border else MaterialTheme.colorScheme.outline,
                ),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Surface(
                            color = style.bg,
                            border = BorderStroke(1.dp, style.border),
                            shape = RoundedCornerShape(8.dp),
                        ) {
                            Text(
                                text = style.label,
                                color = style.text,
                                style = MaterialTheme.typography.bodyMedium,
                                maxLines = 1,
                                softWrap = false,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }

                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                text = formatter.format(Date(item.createdAtMs)),
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                softWrap = false,
                            )
                            IconButton(
                                onClick = { onDeleteHistory(item.requestId) },
                                modifier = Modifier.size(40.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.DeleteOutline,
                                    contentDescription = "Xóa cảnh báo",
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }

                    Text(
                        text = item.scenarioName ?: item.headline,
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onSurface,
                    )

                    if (item.primaryReason.isNotBlank()) {
                        Text(
                            text = item.primaryReason,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }

                    if (item.adviceSummary.isNotBlank()) {
                        Text(
                            text = "Khuyến nghị: ${item.adviceSummary}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    settings: AppSettings,
    serverOk: Boolean?,
    bubbleRunning: Boolean,
    notifListenerGranted: Boolean,
    notifListenerConnected: Boolean = false,
    lastNotifStatus: String? = null,
    onBack: () -> Unit,
    onSaveSettings: (AppSettings) -> Unit,
    onToggleBubble: (Boolean) -> Unit,
    onOpenNotifListenerSettings: () -> Unit,
    onOpenAppInfoSettings: () -> Unit = {},
    onRegenerateFamilyCode: () -> Unit,
    onTestConnection: (AppSettings) -> Unit,
    onReopenOnboarding: () -> Unit = {},
) {
    var showSwitchRoleConfirm by remember { mutableStateOf(false) }
    val targetRole = if (settings.role == AppRole.ELDER) AppRole.GUARDIAN else AppRole.ELDER

    if (showSwitchRoleConfirm) {
        ConfirmWarningModal(
            title = if (targetRole == AppRole.GUARDIAN) "Chuyển sang chế độ Người thân?" else "Chuyển sang chế độ Cha / Mẹ?",
            message = if (targetRole == AppRole.GUARDIAN) {
                "Giao diện sẽ chuyển sang màn hình kiểm tra và lịch sử cảnh báo dành cho Người thân."
            } else {
                "Giao diện sẽ chuyển về màn hình nút lớn đơn giản dành cho Cha / Mẹ."
            },
            confirmActionLabel = "Xác nhận chuyển",
            keepSafeLabel = "Giữ chế độ hiện tại",
            onKeepSafe = { showSwitchRoleConfirm = false },
            onConfirmAction = {
                showSwitchRoleConfirm = false
                onSaveSettings(settings.copy(role = targetRole))
            },
        )
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            TopAppBar(
                title = { Text("Cài đặt", style = MaterialTheme.typography.titleLarge) },
                navigationIcon = {
                    IconButton(onClick = onBack, modifier = Modifier.size(48.dp)) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Quay lại")
                    }
                },
                actions = {
                    IconButton(
                        onClick = { showSwitchRoleConfirm = true },
                        modifier = Modifier
                            .padding(end = 4.dp)
                            .size(48.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.SwapHoriz,
                            contentDescription = if (settings.role == AppRole.ELDER) {
                                "Chuyển sang chế độ Người thân"
                            } else {
                                "Chuyển sang chế độ Cha / Mẹ"
                            },
                            tint = MaterialTheme.colorScheme.onBackground,
                            modifier = Modifier.size(26.dp),
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background,
                    titleContentColor = MaterialTheme.colorScheme.onBackground,
                    navigationIconContentColor = MaterialTheme.colorScheme.onBackground,
                    actionIconContentColor = MaterialTheme.colorScheme.onBackground,
                ),
            )
        },
    ) { innerPadding ->
        SettingsEditorContent(
            settings = settings,
            serverOk = serverOk,
            bubbleRunning = bubbleRunning,
            notifListenerGranted = notifListenerGranted,
            notifListenerConnected = notifListenerConnected,
            lastNotifStatus = lastNotifStatus,
            showFamilyCodeCard = settings.role == AppRole.GUARDIAN,
            onSaveSettings = onSaveSettings,
            onToggleBubble = onToggleBubble,
            onOpenNotifListenerSettings = onOpenNotifListenerSettings,
            onOpenAppInfoSettings = onOpenAppInfoSettings,
            onRegenerateFamilyCode = onRegenerateFamilyCode,
            onTestConnection = onTestConnection,
            onReopenOnboarding = onReopenOnboarding,
            modifier = Modifier.padding(innerPadding),
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SettingsEditorContent(
    settings: AppSettings,
    serverOk: Boolean?,
    bubbleRunning: Boolean,
    notifListenerGranted: Boolean,
    notifListenerConnected: Boolean,
    lastNotifStatus: String?,
    showFamilyCodeCard: Boolean,
    onSaveSettings: (AppSettings) -> Unit,
    onToggleBubble: (Boolean) -> Unit,
    onOpenNotifListenerSettings: () -> Unit,
    onOpenAppInfoSettings: () -> Unit,
    onRegenerateFamilyCode: () -> Unit,
    onTestConnection: (AppSettings) -> Unit,
    onReopenOnboarding: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var selectedSettingsTab by remember { mutableIntStateOf(0) }
    var advancedExpanded by remember { mutableStateOf(false) }

    var serverUrl by remember(settings.serverUrl) { mutableStateOf(settings.serverUrl) }
    var apiKey by remember(settings.apiKey) { mutableStateOf(settings.apiKey) }
    var guardianName by remember(settings.guardianName) { mutableStateOf(settings.guardianName) }
    var guardianPhone by remember(settings.guardianPhone) { mutableStateOf(settings.guardianPhone) }
    var familyCode by remember(settings.familyCode) { mutableStateOf(settings.familyCode) }
    var smsRecipients by remember(settings.smsRecipients) { mutableStateOf(settings.smsRecipients) }
    var autoPushOnRed by remember(settings.autoPushOnRed) { mutableStateOf(settings.autoPushOnRed) }
    var autoSpeakOnRed by remember(settings.autoSpeakOnRed) { mutableStateOf(settings.autoSpeakOnRed) }
    var notificationWatchEnabled by remember(settings.notificationWatchEnabled) { mutableStateOf(settings.notificationWatchEnabled) }
    var themePreference by remember(settings.themePreference) { mutableStateOf(settings.themePreference) }

    val buildDraft: (AppRole) -> AppSettings = { role ->
        settings.copy(
            serverUrl = serverUrl.trim().ifBlank { DEFAULT_SERVER_URL },
            apiKey = apiKey,
            guardianName = guardianName,
            guardianPhone = guardianPhone,
            familyCode = familyCode,
            smsRecipients = smsRecipients,
            autoPushOnRed = autoPushOnRed,
            autoSpeakOnRed = autoSpeakOnRed,
            notificationWatchEnabled = notificationWatchEnabled,
            themePreference = themePreference,
            role = role,
        )
    }

    val hasUnsavedChanges = serverUrl.trim() != settings.serverUrl.trim() ||
        apiKey.trim() != settings.apiKey.trim() ||
        guardianName.trim() != settings.guardianName.trim() ||
        guardianPhone.trim() != settings.guardianPhone.trim() ||
        familyCode.trim() != settings.familyCode.trim() ||
        smsRecipients.trim() != settings.smsRecipients.trim()

    Box(modifier = modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            SecondaryTabRow(
                selectedTabIndex = selectedSettingsTab,
                containerColor = MaterialTheme.colorScheme.background,
                contentColor = MaterialTheme.colorScheme.primary,
            ) {
                Tab(
                    selected = selectedSettingsTab == 0,
                    onClick = { selectedSettingsTab = 0 },
                    text = { Text("Thông tin", maxLines = 1, softWrap = false) },
                )
                Tab(
                    selected = selectedSettingsTab == 1,
                    onClick = { selectedSettingsTab = 1 },
                    text = { Text("Chức năng", maxLines = 1, softWrap = false) },
                )
            }

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .imePadding()
                    .padding(horizontal = 16.dp, vertical = 14.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                AnimatedContent(
                    targetState = selectedSettingsTab,
                    transitionSpec = {
                        if (targetState > initialState) {
                            slideInHorizontally(tween(220)) { it } togetherWith
                                slideOutHorizontally(tween(220)) { -it }
                        } else {
                            slideInHorizontally(tween(220)) { -it } togetherWith
                                slideOutHorizontally(tween(220)) { it }
                        }
                    },
                    label = "settings_tab",
                ) { settingsTab ->
                    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                        if (settingsTab == 0) {
                    if (showFamilyCodeCard) {
                        Card(
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(
                                    text = "Mã ghép nối gia đình: ${settings.familyCode}",
                                    style = MaterialTheme.typography.titleMedium,
                                    color = MaterialTheme.colorScheme.primary,
                                )
                                Text(
                                    text = "Nhập đúng mã 6 số này trên máy Cha / Mẹ để ghép nối cùng gia đình và nhận thông báo tức thì khi gặp tin nhắn ĐỎ.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                OutlinedButton(
                                    onClick = onRegenerateFamilyCode,
                                    modifier = Modifier.heightIn(min = 48.dp),
                                ) {
                                    Text("Tạo mã mới", maxLines = 1, softWrap = false)
                                }
                            }
                        }
                    }

                    Text(
                        text = "Cơ bản",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                    )

                    OutlinedTextField(
                        value = guardianName,
                        onValueChange = { guardianName = it },
                        label = {
                            Text(
                                if (settings.role == AppRole.ELDER) {
                                    "Tên người thân"
                                } else {
                                    "Tên người thân (vd: Con trai)"
                                },
                            )
                        },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    if (settings.role == AppRole.ELDER) {
                        OutlinedTextField(
                            value = guardianPhone,
                            onValueChange = { guardianPhone = it },
                            label = { Text("SĐT người thân gọi nhanh") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }

                    OutlinedTextField(
                        value = familyCode,
                        onValueChange = { familyCode = it },
                        label = { Text("Mã ghép nối gia đình (6 số, giống nhau ở 2 máy)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    OutlinedTextField(
                        value = smsRecipients,
                        onValueChange = { smsRecipients = it },
                        label = { Text("SĐT nhận cảnh báo (tối đa 3 số, cách nhau dấu phẩy)") },
                        placeholder = { Text("Ví dụ: 0912345678, 0987654321") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (settings.role == AppRole.ELDER && guardianPhone.isNotBlank()) {
                        Row(
                            horizontalArrangement = Arrangement.End,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            TextButton(
                                onClick = {
                                    val existing = smsRecipients.split(",", ";").map { it.trim() }.filter { it.isNotBlank() }
                                    val candidate = guardianPhone.trim()
                                    smsRecipients = if (candidate in existing) {
                                        existing.joinToString(", ")
                                    } else {
                                        (existing + candidate).take(3).joinToString(", ")
                                    }
                                },
                            ) {
                                Text("Lấy từ SĐT gọi nhanh", maxLines = 1, softWrap = false)
                            }
                        }
                    }

                    HorizontalDivider(
                        color = MaterialTheme.colorScheme.outline.copy(alpha = 0.5f),
                        modifier = Modifier.padding(vertical = 4.dp),
                    )

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { advancedExpanded = !advancedExpanded }
                            .padding(vertical = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Nâng cao",
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.onBackground,
                        )
                        Icon(
                            imageVector = if (advancedExpanded) Icons.Rounded.KeyboardArrowUp else Icons.Rounded.KeyboardArrowDown,
                            contentDescription = if (advancedExpanded) "Thu gọn Nâng cao" else "Mở rộng Nâng cao",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }

                    AnimatedVisibility(
                        visible = advancedExpanded,
                        enter = expandVertically(tween(220)) + slideInVertically(tween(220)) { -it / 4 },
                        exit = shrinkVertically(tween(200)) + slideOutVertically(tween(200)) { -it / 4 },
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                StatusPill(
                                    text = when (serverOk) {
                                        true -> "Kết nối máy chủ: OK"
                                        false -> "Kết nối máy chủ: Lỗi"
                                        null -> "Kết nối máy chủ: Chưa kiểm tra"
                                    },
                                    isOk = serverOk,
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(48.dp),
                                )
                                OutlinedButton(
                                    onClick = { onTestConnection(buildDraft(settings.role)) },
                                    modifier = Modifier.height(48.dp),
                                    shape = RoundedCornerShape(10.dp),
                                ) {
                                    Text("Thử kết nối", maxLines = 1, softWrap = false)
                                }
                            }

                            OutlinedTextField(
                                value = serverUrl,
                                onValueChange = { serverUrl = it },
                                label = { Text("Địa chỉ Backend (Server URL)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )

                            OutlinedTextField(
                                value = apiKey,
                                onValueChange = { apiKey = it },
                                label = { Text("API Key nội bộ (X-Api-Key)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )

                            OutlinedButton(
                                onClick = onOpenAppInfoSettings,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 48.dp),
                                shape = RoundedCornerShape(12.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.AdminPanelSettings,
                                    contentDescription = null,
                                    modifier = Modifier.size(20.dp),
                                )
                                Spacer(modifier = Modifier.size(8.dp))
                                Text("Quyền hạn & cài đặt ứng dụng", maxLines = 1, softWrap = false)
                            }

                            OutlinedButton(
                                onClick = onReopenOnboarding,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 48.dp),
                                shape = RoundedCornerShape(12.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.RestartAlt,
                                    contentDescription = null,
                                    modifier = Modifier.size(20.dp),
                                )
                                Spacer(modifier = Modifier.size(8.dp))
                                Text("Quay lại thiết lập ban đầu", maxLines = 1, softWrap = false)
                            }
                        }
                    }
                } else {
                    // TAB 2: CHỨC NĂNG & TÙY CHỈNH (không khung, canh đều Switch)
                    SettingsToggleRow(
                        title = "Bong bóng bảo vệ nổi",
                        subtitle = "Hiện nút tròn nhỏ trên màn hình để chụp và quét nhanh tin nhắn Zalo.",
                        checked = bubbleRunning,
                        onCheckedChange = onToggleBubble,
                    )

                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.25f))

                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        SettingsToggleRow(
                            title = "Theo dõi thông báo",
                            subtitle = "Lọc nhanh tin nhắn Zalo, Messenger, Telegram & SMS mới để phát hiện dấu hiệu lừa đảo.",
                            checked = notificationWatchEnabled,
                            onCheckedChange = { enabled ->
                                notificationWatchEnabled = enabled
                                onSaveSettings(buildDraft(settings.role))
                                if (enabled && !notifListenerGranted) {
                                    onOpenNotifListenerSettings()
                                }
                            },
                        )
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            StatusPill(
                                text = when {
                                    !notifListenerGranted -> "Quyền đọc thông báo: Chưa cấp"
                                    notifListenerConnected -> "Đang hoạt động & theo dõi thông báo"
                                    else -> "Đã cấp quyền · Chờ kết nối lại"
                                },
                                isOk = when {
                                    !notifListenerGranted -> null
                                    notifListenerConnected -> true
                                    else -> null
                                },
                                modifier = Modifier.weight(1f),
                            )
                            if (!notifListenerGranted || !notifListenerConnected) {
                                TextButton(onClick = onOpenNotifListenerSettings) {
                                    Text(
                                        text = if (!notifListenerGranted) "Cấp quyền" else "Kiểm tra",
                                        maxLines = 1,
                                        softWrap = false,
                                    )
                                }
                            }
                        }
                        if (!notifListenerGranted) {
                            Text(
                                text = "Mẹo Android 13+: Nếu công tắc bị mờ xám, hãy mở Nâng cao → Quyền hạn & cài đặt ứng dụng → dấu 3 chấm góc phải → Cho phép cài đặt bị hạn chế.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        } else if (!lastNotifStatus.isNullOrBlank()) {
                            Text(
                                text = lastNotifStatus,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }

                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.25f))

                    SettingsToggleRow(
                        title = "Tự động đọc cảnh báo khi gặp ĐỎ",
                        subtitle = "Tự động đọc to kết quả cảnh báo khi phát hiện mức ĐỎ.",
                        checked = autoSpeakOnRed,
                        onCheckedChange = { enabled ->
                            autoSpeakOnRed = enabled
                            onSaveSettings(buildDraft(settings.role))
                        },
                    )

                    if (settings.role == AppRole.ELDER) {
                        HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.25f))
                        SettingsToggleRow(
                            title = "Tự động thông báo đến người thân",
                            subtitle = "Gửi thông báo đẩy đến máy người thân.",
                            checked = autoPushOnRed,
                            onCheckedChange = { enabled ->
                                autoPushOnRed = enabled
                                onSaveSettings(buildDraft(settings.role))
                            },
                        )
                    }

                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.25f))

                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(
                            text = "Giao diện hiển thị",
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.onBackground,
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            ThemeOptionButton(
                                label = "Sáng",
                                selected = themePreference == ThemePreference.LIGHT,
                                onClick = {
                                    themePreference = ThemePreference.LIGHT
                                    onSaveSettings(buildDraft(settings.role))
                                },
                                modifier = Modifier.weight(1f),
                            )
                            ThemeOptionButton(
                                label = "Tối",
                                selected = themePreference == ThemePreference.DARK,
                                onClick = {
                                    themePreference = ThemePreference.DARK
                                    onSaveSettings(buildDraft(settings.role))
                                },
                                modifier = Modifier.weight(1f),
                            )
                            ThemeOptionButton(
                                label = "Hệ thống",
                                selected = themePreference == ThemePreference.SYSTEM,
                                onClick = {
                                    themePreference = ThemePreference.SYSTEM
                                    onSaveSettings(buildDraft(settings.role))
                                },
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }
                    }
                }

                Spacer(modifier = Modifier.height(88.dp))
            }
        }

        AnimatedVisibility(
            visible = hasUnsavedChanges,
            enter = slideInVertically(tween(200)) { it },
            exit = slideOutVertically(tween(180)) { it },
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .navigationBarsPadding()
                .imePadding()
                .padding(20.dp),
        ) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(64.dp)
                    .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.18f), CircleShape),
            ) {
                SmallFloatingActionButton(
                    onClick = { onSaveSettings(buildDraft(settings.role)) },
                    shape = CircleShape,
                    containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary,
                    modifier = Modifier
                        .size(50.dp)
                        .shadow(
                            elevation = 14.dp,
                            shape = CircleShape,
                            ambientColor = MaterialTheme.colorScheme.primary,
                            spotColor = MaterialTheme.colorScheme.primary,
                        ),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Check,
                        contentDescription = "Lưu cài đặt",
                        modifier = Modifier.size(26.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun SettingsToggleRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onCheckedChange(!checked) }
            .padding(vertical = 4.dp),
    ) {
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onBackground,
            )
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
        )
    }
}

@Composable
private fun ThemeOptionButton(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (selected) {
        Button(
            onClick = onClick,
            modifier = modifier.heightIn(min = 48.dp),
            shape = RoundedCornerShape(12.dp),
            contentPadding = PaddingValues(horizontal = 8.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = MaterialTheme.colorScheme.primary,
                contentColor = MaterialTheme.colorScheme.onPrimary,
            ),
        ) {
            Text(label, maxLines = 1, softWrap = false, overflow = TextOverflow.Ellipsis)
        }
    } else {
        OutlinedButton(
            onClick = onClick,
            modifier = modifier.heightIn(min = 48.dp),
            shape = RoundedCornerShape(12.dp),
            contentPadding = PaddingValues(horizontal = 8.dp),
        ) {
            Text(label, maxLines = 1, softWrap = false, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun GuardianPreview() {
    AntiScamTheme {
        GuardianHomeScreen(
            history = listOf(
                AlertHistoryItem(
                    requestId = "1",
                    createdAtMs = System.currentTimeMillis(),
                    level = RiskLevel.RED,
                    headline = "Nguy hiểm, không được làm theo",
                    scenarioName = "Giả mạo công an",
                    primaryReason = "Có nhắc tới mã OTP và yêu cầu chuyển tiền.",
                    adviceSummary = "Dừng thao tác ngay.",
                ),
            ),
            checkText = "",
            checkImageDataUri = null,
            isAnalyzing = false,
            checkError = null,
            onTextChange = {},
            onOpenImageCapture = {},
            onPickGallery = {},
            onStartVoiceInput = {},
            onClearImage = {},
            onAnalyze = {},
            onDeleteHistory = {},
            onOpenSettings = {},
        )
    }
}
