import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAgentWebsocketUrl } from '../src/utils';
import { FishjamAgent } from '../src/agent';
import { FishjamClient } from '../src/client';
import type { RoomId } from '../src/types';

describe('getAgentWebsocketUrl', () => {
  it('swaps the peer socket suffix for the agent one when peer_websocket_url is present', () => {
    expect(
      getAgentWebsocketUrl({ fishjamId: 'test-id', managementToken: 't' }, 'wss://media-node/socket/peer/websocket')
    ).toBe('wss://media-node/socket/agent/websocket');
  });

  it('normalizes an http(s) peer_websocket_url to ws(s)', () => {
    expect(
      getAgentWebsocketUrl(
        { fishjamId: 'test-id', managementToken: 't' },
        'http://localhost:5000/socket/peer/websocket'
      )
    ).toBe('ws://localhost:5000/socket/agent/websocket');
  });

  it('prepends https:// when the server returns a scheme-less peer_websocket_url', () => {
    expect(
      getAgentWebsocketUrl(
        { fishjamId: 'test-id', managementToken: 't' },
        'cloud.fishjam.work/api/v1/connect/abc123/socket/peer/websocket'
      )
    ).toBe('wss://cloud.fishjam.work/api/v1/connect/abc123/socket/agent/websocket');
  });

  it('preserves a path prefix while swapping the suffix', () => {
    expect(
      getAgentWebsocketUrl(
        { fishjamId: 'test-id', managementToken: 't' },
        'wss://host/tenant-123/socket/peer/websocket'
      )
    ).toBe('wss://host/tenant-123/socket/agent/websocket');
  });

  it('falls back to deriving from a plain fishjamId when peer_websocket_url is absent', () => {
    expect(getAgentWebsocketUrl({ fishjamId: 'test-id', managementToken: 't' })).toBe(
      'wss://fishjam.io/api/v1/connect/test-id/socket/agent/websocket'
    );
  });

  it('falls back to deriving from a full Fishjam URL when peer_websocket_url is absent', () => {
    expect(
      getAgentWebsocketUrl({ fishjamId: 'http://localhost:4000/api/v1/connect/local-id', managementToken: 't' })
    ).toBe('ws://localhost:4000/api/v1/connect/local-id/socket/agent/websocket');
  });
});

type MessageLike = { data: Uint8Array | ArrayBuffer };

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];

  binaryType = 'blob';
  onopen: (() => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onmessage: ((event: MessageLike) => void) | null = null;
  close = vi.fn();

  constructor(public readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  send() {}
}

const config = { fishjamId: 'test-id', managementToken: 'test-token' };

describe('FishjamAgent connection', () => {
  beforeEach(() => {
    FakeWebSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeWebSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('connects to the agent socket derived from peer_websocket_url', () => {
    new FishjamAgent(config, 'token', undefined, 'wss://media-node/socket/peer/websocket');
    expect(FakeWebSocket.instances.at(-1)?.url).toBe('wss://media-node/socket/agent/websocket');
  });

  it('resolves awaitConnected once the socket opens', async () => {
    const agent = new FishjamAgent(config, 'token');
    FakeWebSocket.instances.at(-1)?.onopen?.();
    await expect(agent.awaitConnected()).resolves.toBeUndefined();
  });

  it('rejects awaitConnected when the socket closes before connecting', async () => {
    const agent = new FishjamAgent(config, 'token');
    FakeWebSocket.instances.at(-1)?.onclose?.({ code: 1006, reason: 'not found' });
    await expect(agent.awaitConnected()).rejects.toThrow(/closed before connecting/);
  });
});

describe('createAgent connection URL', () => {
  const agentPeer = {
    id: 'agent-1',
    metadata: {},
    status: 'disconnected',
    subscribeMode: 'auto',
    subscriptions: {},
    tracks: [],
    type: 'agent',
  };

  // Stubs the add-peer response, runs createAgent and returns the URL its WebSocket was opened with.
  const connectAgent = async ({ connectUrl, peerWebsocketUrl }: { connectUrl?: string; peerWebsocketUrl?: string }) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              data: { peer: { ...agentPeer, connectUrl }, token: 'agent-token', peer_websocket_url: peerWebsocketUrl },
            }),
            { status: 201, headers: { 'content-type': 'application/json' } }
          )
      )
    );

    const pending = new FishjamClient(config).createAgent('room-1' as RoomId);
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
    FakeWebSocket.instances[0].onopen?.();
    await pending;

    return FakeWebSocket.instances[0].url;
  };

  beforeEach(() => {
    FakeWebSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeWebSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('connects to connectUrl as is', async () => {
    const url = await connectAgent({
      connectUrl: 'wss://media.example.com/socket/agent/websocket',
      peerWebsocketUrl: 'other.example.com/socket/peer/websocket',
    });

    expect(url).toBe('wss://media.example.com/socket/agent/websocket');
  });

  it('does not rewrite the scheme, path or query of a ws:// connectUrl', async () => {
    const url = await connectAgent({ connectUrl: 'ws://localhost:5002/socket/peer/websocket?region=local' });

    expect(url).toBe('ws://localhost:5002/socket/peer/websocket?region=local');
  });

  it('falls back to peer_websocket_url when connectUrl is missing', async () => {
    const url = await connectAgent({ peerWebsocketUrl: 'media.example.com/socket/peer/websocket' });

    expect(url).toBe('wss://media.example.com/socket/agent/websocket');
  });

  it('falls back to peer_websocket_url when connectUrl is empty', async () => {
    const url = await connectAgent({
      connectUrl: '',
      peerWebsocketUrl: 'media.example.com/socket/peer/websocket',
    });

    expect(url).toBe('wss://media.example.com/socket/agent/websocket');
  });

  it('falls back to the Fishjam URL when neither URL is returned', async () => {
    const url = await connectAgent({});

    expect(url).toBe('wss://fishjam.io/api/v1/connect/test-id/socket/agent/websocket');
  });
});
