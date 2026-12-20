import { test, expect } from "vitest";
import { analyze } from "../apps/api/src/analysis";
import {
  dependencyGraph,
  mermaidSource,
  routeGraph,
} from "../apps/web/src/graph";
test("resolves imported handlers, inline calls, aliases and recursion without executing source", async () => {
  const result = await analyze([
    {
      path: "api.ts",
      text: "import {read as handler} from './user'\nrouter.get('/profile', auth, handler)\napp.post('/save', (req,res)=>handler(req))\nrouter.get(dynamic, other)",
    },
    {
      path: "user.ts",
      text: "export function read(req){return lookup(req)}\nfunction lookup(req){return read(req)}",
    },
  ]);
  expect(result.routes).toHaveLength(2);
  const graph = routeGraph(result.routes[0]);
  expect(graph.vertices.map((v) => v.label)).toEqual([
    "GET /profile",
    "auth",
    "handler",
    "lookup",
    "read",
  ]);
  expect(graph.links[1].site).toMatchObject({ path: "user.ts", startLine: 1 });
  expect(graph.links[2].from).toBe("n2");
  expect(routeGraph(result.routes[1]).links[1].from).toBe("n1");
  expect(mermaidSource(graph, true)).toContain("-.->");
});
test("filters, deduplicates, preserves cycles and encodes Mermaid labels", async () => {
  const data = await analyze([
    {
      path: "a.ts",
      text: "import './b';import './b';import 'pkg';import './missing'",
    },
    { path: "b.ts", text: "import './a'" },
  ]);
  expect(dependencyGraph(data, "", false).links).toHaveLength(2);
  const all = dependencyGraph(data, "a.ts", true);
  expect(all.links).toHaveLength(4);
  expect(dependencyGraph(data, "b.ts", true).links).toHaveLength(2);
  all.vertices[0].label = 'a"]\nclick n0 "https://bad"\n%%{init}%%';
  const code = mermaidSource(all, false);
  expect(code).not.toContain("\nclick");
  expect(code).not.toContain("%%{");
  expect(code.split("\n")).toHaveLength(9);
});
