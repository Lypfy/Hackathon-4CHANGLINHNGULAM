package com.example.antiscam.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.FamilyRestroom
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.example.antiscam.model.AlertHistoryItem
import com.example.antiscam.model.AppRole
import com.example.antiscam.model.AppSettings
import com.example.antiscam.model.RiskLevel
import com.example.antiscam.ui.components.ConfirmWarningModal
import com.example.antiscam.ui.components.RoleHighlightBanner
import com.example.antiscam.ui.components.StatusPill
import com.example.antiscam.ui.components.riskStyleFor
import com.example.antiscam.ui.theme.AntiScamTheme
import com.example.antiscam.ui.theme.BgWhite
import com.example.antiscam.ui.theme.BorderSlate
import com.example.antiscam.ui.theme.BrandPrimary
import com.example.antiscam.ui.theme.BrandPrimaryContainer
import com.example.antiscam.ui.theme.SurfaceGray
import com.example.antiscam.ui.theme.TextMuted
import com.example.antiscam.ui.theme.TextPrimary
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GuardianHomeScreen(
    settings: AppSettings,
    serverOk: Boolean?,
    history: List<AlertHistoryItem>,
    checkText: String,
    checkImageDataUri: String?,
    isAnalyzing: Boolean,
    checkError: String?,
    onTextChange: (String) -> Unit,
    onPickImage: () -> Unit,
    onTakePhoto: () -> Unit,
    onStartVoiceInput: () -> Unit,
    onClearImage: () -> Unit,
    onAnalyze: () -> Unit,
    onMarkResolved: (requestId: String) -> Unit,
    onToggleBlockLocal: (requestId: String) -> Unit,
    onSaveSettings: (AppSettings) -> Unit,
    onRegenerateFamilyCode: () -> Unit,
    onTestConnection: (AppSettings) -> Unit,
) {
    var selectedTab by remember { mutableIntStateOf(0) }

    Scaffold(
        containerColor = BgWhite,
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = when (selectedTab) {
                            0 -> "Lịch sử cảnh báo"
                            1 -> "Kiểm tra nhanh"
                            else -> "Gia đình & Cài đặt"
                        },
                        style = MaterialTheme.typography.titleLarge,
                    )
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = BgWhite,
                    titleContentColor = TextPrimary,
                    navigationIconContentColor = TextPrimary,
                ),
            )
        },
        bottomBar = {
            val navColors = NavigationBarItemDefaults.colors(
                selectedIconColor = BrandPrimary,
                selectedTextColor = BrandPrimary,
                indicatorColor = BrandPrimaryContainer,
                unselectedIconColor = TextMuted,
                unselectedTextColor = TextMuted,
            )
            NavigationBar(containerColor = SurfaceGray) {
                NavigationBarItem(
                    selected = selectedTab == 0,
                    onClick = { selectedTab = 0 },
                    icon = { Icon(Icons.Rounded.History, contentDescription = null) },
                    label = { Text("Lịch sử") },
                    colors = navColors,
                )
                NavigationBarItem(
                    selected = selectedTab == 1,
                    onClick = { selectedTab = 1 },
                    icon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                    label = { Text("Kiểm tra") },
                    colors = navColors,
                )
                NavigationBarItem(
                    selected = selectedTab == 2,
                    onClick = { selectedTab = 2 },
                    icon = { Icon(Icons.Rounded.FamilyRestroom, contentDescription = null) },
                    label = { Text("Gia đình") },
                    colors = navColors,
                )
            }
        },
    ) { innerPadding ->
        when (selectedTab) {
            0 -> GuardianHistoryTab(
                history = history,
                onMarkResolved = onMarkResolved,
                onToggleBlockLocal = onToggleBlockLocal,
                modifier = Modifier.padding(innerPadding),
            )

            1 -> Column(modifier = Modifier.padding(innerPadding)) {
                CheckInputScreen(
                    textValue = checkText,
                    imageDataUri = checkImageDataUri,
                    isAnalyzing = isAnalyzing,
                    errorMessage = checkError,
                    showTopBackButton = false,
                    onBack = {},
                    onTextChange = onTextChange,
                    onPickImage = onPickImage,
                    onTakePhoto = onTakePhoto,
                    onStartVoiceInput = onStartVoiceInput,
                    onClearImage = onClearImage,
                    onAnalyze = onAnalyze,
                )
            }

            else -> SettingsEditorContent(
                settings = settings,
                serverOk = serverOk,
                showFamilyCodeCard = true,
                onSaveSettings = onSaveSettings,
                onRegenerateFamilyCode = onRegenerateFamilyCode,
                onTestConnection = onTestConnection,
                modifier = Modifier.padding(innerPadding),
            )
        }
    }
}

@Composable
private fun GuardianHistoryTab(
    history: List<AlertHistoryItem>,
    onMarkResolved: (String) -> Unit,
    onToggleBlockLocal: (String) -> Unit,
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
                text = "Chưa có lịch sử kiểm tra nào trên máy này. Khi có lượt quét từ app hoặc bong bóng nổi, bản tóm tắt (không lưu ảnh/chat gốc) sẽ hiện ở đây.",
            )
        }
        return
    }

    val formatter = remember { SimpleDateFormat("HH:mm · dd/MM", Locale.getDefault()) }

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        items(history, key = { it.requestId }) { item ->
            val style = riskStyleFor(item.level)
            Card(
                colors = CardDefaults.cardColors(containerColor = SurfaceGray),
                border = BorderStroke(1.dp, if (item.level == RiskLevel.RED) style.border else BorderSlate),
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
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }
                        Text(
                            text = formatter.format(Date(item.createdAtMs)),
                            style = MaterialTheme.typography.bodyMedium,
                            color = TextMuted,
                        )
                    }

                    Text(
                        text = item.scenarioName ?: item.headline,
                        style = MaterialTheme.typography.titleMedium,
                        color = TextPrimary,
                    )

                    if (item.primaryReason.isNotBlank()) {
                        Text(
                            text = item.primaryReason,
                            style = MaterialTheme.typography.bodyMedium,
                            color = TextMuted,
                        )
                    }

                    Row(
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        OutlinedButton(
                            onClick = { onMarkResolved(item.requestId) },
                            modifier = Modifier.heightIn(min = 48.dp),
                            shape = RoundedCornerShape(10.dp),
                        ) {
                            if (item.resolved) {
                                Icon(Icons.Rounded.Check, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(4.dp))
                            }
                            Text(if (item.resolved) "Đã xử lý" else "Đánh dấu đã xử lý")
                        }

                        if (item.level != RiskLevel.GREEN) {
                            OutlinedButton(
                                onClick = { onToggleBlockLocal(item.requestId) },
                                modifier = Modifier.heightIn(min = 48.dp),
                                shape = RoundedCornerShape(10.dp),
                            ) {
                                Text(if (item.blockedLocal) "Đã ghi nhớ chặn" else "Đánh dấu lừa đảo")
                            }
                        }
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
    onBack: () -> Unit,
    onSaveSettings: (AppSettings) -> Unit,
    onRegenerateFamilyCode: () -> Unit,
    onTestConnection: (AppSettings) -> Unit,
) {
    Scaffold(
        containerColor = BgWhite,
        topBar = {
            TopAppBar(
                title = { Text("Cài đặt", style = MaterialTheme.typography.titleLarge) },
                navigationIcon = {
                    IconButton(onClick = onBack, modifier = Modifier.size(48.dp)) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Quay lại")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = BgWhite,
                    titleContentColor = TextPrimary,
                    navigationIconContentColor = TextPrimary,
                ),
            )
        },
    ) { innerPadding ->
        SettingsEditorContent(
            settings = settings,
            serverOk = serverOk,
            showFamilyCodeCard = false,
            onSaveSettings = onSaveSettings,
            onRegenerateFamilyCode = onRegenerateFamilyCode,
            onTestConnection = onTestConnection,
            modifier = Modifier.padding(innerPadding),
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SettingsEditorContent(
    settings: AppSettings,
    serverOk: Boolean?,
    showFamilyCodeCard: Boolean,
    onSaveSettings: (AppSettings) -> Unit,
    onRegenerateFamilyCode: () -> Unit,
    onTestConnection: (AppSettings) -> Unit,
    modifier: Modifier = Modifier,
) {
    var serverUrl by remember(settings.serverUrl) { mutableStateOf(settings.serverUrl) }
    var apiKey by remember(settings.apiKey) { mutableStateOf(settings.apiKey) }
    var guardianName by remember(settings.guardianName) { mutableStateOf(settings.guardianName) }
    var guardianPhone by remember(settings.guardianPhone) { mutableStateOf(settings.guardianPhone) }
    var familyCode by remember(settings.familyCode) { mutableStateOf(settings.familyCode) }
    var smsRecipients by remember(settings.smsRecipients) { mutableStateOf(settings.smsRecipients) }
    var autoPushOnRed by remember(settings.autoPushOnRed) { mutableStateOf(settings.autoPushOnRed) }
    var showSwitchRoleConfirm by remember { mutableStateOf(false) }

    val buildDraft: (AppRole) -> AppSettings = { role ->
        settings.copy(
            serverUrl = serverUrl,
            apiKey = apiKey,
            guardianName = guardianName,
            guardianPhone = guardianPhone,
            familyCode = familyCode,
            smsRecipients = smsRecipients,
            autoPushOnRed = autoPushOnRed,
            role = role,
        )
    }

    val targetRole = if (settings.role == AppRole.ELDER) AppRole.GUARDIAN else AppRole.ELDER

    if (showSwitchRoleConfirm) {
        ConfirmWarningModal(
            title = if (targetRole == AppRole.GUARDIAN) "Chuyển sang chế độ Người thân?" else "Chuyển sang chế độ Cha / Mẹ?",
            message = if (targetRole == AppRole.GUARDIAN) {
                "Giao diện sẽ chuyển sang màn hình lịch sử cảnh báo và cài đặt dành cho con cái."
            } else {
                "Giao diện sẽ chuyển về màn hình nút lớn đơn giản dành cho Cha / Mẹ."
            },
            confirmActionLabel = "Xác nhận chuyển",
            keepSafeLabel = "Giữ chế độ hiện tại",
            onKeepSafe = { showSwitchRoleConfirm = false },
            onConfirmAction = {
                showSwitchRoleConfirm = false
                onSaveSettings(buildDraft(targetRole))
            },
        )
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .padding(16.dp)
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (showFamilyCodeCard) {
            Card(
                colors = CardDefaults.cardColors(containerColor = SurfaceGray),
                border = BorderStroke(1.dp, BorderSlate),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Mã ghép nối gia đình: ${settings.familyCode}",
                        style = MaterialTheme.typography.titleMedium,
                        color = BrandPrimary,
                    )
                    Text(
                        text = "Nhập đúng mã 6 số này trên máy Cha / Mẹ để ghép nối cùng gia đình và nhận thông báo tức thì khi gặp tin nhắn ĐỎ.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = TextMuted,
                    )
                    OutlinedButton(
                        onClick = onRegenerateFamilyCode,
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) {
                        Text("Tạo mã mới")
                    }
                }
            }
        }

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
            modifier = Modifier.fillMaxWidth(),
        ) {
            StatusPill(
                text = when (serverOk) {
                    true -> "Kết nối máy chủ: OK"
                    false -> "Kết nối máy chủ: Lỗi"
                    null -> "Kết nối máy chủ: Chưa kiểm tra"
                },
                isOk = serverOk,
            )
            OutlinedButton(
                onClick = {
                    onTestConnection(buildDraft(settings.role))
                },
                modifier = Modifier.heightIn(min = 48.dp),
            ) {
                Text("Thử kết nối")
            }
        }

        OutlinedTextField(
            value = serverUrl,
            onValueChange = { serverUrl = it },
            label = { Text("Địa chỉ Backend (Server URL)") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )

        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            OutlinedButton(
                onClick = { serverUrl = "http://10.0.2.2:8000" },
                modifier = Modifier.heightIn(min = 48.dp),
            ) {
                Text("Máy ảo (10.0.2.2)")
            }
            OutlinedButton(
                onClick = { serverUrl = "http://127.0.0.1:8000" },
                modifier = Modifier.heightIn(min = 48.dp),
            ) {
                Text("USB adb (127.0.0.1)")
            }
        }

        OutlinedTextField(
            value = apiKey,
            onValueChange = { apiKey = it },
            label = { Text("API Key nội bộ (X-Api-Key)") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )

        OutlinedTextField(
            value = guardianName,
            onValueChange = { guardianName = it },
            label = {
                Text(
                    if (settings.role == AppRole.ELDER) {
                        "Tên người thân gọi nhanh"
                    } else {
                        "Tên thiết bị Người thân (vd: Con trai)"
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

        if (settings.role == AppRole.ELDER) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
                    Text(
                        text = "Tự động báo Người thân qua app khi gặp ĐỎ",
                        style = MaterialTheme.typography.bodyLarge,
                        color = TextPrimary,
                    )
                    Text(
                        text = "Gửi thông báo FCM miễn phí tới máy Người thân cùng mã gia đình (không tự trừ SMS).",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextMuted,
                    )
                }
                Switch(
                    checked = autoPushOnRed,
                    onCheckedChange = { autoPushOnRed = it },
                )
            }
        }

        OutlinedTextField(
            value = smsRecipients,
            onValueChange = { smsRecipients = it },
            label = { Text("SĐT nhận SMS cảnh báo (tối đa 3 số, cách nhau dấu phẩy)") },
            placeholder = { Text("Ví dụ: 0912345678, 0987654321") },
            modifier = Modifier.fillMaxWidth(),
        )
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(
                text = "Khi nhập số và Lưu, app sẽ đồng bộ lên máy chủ thay cho biến .env.",
                style = MaterialTheme.typography.bodySmall,
                color = TextMuted,
                modifier = Modifier.weight(1f),
            )
            if (settings.role == AppRole.ELDER && guardianPhone.isNotBlank()) {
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
                    Text("Lấy từ SĐT gọi nhanh")
                }
            }
        }

        Button(
            onClick = { onSaveSettings(buildDraft(settings.role)) },
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 54.dp),
            shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.buttonColors(containerColor = BrandPrimary, contentColor = Color.White),
        ) {
            Text("Lưu cài đặt", style = MaterialTheme.typography.titleMedium)
        }

        OutlinedButton(
            onClick = { showSwitchRoleConfirm = true },
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 52.dp),
            shape = RoundedCornerShape(14.dp),
        ) {
            Icon(Icons.Rounded.SwapHoriz, contentDescription = null)
            Spacer(Modifier.width(8.dp))
            Text(
                text = if (settings.role == AppRole.ELDER) {
                    "Chuyển sang chế độ Người thân"
                } else {
                    "Chuyển sang chế độ Cha / Mẹ"
                },
                style = MaterialTheme.typography.labelLarge,
            )
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun GuardianPreview() {
    AntiScamTheme {
        GuardianHomeScreen(
            settings = AppSettings(role = AppRole.GUARDIAN, familyCode = "482910"),
            serverOk = true,
            history = listOf(
                AlertHistoryItem(
                    requestId = "1",
                    createdAtMs = System.currentTimeMillis(),
                    level = RiskLevel.RED,
                    headline = "Nguy hiểm – đừng làm theo",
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
            onPickImage = {},
            onTakePhoto = {},
            onStartVoiceInput = {},
            onClearImage = {},
            onAnalyze = {},
            onMarkResolved = {},
            onToggleBlockLocal = {},
            onSaveSettings = {},
            onRegenerateFamilyCode = {},
            onTestConnection = {},
        )
    }
}
