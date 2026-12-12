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
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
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
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.PhotoLibrary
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
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.example.antiscam.ui.components.AnalysisSkeletonCard
import com.example.antiscam.ui.theme.AntiScamTheme
import com.example.antiscam.ui.theme.LocalRiskPalette

enum class CheckInputMode {
    ALL,
    IMAGE_QR,
    TEXT_LINK,
    VOICE,
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CheckInputScreen(
    mode: CheckInputMode = CheckInputMode.ALL,
    textValue: String,
    imageDataUri: String?,
    isAnalyzing: Boolean,
    isListeningVoice: Boolean = false,
    isTranscribingVoice: Boolean = false,
    errorMessage: String?,
    showTopBackButton: Boolean,
    onBack: () -> Unit,
    onTextChange: (String) -> Unit,
    onOpenImageCapture: () -> Unit,
    onPickGallery: () -> Unit,
    onStartVoiceInput: () -> Unit,
    onClearImage: () -> Unit,
    onAnalyze: () -> Unit,
) {
    val context = LocalContext.current
    val riskPalette = LocalRiskPalette.current
    val previewBitmap = remember(imageDataUri) { decodeDataUriBitmap(imageDataUri) }

    val screenTitle = when (mode) {
        CheckInputMode.IMAGE_QR -> "Kiểm tra ảnh & Mã QR"
        CheckInputMode.TEXT_LINK -> "Kiểm tra tin nhắn / Link"
        CheckInputMode.VOICE -> "Kể lại cuộc gọi lạ"
        CheckInputMode.ALL -> "Kiểm tra nội dung"
    }

    val content: @Composable (Modifier) -> Unit = { outerMod ->
        Column(
            modifier = outerMod
                .fillMaxSize()
                .imePadding()
                .padding(16.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            when (mode) {
                CheckInputMode.TEXT_LINK -> {
                    Text(
                        text = "Dán hoặc nhập đoạn tin nhắn / đường link lạ:",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                    OutlinedTextField(
                        value = textValue,
                        onValueChange = onTextChange,
                        enabled = !isAnalyzing,
                        placeholder = {
                            Text(
                                text = "Ví dụ: Dán tin nhắn nghi ngờ, đường link lạ, số tài khoản...",
                                style = MaterialTheme.typography.bodyLarge,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        },
                        minLines = 4,
                        maxLines = 8,
                        textStyle = MaterialTheme.typography.bodyLarge,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp),
                    )
                    OutlinedButton(
                        onClick = { pasteFromClipboard(context, onTextChange) },
                        enabled = !isAnalyzing,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 50.dp),
                        shape = RoundedCornerShape(12.dp),
                    ) {
                        Icon(imageVector = Icons.Rounded.ContentPaste, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Dán từ bộ nhớ tạm", maxLines = 1, softWrap = false)
                    }
                }

                CheckInputMode.IMAGE_QR -> {
                    Text(
                        text = "Chụp ảnh trực tiếp hoặc chọn ảnh biên lai, tin nhắn, mã QR:",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Button(
                            onClick = onOpenImageCapture,
                            enabled = !isAnalyzing,
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 54.dp),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = MaterialTheme.colorScheme.primaryContainer,
                                contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                            ),
                        ) {
                            Icon(imageVector = Icons.Rounded.CameraAlt, contentDescription = null, modifier = Modifier.size(20.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("Chụp / Quét QR", maxLines = 1, softWrap = false, overflow = TextOverflow.Ellipsis)
                        }
                        OutlinedButton(
                            onClick = onPickGallery,
                            enabled = !isAnalyzing,
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 54.dp),
                            shape = RoundedCornerShape(12.dp),
                        ) {
                            Icon(imageVector = Icons.Rounded.PhotoLibrary, contentDescription = null, modifier = Modifier.size(20.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("Thêm ảnh", maxLines = 1, softWrap = false, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }

                CheckInputMode.VOICE -> {
                    Text(
                        text = "Bấm Ghi âm và kể lại nội dung người lạ vừa gọi:",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                    OutlinedButton(
                        onClick = onStartVoiceInput,
                        enabled = !isAnalyzing && !isTranscribingVoice,
                        colors = if (isListeningVoice) {
                            ButtonDefaults.outlinedButtonColors(
                                containerColor = MaterialTheme.colorScheme.primaryContainer,
                                contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                            )
                        } else {
                            ButtonDefaults.outlinedButtonColors()
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 58.dp),
                        shape = RoundedCornerShape(14.dp),
                    ) {
                        Icon(imageVector = Icons.Rounded.Mic, contentDescription = null, modifier = Modifier.size(22.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = when {
                                isTranscribingVoice -> "Đang bóc tách chữ..."
                                isListeningVoice -> "Đang ghi âm... (Bấm dừng)"
                                else -> "Bấm để ghi âm cuộc gọi"
                            },
                            maxLines = 1,
                            softWrap = false,
                            style = MaterialTheme.typography.titleMedium,
                        )
                    }
                    OutlinedTextField(
                        value = textValue,
                        onValueChange = onTextChange,
                        enabled = !isAnalyzing,
                        label = { Text("Nội dung đã nghe được (có thể sửa lại)") },
                        minLines = 4,
                        maxLines = 8,
                        textStyle = MaterialTheme.typography.bodyLarge,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp),
                    )
                }

                CheckInputMode.ALL -> {
                    Text(
                        text = "Dán tin nhắn, đường link hoặc chọn ảnh cần kiểm tra:",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                    OutlinedTextField(
                        value = textValue,
                        onValueChange = onTextChange,
                        enabled = !isAnalyzing,
                        placeholder = {
                            Text(
                                text = "Ví dụ: Dán tin nhắn nghi ngờ, đường link lạ, số tài khoản...",
                                style = MaterialTheme.typography.bodyLarge,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        },
                        minLines = 4,
                        maxLines = 8,
                        textStyle = MaterialTheme.typography.bodyLarge,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp),
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OutlinedButton(
                            onClick = { pasteFromClipboard(context, onTextChange) },
                            enabled = !isAnalyzing,
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 48.dp),
                            shape = RoundedCornerShape(12.dp),
                            contentPadding = PaddingValues(horizontal = 8.dp),
                        ) {
                            Icon(imageVector = Icons.Rounded.ContentPaste, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Dán", maxLines = 1, softWrap = false)
                        }

                        OutlinedButton(
                            onClick = onStartVoiceInput,
                            enabled = !isAnalyzing && !isTranscribingVoice,
                            colors = if (isListeningVoice) {
                                ButtonDefaults.outlinedButtonColors(
                                    containerColor = MaterialTheme.colorScheme.primaryContainer,
                                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                )
                            } else {
                                ButtonDefaults.outlinedButtonColors()
                            },
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 48.dp),
                            shape = RoundedCornerShape(12.dp),
                            contentPadding = PaddingValues(horizontal = 8.dp),
                        ) {
                            Icon(imageVector = Icons.Rounded.Mic, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(
                                text = when {
                                    isTranscribingVoice -> "Đang xử lý"
                                    isListeningVoice -> "Dừng"
                                    else -> "Ghi âm"
                                },
                                maxLines = 1,
                                softWrap = false,
                            )
                        }

                        OutlinedButton(
                            onClick = onOpenImageCapture,
                            enabled = !isAnalyzing,
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 48.dp),
                            shape = RoundedCornerShape(12.dp),
                            contentPadding = PaddingValues(horizontal = 8.dp),
                        ) {
                            Icon(imageVector = Icons.Rounded.CameraAlt, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Ảnh", maxLines = 1, softWrap = false)
                        }
                    }
                }
            }

            if (previewBitmap != null && (mode == CheckInputMode.IMAGE_QR || mode == CheckInputMode.ALL)) {
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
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
                            Text("Bỏ ảnh", maxLines = 1, softWrap = false)
                        }
                    }
                }
            }

            if (!errorMessage.isNullOrBlank()) {
                Card(
                    colors = CardDefaults.cardColors(containerColor = riskPalette.redBg),
                    border = BorderStroke(1.dp, riskPalette.redBorder),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = errorMessage,
                        color = riskPalette.redText,
                        style = MaterialTheme.typography.bodyLarge,
                        modifier = Modifier.padding(14.dp),
                    )
                }
            }

            if (isAnalyzing) {
                AnalysisSkeletonCard()
            }

            Spacer(modifier = Modifier.height(4.dp))

            val canAnalyze = when (mode) {
                CheckInputMode.IMAGE_QR -> !imageDataUri.isNullOrBlank()
                CheckInputMode.TEXT_LINK, CheckInputMode.VOICE -> textValue.isNotBlank()
                CheckInputMode.ALL -> textValue.isNotBlank() || !imageDataUri.isNullOrBlank()
            }
            Button(
                onClick = onAnalyze,
                enabled = !isAnalyzing && canAnalyze,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 58.dp),
                shape = RoundedCornerShape(14.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary,
                ),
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
            containerColor = MaterialTheme.colorScheme.background,
            topBar = {
                TopAppBar(
                    title = { Text(screenTitle, style = MaterialTheme.typography.titleLarge) },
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
        ) { innerPadding ->
            content(Modifier.padding(innerPadding))
        }
    } else {
        content(Modifier)
    }
}

private fun pasteFromClipboard(context: Context, onTextChange: (String) -> Unit) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    val pasted = clipboard.primaryClip?.getItemAt(0)?.coerceToText(context)?.toString()?.trim()
    if (!pasted.isNullOrEmpty()) onTextChange(pasted)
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
            mode = CheckInputMode.ALL,
            textValue = "Anh là công an, gửi OTP xác minh ngay",
            imageDataUri = null,
            isAnalyzing = false,
            errorMessage = null,
            showTopBackButton = true,
            onBack = {},
            onTextChange = {},
            onOpenImageCapture = {},
            onPickGallery = {},
            onStartVoiceInput = {},
            onClearImage = {},
            onAnalyze = {},
        )
    }
}
