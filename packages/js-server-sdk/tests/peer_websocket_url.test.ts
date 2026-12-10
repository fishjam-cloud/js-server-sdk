import { describe, it, expect, vi, afterEach } from 'vitest';
import { FishjamClient } from '../src/client';
import type { RoomId } from '../src/types';

const makeClient = () =>
  new FishjamClient({ fishjamId: 'https://fishjam.test/api/v1/connect/x', managementToken: 'tok' });

const peer = {
  id: 'p1',
  metadata: {},
  status: 'disconnected',
  subscribeMode: 'auto',
  subscriptions: {},
  tracks: [],
  type: 'webrtc',
};

const stubAddPeer = (peerWebsocketUrl?: string) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify({ data: { peer, token: 't1', peer_websocket_url: peerWebsocketUrl } }), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        })
    )
  );

describe('createPeer peerWebsocketUrl', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the websocket URL the server assigned to the peer', async () => {
    stubAddPeer('wss://media-node/socket/peer/websocket');

    const { peerWebsocketUrl } = await makeClient().createPeer('room-1' as RoomId);

    expect(peerWebsocketUrl).toBe('wss://media-node/socket/peer/websocket');
  });

  it('normalizes an http(s) URL to ws(s)', async () => {
    stubAddPeer('http://localhost:5000/socket/peer/websocket');

    const { peerWebsocketUrl } = await makeClient().createPeer('room-1' as RoomId);

    expect(peerWebsocketUrl).toBe('ws://localhost:5000/socket/peer/websocket');
  });

  it('prepends wss:// when the server returns a scheme-less URL', async () => {
    stubAddPeer('media-node.fishjam.io/socket/peer/websocket');

    const { peerWebsocketUrl } = await makeClient().createPeer('room-1' as RoomId);

    expect(peerWebsocketUrl).toBe('wss://media-node.fishjam.io/socket/peer/websocket');
  });

  it('is undefined when the server does not return one', async () => {
    stubAddPeer(undefined);

    const { peerWebsocketUrl } = await makeClient().createPeer('room-1' as RoomId);

    expect(peerWebsocketUrl).toBeUndefined();
  });

  it('is undefined when the server returns an empty string', async () => {
    stubAddPeer('');

    const { peerWebsocketUrl } = await makeClient().createPeer('room-1' as RoomId);

    expect(peerWebsocketUrl).toBeUndefined();
  });
});
