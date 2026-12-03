import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  diagramIssueListSchema,
  diagramLinkListSchema,
  diagramUsageListSchema,
  pageDetailSchema,
  pageIdSchema,
} from '@notiz/shared';
import { z } from 'zod';
import type { NotizApi } from '../apiClient.js';
import { runTool } from '../toolResult.js';

function diagramPath(id: string): string {
  return `/api/pages/${encodeURIComponent(id)}/diagram`;
}

export function registerDiagramTools(server: McpServer, api: NotizApi): void {
  server.registerTool(
    'get_diagram_links',
    {
      title: 'Get diagram links',
      description:
        'Elements of a BPMN diagram page that link to pages or database rows ' +
        '(notiz:pageId in the XML), resolved with title, row status, and row count and ' +
        'description for linked databases. state "missing" means the target is gone. ' +
        'Links are changed by editing the diagram XML with update_page.',
      inputSchema: { diagramId: pageIdSchema },
      annotations: { readOnlyHint: true },
    },
    ({ diagramId }) =>
      runTool(() =>
        api.get(`/api/pages/${encodeURIComponent(diagramId)}/diagram-links`, diagramLinkListSchema),
      ),
  );

  server.registerTool(
    'get_diagram_usages',
    {
      title: 'Get diagram usages',
      description: 'Active BPMN diagrams that link to the given page ("used in diagrams").',
      inputSchema: { pageId: pageIdSchema },
      annotations: { readOnlyHint: true },
    },
    ({ pageId }) =>
      runTool(() =>
        api.get(`/api/pages/${encodeURIComponent(pageId)}/diagram-usages`, diagramUsageListSchema),
      ),
  );

  server.registerTool(
    'layout_diagram',
    {
      title: 'Auto-layout diagram',
      description:
        'Rearranges a BPMN diagram page automatically (left to right) and saves it. Ids, names ' +
        'and task links stay; only positions change. Use it after adding elements through the ' +
        'XML. Diagrams with pools or lanes are refused. Check the result with render_diagram.',
      inputSchema: {
        id: pageIdSchema.describe('Diagram page id'),
        expectedUpdatedAt: z
          .string()
          .optional()
          .describe('The updatedAt from your last read; refused with conflict if it changed'),
      },
    },
    ({ id, expectedUpdatedAt }) =>
      runTool(async () => {
        const page = await api.post(
          `${diagramPath(id)}/layout`,
          { expectedUpdatedAt },
          pageDetailSchema,
        );
        return { id: page.id, title: page.title, updatedAt: page.updatedAt, laidOut: true };
      }),
  );

  server.registerTool(
    'validate_diagram',
    {
      title: 'Validate diagram',
      description:
        'Checks a BPMN diagram page with the recommended bpmnlint rules: disconnected ' +
        'elements, missing start or end events, unnamed elements, implicit splits, elements ' +
        'without shapes, event-based gateway rules (at least two outgoing flows, no conditions, ' +
        'each leading to an intermediate catch event or receive task) and more. Returns issues with elementId, name, rule, message and ' +
        'severity (errors first); an empty list means no findings.',
      inputSchema: { id: pageIdSchema.describe('Diagram page id') },
      annotations: { readOnlyHint: true },
    },
    ({ id }) => runTool(() => api.get(`${diagramPath(id)}/lint`, diagramIssueListSchema)),
  );
}
