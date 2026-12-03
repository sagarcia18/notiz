import { type PageDetail, pageDetailSchema } from '@notiz/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { getJson } from '../../lib/apiClient';
import type { AutosaveState } from '../editor/useSaveQueue';
import { pageKeys } from '../pages/usePages';
import { useDiagramSave } from './useDiagramSave';

/** How often an open diagram checks for changes made elsewhere (e.g. by Claude over MCP). */
export const DIAGRAM_POLL_MS = 5000;

export type ReloadDiagram = (xml: string) => Promise<boolean>;

export interface DiagramSync extends AutosaveState<string> {
  /** True when a save was refused because the diagram changed elsewhere. */
  conflict: boolean;
  /** Drops the local edits and shows the newest stored diagram. */
  loadLatest: () => Promise<void>;
  /** Saves the local edits over the newer stored diagram. */
  keepMine: () => Promise<void>;
}

/**
 * Autosave plus version tracking for an open diagram: newer stored versions are shown when there
 * are no unsaved edits, and a save based on an old version is turned into `conflict`.
 * `reloadRef` shows a stored diagram without saving it again.
 */
export function useDiagramSync(
  pageId: string,
  initialUpdatedAt: string,
  reloadRef: RefObject<ReloadDiagram>,
): DiagramSync {
  const queryClient = useQueryClient();
  const versionRef = useRef(initialUpdatedAt);
  const [conflict, setConflict] = useState(false);
  const autosave = useDiagramSave(pageId, versionRef, () => setConflict(true));
  const { discard, flush, status } = autosave;
  const remote = useQuery({
    queryKey: pageKeys.detail(pageId),
    queryFn: () => getJson(`/api/pages/${pageId}`, pageDetailSchema),
    refetchInterval: DIAGRAM_POLL_MS,
    refetchOnWindowFocus: true,
  });

  const show = useCallback(
    async (page: PageDetail): Promise<void> => {
      versionRef.current = page.updatedAt;
      if (page.diagram !== null) await reloadRef.current(page.diagram);
    },
    [reloadRef],
  );

  useEffect(() => {
    const page = remote.data;
    const idle = status === 'saved' && !conflict;
    if (page && idle && page.updatedAt > versionRef.current) void show(page);
  }, [remote.data, status, conflict, show]);

  const fetchLatest = useCallback(async (): Promise<PageDetail> => {
    const page = await getJson(`/api/pages/${pageId}`, pageDetailSchema);
    queryClient.setQueryData(pageKeys.detail(pageId), page);
    return page;
  }, [pageId, queryClient]);

  const loadLatest = useCallback(async () => {
    const page = await fetchLatest();
    discard();
    setConflict(false);
    await show(page);
  }, [fetchLatest, discard, show]);

  const keepMine = useCallback(async () => {
    versionRef.current = (await fetchLatest()).updatedAt;
    setConflict(false);
    await flush();
  }, [fetchLatest, flush]);

  return { ...autosave, conflict, loadLatest, keepMine };
}
