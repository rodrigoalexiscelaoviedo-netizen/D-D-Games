import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

/**
 * Los jugadores proponen por dónde seguir y el director confirma: solo él puede cambiar de escena.
 * Las propuestas viajan en vivo, no se guardan, y se borran al pasar a otra escena.
 */
export function useProposals(playthroughId: string | undefined, sceneId: string | undefined, voterId: string | undefined) {
  const [votes, setVotes] = useState<Record<string, string>>({});
  const channel = useRef<RealtimeChannel | null>(null);
  const now = useRef({ sceneId, mine: '' });
  if (now.current.sceneId !== sceneId) now.current = { sceneId, mine: '' };

  useEffect(() => { setVotes({}); }, [sceneId]);

  const send = useCallback(() => {
    if (!voterId || !now.current.mine) return;
    void channel.current?.send({ type: 'broadcast', event: 'vote', payload: { scene: now.current.sceneId, voter: voterId, option: now.current.mine } });
  }, [voterId]);

  useEffect(() => {
    if (!playthroughId) return;
    const ch = supabase.channel(`propuestas:${playthroughId}`, { config: { broadcast: { self: false } } });
    channel.current = ch;
    ch.on('broadcast', { event: 'vote' }, ({ payload }) => {
      const v = payload as { scene?: unknown; voter?: unknown; option?: unknown };
      if (v.scene !== now.current.sceneId || typeof v.voter !== 'string' || typeof v.option !== 'string') return;
      const { voter, option } = { voter: v.voter, option: v.option };
      setVotes((all) => (all[voter] === option ? all : { ...all, [voter]: option }));
    }).subscribe();
    // Se repite cada tanto para quien recién entra a la partida.
    const again = setInterval(send, 5000);
    return () => { clearInterval(again); channel.current = null; void supabase.removeChannel(ch); };
  }, [playthroughId, send]);

  const propose = useCallback(async (option: string) => {
    if (!voterId) return;
    now.current.mine = option;
    setVotes((all) => ({ ...all, [voterId]: option }));
    send();
  }, [voterId, send]);

  const count = (option: string) => Object.values(votes).filter((v) => v === option).length;
  return { propose, count, mine: voterId ? votes[voterId] : undefined };
}
