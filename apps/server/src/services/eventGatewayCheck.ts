import type { ModdleElement } from 'bpmn-moddle';
import { allFlowElements, outgoingFlows } from './bpmnModel.js';

export const EVENT_GATEWAY_TARGET_RULE = 'event-based-gateway-target';

export const EVENT_GATEWAY_TARGET_MESSAGE =
  'A <Sequence Flow> outgoing from an <Event-based Gateway> must lead to an ' +
  '<Intermediate Catch Event> or a <Receive Task>';

function waitsForEvent(target: unknown): boolean {
  if (typeof target !== 'object' || target === null || !('$type' in target)) return false;
  const { $type } = target as ModdleElement;
  return $type === 'bpmn:IntermediateCatchEvent' || $type === 'bpmn:ReceiveTask';
}

/**
 * Ids of the sequence flows that leave an event-based gateway without leading to an event the
 * gateway can wait for. bpmnlint checks the flow count and conditions, but not the targets.
 * Expects completeFlowReferences to have run.
 */
export function invalidEventGatewayFlows(definitions: ModdleElement): string[] {
  return allFlowElements(definitions)
    .filter((element) => element.$type === 'bpmn:EventBasedGateway')
    .flatMap(outgoingFlows)
    .filter((flow) => !waitsForEvent(flow.get('targetRef')))
    .map((flow) => flow.id ?? '');
}
