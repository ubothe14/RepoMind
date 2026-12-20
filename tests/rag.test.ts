import { test, expect, vi } from "vitest";
import {
  buildIndex,
  chunkFiles,
  retrieve,
  type Services,
  type IndexRef,
} from "../apps/api/src/rag";

const files = [
  {
    path: "src/a.ts",
    text: "// intro\r\nfunction check(){\r\n return true\r\n}\r\nfunction second(){}",
  },
];
test("declaration ranges, Markdown sections, bounded overlapping fallback", async () => {
  const result = await chunkFiles([
    ...files,
    { path: "doc.md", text: "# One\nText\n# Two\nMore" },
    { path: "big.json", text: Array(110).fill("123").join("\n") },
    { path: "wide.md", text: "a".repeat(3000) },
  ]);
  expect(result.slice(0, 5).map((c) => [c.startLine, c.endLine])).toEqual([
    [1, 1],
    [2, 4],
    [5, 5],
    [1, 2],
    [3, 4],
  ]);
  expect(result[6].startLine).toBeLessThan(result[5].endLine);
  expect(result.every((c) => c.text.length <= 1500)).toBe(true);
  expect(new Set(result.map((c) => c.id)).size).toBe(result.length);
});
function store() {
  const rows = new Map<string, Map<string, number[]>>();
  const db: Services = {
    version: async () => "v1",
    embed: async (inputs) => inputs.map(() => [1, 0]),
    find: async (name) => (rows.has(name) ? name : undefined),
    create: async (name) => {
      rows.set(name, new Map());
      return name;
    },
    remove: async (name) => {
      rows.delete(name);
    },
    read: async (name, keys) =>
      new Map(
        keys.filter((key) => rows.get(name)?.has(key)).map((k) => [k, [1, 0]]),
      ),
    write: async (name, chunks, vectors) => {
      chunks.forEach((c, i) => rows.get(name)!.set(c.id, vectors[i]));
    },
    count: async (name) => rows.get(name)!.size,
    query: async (name) => [
      "foreign",
      ...rows.get(name)!.keys(),
      ...rows.get(name)!.keys(),
    ],
  };
  return { db, rows };
}
test("isolates collections, revalidates matches, preserves old index on failed publish and deletes after replacement", async () => {
  const { db, rows } = store();
  const refs: IndexRef[] = [];
  const publish = async (ref: IndexRef) => {
    refs.push(ref);
    return true;
  };
  await buildIndex(files, "first", undefined, publish, db);
  await buildIndex(files, "other", undefined, publish, db);
  expect(refs[0].name).not.toBe(refs[1].name);
  await expect(
    buildIndex(files, "second", refs[0], async () => false, db),
  ).rejects.toThrow(/Snapshot/);
  expect(rows.size).toBe(2);
  const write = vi.spyOn(db, "write").mockRejectedValueOnce(Error("offline"));
  await expect(
    buildIndex(files, "second", refs[0], publish, db),
  ).rejects.toThrow("offline");
  write.mockRestore();
  expect(rows.size).toBe(2);
  expect(await retrieve(files, refs[0], "check", db)).toHaveLength(3);
  expect(
    await retrieve([{ path: "other.ts", text: "x" }], refs[0], "check", db),
  ).toHaveLength(0);
  const result = await buildIndex(
    [{ ...files[0], text: files[0].text.replace("true", "false") }],
    "second",
    refs[0],
    publish,
    db,
  );
  expect(result.reused).toBe(2);
  expect(rows.has(refs[0].name)).toBe(false);
  expect(rows.has(refs[1].name)).toBe(true);
  db.version = async () => "v2";
  await expect(retrieve(files, refs[2], "query", db)).rejects.toThrow(
    /model changed/,
  );
});
