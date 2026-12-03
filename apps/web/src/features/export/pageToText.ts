import {
  type ContentBlock,
  type DatabaseProperty,
  isEmptyValue,
  type PageDetail,
  valueToText,
} from '@notiz/shared';

const INDENT = '  ';
const mediaLabels: Record<string, string> = {
  image: 'Image',
  file: 'File',
  video: 'Video',
  audio: 'Audio',
};

/** Text of inline content (text, links, mentions) without styles. */
function inlineText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(inlineText).join('');
  if (typeof value !== 'object' || value === null) return '';
  const record = value as Record<string, unknown>;
  if (typeof record['text'] === 'string') return record['text'];
  return inlineText(record['content']);
}

function propText(block: ContentBlock, prop: string): string {
  const value = block.props?.[prop];
  return typeof value === 'string' ? value : '';
}

/** One line per table row, cells separated by " | ". */
function tableLines(block: ContentBlock): string[] {
  const content = block.content as { rows?: { cells?: unknown[] }[] } | undefined;
  return (content?.rows ?? []).map((row) =>
    (row.cells ?? []).map((cell) => inlineText(cell).trim()).join(' | '),
  );
}

function mediaLine(block: ContentBlock, label: string): string {
  const name = propText(block, 'name') || propText(block, 'url');
  const caption = propText(block, 'caption');
  return `[${label}: ${name}]${caption ? ` ${caption}` : ''}`;
}

/** The block's own lines, before its children; `number` is its place in a numbered list. */
function blockLines(block: ContentBlock, number: number): string[] {
  const text = inlineText(block.content);
  const props = block.props ?? {};
  switch (block.type) {
    case 'heading': {
      const level = typeof props['level'] === 'number' ? props['level'] : 1;
      return [`${'#'.repeat(level)} ${text}`];
    }
    case 'bulletListItem':
    case 'toggleListItem':
      return [`- ${text}`];
    case 'numberedListItem':
      return [`${number}. ${text}`];
    case 'checkListItem':
      return [`[${props['checked'] === true ? 'x' : ' '}] ${text}`];
    case 'quote':
      return [`> ${text}`];
    case 'codeBlock':
      return text.split('\n');
    case 'table':
      return tableLines(block);
    default: {
      const label = mediaLabels[block.type];
      if (label) return [mediaLine(block, label)];
      return [text];
    }
  }
}

function blocksToLines(blocks: ContentBlock[], depth: number): string[] {
  const lines: string[] = [];
  let number = 0;
  for (const block of blocks) {
    number = block.type === 'numberedListItem' ? number + 1 : 0;
    // A blank line before headings (except at the very top) keeps sections apart.
    if (block.type === 'heading' && lines.length > 0) lines.push('');
    const prefix = INDENT.repeat(depth);
    for (const line of blockLines(block, number)) lines.push(line === '' ? '' : prefix + line);
    if (block.children?.length) lines.push(...blocksToLines(block.children, depth + 1));
  }
  return lines;
}

function propertyLine(property: DatabaseProperty, page: PageDetail): string | null {
  const value = page.properties[property.id];
  if (property.type === 'title' || isEmptyValue(value)) return null;
  if (property.type === 'checkbox') return `${property.name}: ${value === true ? 'Yes' : 'No'}`;
  if (property.type === 'relation') {
    const count = Array.isArray(value) ? value.length : 0;
    return `${property.name}: ${count} linked ${count === 1 ? 'row' : 'rows'}`;
  }
  return `${property.name}: ${valueToText(property, value)}`;
}

/**
 * A page as readable plain text: the title, the row properties (for database rows)
 * and the blocks with simple markers (#, -, 1., [x], >, " | " for table cells).
 */
export function pageToText(page: PageDetail, properties: DatabaseProperty[] = []): string {
  const title = [page.icon, page.title || 'Untitled'].filter(Boolean).join(' ');
  const propertyLines = properties.flatMap((property) => propertyLine(property, page) ?? []);
  const body = blocksToLines(page.content, 0);
  // Empty paragraphs become blank lines; more than one in a row adds nothing.
  const compact = body.filter(
    (line, index) => line.trim() !== '' || (index > 0 && body[index - 1]?.trim() !== ''),
  );
  const sections = [[title], propertyLines, compact].filter((section) => section.length > 0);
  return `${sections
    .map((section) => section.join('\n').trimEnd())
    .join('\n\n')
    .trimEnd()}\n`;
}

/** A safe file name from the page title, e.g. "Meeting notes.txt". */
export function textFileName(title: string): string {
  const base = title
    .trim()
    .replace(/[<>:"/\\|?*]/g, '')
    .replace(/[\s.]+$/, '');
  return `${base === '' ? 'Untitled' : base}.txt`;
}
