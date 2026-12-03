import { pageDetailSchema } from '@notiz/shared';
import { useQueryClient } from '@tanstack/react-query';
import type { RefObject } from 'react';
import { ApiError, sendJson } from '../../lib/apiClient';
import { type AutosaveState, useSaveQueue } from '../editor/useSaveQueue';
import { pageKeys } from '../pages/usePages';
import { diagramKeys } from './useDiagramLinks';

/**
 * Autosaves the BPMN XML of one diagram page based on the version in `versionRef`, which it moves
 * forward after each save. A save refused because the page changed elsewhere calls `onConflict`.
 */
export function useDiagramSave(
  pageId: string,
  versionRef: RefObject<string>,
  onConflict: () => void,
): AutosaveState<string> {
  const queryClient = useQueryClient();
  return useSaveQueue<string>(async (diagram) => {
    const body = { diagram, expectedUpdatedAt: versionRef.current };
    const page = await sendJson('PATCH', `/api/pages/${pageId}`, body, pageDetailSchema).catch(
      (error: unknown) => {
        if (error instanceof ApiError && error.status === 409) onConflict();
        throw error;
      },
    );
    versionRef.current = page.updatedAt;
    queryClient.setQueryData(pageKeys.detail(pageId), page);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: diagramKeys.links(pageId) }),
      queryClient.invalidateQueries({ queryKey: diagramKeys.allUsages }),
    ]);
  });
}
