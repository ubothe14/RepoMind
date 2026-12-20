import { FlowCollector } from "./flows";
import { Parser, Language, type Node } from "web-tree-sitter";
import { createRequire } from "node:module";
import { posix } from "node:path";
import { isBuiltin } from "node:module";

const resolve = createRequire(import.meta.url).resolve;
const grammars = new Map<string, Promise<Language>>();
let initialized: Promise<void> | undefined;
async function parserFor(name: string) {
  await (initialized ??= Parser.init());
  if (!grammars.has(name))
    grammars.set(
      name,
      Language.load(
        resolve("tree-sitter-wasms/out/tree-sitter-" + name + ".wasm"),
      ),
    );
  return new Parser().setLanguage(await grammars.get(name)!);
}
const names: Record<string, string> = {
  js: "JavaScript",
  jsx: "JSX",
  ts: "TypeScript",
  tsx: "TSX",
  md: "Markdown",
  json: "JSON",
};
const stack = new Map(
  Object.entries({
    react: "React",
    "react-dom": "React",
    vue: "Vue",
    next: "Next.js",
    express: "Express",
    mongoose: "Mongoose",
    mongodb: "MongoDB",
    vite: "Vite",
    typescript: "TypeScript",
    tailwindcss: "Tailwind CSS",
    vitest: "Vitest",
    "@playwright/test": "Playwright",
    "@tanstack/react-query": "TanStack Query",
    "@octokit/rest": "Octokit",
    zustand: "Zustand",
    nestjs: "NestJS",
    "@nestjs/core": "NestJS",
    "@angular/core": "Angular",
    svelte: "Svelte",
    fastify: "Fastify",
    prisma: "Prisma",
    "@prisma/client": "Prisma",
    "web-tree-sitter": "Tree-sitter",
    axios: "Axios",
    jest: "Jest",
    redux: "Redux",
    dotenv: "dotenv",
    jsonwebtoken: "JWT",
    supertest: "Supertest",
  }),
);
type Location = { path: string; startLine: number; endLine: number };
type Fact = Location & { name: string; kind: string };
type Edge = Fact & { target: string | null };
function location(path: string, node: Node): Location {
  return {
    path,
    startLine: node.startPosition.row + 1,
    endLine: node.endPosition.row + 1,
  };
}
function dependency(path: string, name: string, paths: Set<string>) {
  if (isBuiltin(name)) return { kind: "builtin", target: null };
  if (!name.startsWith(".")) return { kind: "external", target: null };
  const base = posix.join(posix.dirname(path), name);
  const extensions = [".ts", ".tsx", ".js", ".jsx", ".json"];
  const candidates = [
    base,
    ...extensions.map((e) => base + e),
    ...extensions.map((e) => posix.join(base, "index" + e)),
  ];
  if (/\.jsx?$/.test(base))
    candidates.push(
      base.replace(/\.jsx?$/, ".ts"),
      base.replace(/\.jsx?$/, ".tsx"),
    );
  const target = candidates.find((p) => paths.has(p)) ?? null;
  return { kind: target ? "internal" : "unresolved", target };
}

export async function analyze(files: { path: string; text: string }[]) {
  const flows = new FlowCollector();
  const paths = new Set(files.map((f) => f.path));
  const languages: Record<string, number> = {};
  const symbols: Fact[] = [],
    technologies: Fact[] = [],
    edges: Edge[] = [];
  const statuses: { path: string; status: string }[] = [];
  const seen = new Set<string>();
  function detect(pkg: string, kind: string, path: string, node: Node) {
    const name = stack.get(pkg);
    const key = JSON.stringify([name, kind, path]);
    if (name && !seen.has(key)) {
      seen.add(key);
      technologies.push({ name, kind, ...location(path, node) });
    }
  }
  for (const { path, text } of files) {
    const ext = posix.extname(path).slice(1).toLowerCase();
    const language = names[ext] || "Text";
    languages[language] = (languages[language] || 0) + 1;
    const record = { path, status: "parsed" };
    statuses.push(record);
    if (ext === "md" || !names[ext]) {
      record.status = "plain text";
      continue;
    }
    if (ext === "json") {
      try {
        JSON.parse(text.replace(/^\uFEFF/, ""));
      } catch {
        record.status = "syntax errors";
        continue;
      }
      if (posix.basename(path) !== "package.json") continue;
    }
    const parser = await parserFor(
      ext === "ts"
        ? "typescript"
        : ext === "tsx" || ext === "json"
          ? ext
          : "javascript",
    );
    try {
      const tree = parser.parse(text);
      if (!tree) {
        record.status = "parse failed";
        continue;
      }
      try {
        const root = tree.rootNode;
        if (root.hasError) record.status = "syntax errors";
        if (ext === "json") {
          for (const group of root.namedChild(0)?.namedChildren ?? []) {
            const kind = group?.childForFieldName("key")?.text.slice(1, -1);
            if (
              !kind ||
              ![
                "dependencies",
                "devDependencies",
                "peerDependencies",
                "optionalDependencies",
              ].includes(kind)
            )
              continue;
            for (const pair of group?.childForFieldName("value")
              ?.namedChildren ?? []) {
              const key = pair?.childForFieldName("key");
              if (key && pair?.childForFieldName("value")?.type === "string")
                detect(key.text.slice(1, -1), kind, path, key);
            }
          }
          continue;
        }
        flows.collect(
          path,
          root,
          (source) => dependency(path, source, paths).target,
        );
        const kinds = [
          "function_declaration",
          "generator_function_declaration",
          "class_declaration",
          "interface_declaration",
          "type_alias_declaration",
          "enum_declaration",
          "method_definition",
          "variable_declarator",
        ];
        for (const node of root.descendantsOfType([
          ...kinds,
          "import_statement",
          "export_statement",
          "call_expression",
        ])) {
          if (!node) continue;
          if (kinds.includes(node.type)) {
            const name = node.childForFieldName("name");
            if (name && name.text.length <= 200)
              symbols.push({
                ...location(path, node),
                name: name.text,
                kind: node.type
                  .replace("_declaration", "")
                  .replace("_declarator", ""),
              });
            continue;
          }
          let source = node.childForFieldName("source");
          if (node.type === "call_expression") {
            const fn = node.childForFieldName("function");
            if (!fn || !["require", "import"].includes(fn.text)) continue;
            source = node.childForFieldName("arguments")?.namedChild(0) ?? null;
          }
          if (source?.type !== "string") continue;
          const name = source.text.slice(1, -1);
          if (!name) continue;
          const dep = dependency(path, name, paths);
          edges.push({ ...location(path, source), name, ...dep });
          if (dep.kind === "external")
            detect(
              name
                .split("/")
                .slice(0, name.startsWith("@") ? 2 : 1)
                .join("/"),
              "import",
              path,
              source,
            );
        }
      } finally {
        tree.delete();
      }
    } finally {
      parser.delete();
    }
    await new Promise<void>((done) => setImmediate(done));
  }
  return {
    languages,
    statuses,
    symbols,
    technologies,
    edges,
    routes: flows.finish(),
  };
}
export type Analysis = Awaited<ReturnType<typeof analyze>>;
