import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:webview_flutter/webview_flutter.dart';

/// Lightweight Flutter widget wrapping webview_flutter with the EzBridge JSChannel.
class EzGameView extends StatefulWidget {
  final String gameUrl;
  final void Function(String type, Map<String, dynamic> payload)? onEvent;

  const EzGameView({super.key, required this.gameUrl, this.onEvent});

  @override
  State<EzGameView> createState() => _EzGameViewState();
}

class _EzGameViewState extends State<EzGameView> {
  late final WebViewController _controller;

  @override
  void initState() {
    super.initState();
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..addJavaScriptChannel(
        'EzGameFlutter',
        onMessageReceived: (JavaScriptMessage msg) {
          final decoded = jsonDecode(msg.message) as Map<String, dynamic>;
          final type = decoded['type'] as String? ?? '';
          final payload = (decoded['payload'] as Map<String, dynamic>?) ?? {};
          if (type == 'ez:haptic') {
            HapticFeedback.lightImpact();
          }
          widget.onEvent?.call(type, payload);
        },
      )
      ..loadRequest(Uri.parse(widget.gameUrl));
  }

  @override
  Widget build(BuildContext context) {
    return WebViewWidget(controller: _controller);
  }
}
