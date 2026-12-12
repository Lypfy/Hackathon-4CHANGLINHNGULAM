package com.example.antiscam.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Sms
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.example.antiscam.model.AnalysisReason
import com.example.antiscam.model.AnalysisResult
import com.example.antiscam.model.AppSettings
import com.example.antiscam.model.RiskLevel
import com.example.antiscam.model.ScenarioInfo
import com.example.antiscam.model.SmsAlertResult
import com.example.antiscam.ui.components.CallGuardianButton
import com.example.antiscam.ui.components.ConfirmWarningModal
import com.example.antiscam.ui.components.riskStyleFor
import com.example.antiscam.ui.theme.AntiScamTheme
import com.example.antiscam.ui.theme.LocalRiskPalette
import java.text.NumberFormat
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ResultScreen(
    result: AnalysisResult,
    settings: AppSettings,
    smsAlertResult: SmsAlertResult?,
    smsError: String?,
    isSendingSms: Boolean,
    onSpeak: (String) -> Unit,
    onSendAlertSms: () -> Unit,
    onOpenSettings: () -> Unit,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val style = riskStyleFor(result.level)
    val riskPalette = LocalRiskPalette.current
    var showMoreDetails by remember { mutableStateOf(false) }
    var showSmsConfirm by remember { mutableStateOf(false) }

    LaunchedEffect(result.requestId) {
        if (settings.autoSpeakOnRed && result.level == RiskLevel.RED && result.speechText.isNotBlank()) {
            onSpeak(result.speechText)
        }
    }

    if (showSmsConfirm) {
        ConfirmWarningModal(
            title = "Gửi tin nhắn báo người thân?",
            message = "Hệ thống sẽ gửi tin nhắn SMS tóm tắt cảnh báo (${style.label}) tới số người thân đã cấu hình trên máy chủ.",
            confirmActionLabel = "Gửi SMS ngay",
            keepSafeLabel = "Để tôi tự gọi",
            onKeepSafe = { showSmsConfirm = false },
            onConfirmAction = {
                showSmsConfirm = false
                onSendAlertSms()
            },
        )
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            TopAppBar(
                title = { Text("Kết quả kiểm tra", style = MaterialTheme.typography.titleLarge) },
                navigationIcon = {
                    IconButton(onClick = onBack, modifier = Modifier.size(48.dp)) {
                        Icon(imageVector = Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Quay lại")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background,
                    titleContentColor = MaterialTheme.colorScheme.onBackground,
                    navigationIconContentColor = MaterialTheme.colorScheme.onBackground,
                ),
            )
        },
        bottomBar = {
            Surface(color = MaterialTheme.colorScheme.background, shadowElevation = 6.dp) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    CallGuardianButton(
                        guardianName = settings.guardianName,
                        guardianPhone = settings.guardianPhone,
                        context = context,
                        onMissingPhone = onOpenSettings,
                    )
                    OutlinedButton(
                        onClick = { showSmsConfirm = true },
                        enabled = !isSendingSms,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 52.dp),
                        shape = RoundedCornerShape(14.dp),
                    ) {
                        Icon(imageVector = Icons.Rounded.Sms, contentDescription = null, modifier = Modifier.size(20.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = if (isSendingSms) "Đang thông báo người thân..." else "Thông báo cho người thân",
                            style = MaterialTheme.typography.labelLarge,
                        )
                    }
                }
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
            Card(
                colors = CardDefaults.cardColors(containerColor = style.bg),
                border = BorderStroke(2.dp, style.border),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Icon(
                            imageVector = style.icon,
                            contentDescription = null,
                            tint = style.text,
                            modifier = Modifier.size(32.dp),
                        )
                        Text(
                            text = style.label,
                            style = MaterialTheme.typography.titleMedium,
                            color = style.text,
                            fontWeight = FontWeight.Bold,
                        )
                    }

                    Text(
                        text = result.headline,
                        style = MaterialTheme.typography.titleLarge,
                        color = style.text,
                    )

                    result.scenario?.let {
                        Text(
                            text = "Kịch bản nghi ngờ: ${it.name}",
                            style = MaterialTheme.typography.bodyMedium,
                            color = style.text,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }

                    OutlinedButton(
                        onClick = { onSpeak(result.speechText.ifBlank { result.headline }) },
                        modifier = Modifier.heightIn(min = 48.dp),
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, style.border),
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.VolumeUp,
                            contentDescription = null,
                            tint = style.text,
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Nghe đọc lại", color = style.text, style = MaterialTheme.typography.labelLarge)
                    }
                }
            }

            if (result.advice.isNotEmpty()) {
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            text = "Việc nên làm ngay",
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        result.advice.forEach { step ->
                            Text(
                                text = "• $step",
                                style = MaterialTheme.typography.bodyLarge,
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.onSurface,
                            )
                        }
                    }
                }
            }

            val topReasons = result.reasons.take(3)
            val extraReasons = result.reasons.drop(3)
            if (topReasons.isNotEmpty()) {
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.background),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(
                            text = "Dấu hiệu nhận thấy",
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.onBackground,
                        )
                        topReasons.forEach { reason ->
                            val line = if (!reason.evidence.isNullOrBlank()) {
                                "${reason.message} (${reason.evidence})"
                            } else {
                                reason.message
                            }
                            Text(
                                text = "• $line",
                                style = MaterialTheme.typography.bodyLarge,
                                color = MaterialTheme.colorScheme.onBackground,
                            )
                        }

                        if (extraReasons.isNotEmpty() || result.qr?.found == true || result.citations.isNotEmpty()) {
                            TextButton(
                                onClick = { showMoreDetails = !showMoreDetails },
                                modifier = Modifier.heightIn(min = 48.dp),
                            ) {
                                Text(
                                    text = if (showMoreDetails) "Thu gọn chi tiết" else "Xem chi tiết thêm",
                                    style = MaterialTheme.typography.labelLarge,
                                    color = MaterialTheme.colorScheme.primary,
                                )
                                Icon(
                                    imageVector = if (showMoreDetails) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.primary,
                                )
                            }
                        }

                        if (showMoreDetails) {
                            extraReasons.forEach { reason ->
                                Text(
                                    text = "• ${reason.message}",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            result.qr?.takeIf { it.found }?.let { qr ->
                                val amountText = qr.amount?.let {
                                    NumberFormat.getNumberInstance(Locale.forLanguageTag("vi-VN")).format(it) + " đ"
                                } ?: "Không ghi sẵn"
                                Text(
                                    text = "Thông tin QR: Ngân hàng ${qr.bank ?: "Chưa rõ"} · STK ${qr.account ?: "Chưa rõ"} · Số tiền $amountText",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            result.citations.forEach { cite ->
                                Text(
                                    text = "Nguồn tham khảo: ${cite.title} (${cite.source})",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                }
            }

            if (smsAlertResult != null || !smsError.isNullOrBlank()) {
                val sentOk = smsAlertResult?.status in setOf("auto_push_sent", "waiting_ack", "push_delivered", "pending", "sent", "delivered")
                val cardBg = when (smsAlertResult?.status) {
                    "waiting_ack" -> riskPalette.yellowBg
                    else -> if (sentOk) riskPalette.greenBg else riskPalette.yellowBg
                }
                val cardBorder = when (smsAlertResult?.status) {
                    "waiting_ack" -> riskPalette.yellowBorder
                    else -> if (sentOk) riskPalette.greenBorder else riskPalette.yellowBorder
                }
                val cardText = when (smsAlertResult?.status) {
                    "waiting_ack" -> riskPalette.yellowText
                    else -> if (sentOk) riskPalette.greenText else riskPalette.yellowText
                }
                Card(
                    colors = CardDefaults.cardColors(containerColor = cardBg),
                    border = BorderStroke(1.dp, cardBorder),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        val msg = when {
                            smsError != null -> smsError
                            smsAlertResult?.status == "auto_push_sent" ->
                                "Đã tự động gửi cảnh báo khẩn qua app tới máy Người thân (FCM miễn phí)."
                            smsAlertResult?.status == "waiting_ack" ->
                                "Đã gửi thông báo tới app người thân. Đang chờ xác nhận trong 30 giây (nếu mất mạng sẽ tự gửi SMS)..."
                            smsAlertResult?.status == "push_delivered" ->
                                "Người thân đã nhận được cảnh báo trên app AntiScam."
                            smsAlertResult?.status in setOf("sent", "delivered") ->
                                "Đã gửi tin nhắn SMS báo cho ${smsAlertResult?.recipients ?: 1} người thân."
                            smsAlertResult?.status == "pending" ->
                                "Đã tiếp nhận yêu cầu gửi SMS cho người thân."
                            smsAlertResult?.status == "duplicate" ->
                                "Cảnh báo này vừa được gửi trước đó."
                            smsAlertResult?.status == "rate_limited" ->
                                "Đã đạt giới hạn gửi SMS. Hãy gọi trực tiếp cho người thân."
                            else -> "Chưa gửi được SMS tự động."
                        }
                        Text(
                            text = msg,
                            style = MaterialTheme.typography.bodyLarge,
                            color = cardText,
                        )
                        if (!sentOk) {
                            OutlinedButton(
                                onClick = { copyAlertSummary(context, result) },
                                modifier = Modifier.heightIn(min = 48.dp),
                            ) {
                                Icon(imageVector = Icons.Rounded.ContentCopy, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Sao chép cảnh báo để gửi Zalo")
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.heightIn(min = 12.dp))
        }
    }
}

private fun copyAlertSummary(context: Context, result: AnalysisResult) {
    val summary = buildString {
        appendLine("[AntiScam - ${result.level.name}] ${result.headline}")
        result.scenario?.let { appendLine("Kịch bản: ${it.name}") }
        result.advice.firstOrNull()?.let { appendLine("Khuyến nghị: $it") }
    }.trim()
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    clipboard.setPrimaryClip(ClipData.newPlainText("AntiScam Alert", summary))
    Toast.makeText(context, "Đã sao chép cảnh báo.", Toast.LENGTH_SHORT).show()
}

@Preview(showBackground = true)
@Composable
private fun ResultPreview() {
    AntiScamTheme {
        ResultScreen(
            result = AnalysisResult(
                requestId = "demo-1",
                level = RiskLevel.RED,
                headline = "Nguy hiểm – đừng làm theo",
                reasons = listOf(
                    AnalysisReason("TEXT_RULE_1", "critical", "Có nhắc tới mã OTP hoặc mật khẩu."),
                    AnalysisReason("AI_HIGH_RISK", "info", "Có dấu hiệu giả mạo công an yêu cầu xác minh khẩn."),
                ),
                advice = listOf("Dừng thao tác ngay. Gọi điện cho người thân để xác minh."),
                scenario = ScenarioInfo("SC01", "Giả mạo cơ quan chức năng"),
                speechText = "Nguy hiểm, đừng làm theo. Hãy gọi cho người thân.",
            ),
            settings = AppSettings(guardianName = "Con trai", guardianPhone = "0901234567"),
            smsAlertResult = null,
            smsError = null,
            isSendingSms = false,
            onSpeak = {},
            onSendAlertSms = {},
            onOpenSettings = {},
            onBack = {},
        )
    }
}
