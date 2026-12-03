import { createRequire } from 'node:module';
import { type Browser, chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const viewerScript = require.resolve('bpmn-js/dist/bpmn-viewer.production.min.js');
const viewerStyles = [
  require.resolve('bpmn-js/dist/assets/diagram-js.css'),
  require.resolve('bpmn-js/dist/assets/bpmn-js.css'),
];

const PADDING = 40;
const MIN_SIZE = { width: 400, height: 240 };
const MAX_SIZE = { width: 3200, height: 2400 };

/** The renderer could not start a browser (Microsoft Edge is used, nothing is downloaded). */
export class RendererUnavailableError extends Error {}

export interface RenderedDiagram {
  png: Buffer;
  svg: string;
}

interface DiagramSize {
  width: number;
  height: number;
}

/** The parts of the bpmn-js viewer used inside the page. */
interface Viewer {
  importXML(xml: string): Promise<unknown>;
  saveSVG(): Promise<{ svg: string }>;
  get(name: 'canvas'): {
    viewbox(): { inner: DiagramSize };
    resized(): void;
    zoom(level: 'fit-viewport', center: 'auto'): void;
  };
}

/** Globals of the render page (the viewer bundle defines BpmnJS). */
interface ViewerScope {
  BpmnJS: new (options: { container: string }) => Viewer;
  notizViewer?: Viewer;
}

let browser: Promise<Browser> | undefined;

function launchBrowser(): Promise<Browser> {
  browser ??= chromium.launch({ channel: 'msedge', headless: true }).catch((error: unknown) => {
    browser = undefined;
    const reason = error instanceof Error ? error.message.split('\n')[0] : String(error);
    throw new RendererUnavailableError(`Microsoft Edge could not be started: ${reason}`);
  });
  return browser;
}

/** Closes the shared browser, if one was started. */
export async function closeRenderer(): Promise<void> {
  const current = browser;
  browser = undefined;
  if (current) await (await current.catch(() => undefined))?.close();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(Math.ceil(value), min), max);
}

/** Draws BPMN XML with the bpmn-js viewer in headless Edge; returns a PNG and the SVG. */
export async function renderDiagram(xml: string): Promise<RenderedDiagram> {
  const context = await (await launchBrowser()).newContext({ deviceScaleFactor: 1.5 });
  try {
    const page = await context.newPage();
    await page.setContent('<div id="canvas" style="position:fixed;inset:0;background:#fff"></div>');
    for (const path of viewerStyles) await page.addStyleTag({ path });
    await page.addScriptTag({ path: viewerScript });
    const size = await page.evaluate(async (diagram): Promise<DiagramSize> => {
      // Runs in the page, where the viewer bundle defined BpmnJS.
      const scope = globalThis as unknown as ViewerScope;
      const viewer = new scope.BpmnJS({ container: '#canvas' });
      scope.notizViewer = viewer;
      await viewer.importXML(diagram);
      const { inner } = viewer.get('canvas').viewbox();
      return { width: inner.width, height: inner.height };
    }, xml);
    await page.setViewportSize({
      width: clamp(size.width + 2 * PADDING, MIN_SIZE.width, MAX_SIZE.width),
      height: clamp(size.height + 2 * PADDING, MIN_SIZE.height, MAX_SIZE.height),
    });
    const svg = await page.evaluate(async () => {
      const viewer = (globalThis as unknown as ViewerScope).notizViewer;
      const canvas = viewer?.get('canvas');
      canvas?.resized();
      canvas?.zoom('fit-viewport', 'auto');
      return (await viewer?.saveSVG())?.svg ?? '';
    });
    return { png: await page.screenshot({ type: 'png' }), svg };
  } finally {
    await context.close();
  }
}
