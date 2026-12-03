/** Stand-in for the bpmn-js Modeler in jsdom tests (bpmn-js needs real SVG layout). */
interface FakeElement {
  id: string;
  type: string;
  attrs: Record<string, unknown>;
  businessObject: { get: (name: string) => unknown };
}

function element(id: string, type: string): FakeElement {
  const attrs: Record<string, unknown> = {};
  return { id, type, attrs, businessObject: { get: (name) => attrs[name] } };
}

export class FakeModeler {
  static instances: FakeModeler[] = [];
  xml = '';
  overlays: { elementId: string; html: HTMLElement }[] = [];
  readonly elements = new Map([['Task_1', element('Task_1', 'bpmn:UserTask')]]);
  private readonly handlers = new Map<string, (event: unknown) => void>();

  constructor() {
    FakeModeler.instances.push(this);
  }

  importXML(xml: string): Promise<{ warnings: [] }> {
    if (xml.includes('broken')) return Promise.reject(new Error('unparsable content'));
    this.xml = xml;
    this.overlays = [];
    return Promise.resolve({ warnings: [] });
  }

  saveXML(): Promise<{ xml: string }> {
    return Promise.resolve({ xml: this.xml });
  }

  saveSVG(): Promise<{ svg: string }> {
    return Promise.resolve({ svg: '<svg/>' });
  }

  get(name: string): unknown {
    const services: Record<string, unknown> = {
      canvas: { zoom: () => undefined },
      elementRegistry: { get: (id: string) => this.elements.get(id) },
      overlays: {
        add: (elementId: string, _type: string, overlay: { html: HTMLElement }) =>
          this.overlays.push({ elementId, html: overlay.html }),
        remove: () => {
          this.overlays = [];
        },
      },
      modeling: {
        updateProperties: (target: FakeElement, properties: Record<string, unknown>) => {
          Object.assign(target.attrs, properties);
          this.edit(`${this.xml}<!-- ${JSON.stringify(properties)} -->`);
        },
      },
    };
    return services[name];
  }

  on(event: string, callback: (event: unknown) => void): void {
    this.handlers.set(event, callback);
  }

  destroy(): void {
    this.handlers.clear();
  }

  /** Simulates a user edit. */
  edit(xml: string): void {
    this.xml = xml;
    this.handlers.get('commandStack.changed')?.({});
  }

  select(id: string): void {
    this.handlers.get('selection.changed')?.({ newSelection: [this.elements.get(id)] });
  }
}
