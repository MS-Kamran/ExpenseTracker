package com.hishab.expense.ui.components

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.FormatListBulleted
import androidx.compose.material.icons.automirrored.rounded.ShowChart
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.WbSunny
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.hishab.expense.ui.theme.LocalGlassPalette
import kotlin.math.PI
import kotlin.math.sin

/**
 * Drifting monochrome pearl/graphite radial light orbs behind frosted glass.
 * Gives authentic Apple Liquid Glass depth & refraction at 60/120fps on all Android versions.
 */
@Composable
fun AmbientGlassBackground(
    alertActive: Boolean,
    modifier: Modifier = Modifier
) {
    val palette = LocalGlassPalette.current
    val infinite = rememberInfiniteTransition(label = "ambientOrbs")
    val phase by infinite.animateFloat(
        initialValue = 0f,
        targetValue = (2f * PI).toFloat(),
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 16000, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "orbPhase"
    )
    val orbAColor by animateColorAsState(
        targetValue = if (alertActive) palette.alertHalo else palette.orbA,
        animationSpec = tween(600),
        label = "orbAColor"
    )

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(palette.background)
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            val dx = sin(phase) * w * 0.08f
            val dy = sin(phase * 0.8f + 1.2f) * h * 0.04f

            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(orbAColor, Color.Transparent),
                    center = Offset(w * 0.16f + dx, h * 0.16f + dy),
                    radius = w * 0.72f
                ),
                radius = w * 0.72f,
                center = Offset(w * 0.16f + dx, h * 0.16f + dy)
            )
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(palette.orbB, Color.Transparent),
                    center = Offset(w * 0.88f - dx, h * 0.42f - dy * 0.7f),
                    radius = w * 0.64f
                ),
                radius = w * 0.64f,
                center = Offset(w * 0.88f - dx, h * 0.42f - dy * 0.7f)
            )
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(palette.orbC, Color.Transparent),
                    center = Offset(w * 0.30f + dx * 0.5f, h * 0.82f + dy),
                    radius = w * 0.68f
                ),
                radius = w * 0.68f,
                center = Offset(w * 0.30f + dx * 0.5f, h * 0.82f + dy)
            )
        }
    }
}

/**
 * Reusable Apple Liquid Glass container with translucent gradient fill,
 * top-left specular rim highlight, and optional calm alert halo.
 */
@Composable
fun GlassCard(
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(30.dp),
    alertBorder: Boolean = false,
    content: @Composable BoxScope.() -> Unit
) {
    val palette = LocalGlassPalette.current
    val topEdge = if (alertBorder) palette.alertAccent.copy(alpha = 0.52f) else palette.borderTop
    val botEdge = if (alertBorder) palette.alertAccent.copy(alpha = 0.18f) else palette.borderBottom
    val shadowColor = if (alertBorder) palette.alertHalo else Color.Black.copy(alpha = if (palette.isDark) 0.55f else 0.10f)

    Box(
        modifier = modifier
            .shadow(
                elevation = if (palette.isDark) 18.dp else 14.dp,
                shape = shape,
                ambientColor = shadowColor,
                spotColor = shadowColor
            )
            .clip(shape)
            .background(
                Brush.linearGradient(
                    colors = listOf(palette.surfaceTop, palette.surfaceMid, palette.surfaceBottom)
                )
            )
            .border(
                width = 1.dp,
                brush = Brush.linearGradient(colors = listOf(topEdge, palette.hairline, botEdge)),
                shape = shape
            ),
        content = content
    )
}

/**
 * Interactive 3D tilting Liquid Glass slab responding to both touch-drag and subtle
 * device accelerometer/gravity parallax (no runtime permissions required).
 */
@Composable
fun Tilt3DGlassCard(
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 32.dp,
    alertActive: Boolean = false,
    onTap: () -> Unit,
    content: @Composable BoxScope.() -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val density = LocalDensity.current.density

    var targetRx by remember { mutableFloatStateOf(0f) }
    var targetRy by remember { mutableFloatStateOf(0f) }
    var glareX by remember { mutableFloatStateOf(0.28f) }
    var glareY by remember { mutableFloatStateOf(0.18f) }
    var dragging by remember { mutableStateOf(false) }

    // Subtle gyroscope/gravity tilt when user holds the phone naturally
    DisposableEffect(context, lifecycleOwner) {
        val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        val gravitySensor = sensorManager?.getDefaultSensor(Sensor.TYPE_GRAVITY)
            ?: sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)

        val listener = object : SensorEventListener {
            override fun onSensorChanged(event: SensorEvent?) {
                if (dragging || event == null) return
                val gx = event.values.getOrNull(0) ?: 0f
                val gy = event.values.getOrNull(1) ?: 0f
                val normX = (gx / 9.8f).coerceIn(-1f, 1f)
                val normY = ((gy - 4.5f) / 9.8f).coerceIn(-1f, 1f)
                targetRy = (-normX * 4.8f).coerceIn(-6f, 6f)
                targetRx = (normY * 4.2f).coerceIn(-6f, 6f)
                glareX = (0.5f - normX * 0.25f).coerceIn(0.15f, 0.85f)
                glareY = (0.35f + normY * 0.25f).coerceIn(0.10f, 0.85f)
            }
            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
        }

        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME && gravitySensor != null) {
                sensorManager?.registerListener(listener, gravitySensor, SensorManager.SENSOR_DELAY_UI)
            } else if (event == Lifecycle.Event.ON_PAUSE) {
                sensorManager?.unregisterListener(listener)
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        if (lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) && gravitySensor != null) {
            sensorManager?.registerListener(listener, gravitySensor, SensorManager.SENSOR_DELAY_UI)
        }
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            sensorManager?.unregisterListener(listener)
        }
    }

    val rx by animateFloatAsState(targetRx, spring(stiffness = Spring.StiffnessLow, dampingRatio = 0.7f), label = "rx")
    val ry by animateFloatAsState(targetRy, spring(stiffness = Spring.StiffnessLow, dampingRatio = 0.7f), label = "ry")
    val gx by animateFloatAsState(glareX, spring(stiffness = Spring.StiffnessLow), label = "gx")
    val gy by animateFloatAsState(glareY, spring(stiffness = Spring.StiffnessLow), label = "gy")
    val scale by animateFloatAsState(if (dragging) 0.985f else 1f, spring(stiffness = Spring.StiffnessMediumLow), label = "scale")

    val shape = RoundedCornerShape(cornerRadius)
    val palette = LocalGlassPalette.current
    val glareColor = if (palette.isDark) Color.White.copy(alpha = 0.16f) else Color.White.copy(alpha = 0.55f)

    GlassCard(
        shape = shape,
        alertBorder = alertActive,
        modifier = modifier
            .graphicsLayer {
                rotationX = rx
                rotationY = ry
                scaleX = scale
                scaleY = scale
                cameraDistance = 14f * density
            }
            .pointerInput(Unit) {
                detectDragGestures(
                    onDragStart = { dragging = true },
                    onDragEnd = {
                        dragging = false
                        targetRx = 0f
                        targetRy = 0f
                        glareX = 0.28f
                        glareY = 0.18f
                    },
                    onDragCancel = {
                        dragging = false
                        targetRx = 0f
                        targetRy = 0f
                    },
                    onDrag = { change, _ ->
                        val px = (change.position.x / size.width.coerceAtLeast(1)).coerceIn(0f, 1f)
                        val py = (change.position.y / size.height.coerceAtLeast(1)).coerceIn(0f, 1f)
                        targetRx = (0.5f - py) * 10f
                        targetRy = (px - 0.5f) * 12f
                        glareX = px
                        glareY = py
                    }
                )
            }
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onTap
            )
            .drawWithContent {
                drawContent()
                drawRect(
                    brush = Brush.radialGradient(
                        colors = listOf(glareColor, Color.Transparent),
                        center = Offset(size.width * gx, size.height * gy),
                        radius = size.width * 0.75f
                    )
                )
            },
        content = content
    )
}

enum class GlassTab(val label: String) {
    TODAY("Today"),
    LEDGER("Ledger"),
    PULSE("Pulse")
}

/**
 * Apple-style floating Liquid Glass pill navigation bar (ONLY 3 tabs) with a smooth
 * spring-animated sliding frosted capsule lens + detached circular "+" orb.
 */
@Composable
fun FloatingLiquidGlassNav(
    activeTab: GlassTab,
    onSelectTab: (GlassTab) -> Unit,
    onAddClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val palette = LocalGlassPalette.current
    val navShape = CircleShape

    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 14.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        BoxWithConstraints(
            modifier = Modifier
                .weight(1f)
                .height(62.dp)
                .shadow(
                    elevation = 20.dp,
                    shape = navShape,
                    ambientColor = Color.Black.copy(alpha = if (palette.isDark) 0.65f else 0.14f)
                )
                .clip(navShape)
                .background(Brush.verticalGradient(listOf(palette.navTop, palette.navBottom)))
                .border(1.dp, Brush.linearGradient(listOf(palette.borderTop, palette.borderBottom)), navShape)
                .padding(5.dp)
        ) {
            val slotWidth = maxWidth / 3f
            val targetOffset = slotWidth * activeTab.ordinal
            val animatedOffset by animateDpAsState(
                targetValue = targetOffset,
                animationSpec = spring(dampingRatio = 0.72f, stiffness = 360f),
                label = "lensOffset"
            )

            // Sliding frosted lens pill
            Box(
                modifier = Modifier
                    .offset(x = animatedOffset)
                    .width(slotWidth)
                    .fillMaxHeight()
                    .clip(navShape)
                    .background(
                        if (palette.isDark) Color.White.copy(alpha = 0.19f)
                        else Color.White.copy(alpha = 0.90f)
                    )
                    .border(
                        1.dp,
                        if (palette.isDark) Color.White.copy(alpha = 0.28f) else Color.Black.copy(alpha = 0.06f),
                        navShape
                    )
            )

            Row(modifier = Modifier.fillMaxSize()) {
                GlassTab.entries.forEach { tab ->
                    val selected = tab == activeTab
                    val tint by animateColorAsState(
                        targetValue = if (selected) palette.ink else palette.muted,
                        animationSpec = tween(180),
                        label = "tabTint"
                    )
                    val icon = when (tab) {
                        GlassTab.TODAY -> Icons.Rounded.WbSunny
                        GlassTab.LEDGER -> Icons.AutoMirrored.Rounded.FormatListBulleted
                        GlassTab.PULSE -> Icons.AutoMirrored.Rounded.ShowChart
                    }
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .clip(navShape)
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null
                            ) { onSelectTab(tab) },
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        Icon(imageVector = icon, contentDescription = tab.label, tint = tint, modifier = Modifier.size(19.dp))
                        Text(
                            text = tab.label,
                            color = tint,
                            fontSize = 11.sp,
                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium
                        )
                    }
                }
            }
        }

        // Detached circular Liquid Glass Primary "+" Orb
        Box(
            modifier = Modifier
                .size(62.dp)
                .shadow(
                    elevation = 22.dp,
                    shape = CircleShape,
                    ambientColor = Color.Black.copy(alpha = 0.45f)
                )
                .clip(CircleShape)
                .background(palette.primaryBg)
                .border(1.dp, Color.White.copy(alpha = if (palette.isDark) 0.4f else 0.12f), CircleShape)
                .clickable(onClick = onAddClick),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = Icons.Rounded.Add,
                contentDescription = "Add Entry",
                tint = palette.primaryInk,
                modifier = Modifier.size(28.dp)
            )
        }
    }
}
