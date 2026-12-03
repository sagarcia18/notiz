import type { ReactElement } from 'react';
import { ExportMenu } from './ExportMenu';
import { useTextExport } from './useTextExport';

/** Export menu of a document page (also database rows opened as a page). */
export function PageExport({ pageId }: { pageId: string }): ReactElement {
  const textExport = useTextExport(pageId);
  return (
    <ExportMenu
      isExporting={textExport.isPending}
      errorMessage={textExport.error?.message}
      onExportText={() => textExport.mutate()}
    />
  );
}
