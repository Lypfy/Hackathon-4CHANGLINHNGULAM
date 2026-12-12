package com.example.antiscam.data

import com.example.antiscam.model.AnalysisReason
import com.example.antiscam.model.AnalysisResult
import com.example.antiscam.model.CitationInfo
import com.example.antiscam.model.HealthStatus
import com.example.antiscam.model.QrInfo
import com.example.antiscam.model.RiskLevel
import com.example.antiscam.model.ScenarioInfo
import com.example.antiscam.model.SmsAlertResult
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

class AntiScamApiClient {
    companion object {
        private val sharedClient: OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(60, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build()
    }

    private val client: OkHttpClient
        get() = sharedClient

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    suspend fun checkHealth(baseUrl: String, apiKey: String): HealthStatus = withContext(Dispatchers.IO) {
        val cleanUrl = normalizeBaseUrl(baseUrl)
        val request = Request.Builder()
            .url("$cleanUrl/api/health")
            .header("X-Api-Key", apiKey.trim())
            .get()
            .build()

        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw IOException(extractError(raw, response.code))
            }
            val json = JSONObject(raw)
            HealthStatus(
                ok = json.optBoolean("ok", false),
                ai = json.optString("ai", "unknown"),
                device = json.optString("device", "offline"),
                db = json.optString("db", "disabled"),
            )
        }
    }

    suspend fun analyze(
        baseUrl: String,
        apiKey: String,
        rawText: String? = null,
        imageBase64: String? = null,
        source: String = "mobile",
    ): AnalysisResult = withContext(Dispatchers.IO) {
        val cleanUrl = normalizeBaseUrl(baseUrl)
        val trimmed = rawText?.trim().orEmpty()
        val isSingleHttpUrl = trimmed.isNotEmpty() &&
            !trimmed.contains('\n') &&
            !trimmed.contains(' ') &&
            (trimmed.startsWith("http://", ignoreCase = true) || trimmed.startsWith("https://", ignoreCase = true))

        val payload = JSONObject().apply {
            put("source", source)
            if (isSingleHttpUrl) {
                put("url", trimmed.take(5000))
            } else if (trimmed.isNotEmpty()) {
                put("text", trimmed.take(5000))
            }
            if (!imageBase64.isNullOrBlank()) {
                put("imageBase64", imageBase64)
            }
        }

        val request = Request.Builder()
            .url("$cleanUrl/api/analyze")
            .header("X-Api-Key", apiKey.trim())
            .post(payload.toString().toRequestBody(jsonMediaType))
            .build()

        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw IOException(extractError(raw, response.code))
            }
            parseAnalysisResult(JSONObject(raw))
        }
    }

    suspend fun sendAlert(
        baseUrl: String,
        apiKey: String,
        requestId: String,
        familyCode: String = "",
    ): SmsAlertResult = withContext(Dispatchers.IO) {
        val cleanUrl = normalizeBaseUrl(baseUrl)
        val payload = JSONObject().apply {
            put("requestId", requestId)
            put("confirmed", true)
            if (familyCode.isNotBlank()) {
                put("familyCode", familyCode.trim())
            }
        }
        val request = Request.Builder()
            .url("$cleanUrl/api/alert")
            .header("X-Api-Key", apiKey.trim())
            .post(payload.toString().toRequestBody(jsonMediaType))
            .build()

        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw IOException(extractError(raw, response.code))
            }
            val json = JSONObject(raw)
            SmsAlertResult(
                triggered = json.optBoolean("triggered", false),
                status = json.optString("status", "failed"),
                recipients = json.optInt("recipients", 0),
            )
        }
    }

    suspend fun registerPushToken(
        baseUrl: String,
        apiKey: String,
        token: String,
        role: String,
        familyCode: String,
        label: String = "",
    ): Boolean = withContext(Dispatchers.IO) {
        val cleanUrl = normalizeBaseUrl(baseUrl)
        val payload = JSONObject().apply {
            put("token", token.trim())
            put("role", role)
            if (familyCode.isNotBlank()) put("familyCode", familyCode.trim())
            if (label.isNotBlank()) put("label", label.trim())
        }
        val request = Request.Builder()
            .url("$cleanUrl/api/devices/push-token")
            .header("X-Api-Key", apiKey.trim())
            .post(payload.toString().toRequestBody(jsonMediaType))
            .build()

        client.newCall(request).execute().use { it.isSuccessful }
    }

    suspend fun sendPushOnly(
        baseUrl: String,
        apiKey: String,
        requestId: String,
        familyCode: String = "",
    ): Boolean = withContext(Dispatchers.IO) {
        runCatching {
            val cleanUrl = normalizeBaseUrl(baseUrl)
            val payload = JSONObject().apply {
                put("requestId", requestId)
                if (familyCode.isNotBlank()) put("familyCode", familyCode.trim())
            }
            val request = Request.Builder()
                .url("$cleanUrl/api/alert/push")
                .header("X-Api-Key", apiKey.trim())
                .post(payload.toString().toRequestBody(jsonMediaType))
                .build()
            client.newCall(request).execute().use { resp ->
                if (!resp.isSuccessful) return@runCatching false
                val raw = resp.body?.string().orEmpty()
                JSONObject(raw).optBoolean("triggered", false)
            }
        }.getOrDefault(false)
    }

    suspend fun getRecipients(baseUrl: String, apiKey: String): List<String> = withContext(Dispatchers.IO) {
        val cleanUrl = normalizeBaseUrl(baseUrl)
        val request = Request.Builder()
            .url("$cleanUrl/api/settings/recipients")
            .header("X-Api-Key", apiKey.trim())
            .get()
            .build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IOException(extractError(raw, response.code))
            val arr = JSONObject(raw).optJSONArray("recipients") ?: JSONArray()
            buildList {
                for (i in 0 until arr.length()) {
                    val v = arr.optString(i).trim()
                    if (v.isNotEmpty()) add(v)
                }
            }
        }
    }

    suspend fun saveRecipients(
        baseUrl: String,
        apiKey: String,
        phones: List<String>,
    ): List<String> = withContext(Dispatchers.IO) {
        val cleanUrl = normalizeBaseUrl(baseUrl)
        val arr = JSONArray()
        phones.forEach { arr.put(it.trim()) }
        val payload = JSONObject().apply { put("phones", arr) }
        val request = Request.Builder()
            .url("$cleanUrl/api/settings/recipients")
            .header("X-Api-Key", apiKey.trim())
            .post(payload.toString().toRequestBody(jsonMediaType))
            .build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IOException(extractError(raw, response.code))
            val outArr = JSONObject(raw).optJSONArray("recipients") ?: JSONArray()
            buildList {
                for (i in 0 until outArr.length()) {
                    val v = outArr.optString(i).trim()
                    if (v.isNotEmpty()) add(v)
                }
            }
        }
    }

    suspend fun transcribeAudio(
        baseUrl: String,
        apiKey: String,
        audioDataUri: String,
        language: String = "vi",
    ): String = withContext(Dispatchers.IO) {
        val cleanUrl = normalizeBaseUrl(baseUrl)
        val payload = JSONObject().apply {
            put("audioBase64", audioDataUri)
            put("language", language)
        }
        val request = Request.Builder()
            .url("$cleanUrl/api/transcribe")
            .header("X-Api-Key", apiKey.trim())
            .post(payload.toString().toRequestBody(jsonMediaType))
            .build()

        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw IOException(extractError(raw, response.code))
            }
            JSONObject(raw).optString("text", "").trim()
        }
    }

    fun ackAlertSync(baseUrl: String, apiKey: String, requestId: String): Boolean {
        return runCatching {
            val cleanUrl = normalizeBaseUrl(baseUrl)
            val request = Request.Builder()
                .url("$cleanUrl/api/alert/$requestId/ack")
                .header("X-Api-Key", apiKey.trim())
                .post("{}".toRequestBody(jsonMediaType))
                .build()
            client.newCall(request).execute().use { it.isSuccessful }
        }.getOrDefault(false)
    }

    suspend fun pollAlertStatus(baseUrl: String, apiKey: String, requestId: String): String = withContext(Dispatchers.IO) {
        val cleanUrl = normalizeBaseUrl(baseUrl)
        val request = Request.Builder()
            .url("$cleanUrl/api/alert/$requestId")
            .header("X-Api-Key", apiKey.trim())
            .get()
            .build()

        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) return@withContext "unknown"
            JSONObject(raw).optString("status", "unknown")
        }
    }

    private fun parseAnalysisResult(json: JSONObject): AnalysisResult {
        val reasonsArr = json.optJSONArray("reasons")
        val reasons = buildList {
            if (reasonsArr != null) {
                for (i in 0 until reasonsArr.length()) {
                    val o = reasonsArr.getJSONObject(i)
                    add(
                        AnalysisReason(
                            code = o.optString("code"),
                            severity = o.optString("severity", "info"),
                            message = o.optString("message"),
                            evidence = o.optString("evidence").takeIf { it.isNotBlank() && it != "null" },
                        ),
                    )
                }
            }
        }

        val adviceArr = json.optJSONArray("advice")
        val advice = buildList {
            if (adviceArr != null) {
                for (i in 0 until adviceArr.length()) {
                    val text = adviceArr.optString(i)
                    if (text.isNotBlank()) add(text)
                }
            }
        }

        val scenarioJson = json.optJSONObject("scenario")
        val scenario = scenarioJson?.let {
            ScenarioInfo(
                id = it.optString("id"),
                name = it.optString("name"),
            )
        }

        val citationsArr = json.optJSONArray("citations")
        val citations = buildList {
            if (citationsArr != null) {
                for (i in 0 until citationsArr.length()) {
                    val o = citationsArr.getJSONObject(i)
                    add(
                        CitationInfo(
                            title = o.optString("title"),
                            source = o.optString("source"),
                            url = o.optString("url"),
                        ),
                    )
                }
            }
        }

        val qrJson = json.optJSONObject("qr")
        val qr = qrJson?.let {
            QrInfo(
                found = it.optBoolean("found", false),
                valid = it.optBoolean("valid", false),
                bank = it.optString("bank").takeIf { b -> b.isNotBlank() && b != "null" },
                account = it.optString("account").takeIf { a -> a.isNotBlank() && a != "null" },
                amount = if (it.isNull("amount")) null else it.optDouble("amount"),
            )
        }

        return AnalysisResult(
            requestId = json.optString("requestId"),
            level = RiskLevel.fromString(json.optString("level")),
            headline = json.optString("headline"),
            reasons = reasons,
            advice = advice,
            scenario = scenario,
            speechText = json.optString("speechText"),
            citations = citations,
            qr = qr,
        )
    }

    private fun normalizeBaseUrl(baseUrl: String): String {
        val cleaned = baseUrl.trim().trimEnd('/')
        if (!cleaned.startsWith("http://") && !cleaned.startsWith("https://")) {
            throw IOException("Địa chỉ máy chủ phải bắt đầu bằng http:// hoặc https://")
        }
        return cleaned
    }

    private fun extractError(raw: String, code: Int): String {
        val detail = runCatching { JSONObject(raw).optString("detail") }.getOrNull()
        return if (!detail.isNullOrBlank()) detail else "Không kết nối được máy chủ (HTTP $code)"
    }
}
