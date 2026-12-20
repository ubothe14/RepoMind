import { test, expect } from "vitest";
import { analyze } from "../apps/api/src/analysis";
test("extracts ranges, literal imports and stack evidence without executing files", async () => {
  const r = await analyze([
    {
      path: "src/index.tsx",
      text: "// require('fake')\nimport React from 'react'\nexport {x} from './lib'\nconst App=()=> <div/>\nrequire('node:path'); import('./missing')",
    },
    { path: "src/lib/index.js", text: "export const x=1" },
    { path: "package.json", text: '{\n"devDependencies":{"vite":"1"}}' },
    { path: "note.md", text: "import 'express'" },
    { path: "broken.ts", text: "function bad( {" },
    { path: "oops.json", text: "[invalid" },
    { path: "other.jsx", text: "function Welcome(){return <p/>}" },
  ]);
  expect(r.languages.TSX).toBe(1);
  expect(r.symbols).toContainEqual(
    expect.objectContaining({ name: "App", startLine: 4, endLine: 4 }),
  );
  expect(r.edges.map((e) => e.kind)).toEqual([
    "external",
    "internal",
    "builtin",
    "unresolved",
  ]);
  expect(r.edges[1].target).toBe("src/lib/index.js");
  expect(r.technologies.map((t) => [t.name, t.startLine])).toEqual([
    ["React", 2],
    ["Vite", 2],
  ]);
  expect(r.statuses.map((s) => s.status)).toEqual([
    "parsed",
    "parsed",
    "parsed",
    "plain text",
    "syntax errors",
    "syntax errors",
    "parsed",
  ]);
});
test("re-resolves imports after a move", async () => {
  const entry = { path: "a.ts", text: "import './b.js'" };
  expect(
    (await analyze([entry, { path: "b.ts", text: "" }])).edges[0].target,
  ).toBe("b.ts");
  expect(
    (await analyze([entry, { path: "src/b.ts", text: "" }])).edges[0].kind,
  ).toBe("unresolved");
});
