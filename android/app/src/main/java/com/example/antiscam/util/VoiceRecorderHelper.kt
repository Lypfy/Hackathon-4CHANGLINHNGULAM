package com.example.antiscam.util

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.util.Base64
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs

data class VoiceRecordingResult(
    val wavDataUri: String?,
    val durationMs: Long,
    val peakAmplitude: Int,
    val errorMessage: String? = null,
)

/**
 * Thu âm PCM trực tiếp bằng AudioRecord và đóng gói WAV chuẩn.
 * Tránh lỗi bộ mã hóa AAC / MediaRecorder trên các máy Android đời cũ.
 */
class VoiceRecorderHelper {
    private var audioRecord: AudioRecord? = null
    private var readJob: Job? = null
    private var pcmOut: ByteArrayOutputStream? = null
    private var activeSampleRate = 16000
    private var startTimeMs = 0L
    private var peakAmplitude = 0

    @Volatile
    private var recording = false

    @SuppressLint("MissingPermission")
    fun start(scope: CoroutineScope, onAutoMaxDuration: () -> Unit): String? {
        stopSilently()

        val rates = intArrayOf(16000, 44100, 8000)
        val sources = intArrayOf(
            MediaRecorder.AudioSource.MIC,
            MediaRecorder.AudioSource.VOICE_RECOGNITION,
            MediaRecorder.AudioSource.DEFAULT,
        )

        var chosenRecord: AudioRecord? = null
        var chosenRate = 16000
        var chosenBufSize = 0

        for (rate in rates) {
            val minBuf = AudioRecord.getMinBufferSize(
                rate,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
            )
            if (minBuf <= 0) continue
            val bufSize = (minBuf * 2).coerceAtLeast(4096)
            for (source in sources) {
                val candidate = runCatching {
                    AudioRecord(
                        source,
                        rate,
                        AudioFormat.CHANNEL_IN_MONO,
                        AudioFormat.ENCODING_PCM_16BIT,
                        bufSize,
                    )
                }.getOrNull()
                if (candidate != null && candidate.state == AudioRecord.STATE_INITIALIZED) {
                    chosenRecord = candidate
                    chosenRate = rate
                    chosenBufSize = bufSize
                    break
                } else {
                    runCatching { candidate?.release() }
                }
            }
            if (chosenRecord != null) break
        }

        val record = chosenRecord ?: return "Thiết bị không khởi tạo được micro (AudioRecord)."

        return try {
            record.startRecording()
            if (record.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
                runCatching { record.release() }
                return "Micro đang bận hoặc bị chặn bởi ứng dụng khác."
            }
            audioRecord = record
            activeSampleRate = chosenRate
            startTimeMs = System.currentTimeMillis()
            peakAmplitude = 0
            val out = ByteArrayOutputStream()
            pcmOut = out
            recording = true

            readJob = scope.launch(Dispatchers.IO) {
                val shortBuf = ShortArray(chosenBufSize / 2)
                val byteBuf = ByteArray(shortBuf.size * 2)
                while (isActive && recording) {
                    val readCount = record.read(shortBuf, 0, shortBuf.size)
                    if (readCount > 0) {
                        var localPeak = peakAmplitude
                        for (i in 0 until readCount) {
                            val sample = shortBuf[i]
                            val amp = abs(sample.toInt())
                            if (amp > localPeak) localPeak = amp
                            byteBuf[i * 2] = (sample.toInt() and 0xFF).toByte()
                            byteBuf[i * 2 + 1] = ((sample.toInt() shr 8) and 0xFF).toByte()
                        }
                        peakAmplitude = localPeak
                        synchronized(out) {
                            out.write(byteBuf, 0, readCount * 2)
                        }
                    }
                    if (System.currentTimeMillis() - startTimeMs >= 45_000L) {
                        withContext(Dispatchers.Main) {
                            onAutoMaxDuration()
                        }
                        break
                    }
                }
            }
            null
        } catch (err: Exception) {
            stopSilently()
            "Không mở được micro: ${err.message}"
        }
    }

    suspend fun stopAndBuildWav(): VoiceRecordingResult {
        recording = false
        val record = audioRecord
        val job = readJob
        val out = pcmOut
        val rate = activeSampleRate
        val duration = (System.currentTimeMillis() - startTimeMs).coerceAtLeast(0L)
        audioRecord = null
        readJob = null
        pcmOut = null

        return withContext(Dispatchers.IO) {
            runCatching { record?.stop() }
            runCatching { job?.join() }
            runCatching { record?.release() }

            val pcmBytes = if (out != null) synchronized(out) { out.toByteArray() } else ByteArray(0)
            if (pcmBytes.size < rate / 2 || duration < 450L) {
                return@withContext VoiceRecordingResult(
                    wavDataUri = null,
                    durationMs = duration,
                    peakAmplitude = peakAmplitude,
                    errorMessage = "Đoạn ghi âm quá ngắn, hãy giữ và nói lâu hơn 1 giây nhé.",
                )
            }

            if (peakAmplitude <= 10) {
                return@withContext VoiceRecordingResult(
                    wavDataUri = null,
                    durationMs = duration,
                    peakAmplitude = peakAmplitude,
                    errorMessage = "Micro không thu được tín hiệu tiếng (mức âm = 0). Kiểm tra mic máy hoặc quyền Micro.",
                )
            }

            val wavBytes = buildWavBytes(pcmBytes, rate)
            val dataUri = "data:audio/wav;base64," + Base64.encodeToString(wavBytes, Base64.NO_WRAP)
            VoiceRecordingResult(
                wavDataUri = dataUri,
                durationMs = duration,
                peakAmplitude = peakAmplitude,
            )
        }
    }

    fun stopSilently() {
        recording = false
        runCatching { audioRecord?.stop() }
        runCatching { readJob?.cancel() }
        runCatching { audioRecord?.release() }
        audioRecord = null
        readJob = null
        pcmOut = null
    }

    private fun buildWavBytes(pcmBytes: ByteArray, sampleRate: Int): ByteArray {
        val totalAudioLen = pcmBytes.size
        val totalDataLen = totalAudioLen + 36
        val byteRate = sampleRate * 2
        val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN).apply {
            put("RIFF".toByteArray(Charsets.US_ASCII))
            putInt(totalDataLen)
            put("WAVEfmt ".toByteArray(Charsets.US_ASCII))
            putInt(16)
            putShort(1)
            putShort(1)
            putInt(sampleRate)
            putInt(byteRate)
            putShort(2)
            putShort(16)
            put("data".toByteArray(Charsets.US_ASCII))
            putInt(totalAudioLen)
        }.array()
        return header + pcmBytes
    }
}
