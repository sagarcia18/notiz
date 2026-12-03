import { z } from 'zod';

/** Body of POST /api/pages/:id/diagram/layout. */
export const layoutDiagramInputSchema = z.object({
  /** Optional version check, as in a page update. */
  expectedUpdatedAt: z.string().optional(),
});

export type LayoutDiagramInput = z.infer<typeof layoutDiagramInputSchema>;

/** One finding of the BPMN linter (bpmnlint, recommended rules). */
export const diagramIssueSchema = z.object({
  elementId: z.string(),
  /** Name of the element, when it has one. */
  name: z.string().nullable(),
  rule: z.string(),
  message: z.string(),
  severity: z.enum(['error', 'warn']),
});

export type DiagramIssue = z.infer<typeof diagramIssueSchema>;

export const diagramIssueListSchema = z.array(diagramIssueSchema);
