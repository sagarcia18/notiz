import { DEFAULT_BPMN_XML, NOTIZ_BPMN_NAMESPACE } from '@notiz/shared';

/** The default diagram plus one task per entry, linked to the given page id. */
export function diagramLinking(links: Record<string, string>): string {
  const tasks = Object.entries(links)
    .map(
      ([taskId, pageId]) =>
        `<bpmn:task id="${taskId}" name="${taskId}" notiz:pageId="${pageId}" />`,
    )
    .join('');
  return DEFAULT_BPMN_XML.replace(
    'id="Definitions_1"',
    `xmlns:notiz="${NOTIZ_BPMN_NAMESPACE}" id="Definitions_1"`,
  ).replace(
    '<bpmn:startEvent id="StartEvent_1" />',
    `<bpmn:startEvent id="StartEvent_1" />${tasks}`,
  );
}

/**
 * Start -> event-based gateway -> message catch / `second` target, each to an end event.
 * Written like hand-made XML: no DI and no incoming/outgoing references.
 */
export function eventGatewayDiagram(
  second = '<bpmn:intermediateCatchEvent id="Timeout" name="3 days"><bpmn:timerEventDefinition /></bpmn:intermediateCatchEvent>',
): string {
  const secondId = /id="([^"]+)"/.exec(second)?.[1] ?? '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Definitions_1" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_1" isExecutable="false">
    <bpmn:startEvent id="Start" name="Offer sent" />
    <bpmn:eventBasedGateway id="Wait" name="Wait for answer" />
    <bpmn:intermediateCatchEvent id="Reply" name="Reply received"><bpmn:messageEventDefinition /></bpmn:intermediateCatchEvent>
    ${second}
    <bpmn:endEvent id="EndReply" name="Answered" />
    <bpmn:endEvent id="EndOther" name="Gave up" />
    <bpmn:sequenceFlow id="F1" sourceRef="Start" targetRef="Wait" />
    <bpmn:sequenceFlow id="F2" sourceRef="Wait" targetRef="Reply" />
    <bpmn:sequenceFlow id="F3" sourceRef="Wait" targetRef="${secondId}" />
    <bpmn:sequenceFlow id="F4" sourceRef="Reply" targetRef="EndReply" />
    <bpmn:sequenceFlow id="F5" sourceRef="${secondId}" targetRef="EndOther" />
  </bpmn:process>
</bpmn:definitions>
`;
}
