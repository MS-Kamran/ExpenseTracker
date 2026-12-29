package com.hishab.expense.data.local

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.hishab.expense.domain.AppDefaults
import com.hishab.expense.domain.BudgetConfig
import com.hishab.expense.domain.ThemeMode
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

interface SettingsStore {
    val budgetConfig: StateFlow<BudgetConfig>
    val themeMode: StateFlow<ThemeMode>
    val customCategories: StateFlow<List<String>>
    val lastSyncTimeMs: StateFlow<Long>
    val apiUrl: StateFlow<String>
    val apiToken: StateFlow<String>

    fun updateApiConnection(url: String, token: String)
    fun updateBudgetConfig(config: BudgetConfig)
    fun updateThemeMode(mode: ThemeMode)
    fun addCustomCategory(category: String)
    fun replaceCustomCategories(categories: List<String>)
    fun setLastSyncTime(ms: Long)
    fun getLastMethod(contextKey: String, default: String): String
    fun setLastMethod(contextKey: String, method: String)
}

class PreferencesStore(context: Context) : SettingsStore {
    private val plainPrefs: SharedPreferences =
        context.applicationContext.getSharedPreferences("hishab_prefs_v1", Context.MODE_PRIVATE)

    // Secret API token stored in Android Keystore-backed EncryptedSharedPreferences when available
    private val secretPrefs: SharedPreferences = createSecurePrefs(context.applicationContext) ?: plainPrefs

    private val _apiUrl = MutableStateFlow(
        plainPrefs.getString(KEY_API_URL, AppDefaults.DEFAULT_APPS_SCRIPT_URL)
            ?.trim()
            .orEmpty()
            .ifBlank { AppDefaults.DEFAULT_APPS_SCRIPT_URL }
    )
    override val apiUrl: StateFlow<String> = _apiUrl.asStateFlow()

    private val _apiToken = MutableStateFlow(secretPrefs.getString(KEY_API_TOKEN, "").orEmpty())
    override val apiToken: StateFlow<String> = _apiToken.asStateFlow()

    private val _budgetConfig = MutableStateFlow(
        BudgetConfig(
            alertsEnabled = plainPrefs.getBoolean(KEY_ALERTS_ENABLED, true),
            expenseLimitPct = plainPrefs.getFloat(KEY_EXPENSE_PCT, 30f).toDouble(),
            monthlyIncomeGoal = plainPrefs.getFloat(KEY_INCOME_GOAL, 0f).toDouble()
        )
    )
    override val budgetConfig: StateFlow<BudgetConfig> = _budgetConfig.asStateFlow()

    private val _themeMode = MutableStateFlow(
        ThemeMode.fromWire(plainPrefs.getString(KEY_THEME, ThemeMode.DARK.wire))
    )
    override val themeMode: StateFlow<ThemeMode> = _themeMode.asStateFlow()

    private val _customCategories = MutableStateFlow(loadCategories())
    override val customCategories: StateFlow<List<String>> = _customCategories.asStateFlow()

    private val _lastSyncTimeMs = MutableStateFlow(plainPrefs.getLong(KEY_LAST_SYNC, 0L))
    override val lastSyncTimeMs: StateFlow<Long> = _lastSyncTimeMs.asStateFlow()

    override fun updateApiConnection(url: String, token: String) {
        val cleanUrl = url.trim()
        val cleanToken = token.trim()
        plainPrefs.edit().putString(KEY_API_URL, cleanUrl).apply()
        secretPrefs.edit().putString(KEY_API_TOKEN, cleanToken).apply()
        _apiUrl.value = cleanUrl
        _apiToken.value = cleanToken
    }

    override fun updateBudgetConfig(config: BudgetConfig) {
        val clamped = config.copy(
            expenseLimitPct = config.clampedExpensePct,
            monthlyIncomeGoal = config.monthlyIncomeGoal.coerceAtLeast(0.0)
        )
        plainPrefs.edit()
            .putBoolean(KEY_ALERTS_ENABLED, clamped.alertsEnabled)
            .putFloat(KEY_EXPENSE_PCT, clamped.expenseLimitPct.toFloat())
            .putFloat(KEY_INCOME_GOAL, clamped.monthlyIncomeGoal.toFloat())
            .apply()
        _budgetConfig.value = clamped
    }

    override fun updateThemeMode(mode: ThemeMode) {
        plainPrefs.edit().putString(KEY_THEME, mode.wire).apply()
        _themeMode.value = mode
    }

    override fun addCustomCategory(category: String) {
        val clean = category.trim()
        if (clean.isEmpty()) return
        val existing = _customCategories.value
        if (existing.any { it.equals(clean, ignoreCase = true) } ||
            AppDefaults.DEFAULT_CATEGORIES.any { it.equals(clean, ignoreCase = true) }
        ) return
        val updated = existing + clean
        saveCategories(updated)
        _customCategories.value = updated
    }

    override fun replaceCustomCategories(categories: List<String>) {
        val defaultsLower = AppDefaults.DEFAULT_CATEGORIES.map { it.lowercase() }.toSet()
        val cleaned = categories.map { it.trim() }
            .filter { it.isNotEmpty() && it.lowercase() !in defaultsLower }
            .distinctBy { it.lowercase() }
        saveCategories(cleaned)
        _customCategories.value = cleaned
    }

    override fun setLastSyncTime(ms: Long) {
        plainPrefs.edit().putLong(KEY_LAST_SYNC, ms).apply()
        _lastSyncTimeMs.value = ms
    }

    override fun getLastMethod(contextKey: String, default: String): String {
        val key = KEY_METHOD_PREFIX + contextKey.trim().lowercase()
        return plainPrefs.getString(key, null)?.takeIf { it.isNotBlank() } ?: default
    }

    override fun setLastMethod(contextKey: String, method: String) {
        val key = KEY_METHOD_PREFIX + contextKey.trim().lowercase()
        plainPrefs.edit().putString(key, method.trim()).apply()
    }

    private fun loadCategories(): List<String> {
        val raw = plainPrefs.getString(KEY_CUSTOM_CATS, "").orEmpty()
        if (raw.isBlank()) return emptyList()
        return raw.split("\u001F").map { it.trim() }.filter { it.isNotEmpty() }
    }

    private fun saveCategories(cats: List<String>) {
        plainPrefs.edit().putString(KEY_CUSTOM_CATS, cats.joinToString("\u001F")).apply()
    }

    private fun createSecurePrefs(context: Context): SharedPreferences? = runCatching {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            context,
            "hishab_secure_prefs_v1",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }.getOrNull()

    companion object {
        private const val KEY_API_URL = "api_url"
        private const val KEY_API_TOKEN = "api_token"
        private const val KEY_ALERTS_ENABLED = "alerts_enabled"
        private const val KEY_EXPENSE_PCT = "expense_pct"
        private const val KEY_INCOME_GOAL = "income_goal"
        private const val KEY_THEME = "theme_mode"
        private const val KEY_CUSTOM_CATS = "custom_categories"
        private const val KEY_LAST_SYNC = "last_sync_ms"
        private const val KEY_METHOD_PREFIX = "last_method_"
    }
}
