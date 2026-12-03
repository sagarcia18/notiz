import { databaseDetailSchema, pageDetailSchema } from '@notiz/shared';
import { type UseMutationResult, useMutation } from '@tanstack/react-query';
import { getJson } from '../../lib/apiClient';
import { downloadText } from '../../lib/download';
import { pageToText, textFileName } from './pageToText';

/**
 * Saves a page as a .txt file. The page is fetched fresh, so the file has the last
 * saved content (the editor autosaves about a second after typing stops).
 */
export function useTextExport(pageId: string): UseMutationResult<void, Error, void> {
  return useMutation({
    mutationFn: async () => {
      const page = await getJson(`/api/pages/${pageId}`, pageDetailSchema);
      const properties =
        page.databaseId === null
          ? []
          : (await getJson(`/api/databases/${page.databaseId}`, databaseDetailSchema)).properties;
      downloadText(
        textFileName(page.title),
        pageToText(page, properties),
        'text/plain;charset=utf-8',
      );
    },
  });
}
