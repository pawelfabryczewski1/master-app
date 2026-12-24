import type { RealtimeChannel, RealtimeClient } from '@supabase/supabase-js';
import { scoped } from '../../config';
import { readMessage, type LinkMessage } from '../protocol';

/** A room both sides are in. It may lose messages; the protocol notices that. */
export interface Transport {
  send(m: LinkMessage): void;
  /** Called after the device was asleep: gets a new connection when the old one is gone. */
  wake(): void;
  close(): void;
}
export type Connect = (code: string, onMessage: (m: LinkMessage) => void, onOnline: (online: boolean) => void) => Transport;

const roomName = (code: string) => scoped(`tv-${code}`);

/** Two windows of the same browser: a computer with the TV as its second screen. Works offline. */
export const localRoom: Connect = (code, onMessage) => {
  const ch = new BroadcastChannel(roomName(code));
  ch.onmessage = (e) => { const m = readMessage(e.data); if (m) onMessage(m); };
  return { send: (m) => ch.postMessage(m), wake: () => undefined, close: () => ch.close() };
};

/**
 * Between two devices: a Supabase Realtime broadcast channel. Messages pass through and are not stored.
 * It has its own client without the signed-in user, so the TV and the channel never see the account.
 */
export function realtimeRoom(url: string, key: string): Connect {
  return (code, onMessage, onOnline) => {
    let client: RealtimeClient | undefined;
    let channel: RealtimeChannel | undefined;
    let joined = false;
    let closed = false;
    let failed: ReturnType<typeof setTimeout> | undefined;
    const set = (on: boolean) => { joined = on; onOnline(on); };

    const open = async () => {
      clearTimeout(failed);
      const old = client;
      client = undefined;
      channel = undefined;
      void old?.disconnect();
      try {
        const { RealtimeClient } = await import('@supabase/supabase-js');
        if (closed) return;
        const mine = client = new RealtimeClient(`${url.replace(/^http/, 'ws')}/realtime/v1`, { params: { apikey: key } });
        channel = mine.channel(roomName(code), { config: { broadcast: { self: false, ack: false } } });
        channel.on('broadcast', { event: 'm' }, ({ payload }) => { const m = readMessage(payload); if (m && client === mine) onMessage(m); })
          .subscribe((status) => { if (client === mine) set(status === 'SUBSCRIBED'); });
      } catch {
        // The code of the client could not be loaded (offline): try again.
        if (!closed) failed = setTimeout(() => void open(), 5000);
      }
    };
    void open();
    return {
      send: (m) => { if (joined && channel) void channel.send({ type: 'broadcast', event: 'm', payload: m }); },
      wake: () => { if (!joined || !client?.isConnected()) { set(false); void open(); } },
      close: () => { closed = true; clearTimeout(failed); void client?.disconnect(); client = undefined; },
    };
  };
}

/** Both ways at once: whichever reaches the other side works. */
export const rooms = (list: Connect[]): Connect => (code, onMessage, onOnline) => {
  const online = list.map(() => false);
  const open = list.map((c, i) => c(code, onMessage, (on) => { online[i] = on; onOnline(online.some(Boolean)); }));
  return { send: (m) => open.forEach((t) => t.send(m)), wake: () => open.forEach((t) => t.wake()), close: () => open.forEach((t) => t.close()) };
};

const URL_ = ((import.meta.env?.VITE_SUPABASE_URL as string | undefined) ?? '').replace(/\/$/, '');
const KEY = (import.meta.env?.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';
/** Without a server only a second window on the same computer can be the TV. */
export const overNetwork = !!(URL_ && KEY);
export const appRooms = rooms([...(typeof BroadcastChannel === 'undefined' ? [] : [localRoom]), ...(overNetwork ? [realtimeRoom(URL_, KEY)] : [])]);
