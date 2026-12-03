import { pageDetailSchema } from '@notiz/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PageApi, errorCode } from './pageApi.js';

describe('page versions (expectedUpdatedAt)', () => {
  let api: PageApi;

  beforeEach(() => {
    api = new PageApi();
  });

  afterEach(async () => {
    await api.close();
  });

  async function patch(id: string, payload: object): Promise<{ status: number; body: unknown }> {
    const response = await api.app.inject({ method: 'PATCH', url: `/api/pages/${id}`, payload });
    return { status: response.statusCode, body: response.json() };
  }

  it('moves updatedAt forward on every update, even within one millisecond', async () => {
    const page = await api.create('Plan');
    let version = page.updatedAt;
    for (const title of ['A', 'B', 'C', 'D']) {
      const saved = pageDetailSchema.parse((await patch(page.id, { title })).body);
      expect(saved.updatedAt > version).toBe(true);
      version = saved.updatedAt;
    }
  });

  it('accepts an update based on the current version', async () => {
    const page = await api.create('Plan');
    const saved = await patch(page.id, { title: 'Final', expectedUpdatedAt: page.updatedAt });
    expect(saved.status).toBe(200);
    expect(pageDetailSchema.parse(saved.body).title).toBe('Final');
  });

  it('refuses an update based on an old version and keeps the newer work', async () => {
    const page = await api.create('Plan');
    await patch(page.id, { title: 'Newer', expectedUpdatedAt: page.updatedAt });

    const stale = await patch(page.id, { title: 'Stale', expectedUpdatedAt: page.updatedAt });
    expect(stale.status).toBe(409);
    expect(errorCode(stale.body)).toBe('conflict');
    expect(JSON.stringify(stale.body)).toContain('Read the page again');

    const current = await api.app.inject({ method: 'GET', url: `/api/pages/${page.id}` });
    expect(pageDetailSchema.parse(current.json()).title).toBe('Newer');
  });

  it('ignores the version when it is not sent and needs a real change', async () => {
    const page = await api.create('Plan');
    expect((await patch(page.id, { title: 'No check' })).status).toBe(200);
    expect((await patch(page.id, { expectedUpdatedAt: page.updatedAt })).status).toBe(400);
  });
});
