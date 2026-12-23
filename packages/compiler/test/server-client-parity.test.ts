import { describe, expect, it } from 'vitest';
import { parse } from '@vx-foundation/language';
import { analyze, lower } from '../src/index.js';

function compile(source: string) {
  const parsed = parse(source, 'src/pages/parity.vx');
  expect(parsed.diagnostics).toEqual([]);
  const analysis = analyze(parsed.ast);
  return { analysis, codes: analysis.diagnostics.map((diagnostic) => diagnostic.code) };
}

function lowered(source: string) {
  const { analysis, codes } = compile(source);
  expect(codes).toEqual([]);
  // The AST is re-parsed because analysis and lowering share one tree per compilation.
  const parsed = parse(source, 'src/pages/parity.vx');
  return lower(parsed.ast, analyze(parsed.ast).graph, analysis.visual, analysis.data);
}

/** Source IDs the client claims from server HTML, in the `vxv-<offset>-<sequence>` form. */
const sourceIds = (code: string): string[] => [...new Set(code.match(/vxv-\d+-\d+/g) ?? [])].sort();

describe('server and client view numbering', () => {
  it('keeps source IDs aligned for nodes that follow a Portal', () => {
    const output = lowered(`#script
  prop target: Any
#end script
#view
  View {
    Portal(target) {
      Text("Inside")
      View { Text("Nested") }
    }
    Text("After")
  }
#end view`);
    // The portal body exists only on the client and the portal marker only on the server;
    // every other node the server emits must be claimable under the same ID.
    const portal = output.serverCode.match(/vx:portal:[^"]*?(vxv-\d+-\d+)/)?.[1];
    expect(portal).toBeDefined();
    const client = sourceIds(output.clientCode);
    const claimable = sourceIds(output.serverCode).filter((id) => id !== portal);
    expect(claimable.length).toBeGreaterThanOrEqual(2);
    for (const id of claimable) expect(client).toContain(id);
  });

  it('numbers conditionals, pattern matches and keyed collections identically', () => {
    const output = lowered(`#script
  state products: List<Any> = []
  state result: Any = { status: "success", data: { label: "Ready" } }
  state visible: Bool = true
#end script
#view
  View {
    if visible { Text("Shown") } else { Text("Hidden") }
    for product, index in products keyed(product.id) {
      Text(product.name + index)
    } loading {
      Text("Loading")
    } empty {
      Text("Empty")
    } error problem {
      Text(problem.message)
    }
    when result {
      is Success(payload) { Text(payload.label) }
      else { Text("Unknown") }
    }
    Text("Tail")
  }
#end view`);
    expect(sourceIds(output.serverCode)).toEqual(sourceIds(output.clientCode));
  });

  it('marks a component that only renders a Portal as needing the client runtime', () => {
    const output = lowered(`#view
  View {
    Portal("#overlay") { Text("Overlay") }
  }
#end view`);
    expect(output.serverCode).toContain('interactive: true');
  });
});

describe('form field binding', () => {
  it('binds every native form control the server names to the form controller', () => {
    const output = lowered(`#script
  schema Booking {
    name: String
    notes: String
    accepted: Bool
  }
  server action book(input: Booking): String { return "ok" }
  form booking: Booking {
    initial: { name: "" }
    action: book
  }
#end script
#view
  Form {
    controller: booking
    Input { field: "name" ariaLabel: "Name" }
    TextArea { field: "notes" ariaLabel: "Notes" }
    Checkbox { field: "accepted" ariaLabel: "Accepted" }
    FieldError { field: "name" }
  }
#end view`);
    expect(output.serverCode.match(/Object\.assign\([A-Za-z0-9_$]+, serverFieldAttributes\(/g)).toHaveLength(3);
    expect(output.clientCode.match(/bindFormField\(/g)).toHaveLength(3);
    expect(output.clientCode.match(/bindFieldError\(/g)).toHaveLength(1);
    expect(output.clientCode).not.toMatch(/setWidgetProperty\([^)]*"field"/);
  });
});

describe('date and file controls bound to a form field', () => {
  it('binds both on the server and on the client', () => {
    const output = lowered(`#script
  schema Upload {
    day: Date
    document: File
  }
  server action send(input: Upload): String { return "ok" }
  form upload: Upload {
    initial: { day: "" }
    action: send
  }
#end script
#view
  Form {
    controller: upload
    DatePicker { field: "day" label: "Day" }
    FileUpload { field: "document" label: "Document" }
  }
#end view`);
    expect(output.serverCode.match(/Object\.assign\([A-Za-z0-9_$]+, serverFieldAttributes\(/g)).toHaveLength(2);
    expect(output.clientCode.match(/bindFormField\(/g)).toHaveLength(2);
  });
});

describe('radio groups bound to a form field', () => {
  it('lets the server decide the checked radio from the radio value', () => {
    const output = lowered(`#script
  schema Plan {
    tier: String
  }
  server action choose(input: Plan): String { return "ok" }
  form plan: Plan {
    initial: { tier: "pro" }
    action: choose
  }
#end script
#view
  Form {
    controller: plan
    Radio { field: "tier" value: "free" ariaLabel: "Free" }
    Radio { field: "tier" value: "pro" ariaLabel: "Pro" }
  }
#end view`);
    const checks = output.serverCode.match(/\.checked = serverFieldAttributes\([^;]*"Radio", [A-Za-z0-9_$]+\.value\)\.checked;/g);
    expect(checks).toHaveLength(2);
  });
});

describe('client partition checks', () => {
  it('accepts component names that shadow a host global', () => {
    expect(compile(`#script
  state process: String = "idle"
  derive label = process + "!"
#end script
#view
  View { Text(process + label) }
#end view`).codes).toEqual([]);
    expect(compile(`#script
  state items: List<Any> = []
#end script
#view
  View {
    for process, index in items keyed(process.id) { Text(process.name) }
  }
#end view`).codes).toEqual([]);
  });

  it('still rejects the real host global, including inside interpolated text', () => {
    expect(compile(`#script
  derive secret = process.env.API_KEY
#end script`).codes).toContain('VX_ENV_LEAK');
    expect(compile(`#script
  state label: String = "x"
#end script
#view
  View { Text("Key {{ process.env.API_KEY }}") }
#end view`).codes).toContain('VX_ENV_LEAK');
  });

  it('rejects a server action that reads declarations owned by component setup', () => {
    const { analysis } = compile(`#script
  server const region: String = "eu"
  server action save(value: String): String {
    return region + value
  }
  server action relay(value: String): String {
    return save(value)
  }
#end script`);
    const captures = analysis.diagnostics.filter((diagnostic) => diagnostic.code === 'VX_SERVER_ACTION_SETUP_CAPTURE');
    expect(captures).toHaveLength(1);
    expect(captures[0]!.message).toContain("'save'");
    expect(captures[0]!.message).toContain("'region'");
  });
});
