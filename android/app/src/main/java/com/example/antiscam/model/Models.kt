package com.example.antiscam.model

enum class AppRole {
    ELDER,
    GUARDIAN,
}

enum class ThemePreference {
    SYSTEM,
    LIGHT,
    DARK,
}

enum class RiskLevel {
    RED,
    YELLOW,
    GREEN;

    companion object {
        fun fromString(value: String?): RiskLevel = when (value?.uppercase()) {
            "RED" -> RED
            "GREEN" -> GREEN
            else -> YELLOW
        }
    }
}

data class AnalysisReason(
    val code: String,
    val severity: String,
    val message: String,
    val evidence: String? = null,
)

data class ScenarioInfo(
    val id: String,
    val name: String,
)

data class CitationInfo(
    val title: String,
    val source: String,
    val url: String,
)

data class QrInfo(
    val found: Boolean,
    val valid: Boolean,
    val bank: String? = null,
    val account: String? = null,
    val amount: Double? = null,
)

data class AnalysisResult(
    val requestId: String,
    val level: RiskLevel,
    val headline: String,
    val reasons: List<AnalysisReason>,
    val advice: List<String>,
    val scenario: ScenarioInfo?,
    val speechText: String,
    val citations: List<CitationInfo> = emptyList(),
    val qr: QrInfo? = null,
)

data class SmsAlertResult(
    val triggered: Boolean,
    val status: String,
    val recipients: Int,
)

data class HealthStatus(
    val ok: Boolean,
    val ai: String,
    val device: String,
    val db: String,
)

data class AlertHistoryItem(
    val requestId: String,
    val createdAtMs: Long,
    val level: RiskLevel,
    val headline: String,
    val scenarioName: String?,
    val primaryReason: String,
    val adviceSummary: String,
    val resolved: Boolean = false,
    val blockedLocal: Boolean = false,
)

const val DEFAULT_SERVER_URL = "https://antiscam-backend-blb9.onrender.com"

data class AppSettings(
    val onboarded: Boolean = false,
    val role: AppRole = AppRole.ELDER,
    val serverUrl: String = DEFAULT_SERVER_URL,
    val apiKey: String = "dev-local-key",
    val guardianName: String = "Con",
    val guardianPhone: String = "",
    val familyCode: String = "",
    val smsRecipients: String = "",
    val autoPushOnRed: Boolean = true,
    val autoSpeakOnRed: Boolean = true,
    val notificationWatchEnabled: Boolean = false,
    val themePreference: ThemePreference = ThemePreference.SYSTEM,
)
