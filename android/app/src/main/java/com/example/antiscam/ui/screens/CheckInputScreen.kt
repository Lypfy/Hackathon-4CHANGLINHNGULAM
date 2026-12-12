package com.example.antiscam.ui.screens

import android.content.ClipboardManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentPaste
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.example.antiscam.ui.components.AnalysisSkeletonCard
import com.example.antiscam.ui.theme.AntiScamTheme
import com.example.antiscam.ui.theme.BgWhite
import com.example.antiscam.ui.theme.BorderSlate
import com.example.antiscam.ui.theme.BrandPrimary
import com.example.antiscam.ui.theme.RiskRedBg
import com.example.antiscam.ui.theme.RiskRedBorder
import com.example.antiscam.ui.theme.RiskRedText
import com.example.antiscam.ui.theme.SurfaceGray
import com.example.antiscam.ui.theme.TextMuted
import com.example.antiscam.ui.theme.TextPrimary

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun CheckInputScreen(
    textValue: String,
    imageDataUri: String?,
    isAnalyzing: Boolean,
    errorMessage: String?,
    showTopBackButton: Boolean,
    onBack: () -> Unit,
    onTextChange: (String) -> Unit,
    onPickImage: () -> Unit,
    onTakePhoto: () -> Unit,
    onStartVoiceInput: () -> Unit,
    onClearImage: () -> Unit,
    onAnalyze: () -> Unit,
) {
    val context = LocalContext.current
    val previewBitmap = remember(imageDataUri) { decodeDataUriBitmap(imageDataUri) }

    val content: @Composable (Modifier) -> Unit = { outerMod ->
        Column(
            modifier = outerMod
                .fillMaxSize()
                .padding(16.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(
                text = "Dán tin nhắn, đường link hoặc chọn ảnh cần kiểm tra:",
                style = MaterialTheme.typography.titleMedium,
                color = TextPrimary,
            )

            OutlinedTextField(
                value = textValue,
                onValueChange = onTextChange,
                enabled = !isAnalyzing,
                placeholder = {
                    Text(
                        text = "Ví dụ: Dán tin nhắn nghi ngờ, đường link lạ, số tài khoản...",
                        style = MaterialTheme.typography.bodyLarge,
                        color = TextMuted,
                    )
                },
                minLines = 4,
                maxLines = 8,
                textStyle = MaterialTheme.typography.bodyLarge,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp),
            )

            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                OutlinedButton(
                    onClick = {
                        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        val pasted = clipboard.primaryClip?.getItemAt(0)?.coerceToText(context)?.toString()?.trim()
                        if (!pasted.isNullOrEmpty()) onTextChange(pasted)
                    },
                    enabled = !isAnalyzing,
                    modifier = Modifier.heightIn(min = 48.dp),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Icon(imageVector = Icons.Rounded.ContentPaste, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Dán chữ vừa copy", style = MaterialTheme.typography.bodyMedium)
                }

                OutlinedButton(
                    onClick = onStartVoiceInput,
                    enabled = !isAnalyzing,
                    modifier = Modifier.heightIn(min = 48.dp),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Icon(imageVector = Icons.Rounded.Mic, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Nói lại cuộc gọi", style = MaterialTheme.typography.bodyMedium)
                }

                OutlinedButton(
                    onClick = onPickImage,
                    enabled = !isAnalyzing,
                    modifier = Modifier.heightIn(min = 48.dp),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Icon(imageVector = Icons.Rounded.Image, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Chọn ảnh / QR", style = MaterialTheme.typography.bodyMedium)
                }

                OutlinedButton(
                    onClick = onTakePhoto,
                    enabled = !isAnalyzing,
                    modifier = Modifier.heightIn(min = 48.dp),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Icon(imageVector = Icons.Rounded.CameraAlt, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Chụp ảnh", style = MaterialTheme.typography.bodyMedium)
                }
            }

            if (previewBitmap != null) {
                Card(
                    colors = CardDefaults.cardColors(containerColor = SurfaceGray),
                    border = BorderStroke(1.dp, BorderSlate),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Image(
                            bitmap = previewBitmap.asImageBitmap(),
                            contentDescription = "Ảnh đã chọn",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .size(96.dp)
                                .clip(RoundedCornerShape(10.dp)),
                        )
                        Spacer(modifier = Modifier.width(12.dp))
                        OutlinedButton(
                            onClick = onClearImage,
                            enabled = !isAnalyzing,
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) {
                            Icon(imageVector = Icons.Rounded.Close, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Bỏ ảnh")
                        }
                    }
                }
            }

            if (!errorMessage.isNullOrBlank()) {
                Card(
                    colors = CardDefaults.cardColors(containerColor = RiskRedBg),
                    border = BorderStroke(1.dp, RiskRedBorder),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = errorMessage,
                        color = RiskRedText,
                        style = MaterialTheme.typography.bodyLarge,
                        modifier = Modifier.padding(14.dp),
                    )
                }
            }

            if (isAnalyzing) {
                AnalysisSkeletonCard()
            }

            Spacer(modifier = Modifier.height(4.dp))

            Button(
                onClick = onAnalyze,
                enabled = !isAnalyzing && (textValue.isNotBlank() || !imageDataUri.isNullOrBlank()),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 58.dp),
                shape = RoundedCornerShape(14.dp),
                colors = ButtonDefaults.buttonColors(containerColor = BrandPrimary, contentColor = Color.White),
            ) {
                Icon(imageVector = Icons.Rounded.Search, contentDescription = null, modifier = Modifier.size(22.dp))
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = if (isAnalyzing) "Đang kiểm tra..." else "Kiểm tra ngay",
                    style = MaterialTheme.typography.titleMedium,
                )
            }
        }
    }

    if (showTopBackButton) {
        Scaffold(
            containerColor = BgWhite,
            topBar = {
                TopAppBar(
                    title = { Text("Kiểm tra nội dung", style = MaterialTheme.typography.titleLarge) },
                    navigationIcon = {
                        IconButton(onClick = onBack, modifier = Modifier.size(48.dp)) {
                            Icon(imageVector = Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Quay lại")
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
            content(Modifier.padding(innerPadding))
        }
    } else {
        content(Modifier)
    }
}

private fun decodeDataUriBitmap(dataUri: String?): Bitmap? {
    if (dataUri.isNullOrBlank()) return null
    return runCatching {
        val b64 = dataUri.substringAfter("base64,", dataUri)
        val bytes = Base64.decode(b64, Base64.DEFAULT)
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
    }.getOrNull()
}

@Preview(showBackground = true)
@Composable
private fun CheckInputPreview() {
    AntiScamTheme {
        CheckInputScreen(
            textValue = "Anh là công an, gửi OTP xác minh ngay",
            imageDataUri = null,
            isAnalyzing = false,
            errorMessage = null,
            showTopBackButton = true,
            onBack = {},
            onTextChange = {},
            onPickImage = {},
            onTakePhoto = {},
            onStartVoiceInput = {},
            onClearImage = {},
            onAnalyze = {},
        )
    }
}
