import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { pageDetailSchema, pageIdSchema } from '@notiz/shared';
import { z } from 'zod';
import type { NotizApi } from '../apiClient.js';
import { NotizApiError } from '../apiClient.js';
import { RendererUnavailableError, renderDiagram } from '../diagramRenderer.js';
import { errorResult } from '../toolResult.js';

async function renderPage(
  api: NotizApi,
  id: string,
  format: 'png' | 'svg',
): Promise<CallToolResult> {
  const page = await api.get(`/api/pages/${encodeURIComponent(id)}`, pageDetailSchema);
  if (page.diagram === null) {
    return errorResult('validation_failed: Only diagram pages have a diagram');
  }
  const { png, svg } = await renderDiagram(page.diagram);
  const caption = { type: 'text' as const, text: `Diagram "${page.title}" (${page.updatedAt})` };
  if (format === 'svg') return { content: [caption, { type: 'text', text: svg }] };
  return {
    content: [caption, { type: 'image', data: png.toString('base64'), mimeType: 'image/png' }],
  };
}

export function registerDiagramRenderTools(server: McpServer, api: NotizApi): void {
  server.registerTool(
    'render_diagram',
    {
      title: 'Render diagram',
      description:
        'Draws a BPMN diagram page as the user sees it (bpmn-js in headless Microsoft Edge) ' +
        'and returns a PNG image, or the SVG text with format "svg". Use it to check the ' +
        'layout after changing the XML: overlaps, crossing flows, unreadable labels.',
      inputSchema: {
        id: pageIdSchema.describe('Diagram page id'),
        format: z.enum(['png', 'svg']).optional().describe('Defaults to png'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ id, format }) => {
      try {
        return await renderPage(api, id, format ?? 'png');
      } catch (error) {
        if (error instanceof NotizApiError) return errorResult(`${error.code}: ${error.message}`);
        if (error instanceof RendererUnavailableError) {
          return errorResult(`render_unavailable: ${error.message}`);
        }
        if (error instanceof Error) return errorResult(`render_failed: ${error.message}`);
        throw error;
      }
    },
  );
}
