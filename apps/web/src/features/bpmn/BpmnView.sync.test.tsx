// @vitest-environment jsdom
import { DEFAULT_BPMN_XML, type PageDetail } from '@notiz/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BpmnView } from './BpmnView';
import { FakeModeler } from './fakeModeler';

vi.mock('bpmn-js/lib/Modeler', async () => ({
  default: (await import('./fakeModeler')).FakeModeler,
}));

const pageId = '00000000-0000-4000-8000-0000000000c1';
const firstVersion = '2026-10-27T00:00:00.000Z';
const myXml = DEFAULT_BPMN_XML.replace('id="StartEvent_1"', 'id="StartEvent_1" name="Mine"');
const claudeXml = DEFAULT_BPMN_XML.replace('id="StartEvent_1"', 'id="StartEvent_1" name="Claude"');

function page(diagram: string, updatedAt: string): PageDetail {
  return {
    id: pageId,
    parentId: null,
    kind: 'bpmn',
    title: 'Process',
    icon: null,
    sortOrder: 'a0',
    createdAt: firstVersion,
    updatedAt,
    content: [],
    databaseId: null,
    properties: {},
    diagram,
    description: null,
  };
}

interface PatchBody {
  diagram: string;
  expectedUpdatedAt?: string;
}

/** The stored page; PATCHes are checked against its version like the real API does. */
let stored: PageDetail;
let saves = 0;

function json(body: unknown, status = 200): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

function patch(body: PatchBody): Promise<Response> {
  if (body.expectedUpdatedAt !== stored.updatedAt) {
    return json({ error: { code: 'conflict', message: 'Page changed' } }, 409);
  }
  saves += 1;
  stored = page(body.diagram, `2026-10-27T00:00:0${saves}.000Z`);
  return json(stored);
}

const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
  const url = input instanceof Request ? input.url : String(input);
  if (init?.method === 'PATCH' && typeof init.body === 'string') {
    return patch(JSON.parse(init.body) as PatchBody);
  }
  return json(url.endsWith(`/api/pages/${pageId}`) ? stored : []);
});

function patches(): PatchBody[] {
  return fetchMock.mock.calls
    .filter(([, init]) => init?.method === 'PATCH')
    .map(([, init]) => JSON.parse(typeof init?.body === 'string' ? init.body : '') as PatchBody);
}

function modeler(): FakeModeler {
  const current = FakeModeler.instances.at(-1);
  if (!current) throw new Error('modeler not created');
  return current;
}

/** Claude (or another tab) saves a newer diagram on the server. */
function changeElsewhere(): void {
  stored = page(claudeXml, '2026-10-27T00:01:00.000Z');
}

async function renderView(): Promise<QueryClient> {
  const queryClient = new QueryClient();
  render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <BpmnView
          pageId={pageId}
          title="Process"
          initialXml={DEFAULT_BPMN_XML}
          initialUpdatedAt={firstVersion}
        />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  await waitFor(() => expect(modeler().xml).toBe(DEFAULT_BPMN_XML));
  return queryClient;
}

async function editAndHitConflict(): Promise<void> {
  await renderView();
  changeElsewhere();
  modeler().edit(myXml);
  await screen.findByText(/changed elsewhere/, undefined, { timeout: 3000 });
}

describe('BpmnView sync with changes made elsewhere', () => {
  beforeEach(() => {
    FakeModeler.instances = [];
    stored = page(DEFAULT_BPMN_XML, firstVersion);
    saves = 0;
    fetchMock.mockClear();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('saves against the version it read and moves the version forward', async () => {
    await renderView();
    modeler().edit(myXml);
    await waitFor(() => expect(patches()).toHaveLength(1), { timeout: 3000 });
    modeler().edit(`${myXml} `);
    await waitFor(() => expect(patches()).toHaveLength(2), { timeout: 3000 });
    expect(patches().map((body) => body.expectedUpdatedAt)).toEqual([
      firstVersion,
      '2026-10-27T00:00:01.000Z',
    ]);
    await screen.findByText('Saved');
  });

  it('shows a newer stored diagram when there are no unsaved edits', async () => {
    const queryClient = await renderView();
    changeElsewhere();
    await queryClient.invalidateQueries();
    await waitFor(() => expect(modeler().xml).toBe(claudeXml));
    expect(patches()).toEqual([]);
  });

  it('asks before replacing unsaved edits; "Load latest" shows the stored diagram', async () => {
    await editAndHitConflict();
    fireEvent.click(screen.getByRole('button', { name: 'Load latest' }));
    await waitFor(() => expect(modeler().xml).toBe(claudeXml));
    expect(screen.queryByText(/changed elsewhere/)).toBeNull();
    expect(patches()).toHaveLength(1);
    expect(stored.diagram).toBe(claudeXml);
  });

  it('"Keep mine" saves the local edits over the newer diagram', async () => {
    await editAndHitConflict();
    fireEvent.click(screen.getByRole('button', { name: 'Keep mine' }));
    await waitFor(() => expect(stored.diagram).toBe(myXml));
    expect(patches().at(-1)?.expectedUpdatedAt).toBe('2026-10-27T00:01:00.000Z');
    expect(screen.queryByText(/changed elsewhere/)).toBeNull();
  });
});
