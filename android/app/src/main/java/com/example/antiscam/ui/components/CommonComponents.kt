package com.example.antiscam.ui.components

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Dangerous
import androidx.compose.material.icons.rounded.Phone
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.antiscam.model.RiskLevel
import com.example.antiscam.ui.theme.BorderSlate
import com.example.antiscam.ui.theme.BrandPrimary
import com.example.antiscam.ui.theme.BrandPrimaryContainer
import com.example.antiscam.ui.theme.OnBrandPrimaryContainer
import com.example.antiscam.ui.theme.RiskGreenBg
import com.example.antiscam.ui.theme.RiskGreenBorder
import com.example.antiscam.ui.theme.RiskGreenText
import com.example.antiscam.ui.theme.RiskRedBg
import com.example.antiscam.ui.theme.RiskRedBorder
import com.example.antiscam.ui.theme.RiskRedText
import com.example.antiscam.ui.theme.RiskYellowBg
import com.example.antiscam.ui.theme.RiskYellowBorder
import com.example.antiscam.ui.theme.RiskYellowText
import com.example.antiscam.ui.theme.SurfaceGray
import com.example.antiscam.ui.theme.SurfaceSubtle
import com.example.antiscam.ui.theme.TextMuted
import com.example.antiscam.ui.theme.TextPrimary

data class RiskStyle(
    val bg: Color,
    val border: Color,
    val text: Color,
    val label: String,
    val icon: ImageVector,
)

fun riskStyleFor(level: RiskLevel): RiskStyle = when (level) {
    RiskLevel.RED -> RiskStyle(RiskRedBg, RiskRedBorder, RiskRedText, "NGUY HIỂM", Icons.Rounded.Dangerous)
    RiskLevel.YELLOW -> RiskStyle(RiskYellowBg, RiskYellowBorder, RiskYellowText, "ĐÁNG NGỜ", Icons.Rounded.Warning)
    RiskLevel.GREEN -> RiskStyle(RiskGreenBg, RiskGreenBorder, RiskGreenText, "CHƯA THẤY DẤU HIỆU", Icons.Rounded.CheckCircle)
}

@Composable
fun StatusPill(
    text: String,
    isOk: Boolean?,
    modifier: Modifier = Modifier,
) {
    val (bg, border, fg) = when (isOk) {
        true -> Triple(RiskGreenBg, RiskGreenBorder, RiskGreenText)
        false -> Triple(RiskRedBg, RiskRedBorder, RiskRedText)
        null -> Triple(SurfaceGray, BorderSlate, TextMuted)
    }
    Surface(
        modifier = modifier,
        color = bg,
        shape = RoundedCornerShape(10.dp),
        border = BorderStroke(1.dp, border),
    ) {
        Text(
            text = text,
            color = fg,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
        )
    }
}

@Composable
fun ConfirmWarningModal(
    title: String,
    message: String,
    confirmActionLabel: String,
    keepSafeLabel: String = "Giữ nguyên (Khuyên dùng)",
    onKeepSafe: () -> Unit,
    onConfirmAction: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onKeepSafe,
        containerColor = Color.White,
        title = {
            Text(
                text = title,
                style = MaterialTheme.typography.titleLarge,
                color = TextPrimary,
            )
        },
        text = {
            Text(
                text = message,
                style = MaterialTheme.typography.bodyLarge,
                color = TextMuted,
            )
        },
        confirmButton = {
            // Đặt nút an toàn làm nút chính nổi bật để người lớn tuổi không bấm nhầm.
            Button(
                onClick = onKeepSafe,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 52.dp),
                colors = ButtonDefaults.buttonColors(containerColor = BrandPrimary, contentColor = Color.White),
                shape = RoundedCornerShape(12.dp),
            ) {
                Text(text = keepSafeLabel, style = MaterialTheme.typography.labelLarge)
            }
        },
        dismissButton = {
            TextButton(
                onClick = onConfirmAction,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            ) {
                Text(
                    text = confirmActionLabel,
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextMuted,
                )
            }
        },
    )
}

@Composable
fun AnalysisSkeletonCard(modifier: Modifier = Modifier) {
    Card(
        modifier = modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = SurfaceGray),
        border = BorderStroke(1.dp, BorderSlate),
        shape = RoundedCornerShape(16.dp),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(
                text = "Đang kiểm tra dấu hiệu lừa đảo...",
                style = MaterialTheme.typography.titleMedium,
                color = BrandPrimary,
            )
            Box(
                modifier = Modifier
                    .fillMaxWidth(0.75f)
                    .height(20.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .background(SurfaceSubtle),
            )
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(18.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .background(SurfaceSubtle),
            )
            Box(
                modifier = Modifier
                    .fillMaxWidth(0.88f)
                    .height(18.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .background(SurfaceSubtle),
            )
        }
    }
}

@Composable
fun CallGuardianButton(
    guardianName: String,
    guardianPhone: String,
    context: Context,
    onMissingPhone: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Button(
        onClick = {
            val clean = guardianPhone.trim()
            if (clean.isEmpty()) {
                onMissingPhone()
            } else {
                dialNumber(context, clean)
            }
        },
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = 58.dp),
        shape = RoundedCornerShape(14.dp),
        colors = ButtonDefaults.buttonColors(containerColor = BrandPrimary, contentColor = Color.White),
    ) {
        Icon(imageVector = Icons.Rounded.Phone, contentDescription = null, modifier = Modifier.size(22.dp))
        Spacer(modifier = Modifier.width(10.dp))
        Text(
            text = "Gọi ngay cho ${guardianName.ifBlank { "Người thân" }}",
            style = MaterialTheme.typography.titleMedium,
        )
    }
}

fun dialNumber(context: Context, phone: String) {
    val clean = phone.trim()
    if (clean.isEmpty()) {
        Toast.makeText(context, "Chưa có số điện thoại người thân.", Toast.LENGTH_SHORT).show()
        return
    }
    val intent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$clean")).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    runCatching { context.startActivity(intent) }
        .onFailure { Toast.makeText(context, "Không mở được trình gọi điện.", Toast.LENGTH_SHORT).show() }
}

@Composable
fun RoleHighlightBanner(text: String, modifier: Modifier = Modifier) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        color = BrandPrimaryContainer,
        shape = RoundedCornerShape(12.dp),
    ) {
        Text(
            text = text,
            color = OnBrandPrimaryContainer,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.Medium,
            modifier = Modifier.padding(14.dp),
        )
    }
}
