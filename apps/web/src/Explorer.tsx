import { ArrowDown } from "lucide-react";
import { Hero, Features } from "./Hero";
import { Studio } from "./Studio";
import { ChatPanel } from "./ChatPanel";
import { SearchPanel } from "./SearchPanel";
import { AnalysisPanel } from "./AnalysisPanel";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  GitBranch,
  FileCode2,
  Folder,
  RefreshCw,
  ExternalLink,
} from "lucide-react";
import { Button } from "./components/ui/button";

type Summary = {
  _id: string;
  fullName: string;
  branch: string;
  commitSha: string;
};
type Source = { _id: string; path: string };
type Detail = Summary & {
  snapshotId: string;
  files: Source[];
  excluded: { path: string; reason: string }[];
};
type Branches = {
  fullName: string;
  branches: string[];
  defaultBranch: string;
  more: boolean;
};
async function api<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(
    "/api/v1/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Request failed. Retry.");
  return data;
}
const field =
  "bg-[#101018] border border-white/15 px-3 py-2.5 text-sm rounded-lg min-w-0 max-w-full";
function Tree({
  files,
  prefix = "",
  selected,
  open,
}: {
  files: Source[];
  prefix?: string;
  selected: string;
  open: (id: string) => void;
}) {
  const folders = new Map<string, Source[]>();
  const leaves: Source[] = [];
  for (const f of files) {
    const rest = f.path.slice(prefix.length);
    const slash = rest.indexOf("/");
    if (slash < 0) {
      leaves.push(f);
      continue;
    }
    const dir = rest.slice(0, slash + 1);
    if (!folders.has(dir)) folders.set(dir, []);
    folders.get(dir)!.push(f);
  }
  return (
    <>
      {Array.from(folders, ([dir, children]) => (
        <details className="folder" key={dir}>
          <summary>
            <Folder size={15} />
            {dir}
          </summary>
          <div className="ml-3 border-l border-white/10">
            <Tree
              files={children}
              prefix={prefix + dir}
              selected={selected}
              open={open}
            />
          </div>
        </details>
      ))}
      {leaves.map((f) => (
        <button
          type="button"
          key={f._id}
          onClick={() => open(f._id)}
          aria-pressed={selected === f._id}
          className="flex gap-2 items-center w-full cursor-pointer px-3 py-2 rounded-md hover:bg-white/5 aria-pressed:bg-violet-500/20 aria-pressed:text-violet-200"
        >
          <FileCode2 size={15} className="shrink-0" />
          {f.path.slice(prefix.length)}
        </button>
      ))}
    </>
  );
}
function Viewer({ repo, owner }: { repo: Detail; owner: string }) {
  const [selected, open] = useState(
    repo.files.find((f) => f.path.toLowerCase() === "readme.md")?._id ||
      repo.files[0]?._id ||
      "",
  );
  const [search, setSearch] = useState("");
  const source = useQuery({
    queryKey: ["file", owner, repo._id, repo.snapshotId, selected],
    enabled: !!selected,
    queryFn: () =>
      api<{ text: string; path: string }>(
        "repositories/" +
          repo._id +
          "/files/" +
          selected +
          "?snapshotId=" +
          repo.snapshotId,
      ),
  });
  const file = source.data;
  return (
    <>
      <div className="flex flex-wrap gap-3 text-sm text-zinc-400 p-4 border-b border-white/10">
        <code className="text-violet-300">{repo.commitSha.slice(0, 8)}</code>
        {repo.files.length} files · {repo.excluded.length} skipped
      </div>
      {selected ? (
        <div className="grid md:grid-cols-[255px_minmax(0,1fr)]">
          <aside className="p-3 overflow-auto md:max-h-[540px] max-h-64 border-r border-white/10 text-sm whitespace-nowrap">
            <input
              className={field + " mb-3 w-full"}
              aria-label="Filter files"
              placeholder="Filter files…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Tree
              key={search}
              files={repo.files.filter((f) =>
                f.path.toLowerCase().includes(search.toLowerCase()),
              )}
              selected={selected}
              open={open}
            />
          </aside>
          <div className="min-w-0 bg-[#0f1018]">
            {file ? (
              <>
                <a
                  className="flex items-center gap-2 p-4 break-all text-sm text-violet-200"
                  target="_blank"
                  rel="noreferrer"
                  href={
                    "https://github.com/" +
                    repo.fullName +
                    "/blob/" +
                    repo.commitSha +
                    "/" +
                    file.path.split("/").map(encodeURIComponent).join("/")
                  }
                >
                  {file.path}
                  <ExternalLink size={14} />
                </a>
                <pre className="overflow-auto text-[13px] leading-6 p-4 border-t border-white/10 max-h-[475px]">
                  {file.text || "(Empty file)"}
                </pre>
              </>
            ) : (
              <p className="p-5">
                {source.error?.message || "Opening source…"}
              </p>
            )}
          </div>
        </div>
      ) : (
        <p className="p-5">No supported source files on this branch.</p>
      )}
      {!!repo.excluded.length && (
        <details>
          <summary>Skipped files ({repo.excluded.length})</summary>
          <ul className="px-5 pb-4 max-h-52 overflow-auto text-sm text-zinc-400 break-all">
            {repo.excluded.map((f) => (
              <li key={f.path}>
                {f.path} — {f.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
export function Explorer({ owner, home }: { owner: string; home: boolean }) {
  const [url, setUrl] = useState("");
  const [info, setInfo] = useState<Branches>();
  const [page, setPage] = useState(1);
  const [branch, setBranch] = useState("");
  const [chosen, choose] = useState("");
  const [busy, setBusy] = useState("");
  const [cleanupError, setCleanupError] = useState("");
  const [message, setMessage] = useState("");
  const list = useQuery({
    queryKey: ["repositories", owner],
    queryFn: () => api<Summary[]>("repositories"),
  });
  const id = chosen || list.data?.[0]?._id;
  const detail = useQuery({
    queryKey: ["repo", owner, id],
    enabled: !!id,
    staleTime: 30000,
    queryFn: () => api<Detail>("repositories/" + id),
  });
  async function run(
    status: string,
    task: () => Promise<void>,
    cleanup = false,
  ) {
    setBusy(status);
    setCleanupError("");
    setMessage("");
    try {
      await task();
    } catch (error) {
      (cleanup ? setCleanupError : setMessage)(
        error instanceof Error ? error.message : "Please retry.",
      );
    } finally {
      setBusy("");
    }
  }
  function resolve(next = 1) {
    return run("Loading branches…", async () => {
      const result = await api<Branches>("github/resolve", { url, page: next });
      if (next === 1) setBranch(result.defaultBranch);
      else
        result.branches = [
          ...new Set([...(info?.branches || []), ...result.branches]),
        ];
      setInfo(result);
      setPage(next);
    });
  }
  function save(sync: boolean) {
    return run(
      sync
        ? "Checking branch and downloading changes…"
        : "Importing public source…",
      async () => {
        const result = await api<{ id: string; unchanged: boolean }>(
          sync ? "repositories/" + id + "/sync" : "repositories",
          sync ? {} : { url, branch },
        );
        await list.refetch();
        if (id === result.id) await detail.refetch();
        choose(result.id);
        if (!sync) location.hash = "workspace";
        if (!sync) {
          setInfo(undefined);
          setUrl("");
        }
        setMessage(
          result.unchanged
            ? "Already up to date."
            : sync
              ? "Branch synchronized."
              : "Repository imported.",
        );
      },
    );
  }
  return (
    <>
      <div className={id && !home ? "launch compact" : "launch"}>
        <Hero />
        {home && (
          <button
            className="scrollLink cursor-pointer"
            onClick={() =>
              document
                .querySelector(".features")
                ?.scrollIntoView({ block: "start" })
            }
          >
            <ArrowDown size={17} />
            Explore the tools
          </button>
        )}
        {home && id && (
          <a className="jump" href="#workspace">
            Resume workspace →
          </a>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void (info ? save(false) : resolve());
          }}
        >
          <fieldset
            disabled={!!busy}
            className="flex flex-wrap gap-2 disabled:opacity-70"
          >
            <input
              required
              type="url"
              aria-label="GitHub repository URL"
              placeholder="https://github.com/owner/repository"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setInfo(undefined);
                setMessage("");
              }}
              className={field + " flex-auto w-64"}
            />
            {!info ? (
              <Button>Find branches</Button>
            ) : (
              <>
                <div className="w-full break-all text-sm">{info.fullName}</div>
                <select
                  aria-label="Branch"
                  className={field}
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                >
                  {info.branches.map((b) => (
                    <option key={b}>{b}</option>
                  ))}
                </select>
                {info.more && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => resolve(page + 1)}
                  >
                    More branches
                  </Button>
                )}
                <Button>Import branch</Button>
              </>
            )}
          </fieldset>
        </form>
        <p role="status" className="my-3 text-violet-200 text-sm">
          {busy || message || list.error?.message || detail.error?.message}
        </p>
      </div>
      {(home || !id) && !list.isLoading && <Features />}
      {id && (
        <>
          <div className="workHeading">
            <div>
              <div className="eyebrow">WORKSPACE</div>
              <h2>
                {detail.data?.fullName.split("/").pop() ||
                  "Opening repository…"}
              </h2>
            </div>
            <span>
              {detail.data?.files.length} files ·{" "}
              {detail.data?.commitSha.slice(0, 8)}
            </span>
          </div>
          <section className="work">
            <div className="flex gap-3 items-center flex-wrap p-4 border-b border-white/10">
              <GitBranch size={18} />
              <select
                aria-label="Saved repository"
                className={field + " flex-1"}
                value={id}
                disabled={!!busy}
                onChange={(e) => {
                  choose(e.target.value);
                  setMessage("");
                }}
              >
                {list.data?.map((r) => (
                  <option key={r._id} value={r._id}>
                    {r.fullName} · {r.branch}
                  </option>
                ))}
              </select>
              <Button
                variant="outline"
                disabled={!!busy}
                onClick={() => save(true)}
              >
                <RefreshCw size={15} />
                Sync
              </Button>
            </div>
            {detail.data && (
              <>
                <div className="tools">
                  <ChatPanel
                    key={"chat-" + owner + detail.data.snapshotId}
                    owner={owner}
                    repo={detail.data}
                  />
                  <SearchPanel
                    key={detail.data.snapshotId}
                    repo={detail.data}
                    refresh={detail.refetch}
                  />
                  <Studio
                    key={"studio-" + detail.data.snapshotId}
                    repo={detail.data}
                  />
                  <AnalysisPanel
                    owner={owner}
                    key={"analysis-" + detail.data.snapshotId}
                    repo={detail.data}
                  />
                </div>
              </>
            )}
            {detail.data && (
              <Viewer
                key={detail.data.snapshotId}
                repo={detail.data}
                owner={owner}
              />
            )}
            {detail.data && (
              <details className="border-t border-white/10">
                <summary>Local data settings</summary>
                <div className="px-5 pb-5 text-sm">
                  <p className="text-zinc-300 mb-3">
                    Remove all saved branches, conversations, source and indexes
                    for {detail.data.fullName} from this workspace. GitHub is
                    unchanged. Download unsaved drafts first.
                  </p>
                  <Button
                    variant="outline"
                    disabled={!!busy}
                    className="text-rose-300"
                    onClick={() => {
                      const repo = detail.data;
                      if (
                        !repo ||
                        prompt(
                          "Type " +
                            repo.fullName +
                            " to permanently remove all its local data.",
                        ) !== repo.fullName
                      )
                        return;
                      void run(
                        "Removing local data…",
                        async () => {
                          const response = await fetch(
                            "/api/v1/repositories/" + repo._id,
                            {
                              method: "DELETE",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                confirm: repo.fullName,
                                snapshotId: repo.snapshotId,
                              }),
                            },
                          );
                          if (!response.ok)
                            throw Error(
                              (await response.json()).message ||
                                "Could not remove repository.",
                            );
                          location.reload();
                        },
                        true,
                      );
                    }}
                  >
                    Remove local repository
                  </Button>
                  {cleanupError && <p role="alert">{cleanupError}</p>}
                </div>
              </details>
            )}
          </section>
        </>
      )}
    </>
  );
}
