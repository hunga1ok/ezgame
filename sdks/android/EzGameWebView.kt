package dev.ezgame.sdk

import android.annotation.SuppressLint
import android.content.Context
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject

/**
 * Lightweight Android WebView helper for embedding any ezgame hosted game URL.
 */
object EzGameWebView {
    @SuppressLint("SetJavaScriptEnabled")
    fun attach(
        webView: WebView,
        gameUrl: String,
        onEvent: (type: String, payload: JSONObject) -> Unit
    ) {
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
        }
        webView.addJavascriptInterface(
            object {
                @JavascriptInterface
                fun postMessage(raw: String) {
                    val json = JSONObject(raw)
                    val type = json.optString("type")
                    val payload = json.optJSONObject("payload") ?: JSONObject()
                    webView.post { onEvent(type, payload) }
                }
            },
            "EzGameAndroid"
        )
        webView.loadUrl(gameUrl)
    }

    fun sendCommand(webView: WebView, type: String, payload: JSONObject = JSONObject()) {
        val envelope = JSONObject().apply {
            put("ns", "ezgame")
            put("v", 1)
            put("type", type)
            put("payload", payload)
            put("ts", System.currentTimeMillis())
        }
        val escaped = JSONObject.quote(envelope.toString())
        webView.evaluateJavascript("window.__ezgameReceive && window.__ezgameReceive($escaped);", null)
    }
}
