package com.example.antiscam.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.FamilyRestroom
import androidx.compose.material.icons.rounded.ImageSearch
import androidx.compose.material.icons.rounded.Mic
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
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.antiscam.R
import com.example.antiscam.model.AppRole
import com.example.antiscam.model.DEFAULT_SERVER_URL
import com.example.antiscam.ui.theme.AntiScamTheme
import com.example.antiscam.ui.theme.BrandPrimary
import com.example.antiscam.ui.theme.BrandPrimaryContainer
import com.example.antiscam.ui.theme.BrandPrimaryDark
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun OnboardingScreen(
    initialServerUrl: String,
    initialGuardianName: String,
    initialGuardianPhone: String,
    initialFamilyCode: String,
    onIntroVisibilityChanged: (Boolean) -> Unit = {},
    onFinish: (role: AppRole, serverUrl: String, guardianName: String, guardianPhone: String, familyCode: String) -> Unit,
) {
    var page by remember { mutableIntStateOf(0) }
    var selectedRole by remember { mutableStateOf<AppRole?>(null) }
    var serverUrl by remember { mutableStateOf(initialServerUrl) }
    var guardianName by remember { mutableStateOf(initialGuardianName) }
    var guardianPhone by remember { mutableStateOf(initialGuardianPhone) }
    var joinCode by remember { mutableStateOf("") }

    LaunchedEffect(page) {
        onIntroVisibilityChanged(page == 0)
    }

    BackHandler(enabled = page == 1) {
        page = 0
    }

    AnimatedContent(
        targetState = page,
        transitionSpec = {
            if (targetState > initialState) {
                slideInHorizontally(tween(280)) { it } togetherWith
                    slideOutHorizontally(tween(280)) { -it }
            } else {
                slideInHorizontally(tween(280)) { -it } togetherWith
                    slideOutHorizontally(tween(280)) { it }
            }
        },
        label = "onboarding_pages",
    ) { currentPage ->
        if (currentPage == 0) {
            OnboardingWelcomePage(
                onProceedToSetup = { page = 1 },
            )
        } else {
            OnboardingSetupPage(
                selectedRole = selectedRole,
                serverUrl = serverUrl,
                guardianName = guardianName,
                guardianPhone = guardianPhone,
                joinCode = joinCode,
                initialFamilyCode = initialFamilyCode,
                onSelectRole = { selectedRole = it },
                onServerUrlChange = { serverUrl = it },
                onGuardianNameChange = { guardianName = it },
                onGuardianPhoneChange = { guardianPhone = it },
                onJoinCodeChange = { joinCode = it },
                onFinish = onFinish,
            )
        }
    }
}

@Composable
private fun OnboardingWelcomePage(
    onProceedToSetup: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var isAdvancing by remember { mutableStateOf(false) }
    val buttonScale by animateFloatAsState(
        targetValue = if (isAdvancing) 0.96f else 1f,
        animationSpec = tween(120),
        label = "setup_btn_scale",
    )
    val arrowOffset by animateDpAsState(
        targetValue = if (isAdvancing) 8.dp else 0.dp,
        animationSpec = tween(140),
        label = "setup_arrow_offset",
    )

    val introDescription = remember {
        buildAnnotatedString {
            append("Ứng dụng bảo vệ gia đình trước rủi ro trên mạng, hỗ trợ nhận diện sớm ")
            withStyle(SpanStyle(fontStyle = FontStyle.Italic, fontWeight = FontWeight.Medium)) {
                append("tin nhắn giả mạo")
            }
            append(", ")
            withStyle(SpanStyle(fontStyle = FontStyle.Italic, fontWeight = FontWeight.Medium)) {
                append("đường link độc hại")
            }
            append(" và ")
            withStyle(SpanStyle(fontStyle = FontStyle.Italic, fontWeight = FontWeight.Medium)) {
                append("cuộc gọi lừa đảo")
            }
            append(".")
        }
    }

    val featureOne = remember {
        buildAnnotatedString {
            append("Kiểm tra nhanh ")
            withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append("ảnh chụp màn hình") }
            append(", ")
            withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append("mã QR") }
            append(" và ")
            withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append("nội dung đáng ngờ") }
            append(" chỉ với một chạm.")
        }
    }
    val featureTwo = remember {
        buildAnnotatedString {
            append("Kể lại lời người lạ để ")
            withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append("phân tích kịch bản cuộc gọi") }
            append(" ngay lập tức.")
        }
    }
    val featureThree = remember {
        buildAnnotatedString {
            append("Tự động ")
            withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append("đọc to cảnh báo") }
            append(" và ")
            withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append("báo người thân") }
            append(" kịp thời khi gặp nguy hiểm.")
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(BrandPrimary, BrandPrimaryDark),
                ),
            ),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .padding(horizontal = 24.dp, vertical = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState()),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(136.dp)
                        .background(Color.White.copy(alpha = 0.12f), CircleShape),
                ) {
                    Image(
                        painter = painterResource(id = R.drawable.antiscam_logo),
                        contentDescription = "Logo AntiScam",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.size(104.dp),
                    )
                }

                Spacer(modifier = Modifier.height(20.dp))

                Text(
                    text = "AntiScam",
                    style = MaterialTheme.typography.headlineMedium,
                    fontWeight = FontWeight.Bold,
                    color = Color.White,
                    textAlign = TextAlign.Center,
                )

                Spacer(modifier = Modifier.height(10.dp))

                Text(
                    text = introDescription,
                    style = MaterialTheme.typography.bodyLarge,
                    color = BrandPrimaryContainer,
                    textAlign = TextAlign.Center,
                )

                Spacer(modifier = Modifier.height(24.dp))

                Surface(
                    color = Color.White.copy(alpha = 0.11f),
                    border = BorderStroke(1.dp, Color.White.copy(alpha = 0.2f)),
                    shape = RoundedCornerShape(18.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        IntroFeatureRow(icon = Icons.Rounded.ImageSearch, text = featureOne)
                        IntroFeatureRow(icon = Icons.Rounded.Mic, text = featureTwo)
                        IntroFeatureRow(icon = Icons.Rounded.FamilyRestroom, text = featureThree)
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            Button(
                onClick = {
                    if (!isAdvancing) {
                        isAdvancing = true
                        scope.launch {
                            delay(130)
                            onProceedToSetup()
                            isAdvancing = false
                        }
                    }
                },
                shape = RoundedCornerShape(16.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = Color.White,
                    contentColor = BrandPrimary,
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 58.dp)
                    .graphicsLayer {
                        scaleX = buttonScale
                        scaleY = buttonScale
                    },
            ) {
                Text(
                    text = "Thiết lập",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(modifier = Modifier.width(8.dp))
                Icon(
                    imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                    contentDescription = null,
                    modifier = Modifier
                        .size(22.dp)
                        .offset(x = arrowOffset),
                )
            }
        }
    }
}

@Composable
private fun IntroFeatureRow(
    icon: ImageVector,
    text: AnnotatedString,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .size(36.dp)
                .background(Color.White.copy(alpha = 0.16f), RoundedCornerShape(10.dp)),
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = Color.White,
                modifier = Modifier.size(20.dp),
            )
        }
        Text(
            text = text,
            style = MaterialTheme.typography.bodyMedium,
            color = Color.White,
            modifier = Modifier.weight(1f),
        )
    }
}

@Composable
private fun OnboardingSetupPage(
    selectedRole: AppRole?,
    serverUrl: String,
    guardianName: String,
    guardianPhone: String,
    joinCode: String,
    initialFamilyCode: String,
    onSelectRole: (AppRole) -> Unit,
    onServerUrlChange: (String) -> Unit,
    onGuardianNameChange: (String) -> Unit,
    onGuardianPhoneChange: (String) -> Unit,
    onJoinCodeChange: (String) -> Unit,
    onFinish: (role: AppRole, serverUrl: String, guardianName: String, guardianPhone: String, familyCode: String) -> Unit,
) {
    Scaffold(containerColor = MaterialTheme.colorScheme.background) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .imePadding()
                .padding(20.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(
                text = "Thiết lập",
                style = MaterialTheme.typography.headlineSmall,
                color = MaterialTheme.colorScheme.onBackground,
            )
            Text(
                text = buildAnnotatedString {
                    append("Chọn vai trò của bạn và thiết lập các thông tin cơ bản.\n")
                    withStyle(
                        SpanStyle(
                            fontSize = 13.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.85f),
                        ),
                    ) {
                        append("(Có thể thay đổi sau trong phần Cài đặt)")
                    }
                },
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            RoleOptionCard(
                title = "Tôi là Cha / Mẹ",
                subtitle = "Chữ to, dễ dùng. Bật bong bóng kiểm tra nhanh tin nhắn, ảnh chuyển khoản và mã QR.",
                selected = selectedRole == AppRole.ELDER,
                icon = Icons.Rounded.Shield,
                onClick = { onSelectRole(AppRole.ELDER) },
            )

            RoleOptionCard(
                title = "Tôi là Người thân",
                subtitle = "Xem lịch sử cảnh báo, nhận thông báo tức thì và quản lý số điện thoại nhận SMS.",
                selected = selectedRole == AppRole.GUARDIAN,
                icon = Icons.Rounded.FamilyRestroom,
                onClick = { onSelectRole(AppRole.GUARDIAN) },
            )

            if (selectedRole != null) {
                OutlinedTextField(
                    value = serverUrl,
                    onValueChange = onServerUrlChange,
                    label = { Text("Địa chỉ Backend") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            if (selectedRole == AppRole.ELDER) {
                OutlinedTextField(
                    value = guardianName,
                    onValueChange = onGuardianNameChange,
                    label = { Text("Tên người thân gọi nhanh (vd: Con trai)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = guardianPhone,
                    onValueChange = onGuardianPhoneChange,
                    label = { Text("Số điện thoại người thân (để gọi & nhận SMS)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = joinCode,
                    onValueChange = onJoinCodeChange,
                    label = { Text("Mã gia đình 6 số (nhập giống máy Người thân nếu có)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            } else if (selectedRole == AppRole.GUARDIAN) {
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(
                            text = "Mã gia đình của bạn: $initialFamilyCode",
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.primary,
                        )
                        Text(
                            text = "Đọc mã 6 số này để nhập trên máy của Cha/Mẹ khi cần ghép nối cùng nhóm.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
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
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary,
                ),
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
    icon: ImageVector,
    onClick: () -> Unit,
) {
    Card(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
        ),
        border = BorderStroke(
            width = if (selected) 2.dp else 1.dp,
            color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline,
        ),
        shape = RoundedCornerShape(16.dp),
    ) {
        Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.primary,
            )
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
            )
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodyMedium,
                color = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun OnboardingWelcomePreview() {
    AntiScamTheme {
        OnboardingWelcomePage(onProceedToSetup = {})
    }
}

@Preview(showBackground = true)
@Composable
private fun OnboardingPreview() {
    AntiScamTheme {
        OnboardingScreen(DEFAULT_SERVER_URL, "Con trai", "0901234567", "482910") { _, _, _, _, _ -> }
    }
}
