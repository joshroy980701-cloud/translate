package com.joshroy.oshitranslate

import android.icu.text.Transliterator
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.nl.languageid.LanguageIdentification
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.Translator
import com.google.mlkit.nl.translate.TranslatorOptions
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

class OfflineTranslator(
    private val preferredSourceLang: String,
    targetLangCode: String,
    private val glossary: Map<String, String>
) {
    private val targetCodeRaw: String = targetLangCode.lowercase()
    private val targetLang: String = mapToMlKitLang(targetCodeRaw) ?: TranslateLanguage.CHINESE
    private val isTargetTraditionalZh: Boolean = targetLang == TranslateLanguage.CHINESE

    private val langIdentifier = LanguageIdentification.getClient()
    private val translators = ConcurrentHashMap<String, Translator>()
    private val readyPairs = ConcurrentHashMap.newKeySet<String>()
    private val netExecutor = Executors.newCachedThreadPool()

    private val s2tTransliterator: Transliterator? = try {
        Transliterator.getInstance("Simplified-Traditional")
    } catch (_: Exception) {
        null
    }

    private val colloquialNormalizers = listOf(
        Regex("マジで") to "本当に",
        Regex("めっちゃ") to "とても",
        Regex("やばい|ヤバい") to "すごい",
        Regex("えっと|あのー|なんか") to "",
        Regex("진짜") to "真的",
        Regex("대박") to "太厲害了"
    )

    private val twTermReplacements = listOf(
        "视频" to "影片",
        "软件" to "軟體",
        "硬件" to "硬體",
        "网络" to "網路",
        "默认" to "預設",
        "信息" to "訊息",
        "屏幕" to "螢幕",
        "点赞" to "按讚",
        "评论" to "留言",
        "关注" to "追蹤",
        "博主" to "推主",
        "直播间" to "直播間",
        "刷屏" to "洗版",
        "高清" to "高畫質"
    )

    private val cache = object : LinkedHashMap<String, String>(200, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, String>?): Boolean {
            return size > 200
        }
    }

    private fun mapToMlKitLang(code: String): String? {
        return when (code.lowercase()) {
            "zh", "zh-tw", "zh-cn", "zh-hant", "zh-hans" -> TranslateLanguage.CHINESE
            "en" -> TranslateLanguage.ENGLISH
            "ja" -> TranslateLanguage.JAPANESE
            "ko" -> TranslateLanguage.KOREAN
            else -> TranslateLanguage.fromLanguageTag(code)
        }
    }

    private fun toTraditionalChinese(text: String): String {
        var result = text
        for ((sc, tc) in twTermReplacements) {
            if (result.contains(sc)) result = result.replace(sc, tc)
        }
        return try {
            s2tTransliterator?.transliterate(result) ?: result
        } catch (_: Exception) {
            result
        }
    }

    private fun preprocessText(raw: String): String {
        var text = raw
            .replace(Regex("[♡♥🔁💬📊⋮•▶■□◆◇★☆]+"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
        for ((regex, rep) in colloquialNormalizers) {
            text = text.replace(regex, rep)
        }
        for ((k, v) in glossary) {
            if (k.isNotBlank()) text = text.replace(k, v)
        }
        return text.trim()
    }

    fun prepareDefaultModel(onReady: () -> Unit, onError: (String) -> Unit) {
        // 先立即通知就緒（高速通道無需等待），背景同步預載離線備援字典
        onReady()
        val candidates = listOf(TranslateLanguage.ENGLISH, TranslateLanguage.JAPANESE)
            .filter { it != targetLang }
        for (src in candidates) {
            getOrPrepareOfflineTranslator(src, onReady = {}, onError = null)
        }
    }

    private fun getOrPrepareOfflineTranslator(
        srcLang: String,
        onReady: (Translator) -> Unit,
        onError: ((String) -> Unit)? = null
    ) {
        val key = "$srcLang->$targetLang"
        val existing = translators[key]
        if (existing != null && readyPairs.contains(key)) {
            onReady(existing)
            return
        }

        val options = TranslatorOptions.Builder()
            .setSourceLanguage(srcLang)
            .setTargetLanguage(targetLang)
            .build()
        val client = translators.getOrPut(key) { Translation.getClient(options) }

        client.downloadModelIfNeeded(DownloadConditions.Builder().build())
            .addOnSuccessListener {
                readyPairs.add(key)
                onReady(client)
            }
            .addOnFailureListener { e ->
                onError?.invoke(e.message ?: "離線字典載入失敗")
            }
    }

    fun translateSmart(rawText: String, skipIfSameAsTarget: Boolean = true, onResult: (String?) -> Unit) {
        val cleaned = preprocessText(rawText)
        if (cleaned.length < 2) {
            onResult(null)
            return
        }

        synchronized(cache) {
            cache[cleaned]?.let {
                onResult(it)
                return
            }
        }

        // 優先使用免金鑰高速神經網路通道（延遲約 150ms，語意自然不怪異）
        netExecutor.execute {
            val fastOut = fetchFastWebTranslation(cleaned, skipIfSameAsTarget)
            if (!fastOut.isNullOrEmpty()) {
                val finalZh = if (isTargetTraditionalZh) toTraditionalChinese(fastOut) else fastOut
                synchronized(cache) { cache[cleaned] = finalZh }
                onResult(finalZh)
            } else {
                // 斷網或超時時無縫退回本機離線模型
                fallbackOfflineTranslate(cleaned, skipIfSameAsTarget, onResult)
            }
        }
    }

    private fun fetchFastWebTranslation(text: String, skipIfSameAsTarget: Boolean): String? {
        return try {
            val sl = if (preferredSourceLang == "auto") "auto" else preferredSourceLang
            val tl = if (targetCodeRaw == "zh") "zh-TW" else targetCodeRaw
            val encoded = URLEncoder.encode(text, "UTF-8")
            val urlStr = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=$sl&tl=$tl&dt=t&q=$encoded"
            val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                connectTimeout = 1500
                readTimeout = 1500
                setRequestProperty("User-Agent", "Mozilla/5.0")
            }
            if (conn.responseCode != 200) return null
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val root = JSONArray(body)
            val detectedSrc = root.optString(2, "")
            if (skipIfSameAsTarget && tl.startsWith("zh") && detectedSrc.startsWith("zh")) {
                return null
            }
            val segments = root.getJSONArray(0)
            val sb = StringBuilder()
            for (i in 0 until segments.length()) {
                val seg = segments.optJSONArray(i)
                if (seg != null && !seg.isNull(0)) {
                    sb.append(seg.getString(0))
                }
            }
            val out = sb.toString().trim()
            if (out.isNotEmpty() && out != text) out else null
        } catch (_: Exception) {
            null
        }
    }

    private fun fallbackOfflineTranslate(text: String, skipIfSameAsTarget: Boolean, onResult: (String?) -> Unit) {
        val explicit = when {
            text.any { it in '\u3040'..'\u309F' || it in '\u30A0'..'\u30FF' } -> TranslateLanguage.JAPANESE
            text.any { it in '\uAC00'..'\uD7AF' } -> TranslateLanguage.KOREAN
            else -> null
        }

        if (preferredSourceLang != "auto" || explicit != null) {
            val src = if (preferredSourceLang != "auto") {
                mapToMlKitLang(preferredSourceLang) ?: TranslateLanguage.JAPANESE
            } else {
                explicit!!
            }
            if (src == targetLang) {
                onResult(null)
                return
            }
            runMlKitClient(src, text, onResult)
            return
        }

        langIdentifier.identifyLanguage(text)
            .addOnSuccessListener { tag ->
                val detected = if (tag == "und") null else mapToMlKitLang(tag)
                if (detected == null || (skipIfSameAsTarget && detected == targetLang)) {
                    onResult(null)
                    return@addOnSuccessListener
                }
                runMlKitClient(detected, text, onResult)
            }
            .addOnFailureListener { onResult(null) }
    }

    private fun runMlKitClient(srcLang: String, text: String, onResult: (String?) -> Unit) {
        getOrPrepareOfflineTranslator(
            srcLang = srcLang,
            onReady = { client ->
                client.translate(text)
                    .addOnSuccessListener { translated ->
                        var out = translated.trim()
                        if (isTargetTraditionalZh && out.isNotEmpty()) {
                            out = toTraditionalChinese(out)
                        }
                        if (out.isNotEmpty() && out != text) {
                            synchronized(cache) { cache[text] = out }
                            onResult(out)
                        } else {
                            onResult(null)
                        }
                    }
                    .addOnFailureListener { onResult(null) }
            },
            onError = { onResult(null) }
        )
    }

    fun close() {
        netExecutor.shutdownNow()
        langIdentifier.close()
        translators.values.forEach { it.close() }
        translators.clear()
        readyPairs.clear()
    }
}
