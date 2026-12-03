import {
  DEFAULT_BPMN_XML,
  type DiagramIssue,
  type PageDetail,
  diagramIssueListSchema,
  extractDiagramLinks,
  pageDetailSchema,
} from '@notiz/shared';
import type { LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { diagramLinking, eventGatewayDiagram } from './diagramXml.js';
import { PageApi, errorCode } from './pageApi.js';

const specId = '00000000-0000-4000-8000-0000000000d1';

/** Start -> linked task, without any DI (no shapes), plus a disconnected task. */
const undrawnXml = diagramLinking({ Review: specId })
  .replace(/<bpmndi:BPMNDiagram[\s\S]*<\/bpmndi:BPMNDiagram>/, '')
  .replace(
    '</bpmn:process>',
    '<bpmn:task id="Lonely" name="Forgotten step" />' +
      '<bpmn:sequenceFlow id="Flow_1" sourceRef="StartEvent_1" targetRef="Review" />' +
      '</bpmn:process>',
  );

const withLane = DEFAULT_BPMN_XML.replace(
  '<bpmn:startEvent id="StartEvent_1" />',
  '<bpmn:laneSet id="LaneSet_1"><bpmn:lane id="Lane_1" name="Team">' +
    '<bpmn:flowNodeRef>StartEvent_1</bpmn:flowNodeRef></bpmn:lane></bpmn:laneSet>' +
    '<bpmn:startEvent id="StartEvent_1" />',
);

/** x of the shape drawn for `elementId`. */
function xOf(diagram: string, elementId: string): number {
  const shape = new RegExp(`bpmnElement="${elementId}">\\s*<dc:Bounds x="(\\d+)"`).exec(diagram);
  return Number(shape?.[1] ?? Number.NaN);
}

describe('diagram layout and lint', () => {
  let api: PageApi;

  beforeEach(() => {
    api = new PageApi();
  });

  afterEach(async () => {
    await api.close();
  });

  async function createDiagram(diagram: string): Promise<PageDetail> {
    const created = await api.app.inject({
      method: 'POST',
      url: '/api/pages',
      payload: { title: 'Flow', kind: 'bpmn' },
    });
    const { id } = pageDetailSchema.parse(created.json());
    const saved = await api.app.inject({
      method: 'PATCH',
      url: `/api/pages/${id}`,
      payload: { diagram },
    });
    return pageDetailSchema.parse(saved.json());
  }

  function layout(id: string, payload: object = {}): Promise<LightMyRequestResponse> {
    return api.app.inject({ method: 'POST', url: `/api/pages/${id}/diagram/layout`, payload });
  }

  it('lays out a diagram, keeping ids, names and task links', async () => {
    const page = await createDiagram(undrawnXml);
    const response = await layout(page.id);
    expect(response.statusCode).toBe(200);
    const laidOut = pageDetailSchema.parse(response.json());
    const diagram = laidOut.diagram ?? '';
    expect(diagram).toContain('bpmnElement="Review"');
    // Flows written without incoming/outgoing references still get drawn, left to right.
    expect(diagram).toMatch(/<bpmndi:BPMNEdge id="Flow_1_di" bpmnElement="Flow_1">/);
    expect(xOf(diagram, 'Review')).toBeGreaterThan(xOf(diagram, 'StartEvent_1'));
    expect(diagram).toContain('name="Forgotten step"');
    expect(extractDiagramLinks(diagram)).toEqual([{ elementId: 'Review', pageId: specId }]);
    expect(laidOut.updatedAt > page.updatedAt).toBe(true);
  });

  it('refuses diagrams with lanes and stale versions', async () => {
    const laned = await createDiagram(withLane);
    const lanes = await layout(laned.id);
    expect(lanes.statusCode).toBe(400);
    expect(JSON.stringify(lanes.json())).toContain('pools and lanes');

    const page = await createDiagram(undrawnXml);
    const stale = await layout(page.id, { expectedUpdatedAt: '2000-01-01T00:00:00.000Z' });
    expect(stale.statusCode).toBe(409);
    expect(errorCode(stale.json())).toBe('conflict');
  });

  it('lints a diagram and names the disconnected task', async () => {
    const page = await createDiagram(undrawnXml);
    const response = await api.app.inject({
      method: 'GET',
      url: `/api/pages/${page.id}/diagram/lint`,
    });
    const issues = diagramIssueListSchema.parse(response.json());
    expect(issues).toContainEqual(
      expect.objectContaining({
        elementId: 'Lonely',
        name: 'Forgotten step',
        rule: 'no-disconnected',
        severity: 'error',
      }),
    );
    expect(issues.some((issue) => issue.rule === 'end-event-required')).toBe(true);
  });

  async function lint(diagram: string): Promise<DiagramIssue[]> {
    const page = await createDiagram(diagram);
    const response = await api.app.inject({
      method: 'GET',
      url: `/api/pages/${page.id}/diagram/lint`,
    });
    return diagramIssueListSchema.parse(response.json());
  }

  it('lints flows written without incoming/outgoing references', async () => {
    const issues = await lint(eventGatewayDiagram());
    const rules = issues.map((issue) => issue.rule);
    expect(rules).not.toContain('no-disconnected');
    expect(rules).not.toContain('event-based-gateway');
    expect(rules).not.toContain('event-based-gateway-target');
  });

  it('flags event-based gateway branches that do not wait for an event', async () => {
    const issues = await lint(
      eventGatewayDiagram('<bpmn:task id="Remind" name="Send reminder" />'),
    );
    expect(issues).toContainEqual(
      expect.objectContaining({
        elementId: 'F3',
        rule: 'event-based-gateway-target',
        severity: 'error',
      }),
    );
    expect(issues.filter((issue) => issue.rule === 'event-based-gateway-target')).toHaveLength(1);
  });

  it('lays out an event-based gateway with its branches to the right', async () => {
    const page = await createDiagram(eventGatewayDiagram());
    const diagram = pageDetailSchema.parse((await layout(page.id)).json()).diagram ?? '';
    expect(diagram).toContain('<bpmn:eventBasedGateway id="Wait"');
    for (const flow of ['F1', 'F2', 'F3', 'F4', 'F5']) {
      expect(diagram).toContain(`bpmnElement="${flow}"`);
    }
    expect(xOf(diagram, 'Wait')).toBeGreaterThan(xOf(diagram, 'Start'));
    expect(xOf(diagram, 'Reply')).toBeGreaterThan(xOf(diagram, 'Wait'));
    expect(xOf(diagram, 'Timeout')).toBeGreaterThan(xOf(diagram, 'Wait'));
  });

  it('only works on diagram pages', async () => {
    const doc = await api.create('Notes');
    const response = await api.app.inject({
      method: 'GET',
      url: `/api/pages/${doc.id}/diagram/lint`,
    });
    expect(errorCode(response.json())).toBe('validation_failed');
  });
});
