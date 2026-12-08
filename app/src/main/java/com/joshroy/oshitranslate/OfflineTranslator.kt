package com.joshroy.oshitranslate

import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.nl.languageid.LanguageIdentification
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.Translator
import com.google.mlkit.nl.translate.TranslatorOptions
import java.util.concurrent.ConcurrentHashMap

class OfflineTranslator(
    private val preferredSourceLang: String, // "auto", "ja", "en", "ko"
    targetLangCode: String,                  // "zh", "en", "ja", "ko"
    private val glossary: Map<String, String>
) {
    private val targetLang: String = mapToMlKitLang(targetLangCode) ?: TranslateLanguage.CHINESE
    private val langIdentifier = LanguageIdentification.getClient()
    private val translators = ConcurrentHashMap<String, Translator>()
    private val readyPairs = ConcurrentHashMap.newKeySet<String>()

    // 120 筆近期譯文快取，滑動時重複出現的貼文秒出結果不重複運算
    private val cache = object : LinkedHashMap<String, String>(128, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, String>?): Boolean {
            return size > 120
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

    fun prepareDefaultModel(onReady: () -> Unit, onError: (String) -> Unit) {
        val initialSrc = if (preferredSourceLang == "auto") {
            if (targetLang == TranslateLanguage.ENGLISH) TranslateLanguage.JAPANESE else TranslateLanguage.ENGLISH
        } else {
            mapToMlKitLang(preferredSourceLang) ?: TranslateLanguage.JAPANESE
        }

        if (initialSrc == targetLang) {
            onReady()
            return
        }

        getOrPrepareTranslator(initialSrc, onReady = { onReady() }, onError = onError)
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
        val cleaned = rawText.trim()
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

        // 自動語言偵測模式：離線判斷貼文語言
        langIdentifier.identifyLanguage(cleaned)
            .addOnSuccessListener { detectedTag ->
                val detectedLang = if (detectedTag == "und") null else mapToMlKitLang(detectedTag)
                if (detectedLang == null) {
                    onResult(null)
                    return@addOnSuccessListener
                }
                // 若貼文本身已經是設定的目標語言（例如滑到中文貼文），直接略過不洗版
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
                        val finalOut = translated.trim()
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
