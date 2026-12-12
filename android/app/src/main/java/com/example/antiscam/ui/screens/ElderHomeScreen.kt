package com.example.antiscam.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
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
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.example.antiscam.model.AppSettings
import com.example.antiscam.ui.components.CallGuardianButton
import com.example.antiscam.ui.components.ConfirmWarningModal
import com.example.antiscam.ui.theme.AntiScamTheme

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ElderHomeScreen(
    settings: AppSettings,
    bubbleRunning: Boolean,
    onToggleBubble: (enable: Boolean) -> Unit,
    onOpenCheckImage: () -> Unit,
    onOpenCheckText: () -> Unit,
    onOpenCheckVoice: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    val context = LocalContext.current
    var confirmTurnOffBubble by remember { mutableStateOf(false) }

    if (confirmTurnOffBubble) {
        ConfirmWarningModal(
            title = "Tắt bong bóng bảo vệ?",
            message = "Nếu tắt, nút tròn chụp và kiểm tra nhanh trên Zalo sẽ không còn hiện trên màn hình.",
            confirmActionLabel = "Vẫn tắt bong bóng",
            onKeepSafe = { confirmTurnOffBubble = false },
            onConfirmAction = {
                confirmTurnOffBubble = false
                onToggleBubble(false)
            },
        )
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            Column {
                TopAppBar(
                    title = {
                        Text(
                            text = "Kiểm tra lừa đảo",
                            style = MaterialTheme.typography.titleLarge,
                            color = MaterialTheme.colorScheme.onBackground,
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
                        actionIconContentColor = MaterialTheme.colorScheme.onBackground,
                    ),
                )
                HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.5f))
            }
        },
        bottomBar = {
            Surface(color = MaterialTheme.colorScheme.background, shadowElevation = 6.dp) {
                CallGuardianButton(
                    guardianName = settings.guardianName,
                    guardianPhone = settings.guardianPhone,
                    context = context,
                    onMissingPhone = onOpenSettings,
                    modifier = Modifier
                        .navigationBarsPadding()
                        .padding(horizontal = 16.dp, vertical = 12.dp),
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
            Spacer(modifier = Modifier.heightIn(min = 2.dp))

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
                        confirmTurnOffBubble = true
                    } else {
                        onToggleBubble(true)
                    }
                },
            )

            ActionTileCard(
                title = "Kiểm tra ảnh & Mã QR",
                subtitle = "Mở máy ảnh chụp rõ nét hoặc chọn ảnh biên lai, tin nhắn, mã QR từ máy.",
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
                title = "Kể lại cuộc gọi lạ (Ghi âm)",
                subtitle = "Nói lại nội dung người lạ vừa gọi điện để kiểm tra kịch bản lừa đảo.",
                icon = Icons.Rounded.Mic,
                highlighted = false,
                onClick = onOpenCheckVoice,
            )

            Spacer(modifier = Modifier.heightIn(min = 12.dp))
        }
    }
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
        colors = CardDefaults.cardColors(
            containerColor = if (highlighted) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
        ),
        border = BorderStroke(
            width = if (highlighted) 2.dp else 1.dp,
            color = if (highlighted) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline,
        ),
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
                color = if (highlighted) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.background,
                shape = RoundedCornerShape(12.dp),
                border = BorderStroke(
                    1.dp,
                    if (highlighted) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline,
                ),
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = if (highlighted) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.primary,
                    modifier = Modifier
                        .padding(12.dp)
                        .size(28.dp),
                )
            }
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleMedium,
                    color = if (highlighted) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (highlighted) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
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
            bubbleRunning = true,
            onToggleBubble = {},
            onOpenCheckImage = {},
            onOpenCheckText = {},
            onOpenCheckVoice = {},
            onOpenSettings = {},
        )
    }
}
