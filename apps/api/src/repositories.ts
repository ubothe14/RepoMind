import { clearChunkCache } from "./rag";
import { draft, formats } from "./drafts";
import { chatRouter } from "./chat";
import { buildIndex, local, retrieve, RetrievalError } from "./rag";
import { analyze } from "./analysis";
import express from "express";
import mongoose from "mongoose";
import { Octokit } from "@octokit/rest";
import { createHash, randomUUID } from "node:crypto";

class Problem extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
function requireInput(valid: unknown, message: string): asserts valid {
  if (!valid) throw new Problem(400, message);
}
function parse(value: unknown) {
  const match =
    typeof value === "string" &&
    /^https:\/\/github\.com\/([\w-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(
      value.trim(),
    );
  requireInput(
    match && !/^\.+$/.test(match[2]),
    "Enter a public https://github.com/owner/repository URL.",
  );
  return { owner: match[1], repo: match[2] };
}
const schema = new mongoose.Schema(
  {
    ownerId: String,
    githubId: Number,
    fullName: String,
    branch: String,
    commitSha: String,
    snapshotId: String,
    vectorIndex: {
      type: new mongoose.Schema(
        {
          name: { type: String, required: true },
          version: { type: String, required: true },
          snapshotId: { type: String, required: true },
          count: { type: Number, required: true },
        },
        { _id: false },
      ),
      default: undefined,
    },
    files: [{ path: String, sha: String }],
    excluded: [{ path: String, reason: String }],
  },
  { timestamps: true },
);
schema.index({ ownerId: 1, githubId: 1, branch: 1 }, { unique: true });
const Repo = mongoose.model("Repository", schema);
const Blob = mongoose.model(
  "SourceBlob",
  new mongoose.Schema({ _id: String, text: String }),
);
type Entry = {
  path?: string;
  sha?: string;
  size?: number;
  type?: string;
  mode?: string;
};
export function filterTree(tree: Entry[], truncated: boolean) {
  if (truncated || tree.length > 2000)
    throw new Problem(
      413,
      "Tree incomplete or over 2,000 entries. Choose a smaller repository.",
    );
  const files: { path: string; sha: string; size: number }[] = [],
    excluded: { path: string; reason: string }[] = [];
  let total = 0;
  for (const item of tree) {
    if (item.type === "tree") continue;
    const { path, sha, size } = item;
    if (
      !path ||
      !sha ||
      !/^[a-f0-9]{40}$/.test(sha) ||
      path.split("/").some((p) => !p || p === "." || p === "..")
    )
      throw new Problem(502, "Invalid GitHub tree.");
    let reason = "";
    if (item.type !== "blob" || !["100644", "100755"].includes(item.mode || ""))
      reason = "Link or submodule";
    else if (
      /(^|\/)(node_modules|vendor|coverage|dist|build|out|\.next|\.git|generated)(\/|$)|(^|\/)(package-lock|npm-shrinkwrap)\.json$|\.min\.js$|\.lock$/i.test(
        path,
      )
    )
      reason = "Generated or vendored";
    else if (
      /(^|\/)(\.env|credentials|secrets?\.|id_rsa|private[-_]?key)/i.test(path)
    )
      reason = "Potential secret";
    else if (!/\.(jsx?|tsx?|json|md)$/i.test(path)) reason = "Unsupported type";
    else if (size === undefined || size > 262144)
      reason = "Over 256 KiB or unknown size";
    if (reason || size === undefined) {
      excluded.push({ path, reason });
      continue;
    }
    total += size;
    if (total > 20 * 1024 * 1024)
      throw new Problem(413, "Eligible source exceeds 20 MiB.");
    files.push({ path, sha, size });
  }
  return { files, excluded };
}
export function repositoryRoutes(http = fetch) {
  const router = express.Router();
  const gh = new Octokit({
    request: { fetch: http, timeout: 20000 },
    log: { debug() {}, info() {}, warn() {}, error() {} },
  });
  const locks = new Set<string>();
  const scope = (res: express.Response) => ({
    ownerId: String(res.locals.ownerId),
  });
  router.use(express.json({ limit: "8kb" }));
  async function metadata(url: unknown) {
    const params = parse(url);
    const { data } = await gh.repos.get(params);
    if (data.private || data.visibility !== "public")
      throw new Problem(422, "Only public repositories are supported.");
    return {
      ...params,
      githubId: data.id,
      fullName: data.full_name,
      defaultBranch: data.default_branch,
    };
  }
  router.post("/github/resolve", async (req, res) => {
    const { owner, repo, fullName, defaultBranch } = await metadata(
      req.body?.url,
    );
    const page = req.body?.page ?? 1;
    requireInput(Number.isSafeInteger(page) && page > 0, "Invalid page.");
    const { data, headers } = await gh.repos.listBranches({
      owner,
      repo,
      page,
      per_page: 100,
    });
    if (!data.length)
      throw new Problem(422, "No branches found. Push a commit first.");
    const branches = data.map((b) => b.name);
    if (page === 1) branches.unshift(defaultBranch);
    res.json({
      fullName,
      defaultBranch,
      branches: [...new Set(branches)],
      more: !!headers.link?.includes('rel="next"'),
    });
  });
  router.use("/repositories", (_req, _res, next) =>
    mongoose.connection.readyState === 1
      ? next()
      : next(new Problem(503, "Start MongoDB and retry.")),
  );
  // A repository's saved branches share source blobs. Remove them as one unit.
  const operations = new Map<string, number>();
  const deleting = new Set<string>();
  router.use("/repositories", (req, res, next) => {
    const owner = String(res.locals.ownerId);
    const cleanup =
      req.method === "DELETE" && /^\/[a-f\d]{24}\/?$/i.test(req.path);
    if (deleting.has(owner) || (cleanup && operations.has(owner)))
      return next(
        new Problem(409, "Wait for active repository operations and retry."),
      );
    if (cleanup) {
      deleting.add(owner);
    } else operations.set(owner, (operations.get(owner) || 0) + 1);
    res.once("close", () => {
      if (cleanup) deleting.delete(owner);
      else {
        const count = (operations.get(owner) || 1) - 1;
        if (count) operations.set(owner, count);
        else operations.delete(owner);
      }
    });
    next();
  });
  router.delete("/repositories/:id", async (req, res) => {
    const repo = await find(req.params.id, res);
    if (
      !repo.snapshotId ||
      req.body?.snapshotId !== repo.snapshotId ||
      req.body?.confirm !== repo.fullName
    )
      throw new Problem(409, "Check the repository name and snapshot.");
    const key = { ...scope(res), githubId: repo.githubId };
    const siblings = await Repo.find(key).select("vectorIndex").lean();
    for (const item of siblings)
      if (item.vectorIndex?.name) await local.remove(item.vectorIndex.name);
    await mongoose
      .model("ChatTurn")
      .deleteMany({
        ...scope(res),
        repoId: { $in: siblings.map((item) => String(item._id)) },
      });
    const prefix = key.ownerId + ":" + key.githubId + ":";
    if (!/^(local|[a-f0-9]{24}):\d+:$/.test(prefix))
      throw new Problem(409, "Invalid repository identity.");
    await Blob.deleteMany({ _id: { $regex: "^" + prefix } });
    await Repo.deleteMany(key);
    clearChunkCache();
    res.sendStatus(204);
  });
  router.get("/repositories", async (_req, res) => {
    res.json(
      await Repo.find(scope(res))
        .select("fullName branch commitSha")
        .sort({ updatedAt: -1 })
        .lean(),
    );
  });
  async function find(id: string, res: express.Response) {
    const repo =
      mongoose.isObjectIdOrHexString(id) &&
      (await Repo.findOne({ ...scope(res), _id: id }).lean());
    if (!repo) throw new Problem(404, "Repository not found.");
    return repo;
  }
  router.get("/repositories/:id", async (req, res) => {
    res.json(await find(req.params.id, res));
  });
  async function sources(repo: Awaited<ReturnType<typeof find>>) {
    const keys = repo.files.map((file) =>
      [repo.ownerId, repo.githubId, file.sha].join(":"),
    );
    const blobs = await Blob.find({ _id: { $in: keys } }).lean();
    const contents = new Map(blobs.map((b) => [String(b._id), b.text]));
    const files = repo.files.map((file, i) => {
      const text = contents.get(keys[i]);
      if (typeof text !== "string" || !file.path)
        throw new Problem(
          503,
          "Local source missing. Reimport the repository.",
        );
      return { path: file.path, text };
    });
    return files;
  }
  router.use(
    "/repositories/:repoId/chats",
    chatRouter(
      find,
      sources,
      async (key) => (await Blob.findById(key).lean())?.text,
    ),
  );
  const generators = new Set<string>();
  router.post("/repositories/:id/drafts", async (req, res) => {
    const repo = await find(req.params.id, res);
    const { snapshotId, kind, value } = req.body ?? {};
    if (
      !repo.snapshotId ||
      snapshotId !== repo.snapshotId ||
      !repo.fullName ||
      !repo.commitSha ||
      !repo.githubId
    )
      throw new Problem(409, "Snapshot changed. Refresh the workspace.");
    requireInput(
      typeof kind === "string" && Object.hasOwn(formats, kind),
      "Choose a document type.",
    );
    const owner = String(repo.ownerId);
    if (generators.has(owner))
      throw new Problem(
        409,
        "Another draft is being generated. Retry shortly.",
      );
    generators.add(owner);
    try {
      const result = await draft(
        gh,
        {
          fullName: repo.fullName,
          githubId: repo.githubId,
          commitSha: repo.commitSha,
        },
        kind === "pr" || kind === "commit" ? [] : await sources(repo),
        kind as keyof typeof formats,
        value,
        http,
      );
      res.json(result);
    } finally {
      generators.delete(owner);
    }
  });
  const indexing = new Set<string>();
  router.post("/repositories/:id/index", async (req, res) => {
    const repo = await find(req.params.id, res);
    if (!repo.snapshotId || repo.snapshotId !== req.body?.snapshotId)
      throw new Problem(409, "Snapshot changed. Refresh and retry.");
    const key = String(repo._id);
    if (indexing.has(key)) throw new Problem(409, "Index already building.");
    indexing.add(key);
    try {
      const result = await buildIndex(
        await sources(repo),
        repo.snapshotId,
        repo.vectorIndex ?? undefined,
        async (ref) => {
          const update = await Repo.updateOne(
            {
              ...scope(res),
              _id: repo._id,
              snapshotId: repo.snapshotId,
              "vectorIndex.name": repo.vectorIndex?.name ?? null,
            },
            { $set: { vectorIndex: ref } },
          );
          return update.modifiedCount === 1;
        },
      );
      res.json({ ...result, snapshotId: repo.snapshotId });
    } finally {
      indexing.delete(key);
    }
  });
  router.post("/repositories/:id/search", async (req, res) => {
    const repo = await find(req.params.id, res);
    if (
      !repo.snapshotId ||
      req.body?.snapshotId !== repo.snapshotId ||
      repo.vectorIndex?.snapshotId !== repo.snapshotId
    )
      throw new Problem(409, "Build the index for this snapshot first.");
    const query = req.body?.query;
    requireInput(
      typeof query === "string" &&
        query.trim().length > 0 &&
        query.length <= 1000,
      "Enter a query of up to 1,000 characters.",
    );
    const matches = await retrieve(
      await sources(repo),
      repo.vectorIndex,
      query.trim(),
    );
    res.json({
      snapshotId: repo.snapshotId,
      commitSha: repo.commitSha,
      matches,
    });
  });
  router.delete("/repositories/:id/index", async (req, res) => {
    const repo = await find(req.params.id, res);
    if (
      !repo.snapshotId ||
      req.body?.snapshotId !== repo.snapshotId ||
      indexing.has(String(repo._id))
    )
      throw new Problem(409, "Refresh or wait for indexing.");
    if (repo.vectorIndex) {
      await local.remove(repo.vectorIndex.name);
      await Repo.updateOne(
        {
          ...scope(res),
          _id: repo._id,
          "vectorIndex.name": repo.vectorIndex.name,
        },
        { $unset: { vectorIndex: 1 } },
      );
    }
    res.sendStatus(204);
  });

  router.get("/repositories/:id/analysis", async (req, res) => {
    const repo = await find(req.params.id, res);
    if (!repo.snapshotId || repo.snapshotId !== req.query.snapshotId)
      throw new Problem(409, "Snapshot changed. Refresh and retry.");
    const files = await sources(repo);
    const result = await analyze(files);
    res.json({
      snapshotId: repo.snapshotId,
      commitSha: repo.commitSha,
      ...result,
    });
  });
  router.get("/repositories/:id/files/:file", async (req, res) => {
    const repo = await find(req.params.id, res);
    if (repo.snapshotId !== req.query.snapshotId)
      throw new Problem(409, "Snapshot changed. Reopen the repository.");
    const file = repo.files.find((f) => String(f._id) === req.params.file);
    if (!file) throw new Problem(404, "File not found.");
    const blob = await Blob.findById(
      [repo.ownerId, repo.githubId, file.sha].join(":"),
    );
    if (!blob)
      throw new Problem(503, "Missing local source. Reimport the repository.");
    res.json({ text: blob.text, path: file.path, commitSha: repo.commitSha });
  });
  router.post(["/repositories", "/repositories/:id/sync"], async (req, res) => {
    const id = (req.params as { id?: string }).id;
    const previous = id ? await find(id, res) : null;
    const branch = previous?.branch ?? req.body?.branch;
    requireInput(
      typeof branch === "string" &&
        branch.length > 0 &&
        branch.length <= 255 &&
        !/[?#\\\s]/.test(branch) &&
        !branch.split("/").some((p) => !p || p === "." || p === ".."),
      "Select a valid branch.",
    );
    const { owner, repo, githubId, fullName } = await metadata(
      previous ? "https://github.com/" + previous.fullName : req.body?.url,
    );
    if (previous && previous.githubId !== githubId)
      throw new Problem(409, "Repository identity changed.");
    const key = { ...scope(res), githubId, branch };
    const lock = JSON.stringify(key);
    if (locks.has(lock))
      throw new Problem(409, "Import in progress. Retry shortly.");
    locks.add(lock);
    try {
      const current = await Repo.findOne(key).lean();
      if (current && !previous) {
        res.status(409).json({
          message: "Already imported. Select this branch and sync.",
          repoId: current._id,
        });
        return;
      }
      const { data } = await gh.repos.getBranch({ owner, repo, branch });
      if (data.name !== branch)
        throw new Problem(422, "Branch renamed. Select the new name.");
      const commitSha = data.commit.sha;
      if (current?.commitSha === commitSha) {
        res.json({ id: current._id, unchanged: true });
        return;
      }
      const result = await gh.git.getTree({
        owner,
        repo,
        tree_sha: data.commit.commit.tree.sha,
        recursive: "1",
      });
      const { files, excluded } = filterTree(
        result.data.tree,
        result.data.truncated,
      );
      const accepted: { path: string; sha: string }[] = [];
      for (const file of files) {
        const _id = [key.ownerId, githubId, file.sha].join(":");
        if (!(await Blob.exists({ _id }))) {
          const path = file.path.split("/").map(encodeURIComponent).join("/");
          const raw = await http(
            "https://raw.githubusercontent.com/" +
              owner +
              "/" +
              repo +
              "/" +
              commitSha +
              "/" +
              path,
            { redirect: "error", signal: AbortSignal.timeout(20000) },
          );
          if (!raw.ok)
            throw new Problem(
              raw.status === 429 ? 429 : 502,
              "Source download failed. Retry later.",
            );
          const bytes = Buffer.from(await raw.arrayBuffer());
          if (
            bytes.length !== file.size ||
            createHash("sha1")
              .update("blob " + bytes.length + "\0")
              .update(bytes)
              .digest("hex") !== file.sha
          )
            throw new Problem(502, "Source did not match the pinned commit.");
          let text: string;
          try {
            text = new TextDecoder("utf-8", {
              fatal: true,
              ignoreBOM: true,
            }).decode(bytes);
          } catch {
            excluded.push({ path: file.path, reason: "Invalid UTF-8" });
            continue;
          }
          if (
            text.includes("\0") ||
            text.startsWith("version https://git-lfs.github.com/") ||
            /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)
          ) {
            excluded.push({
              path: file.path,
              reason: "Binary, LFS or private key",
            });
            continue;
          }
          await Blob.updateOne(
            { _id },
            { $setOnInsert: { text } },
            { upsert: true },
          );
        }
        accepted.push({ path: file.path, sha: file.sha });
      }
      const changes = {
        fullName,
        commitSha,
        snapshotId: randomUUID(),
        files: accepted,
        excluded,
      };
      const saved = current
        ? await Repo.findOneAndUpdate(
            { ...key, snapshotId: current.snapshotId },
            changes,
            { returnDocument: "after" },
          )
        : await Repo.create({ ...key, ...changes });
      if (!saved) throw new Problem(409, "Concurrent update. Retry.");
      res.status(current ? 200 : 201).json({ id: saved._id, unchanged: false });
    } finally {
      locks.delete(lock);
    }
  });
  const errors: express.ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof Problem || error instanceof RetrievalError) {
      res.status(error.status).json({ message: error.message });
      return;
    }
    const status = error.status;
    if (status === 403 || status === 429) {
      res
        .set(
          "Retry-After",
          String(error.response?.headers?.["retry-after"] || 60),
        )
        .status(429)
        .json({
          message: "GitHub rate limit or access restriction. Retry later.",
        });
      return;
    }
    if (status === 400 || status === 413) {
      res.status(status).json({ message: "Invalid request body." });
      return;
    }
    if (status === 404 && _req.path.endsWith("/drafts")) {
      res.status(404).json({
        message:
          "GitHub could not find that change. Check the pull request number or commit.",
      });
      return;
    }
    if ([404, 409, 422].includes(status)) {
      res.status(422).json({
        message:
          "Repository or branch unavailable. Check public visibility and branch name.",
      });
      return;
    }
    res.status(502).json({
      message:
        "Could not load repository. Check GitHub and MongoDB, then retry.",
    });
  };
  router.use(errors);
  return router;
}
