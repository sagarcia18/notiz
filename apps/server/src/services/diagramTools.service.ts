import type { DiagramIssue, LayoutDiagramInput, PageDetail } from '@notiz/shared';
import { layoutProcess } from 'bpmn-auto-layout';
import bpmnlint, { type LintReport } from 'bpmnlint';
import NodeResolver from 'bpmnlint/lib/resolver/node-resolver.js';
import type { AppDatabase } from '../db/client.js';
import { ValidationError } from '../errors.js';
import {
  completeFlowReferences,
  hasPoolsOrLanes,
  parseBpmn,
  requireDiagramPage,
  toBpmnXml,
} from './bpmnModel.js';
import {
  EVENT_GATEWAY_TARGET_MESSAGE,
  EVENT_GATEWAY_TARGET_RULE,
  invalidEventGatewayFlows,
} from './eventGatewayCheck.js';
import { updatePage } from './pages.service.js';

/**
 * Rearranges the diagram with bpmn-auto-layout and saves it. Element ids, names and task links
 * are kept; only positions change. Diagrams with pools or lanes are refused, because the layout
 * would drop them.
 */
export async function layoutDiagram(
  db: AppDatabase,
  id: string,
  input: LayoutDiagramInput,
): Promise<PageDetail> {
  const { page, xml } = requireDiagramPage(db, id);
  const { rootElement } = await parseBpmn(xml);
  if (hasPoolsOrLanes(rootElement)) {
    throw new ValidationError('Auto layout supports diagrams without pools and lanes only');
  }
  completeFlowReferences(rootElement);
  const diagram = await layoutProcess(await toBpmnXml(rootElement));
  // The version read above guards against changes made while the layout ran.
  const expectedUpdatedAt = input.expectedUpdatedAt ?? page.updatedAt;
  return updatePage(db, id, { diagram, expectedUpdatedAt });
}

function toIssues(
  rule: string,
  reports: LintReport[],
  names: (id: string) => string | null,
): DiagramIssue[] {
  return reports.map((report) => ({
    elementId: report.id ?? '',
    name: report.id === undefined ? null : names(report.id),
    rule,
    message: report.message,
    severity: report.category === 'warn' ? 'warn' : 'error',
  }));
}

/** Checks the diagram with the recommended bpmnlint rules; errors come first. */
export async function lintDiagram(db: AppDatabase, id: string): Promise<DiagramIssue[]> {
  const { xml } = requireDiagramPage(db, id);
  const { rootElement, elementsById } = await parseBpmn(xml);
  // The rules follow incoming/outgoing references, which hand-written XML often leaves out.
  completeFlowReferences(rootElement);
  const linter = new bpmnlint.Linter({ resolver: new NodeResolver() });
  const results = await linter.lint(rootElement, { extends: 'bpmnlint:recommended' });
  const gatewayReports = invalidEventGatewayFlows(rootElement).map((flowId): LintReport => ({
    id: flowId,
    message: EVENT_GATEWAY_TARGET_MESSAGE,
    category: 'error',
  }));
  const names = (elementId: string): string | null => {
    const name = elementsById[elementId]?.name;
    return typeof name === 'string' && name.trim() !== '' ? name : null;
  };
  const issues = [
    ...Object.entries(results).flatMap(([rule, reports]) => toIssues(rule, reports, names)),
    ...toIssues(EVENT_GATEWAY_TARGET_RULE, gatewayReports, names),
  ];
  return issues.sort((a, b) => Number(a.severity === 'warn') - Number(b.severity === 'warn'));
}
