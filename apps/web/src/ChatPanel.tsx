import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MessageSquare, Send, Square } from "lucide-react";
import { Button } from "./components/ui/button";

const SourceView = lazy(() => import("./SourceView"));
type Repo = {
  _id: string;
  snapshotId: string;
  commitSha: string;
  vectorIndex?: { snapshotId: string };
};
type Thread = {
  _id: string;
  title: string;
  commitSha: string;
  snapshotId: string;
};
type Citation = {
  label: string;
  path: string;
  startLine: number;
  endLine: number;
};
type Turn = {
  conversationId: string;
  requestId: string;
  question: string;
  answer: string;
  citations: Citation[];
  status: string;
  fullName: string;
  commitSha: string;
};
async function read<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw Error("Could not load saved data. Refresh and retry.");
  return res.json();
}
function Evidence({
  base,
  turn,
  c,
}: {
  base: string;
  turn: Turn;
  c: Citation;
}) {
  const [show, set] = useState(false);
  const path =
    base +
    "/" +
    turn.conversationId +
    "/" +
    turn.requestId +
    "/source/" +
    encodeURIComponent(c.label);
  const source = useQuery({
    queryKey: ["citation", path],
    queryFn: () => read<{ text: string }>(path),
    enabled: show,
    retry: false,
  });
  return (
    <div className="mt-2 text-sm">
      <button
        type="button"
        className="cursor-pointer text-violet-300 hover:underline break-all"
        aria-expanded={show}
        onClick={() => set(!show)}
      >
        {c.label} {c.path}:{c.startLine}–{c.endLine}
      </button>
      {show && (
        <div className="mt-2">
          <a
            className="inline-block mb-2 underline text-zinc-300"
            href={
              "https://github.com/" +
              turn.fullName +
              "/blob/" +
              turn.commitSha +
              "/" +
              c.path.split("/").map(encodeURIComponent).join("/") +
              "#L" +
              c.startLine +
              "-L" +
              c.endLine
            }
            target="_blank"
            rel="noreferrer"
          >
            View {turn.commitSha.slice(0, 8)} on GitHub
          </a>
          {source.data ? (
            <Suspense fallback="Loading editor…">
              <SourceView {...c} text={source.data.text} />
            </Suspense>
          ) : (
            source.error?.message || "Opening source…"
          )}
        </div>
      )}
    </div>
  );
}
export function ChatPanel({ repo, owner }: { repo: Repo; owner: string }) {
  const [expanded, setExpanded] = useState(false);
  const [id, select] = useState("");
  const [input, setInput] = useState("");
  const [pending, setPending] = useState("");
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const base = "/api/v1/repositories/" + repo._id + "/chats";
  const threads = useQuery({
    queryKey: ["chats", owner, base],
    queryFn: () => read<Thread[]>(base),
    enabled: expanded,
    retry: false,
  });
  const turns = useQuery({
    queryKey: ["turns", owner, base, id],
    queryFn: () => read<Turn[]>(base + "/" + id),
    enabled: expanded && !!id,
    retry: false,
  });
  const thread = threads.data?.find((t) => t._id === id);
  const outdated = thread && thread.snapshotId !== repo.snapshotId;
  const ready = repo.snapshotId === repo.vectorIndex?.snapshotId;
  const busy = !!pending;
  function switchThread(value: string) {
    select(value);
    setNotice("");
    setInput("");
  }
  async function send() {
    if (controller.current || !input.trim()) return;
    const abort = new AbortController();
    controller.current = abort;
    const question = input.trim(),
      requestId = crypto.randomUUID();
    let conversationId = id;
    setInput("");
    setPending(question);
    setDraft("");
    setNotice("");
    try {
      const response = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          requestId,
          snapshotId: repo.snapshotId,
          conversationId: id || undefined,
        }),
        signal: abort.signal,
      });
      if (!response.ok)
        throw Error((await response.json()).message || "Chat unavailable.");
      if (!response.body) throw Error("No stream received.");
      const reader = response.body.getReader(),
        decoder = new TextDecoder();
      let buffer = "",
        finished = false;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split("\n\n");
        buffer = frames.pop()!;
        for (const frame of frames) {
          const [event, line] = frame.split("\n");
          const data = JSON.parse(line.slice(6));
          if (event === "event: start") conversationId = data.conversationId;
          if (event === "event: delta") setDraft((old) => old + data.text);
          if (event === "event: error") throw Error(data.message);
          if (event === "event: done") {
            conversationId = data.conversationId;
            finished = true;
            setDraft("");
          }
        }
      }
      if (!finished) throw Error("Response interrupted. Retry your question.");
    } catch (e) {
      setInput(question);
      setNotice(
        abort.signal.aborted
          ? "Generation stopped."
          : e instanceof Error
            ? e.message
            : "Chat unavailable.",
      );
    } finally {
      setDraft("");
      await threads.refetch();
      if (conversationId === id && id) await turns.refetch();
      if (conversationId) select(conversationId);
      controller.current = null;
      setPending("");
    }
  }
  return (
    <div className="border-t border-white/10 p-4 bg-gradient-to-r from-violet-500/10 to-transparent">
      <div className="flex items-center gap-2">
        <MessageSquare size={18} className="text-violet-300" />
        <h3 className="font-semibold mr-auto">Repository chat</h3>
        <Button
          aria-expanded={expanded}
          variant={expanded ? "outline" : "default"}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Hide chat" : "Open chat"}
        </Button>
      </div>
      {expanded && (
        <div className="mt-4">
          <div className="flex gap-2">
            <select
              aria-label="Conversation history"
              disabled={busy}
              className="min-w-0 flex-1 rounded-lg bg-[#11111c] border border-white/15 px-3 text-sm"
              value={id}
              onChange={(e) => switchThread(e.target.value)}
            >
              <option value="">
                New conversation · {repo.commitSha.slice(0, 8)}
              </option>
              {threads.data?.map((t) => (
                <option key={t._id} value={t._id}>
                  {t.title.slice(0, 65)} · {t.commitSha.slice(0, 8)}
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => switchThread("")}
            >
              New chat
            </Button>
          </div>
          {turns.data?.map((t) => (
            <article key={t.requestId} className="my-4 break-words text-sm">
              <div className="ml-auto w-fit max-w-[90%] bg-violet-600/30 rounded-xl p-3 whitespace-pre-wrap">
                {t.question}
              </div>
              <p className="mt-3 whitespace-pre-wrap leading-6">
                {t.answer || "Response interrupted. Retry with a new message."}
              </p>
              {t.citations.map((c) => (
                <Evidence key={c.label} base={base} turn={t} c={c} />
              ))}
            </article>
          ))}
          {busy && (
            <div className="my-3 text-sm break-words">
              <p>{pending}</p>
              <p className="mt-2 text-violet-200 whitespace-pre-wrap">
                {draft ? "Draft · " + draft : "Checking source…"}
              </p>
            </div>
          )}
          <p role="status" className="text-amber-200 text-sm my-3">
            {notice ||
              threads.error?.message ||
              turns.error?.message ||
              (outdated
                ? "Earlier revision. Start a new chat to ask about the latest commit."
                : !ready
                  ? "Build the index below to ask questions."
                  : "")}
          </p>
          {ready && !outdated && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <input
                aria-label="Ask about this repository"
                placeholder="How does authentication work?"
                required
                maxLength={1000}
                disabled={busy}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                className="bg-black/25 border border-white/15 rounded-lg px-3 min-w-0 flex-1 text-sm"
              />
              {busy ? (
                <Button
                  type="button"
                  onClick={() => controller.current?.abort()}
                >
                  <Square size={14} />
                  Stop
                </Button>
              ) : (
                <Button disabled={!input.trim()}>
                  <Send size={15} />
                  Ask
                </Button>
              )}
            </form>
          )}
        </div>
      )}
    </div>
  );
}
