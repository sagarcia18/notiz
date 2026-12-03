import { DEFAULT_BPMN_XML, diagramIssueListSchema, pageDetailSchema } from '@notiz/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { McpHarness, textOf } from './harness.js';

/** Start event and a task without shapes, plus a task nothing connects to. */
const sketchXml = DEFAULT_BPMN_XML.replace(
  /<bpmndi:BPMNDiagram[\s\S]*<\/bpmndi:BPMNDiagram>/,
  '',
).replace(
  '<bpmn:startEvent id="StartEvent_1" />',
  '<bpmn:startEvent id="StartEvent_1" name="Start" />' +
    '<bpmn:task id="Task_1" name="Review" />' +
    '<bpmn:task id="Lonely" name="Forgotten step" />' +
    '<bpmn:sequenceFlow id="Flow_1" sourceRef="StartEvent_1" targetRef="Task_1" />',
);

describe('diagram tools', () => {
  let mcp: McpHarness;

  beforeEach(async () => {
    mcp = new McpHarness();
    await mcp.connect();
  });

  afterEach(async () => {
    await mcp.close();
  });

  async function createDiagram(): Promise<string> {
    const page = pageDetailSchema.parse(
      await mcp.json('create_page', { title: 'Flow', kind: 'bpmn' }),
    );
    await mcp.json('update_page', { id: page.id, diagram: sketchXml });
    return page.id;
  }

  it('lays out a diagram so every element gets a shape', async () => {
    const id = await createDiagram();
    expect(await mcp.json('layout_diagram', { id })).toMatchObject({ id, laidOut: true });
    const page = pageDetailSchema.parse(await mcp.json('get_page', { id }));
    expect(page.diagram).toContain('bpmnElement="Task_1"');
    expect(page.diagram).toContain('bpmnElement="Lonely"');
  });

  it('reports a stale version as a conflict', async () => {
    const id = await createDiagram();
    const result = await mcp.call('layout_diagram', {
      id,
      expectedUpdatedAt: '2000-01-01T00:00:00.000Z',
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/^conflict: /);
  });

  it('validates a diagram and finds the disconnected task', async () => {
    const id = await createDiagram();
    const issues = diagramIssueListSchema.parse(await mcp.json('validate_diagram', { id }));
    expect(issues).toContainEqual(
      expect.objectContaining({
        elementId: 'Lonely',
        name: 'Forgotten step',
        rule: 'no-disconnected',
      }),
    );
  });
});
