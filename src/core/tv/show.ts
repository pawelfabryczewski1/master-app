import { useEffect } from 'react';
import { create } from 'zustand';
import type { TvShow } from './protocol';

/** A button of the remote. The first one is the main one. */
export interface TvAction { id: string; label: string; run: () => void }

/** What is on the big screen now; undefined = nothing is open. */
export const useShow = create<{ show?: TvShow; actions: TvAction[] }>(() => ({ actions: [] }));

/**
 * For a module: puts a show on the TV and the big-screen view while the calling screen is open.
 * Call it on every render; only real changes are sent.
 */
export function useTvShow(show: TvShow | undefined, actions: TvAction[] = []): void {
  useEffect(() => { useShow.setState({ show, actions }); });
  useEffect(() => () => useShow.setState({ show: undefined, actions: [] }), []);
}
