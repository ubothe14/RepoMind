import { createHash, randomUUID } from "node:crypto";
import { analyze } from "./analysis";

export type FileSource = { path: string; text: string };
export type IndexRef = {
  name: string;
  version: string;
  snapshotId: string;
  count: number;
};
export class RetrievalError extends Error {
  constructor(
    message: string,
    public status = 503,
  ) {
    super(message);
  }
}
const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex");
const model = "nomic-embed-text:latest";
const lineSplit = /\r?\n/;
type Span = { path: string; startLine: number; endLine: number };
type Chunk = Span & { text: string; id: string };

export async function chunkFiles(files: FileSource[]) {
  const chunks: Chunk[] = [];
  for (const file of files) {
    const { path, text } = file;
    const lines = text.split(lineSplit);
    const { symbols } = await analyze([file]);
    // Keep outer declarations together, including their nested methods and locals.
    const boundaries = new Set([1, lines.length + 1]);
    let end = 0;
    for (const s of symbols) {
      if (
        s.startLine <= end ||
        (s.kind === "variable" && s.startLine === s.endLine)
      )
        continue;
      boundaries.add(s.startLine);
      boundaries.add(s.endLine + 1);
      end = s.endLine;
    }
    if (/\.md$/i.test(path))
      lines.forEach((l, i) => {
        if (/^#{1,6} /.test(l)) boundaries.add(i + 1);
      });
    const points = [...boundaries].sort((a, b) => a - b);
    const repeats = new Map<string, number>();
    function add(startLine: number, endLine: number, value: string) {
      if (!value.trim()) return;
      const hash = digest(path + "\0" + value);
      const n = repeats.get(hash) || 0;
      repeats.set(hash, n + 1);
      chunks.push({
        id: hash + "-" + n,
        path,
        startLine,
        endLine,
        text: value,
      });
      if (chunks.length > 20000)
        throw new RetrievalError(
          "Too many chunks. Choose a smaller branch.",
          413,
        );
    }
    for (let i = 1; i < points.length; i++) {
      let start = points[i - 1] - 1;
      const stop = points[i] - 1;
      while (start < stop) {
        let next = start,
          size = 0;
        while (
          next < stop &&
          next - start < 60 &&
          size + lines[next].length <= 1500
        ) {
          size += lines[next].length + 1;
          next++;
        }
        if (next === start) {
          const chars = Array.from(lines[start]);
          for (let j = 0; j < chars.length; j += 700)
            add(start + 1, start + 1, chars.slice(j, j + 750).join(""));
          start++;
        } else {
          add(start + 1, next, lines.slice(start, next).join("\n"));
          start =
            next === stop
              ? next
              : next - Math.min(4, Math.floor((next - start) / 4));
        }
      }
    }
  }
  return chunks;
}

const ollama = "http://127.0.0.1:11434/api/";
const chroma =
  "http://127.0.0.1:8000/api/v2/tenants/default_tenant/databases/default_database/collections";
async function call(
  url: string,
  body?: unknown,
  method = body ? "POST" : "GET",
) {
  const message = url.startsWith(ollama)
    ? "Check local Ollama and pull nomic-embed-text."
    : "Check local ChromaDB and rebuild the index.";
  try {
    const response = await fetch(url, {
      method,
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120000),
    });
    if (response.status === 404 && url.startsWith(chroma)) return null;
    if (!response.ok) throw Error();
    const raw = await response.text();
    return raw ? JSON.parse(raw) : true;
  } catch {
    throw new RetrievalError(message);
  }
}
function vector(v: unknown): v is number[] {
  return Array.isArray(v) && v.length > 0 && v.every(Number.isFinite);
}
export const local = {
  async version() {
    const tags = await call(ollama + "tags");
    const revision = tags.models?.find(
      (m: { name: string }) => m.name === model,
    )?.digest;
    if (!revision)
      throw new RetrievalError("Run ollama pull nomic-embed-text first.");
    return "v1-" + revision;
  },
  async embed(input: string[]): Promise<number[][]> {
    if (!input.length) return [];
    const result = await call(ollama + "embed", {
      model,
      input,
      truncate: false,
    });
    if (
      !Array.isArray(result.embeddings) ||
      result.embeddings.length !== input.length ||
      !result.embeddings.every(vector)
    )
      throw new RetrievalError("Invalid Ollama embeddings.");
    return result.embeddings;
  },
  async find(name: string): Promise<string | undefined> {
    return (await call(chroma + "/" + name))?.id;
  },
  async create(name: string): Promise<string> {
    const result = await call(chroma, {
      name,
      metadata: { "hnsw:space": "cosine" },
    });
    if (!result?.id)
      throw new RetrievalError("Chroma could not create the collection.");
    return result.id;
  },
  async remove(name: string) {
    await call(chroma + "/" + name, undefined, "DELETE");
  },
  async read(id: string, ids: string[]) {
    const r = await call(chroma + "/" + id + "/get", {
      ids,
      include: ["embeddings"],
    });
    const map = new Map<string, number[]>();
    r?.ids?.forEach((key: string, i: number) => {
      if (vector(r.embeddings[i])) map.set(key, r.embeddings[i]);
    });
    return map;
  },
  async write(id: string, rows: Chunk[], embeddings: number[][]) {
    await call(chroma + "/" + id + "/upsert", {
      ids: rows.map((c) => c.id),
      embeddings,
      metadatas: rows.map(({ path, startLine, endLine }) => ({
        path,
        startLine,
        endLine,
      })),
    });
  },
  async count(id: string): Promise<number> {
    return call(chroma + "/" + id + "/count");
  },
  async query(
    id: string,
    embedding: number[],
    count: number,
  ): Promise<string[]> {
    const r = await call(chroma + "/" + id + "/query", {
      query_embeddings: [embedding],
      n_results: Math.min(count, 32),
      include: ["distances"],
    });
    if (!Array.isArray(r?.ids?.[0]))
      throw new RetrievalError("Index missing. Rebuild it.");
    return r.ids[0];
  },
};
export type Services = typeof local;
export async function buildIndex(
  files: FileSource[],
  snapshotId: string,
  previous: IndexRef | undefined,
  publish: (ref: IndexRef) => Promise<boolean>,
  db = local,
) {
  const version = await db.version();
  const chunks = await chunkFiles(files);
  if (!chunks.length)
    throw new RetrievalError("No nonempty files to index.", 422);
  const old =
    previous?.version === version ? await db.find(previous.name) : undefined;
  const ref = {
    name: "repomind-" + randomUUID(),
    snapshotId,
    version,
    count: chunks.length,
  };
  const id = await db.create(ref.name);
  let reused = 0;
  try {
    for (let i = 0; i < chunks.length; i += 16) {
      const batch = chunks.slice(i, i + 16);
      const cache = old
        ? await db.read(
            old,
            batch.map((c) => c.id),
          )
        : new Map<string, number[]>();
      const fresh = batch.filter((c) => !cache.has(c.id));
      const vectors = await db.embed(
        fresh.map((c) => "search_document: " + c.path + "\n" + c.text),
      );
      reused += batch.length - fresh.length;
      fresh.forEach((c, j) => cache.set(c.id, vectors[j]));
      await db.write(
        id,
        batch,
        batch.map((c) => cache.get(c.id)!),
      );
    }
    if ((await db.count(id)) !== ref.count || (await db.version()) !== version)
      throw new RetrievalError("Incomplete index or changed model. Retry.");
  } catch (e) {
    await db.remove(ref.name).catch(() => {});
    throw e;
  }
  // An ambiguous database failure may have committed. Never remove a possibly active collection.
  if (!(await publish(ref))) {
    await db.remove(ref.name);
    throw new RetrievalError("Snapshot changed. Refresh and retry.", 409);
  }
  let cleanupPending = false;
  if (previous)
    await db.remove(previous.name).catch(() => {
      cleanupPending = true;
    });
  return { count: ref.count, reused, cleanupPending };
}
// Discard the previous entry when the active collection or any source bytes change.
let cached:
  { key: string; byId: Map<string, Chunk>; expires: number } | undefined;
export function clearChunkCache() {
  cached = undefined;
}
export async function verifiedChunks(files: FileSource[], ref: IndexRef) {
  const hash = createHash("sha256").update(JSON.stringify(ref));
  for (const file of files)
    hash
      .update(JSON.stringify([file.path, file.text.length]))
      .update(file.text);
  const key = hash.digest("hex");
  if (cached?.key === key && cached.expires > Date.now()) return cached.byId;
  const byId = new Map((await chunkFiles(files)).map((c) => [c.id, c]));
  cached = { key, byId, expires: Date.now() + 120000 };
  const expires = cached.expires;
  setTimeout(() => {
    if (cached?.key === key && cached.expires === expires) clearChunkCache();
  }, 120000).unref();
  return byId;
}
export async function retrieve(
  files: FileSource[],
  ref: IndexRef,
  question: string,
  db = local,
) {
  if ((await db.version()) !== ref.version)
    throw new RetrievalError(
      "Embedding model changed. Rebuild the index.",
      409,
    );
  const id = await db.find(ref.name);
  if (!id || (await db.count(id)) !== ref.count)
    throw new RetrievalError("Missing or incomplete index. Rebuild it.", 409);
  const [v] = await db.embed(["search_query: " + question]);
  const ids = await db.query(id, v, ref.count);
  const byId = await verifiedChunks(files, ref);
  const matches: Chunk[] = [];
  let remaining = 8000;
  for (const key of ids) {
    const c = byId.get(key);
    if (
      !c ||
      c.text.length > remaining ||
      matches.some(
        (m) =>
          m.path === c.path &&
          m.startLine <= c.endLine &&
          c.startLine <= m.endLine,
      )
    )
      continue;
    matches.push(c);
    remaining -= c.text.length;
    if (matches.length === 8) break;
  }
  return matches;
}
