import type { ContentBlock, DatabaseProperty, PageDetail, PropertyValues } from '@notiz/shared';
import { describe, expect, it } from 'vitest';
import { pageToText, textFileName } from './pageToText';

function page(content: ContentBlock[], extra: Partial<PageDetail> = {}): PageDetail {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    parentId: null,
    kind: 'doc',
    title: 'Trip plan',
    icon: null,
    sortOrder: 'a',
    createdAt: '',
    updatedAt: '',
    content,
    databaseId: null,
    properties: {},
    diagram: null,
    description: null,
    ...extra,
  };
}

const text = (value: string): unknown[] => [{ type: 'text', text: value, styles: {} }];

function block(
  type: string,
  content: unknown,
  props: object = {},
  children: ContentBlock[] = [],
): ContentBlock {
  return { type, props: { ...props }, content, children };
}

function property(
  id: string,
  name: string,
  type: DatabaseProperty['type'],
  options: DatabaseProperty['options'] = [],
): DatabaseProperty {
  return {
    id,
    databaseId: '00000000-0000-4000-8000-000000000009',
    name,
    type,
    options,
    relationDatabaseId: null,
    sortOrder: id,
  };
}

describe('pageToText', () => {
  it('writes the title, headings and paragraphs, dropping styles but keeping link text', () => {
    const result = pageToText(
      page(
        [
          block('paragraph', [
            { type: 'text', text: 'Pack ', styles: { bold: true } },
            { type: 'link', href: 'https://example.com', content: text('the list') },
          ]),
          block('heading', text('Day 1'), { level: 2 }),
          block('paragraph', text('Drive north.')),
        ],
        { icon: '🧭' },
      ),
    );
    expect(result).toBe('🧭 Trip plan\n\nPack the list\n\n## Day 1\nDrive north.\n');
  });

  it('marks lists, checklists and quotes, numbers lists and indents children', () => {
    const result = pageToText(
      page([
        block('bulletListItem', text('Tent'), {}, [block('bulletListItem', text('Pegs'))]),
        block('numberedListItem', text('Book ferry')),
        block('numberedListItem', text('Pay deposit')),
        block('checkListItem', text('Passport'), { checked: true }),
        block('checkListItem', text('Visa'), { checked: false }),
        block('quote', text('Go light')),
        block('numberedListItem', text('Restart')),
      ]),
    );
    expect(result).toBe(
      [
        'Trip plan',
        '',
        '- Tent',
        '  - Pegs',
        '1. Book ferry',
        '2. Pay deposit',
        '[x] Passport',
        '[ ] Visa',
        '> Go light',
        '1. Restart',
        '',
      ].join('\n'),
    );
  });

  it('writes tables row by row, code line by line and files by name', () => {
    const table = block('table', {
      type: 'tableContent',
      rows: [
        { cells: [text('Day'), text('Place')] },
        { cells: [{ type: 'tableCell', content: text('1') }, text('Oslo')] },
      ],
    });
    const result = pageToText(
      page([
        table,
        block('codeBlock', text('a = 1\nb = 2'), { language: 'python' }),
        block('image', undefined, { name: 'map.png', url: '/api/attachments/x', caption: 'Route' }),
        block('file', undefined, { name: 'tickets.pdf' }),
      ]),
    );
    expect(result).toBe(
      'Trip plan\n\nDay | Place\n1 | Oslo\na = 1\nb = 2\n[Image: map.png] Route\n[File: tickets.pdf]\n',
    );
  });

  it('collapses empty paragraphs into single blank lines', () => {
    const result = pageToText(
      page([
        block('paragraph', []),
        block('paragraph', text('One')),
        block('paragraph', []),
        block('paragraph', []),
        block('paragraph', text('Two')),
        block('paragraph', []),
      ]),
    );
    expect(result).toBe('Trip plan\n\nOne\n\nTwo\n');
  });

  it('lists row properties under the title and skips empty ones', () => {
    const status = property('p2', 'Status', 'status', [{ id: 'o1', name: 'Done', color: 'green' }]);
    const values: PropertyValues = { p2: 'o1', p3: true, p4: 12, p5: ['r1', 'r2'], p6: null };
    const result = pageToText(page([block('paragraph', text('Notes'))], { properties: values }), [
      property('p1', 'Name', 'title'),
      status,
      property('p3', 'Paid', 'checkbox'),
      property('p4', 'Cost', 'number'),
      property('p5', 'Stops', 'relation'),
      property('p6', 'Due', 'date'),
    ]);
    expect(result).toBe(
      'Trip plan\n\nStatus: Done\nPaid: Yes\nCost: 12\nStops: 2 linked rows\n\nNotes\n',
    );
  });

  it('works for an empty untitled page', () => {
    expect(pageToText(page([], { title: '' }))).toBe('Untitled\n');
  });
});

describe('textFileName', () => {
  it('uses the title without characters Windows does not allow', () => {
    expect(textFileName('Plan: Q1/Q2?')).toBe('Plan Q1Q2.txt');
    expect(textFileName('  ')).toBe('Untitled.txt');
  });
});
