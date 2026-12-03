import { BpmnModdle, type FromXmlResult, type ModdleElement } from 'bpmn-moddle';
import { ValidationError } from '../errors.js';
import { requireActivePage } from './pages.service.js';
import type { AppDatabase } from '../db/client.js';
import type { PageRow } from '../repositories/pages.repository.js';

/** A diagram page with its stored XML. */
export interface DiagramPage {
  page: PageRow;
  xml: string;
}

export function requireDiagramPage(db: AppDatabase, id: string): DiagramPage {
  const page = requireActivePage(db, id);
  if (page.kind !== 'bpmn' || page.diagramXml === null) {
    throw new ValidationError('Only diagram pages have a diagram');
  }
  return { page, xml: page.diagramXml };
}

/** Parses BPMN XML into the bpmn-moddle object model. */
export async function parseBpmn(xml: string): Promise<FromXmlResult> {
  try {
    return await new BpmnModdle().fromXML(xml);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new ValidationError(`The diagram is not valid BPMN: ${reason}`);
  }
}

function listOf(value: unknown): ModdleElement[] {
  return Array.isArray(value) ? (value as ModdleElement[]) : [];
}

export async function toBpmnXml(definitions: ModdleElement): Promise<string> {
  return (await new BpmnModdle().toXML(definitions, { format: true })).xml;
}

function addOnce(owner: unknown, property: 'incoming' | 'outgoing', flow: ModdleElement): void {
  if (typeof owner !== 'object' || owner === null || !('get' in owner)) return;
  const list = (owner as ModdleElement).get(property);
  if (Array.isArray(list) && !list.includes(flow)) list.push(flow);
}

function completeFlowsOf(container: ModdleElement): void {
  for (const element of listOf(container.get('flowElements'))) {
    if (element.$type === 'bpmn:SequenceFlow') {
      addOnce(element.get('sourceRef'), 'outgoing', element);
      addOnce(element.get('targetRef'), 'incoming', element);
    } else if (element.get('flowElements') !== undefined) {
      completeFlowsOf(element);
    }
  }
}

/**
 * Adds the incoming/outgoing references every sequence flow implies. Hand-written XML often
 * leaves them out, and tools such as the auto layout only follow those references.
 */
export function completeFlowReferences(definitions: ModdleElement): void {
  for (const root of listOf(definitions.get('rootElements'))) {
    if (root.$type === 'bpmn:Process') completeFlowsOf(root);
  }
}

/** True when the diagram has pools (participants) or lanes. */
export function hasPoolsOrLanes(definitions: ModdleElement): boolean {
  return listOf(definitions.get('rootElements')).some((root) => {
    if (root.$type === 'bpmn:Collaboration') return listOf(root.get('participants')).length > 0;
    if (root.$type !== 'bpmn:Process') return false;
    return listOf(root.get('laneSets')).some((set) => listOf(set.get('lanes')).length > 0);
  });
}

function collectFlowElements(container: ModdleElement, into: ModdleElement[]): void {
  for (const element of listOf(container.get('flowElements'))) {
    into.push(element);
    if (element.get('flowElements') !== undefined) collectFlowElements(element, into);
  }
}

/** Every flow element of every process, including those inside sub-processes. */
export function allFlowElements(definitions: ModdleElement): ModdleElement[] {
  const elements: ModdleElement[] = [];
  for (const root of listOf(definitions.get('rootElements'))) {
    if (root.$type === 'bpmn:Process') collectFlowElements(root, elements);
  }
  return elements;
}

/** The outgoing sequence flows of a flow node (after completeFlowReferences). */
export function outgoingFlows(node: ModdleElement): ModdleElement[] {
  return listOf(node.get('outgoing'));
}
