# Notiz architecture

Personal, single-user, local-first Notion replacement. Runs on Windows; all data lives in `DATA_DIR`.

## Stack

| Area     | Choice                                                                 | Why                                                                 |
| -------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Language | TypeScript 6 (strict)                                                  | One language end to end; shared API types.                          |
| Monorepo | pnpm workspaces                                                        | Fast, strict dependency isolation.                                  |
| Web      | React 19, Vite, React Router, TanStack Query, CSS Modules              | CSS Modules: no extra dependency, scoped styles next to components. |
| Editor   | BlockNote (Phase 2)                                                    | Notion-like block editing out of the box.                           |
| Charts   | Recharts, react-grid-layout (Phase 4)                                  | Declarative charts; draggable dashboard grid.                       |
| Diagrams | bpmn-js (Phase 5)                                                      | The bpmn.io BPMN 2.0 modeler; its bpmn.io logo must stay visible.   |
| Server   | Fastify 5, better-sqlite3, Drizzle ORM + drizzle-kit migrations, Zod 4 | Synchronous SQLite is fast and simple for a single user.            |
| Search   | SQLite FTS5                                                            | Built into SQLite; no extra service.                                |
| Claude   | MCP server (`packages/mcp`, Phase 6) calling the REST API              | The API stays the only way to change data.                          |
| Import   | fflate (Phase 7)                                                       | Small, dependency-free unzip for Notion exports.                    |
| Quality  | Vitest, Playwright (Phase 8), ESLint (type-aware), Prettier, Husky     |                                                                     |

pnpm is installed per user via `corepack enable --install-directory %USERPROFILE%\.local\bin pnpm` (no admin rights needed).

## Folder structure

```
apps/
  server/
    drizzle/            SQL migrations (generated + custom), never edited after commit
    src/
      config.ts         env -> AppConfig (DATA_DIR, API_PORT)
      app.ts            buildApp(): Fastify instance, error handler, routes
      index.ts          process entry: migrate, listen
      errors.ts         DomainError subclasses + central HTTP error handler
      db/               schema.ts (Drizzle), client.ts, migrate.ts
      routes/           HTTP only: Zod validation + mapping
      services/         business logic, throws DomainError
      repositories/     the only code that touches SQL
      storage/          attachment files on disk
      import/           pure Notion export parsing (zip, CSV, Markdown, type inference)
    test/               Vitest API + migration tests (in-memory SQLite)
  web/
    src/
      app/              App shell, router, layout, global CSS
      features/<name>/  hooks (data fetching) + presentational components
      lib/              apiClient (fetch + schema validation)
packages/
  shared/               Zod schemas + types: the API contract
  mcp/                  MCP server (Phase 6): apiClient, tools/<area>.tools.ts, stdio entry
docs/ARCHITECTURE.md
```

## Data model

All IDs are UUID strings. Timestamps are ISO-8601 UTC text. JSON columns hold text.

### pages (Phase 0)

| Column                                   | Notes                                                               |
| ---------------------------------------- | ------------------------------------------------------------------- |
| `id`                                     | PK                                                                  |
| `parent_id`                              | FK -> pages.id, null for root pages                                 |
| `kind`                                   | `doc` \| `database` \| `dashboard` \| `bpmn`                        |
| `title`, `icon`                          |                                                                     |
| `sort_order`                             | Fractional index key (text); reorder without renumbering siblings   |
| `content_json`                           | BlockNote document                                                  |
| `properties_json`                        | Values when the page is a database row, keyed by property id        |
| `diagram_xml`                            | BPMN 2.0 XML of a `bpmn` page (Phase 5), null for other kinds       |
| `description`                            | Plain text of a `database` page (migration `0007`), null for others |
| `is_template`                            | Boolean                                                             |
| `created_at`, `updated_at`, `deleted_at` | `deleted_at` set = in trash (soft delete)                           |

Trash: deleting a page soft-deletes its whole active subtree with one shared `deleted_at` timestamp. The trash lists only "trash roots" (trashed pages whose parent is not trashed at the same moment). Restoring a page restores the descendants that carry the same `deleted_at`; subpages trashed earlier stay in the trash. If the parent is still trashed, the restored page moves to the top level. Invariant: a trashed page never has active descendants. Nothing is hard-deleted except via the explicit "delete forever" / "empty trash" actions, which also remove the `pages_fts` rows.

Sort keys: `sort_order` is a base-62 fractional key (`sortKeyBetween` in `packages/shared/src/sortKey.ts`), compared bytewise. Moving or creating a page computes a key between its new neighbours; siblings are never renumbered.

### pages_fts (Phase 0)

Standalone FTS5 table (`page_id` unindexed, `title`, `body`), tokenizer `unicode61 remove_diacritics 2` so "deteccion" finds "Detección". Kept in sync by the page service, because `body` is plain text extracted from BlockNote JSON in TypeScript.

### attachments (Phase 2)

| Column         | Notes                                                                        |
| -------------- | ---------------------------------------------------------------------------- |
| `id`           | PK                                                                           |
| `page_id`      | FK -> pages.id                                                               |
| `file_name`    | Original name as uploaded (shown to the user)                                |
| `stored_path`  | Relative to `DATA_DIR`: `attachments/<pageId>/<attachmentId>-<safeFileName>` |
| `mime`, `size` | Content type from the upload, size in bytes                                  |
| `created_at`   |                                                                              |

Files are written to disk first and the row is inserted afterwards; a failed or oversized upload (limit 50 MB) leaves nothing behind. Moving a page to the trash keeps its files; "delete forever" / "empty trash" delete the rows in the same transaction as the pages and then remove the `attachments/<pageId>` folders. Files whose block was removed from the document stay on disk (no orphan cleanup yet). Downloads are served with `nosniff`, a sandboxing CSP, and `inline` disposition only for images, audio, video and PDF.

### Page content (Phase 2)

`content_json` stores the BlockNote document (array of blocks) exactly as the editor produces it. The server validates only the outline (every block has a `type`; `children` are blocks) and keeps all other fields. Every content save also rewrites `pages_fts.body` with `extractPlainText` (`packages/shared/src/content.ts`): one line per block, inline text, link text, table cells, file names and captions. The web app saves the whole document, debounced (800 ms) and serialized, and flushes pending changes when the page is left.

### db_properties (Phase 3)

| Column         | Notes                                                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `id`           | PK                                                                                                                     |
| `database_id`  | FK -> pages.id (a page of kind `database`)                                                                             |
| `name`         |                                                                                                                        |
| `type`         | `title` \| `text` \| `number` \| `select` \| `multi_select` \| `status` \| `date` \| `checkbox` \| `url` \| `relation` |
| `options_json` | Choices `{ id, name, color, group? }`; `group` (`todo` \| `in_progress` \| `complete`) only for status                 |
| `config_json`  | Type settings (migration `0009_property_config`): `{ relationDatabaseId }` for relations, else `{}`                    |
| `sort_order`   | Fractional key; creation order of the properties                                                                       |

### db_views (Phase 3)

| Column        | Notes                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------- |
| `id`          | PK                                                                                        |
| `database_id` | FK -> pages.id                                                                            |
| `type`        | `table` \| `board`                                                                        |
| `name`        |                                                                                           |
| `config_json` | `viewConfigSchema`: `filters`, `sorts`, `columns`, `groupByPropertyId`, `cardPropertyIds` |
| `sort_order`  | Fractional key; tab order                                                                 |

### Databases (Phase 3)

- A new database page gets one `title` property ("Name") and one table view ("Table"). Each database has exactly one title property; it cannot be retyped or deleted, and its value is the row page's `title` (so search and the page header keep working).
- **Description:** a database page has a plain-text `description` (max 2000 chars, `PATCH { description }`, rejected with 400 on other kinds). `PageDetail.description` is `''` for databases without one and `null` for other kinds. Saving it rewrites `pages_fts.body` (databases have no block content). Edited in a text box under the database title.
- **Rows** are pages (kind `doc`) whose parent is the database page. Their other values live in `properties_json`, keyed by property id: strings for text/url, numbers, booleans, option ids for select/status, a list of distinct option ids for `multi_select` (Phase 7; an empty list counts as empty), `YYYY-MM-DD` for dates. Values are validated against the property type on every write (`isValidPropertyValue`); `PATCH /api/pages/:id { properties }` merges, `null` removes a value. `PageDetail` carries `databaseId` and `properties` for rows.
- Rows are hidden from the sidebar tree. Pages cannot be created in or moved into a database except through `POST /api/databases/:id/rows`; reordering rows inside their database uses the normal move endpoint.
- **Schema changes rewrite data in the same transaction** (rows in the trash included): deleting a property removes its values and its references in view configs; changing the type converts values with `convertPropertyValue` (options become their names and back, numbers/dates are parsed from text, anything else is cleared) and drops filters/grouping on it; removing an option clears the values that used it.
- **Querying:** `GET /api/views/:id/rows` loads the active rows and applies the view's filters (all must match; filters on missing properties or with operators unfit for the type are skipped) and sorts in TypeScript (`services/rowQuery.ts`). Empty values sort last; ties and views without sorts keep the manual `sort_order`. Board grouping is done in the web app from these rows.
- Deleting a database forever also deletes its `db_properties` and `db_views` rows.

### dashboard_widgets (Phase 4)

| Column         | Notes                                                                                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`           | PK                                                                                                                                                               |
| `dashboard_id` | FK -> pages.id (a page of kind `dashboard`)                                                                                                                      |
| `config_json`  | `widgetConfigSchema`: `type` (`kpi` \| `bar` \| `pie`), `title`, `databaseId`, `viewId`, `metric`, `metricPropertyId`, `groupByPropertyId`, `groupByStatusGroup` |
| `layout_json`  | `{ x, y, w, h }` in grid units; 12 columns, `x + w <= 12`                                                                                                        |
| `created_at`   | Widget order in the list, ties by insertion (the grid uses layout)                                                                                               |

### settings (Phase 6, migration `0008_settings`)

Key/value table (`key` primary key, `value_json`). Holds `mcp_enabled` (JSON boolean; a missing row means on). Read and written only through `settings.repository` / `settings.service`.

### diagram_links (Phase 5, migration `0006_diagram_links`)

Derived index of the `notiz:pageId` attributes in `pages.diagram_xml`; the XML stays the source of truth.

| Column       | Notes                                                                        |
| ------------ | ---------------------------------------------------------------------------- |
| `diagram_id` | FK -> pages.id (a page of kind `bpmn`), indexed                              |
| `element_id` | BPMN element id of the linked task                                           |
| `page_id`    | Linked page id, indexed; no FK (may point to a purged page or an invalid id) |

### Dashboards (Phase 4)

- A dashboard is a page of kind `dashboard` with widgets instead of content. Like databases, it cannot have subpages (create and move answer 409).
- **One aggregation service** (`services/aggregation.service.ts`) computes every number: it loads the active rows of `databaseId`, narrows them with the filters of `viewId` (reusing `rowQuery.filterRows`; the view's sorts are irrelevant), then the pure `aggregateRows` applies the metric (`count`, or `sum`/`avg` of a number property; rows without a number are ignored, an average of nothing is `null`). Bar and pie widgets group by a select/status property in option order, or a status property by status group (To-do / In progress / Complete); every option gets a bucket (also with 0), rows without a value or with a removed option go to a trailing "No value" bucket.
- `GET /api/widgets/:id/data` answers `{ state, total, buckets }`. `unconfigured`: no database chosen yet (or a chart without grouping). `source_missing`: the database is trashed/deleted, the view belongs to another database or is gone, or a property is gone or has an unfitting type. Configs are not rewritten when sources change; the widget just reports `source_missing`.
- Saving a config checks that it does not resolve to `source_missing` (400 otherwise). New widgets without a layout go below the lowest widget in the left column.
- Deleting a dashboard forever also deletes its widgets.
- Web: the widget data query key starts with `['databases', databaseId]`, so every database mutation refreshes the widgets that read from it. `DashboardView` is lazy-loaded (Recharts + react-grid-layout); the grid uses `absoluteStrategy` (no CSS transforms) so the fixed-position settings popover is not displaced, and only changed positions are saved (`PUT /layout`).

### BPMN diagrams (Phase 5)

- A diagram is a page of kind `bpmn`. Its BPMN 2.0 XML lives in `pages.diagram_xml` (migration `0005_bpmn`), not in `content_json` (that stays the BlockNote document) and not as an attachment file: the XML is page content that is edited and searched, and keeping it in the row lets a save and its `pages_fts` update share one transaction (trash and purge need nothing extra).
- New `bpmn` pages start with `DEFAULT_BPMN_XML` (one start event). `PageDetail.diagram` is the XML for diagram pages and `null` otherwise.
- `PATCH /api/pages/:id { diagram }` replaces the whole diagram. It is accepted only for `bpmn` pages, must contain a `definitions` root element and is at most 5 MB (`diagramXmlSchema`); full XML validation is left to bpmn-js. Diagram pages reject `content` and, like dashboards, cannot have subpages (409).
- Every diagram save rewrites `pages_fts.body` with `extractBpmnText` (`packages/shared/src/bpmn.ts`): element `name` attributes (tasks, events, gateways, pools, lanes, flows), text annotations and documentation, entities decoded, one per line.
- Web: `features/bpmn` - lazy `BpmnView` (bpmn-js Modeler on a light canvas, also in dark mode). Every `commandStack.changed` serializes the diagram and schedules it in the shared `useSaveQueue` hook (same debounce and flush-on-leave as the block editor). Import replaces the diagram from a `.bpmn` file and saves it; export downloads `.bpmn` or `.svg`.

- **Task links:** a task (any `bpmn:*Task`) can link to a page or database row, a data store (`bpmn:DataStoreReference`) to a database (the picker offers only databases), and a data object (`bpmn:DataObjectReference`) to a database row (the picker offers only rows), with the extension attribute `notiz:pageId` (namespace `NOTIZ_BPMN_NAMESPACE`, declared to bpmn-js as a moddle extension), so links live in the XML and survive copy/paste, undo, import and export. There is no link table: `GET /api/pages/:id/diagram-links` parses the stored XML (`extractDiagramLinks`) and resolves each link to `{ elementId, pageId, state, title, icon, status, rowCount, description }`. For database targets `rowCount` counts the active rows and `description` is the database description (the badge shows "▦ Title · N rows" with the description as hover text); both are `null` for other pages. `state` is `missing` for trashed, deleted or invalid targets; `status` is the option of the row's first status property (property order), else `null`. Saving never fails because of a link.
- **Backlinks:** every diagram save rewrites that diagram's `diagram_links` rows in the same transaction as the page and `pages_fts`; purging a diagram deletes its rows; trashed diagrams are filtered out on read. The server rebuilds the whole table from the stored XML on start (`rebuildDiagramLinks`, idempotent), which also backfills diagrams saved before the table existed. `GET /api/pages/:id/diagram-usages` lists the active diagrams linking to a page, once each, ordered by title; the web shows them as "Used in diagrams" under the page header. The badges endpoint still parses the XML.
- Web: the toolbar offers "Link page…" while one task is selected (`LinkPicker`: pages from the tree without the diagram itself, or rows of a chosen database's first view; "Remove link"). Links are set with `modeling.updateProperties`, so they autosave and undo like any edit. `LinkBadge`s are rendered with portals into detached hosts that bpmn-js places as overlays below the tasks; the links query is refetched after every diagram save and on window focus.

### multi_select (Phase 7)

No migration: `db_properties.type` is plain text. Options live in `options_json` like select (`hasOptions(type)` in shared). Values are id lists; text conversion joins option names with `, ` and splits on commas the other way; select/status <-> multi_select keeps the ids that still exist (to select: the first). Filters: `contains` / `not_contains` (value = option id), `is_empty` / `is_not_empty`; sorting uses the first chosen option in option order. Boards and dashboards do not group by multi-select. Web: `MultiChoiceCell` (pills + checkbox popover), board cards show all pills; MCP returns option names as a list.

### relation (Phase 7)

- A `relation` property links rows to rows of a **target database** (`DatabaseProperty.relationDatabaseId`, stored in `db_properties.config_json`; may be the same database). Create and type changes to `relation` require `relationDatabaseId`, which must be an active database (400 without, 404 for a non-database). One-way: the target gets no reverse column.
- Values are lists of distinct row ids (`isValidPropertyValue` checks the shape). `mergeRowValues` also requires every **new** id to be an active row of the target; ids already stored may stay, so a row trashed later never blocks saving. The web cell hides rows it does not list and drops them on the next toggle.
- Changing the type to or from `relation` clears the values (`convertPropertyValue` returns null); changing the target clears them too and removes the property's filters. Relation values have no plain text (`valueToText` is `''`), so sorting by a relation is a no-op and they are not in search.
- Filters: `contains` / `not_contains` (value = row id), `is_empty` / `is_not_empty`. Boards and dashboards do not group by relations. Notion imports never create relations (they stay text); the MCP server returns relation values as row ids.
- Web: `PropertyMenu` shows a database picker (`RelationTargetSelect`) and sends the type change only once a database is chosen; `RelationCell` shows the linked titles and a popover with search, checkboxes and ↗ links; titles come from `POST /api/databases/:id/query` (first 500 rows), cached under the target's `['databases', id]` key.

### Notion import (Phase 7)

`POST /api/import/notion` (multipart, field `file`, max 500 MB) takes Notion's "Markdown & CSV" export zip. `import.routes` -> `notionImport.service` -> `NotionImporter`, which only calls the existing page, database, row and attachment services, so validation, FTS and sort keys work as for normal edits. Pure parsing lives in `apps/server/src/import/`:

- `zipEntries` (fflate): unpacks into memory, also nested `Part-N.zip` files, capped at 1 GB unpacked; `__MACOSX` ignored.
- `exportTree`: `Page <id>.md` is a page, `Page <id>/` holds its subpages and files; `Db <id>.csv` is a database (prefers `Db <id>_all.csv`, which has all rows, over the view CSV), `Db <id>/` holds the row pages, matched to CSV rows by title. The `# Title` line and, for rows, the `Name: value` property lines are dropped from the body. Folders without a page (e.g. the export's top folder) are skipped. Children are ordered as the parent links them, then by title.
- `markdownBlocks` / `inlineMarkdown`: headings (h4+ -> h3), paragraphs, nested bullet/numbered/check lists, quotes, code blocks, dividers, tables, callouts (`<aside>`, inner blocks kept), bold/italic/strike/code, links. Links to exported pages/databases become `/pages/<id>`; local images and files become `image`/`file` blocks backed by attachments (stored once per page, max 50 MB each, larger ones skipped with a warning); external links and images stay as they are; links to files outside the export become plain text.
- `propertyInference`: CSV has no types, so they are inferred from the values: first column = title; all `Yes`/`No` -> checkbox; numbers (also `1,200`, `$5`, `50%`) -> number; Notion dates (`October 27, 2026`, `2026/10/27`, `10/27/2026`, with time or `→` range: start day) -> date; all `http(s)` -> url; a column named Status -> status with groups guessed from option names (done/complete -> complete, not started/to do/backlog -> todo, progress/review/... -> in_progress, else todo); comma lists with repeated parts -> multi_select; up to 25 short repeated values -> select; else text. Person columns (Assignee, Owner, Created by, ...) are skipped. Relations (`Title (path.md)`) become text with the titles; formulas and rollups are imported as their exported values (number or text), not recomputed. Each skip/simplification is returned as a warning.

Everything goes under one new top-level page "Notion import YYYY-MM-DD HH:MM" in one SQLite transaction; nothing existing is touched. Attachment bytes are written synchronously inside the transaction (`storeAttachmentBytes`, `AttachmentFiles.writeBytesSync`); every written path is collected and removed again if the transaction fails. Answer: `{ rootPageId, pages, databases, rows, attachments, warnings }`. Subpages of database rows are imported as children of the row page (hidden from the sidebar like the row; reachable through the row's links). Web: `features/import` - sidebar footer entry "Import from Notion" -> `ImportDialog` (file picker, progress, summary with notes, "Open imported pages").

### Search UI (Phase 7)

`features/search`: sidebar entry "🔍 Search Ctrl K" and a global Ctrl+K / Cmd+K listener (capture phase, so it also works inside the editor; it toggles) open `SearchPalette`. `useSearch` debounces 150 ms and calls `GET /api/search?q=&limit=20` with TanStack Query (`keepPreviousData`). Results show icon, title, the database a row belongs to (from the page tree) and the snippet, with query words highlighted client-side (`highlightParts`, prefix match like the server). Keyboard: ↑/↓ (wrapping), Enter opens `/pages/:id` (pages and database rows alike), Esc or a click outside closes. ARIA combobox + listbox with `aria-activedescendant`.

Notion "person" properties (e.g. Assignee) have no equivalent in a single-user app and are skipped on import.

### Responsive layout (Phase 8)

Web only, no data model change. Convention in `apps/web/src/lib/breakpoints.ts`: phone `max-width: 767px`, tablet `768px-1024px`, desktop above, touch = `pointer: coarse`. CSS Modules repeat these numbers in `@media` (custom properties do not work there); TypeScript uses `useMediaQuery` / `useBreakpoint` / `useCoarsePointer` (`lib/useMediaQuery.ts`, `useSyncExternalStore` over `matchMedia`; tests use `lib/fakeMatchMedia.ts`).

- Shell (`AppLayout`): below 1025px the sidebar is an off-canvas drawer (`useSidebarDrawer`: opens from ☰, closes on Esc, on the overlay and on any navigation; `inert` while closed). Phones get a top bar, tablets a 52px rail. `.main` padding 48/96 -> 32/40 (tablet) -> 16 (phone); phones clip horizontal overflow of `.main`.
- Dialogs that are opened from the sidebar (`SearchPalette`, `ImportDialog`) render through a portal into `document.body`, because the drawer is transformed and inert. On phones the palette is full screen with a Cancel button; the import dialog is a bottom sheet.
- `Popover`: position computed by the pure `panelPosition` (clamped to the window, max width/height); on phones a bottom sheet instead, which does not close on scroll or height-only resizes (on-screen keyboard).
- Tables scroll inside `.scroll` with a sticky title column (tablet and phone); boards snap column by column on phones.
- Dashboards: on phones `DashboardView` renders `stackedWidgets` (saved grid order, top-to-bottom then left-to-right) in one column with `stackedHeight`, without react-grid-layout, so nothing is dragged, resized or saved. Tablets and desktops keep the 12-column grid.
- Touch: native drag-and-drop is off for the sidebar tree and board cards (`draggable={!coarse}`), so swipes scroll; hover-only buttons (tree add/trash, table Open/trash) are always visible; tap targets are about 40-44px.
- The block editor drops BlockNote's 54px side-menu gutter below 1025px; the BPMN canvas is sized with `dvh` and its toolbar wraps.

## API overview

All endpoints live under `/api`. Request/response schemas come from `packages/shared`. Errors always use `{ error: { code, message } }` with codes `not_found` (404), `validation_failed` (400), `conflict` (409), `mcp_disabled` (403), `internal` (500).

| Method | Path                            | Phase | Purpose                                                                          |
| ------ | ------------------------------- | ----- | -------------------------------------------------------------------------------- |
| GET    | `/api/health`                   | 0     | Server + database liveness                                                       |
| GET    | `/api/pages/tree`               | 1     | Nested tree of active, non-template pages                                        |
| POST   | `/api/pages`                    | 1     | Create `{ parentId?, title?, kind? }` as last child (201)                        |
| GET    | `/api/pages/:id`                | 1     | Page detail                                                                      |
| PATCH  | `/api/pages/:id`                | 1-5   | Update `{ title?, icon?, content?, diagram?, description?, expectedUpdatedAt? }` |
| POST   | `/api/pages/:id/move`           | 1     | Move `{ parentId, beforeId? \| afterId? }`; 409 on cycles or foreign anchors     |
| DELETE | `/api/pages/:id`                | 1     | Move page + subtree to trash (204)                                               |
| GET    | `/api/trash`                    | 1     | Trash roots, newest first                                                        |
| POST   | `/api/trash/:id/restore`        | 1     | Restore page + subtree trashed with it                                           |
| DELETE | `/api/trash/:id`                | 1     | Delete page + subtree forever (204)                                              |
| DELETE | `/api/trash`                    | 1     | Empty trash (204)                                                                |
| POST   | `/api/pages/:id/attachments`    | 2     | Upload one file (multipart, field `file`, max 50 MB) (201)                       |
| GET    | `/api/attachments/:id`          | 2     | Download / display an attachment                                                 |
| GET    | `/api/databases/:id`            | 3     | Properties and views of a database                                               |
| POST   | `/api/databases/:id/properties` | 3     | Add property `{ name, type, options? }` (201)                                    |
| PATCH  | `/api/properties/:id`           | 3     | Rename, retype or change options (converts row values)                           |
| DELETE | `/api/properties/:id`           | 3     | Delete property and its values (204); not the title                              |
| POST   | `/api/databases/:id/views`      | 3     | Add view `{ type, name? }` (201)                                                 |
| PATCH  | `/api/views/:id`                | 3     | Update `{ name?, config? }`                                                      |
| DELETE | `/api/views/:id`                | 3     | Delete view (204); 409 for the last one                                          |
| GET    | `/api/views/:id/rows`           | 3     | Rows filtered and sorted by the view                                             |
| POST   | `/api/databases/:id/rows`       | 3     | Create row `{ title?, properties? }` as last row (201)                           |
| GET    | `/api/dashboards/:id`           | 4     | Widgets of a dashboard                                                           |
| POST   | `/api/dashboards/:id/widgets`   | 4     | Add widget `{ config, layout? }` (201)                                           |
| PUT    | `/api/dashboards/:id/layout`    | 4     | Save positions `{ items: [{ id, layout }] }`; returns the dashboard              |
| PATCH  | `/api/widgets/:id`              | 4     | Update `{ config?, layout? }`                                                    |
| DELETE | `/api/widgets/:id`              | 4     | Delete widget (204)                                                              |
| GET    | `/api/widgets/:id/data`         | 4     | Aggregated `{ state, total, buckets }`                                           |
| GET    | `/api/pages/:id/diagram-links`  | 5     | Pages linked from a diagram's tasks, with state and row status                   |
| GET    | `/api/pages/:id/diagram-usages` | 5     | Active diagrams that link to the page (backlinks)                                |
| POST   | `/api/pages/:id/diagram/layout` | MCP   | Auto layout `{ expectedUpdatedAt? }` (bpmn-auto-layout); 400 with pools/lanes    |
| GET    | `/api/pages/:id/diagram/lint`   | MCP   | bpmnlint (recommended) issues `{ elementId, name, rule, message, severity }`     |
| GET    | `/api/search?q=&limit=`         | 6     | Full-text search, best rank first (limit 1-50, default 20)                       |
| POST   | `/api/databases/:id/query`      | 6     | Ad-hoc `{ filters?, sorts?, limit?, offset? }` -> `{ total, rows }`              |
| GET    | `/api/settings`                 | 6     | `{ mcpEnabled, mcpLastUsedAt }`                                                  |
| PATCH  | `/api/settings`                 | 6     | Update `{ mcpEnabled }`                                                          |
| POST   | `/api/databases/:id/aggregate`  | 6     | `{ filters?, metric?, metricPropertyId?, groupByPropertyId?, ... }` -> total     |
| POST   | `/api/import/notion`            | 7     | Import a Notion "Markdown & CSV" zip (multipart `file`) under a new page (201)   |

`PATCH /api/pages/:id` also accepts `properties` for database rows (Phase 3). Templates come later.

### Search (Phase 6)

`search.service` turns the text into an FTS5 query with `toFtsQuery` (shared): every word is quoted and prefix-matched (`"word"*`, implicit AND), so user input never becomes FTS syntax. `search.repository` joins `pages_fts` with `pages`, drops trashed pages and templates, orders by `rank` and returns an FTS `snippet`. Database rows are included and carry `databaseId`. The searched text is what the page service already writes to `pages_fts`: titles, document text, diagram labels and database descriptions (not row property values).

### Database queries (Phase 6)

`databaseQuery.service` answers ad-hoc questions without a saved view. It reuses `filterRows` / `sortRows` (the view engine) and `aggregateRows` (the dashboard aggregation, called with a `kpi`/`bar` widget config), so results match the UI. Unlike views, which skip filters on deleted properties, a query rejects unknown properties, operators that do not fit the property type, missing values and unfit metric/group properties with `validation_failed`. Filters are ANDed (no OR or nesting); `total` counts matches before `limit` (1-500, default 100) / `offset`.

## MCP server (Phase 6)

`packages/mcp` is a stdio MCP server (`@modelcontextprotocol/sdk`) started by Claude Desktop / Claude Code (`pnpm --filter @notiz/mcp start`, setup in `packages/mcp/README.md`). It never opens the SQLite file: every tool calls the REST API through `NotizApi` (`fetch` + shared Zod schemas), so routes -> services -> repositories stay the only data path and the Notiz server must be running. The address is `NOTIZ_API_URL`, else `http://127.0.0.1:$API_PORT` (default 3001).

- Tools: `list_page_tree`, `get_page`, `search_pages`, `create_page`, `update_page`, `move_page`, `trash_page` (`tools/pages.tools.ts`); `get_database`, `list_database_rows`, `create_database_row`, `update_database_row`, `add_database_property` (`tools/databases.tools.ts`); `query_database`, `aggregate_database` (`tools/query.tools.ts`: properties and options by name, resolved to ids in `queryNames.ts` with errors that list the valid names; rows come back keyed by property name with option names); `get_diagram_links`, `get_diagram_usages` (`tools/diagrams.tools.ts`).
- Documents: `get_page` adds a plain-text `text` next to the BlockNote `content`; `create_page` / `update_page` accept either `content` (BlockNote blocks) or `text`, which `textToBlocks` turns into headings, list, checklist and paragraph blocks. Both replace the whole document.
- Diagrams are read and written as XML through `update_page { diagram }`; links are `notiz:pageId` attributes in that XML, resolved by the diagram-links endpoints.
- Diagram tools (`tools/diagrams.tools.ts`, `tools/diagramRender.tools.ts`): `layout_diagram` and `validate_diagram` call the layout/lint endpoints; the server parses the XML with `bpmn-moddle` (`services/bpmnModel.ts`), fills in the `incoming`/`outgoing` references implied by sequence flows (hand-written XML often omits them and bpmn-auto-layout only follows those), refuses pools/lanes (the layout would drop them); the lint adds its own `event-based-gateway-target` rule (`services/eventGatewayCheck.ts`) on top of bpmnlint:recommended and saves through `updatePage` with the version it read. Typings for these untyped libraries are in `apps/server/src/types/bpmn-modules.d.ts`. `render_diagram` runs in the MCP process: `playwright-core` drives the installed Microsoft Edge (`channel: 'msedge'`, no browser download) headless, loads the bpmn-js viewer bundle, imports the XML, sizes the viewport to the diagram, fits it and returns a PNG (MCP image content) or the SVG. One browser is started lazily and closed when the stdio transport closes (stdin end, SIGINT/SIGTERM). Without Edge the tool answers `render_unavailable` and its tests are skipped.
- Optimistic concurrency: `PATCH /api/pages/:id` takes an optional `expectedUpdatedAt` and answers 409 `conflict` when the stored `updated_at` differs, so Claude never overwrites newer work (`update_page` and `layout_diagram` pass it). `updated_at` is strictly increasing (`max(now, previous + 1 ms)`), so two saves within one millisecond still differ. The diagram editor (`useDiagramSync`) saves against the version it read, polls the page every 5 s and on focus, shows a newer stored diagram when it has no unsaved edits (`reloadXml`, no save), and on a 409 with unsaved edits offers "Load latest" (discard local edits) or "Keep mine" (save over the newer version). The block editor does not send a version yet.
- MCP access switch: `NotizApi` sends `X-Notiz-Client: mcp` on every request. An `onRequest` hook (`settings.routes`) refuses such requests with `mcp_disabled` (403) while `mcp_enabled` is off and otherwise records the time of the last MCP request (in memory, `McpActivity`; reset on server restart). Requests without the header (the web app) are never affected. The web sidebar footer (`features/settings`: `McpAccess` -> `McpSwitch`, `useSettings` polled every 30 s) shows the switch and "last used". This is a convenience switch, not security: any local program can omit the header.
- API error answers become tool results with `isError` and the text `code: message`; an unreachable server is reported as `unreachable`. Invalid arguments are rejected by the SDK from the tool's Zod schema.
- Tests (`packages/mcp/test`) connect a real MCP `Client` over `InMemoryTransport` to the server, whose `fetch` is routed into `buildApp(...).inject` on an in-memory database.

## Decisions

- **Migrations:** drizzle-kit generates SQL from `src/db/schema.ts`; things Drizzle cannot express (FTS5) go into `drizzle-kit generate --custom` migrations. Migrations run on server start and via `pnpm db:migrate`.
- **Shared package as TS source:** `@notiz/shared` exports `.ts` directly; Vite and tsx compile it, so no build step.
- **Server runs with tsx** in dev; a production build is not needed for a local app.
- **Dev proxy:** Vite forwards `/api` to Fastify (127.0.0.1:`API_PORT`, default 3001), so the browser sees one origin and no CORS setup is needed. The API deliberately ignores `PORT`: launchers such as the Claude desktop preview set it for the web server, and the API would otherwise bind the same port.
- **SQLite pragmas:** WAL journal, foreign keys on.
