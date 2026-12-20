import type { Node } from "web-tree-sitter";
type Site = { path: string; startLine: number; endLine: number };
type Step = Site & { name: string; kind: string; parent?: number };
export type Route = Site & { method: string; pattern: string; steps: Step[] };
type Definition = Site & { calls: Step[] };
const site = (path: string, n: Node) => ({
  path,
  startLine: n.startPosition.row + 1,
  endLine: n.endPosition.row + 1,
});
function calls(path: string, body: Node) {
  const result: Step[] = [];
  for (const call of body.descendantsOfType("call_expression")) {
    const fn = call?.childForFieldName("function");
    if (!fn || fn.type !== "identifier" || fn.text.length > 120) continue;
    result.push({ name: fn.text, kind: "call", ...site(path, fn) });
    if (result.length === 12) break;
  }
  return result;
}
// Only copy plain facts here. Tree-sitter nodes are invalid after the file is released.
export class FlowCollector {
  private definitions = new Map<string, Definition>();
  private imports = new Map<string, string>();
  private routes: Route[] = [];
  collect(
    path: string,
    root: Node,
    resolve: (source: string) => string | null,
  ) {
    for (const node of root.namedChildren) {
      if (!node) continue;
      if (node.type === "import_statement") {
        const source = node.childForFieldName("source");
        const target = source && resolve(source.text.slice(1, -1));
        if (!target) continue;
        for (const binding of node.descendantsOfType("import_specifier")) {
          const original = binding?.childForFieldName("name")?.text;
          const alias = binding?.childForFieldName("alias")?.text || original;
          if (alias && original)
            this.imports.set(path + "\0" + alias, target + "\0" + original);
        }
      }
      const decl =
        node.type === "export_statement"
          ? node.childForFieldName("declaration")
          : node;
      if (!decl) continue;
      const list =
        decl.type === "function_declaration"
          ? [decl]
          : ["lexical_declaration", "variable_declaration"].includes(decl.type)
            ? decl.namedChildren
            : [];
      for (const d of list) {
        const name = d?.childForFieldName("name")?.text;
        const fn =
          d?.type === "function_declaration"
            ? d
            : d?.childForFieldName("value");
        if (
          !name ||
          !fn ||
          ![
            "function_declaration",
            "arrow_function",
            "function_expression",
          ].includes(fn.type)
        )
          continue;
        this.definitions.set(path + "\0" + name, {
          ...site(path, fn),
          calls: calls(path, fn),
        });
      }
    }
    for (const node of root.descendantsOfType("call_expression")) {
      const member = node?.childForFieldName("function");
      const args = node?.childForFieldName("arguments")?.namedChildren;
      if (!node || !member || !args || args.length < 2) continue;
      const match =
        /^(app|router|api|server|routes)\.(get|post|put|patch|delete|options|head|all)$/i.exec(
          member.text,
        );
      if (!match || args[0]?.type !== "string") continue;
      const pattern = args[0].text.slice(1, -1);
      if (!pattern.startsWith("/") || pattern.length > 300) continue;
      const steps: Step[] = [];
      for (const arg of args.slice(1, 17)) {
        if (!arg || arg.type === "comment") continue;
        const inline = ["arrow_function", "function_expression"].includes(
          arg.type,
        );
        steps.push({
          name: inline ? "Inline handler" : arg.text.slice(0, 100),
          kind:
            arg.type === "identifier"
              ? "handler"
              : inline
                ? "inline"
                : "expression",
          ...site(path, arg),
        });
        if (inline) {
          const parent = steps.length - 1;
          steps.push(...calls(path, arg).map((s) => ({ ...s, parent })));
        }
      }
      this.routes.push({
        ...site(path, node),
        pattern,
        method: match[2].toUpperCase(),
        steps,
      });
    }
  }
  finish() {
    return this.routes.map((route) => {
      const steps: Step[] = [];
      const visited = new Set<string>();
      const append = (step: Step, depth: number, parent: number) => {
        if (steps.length >= 32) return;
        const local = step.path + "\0" + step.name;
        const key = this.imports.get(local) || local;
        const def =
          ["call", "handler"].includes(step.kind) && this.definitions.get(key);
        if (!def) {
          steps.push({ ...step, parent });
          return;
        }
        const own = steps.length;
        steps.push({
          ...step,
          parent,
          path: def.path,
          startLine: def.startLine,
          endLine: def.endLine,
        });
        if (visited.has(key) || depth >= 3) return;
        visited.add(key);
        for (const sub of def.calls) append(sub, depth + 1, own);
      };
      const positions: number[] = [];
      for (const step of route.steps) {
        positions.push(steps.length);
        append(
          step,
          0,
          step.parent === undefined ? -1 : positions[step.parent],
        );
      }
      return { ...route, steps };
    });
  }
}
