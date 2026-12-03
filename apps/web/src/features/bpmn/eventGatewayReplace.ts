import {
  EVENT_GATEWAY_KINDS,
  EVENT_GATEWAY_LABELS,
  type EventGatewayAttrs,
  type EventGatewayKind,
  eventGatewayAttrs,
  eventGatewayIconUrl,
  eventGatewayKindOf,
} from './eventGatewayKinds';

/** The parts of diagram-js / bpmn-js services this module uses. */
interface PopupMenuEntry {
  label: string;
  className?: string;
  imageUrl?: string;
  action: () => void;
}

export type PopupMenuEntries = Record<string, PopupMenuEntry>;

interface ReplaceTarget {
  type: string;
  businessObject: { $type: string; instantiate?: boolean; eventGatewayType?: string };
}

interface PopupMenu {
  registerProvider: (
    id: string,
    provider: {
      getPopupMenuEntries: (target: unknown) => (entries: PopupMenuEntries) => PopupMenuEntries;
    },
  ) => void;
}

interface BpmnReplace {
  replaceElement: (element: ReplaceTarget, target: EventGatewayAttrs) => unknown;
}

/** bpmn-js' own entry; it has the wrong icon and hides itself on every event-based gateway. */
const BUILT_IN_ENTRY = 'replace-with-event-based-gateway';

export const replaceEntryId = (kind: EventGatewayKind): string => `replace-with-notiz-${kind}`;

function isGateway(target: unknown): target is ReplaceTarget {
  if (typeof target !== 'object' || target === null || !('type' in target)) return false;
  return typeof target.type === 'string' && /^bpmn:\w*Gateway$/.test(target.type);
}

/**
 * The gateway "Change element" entries with all three event-based gateways,
 * leaving out the kind the target already is.
 */
export function withEventGatewayKinds(
  entries: PopupMenuEntries,
  target: ReplaceTarget,
  replace: (attrs: EventGatewayAttrs) => void,
): PopupMenuEntries {
  const current = eventGatewayKindOf(target.businessObject);
  const result: PopupMenuEntries = {};
  for (const [key, value] of Object.entries(entries)) {
    if (key !== BUILT_IN_ENTRY) result[key] = value;
  }
  for (const kind of EVENT_GATEWAY_KINDS) {
    if (kind === current) continue;
    result[replaceEntryId(kind)] = {
      label: EVENT_GATEWAY_LABELS[kind],
      imageUrl: eventGatewayIconUrl(kind, 18),
      action: () => replace(eventGatewayAttrs(kind)),
    };
  }
  return result;
}

class EventGatewayReplaceProvider {
  static $inject = ['popupMenu', 'bpmnReplace'];

  constructor(
    popupMenu: PopupMenu,
    private readonly bpmnReplace: BpmnReplace,
  ) {
    popupMenu.registerProvider('bpmn-replace', this);
  }

  getPopupMenuEntries(target: unknown): (entries: PopupMenuEntries) => PopupMenuEntries {
    return (entries) => {
      // Empty entries mean bpmn-js does not allow replacing this element.
      if (!isGateway(target) || Object.keys(entries).length === 0) return entries;
      return withEventGatewayKinds(entries, target, (attrs) => {
        this.bpmnReplace.replaceElement(target, attrs);
      });
    };
  }
}

/** bpmn-js module offering every event-based gateway in the "Change element" menu. */
export const eventGatewayReplaceModule = {
  __init__: ['eventGatewayReplace'],
  eventGatewayReplace: ['type', EventGatewayReplaceProvider],
};
