// @vitest-environment jsdom
import type { DatabaseDetail, PageDetail } from '@notiz/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageExport } from './PageExport';

const pageId = '00000000-0000-4000-8000-000000000001';
const databaseId = '00000000-0000-4000-8000-000000000002';
const hoursId = '00000000-0000-4000-8000-000000000003';

const row: PageDetail = {
  id: pageId,
  parentId: databaseId,
  kind: 'doc',
  title: 'Ferry: day 1',
  icon: null,
  sortOrder: 'a',
  createdAt: '',
  updatedAt: '',
  content: [
    { type: 'paragraph', props: {}, content: [{ type: 'text', text: 'Café at 8', styles: {} }] },
  ],
  databaseId,
  properties: { [hoursId]: 3 },
  diagram: null,
  description: null,
};

const database: DatabaseDetail = {
  id: databaseId,
  properties: [
    {
      id: hoursId,
      databaseId,
      name: 'Hours',
      type: 'number',
      options: [],
      relationDatabaseId: null,
      sortOrder: 'b',
    },
  ],
  views: [],
};

interface Saved {
  name: string;
  text: Promise<string>;
}

function setup(respond: (url: string) => Response): { saved: Saved[] } {
  const saved: Saved[] = [];
  let lastBlob: Blob | undefined;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => Promise.resolve(respond(url))),
  );
  URL.createObjectURL = vi.fn((blob: Blob) => {
    lastBlob = blob;
    return 'blob:test';
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    if (lastBlob) saved.push({ name: this.download, text: lastBlob.text() });
  });
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <PageExport pageId={pageId} />
    </QueryClientProvider>,
  );
  return { saved };
}

function exportText(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Export ▾' }));
  fireEvent.click(screen.getByRole('button', { name: 'Text (.txt)' }));
}

describe('PageExport', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('saves the freshly loaded page with its row properties as a .txt file', async () => {
    const { saved } = setup((url) =>
      url.endsWith(`/api/databases/${databaseId}`)
        ? new Response(JSON.stringify(database))
        : new Response(JSON.stringify(row)),
    );
    exportText();

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]?.name).toBe('Ferry day 1.txt');
    expect(await saved[0]?.text).toBe('Ferry: day 1\n\nHours: 3\n\nCafé at 8\n');
  });

  it('shows an error when the page cannot be loaded', async () => {
    const { saved } = setup(
      () =>
        new Response(JSON.stringify({ error: { code: 'not_found', message: 'Page not found' } }), {
          status: 404,
        }),
    );
    exportText();

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(saved).toHaveLength(0);
  });
});
