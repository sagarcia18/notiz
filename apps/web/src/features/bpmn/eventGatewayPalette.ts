import { eventGatewayAttrs, eventGatewayIconUrl } from './eventGatewayKinds';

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

const ICON_URL = eventGatewayIconUrl('plain', 30);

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
      const shape = this.elementFactory.createShape({ ...eventGatewayAttrs('plain') });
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
