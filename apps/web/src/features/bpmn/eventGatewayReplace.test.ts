import { describe, expect, it, vi } from 'vitest';
import { eventGatewayKindOf } from './eventGatewayKinds';
import {
  type PopupMenuEntries,
  replaceEntryId,
  withEventGatewayKinds,
} from './eventGatewayReplace';

const noop = (): void => undefined;

const builtIn: PopupMenuEntries = {
  'replace-with-exclusive-gateway': { label: 'Exclusive gateway', action: noop },
  'replace-with-event-based-gateway': { label: 'Event-based gateway', action: noop },
};

function gateway(businessObject: {
  $type: string;
  instantiate?: boolean;
  eventGatewayType?: string;
}): {
  type: string;
  businessObject: typeof businessObject;
} {
  return { type: businessObject.$type, businessObject };
}

describe('eventGatewayKindOf', () => {
  it('tells the three event-based gateways apart', () => {
    expect(eventGatewayKindOf({ $type: 'bpmn:EventBasedGateway', instantiate: false })).toBe(
      'plain',
    );
    expect(
      eventGatewayKindOf({
        $type: 'bpmn:EventBasedGateway',
        instantiate: true,
        eventGatewayType: 'Exclusive',
      }),
    ).toBe('exclusive-start');
    expect(
      eventGatewayKindOf({
        $type: 'bpmn:EventBasedGateway',
        instantiate: true,
        eventGatewayType: 'Parallel',
      }),
    ).toBe('parallel-start');
    expect(eventGatewayKindOf({ $type: 'bpmn:ExclusiveGateway' })).toBeNull();
  });
});

describe('withEventGatewayKinds', () => {
  it('offers all three event-based gateways on a normal gateway, replacing the built-in entry', () => {
    const entries = withEventGatewayKinds(
      builtIn,
      gateway({ $type: 'bpmn:ExclusiveGateway' }),
      noop,
    );
    expect(Object.keys(entries)).toEqual([
      'replace-with-exclusive-gateway',
      replaceEntryId('plain'),
      replaceEntryId('exclusive-start'),
      replaceEntryId('parallel-start'),
    ]);
  });

  // Regression: an event-based gateway could not be switched to the other event-based kinds.
  it('offers the other two kinds on an event-based gateway', () => {
    const target = gateway({ $type: 'bpmn:EventBasedGateway', instantiate: false });
    const entries = withEventGatewayKinds(builtIn, target, noop);
    expect(entries[replaceEntryId('plain')]).toBeUndefined();
    expect(entries[replaceEntryId('exclusive-start')]?.label).toBe(
      'Exclusive event-based gateway (starts process)',
    );
    expect(entries[replaceEntryId('parallel-start')]).toBeDefined();
  });

  it('replaces with the attributes of the chosen kind', () => {
    const replace = vi.fn();
    const target = gateway({
      $type: 'bpmn:EventBasedGateway',
      instantiate: true,
      eventGatewayType: 'Parallel',
    });
    withEventGatewayKinds(builtIn, target, replace)[replaceEntryId('plain')]?.action();
    expect(replace).toHaveBeenCalledWith({
      type: 'bpmn:EventBasedGateway',
      instantiate: false,
      eventGatewayType: 'Exclusive',
    });
  });
});
