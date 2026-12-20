import { useState } from "react";
import {
  BookOpen,
  CodeXml,
  GraduationCap,
  ScanSearch,
  GitCommitHorizontal,
  GitPullRequest,
  FilePenLine,
  Download,
  Copy,
  LoaderCircle,
} from "lucide-react";
import { Button } from "./components/ui/button";
const options = [
  ["readme", "README", BookOpen],
  ["api", "API reference", CodeXml],
  ["onboarding", "Onboarding", GraduationCap],
  ["review", "Code review", ScanSearch],
  ["commit", "Commit summary", GitCommitHorizontal],
  ["pr", "Pull request", GitPullRequest],
] as const;
type Output = {
  markdown: string;
  partial: boolean;
  references: { label: string; url: string }[];
  revision: string;
};
export function Studio({
  repo,
}: {
  repo: { _id: string; snapshotId: string; files: { path: string }[] };
}) {
  const [open, toggle] = useState(false);
  const [kind, set] = useState<string>("readme");
  const [file, choose] = useState(repo.files[0]?.path || "");
  const [pr, number] = useState("");
  const [busy, wait] = useState(false);
  const [notice, say] = useState("");
  const [drafts, save] = useState<Record<string, Output>>({});
  const key =
    kind === "review" ? kind + file : kind === "pr" ? kind + pr : kind;
  const result = drafts[key];
  async function generate() {
    if (result && !confirm("Replace the current draft and your edits?")) return;
    wait(true);
    say("");
    try {
      const response = await fetch(
        "/api/v1/repositories/" + repo._id + "/drafts",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            snapshotId: repo.snapshotId,
            kind,
            value: kind === "pr" ? Number(pr) : file,
          }),
        },
      );
      const data = await response.json();
      if (!response.ok)
        throw Error(data.message || "Could not generate draft.");
      save({ ...drafts, [key]: data });
    } catch (e) {
      say(e instanceof Error ? e.message : "Retry generation.");
    } finally {
      wait(false);
    }
  }
  return (
    <div className="studio border-t border-white/10 p-4">
      <div className="flex items-center gap-2 flex-wrap">
        <FilePenLine size={18} className="text-violet-300" />
        <h3 className="font-semibold mr-auto">Documentation & review</h3>
        <Button
          variant="outline"
          aria-expanded={open}
          onClick={() => toggle(!open)}
        >
          {open ? "Close studio" : "Open studio"}
        </Button>
      </div>
      {open && (
        <div className="mt-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void generate();
            }}
          >
            <fieldset disabled={busy}>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {options.map(([id, title, Icon]) => (
                  <button
                    type="button"
                    key={id}
                    aria-pressed={kind === id}
                    onClick={() => {
                      set(id);
                      say("");
                    }}
                    className="rounded-xl border border-white/10 bg-white/3 p-3 text-left text-sm cursor-pointer hover:border-violet-300 aria-pressed:border-violet-400 aria-pressed:bg-violet-500/15"
                  >
                    <Icon size={19} className="mb-3 text-violet-300" />
                    {title}
                  </button>
                ))}
              </div>
              <div className="flex gap-3 items-center flex-wrap mt-4">
                {kind === "review" ? (
                  <select
                    className="control"
                    aria-label="File to review"
                    required
                    value={file}
                    onChange={(e) => choose(e.target.value)}
                  >
                    {repo.files.map((f) => (
                      <option key={f.path}>{f.path}</option>
                    ))}
                  </select>
                ) : kind === "pr" ? (
                  <input
                    className="control"
                    aria-label="Pull request number"
                    type="number"
                    required
                    min={1}
                    placeholder="GitHub pull request number"
                    value={pr}
                    onChange={(e) => number(e.target.value)}
                  />
                ) : (
                  <span className="text-sm text-zinc-400 grow">
                    Use the saved commit as evidence.
                  </span>
                )}
                <Button>
                  {busy ? (
                    <>
                      <LoaderCircle className="animate-spin" size={16} />
                      Writing locally…
                    </>
                  ) : result ? (
                    "Regenerate"
                  ) : (
                    "Generate draft"
                  )}
                </Button>
              </div>
            </fieldset>
          </form>
          <p className="text-amber-200 text-sm my-2" role="status">
            {notice}
          </p>
          {result && (
            <>
              <p className="text-sm text-zinc-300 mb-3">
                {result.partial ? "Partial coverage. " : ""}Check claims and
                references before publishing. Download edits before switching
                snapshots.
              </p>
              <textarea
                aria-label="Markdown draft"
                className="w-full rounded-xl bg-black/30 p-4 font-mono text-sm leading-relaxed border border-white/15"
                rows={16}
                value={result.markdown}
                onChange={(e) =>
                  save({
                    ...drafts,
                    [key]: { ...result, markdown: e.target.value },
                  })
                }
              />
              <div className="flex gap-2 flex-wrap mt-3">
                <Button asChild>
                  <a
                    download={
                      (kind === "readme" ? "README" : kind) +
                      "-" +
                      result.revision.slice(0, 8) +
                      ".md"
                    }
                    href={
                      "data:text/markdown;charset=utf-8," +
                      encodeURIComponent(result.markdown)
                    }
                  >
                    <Download size={16} />
                    Download Markdown
                  </a>
                </Button>
                <Button
                  variant="outline"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(result.markdown);
                      say("Copied to clipboard.");
                    } catch {
                      say("Select the draft and copy it manually.");
                    }
                  }}
                >
                  <Copy size={16} />
                  Copy
                </Button>
              </div>
              <details>
                <summary>Evidence ({result.references.length})</summary>
                {result.references.map((r, i) => (
                  <a
                    className="block text-sm text-violet-300 break-all p-2 hover:underline"
                    key={i}
                    target="_blank"
                    rel="noreferrer"
                    href={r.url}
                  >
                    {i + 1}. {r.label}
                  </a>
                ))}
              </details>
            </>
          )}
        </div>
      )}
    </div>
  );
}
