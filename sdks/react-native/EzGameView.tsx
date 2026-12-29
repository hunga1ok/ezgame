import React, { useRef } from 'react';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

export interface EzGameViewProps {
  url: string;
  onEvent?: (type: string, payload: Record<string, unknown>) => void;
}

/**
 * Drop-in React Native WebView wrapper wired to the EzBridge protocol.
 */
export function EzGameView({ url, onEvent }: EzGameViewProps) {
  const ref = useRef<WebView>(null);

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg?.ns === 'ezgame' && typeof msg.type === 'string') {
        onEvent?.(msg.type, msg.payload ?? {});
      }
    } catch {
      // Ignore non-ezgame messages
    }
  };

  return (
    <WebView
      ref={ref}
      source={{ uri: url }}
      onMessage={handleMessage}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      style={{ flex: 1, backgroundColor: 'transparent' }}
    />
  );
}
