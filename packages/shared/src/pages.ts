import { z } from 'zod';
import { diagramXmlSchema } from './bpmn.js';
import { pageContentSchema } from './content.js';
import { propertyValuesSchema } from './propertyValueSchema.js';

export const pageKindSchema = z.enum(['doc', 'database', 'dashboard', 'bpmn']);

export type PageKind = z.infer<typeof pageKindSchema>;

export const pageIdSchema = z.uuid();

export const pageSummarySchema = z.object({
  id: pageIdSchema,
  parentId: pageIdSchema.nullable(),
  kind: pageKindSchema,
  title: z.string(),
  icon: z.string().nullable(),
  sortOrder: z.string(),
});

export type PageSummary = z.infer<typeof pageSummarySchema>;

export type PageTreeNode = PageSummary & { children: PageTreeNode[] };

export const pageTreeNodeSchema: z.ZodType<PageTreeNode> = pageSummarySchema.extend({
  get children() {
    return z.array(pageTreeNodeSchema);
  },
});

export const pageTreeSchema = z.array(pageTreeNodeSchema);

export const pageDetailSchema = pageSummarySchema.extend({
  createdAt: z.string(),
  updatedAt: z.string(),
  content: pageContentSchema,
  /** Set when the page is a row of a database page. */
  databaseId: pageIdSchema.nullable(),
  properties: propertyValuesSchema,
  /** BPMN XML of a `bpmn` page; null for other kinds. */
  diagram: z.string().nullable(),
  /** Plain-text description of a `database` page; null for other kinds. */
  description: z.string().nullable(),
});

export type PageDetail = z.infer<typeof pageDetailSchema>;

const titleSchema = z.string().max(500);
const iconSchema = z.string().max(32).nullable();
export const MAX_DESCRIPTION_LENGTH = 2000;
const descriptionSchema = z.string().max(MAX_DESCRIPTION_LENGTH);

export const createPageInputSchema = z.object({
  parentId: pageIdSchema.nullable().optional(),
  title: titleSchema.optional(),
  kind: pageKindSchema.optional(),
});

export type CreatePageInput = z.infer<typeof createPageInputSchema>;

export const updatePageInputSchema = z
  .object({
    title: titleSchema.optional(),
    icon: iconSchema.optional(),
    content: pageContentSchema.optional(),
    /** Database rows only: merged into the stored values; `null` clears one. */
    properties: propertyValuesSchema.optional(),
    /** `bpmn` pages only: the whole diagram as BPMN 2.0 XML. */
    diagram: diagramXmlSchema.optional(),
    /** `database` pages only: plain text, also used in full-text search. */
    description: descriptionSchema.optional(),
    /**
     * Optimistic concurrency: the `updatedAt` the caller read. The update is refused
     * with `conflict` when the page changed since then, so no one overwrites newer work.
     */
    expectedUpdatedAt: z.string().optional(),
  })
  .refine(
    (input) =>
      Object.entries(input).some(
        ([key, value]) => key !== 'expectedUpdatedAt' && value !== undefined,
      ),
    { message: 'Nothing to update' },
  );

export type UpdatePageInput = z.infer<typeof updatePageInputSchema>;

/** Moves a page under `parentId`; without before/after it becomes the last child. */
export const movePageInputSchema = z
  .object({
    parentId: pageIdSchema.nullable(),
    beforeId: pageIdSchema.optional(),
    afterId: pageIdSchema.optional(),
  })
  .refine((input) => input.beforeId === undefined || input.afterId === undefined, {
    message: 'Use either beforeId or afterId, not both',
  });

export type MovePageInput = z.infer<typeof movePageInputSchema>;

export const trashEntrySchema = z.object({
  id: pageIdSchema,
  kind: pageKindSchema,
  title: z.string(),
  icon: z.string().nullable(),
  deletedAt: z.string(),
});

export type TrashEntry = z.infer<typeof trashEntrySchema>;

export const trashListSchema = z.array(trashEntrySchema);
