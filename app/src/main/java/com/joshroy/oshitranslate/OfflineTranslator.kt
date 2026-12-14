package com.joshroy.oshitranslate

import android.icu.text.Transliterator
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.nl.languageid.LanguageIdentification
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.Translator
import com.google.mlkit.nl.translate.TranslatorOptions
import java.util.concurrent.ConcurrentHashMap

class OfflineTranslator(
    private val preferredSourceLang: String,
    targetLangCode: String,
    private val glossary: Map<String, String>
) {
    private val targetLang: String = mapToMlKitLang(targetLangCode) ?: TranslateLanguage.CHINESE
    private val isTargetTraditionalZh: Boolean = targetLang == TranslateLanguage.CHINESE
    private val langIdentifier = LanguageIdentification.getClient()
    private val translators = ConcurrentHashMap<String, Translator>()
    private val readyPairs = ConcurrentHashMap.newKeySet<String>()

    private val s2tTransliterator: Transliterator? = try {
        Transliterator.getInstance("Simplified-Traditional")
    } catch (_: Exception) {
        null
    }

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
        "高清" to "高畫質",
        "服务器" to "伺服器",
        "账号" to "帳號",
        "链接" to "連結"
    )

    private val cache = object : LinkedHashMap<String, String>(150, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, String>?): Boolean {
            return size > 150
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

    private fun detectExplicitScriptLang(text: String): String? {
        if (text.any { it in '\u3040'..'\u309F' || it in '\u30A0'..'\u30FF' }) {
            return TranslateLanguage.JAPANESE
        }
        if (text.any { it in '\uAC00'..'\uD7AF' }) {
            return TranslateLanguage.KOREAN
        }
        return null
    }

    private fun toTraditionalChinese(text: String): String {
        var result = text
        for ((sc, tc) in twTermReplacements) {
            if (result.contains(sc)) {
                result = result.replace(sc, tc)
            }
        }
        return try {
            s2tTransliterator?.transliterate(result) ?: result
        } catch (_: Exception) {
            result
        }
    }

    private fun sanitizeInputText(raw: String): String {
        return raw
            .replace(Regex("[♡♥🔁💬📊⋮•▶■□◆◇★☆]+"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
    }

    fun prepareDefaultModel(onReady: () -> Unit, onError: (String) -> Unit) {
        if (preferredSourceLang != "auto") {
            val fixedSrc = mapToMlKitLang(preferredSourceLang) ?: TranslateLanguage.JAPANESE
            if (fixedSrc == targetLang) {
                onReady()
                return
            }
            getOrPrepareTranslator(fixedSrc, onReady = { onReady() }, onError = onError)
            return
        }

        val candidates = listOf(TranslateLanguage.ENGLISH, TranslateLanguage.JAPANESE)
            .filter { it != targetLang }

        if (candidates.isEmpty()) {
            onReady()
            return
        }

        var remaining = candidates.size
        var hasReportedError = false
        for (src in candidates) {
            getOrPrepareTranslator(
                srcLang = src,
                onReady = {
                    remaining--
                    if (remaining <= 0 && !hasReportedError) {
                        onReady()
                    }
                },
                onError = { err ->
                    if (!hasReportedError) {
                        hasReportedError = true
                        onError(err)
                    }
                }
            )
        }
    }

    private fun getOrPrepareTranslator(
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

        val conditions = DownloadConditions.Builder().build()
        client.downloadModelIfNeeded(conditions)
            .addOnSuccessListener {
                readyPairs.add(key)
                onReady(client)
            }
            .addOnFailureListener { e ->
                onError?.invoke(e.message ?: "離線字典下載失敗")
            }
    }

    fun translateSmart(rawText: String, skipIfSameAsTarget: Boolean = true, onResult: (String?) -> Unit) {
        val cleaned = sanitizeInputText(rawText)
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

        if (preferredSourceLang != "auto") {
            val fixedSrc = mapToMlKitLang(preferredSourceLang) ?: TranslateLanguage.JAPANESE
            if (fixedSrc == targetLang) {
                onResult(null)
                return
            }
            executeTranslate(fixedSrc, cleaned, onResult)
            return
        }

        val explicitScript = detectExplicitScriptLang(cleaned)
        if (explicitScript != null && explicitScript != targetLang) {
            executeTranslate(explicitScript, cleaned, onResult)
            return
        }

        langIdentifier.identifyLanguage(cleaned)
            .addOnSuccessListener { detectedTag ->
                val detectedLang = if (detectedTag == "und") null else mapToMlKitLang(detectedTag)
                if (detectedLang == null) {
                    onResult(null)
                    return@addOnSuccessListener
                }
                if (skipIfSameAsTarget && detectedLang == targetLang) {
                    onResult(null)
                    return@addOnSuccessListener
                }
                executeTranslate(detectedLang, cleaned, onResult)
            }
            .addOnFailureListener {
                onResult(null)
            }
    }

    private fun executeTranslate(srcLang: String, text: String, onResult: (String?) -> Unit) {
        var processed = text
        for ((k, v) in glossary) {
            if (k.isNotBlank()) {
                processed = processed.replace(k, v)
            }
        }

        getOrPrepareTranslator(
            srcLang = srcLang,
            onReady = { client ->
                client.translate(processed)
                    .addOnSuccessListener { translated ->
                        var finalOut = translated.trim()
                        if (isTargetTraditionalZh && finalOut.isNotEmpty()) {
                            finalOut = toTraditionalChinese(finalOut)
                        }
                        if (finalOut.isNotEmpty() && finalOut != text) {
                            synchronized(cache) {
                                cache[text] = finalOut
                            }
                            onResult(finalOut)
                        } else {
                            onResult(null)
                        }
                    }
                    .addOnFailureListener {
                        onResult(null)
                    }
            },
            onError = { onResult(null) }
        )
    }

    fun close() {
        langIdentifier.close()
        translators.values.forEach { it.close() }
        translators.clear()
        readyPairs.clear()
    }
}
