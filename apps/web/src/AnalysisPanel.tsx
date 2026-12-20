import { lazy, Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ScanSearch, ExternalLink } from "lucide-react";
import { Button } from "./components/ui/button";
import type { Analysis } from "../../api/src/analysis";

const Architecture = lazy(() => import("./Architecture"));
type Props = {
  owner: string;
  repo: {
    _id: string;
    fullName: string;
    snapshotId: string;
    commitSha: string;
  };
};
export function AnalysisPanel({ owner, repo }: Props) {
  const [architecture, setArchitecture] = useState(false);
  const [expanded, toggle] = useState(false);
  const [section, select] = useState<
    "technologies" | "edges" | "symbols" | "statuses"
  >("technologies");
  const [filter, search] = useState("");
  const [limit, show] = useState(50);
  const { data, error, isFetching, refetch } = useQuery<Analysis>({
    queryKey: ["analysis", owner, repo._id, repo.snapshotId],
    enabled: expanded || architecture,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const response = await fetch(
        "/api/v1/repositories/" +
          repo._id +
          "/analysis?snapshotId=" +
          encodeURIComponent(repo.snapshotId),
      );
      const payload = await response.json();
      if (
        !response.ok ||
        payload.snapshotId !== repo.snapshotId ||
        payload.commitSha !== repo.commitSha
      )
        throw Error(
          payload.message || "Snapshot changed. Refresh the workspace.",
        );
      return payload;
    },
  });
  const tabs = {
    technologies: "Stack evidence",
    edges: "Dependencies",
    symbols: "Symbols",
    statuses: "Files",
  };
  const matches =
    data?.[section].filter((row) =>
      Object.values(row).join(" ").toLowerCase().includes(filter.toLowerCase()),
    ) || [];
  const total = data?.statuses.length || 1;
  return (
    <div className="border-y border-white/10 px-4 py-3 bg-[#181825]">
      <div className="flex items-center flex-wrap gap-2">
        <h3 className="flex items-center gap-2 font-semibold mr-auto">
          <ScanSearch size={19} className="text-violet-300" />
          Code analysis
        </h3>
        <Button
          variant="outline"
          aria-expanded={architecture}
          onClick={() => setArchitecture(!architecture)}
        >
          {architecture ? "Hide architecture" : "Architecture"}
        </Button>
        <Button
          variant="outline"
          aria-expanded={expanded}
          onClick={() => toggle(!expanded)}
        >
          {expanded
            ? "Hide analysis"
            : data
              ? "Show analysis"
              : "Analyze repository"}
        </Button>
      </div>
      {architecture &&
        (data ? (
          <Suspense fallback="Loading graph…">
            <Architecture data={data} repo={repo} />
          </Suspense>
        ) : error ? (
          <Button onClick={() => refetch()}>Retry architecture</Button>
        ) : (
          <p role="status">Analyzing dependencies…</p>
        ))}
      {expanded && (
        <div className="mt-4">
          {isFetching && <p role="status">Parsing local files…</p>}
          {error && (
            <p role="alert">
              {error.message} <Button onClick={() => refetch()}>Retry</Button>
            </p>
          )}
          {data && (
            <>
              <div className="flex flex-wrap gap-4 text-sm text-zinc-300">
                {Object.entries(data.languages)
                  .sort((a, b) => b[1] - a[1])
                  .map(([label, count]) => (
                    <div key={label} className="min-w-28 grow">
                      <span>
                        {label} · {count}
                      </span>
                      <div className="mt-2 h-1 rounded bg-white/10">
                        <div
                          className="h-full bg-violet-400 rounded"
                          style={{ width: (count / total) * 100 + "%" }}
                        />
                      </div>
                    </div>
                  ))}
              </div>
              <p className="my-4 text-sm text-zinc-400">
                {data.statuses.length} files ·{" "}
                {data.edges.filter((e) => e.kind === "internal").length}{" "}
                internal imports ·{" "}
                {data.edges.filter((e) => e.kind === "unresolved").length}{" "}
                unresolved ·{" "}
                {
                  data.statuses.filter(
                    (s) =>
                      s.status.includes("error") || s.status.includes("failed"),
                  ).length
                }{" "}
                files with errors
              </p>
              <div className="flex gap-2 flex-wrap mb-3">
                {(Object.keys(tabs) as (keyof typeof tabs)[]).map((key) => (
                  <Button
                    key={key}
                    variant={key === section ? "default" : "outline"}
                    aria-pressed={section === key}
                    onClick={() => {
                      select(key);
                      search("");
                      show(50);
                    }}
                  >
                    {tabs[key]} ({data[key].length})
                  </Button>
                ))}
              </div>
              <input
                className="w-full bg-black/20 border border-white/15 px-3 py-2 rounded-lg text-sm"
                aria-label="Filter analysis"
                placeholder="Filter by name, path or kind…"
                value={filter}
                onChange={(e) => {
                  search(e.target.value);
                  show(50);
                }}
              />
              <div className="max-h-80 overflow-auto my-2 text-sm">
                {!matches.length && (
                  <p className="py-3 text-zinc-400">No matching results.</p>
                )}
                {matches.slice(0, limit).map((row, i) => (
                  <div
                    key={i}
                    className="flex justify-between items-center gap-2 flex-wrap py-2 border-b border-white/5 break-all"
                  >
                    {"status" in row ? (
                      <>
                        <span>{row.path}</span>
                        <span className="text-zinc-400">{row.status}</span>
                      </>
                    ) : (
                      <>
                        <div>
                          {row.name}{" "}
                          {"target" in row && !!row.target && (
                            <>→ {String(row.target)}</>
                          )}{" "}
                          <span className="ml-2 text-xs text-zinc-400">
                            {row.kind}
                          </span>
                        </div>
                        <a
                          href={
                            "https://github.com/" +
                            repo.fullName +
                            "/blob/" +
                            repo.commitSha +
                            "/" +
                            row.path
                              .split("/")
                              .map(encodeURIComponent)
                              .join("/") +
                            "#L" +
                            row.startLine +
                            "-L" +
                            row.endLine
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-violet-300 hover:underline"
                        >
                          {row.path}:{row.startLine}
                          {row.endLine !== row.startLine && "–" + row.endLine}
                          <ExternalLink size={12} />
                        </a>
                      </>
                    )}
                  </div>
                ))}
                {matches.length > limit && (
                  <Button variant="outline" onClick={() => show(limit + 50)}>
                    Show more
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
