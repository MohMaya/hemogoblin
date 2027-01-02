import {
  RPC_RESULT_DECODERS,
  decodePushEvent,
  decodeRpcEnvelope,
  isRecord,
} from './decoders';
import { createMockRpcTransport } from './mockRpc';
import type { PushEvent, RpcMethod, RpcMethodMap } from '../types/protocol';
import { RpcClientError } from '../types/protocol';

const TOKEN_STORAGE_KEY = 'linetap.control.token';

interface NativeLinetapBridge {
  readonly postMessage: (payload: string) => Promise<unknown>;
}

declare global {
  interface Window {
    webkit?: {
      messageHandlers?: {
        linetap?: {
          postMessage?: (payload: string) => Promise<unknown>;
        };
        linetapWindow?: {
          postMessage?: (payload: string) => Promise<unknown>;
        };
      };
    };
    __linetapEmit?: (rawEvent: unknown) => void;
  }
}

export interface RawRpcTransport {
  readonly kind: 'native' | 'http' | 'mock';
  sendRaw(method: RpcMethod, params: unknown): Promise<unknown>;
  subscribeRaw(listener: (rawEvent: unknown) => void): () => void;
}

function getNativeBridge(): NativeLinetapBridge | null {
  if (typeof window === 'undefined') return null;
  const handler = window.webkit?.messageHandlers?.linetap;
  if (!handler || typeof handler.postMessage !== 'function') return null;
  const postFn = handler.postMessage.bind(handler);
  return { postMessage: postFn };
}

export function extractAndStoreControlToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    const fromQuery = url.searchParams.get('token');
    if (fromQuery && fromQuery.trim().length > 0) {
      const clean = fromQuery.trim();
      window.sessionStorage.setItem(TOKEN_STORAGE_KEY, clean);
      url.searchParams.delete('token');
      window.history.replaceState(null, '', url.toString());
      return clean;
    }
    const stored = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
    return stored && stored.trim().length > 0 ? stored.trim() : null;
  } catch {
    return null;
  }
}

function createNativeRawTransport(bridge: NativeLinetapBridge): RawRpcTransport {
  const listeners = new Set<(rawEvent: unknown) => void>();
  if (typeof window !== 'undefined') {
    window.__linetapEmit = (rawEvent: unknown) => {
      for (const listener of listeners) {
        listener(rawEvent);
      }
    };
  }
  return {
    kind: 'native',
    async sendRaw(method: RpcMethod, params: unknown): Promise<unknown> {
      const payload = JSON.stringify({ method, params });
      const rawReply = await bridge.postMessage(payload);
      if (typeof rawReply === 'string') {
        return JSON.parse(rawReply);
      }
      return rawReply;
    },
    subscribeRaw(listener: (rawEvent: unknown) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

function createHttpRawTransport(token: string): RawRpcTransport {
  const listeners = new Set<(rawEvent: unknown) => void>();
  let eventSource: EventSource | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  function ensureStream(): void {
    if (eventSource !== null || listeners.size === 0 || typeof EventSource === 'undefined') {
      return;
    }
    const url = `/api/control/events?token=${encodeURIComponent(token)}`;
    const es = new EventSource(url);
    eventSource = es;
    es.onmessage = (ev: MessageEvent) => {
      if (typeof ev.data !== 'string') return;
      try {
        const parsed: unknown = JSON.parse(ev.data);
        for (const listener of listeners) {
          listener(parsed);
        }
      } catch {
        // Ignore non-JSON heartbeat frames.
      }
    };
    es.onerror = () => {
      es.close();
      eventSource = null;
      if (listeners.size > 0 && reconnectTimer === null) {
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          ensureStream();
        }, 1500);
      }
    };
  }

  function closeStreamIfIdle(): void {
    if (listeners.size > 0) return;
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (eventSource !== null) {
      eventSource.close();
      eventSource = null;
    }
  }

  return {
    kind: 'http',
    async sendRaw(method: RpcMethod, params: unknown): Promise<unknown> {
      const response = await fetch('/api/control/rpc', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ method, params }),
      });
      const text = await response.text();
      if (!response.ok) {
        let message = `Control server returned HTTP ${response.status}.`;
        try {
          const errJson: unknown = JSON.parse(text);
          if (isRecord(errJson) && typeof errJson.error === 'string') {
            message = errJson.error;
          }
        } catch {
          // Keep status message fallback.
        }
        return {
          ok: false,
          error: {
            code: response.status === 401 ? 'auth_required' : 'io_error',
            message,
            field: null,
          },
        };
      }
      return JSON.parse(text);
    },
    subscribeRaw(listener: (rawEvent: unknown) => void): () => void {
      listeners.add(listener);
      ensureStream();
      return () => {
        listeners.delete(listener);
        closeStreamIfIdle();
      };
    },
  };
}

export function createMockRawTransport(): RawRpcTransport {
  const mock = createMockRpcTransport();
  return {
    kind: 'mock',
    sendRaw(method: RpcMethod, params: unknown): Promise<unknown> {
      return mock.sendRaw(method, params);
    },
    subscribeRaw(listener: (rawEvent: unknown) => void): () => void {
      return mock.subscribe(listener);
    },
  };
}

export interface RpcClient {
  readonly transportKind: 'native' | 'http' | 'mock';
  call<M extends RpcMethod>(
    method: M,
    params: RpcMethodMap[M]['params'],
  ): Promise<RpcMethodMap[M]['result']>;
  subscribe(listener: (event: PushEvent) => void): () => void;
}

export function createRpcClient(rawTransport?: RawRpcTransport): RpcClient {
  const transport = rawTransport ?? selectDefaultTransport();

  return {
    transportKind: transport.kind,
    async call<M extends RpcMethod>(
      method: M,
      params: RpcMethodMap[M]['params'],
    ): Promise<RpcMethodMap[M]['result']> {
      const raw = await transport.sendRaw(method, params);
      const decoder = RPC_RESULT_DECODERS[method];
      const envelope = decodeRpcEnvelope(raw, decoder, method);
      if (!envelope.ok) {
        throw new RpcClientError(envelope.error.code, envelope.error.message, envelope.error.field);
      }
      return envelope.result;
    },
    subscribe(listener: (event: PushEvent) => void): () => void {
      return transport.subscribeRaw((rawEvent) => {
        try {
          const decoded = decodePushEvent(rawEvent);
          if (decoded !== null) {
            listener(decoded);
          }
        } catch {
          // Drop malformed push frames instead of crashing UI listeners.
        }
      });
    },
  };
}

export function createAuthRequiredRawTransport(): RawRpcTransport {
  return {
    kind: 'http',
    async sendRaw(): Promise<unknown> {
      return {
        ok: false,
        error: {
          code: 'auth_required',
          message:
            'Control-plane access token is missing. Open the tokenized URL printed by `linetap --web` (with `?token=...`) to authenticate this session.',
          field: null,
        },
      };
    },
    subscribeRaw(): () => void {
      return () => {
        // No-op until a valid control-plane token is provided.
      };
    },
  };
}

export interface DefaultTransportEnv {
  readonly nativeBridge: NativeLinetapBridge | null;
  readonly token: string | null;
  readonly protocol: string | null;
  readonly isViteDev: boolean;
}

export function resolveDefaultTransport(env: DefaultTransportEnv): RawRpcTransport {
  if (env.nativeBridge !== null) {
    return createNativeRawTransport(env.nativeBridge);
  }
  if (env.token !== null) {
    return createHttpRawTransport(env.token);
  }
  if ((env.protocol === 'http:' || env.protocol === 'https:') && !env.isViteDev) {
    return createAuthRequiredRawTransport();
  }
  return createMockRawTransport();
}

function isViteDevMode(): boolean {
  const metaEnv = import.meta.env;
  return typeof metaEnv === 'object' && metaEnv !== null && metaEnv.DEV === true;
}

function selectDefaultTransport(): RawRpcTransport {
  const protocol = typeof window !== 'undefined' ? window.location.protocol : null;
  return resolveDefaultTransport({
    nativeBridge: getNativeBridge(),
    token: extractAndStoreControlToken(),
    protocol,
    isViteDev: isViteDevMode(),
  });
}
