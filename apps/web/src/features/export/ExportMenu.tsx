import type { ReactElement } from 'react';
import { Popover } from '../databases/Popover';
import styles from './ExportMenu.module.css';

interface ExportMenuProps {
  isExporting: boolean;
  errorMessage: string | undefined;
  onExportText: () => void;
}

/** "Export ▾" next to the page title; more formats can join the list later. */
export function ExportMenu({
  isExporting,
  errorMessage,
  onExportText,
}: ExportMenuProps): ReactElement {
  return (
    <div className={styles.bar}>
      <Popover label={isExporting ? 'Exporting…' : 'Export ▾'} title="Export this page" alignRight>
        <span className={styles.heading}>Export as</span>
        <button
          type="button"
          className={styles.option}
          disabled={isExporting}
          onClick={onExportText}
        >
          Text (.txt)
        </button>
      </Popover>
      {errorMessage && (
        <p className={styles.error} role="alert">
          Export failed: {errorMessage}
        </p>
      )}
    </div>
  );
}
