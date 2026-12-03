package com.careconnect.healthsync

import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

data class LoginResult(
    val token: String,
    val userId: Int,
    val userName: String,
    val userRole: String,
)

data class UploadResult(
    val created: Boolean,
    val spo2: Int,
    val pulse: Int,
    val flagLevel: String,
    val flagReason: String,
)

object CareConnectApi {

    fun login(baseUrl: String, email: String, password: String): LoginResult {
        val payload = JSONObject()
            .put("email", email.trim().lowercase())
            .put("password", password)

        val (status, json) = request(
            method = "POST",
            url = "${baseUrl.trimEnd('/')}/auth/login",
            body = payload.toString(),
            token = null
        )

        if (status !in 200..299) {
            throw IOException(json.optString("error", "Login failed ($status)"))
        }

        val user = json.getJSONObject("user")
        val role = user.getString("role")
        if (role != "patient") {
            throw IOException("Please sign in with a patient account (got $role).")
        }

        return LoginResult(
            token = json.getString("token"),
            userId = user.getInt("id"),
            userName = user.getString("name"),
            userRole = role
        )
    }

    fun uploadReading(
        baseUrl: String,
        token: String,
        spo2: Int,
        pulse: Int,
        measuredAtIso: String,
    ): UploadResult {
        val payload = JSONObject()
            .put("type", "spo2")
            .put("spo2", spo2)
            .put("pulse", pulse)
            .put("measured_at", measuredAtIso)
            .put("source", "health_connect")

        val (status, json) = request(
            method = "POST",
            url = "${baseUrl.trimEnd('/')}/readings",
            body = payload.toString(),
            token = token
        )

        if (status != 200 && status != 201) {
            throw IOException(json.optString("error", "Upload failed ($status)"))
        }

        val flag = json.getJSONObject("flag")
        return UploadResult(
            created = status == 201,
            spo2 = json.getInt("spo2"),
            pulse = json.getInt("pulse"),
            flagLevel = flag.getString("level"),
            flagReason = flag.getString("reason")
        )
    }

    private fun request(
        method: String,
        url: String,
        body: String?,
        token: String?,
    ): Pair<Int, JSONObject> {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 10_000
            readTimeout = 15_000
            setRequestProperty("Content-Type", "application/json")
            if (!token.isNullOrBlank()) {
                setRequestProperty("Authorization", "Bearer $token")
            }
            if (body != null) {
                doOutput = true
            }
        }

        return try {
            if (body != null) {
                conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }
            val status = conn.responseCode
            val stream = if (status in 200..299) conn.inputStream else conn.errorStream
            val raw = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
            val json = if (raw.isNotBlank()) JSONObject(raw) else JSONObject()
            status to json
        } finally {
            conn.disconnect()
        }
    }
}
