/** A file name for an exported diagram, derived from the page title. */
export function diagramFileName(title: string, extension: 'bpmn' | 'svg'): string {
  const base = title
    .trim()
    .replace(/[<>:"/\\|?*]/g, '')
    .replace(/[\s.]+$/, '');
  return `${base === '' ? 'diagram' : base}.${extension}`;
}
