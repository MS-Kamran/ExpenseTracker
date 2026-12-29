package com.hishab.expense.ui.components

import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.hishab.expense.domain.CategorySlice
import com.hishab.expense.domain.DayBarPoint
import com.hishab.expense.ui.theme.LocalGlassPalette
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Luminous thin concentric ring gauge for the 3D Hero Card.
 */
@Composable
fun GlassRingGauge(
    progressPct: Double,
    isAlert: Boolean,
    size: Dp = 96.dp,
    strokeWidth: Dp = 8.dp
) {
    val palette = LocalGlassPalette.current
    val targetFraction = (progressPct.toFloat() / 100f).coerceIn(0f, 1f)
    val animated by animateFloatAsState(
        targetValue = targetFraction,
        animationSpec = spring(dampingRatio = 0.78f, stiffness = Spring.StiffnessLow),
        label = "ringProgress"
    )
    val strokeColor = if (isAlert) palette.alertAccent else palette.ink

    Box(modifier = Modifier.size(size), contentAlignment = Alignment.Center) {
        Canvas(modifier = Modifier.size(size)) {
            val sw = strokeWidth.toPx()
            val inset = sw / 2f
            val arcSize = Size(this.size.width - sw, this.size.height - sw)
            drawArc(
                color = palette.track,
                startAngle = 0f,
                sweepAngle = 360f,
                useCenter = false,
                topLeft = Offset(inset, inset),
                size = arcSize,
                style = Stroke(width = sw, cap = StrokeCap.Round)
            )
            if (animated > 0.005f) {
                drawArc(
                    color = strokeColor,
                    startAngle = -90f,
                    sweepAngle = animated * 360f,
                    useCenter = false,
                    topLeft = Offset(inset, inset),
                    size = arcSize,
                    style = Stroke(width = sw, cap = StrokeCap.Round)
                )
            }
        }
        Text(
            text = "${progressPct.roundToInt().coerceIn(0, 999)}%",
            color = if (isAlert) palette.alertAccent else palette.ink,
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold
        )
    }
}

/**
 * Interactive monochrome glass Donut Ring chart (offline Compose Canvas, zero CDN!).
 */
@Composable
fun MonochromeDonutChart(
    slices: List<CategorySlice>,
    selectedIndex: Int,
    onSelectIndex: (Int) -> Unit,
    modifier: Modifier = Modifier
) {
    val palette = LocalGlassPalette.current
    val opacities = listOf(1.0f, 0.68f, 0.46f, 0.30f, 0.20f, 0.14f)

    Box(
        modifier = modifier
            .size(126.dp)
            .pointerInput(slices) {
                detectTapGestures { pos ->
                    if (slices.isEmpty()) return@detectTapGestures
                    val cx = size.width / 2f
                    val cy = size.height / 2f
                    var angle = (atan2(pos.y - cy, pos.x - cx) * 180.0 / PI) + 90.0
                    if (angle < 0) angle += 360.0
                    val total = slices.sumOf { it.amount }.coerceAtLeast(1.0)
                    var acc = 0.0
                    slices.forEachIndexed { idx, s ->
                        val span = (s.amount / total) * 360.0
                        if (angle >= acc && angle <= acc + span) {
                            onSelectIndex(idx)
                            return@detectTapGestures
                        }
                        acc += span
                    }
                }
            },
        contentAlignment = Alignment.Center
    ) {
        Canvas(modifier = Modifier.size(126.dp)) {
            val baseSw = 14.dp.toPx()
            val inset = baseSw
            val arcSize = Size(size.width - baseSw * 2f, size.height - baseSw * 2f)

            drawArc(
                color = palette.track,
                startAngle = 0f,
                sweepAngle = 360f,
                useCenter = false,
                topLeft = Offset(inset, inset),
                size = arcSize,
                style = Stroke(width = baseSw)
            )

            val total = slices.sumOf { it.amount }
            if (total > 0.0) {
                var start = -90f
                slices.forEachIndexed { idx, s ->
                    val sweep = ((s.amount / total) * 360.0).toFloat()
                    val isSelected = idx == selectedIndex
                    val sw = if (isSelected) 18.dp.toPx() else 12.dp.toPx()
                    val alpha = if (isSelected) 1f else opacities.getOrElse(idx) { 0.2f } * 0.7f
                    drawArc(
                        color = palette.ink.copy(alpha = alpha),
                        startAngle = start + 1.5f,
                        sweepAngle = (sweep - 3f).coerceAtLeast(1f),
                        useCenter = false,
                        topLeft = Offset(inset, inset),
                        size = arcSize,
                        style = Stroke(width = sw, cap = StrokeCap.Butt)
                    )
                    start += sweep
                }
            }
        }

        val active = slices.getOrNull(selectedIndex)
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                text = if (active != null) "${active.pct.roundToInt()}%" else "0%",
                color = palette.ink,
                fontSize = 18.sp,
                fontWeight = FontWeight.SemiBold
            )
            Text(
                text = active?.category?.take(9) ?: "Empty",
                color = palette.muted,
                fontSize = 11.sp
            )
        }
    }
}

/**
 * Interactive 7-day floating glass capsule bar chart.
 */
@Composable
fun GlassCapsuleBarChart(
    bars: List<DayBarPoint>,
    selectedIndex: Int,
    onSelectIndex: (Int) -> Unit,
    modifier: Modifier = Modifier
) {
    val palette = LocalGlassPalette.current
    val maxVal = max(bars.maxOfOrNull { it.amount } ?: 1.0, 1.0)

    Row(
        modifier = modifier
            .fillMaxWidth()
            .height(104.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.Bottom
    ) {
        bars.forEachIndexed { idx, point ->
            val rawFrac = if (point.amount <= 0.0) 0.08f else (point.amount / maxVal).toFloat().coerceIn(0.14f, 1f)
            val animFrac by animateFloatAsState(
                targetValue = rawFrac,
                animationSpec = spring(dampingRatio = 0.75f, stiffness = Spring.StiffnessMediumLow),
                label = "bar$idx"
            )
            val isSelected = idx == selectedIndex
            val barColor = if (point.isOverCap) palette.alertAccent else palette.ink
            val alpha = if (isSelected) 1f else if (point.amount <= 0.0) 0.14f else 0.34f

            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxHeight()
                    .clickable { onSelectIndex(idx) },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Bottom
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth(),
                    contentAlignment = Alignment.BottomCenter
                ) {
                    Box(
                        modifier = Modifier
                            .width(22.dp)
                            .fillMaxHeight(animFrac)
                            .clip(CircleShape)
                            .background(barColor.copy(alpha = alpha))
                    )
                }
                Text(
                    text = point.label,
                    color = if (isSelected) palette.ink else palette.muted,
                    fontSize = 11.sp,
                    fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Normal
                )
            }
        }
    }
}
