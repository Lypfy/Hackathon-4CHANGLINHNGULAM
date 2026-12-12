package com.example.antiscam.data

import android.content.Context
import com.example.antiscam.model.AlertHistoryItem
import com.example.antiscam.model.AppRole
import com.example.antiscam.model.AppSettings
import com.example.antiscam.model.DEFAULT_SERVER_URL
import com.example.antiscam.model.RiskLevel
import com.example.antiscam.model.ThemePreference
import org.json.JSONArray
import org.json.JSONObject
import kotlin.random.Random

class LocalStore(context: Context) {
    private val prefs = context.getSharedPreferences("antiscam_prefs", Context.MODE_PRIVATE)

    fun loadSettings(): AppSettings {
        val roleStr = prefs.getString("role", AppRole.ELDER.name) ?: AppRole.ELDER.name
        val role = runCatching { AppRole.valueOf(roleStr) }.getOrDefault(AppRole.ELDER)
        val themeStr = prefs.getString("theme_preference", ThemePreference.SYSTEM.name) ?: ThemePreference.SYSTEM.name
        val themePref = runCatching { ThemePreference.valueOf(themeStr) }.getOrDefault(ThemePreference.SYSTEM)
        var code = prefs.getString("family_code", "").orEmpty()
        if (code.isBlank()) {
            code = Random.nextInt(100000, 999999).toString()
            prefs.edit().putString("family_code", code).apply()
        }
        val savedServerUrl = prefs.getString("server_url", null)?.trim().orEmpty()
        val resolvedServerUrl = if (savedServerUrl.isBlank() || savedServerUrl == "http://10.0.2.2:8000") {
            DEFAULT_SERVER_URL
        } else {
            savedServerUrl
        }
        return AppSettings(
            onboarded = prefs.getBoolean("onboarded", false),
            role = role,
            serverUrl = resolvedServerUrl,
            apiKey = prefs.getString("api_key", "dev-local-key") ?: "dev-local-key",
            guardianName = prefs.getString("guardian_name", "Con") ?: "Con",
            guardianPhone = prefs.getString("guardian_phone", "").orEmpty(),
            familyCode = code,
            smsRecipients = prefs.getString("sms_recipients", null)
                ?: prefs.getString("sms_recipients_note", "").orEmpty(),
            autoPushOnRed = prefs.getBoolean("auto_push_on_red", true),
            autoSpeakOnRed = prefs.getBoolean("auto_speak_on_red", true),
            notificationWatchEnabled = prefs.getBoolean("notification_watch_enabled", false),
            themePreference = themePref,
        )
    }

    fun saveSettings(settings: AppSettings) {
        prefs.edit()
            .putBoolean("onboarded", settings.onboarded)
            .putString("role", settings.role.name)
            .putString("server_url", settings.serverUrl.trim().trimEnd('/'))
            .putString("api_key", settings.apiKey.trim())
            .putString("guardian_name", settings.guardianName.trim().ifBlank { "Con" })
            .putString("guardian_phone", settings.guardianPhone.trim())
            .putString("family_code", settings.familyCode.trim())
            .putString("sms_recipients", settings.smsRecipients.trim())
            .putBoolean("auto_push_on_red", settings.autoPushOnRed)
            .putBoolean("auto_speak_on_red", settings.autoSpeakOnRed)
            .putBoolean("notification_watch_enabled", settings.notificationWatchEnabled)
            .putString("theme_preference", settings.themePreference.name)
            .apply()
    }

    fun regenerateFamilyCode(): String {
        val code = Random.nextInt(100000, 999999).toString()
        prefs.edit().putString("family_code", code).apply()
        return code
    }

    fun loadHistory(): List<AlertHistoryItem> {
        val raw = prefs.getString("alert_history", "[]") ?: "[]"
        return runCatching {
            val arr = JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    add(
                        AlertHistoryItem(
                            requestId = o.getString("requestId"),
                            createdAtMs = o.getLong("createdAtMs"),
                            level = RiskLevel.fromString(o.optString("level")),
                            headline = o.optString("headline"),
                            scenarioName = o.optString("scenarioName").takeIf { it.isNotBlank() && it != "null" },
                            primaryReason = o.optString("primaryReason"),
                            adviceSummary = o.optString("adviceSummary"),
                            resolved = o.optBoolean("resolved", false),
                            blockedLocal = o.optBoolean("blockedLocal", false),
                        ),
                    )
                }
            }
        }.getOrDefault(emptyList())
    }

    fun prependHistory(item: AlertHistoryItem): List<AlertHistoryItem> {
        val updated = (listOf(item) + loadHistory().filterNot { it.requestId == item.requestId }).take(50)
        persistHistory(updated)
        return updated
    }

    fun updateHistoryItem(requestId: String, transform: (AlertHistoryItem) -> AlertHistoryItem): List<AlertHistoryItem> {
        val updated = loadHistory().map { if (it.requestId == requestId) transform(it) else it }
        persistHistory(updated)
        return updated
    }

    fun deleteHistoryItem(requestId: String): List<AlertHistoryItem> {
        val updated = loadHistory().filterNot { it.requestId == requestId }
        persistHistory(updated)
        return updated
    }

    private fun persistHistory(items: List<AlertHistoryItem>) {
        val arr = JSONArray()
        for (item in items) {
            arr.put(
                JSONObject().apply {
                    put("requestId", item.requestId)
                    put("createdAtMs", item.createdAtMs)
                    put("level", item.level.name)
                    put("headline", item.headline)
                    put("scenarioName", item.scenarioName ?: JSONObject.NULL)
                    put("primaryReason", item.primaryReason)
                    put("adviceSummary", item.adviceSummary)
                    put("resolved", item.resolved)
                    put("blockedLocal", item.blockedLocal)
                },
            )
        }
        prefs.edit().putString("alert_history", arr.toString()).apply()
    }
}
