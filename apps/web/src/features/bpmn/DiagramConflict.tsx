import type { ReactElement } from 'react';
import styles from './Bpmn.module.css';

export interface DiagramConflictProps {
  onLoadLatest: () => void;
  onKeepMine: () => void;
}

/** Shown when the diagram was changed elsewhere while it had unsaved edits here. */
export function DiagramConflict({ onLoadLatest, onKeepMine }: DiagramConflictProps): ReactElement {
  return (
    <div className={styles.conflict} role="alert">
      <span>This diagram was changed elsewhere (e.g. by Claude) while you were editing it.</span>
      <button type="button" className={styles.button} onClick={onLoadLatest}>
        Load latest
      </button>
      <button type="button" className={styles.button} onClick={onKeepMine}>
        Keep mine
      </button>
    </div>
  );
}
