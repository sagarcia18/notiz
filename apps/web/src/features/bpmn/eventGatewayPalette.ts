/** The parts of diagram-js palette services this module uses. */
interface PaletteEntry {
  group: string;
  title: string;
  imageUrl?: string;
  className?: string;
  action: { click: (event: Event) => void; dragstart: (event: Event) => void };
}

export type PaletteEntries = Record<string, PaletteEntry>;

interface Palette {
  registerProvider: (provider: {
    getPaletteEntries: () => (entries: PaletteEntries) => PaletteEntries;
  }) => void;
}

interface Create {
  start: (event: Event, shape: unknown) => void;
}

interface ElementFactory {
  createShape: (attrs: Record<string, unknown>) => unknown;
}

const EXCLUSIVE_GATEWAY_ENTRY = 'create.exclusive-gateway';
export const EVENT_GATEWAY_ENTRY = 'create.event-based-gateway';

/**
 * Diamond, double circle and pentagon: the plain (non-instantiating) event-based gateway.
 * The bpmn-font glyph lacks the circles, so the palette gets its own icon.
 */
const ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50" width="30" height="30" fill="none" stroke="#22242a">' +
  '<path d="M25 2 48 25 25 48 2 25Z" stroke-width="2.5"/>' +
  '<circle cx="25" cy="25" r="13" stroke-width="1.5"/><circle cx="25" cy="25" r="10" stroke-width="1.5"/>' +
  '<path d="M25 18.5 31.2 23 28.8 30.3H21.2L18.8 23Z" stroke-width="2"/></svg>';

const ICON_URL = `data:image/svg+xml;utf8,${encodeURIComponent(ICON_SVG)}`;

/** Inserts the event-based gateway right after the normal gateway (or at the end). */
export function withEventGateway(entries: PaletteEntries, entry: PaletteEntry): PaletteEntries {
  const result: PaletteEntries = {};
  for (const [key, value] of Object.entries(entries)) {
    result[key] = value;
    if (key === EXCLUSIVE_GATEWAY_ENTRY) result[EVENT_GATEWAY_ENTRY] = entry;
  }
  result[EVENT_GATEWAY_ENTRY] = entry;
  return result;
}

class EventGatewayPaletteProvider {
  static $inject = ['palette', 'create', 'elementFactory'];

  constructor(
    palette: Palette,
    private readonly create: Create,
    private readonly elementFactory: ElementFactory,
  ) {
    palette.registerProvider(this);
  }

  getPaletteEntries(): (entries: PaletteEntries) => PaletteEntries {
    const start = (event: Event): void => {
      // Same attributes as bpmn-js' own "Event-based gateway" replace option.
      const shape = this.elementFactory.createShape({
        type: 'bpmn:EventBasedGateway',
        eventGatewayType: 'Exclusive',
        instantiate: false,
      });
      this.create.start(event, shape);
    };
    return (entries) =>
      withEventGateway(entries, {
        group: 'gateway',
        title: 'Create event-based gateway',
        imageUrl: ICON_URL,
        action: { click: start, dragstart: start },
      });
  }
}

/** bpmn-js module adding an event-based gateway to the palette. */
export const eventGatewayPaletteModule = {
  __init__: ['eventGatewayPalette'],
  eventGatewayPalette: ['type', EventGatewayPaletteProvider],
};
