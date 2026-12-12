package com.example.antiscam.ui.theme

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import com.example.antiscam.model.ThemePreference

@Immutable
data class RiskPalette(
    val redBg: Color,
    val redBorder: Color,
    val redText: Color,
    val yellowBg: Color,
    val yellowBorder: Color,
    val yellowText: Color,
    val greenBg: Color,
    val greenBorder: Color,
    val greenText: Color,
)

private val LightRiskPalette = RiskPalette(
    redBg = RiskRedBg,
    redBorder = RiskRedBorder,
    redText = RiskRedText,
    yellowBg = RiskYellowBg,
    yellowBorder = RiskYellowBorder,
    yellowText = RiskYellowText,
    greenBg = RiskGreenBg,
    greenBorder = RiskGreenBorder,
    greenText = RiskGreenText,
)

private val DarkRiskPalette = RiskPalette(
    redBg = DarkRiskRedBg,
    redBorder = DarkRiskRedBorder,
    redText = DarkRiskRedText,
    yellowBg = DarkRiskYellowBg,
    yellowBorder = DarkRiskYellowBorder,
    yellowText = DarkRiskYellowText,
    greenBg = DarkRiskGreenBg,
    greenBorder = DarkRiskGreenBorder,
    greenText = DarkRiskGreenText,
)

val LocalRiskPalette = staticCompositionLocalOf { LightRiskPalette }

private val DarkColorScheme = darkColorScheme(
    primary = DarkPrimary,
    onPrimary = Color(0xFF0F172A),
    primaryContainer = DarkPrimaryContainer,
    onPrimaryContainer = DarkOnPrimaryContainer,
    secondary = DarkTextMuted,
    onSecondary = DarkBg,
    background = DarkBg,
    onBackground = DarkTextPrimary,
    surface = DarkSurface,
    onSurface = DarkTextPrimary,
    surfaceVariant = DarkSurfaceVariant,
    onSurfaceVariant = DarkTextMuted,
    outline = DarkBorder,
    error = DarkRiskRedBorder,
    onError = Color(0xFF0F172A),
    errorContainer = DarkRiskRedBg,
    onErrorContainer = DarkRiskRedText,
)

private val LightColorScheme = lightColorScheme(
    primary = BrandPrimary,
    onPrimary = Color.White,
    primaryContainer = BrandPrimaryContainer,
    onPrimaryContainer = OnBrandPrimaryContainer,
    secondary = BrandPrimaryDark,
    onSecondary = Color.White,
    background = BgWhite,
    onBackground = TextPrimary,
    surface = SurfaceGray,
    onSurface = TextPrimary,
    surfaceVariant = SurfaceSubtle,
    onSurfaceVariant = TextMuted,
    outline = Color(0xFF94A3B8),
    error = RiskRedBorder,
    onError = Color.White,
    errorContainer = RiskRedBg,
    onErrorContainer = RiskRedText,
)

@Composable
fun AntiScamTheme(
    themePreference: ThemePreference = ThemePreference.SYSTEM,
    dynamicColor: Boolean = false,
    content: @Composable () -> Unit
) {
    val darkTheme = when (themePreference) {
        ThemePreference.LIGHT -> false
        ThemePreference.DARK -> true
        ThemePreference.SYSTEM -> isSystemInDarkTheme()
    }
    val colorScheme = when {
        dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> {
            val context = LocalContext.current
            if (darkTheme) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        }

        darkTheme -> DarkColorScheme
        else -> LightColorScheme
    }
    val riskPalette = if (darkTheme) DarkRiskPalette else LightRiskPalette

    CompositionLocalProvider(LocalRiskPalette provides riskPalette) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = Typography,
            content = content
        )
    }
}