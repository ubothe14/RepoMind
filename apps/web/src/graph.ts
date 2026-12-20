import type { Analysis } from "../../api/src/analysis";
import type { Route } from "../../api/src/flows";
type Point = { path: string; startLine: number; endLine: number };
export type Vertex = { id: string; label: string; kind: string; site?: Point };
type Link = { from: string; to: string; site: Point };
export type Diagram = { vertices: Vertex[]; links: Link[]; limited: boolean };
export function dependencyGraph(
  data: Analysis,
  focus: string,
  external: boolean,
): Diagram {
  const nodes = new Map<string, Vertex>();
  const links: Link[] = [];
  const seen = new Set<string>();
  let limited = false;
  function add(label: string, kind: string) {
    const key = kind + ":" + label;
    if (!nodes.has(key)) nodes.set(key, { id: "n" + nodes.size, label, kind });
    return nodes.get(key)!.id;
  }
  if (focus) add(focus, "file");
  for (const e of data.edges) {
    if (!external && !e.target) continue;
    if (focus && e.path !== focus && e.target !== focus) continue;
    const dest = e.target || e.name,
      kind = e.target ? "file" : e.kind;
    const key = JSON.stringify([e.path, kind, dest]);
    if (seen.has(key)) continue;
    seen.add(key);
    if (
      links.length >= 80 ||
      nodes.size +
        Number(!nodes.has("file:" + e.path)) +
        Number(!nodes.has(kind + ":" + dest)) >
        40
    ) {
      limited = true;
      continue;
    }
    links.push({ from: add(e.path, "file"), to: add(dest, kind), site: e });
  }
  return { vertices: [...nodes.values()], links, limited };
}
export function routeGraph(route: Route): Diagram {
  const vertices: Vertex[] = [
    {
      id: "n0",
      kind: "route",
      label: route.method + " " + route.pattern,
      site: route,
    },
  ];
  const links: Link[] = [];
  route.steps.forEach((s, i) => {
    const id = "n" + (i + 1);
    vertices.push({ id, kind: s.kind, label: s.name, site: s });
    links.push({ from: "n" + ((s.parent ?? -1) + 1), to: id, site: s });
  });
  return { vertices, links, limited: route.steps.length >= 32 };
}
// User-controlled labels never become Mermaid identifiers or directives.
function label(value: string) {
  return Array.from(value.slice(0, 160), (c) =>
    /[a-zA-Z0-9 ._/-]/.test(c) ? c : "#" + c.codePointAt(0) + ";",
  ).join("");
}
export function mermaidSource(graph: Diagram, inferred: boolean) {
  return [
    "flowchart LR",
    ...(inferred ? ["  %% Inferred request flow, not a runtime trace"] : []),
    ...graph.vertices.map((n) => "  " + n.id + '["' + label(n.label) + '"]'),
    ...graph.links.map(
      (l) => "  " + l.from + (inferred ? " -.-> " : " --> ") + l.to,
    ),
  ].join("\n");
}
