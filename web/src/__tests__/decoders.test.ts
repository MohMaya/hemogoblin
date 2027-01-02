import { describe, expect, test } from 'bun:test';
import {
  DecodeError,
  decodeBootstrapResult,
  decodeListToolsResult,
  decodePushEvent,
  decodeRpcEnvelope,
  decodeString,
} from '../lib/decoders';
import { createMockRawTransport, createRpcClient } from '../lib/rpc';
import { RpcClientError } from '../types/protocol';

describe('RPC runtime decoders', () => {
  test('decodes valid ok and error envelopes', () => {
    const okEnv = decodeRpcEnvelope({ ok: true, result: 'hello' }, decodeString);
    expect(okEnv).toEqual({ ok: true, result: 'hello' });

    const errEnv = decodeRpcEnvelope(
      {
        ok: false,
        error: { code: 'validation_error', message: 'Invalid port', field: 'port' },
      },
      decodeString,
    );
    expect(errEnv).toEqual({
      ok: false,
      error: { code: 'validation_error', message: 'Invalid port', field: 'port' },
    });

    const timeoutEnv = decodeRpcEnvelope(
      {
        ok: false,
        error: { code: 'timeout', message: 'Control RPC timed out.', field: null },
      },
      decodeString,
    );
    expect(timeoutEnv).toEqual({
      ok: false,
      error: { code: 'timeout', message: 'Control RPC timed out.', field: null },
    });

    const unavailEnv = decodeRpcEnvelope(
      {
        ok: false,
        error: { code: 'unavailable', message: 'Control RPC worker is not running.', field: null },
      },
      decodeString,
    );
    expect(unavailEnv).toEqual({
      ok: false,
      error: { code: 'unavailable', message: 'Control RPC worker is not running.', field: null },
    });
  });

  test('rejects malformed envelopes and unknown error codes with exact path', () => {
    expect(() => decodeRpcEnvelope(null, decodeString)).toThrow(DecodeError);
    expect(() => decodeRpcEnvelope({ ok: 'yes', result: 'x' }, decodeString)).toThrow(
      /envelope\.ok/,
    );
    expect(() =>
      decodeRpcEnvelope(
        { ok: false, error: { code: 'bogus_code', message: 'bad', field: null } },
        decodeString,
      ),
    ).toThrow(/envelope\.error\.code/);
    expect(() => decodeRpcEnvelope({ ok: true, result: 42 }, decodeString)).toThrow(
      /envelope\.result/,
    );
  });

  test('rejects malformed bootstrap and tools payloads', () => {
    expect(() => decodeBootstrapResult({ version: 123 })).toThrow(/get_bootstrap\.version/);
    expect(() =>
      decodeListToolsResult({
        profile: 'default',
        profile_mode: 'invalid_mode',
      }),
    ).toThrow(/list_tools\.profile_mode/);
  });

  test('decodes all 5 push event variants and ignores unknown future event names', () => {
    const stateEv = decodePushEvent({
      event: 'state_changed',
      payload: {
        revision: 3,
        catalog_revision: 2,
        event_revision: 5,
        needs_attention_count: 1,
        active_tools: 12,
        listening: true,
      },
    });
    expect(stateEv?.event).toBe('state_changed');

    const navEv = decodePushEvent({
      event: 'navigate',
      payload: { tab: 'settings', action: null },
    });
    expect(navEv).toEqual({ event: 'navigate', payload: { tab: 'settings', action: null } });

    const themeEv = decodePushEvent({
      event: 'appearance_changed',
      payload: { theme: 'light' },
    });
    expect(themeEv).toEqual({ event: 'appearance_changed', payload: { theme: 'light' } });

    const oauthEv = decodePushEvent({
      event: 'oauth_update',
      payload: {
        server_id: 'linear_work',
        status: 'connected',
        auth_status: 'authenticated',
        auth_url: null,
        message: 'Signed in',
      },
    });
    expect(oauthEv?.event).toBe('oauth_update');

    const unknownEv = decodePushEvent({
      event: 'future_event_v2',
      payload: { hello: 'world' },
    });
    expect(unknownEv).toBeNull();

    expect(() =>
      decodePushEvent({
        event: 'navigate',
        payload: { tab: 'nonexistent', action: null },
      }),
    ).toThrow(/payload\.tab/);
  });

  test('RpcClient converts error envelopes into typed RpcClientError', async () => {
    const client = createRpcClient(createMockRawTransport());
    let caught: unknown = null;
    try {
      await client.call('delete_server', { id: 'does_not_exist' });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(RpcClientError);
    if (caught instanceof RpcClientError) {
      expect(caught.code).toBe('not_found');
    }
  });

  test('every control-plane method round-trips through strict runtime decoders cleanly', async () => {
    const client = createRpcClient(createMockRawTransport());
    expect((await client.call('get_bootstrap', {})).version).toBeTruthy();
    expect((await client.call('get_diagnostics', {})).uptime_ms).toBeGreaterThanOrEqual(0);
    expect((await client.call('list_clients', {})).clients.length).toBe(10);
    expect((await client.call('preview_codex_recovery', {})).needs_recovery).toBe(false);
    expect((await client.call('recover_codex_servers', {})).changed).toBe(false);
    expect((await client.call('list_connections', {})).groups.length).toBeGreaterThan(0);
    expect((await client.call('list_tools', {})).tools.length).toBeGreaterThan(0);
    expect((await client.call('list_profiles', {})).profiles.length).toBeGreaterThan(0);
    expect((await client.call('list_activity', {})).entries.length).toBeGreaterThan(0);
    expect((await client.call('list_catalog', {})).connectors.length).toBeGreaterThan(0);
    expect((await client.call('pick_folder', {})).cancelled).toBe(false);
    expect((await client.call('open_external', { url: 'https://linear.app' })).opened).toBe(true);
    expect((await client.call('reveal_in_finder', {})).revealed).toBe(true);
    expect((await client.call('install_cli_symlink', {})).installed).toBe(true);
    expect((await client.call('move_to_applications', {})).moved).toBe(true);
    expect((await client.call('check_for_updates', {})).current_version).toBeTruthy();
    expect((await client.call('reload_config', {})).reloaded).toBe(true);
  });
});
