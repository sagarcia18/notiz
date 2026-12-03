import 'bpmn-js/dist/assets/diagram-js.css';
import 'bpmn-js/dist/assets/bpmn-js.css';
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn-embedded.css';
import { type ChangeEvent, type ReactElement, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { downloadText } from '../../lib/download';
import { saveStatusLabel } from '../editor/saveQueue';
import styles from './Bpmn.module.css';
import { DiagramConflict } from './DiagramConflict';
import { diagramFileName } from './diagramFiles';
import { LinkBadge } from './LinkBadge';
import { LinkPicker } from './LinkPicker';
import type { SelectedTask } from './bpmnServices';
import { useBpmnModeler } from './useBpmnModeler';
import { useDiagramLinks } from './useDiagramLinks';
import { type ReloadDiagram, useDiagramSync } from './useDiagramSync';
import { useLinkBadges } from './useLinkBadges';

export interface BpmnViewProps {
  pageId: string;
  title: string;
  initialXml: string;
  /** Version of `initialXml`; later saves are checked against it. */
  initialUpdatedAt: string;
}

const notMounted: ReloadDiagram = () => Promise.resolve(false);

const linkButtonText: Record<SelectedTask['targetKind'], string> = {
  page: 'Link page…',
  database: 'Link database…',
  row: 'Link row…',
};

function linkButtonLabel(selected: SelectedTask): string {
  if (selected.pageId !== null) return 'Change link…';
  return linkButtonText[selected.targetKind];
}

/** BPMN modeler with autosave, import/export and task links. Render with `key={pageId}`. */
export function BpmnView({
  pageId,
  title,
  initialXml,
  initialUpdatedAt,
}: BpmnViewProps): ReactElement {
  const reloadRef = useRef<ReloadDiagram>(notMounted);
  const autosave = useDiagramSync(pageId, initialUpdatedAt, reloadRef);
  const modeler = useBpmnModeler(initialXml, autosave.schedule);
  const { attachCanvas, error, selectedTask, linkSelectedTask } = modeler;
  const { importXml, reloadXml, exportXml, exportSvg, showBadges } = modeler;
  useEffect(() => {
    reloadRef.current = reloadXml;
  }, [reloadXml]);
  const badges = useLinkBadges(useDiagramLinks(pageId).data, showBadges);
  const [pickerOpen, setPickerOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pickLink = (linkedPageId: string | null): void => {
    linkSelectedTask(linkedPageId);
    setPickerOpen(false);
  };

  const downloadBpmn = async (): Promise<void> => {
    downloadText(diagramFileName(title, 'bpmn'), await exportXml(), 'application/xml');
  };
  const downloadSvg = async (): Promise<void> => {
    downloadText(diagramFileName(title, 'svg'), await exportSvg(), 'image/svg+xml');
  };
  const importFile = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) await importXml(await file.text());
  };

  return (
    <section className={styles.diagram}>
      <div className={styles.toolbar}>
        <p
          className={autosave.status === 'error' ? styles.statusError : styles.status}
          role="status"
        >
          {saveStatusLabel[autosave.status]}
        </p>
        {selectedTask && (
          <button type="button" className={styles.button} onClick={() => setPickerOpen(true)}>
            {linkButtonLabel(selectedTask)}
          </button>
        )}
        <button type="button" className={styles.button} onClick={() => void downloadBpmn()}>
          Export .bpmn
        </button>
        <button type="button" className={styles.button} onClick={() => void downloadSvg()}>
          Export .svg
        </button>
        <button
          type="button"
          className={styles.button}
          onClick={() => fileInputRef.current?.click()}
        >
          Import .bpmn
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".bpmn,.xml,application/xml,text/xml"
          className={styles.fileInput}
          aria-label="Import BPMN file"
          onChange={(event) => void importFile(event)}
        />
      </div>
      {autosave.conflict && (
        <DiagramConflict
          onLoadLatest={() => void autosave.loadLatest()}
          onKeepMine={() => void autosave.keepMine()}
        />
      )}
      {pickerOpen && selectedTask && (
        <LinkPicker
          diagramId={pageId}
          targetKind={selectedTask.targetKind}
          linkedPageId={selectedTask.pageId}
          onPick={pickLink}
          onRemove={() => pickLink(null)}
          onClose={() => setPickerOpen(false)}
        />
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div ref={attachCanvas} className={styles.canvas} data-testid="bpmn-canvas" />
      {badges.map(({ link, host }) =>
        createPortal(<LinkBadge link={link} />, host, link.elementId),
      )}
    </section>
  );
}
