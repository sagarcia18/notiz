import { DEFAULT_BPMN_XML, pageDetailSchema } from '@notiz/shared';
import { chromium } from 'playwright-core';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeRenderer } from '../src/diagramRenderer.js';
import { McpHarness, textOf } from './harness.js';

/** The renderer uses the installed Microsoft Edge; machines without it skip these tests. */
const edgeAvailable = await chromium
  .launch({ channel: 'msedge', headless: true })
  .then(async (browser) => {
    await browser.close();
    return true;
  })
  .catch(() => false);

const PNG_SIGNATURE = '89504e470d0a1a0a';

describe.runIf(edgeAvailable)('render_diagram', () => {
  let mcp: McpHarness;

  beforeEach(async () => {
    mcp = new McpHarness();
    await mcp.connect();
  });

  afterEach(async () => {
    await mcp.close();
  });

  afterAll(async () => {
    await closeRenderer();
  });

  async function createDiagram(): Promise<string> {
    const page = pageDetailSchema.parse(
      await mcp.json('create_page', { title: 'Flow', kind: 'bpmn' }),
    );
    const diagram = DEFAULT_BPMN_XML.replace(
      '<bpmn:startEvent id="StartEvent_1" />',
      '<bpmn:startEvent id="StartEvent_1" name="Go" />',
    );
    await mcp.json('update_page', { id: page.id, diagram });
    return page.id;
  }

  it('returns the diagram as a PNG image', async () => {
    const id = await createDiagram();
    const result = await mcp.call('render_diagram', { id });
    expect(result.isError).toBeFalsy();
    const image = result.content.find((item) => item.type === 'image');
    expect(image?.mimeType).toBe('image/png');
    const bytes = Buffer.from(image?.type === 'image' ? image.data : '', 'base64');
    expect(bytes.subarray(0, 8).toString('hex')).toBe(PNG_SIGNATURE);
    expect(bytes.length).toBeGreaterThan(1000);
  }, 30_000);

  it('returns the SVG text on request', async () => {
    const id = await createDiagram();
    const result = await mcp.call('render_diagram', { id, format: 'svg' });
    expect(textOf(result)).toContain('Diagram "Flow"');
    const svg = result.content.at(-1);
    expect(svg?.type === 'text' ? svg.text : '').toMatch(/^<\?xml[\s\S]*<svg[\s\S]*Go/);
  }, 30_000);

  it('draws an event-based gateway after auto layout', async () => {
    const page = pageDetailSchema.parse(
      await mcp.json('create_page', { title: 'Offer', kind: 'bpmn' }),
    );
    const diagram = DEFAULT_BPMN_XML.replace(
      '<bpmn:startEvent id="StartEvent_1" />',
      '<bpmn:startEvent id="StartEvent_1" />' +
        '<bpmn:eventBasedGateway id="Wait" name="Wait for answer" />' +
        '<bpmn:intermediateCatchEvent id="Reply" name="Reply received">' +
        '<bpmn:messageEventDefinition /></bpmn:intermediateCatchEvent>' +
        '<bpmn:intermediateCatchEvent id="Timeout" name="3 days">' +
        '<bpmn:timerEventDefinition /></bpmn:intermediateCatchEvent>' +
        '<bpmn:sequenceFlow id="F1" sourceRef="StartEvent_1" targetRef="Wait" />' +
        '<bpmn:sequenceFlow id="F2" sourceRef="Wait" targetRef="Reply" />' +
        '<bpmn:sequenceFlow id="F3" sourceRef="Wait" targetRef="Timeout" />',
    );
    await mcp.json('update_page', { id: page.id, diagram });
    await mcp.json('layout_diagram', { id: page.id });
    const result = await mcp.call('render_diagram', { id: page.id, format: 'svg' });
    const svg = result.content.at(-1);
    const text = svg?.type === 'text' ? svg.text : '';
    expect(text).toContain('Wait for answer');
    expect(text).toContain('Reply received');
    // bpmn-js draws the gateway as a diamond holding a pentagon (the event-based marker).
    expect(text).toContain('<polygon points="25,0 50,25 25,50 0,25"');
    expect(text).toMatch(/<path d="m 18,22 7\.36/);
  }, 30_000);

  it('refuses pages that are not diagrams', async () => {
    const doc = pageDetailSchema.parse(await mcp.json('create_page', { title: 'Notes' }));
    const result = await mcp.call('render_diagram', { id: doc.id });
    expect(textOf(result)).toMatch(/^validation_failed: /);
  });
});
