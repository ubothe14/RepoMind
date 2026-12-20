import {
  buildIndex,
  retrieve,
  local,
  type IndexRef,
} from "../apps/api/src/rag";
import assert from "node:assert/strict";
const services = process.argv.includes("--chroma-only")
  ? {
      ...local,
      version: async () => "test",
      embed: async (input: string[]) =>
        input.map((t) => (t.includes("sessions") ? [1, 0] : [0, 1])),
    }
  : local;
const files = [
  {
    path: "auth.ts",
    text: "export function verifySession(token:string){\n // Validate signed sessions and authentication tokens\n return verify(token)\n}",
  },
  { path: "styles.js", text: 'function paint(){return "purple"}' },
];
let ref: IndexRef | undefined;
const publish = async (next: IndexRef) => {
  ref = next;
  return true;
};
try {
  console.log(await buildIndex(files, "one", undefined, publish, services));
  const matches = await retrieve(
    files,
    ref!,
    "How do we verify user sessions?",
    services,
  );
  console.log(matches.map((m) => m.path));
  assert.equal(matches[0].path, "auth.ts");
  const old = ref!.name;
  const stats = await buildIndex(
    files.slice(0, 1),
    "two",
    ref,
    publish,
    services,
  );
  assert.equal(stats.reused, 1);
  assert.equal(await services.find(old), undefined);
  console.log("Reuse and deletion verified");
} finally {
  if (ref) await services.remove(ref.name);
}
