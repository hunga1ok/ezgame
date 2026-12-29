import {
  createBridgeMessage,
  parseBridgeMessage,
  type EzBridgeMessage,
  type GameToHostEventMap,
  type GameToHostType,
  type HostToGameCommandMap,
  type HostToGameType,
} from './protocol.js';

export type TransportKind =
  | 'iframe'
  | 'ios-wkwebview'
  | 'android-webview'
  | 'react-native-webview'
  | 'flutter-webview'
  | 'standalone';

interface NativeWindow extends Window {
  webkit?: {
    messageHandlers?: {
      ezgame?: { postMessage(msg: unknown): void };
    };
  };
  EzGameAndroid?: { postMessage(msg: string): void };
  ReactNativeWebView?: { postMessage(msg: string): void };
  EzGameFlutter?: { postMessage(msg: string): void };
  __ezgameReceive?: (raw: unknown) => void;
}

export interface GameBridge {
  readonly transport: TransportKind;
  readonly channelId?: string;
  emit<T extends GameToHostType>(type: T, payload: GameToHostEventMap[T]): void;
  on<T extends HostToGameType>(
    type: T,
    handler: (payload: HostToGameCommandMap[T]) => void,
  ): () => void;
  destroy(): void;
}

export function detectTransport(win: Window | undefined = typeof window !== 'undefined' ? window : undefined): TransportKind {
  if (!win) return 'standalone';
  const w = win as NativeWindow;
  if (w.webkit?.messageHandlers?.ezgame) return 'ios-wkwebview';
  if (w.EzGameAndroid?.postMessage) return 'android-webview';
  if (w.ReactNativeWebView?.postMessage) return 'react-native-webview';
  if (w.EzGameFlutter?.postMessage) return 'flutter-webview';
  try {
    if (w.parent && w.parent !== w) return 'iframe';
  } catch {
    return 'iframe';
  }
  return 'standalone';
}

export function createGameBridge(options?: {
  channelId?: string;
  targetOrigin?: string;
  win?: Window;
}): GameBridge {
  const win = (options?.win ?? (typeof window !== 'undefined' ? window : undefined)) as
    | NativeWindow
    | undefined;
  const transport = detectTransport(win);
  const channelId = options?.channelId ?? readChannelIdFromUrl(win);
  const targetOrigin = options?.targetOrigin ?? '*';

  const listeners = new Map<string, Set<(payload: unknown) => void>>();

  const dispatchIncoming = (raw: unknown) => {
    const msg = parseBridgeMessage(raw);
    if (!msg) return;
    if (channelId && msg.channelId && msg.channelId !== channelId) return;
    const handlers = listeners.get(msg.type);
    if (!handlers) return;
    for (const h of handlers) {
      h(msg.payload);
    }
  };

  const onWindowMessage = (event: MessageEvent) => {
    dispatchIncoming(event.data);
  };

  if (win) {
    win.addEventListener('message', onWindowMessage);
    // Standard hook invoked by iOS/Android/Flutter/RN evaluateJavaScript
    win.__ezgameReceive = dispatchIncoming;
  }

  function sendEnvelope(envelope: EzBridgeMessage): void {
    if (!win) return;
    const serialized = JSON.stringify(envelope);
    switch (transport) {
      case 'ios-wkwebview':
        win.webkit?.messageHandlers?.ezgame?.postMessage(serialized);
        break;
      case 'android-webview':
        win.EzGameAndroid?.postMessage(serialized);
        break;
      case 'react-native-webview':
        win.ReactNativeWebView?.postMessage(serialized);
        break;
      case 'flutter-webview':
        win.EzGameFlutter?.postMessage(serialized);
        break;
      case 'iframe':
        win.parent.postMessage(envelope, targetOrigin);
        break;
      case 'standalone':
        break;
    }
  }

  return {
    transport,
    channelId,
    emit(type, payload) {
      sendEnvelope(createBridgeMessage(type, payload, channelId));
    },
    on(type, handler) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      const wrapped = handler as (payload: unknown) => void;
      set.add(wrapped);
      return () => {
        set?.delete(wrapped);
      };
    },
    destroy() {
      if (win) {
        win.removeEventListener('message', onWindowMessage);
        if (win.__ezgameReceive === dispatchIncoming) {
          delete win.__ezgameReceive;
        }
      }
      listeners.clear();
    },
  };
}

function readChannelIdFromUrl(win?: Window): string | undefined {
  if (!win) return undefined;
  try {
    const params = new URLSearchParams(win.location.search);
    return params.get('channel') ?? undefined;
  } catch {
    return undefined;
  }
}
