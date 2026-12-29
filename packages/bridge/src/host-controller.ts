import type { HostInitConfig, ThemeTokens } from '@ezgame/core';
import {
  createBridgeMessage,
  parseBridgeMessage,
  type EzBridgeMessage,
  type GameToHostEventMap,
  type GameToHostType,
  type HostToGameCommandMap,
  type HostToGameType,
} from './protocol.js';

export interface HostControllerOptions {
  channelId?: string;
  targetOrigin?: string;
}

export type AnyGameEventListener = (msg: EzBridgeMessage) => void;

export interface HostController {
  readonly channelId?: string;
  send<T extends HostToGameType>(type: T, payload: HostToGameCommandMap[T]): void;
  init(config: HostInitConfig): void;
  start(): void;
  pause(): void;
  resume(): void;
  restart(seed?: string): void;
  setMuted(muted: boolean): void;
  setTheme(theme: string | Partial<ThemeTokens>): void;
  respondAd(requestId: string, rewarded: boolean): void;
  on<T extends GameToHostType>(
    type: T,
    handler: (payload: GameToHostEventMap[T], raw: EzBridgeMessage) => void,
  ): () => void;
  onAny(handler: AnyGameEventListener): () => void;
  destroy(): void;
}

export function createHostController(
  iframe: HTMLIFrameElement,
  options?: HostControllerOptions,
): HostController {
  const channelId = options?.channelId;
  const targetOrigin = options?.targetOrigin ?? '*';
  const typedListeners = new Map<
    string,
    Set<(payload: unknown, raw: EzBridgeMessage) => void>
  >();
  const anyListeners = new Set<AnyGameEventListener>();

  const onMessage = (event: MessageEvent) => {
    if (iframe.contentWindow && event.source !== iframe.contentWindow) return;
    if (targetOrigin !== '*' && event.origin !== targetOrigin) return;
    const msg = parseBridgeMessage(event.data);
    if (!msg) return;
    if (channelId && msg.channelId && msg.channelId !== channelId) return;

    for (const listener of anyListeners) {
      listener(msg);
    }
    const set = typedListeners.get(msg.type);
    if (set) {
      for (const h of set) {
        h(msg.payload, msg);
      }
    }
  };

  window.addEventListener('message', onMessage);

  const send = <T extends HostToGameType>(type: T, payload: HostToGameCommandMap[T]) => {
    iframe.contentWindow?.postMessage(createBridgeMessage(type, payload, channelId), targetOrigin);
  };

  return {
    channelId,
    send,
    init(config) {
      send('ez:init', config);
    },
    start() {
      send('ez:start', {});
    },
    pause() {
      send('ez:pause', {});
    },
    resume() {
      send('ez:resume', {});
    },
    restart(seed) {
      send('ez:restart', { seed });
    },
    setMuted(muted) {
      send('ez:mute', { muted });
    },
    setTheme(theme) {
      send('ez:theme', { theme });
    },
    respondAd(requestId, rewarded) {
      send('ez:ad:result', { requestId, rewarded });
    },
    on(type, handler) {
      let set = typedListeners.get(type);
      if (!set) {
        set = new Set();
        typedListeners.set(type, set);
      }
      const wrapped = handler as (payload: unknown, raw: EzBridgeMessage) => void;
      set.add(wrapped);
      return () => set?.delete(wrapped);
    },
    onAny(handler) {
      anyListeners.add(handler);
      return () => anyListeners.delete(handler);
    },
    destroy() {
      window.removeEventListener('message', onMessage);
      typedListeners.clear();
      anyListeners.clear();
    },
  };
}
