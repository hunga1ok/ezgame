import SwiftUI
import WebKit
import UIKit

/// Minimal SwiftUI WebView wrapper for embedding any ezgame hosted URL on iOS.
/// Automatically handles EzBridge events (haptics, score, gameOver) and host commands.
public struct EzGameWebView: UIViewRepresentable {
    public let url: URL
    public var onEvent: ((String, [String: Any]) -> Void)?

    public init(url: URL, onEvent: ((String, [String: Any]) -> Void)? = nil) {
        self.url = url
        self.onEvent = onEvent
    }

    public func makeCoordinator() -> Coordinator {
        Coordinator(onEvent: onEvent)
    }

    public func makeUIView(context: Context) -> WKWebView {
        let contentController = WKUserContentController()
        contentController.add(context.coordinator, name: "ezgame")

        let config = WKWebViewConfiguration()
        config.userContentController = contentController
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.scrollView.isScrollEnabled = false
        webView.scrollView.bounces = false
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.load(URLRequest(url: url))
        return webView
    }

    public func updateUIView(_ uiView: WKWebView, context: Context) {}

    public final class Coordinator: NSObject, WKScriptMessageHandler {
        private let onEvent: ((String, [String: Any]) -> Void)?

        init(onEvent: ((String, [String: Any]) -> Void)?) {
            self.onEvent = onEvent
        }

        public func userContentController(
            _ userContentController: WKUserContentController,
            didReceive message: WKScriptMessage
        ) {
            guard message.name == "ezgame",
                  let body = message.body as? String,
                  let data = body.data(using: .utf8),
                  let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let type = json["type"] as? String else { return }

            let payload = json["payload"] as? [String: Any] ?? [:]

            if type == "ez:haptic" {
                let style = payload["style"] as? String ?? "light"
                triggerHaptic(style)
            }
            onEvent?(type, payload)
        }

        private func triggerHaptic(_ style: String) {
            switch style {
            case "heavy": UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
            case "medium": UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "error": UINotificationFeedbackGenerator().notificationOccurred(.error)
            default: UIImpactFeedbackGenerator(style: .light).impactOccurred()
            }
        }
    }
}
