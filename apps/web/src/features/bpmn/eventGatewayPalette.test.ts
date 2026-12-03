import { describe, expect, it, vi } from 'vitest';
import {
  EVENT_GATEWAY_ENTRY,
  type PaletteEntries,
  eventGatewayPaletteModule,
  withEventGateway,
} from './eventGatewayPalette';

const noop = { click: () => undefined, dragstart: () => undefined };
const entry = (group: string): PaletteEntries[string] => ({ group, title: group, action: noop });

type Provider = { getPaletteEntries: () => (entries: PaletteEntries) => PaletteEntries };
type ProviderClass = new (palette: unknown, create: unknown, elementFactory: unknown) => Provider;

describe('event-based gateway palette entry', () => {
  it('goes right after the normal gateway', () => {
    const entries = {
      'create.start-event': entry('event'),
      'create.exclusive-gateway': entry('gateway'),
      'create.task': entry('activity'),
    };
    expect(Object.keys(withEventGateway(entries, entry('gateway')))).toEqual([
      'create.start-event',
      'create.exclusive-gateway',
      EVENT_GATEWAY_ENTRY,
      'create.task',
    ]);
    expect(Object.keys(withEventGateway({}, entry('gateway')))).toEqual([EVENT_GATEWAY_ENTRY]);
  });

  it('creates a plain, non-instantiating event-based gateway', () => {
    let provider: Provider | undefined;
    const palette = { registerProvider: (registered: Provider) => (provider = registered) };
    const create = { start: vi.fn() };
    const elementFactory = { createShape: vi.fn((attrs: unknown) => ({ attrs })) };
    const [, Provider] = eventGatewayPaletteModule.eventGatewayPalette as [string, ProviderClass];
    new Provider(palette, create, elementFactory);

    const added = provider?.getPaletteEntries()({})[EVENT_GATEWAY_ENTRY];
    expect(added?.imageUrl).toMatch(/^data:image\/svg\+xml/);
    const event = new Event('click');
    added?.action.click(event);
    expect(elementFactory.createShape).toHaveBeenCalledWith({
      type: 'bpmn:EventBasedGateway',
      eventGatewayType: 'Exclusive',
      instantiate: false,
    });
    expect(create.start).toHaveBeenCalledWith(event, expect.anything());
  });
});
