package com.example.antiscam.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.FamilyRestroom
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.example.antiscam.model.AppRole
import com.example.antiscam.ui.theme.AntiScamTheme
import com.example.antiscam.ui.theme.BgWhite
import com.example.antiscam.ui.theme.BorderSlate
import com.example.antiscam.ui.theme.BrandPrimary
import com.example.antiscam.ui.theme.SurfaceGray
import com.example.antiscam.ui.theme.TextMuted
import com.example.antiscam.ui.theme.TextPrimary

@Composable
fun OnboardingScreen(
    initialServerUrl: String,
    initialGuardianName: String,
    initialGuardianPhone: String,
    initialFamilyCode: String,
    onFinish: (role: AppRole, serverUrl: String, guardianName: String, guardianPhone: String, familyCode: String) -> Unit,
) {
    var selectedRole by remember { mutableStateOf<AppRole?>(null) }
    var serverUrl by remember { mutableStateOf(initialServerUrl) }
    var guardianName by remember { mutableStateOf(initialGuardianName) }
    var guardianPhone by remember { mutableStateOf(initialGuardianPhone) }
    var joinCode by remember { mutableStateOf("") }

    Scaffold(containerColor = BgWhite) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(20.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(
                text = "Chào mừng đến với AntiScam",
                style = MaterialTheme.typography.headlineSmall,
                color = TextPrimary,
            )
            Text(
                text = "Chọn vai trò phù hợp cho chiếc điện thoại này. Bạn có thể đổi lại sau trong Cài đặt.",
                style = MaterialTheme.typography.bodyLarge,
                color = TextMuted,
            )

            RoleOptionCard(
                title = "Tôi là Cha / Mẹ",
                subtitle = "Chữ to, dễ dùng. Bật bong bóng kiểm tra nhanh tin nhắn, ảnh chuyển khoản và mã QR.",
                selected = selectedRole == AppRole.ELDER,
                icon = Icons.Rounded.Shield,
                onClick = { selectedRole = AppRole.ELDER },
            )

            RoleOptionCard(
                title = "Tôi là Người thân / Con cái",
                subtitle = "Xem lịch sử cảnh báo, nhận thông báo tức thì và quản lý số điện thoại nhận SMS.",
                selected = selectedRole == AppRole.GUARDIAN,
                icon = Icons.Rounded.FamilyRestroom,
                onClick = { selectedRole = AppRole.GUARDIAN },
            )

            if (selectedRole != null) {
                OutlinedTextField(
                    value = serverUrl,
                    onValueChange = { serverUrl = it },
                    label = { Text("Địa chỉ Backend (link trycloudflare.com hoặc 10.0.2.2)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            if (selectedRole == AppRole.ELDER) {
                OutlinedTextField(
                    value = guardianName,
                    onValueChange = { guardianName = it },
                    label = { Text("Tên người thân gọi nhanh (vd: Con trai)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = guardianPhone,
                    onValueChange = { guardianPhone = it },
                    label = { Text("Số điện thoại người thân (để gọi & nhận SMS)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = joinCode,
                    onValueChange = { joinCode = it },
                    label = { Text("Mã gia đình 6 số (nhập giống máy Người thân nếu có)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            } else if (selectedRole == AppRole.GUARDIAN) {
                Card(
                    colors = CardDefaults.cardColors(containerColor = SurfaceGray),
                    border = BorderStroke(1.dp, BorderSlate),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(
                            text = "Mã gia đình của bạn: $initialFamilyCode",
                            style = MaterialTheme.typography.titleMedium,
                            color = BrandPrimary,
                        )
                        Text(
                            text = "Đọc mã 6 số này để nhập trên máy của Cha/Mẹ khi cần ghép nối cùng nhóm.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = TextMuted,
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            Button(
                onClick = {
                    val role = selectedRole ?: AppRole.ELDER
                    val finalCode = if (role == AppRole.ELDER && joinCode.isNotBlank()) joinCode.trim() else initialFamilyCode
                    onFinish(role, serverUrl, guardianName, guardianPhone, finalCode)
                },
                enabled = selectedRole != null,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 56.dp),
                shape = RoundedCornerShape(14.dp),
                colors = ButtonDefaults.buttonColors(containerColor = BrandPrimary, contentColor = Color.White),
            ) {
                Text(text = "Bắt đầu sử dụng", style = MaterialTheme.typography.titleMedium)
            }

            if (selectedRole == null) {
                OutlinedButton(
                    onClick = { onFinish(AppRole.ELDER, serverUrl, guardianName, guardianPhone, initialFamilyCode) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 52.dp),
                    shape = RoundedCornerShape(14.dp),
                ) {
                    Text(text = "Dùng thử nhanh (Chế độ Cha/Mẹ)", style = MaterialTheme.typography.labelLarge)
                }
            }
        }
    }
}

@Composable
private fun RoleOptionCard(
    title: String,
    subtitle: String,
    selected: Boolean,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    onClick: () -> Unit,
) {
    Card(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = if (selected) Color(0xFFDBEAFE) else SurfaceGray),
        border = BorderStroke(if (selected) 2.dp else 1.dp, if (selected) BrandPrimary else BorderSlate),
        shape = RoundedCornerShape(16.dp),
    ) {
        Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(imageVector = icon, contentDescription = null, tint = BrandPrimary)
            Text(text = title, style = MaterialTheme.typography.titleMedium, color = TextPrimary)
            Text(text = subtitle, style = MaterialTheme.typography.bodyMedium, color = TextMuted)
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun OnboardingPreview() {
    AntiScamTheme {
        OnboardingScreen("http://10.0.2.2:8000", "Con trai", "0901234567", "482910") { _, _, _, _, _ -> }
    }
}
