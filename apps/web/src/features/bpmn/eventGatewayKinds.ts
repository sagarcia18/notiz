/** The three BPMN event-based gateways: the plain one and the two that start a process. */
export type EventGatewayKind = 'plain' | 'exclusive-start' | 'parallel-start';

export interface EventGatewayAttrs {
  type: 'bpmn:EventBasedGateway';
  instantiate: boolean;
  eventGatewayType: 'Exclusive' | 'Parallel';
}

export const EVENT_GATEWAY_KINDS: readonly EventGatewayKind[] = [
  'plain',
  'exclusive-start',
  'parallel-start',
];

export const EVENT_GATEWAY_LABELS: Record<EventGatewayKind, string> = {
  plain: 'Event-based gateway',
  'exclusive-start': 'Exclusive event-based gateway (starts process)',
  'parallel-start': 'Parallel event-based gateway (starts process)',
};

export function eventGatewayAttrs(kind: EventGatewayKind): EventGatewayAttrs {
  return {
    type: 'bpmn:EventBasedGateway',
    instantiate: kind !== 'plain',
    eventGatewayType: kind === 'parallel-start' ? 'Parallel' : 'Exclusive',
  };
}

/** Which event-based gateway the business object is, or null for any other element. */
export function eventGatewayKindOf(businessObject: {
  $type: string;
  instantiate?: boolean;
  eventGatewayType?: string;
}): EventGatewayKind | null {
  if (businessObject.$type !== 'bpmn:EventBasedGateway') return null;
  if (!businessObject.instantiate) return 'plain';
  return businessObject.eventGatewayType === 'Parallel' ? 'parallel-start' : 'exclusive-start';
}

const PENTAGON = '<path d="M25 18.5 31.2 23 28.8 30.3H21.2L18.8 23Z" stroke-width="2"/>';
const PLUS = '<path d="M25 17V33M17 25H33" stroke-width="2.5"/>';
const DOUBLE_CIRCLE =
  '<circle cx="25" cy="25" r="13" stroke-width="1.5"/><circle cx="25" cy="25" r="10" stroke-width="1.5"/>';
const SINGLE_CIRCLE = '<circle cx="25" cy="25" r="12" stroke-width="1.5"/>';

const MARKERS: Record<EventGatewayKind, string> = {
  plain: DOUBLE_CIRCLE + PENTAGON,
  'exclusive-start': SINGLE_CIRCLE + PENTAGON,
  'parallel-start': SINGLE_CIRCLE + PLUS,
};

/**
 * Icon drawn like the shape on the canvas (the bpmn-font glyphs lack the circles).
 */
export function eventGatewayIconUrl(kind: EventGatewayKind, size: number): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50" width="${size}" height="${size}" fill="none" stroke="#22242a">` +
    '<path d="M25 2 48 25 25 48 2 25Z" stroke-width="2.5"/>' +
    MARKERS[kind] +
    '</svg>';
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
