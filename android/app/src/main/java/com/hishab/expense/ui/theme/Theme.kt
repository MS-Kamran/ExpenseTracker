package com.hishab.expense.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.hishab.expense.domain.ThemeMode

@Immutable
data class GlassPalette(
    val isDark: Boolean,
    val background: Color,
    val ink: Color,
    val muted: Color,
    val surfaceTop: Color,
    val surfaceMid: Color,
    val surfaceBottom: Color,
    val navTop: Color,
    val navBottom: Color,
    val pillFill: Color,
    val borderTop: Color,
    val borderBottom: Color,
    val hairline: Color,
    val primaryBg: Color,
    val primaryInk: Color,
    val sheetBg: Color,
    val track: Color,
    val orbA: Color,
    val orbB: Color,
    val orbC: Color,
    val okDot: Color,
    val warnDot: Color,
    val alertHalo: Color,
    val alertAccent: Color
)

private val ObsidianGlassPalette = GlassPalette(
    isDark = true,
    background = Color(0xFF020203),
    ink = Color(0xFFFFFFFF),
    muted = Color(0x99FFFFFF),
    surfaceTop = Color(0x22FFFFFF),
    surfaceMid = Color(0x0BFFFFFF),
    surfaceBottom = Color(0x16FFFFFF),
    navTop = Color(0x29FFFFFF),
    navBottom = Color(0x12FFFFFF),
    pillFill = Color(0x18FFFFFF),
    borderTop = Color(0x42FFFFFF),
    borderBottom = Color(0x16FFFFFF),
    hairline = Color(0x1AFFFFFF),
    primaryBg = Color(0xFFFFFFFF),
    primaryInk = Color(0xFF000000),
    sheetBg = Color(0xEB101014),
    track = Color(0x22FFFFFF),
    orbA = Color(0x42FFFFFF),
    orbB = Color(0x2DB6BED2),
    orbC = Color(0x29828694),
    okDot = Color(0xFF30D158),
    warnDot = Color(0xFFFFD60A),
    alertHalo = Color(0x44FF453A),
    alertAccent = Color(0xFFFF453A)
)

private val PorcelainFrostPalette = GlassPalette(
    isDark = false,
    background = Color(0xFFECEEF2),
    ink = Color(0xFF09090B),
    muted = Color(0x8C09090B),
    surfaceTop = Color(0xDCFFFFFF),
    surfaceMid = Color(0x88FFFFFF),
    surfaceBottom = Color(0xC2FFFFFF),
    navTop = Color(0xD8FFFFFF),
    navBottom = Color(0x9CFFFFFF),
    pillFill = Color(0x1209090B),
    borderTop = Color(0xF5FFFFFF),
    borderBottom = Color(0x1809090B),
    hairline = Color(0x1409090B),
    primaryBg = Color(0xFF09090B),
    primaryInk = Color(0xFFFFFFFF),
    sheetBg = Color(0xF0F7F8FB),
    track = Color(0x1A09090B),
    orbA = Color(0xFFFFFFFF),
    orbB = Color(0xACB9C2D2),
    orbC = Color(0x6E8C94A4),
    okDot = Color(0xFF28B446),
    warnDot = Color(0xFFD99600),
    alertHalo = Color(0x2EFF3B30),
    alertAccent = Color(0xFFFF3B30)
)

val LocalGlassPalette = staticCompositionLocalOf { ObsidianGlassPalette }

private val HishabTypography = Typography(
    displayLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 42.sp,
        lineHeight = 46.sp,
        letterSpacing = (-1.4).sp,
        fontFeatureSettings = "tnum"
    ),
    headlineMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 26.sp,
        lineHeight = 30.sp,
        letterSpacing = (-0.5).sp
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 22.sp
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        letterSpacing = 0.2.sp
    ),
    labelSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        letterSpacing = 0.9.sp
    )
)

private val DarkColorScheme = darkColorScheme(
    primary = Color.White,
    onPrimary = Color.Black,
    background = Color(0xFF020203),
    onBackground = Color.White,
    surface = Color(0xFF101014),
    onSurface = Color.White,
    error = Color(0xFFFF453A)
)

private val LightColorScheme = lightColorScheme(
    primary = Color(0xFF09090B),
    onPrimary = Color.White,
    background = Color(0xFFECEEF2),
    onBackground = Color(0xFF09090B),
    surface = Color.White,
    onSurface = Color(0xFF09090B),
    error = Color(0xFFFF3B30)
)

@Composable
fun HishabTheme(
    themeMode: ThemeMode,
    content: @Composable () -> Unit
) {
    val isDark = when (themeMode) {
        ThemeMode.DARK -> true
        ThemeMode.LIGHT -> false
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }
    val palette = if (isDark) ObsidianGlassPalette else PorcelainFrostPalette

    CompositionLocalProvider(LocalGlassPalette provides palette) {
        MaterialTheme(
            colorScheme = if (isDark) DarkColorScheme else LightColorScheme,
            typography = HishabTypography,
            content = content
        )
    }
}
