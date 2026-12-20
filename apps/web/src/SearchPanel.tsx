import { useState } from "react";
import { Button } from "./components/ui/button";
type Match = {
  path: string;
  text: string;
  startLine: number;
  endLine: number;
  id: string;
};
type Repo = {
  _id: string;
  snapshotId: string;
  fullName: string;
  commitSha: string;
  vectorIndex?: { snapshotId: string; count: number };
};
export function SearchPanel({
  repo,
  refresh,
}: {
  repo: Repo;
  refresh: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState("");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [matches, setMatches] = useState<Match[]>([]);
  const ready = repo.vectorIndex?.snapshotId === repo.snapshotId;
  async function request(action: "index" | "search" | "delete") {
    setBusy(action);
    setMatches([]);
    setNotice("");
    try {
      const response = await fetch(
        "/api/v1/repositories/" +
          repo._id +
          "/" +
          (action === "search" ? "search" : "index"),
        {
          method: action === "delete" ? "DELETE" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            snapshotId: repo.snapshotId,
            query: action === "search" ? query : undefined,
          }),
        },
      );
      if (response.status === 204) {
        setNotice("Index removed. Source files are unchanged.");
        await refresh();
        return;
      }
      const data = await response.json();
      if (!response.ok) throw Error(data.message || "Request failed.");
      if (data.snapshotId !== repo.snapshotId)
        throw Error("Snapshot changed. Refresh and retry.");
      if (action === "index") {
        setNotice(
          data.count +
            " chunks indexed · " +
            data.reused +
            " embeddings reused." +
            (data.cleanupPending ? " Previous collection cleanup failed." : ""),
        );
        await refresh();
      } else {
        setMatches(data.matches);
        setNotice(data.matches.length + " matching excerpts");
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Request failed.");
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="p-4 border-t border-white/10">
      <fieldset
        disabled={!!busy}
        className="flex items-center flex-wrap gap-3 disabled:opacity-70"
      >
        <h3 className="font-semibold mr-auto">Semantic search</h3>
        {ready && (
          <span className="text-sm text-emerald-300">
            {repo.vectorIndex?.count} chunks
          </span>
        )}
        <Button variant="outline" onClick={() => request("index")}>
          {ready ? "Rebuild index" : "Build index"}
        </Button>
        {repo.vectorIndex && (
          <Button
            variant="outline"
            onClick={() => {
              if (confirm("Delete local search vectors for this branch?"))
                void request("delete");
            }}
          >
            Remove index
          </Button>
        )}
      </fieldset>
      {ready ? (
        <form
          className="flex gap-2 mt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void request("search");
          }}
        >
          <input
            className="min-w-0 grow rounded-lg border border-white/15 px-3 bg-black/20"
            aria-label="Search code"
            placeholder="Where are sessions verified?"
            required
            maxLength={1000}
            value={query}
            disabled={!!busy}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Button disabled={!!busy}>Search</Button>
        </form>
      ) : (
        <p className="text-sm mt-2 text-zinc-400">
          Index this snapshot locally with Ollama and ChromaDB.
        </p>
      )}
      <p role="status" className="text-violet-200 text-sm mt-2">
        {busy === "index"
          ? "Building local index…"
          : busy
            ? "Working…"
            : notice}
      </p>
      {matches.map((m) => (
        <article className="mt-3 p-3 rounded-lg bg-black/20" key={m.id}>
          <a
            className="text-sm break-all text-violet-300 hover:underline"
            target="_blank"
            rel="noreferrer"
            href={
              "https://github.com/" +
              repo.fullName +
              "/blob/" +
              repo.commitSha +
              "/" +
              m.path.split("/").map(encodeURIComponent).join("/") +
              "#L" +
              m.startLine +
              "-L" +
              m.endLine
            }
          >
            {m.path}:{m.startLine}–{m.endLine}
          </a>
          <pre className="overflow-auto text-xs mt-2 max-h-48">{m.text}</pre>
        </article>
      ))}
    </div>
  );
}
