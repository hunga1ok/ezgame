import { describe, expect, it } from 'vitest';
import {
  createBridgeMessage,
  parseBridgeMessage,
  EZ_BRIDGE_NAMESPACE,
  EZ_BRIDGE_VERSION,
} from './index.js';

describe('@ezgame/bridge protocol', () => {
  it('creates and parses valid protocol envelopes', () => {
    const msg = createBridgeMessage('ez:score', { gameId: 'stack-tower', score: 42, delta: 1, bestScore: 42 }, 'ch-1');
    expect(msg.ns).toBe(EZ_BRIDGE_NAMESPACE);
    expect(msg.v).toBe(EZ_BRIDGE_VERSION);

    const parsedObj = parseBridgeMessage(msg);
    expect(parsedObj?.type).toBe('ez:score');
    expect(parsedObj?.channelId).toBe('ch-1');

    const parsedJson = parseBridgeMessage(JSON.stringify(msg));
    expect(parsedJson?.payload).toEqual(msg.payload);
  });

  it('rejects malformed or non-ezgame messages', () => {
    expect(parseBridgeMessage('not-json')).toBeNull();
    expect(parseBridgeMessage({ ns: 'other', v: 1, type: 'ez:score' })).toBeNull();
    expect(parseBridgeMessage({ ns: 'ezgame', v: 99, type: 'ez:score' })).toBeNull();
    expect(parseBridgeMessage(null)).toBeNull();
  });
});
