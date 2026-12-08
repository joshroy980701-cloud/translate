package com.joshroy.oshitranslate

import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.Translator
import com.google.mlkit.nl.translate.TranslatorOptions

class OfflineTranslator(
    sourceLangCode: String,
    private val glossary: Map<String, String>
) {
    private val translator: Translator

    init {
        val srcLang = when (sourceLangCode) {
            "en" -> TranslateLanguage.ENGLISH
            "ko" -> TranslateLanguage.KOREAN
            else -> TranslateLanguage.JAPANESE
        }
        val options = TranslatorOptions.Builder()
            .setSourceLanguage(srcLang)
            .setTargetLanguage(TranslateLanguage.CHINESE)
            .build()
        translator = Translation.getClient(options)
    }

    fun prepareModel(onReady: () -> Unit, onError: (String) -> Unit) {
        val conditions = DownloadConditions.Builder().build()
        translator.downloadModelIfNeeded(conditions)
            .addOnSuccessListener { onReady() }
            .addOnFailureListener { e -> onError(e.message ?: "離線語言包下載失敗") }
    }

    fun translate(rawText: String, onResult: (String) -> Unit) {
        var processed = rawText.trim()
        if (processed.isEmpty()) return

        for ((k, v) in glossary) {
            if (k.isNotBlank()) {
                processed = processed.replace(k, v)
            }
        }

        translator.translate(processed)
            .addOnSuccessListener { translated ->
                onResult(translated)
            }
            .addOnFailureListener {
                onResult(processed)
            }
    }

    fun close() {
        translator.close()
    }
}
