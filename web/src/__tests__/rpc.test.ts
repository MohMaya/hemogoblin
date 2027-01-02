import { describe, expect, test } from 'bun:test';
import {
  createRpcClient,
  resolveDefaultTransport,
} from '../lib/rpc';
import { RpcClientError } from '../types/protocol';

describe('RPC default transport selection', () => {
  test('returns auth_required error transport on non-dev HTTP/HTTPS origins without a token', async () => {
    const httpTransport = resolveDefaultTransport({
      nativeBridge: null,
      token: null,
      protocol: 'http:',
      isViteDev: false,
    });
    expect(httpTransport.kind).toBe('http');

    const client = createRpcClient(httpTransport);
    let caught: unknown = null;
    try {
      await client.call('get_bootstrap', {});
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(RpcClientError);
    if (caught instanceof RpcClientError) {
      expect(caught.code).toBe('auth_required');
      expect(caught.message).toContain('token');
    }

    const httpsTransport = resolveDefaultTransport({
      nativeBridge: null,
      token: null,
      protocol: 'https:',
      isViteDev: false,
    });
    expect(httpsTransport.kind).toBe('http');
  });

  test('falls back to mock transport only in Vite dev mode or non-browser environments', () => {
    const devTransport = resolveDefaultTransport({
      nativeBridge: null,
      token: null,
      protocol: 'http:',
      isViteDev: true,
    });
    expect(devTransport.kind).toBe('mock');

    const testTransport = resolveDefaultTransport({
      nativeBridge: null,
      token: null,
      protocol: null,
      isViteDev: false,
    });
    expect(testTransport.kind).toBe('mock');
  });

  test('prefers native bridge and tokenized HTTP transport when present', () => {
    const nativeTransport = resolveDefaultTransport({
      nativeBridge: { postMessage: async () => ({ ok: true, result: {} }) },
      token: 'abc',
      protocol: 'linetap:',
      isViteDev: false,
    });
    expect(nativeTransport.kind).toBe('native');

    const tokenTransport = resolveDefaultTransport({
      nativeBridge: null,
      token: 'ephemeral-token',
      protocol: 'http:',
      isViteDev: false,
    });
    expect(tokenTransport.kind).toBe('http');
  });
});
