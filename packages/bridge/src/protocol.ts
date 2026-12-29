import type {
  GameManifest,
  GameOverPayload,
  HapticStyle,
  HostInitConfig,
  ThemeTokens,
} from '@ezgame/core';

export const EZ_BRIDGE_NAMESPACE = 'ezgame';
export const EZ_BRIDGE_VERSION = 1 as const;

export type GameToHostEventMap = {
  'ez:ready': { gameId: string; version: string; manifest?: GameManifest };
  'ez:start': { gameId: string; seed: string };
  'ez:score': { gameId: string; score: number; delta: number; bestScore: number };
  'ez:gameover': GameOverPayload & { gameId: string };
  'ez:state': { gameId: string; state: string };
  'ez:save': { gameId: string; payload: unknown };
  'ez:haptic': { style: HapticStyle };
  'ez:ad:request': { requestId: string; placement: string };
  'ez:analytics': { gameId: string; event: string; props?: Record<string, unknown> };
};

export type HostToGameCommandMap = {
  'ez:init': HostInitConfig;
  'ez:start': Record<string, never>;
  'ez:pause': Record<string, never>;
  'ez:resume': Record<string, never>;
  'ez:restart': { seed?: string };
  'ez:mute': { muted: boolean };
  'ez:theme': { theme: string | Partial<ThemeTokens> };
  'ez:ad:result': { requestId: string; rewarded: boolean };
};

export type GameToHostType = keyof GameToHostEventMap;
export type HostToGameType = keyof HostToGameCommandMap;

export interface EzBridgeMessage<T extends string = string, P = unknown> {
  ns: typeof EZ_BRIDGE_NAMESPACE;
  v: typeof EZ_BRIDGE_VERSION;
  type: T;
  channelId?: string;
  payload: P;
  ts: number;
}

export function createBridgeMessage<T extends string, P>(
  type: T,
  payload: P,
  channelId?: string,
): EzBridgeMessage<T, P> {
  return {
    ns: EZ_BRIDGE_NAMESPACE,
    v: EZ_BRIDGE_VERSION,
    type,
    channelId,
    payload,
    ts: Date.now(),
  };
}

export function parseBridgeMessage(raw: unknown): EzBridgeMessage | null {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    if (!raw.startsWith('{')) return null;
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object') return null;
  const candidate = obj as Record<string, unknown>;
  if (
    candidate.ns !== EZ_BRIDGE_NAMESPACE ||
    candidate.v !== EZ_BRIDGE_VERSION ||
    typeof candidate.type !== 'string'
  ) {
    return null;
  }
  return {
    ns: EZ_BRIDGE_NAMESPACE,
    v: EZ_BRIDGE_VERSION,
    type: candidate.type,
    channelId: typeof candidate.channelId === 'string' ? candidate.channelId : undefined,
    payload: candidate.payload,
    ts: typeof candidate.ts === 'number' ? candidate.ts : Date.now(),
  };
}
