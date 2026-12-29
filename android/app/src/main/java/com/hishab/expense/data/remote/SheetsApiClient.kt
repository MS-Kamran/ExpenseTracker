package com.hishab.expense.data.remote

import com.hishab.expense.domain.Transaction
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

class UnauthorizedSheetException(message: String = "Invalid or missing Sheet API token") : IOException(message)
class SheetApiException(message: String, val code: Int = 0) : IOException(message)

/**
 * Pure OkHttp client tailored for Google Apps Script Web Apps:
 * - Follows 302 redirects cleanly (Apps Script redirects responses to script.googleusercontent.com)
 * - Uses text/plain;charset=utf-8 POST to match Apps Script expectations
 * - Injects optional API token without persisting secrets inside queued DB payloads
 * - Gracefully supports legacy Code.gs v1 when `updateTransaction` isn't deployed yet
 */
class SheetsApiClient(
    private val client: OkHttpClient = defaultClient(),
    private val json: Json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
    }
) {
    fun getAll(baseUrl: String, token: String = ""): GetAllResponseDto {
        val parsed = baseUrl.trim().toHttpUrlOrNull()
            ?: throw SheetApiException("Invalid Apps Script URL")
        val url = parsed.newBuilder()
            .addQueryParameter("action", "getAll")
            .addQueryParameter("t", System.currentTimeMillis().toString())
            .apply {
                if (token.isNotBlank()) addQueryParameter("token", token.trim())
            }
            .build()

        val req = Request.Builder().url(url).get().build()
        val body = execute(req)
        val dto = json.decodeFromString<GetAllResponseDto>(body)
        if (!dto.ok) {
            if (dto.code == 401 || dto.error.contains("unauthorized", ignoreCase = true)) {
                throw UnauthorizedSheetException(dto.error.ifBlank { "Unauthorized" })
            }
            throw SheetApiException(dto.error.ifBlank { "Failed to fetch sheet data" }, dto.code)
        }
        return dto
    }

    fun sendPayload(baseUrl: String, payload: PendingMutationPayload, token: String = ""): MutationResponseDto {
        val rawObj = buildJsonObject {
            put("action", payload.action)
            if (payload.id.isNotBlank()) put("id", payload.id)
            if (payload.timestamp.isNotBlank()) put("timestamp", payload.timestamp)
            if (payload.date.isNotBlank()) put("date", payload.date)
            if (payload.type.isNotBlank()) put("type", payload.type)
            if (payload.category.isNotBlank()) put("category", payload.category)
            if (payload.source.isNotBlank()) put("source", payload.source)
            if (payload.note.isNotBlank()) put("note", payload.note)
            if (payload.amount > 0.0) put("amount", payload.amount)
            if (payload.paymentMethod.isNotBlank()) put("paymentMethod", payload.paymentMethod)
            if (payload.savingsAction.isNotBlank()) put("savingsAction", payload.savingsAction)
            if (payload.settings.isNotEmpty()) {
                put("settings", JsonObject(payload.settings.mapValues { JsonPrimitive(it.value) }))
            }
            if (token.isNotBlank()) put("token", token.trim())
        }

        val dto = postJson(baseUrl, rawObj.toString())
        if (!dto.ok) {
            if (dto.code == 401 || dto.error.contains("unauthorized", ignoreCase = true)) {
                throw UnauthorizedSheetException(dto.error.ifBlank { "Unauthorized" })
            }
            throw SheetApiException(dto.error.ifBlank { "Sheet request failed" }, dto.code)
        }
        return dto
    }

    /**
     * Atomically updates a row on Code.gs v2.
     * If the server is still running legacy v1 ("Unknown action: updateTransaction"),
     * safely executes: ADD new copy -> verify success -> DELETE old copy (never loses data!).
     */
    fun updateWithLegacyFallback(
        baseUrl: String,
        updated: Transaction,
        oldId: String,
        oldType: String,
        token: String = ""
    ) {
        val updatePayload = PendingMutationPayload(
            action = "updateTransaction",
            id = updated.id,
            timestamp = updated.timestamp,
            date = updated.date,
            type = updated.type.wire,
            category = updated.category,
            source = updated.source,
            note = updated.note,
            amount = updated.amount,
            paymentMethod = updated.paymentMethod,
            savingsAction = updated.savingsAction.wire
        )
        try {
            sendPayload(baseUrl, updatePayload, token)
        } catch (ex: SheetApiException) {
            if (ex.message?.contains("Unknown action", ignoreCase = true) == true) {
                // Safe legacy v1 path: insert new first (if type changed or same id -> use unique suffix)
                val addAction = when (updated.type.wire) {
                    "income" -> "addIncome"
                    "savings" -> "addSavings"
                    else -> "addExpense"
                }
                val safeId = if (updated.id == oldId) "${updated.id}_u${System.currentTimeMillis().toString(36)}" else updated.id
                sendPayload(
                    baseUrl,
                    updatePayload.copy(action = addAction, id = safeId),
                    token
                )
                sendPayload(
                    baseUrl,
                    PendingMutationPayload(action = "deleteTransaction", id = oldId, type = oldType),
                    token
                )
            } else {
                throw ex
            }
        }
    }

    private fun postJson(baseUrl: String, jsonBody: String): MutationResponseDto {
        val url = baseUrl.trim().toHttpUrlOrNull()
            ?: throw SheetApiException("Invalid Apps Script URL")
        val body = jsonBody.toRequestBody("text/plain; charset=utf-8".toMediaType())
        val req = Request.Builder().url(url).post(body).build()
        val respText = execute(req)
        return json.decodeFromString<MutationResponseDto>(respText)
    }

    private fun execute(request: Request): String {
        client.newCall(request).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            if (resp.code == 401 || resp.code == 403) {
                throw UnauthorizedSheetException("HTTP ${resp.code}: Unauthorized")
            }
            if (!resp.isSuccessful) {
                throw SheetApiException("HTTP ${resp.code}", resp.code)
            }
            if (text.isBlank()) {
                throw SheetApiException("Empty response from Google Sheet")
            }
            if (text.trimStart().startsWith("<")) {
                throw SheetApiException("Sheet returned HTML — check Web App deployment access (Anyone)")
            }
            return text
        }
    }

    companion object {
        fun defaultClient(): OkHttpClient = OkHttpClient.Builder()
            .followRedirects(true)
            .followSslRedirects(true)
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(25, TimeUnit.SECONDS)
            .writeTimeout(25, TimeUnit.SECONDS)
            .build()
    }
}
