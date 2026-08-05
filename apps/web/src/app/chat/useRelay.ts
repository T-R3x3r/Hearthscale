import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createMessage,
  parseMessage,
  serializeMessage,
  type AgentOptions,
  type ChatAnswer,
  type ChatMessage,
  type Message,
} from '@hearthscale/protocol';

export type RelayStatus =
  | 'loading'
  | 'unavailable'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'offline'
  | 'unauthorized';

export type RelayInferenceMessage = Message<
  | 'inference.chunk'
  | 'inference.part'
  | 'inference.ask'
  | 'inference.compacted'
  | 'inference.done'
  | 'inference.error'
>;

interface RelayCallbacks {
  onMessage: (message: RelayInferenceMessage) => void;
  onDisconnect: () => void;
  onProtocolError: (message: string) => void;
}

interface SendChatInput {
  requestId: string;
  deviceId: string;
  model: string;
  messages: ChatMessage[];
  agent?: AgentOptions;
}

/**
 * One reconnecting browser → broker transport.
 *
 * In-flight requests are deliberately not replayed after a disconnect. The
 * broker cancels work when this socket closes, and replaying the same prompt
 * could otherwise create a second generation whose first stream is still
 * reaching the device.
 */
export function useRelay(
  url: string | null | undefined,
  callbacks: RelayCallbacks,
): {
  status: RelayStatus;
  sendChat: (input: SendChatInput) => boolean;
  sendAnswer: (answer: ChatAnswer) => boolean;
  cancel: (requestId: string) => boolean;
  reconnect: () => void;
} {
  const [status, setStatus] = useState<RelayStatus>(
    url === undefined ? 'loading' : url === null ? 'unavailable' : 'connecting',
  );
  const socketRef = useRef<WebSocket | null>(null);
  const retryRef = useRef<() => void>(() => undefined);
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  useEffect(() => {
    if (url === undefined) {
      setStatus('loading');
      return;
    }
    if (url === null) {
      setStatus('unavailable');
      return;
    }

    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const clearRetry = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };

    const scheduleReconnect = () => {
      if (disposed) return;
      if (!navigator.onLine) {
        setStatus('offline');
        return;
      }
      setStatus('reconnecting');
      const delay = Math.min(500 * 2 ** attempt, 10_000);
      attempt += 1;
      clearRetry();
      timer = setTimeout(connect, delay);
    };

    const connect = () => {
      clearRetry();
      if (disposed) return;
      if (!navigator.onLine) {
        setStatus('offline');
        return;
      }

      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      let socket: WebSocket;
      try {
        socket = new WebSocket(url);
      } catch {
        callbacksRef.current.onProtocolError('The configured relay address is invalid.');
        setStatus('unavailable');
        return;
      }

      socketRef.current = socket;
      let opened = false;

      socket.addEventListener('open', () => {
        if (disposed || socketRef.current !== socket) return;
        opened = true;
        attempt = 0;
        setStatus('connected');
      });

      socket.addEventListener('message', (event) => {
        if (disposed || socketRef.current !== socket) return;
        void readSocketData(event.data)
          .then((raw) => {
            if (disposed || socketRef.current !== socket) return;
            const parsed = parseMessage(raw);
            if (!parsed.ok) {
              callbacksRef.current.onProtocolError(
                `The relay sent an invalid message: ${parsed.error.message}`,
              );
              return;
            }

            const message = parsed.message;
            if (
              message.type !== 'inference.chunk' &&
              message.type !== 'inference.part' &&
              message.type !== 'inference.ask' &&
              message.type !== 'inference.compacted' &&
              message.type !== 'inference.done' &&
              message.type !== 'inference.error'
            ) {
              callbacksRef.current.onProtocolError(
                `The relay sent an unexpected ${message.type} message.`,
              );
              return;
            }
            callbacksRef.current.onMessage(message);
          })
          .catch(() => {
            callbacksRef.current.onProtocolError('The relay sent an unreadable message.');
          });
      });

      socket.addEventListener('close', (event) => {
        if (disposed || socketRef.current !== socket) return;
        socketRef.current = null;
        if (opened) callbacksRef.current.onDisconnect();

        if (event.code === 4401) {
          setStatus('unauthorized');
          return;
        }
        scheduleReconnect();
      });

      // `close` owns status and retries. The error event intentionally does not
      // produce a second state transition or duplicate user-facing message.
      socket.addEventListener('error', () => undefined);
    };

    const retryNow = () => {
      clearRetry();
      attempt = 0;
      const previous = socketRef.current;
      socketRef.current = null;
      previous?.close(1000, 'reconnecting');
      connect();
    };
    retryRef.current = retryNow;

    const onOnline = () => {
      if (socketRef.current?.readyState === WebSocket.OPEN) {
        setStatus('connected');
        return;
      }
      retryNow();
    };
    const onOffline = () => setStatus('offline');

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    connect();

    return () => {
      disposed = true;
      clearRetry();
      retryRef.current = () => undefined;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      const socket = socketRef.current;
      socketRef.current = null;
      socket?.close(1000, 'page closed');
    };
  }, [url]);

  const sendChat = useCallback((input: SendChatInput): boolean => {
    const socket = socketRef.current;
    if (socket?.readyState !== WebSocket.OPEN) return false;
    try {
      socket.send(serializeMessage(createMessage('chat.send', input)));
      return true;
    } catch (error) {
      // `createMessage` validates before sending, so a malformed payload lands
      // here rather than on the wire. Say so: swallowing it silently reports a
      // *connection* failure for what is actually a bug in the caller, which
      // is a long way to look for a short problem.
      callbacksRef.current.onProtocolError(
        `The prompt could not be sent — it did not match the wire format: ${String(error)}`,
      );
      return false;
    }
  }, []);

  const sendAnswer = useCallback((answer: ChatAnswer): boolean => {
    const socket = socketRef.current;
    if (socket?.readyState !== WebSocket.OPEN) return false;
    try {
      socket.send(serializeMessage(createMessage('chat.answer', answer)));
      return true;
    } catch {
      return false;
    }
  }, []);

  const cancel = useCallback((requestId: string): boolean => {
    const socket = socketRef.current;
    if (socket?.readyState !== WebSocket.OPEN) return false;
    try {
      socket.send(serializeMessage(createMessage('chat.cancel', { requestId })));
      return true;
    } catch {
      return false;
    }
  }, []);

  const reconnect = useCallback(() => retryRef.current(), []);

  return { status, sendChat, sendAnswer, cancel, reconnect };
}

async function readSocketData(data: unknown): Promise<string> {
  if (typeof data === 'string') return data;
  if (data instanceof Blob) return data.text();
  if (data instanceof ArrayBuffer) return new TextDecoder().decode(data);
  throw new Error('unsupported WebSocket frame');
}
