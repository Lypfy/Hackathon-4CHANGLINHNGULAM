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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.BubbleChart
import androidx.compose.material.icons.rounded.ChatBubbleOutline
import androidx.compose.material.icons.rounded.ImageSearch
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.example.antiscam.model.AppSettings
import com.example.antiscam.ui.components.CallGuardianButton
import com.example.antiscam.ui.components.ConfirmWarningModal
import com.example.antiscam.ui.components.StatusPill
import com.example.antiscam.ui.theme.AntiScamTheme
import com.example.antiscam.ui.theme.BgWhite
import com.example.antiscam.ui.theme.BorderSlate
import com.example.antiscam.ui.theme.BrandPrimary
import com.example.antiscam.ui.theme.BrandPrimaryContainer
import com.example.antiscam.ui.theme.OnBrandPrimaryContainer
import com.example.antiscam.ui.theme.SurfaceGray
import com.example.antiscam.ui.theme.TextMuted
import com.example.antiscam.ui.theme.TextPrimary

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun ElderHomeScreen(
    settings: AppSettings,
    serverOk: Boolean?,
    bubbleRunning: Boolean,
    onToggleBubble: (enable: Boolean) -> Unit,
    onOpenCheckImage: () -> Unit,
    onOpenCheckText: () -> Unit,
    onStartVoiceCheck: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    val context = LocalContext.current
    var pendingConfirm by remember { mutableStateOf<ElderConfirmAction?>(null) }

    pendingConfirm?.let { action ->
        when (action) {
            ElderConfirmAction.TURN_OFF_BUBBLE -> ConfirmWarningModal(
                title = "Tắt bong bóng bảo vệ?",
                message = "Nếu tắt, nút tròn chụp và kiểm tra nhanh trên Zalo sẽ không còn hiện trên màn hình.",
                confirmActionLabel = "Vẫn tắt bong bóng",
                onKeepSafe = { pendingConfirm = null },
                onConfirmAction = {
                    pendingConfirm = null
                    onToggleBubble(false)
                },
            )

            ElderConfirmAction.OPEN_SETTINGS -> ConfirmWarningModal(
                title = "Mở phần Cài đặt?",
                message = "Phần này dành để chỉnh địa chỉ máy chủ, số điện thoại người thân hoặc đổi chế độ sử dụng.",
                confirmActionLabel = "Mở Cài đặt",
                keepSafeLabel = "Ở lại trang chính",
                onKeepSafe = { pendingConfirm = null },
                onConfirmAction = {
                    pendingConfirm = null
                    onOpenSettings()
                },
            )
        }
    }

    Scaffold(
        containerColor = BgWhite,
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = "AntiScam",
                        style = MaterialTheme.typography.titleLarge,
                        color = TextPrimary,
                    )
                },
                actions = {
                    OutlinedButton(
                        onClick = { pendingConfirm = ElderConfirmAction.OPEN_SETTINGS },
                        modifier = Modifier
                            .padding(end = 12.dp)
                            .heightIn(min = 48.dp),
                        shape = RoundedCornerShape(10.dp),
                    ) {
                        Icon(imageVector = Icons.Rounded.Settings, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(text = "Cài đặt", style = MaterialTheme.typography.bodyMedium)
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = BgWhite),
            )
        },
        bottomBar = {
            Surface(color = BgWhite, shadowElevation = 6.dp) {
                CallGuardianButton(
                    guardianName = settings.guardianName,
                    guardianPhone = settings.guardianPhone,
                    context = context,
                    onMissingPhone = { pendingConfirm = ElderConfirmAction.OPEN_SETTINGS },
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                )
            }
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(horizontal = 16.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                StatusPill(
                    text = when (serverOk) {
                        true -> "Máy chủ: Sẵn sàng"
                        false -> "Máy chủ: Chưa kết nối"
                        null -> "Máy chủ: Đang kiểm tra"
                    },
                    isOk = serverOk,
                )
                StatusPill(
                    text = if (bubbleRunning) "Bong bóng: Đang bật" else "Bong bóng: Đang tắt",
                    isOk = if (bubbleRunning) true else null,
                )
            }

            ActionTileCard(
                title = if (bubbleRunning) "Đang bật Bong bóng bảo vệ" else "Bật Bong bóng bảo vệ",
                subtitle = if (bubbleRunning) {
                    "Chạm nút tròn nổi khi đang xem Zalo để chụp và kiểm tra ngay."
                } else {
                    "Hiện nút tròn nhỏ trên màn hình để kiểm tra tin nhắn và ảnh Zalo 1 chạm."
                },
                icon = Icons.Rounded.BubbleChart,
                highlighted = bubbleRunning,
                onClick = {
                    if (bubbleRunning) {
                        pendingConfirm = ElderConfirmAction.TURN_OFF_BUBBLE
                    } else {
                        onToggleBubble(true)
                    }
                },
            )

            ActionTileCard(
                title = "Kiểm tra ảnh / Mã QR",
                subtitle = "Chọn ảnh biên lai chuyển khoản, tin nhắn chụp màn hình hoặc mã QR.",
                icon = Icons.Rounded.ImageSearch,
                highlighted = false,
                onClick = onOpenCheckImage,
            )

            ActionTileCard(
                title = "Kiểm tra tin nhắn / Đường link",
                subtitle = "Dán đoạn tin nhắn hoặc đường link lạ nhận được để kiểm tra.",
                icon = Icons.Rounded.ChatBubbleOutline,
                highlighted = false,
                onClick = onOpenCheckText,
            )

            ActionTileCard(
                title = "Kể lại cuộc gọi lạ (Micro)",
                subtitle = "Nói lại nội dung người lạ vừa gọi điện để kiểm tra kịch bản lừa đảo.",
                icon = Icons.Rounded.Mic,
                highlighted = false,
                onClick = onStartVoiceCheck,
            )

            Spacer(modifier = Modifier.heightIn(min = 12.dp))
        }
    }
}

private enum class ElderConfirmAction {
    TURN_OFF_BUBBLE,
    OPEN_SETTINGS,
}

@Composable
private fun ActionTileCard(
    title: String,
    subtitle: String,
    icon: ImageVector,
    highlighted: Boolean,
    onClick: () -> Unit,
) {
    Card(
        onClick = onClick,
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 84.dp),
        colors = CardDefaults.cardColors(containerColor = if (highlighted) BrandPrimaryContainer else SurfaceGray),
        border = BorderStroke(if (highlighted) 2.dp else 1.dp, if (highlighted) BrandPrimary else BorderSlate),
        shape = RoundedCornerShape(16.dp),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(18.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Surface(
                color = if (highlighted) BrandPrimary else Color.White,
                shape = RoundedCornerShape(12.dp),
                border = BorderStroke(1.dp, if (highlighted) BrandPrimary else BorderSlate),
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = if (highlighted) Color.White else BrandPrimary,
                    modifier = Modifier
                        .padding(12.dp)
                        .size(28.dp),
                )
            }
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleMedium,
                    color = if (highlighted) OnBrandPrimaryContainer else TextPrimary,
                )
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextMuted,
                )
            }
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun ElderHomePreview() {
    AntiScamTheme {
        ElderHomeScreen(
            settings = AppSettings(guardianName = "Con trai", guardianPhone = "0901234567"),
            serverOk = true,
            bubbleRunning = true,
            onToggleBubble = {},
            onOpenCheckImage = {},
            onOpenCheckText = {},
            onStartVoiceCheck = {},
            onOpenSettings = {},
        )
    }
}
