import { Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { Hero } from "./Hero";
import { Explorer } from "./Explorer";
import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import {
  Layers,
  Database,
  Server,
  Check,
  ChevronDown,
  KeyRound,
  RefreshCw,
  ArrowUpRight,
  BookOpen,
  MessagesSquare,
  Workflow,
  FilePenLine,
  ArrowRight,
  GitBranch,
  CodeXml,
  Boxes,
  Terminal,
  ShieldCheck,
  Menu,
  X,
} from "lucide-react";
import { Button } from "./components/ui/button";
import "./style.css";
const client = new QueryClient();
const github = "https://github.com/ubothe14/RepoMind";
const pages = {
  home: "Home",
  workspace: "Workspace",
  guide: "Documentation",
  contact: "Contact us",
  privacy: "Privacy",
};
type Page = keyof typeof pages;
type Session = {
  database: boolean;
  configured: boolean;
  user: null | { id: string; name: string };
};
function Brand() {
  return (
    <a href="#home" className="brand">
      <span>
        <Layers size={22} />
      </span>
      RepoMind
    </a>
  );
}
function Contact() {
  const [subject, title] = useState("");
  const [body, write] = useState("");
  return (
    <div className="reading">
      <div className="eyebrow">SUPPORT</div>
      <h1>Contact us</h1>
      <p>
        Report a bug, suggest a feature or ask a question. Your draft stays here
        until you open GitHub.
      </p>
      <form
        className="paper"
        onSubmit={(e) => {
          e.preventDefault();
          window.open(
            github +
              "/issues/new?" +
              new URLSearchParams({ title: subject, body }),
            "_blank",
            "noopener,noreferrer",
          );
        }}
      >
        <label>
          Subject
          <input
            required
            maxLength={100}
            value={subject}
            onChange={(e) => title(e.target.value)}
            placeholder="What can we help with?"
          />
        </label>
        <label>
          Message
          <textarea
            required
            maxLength={1200}
            rows={6}
            value={body}
            onChange={(e) => write(e.target.value)}
            placeholder="Describe the issue and what you expected."
          />
        </label>
        <p>
          GitHub issues are public. Leave out secrets, personal details and
          proprietary code. Review your draft on GitHub before submitting.
        </p>
        <Button disabled={!subject.trim() || !body.trim()}>
          Continue to GitHub <ArrowUpRight size={16} />
        </Button>
      </form>
    </div>
  );
}
const guides = [
  [
    "Connect a repository",
    "Paste a public GitHub URL in the workspace. Select Find branches, pick a branch and import it. Use Sync for new commits.",
  ],
  [
    "Understand the code",
    "Select Architecture to follow imports and inferred HTTP calls. Open Code analysis to inspect languages, packages and symbols. Select a file in the explorer to read it.",
  ],
  [
    "Ask a question",
    "Start Ollama and ChromaDB, then build the semantic index. Open chat and ask about a function. Select a citation to see the highlighted source at its original commit.",
  ],
  [
    "Write and review",
    "Open studio and choose a draft. Select a file for review or enter a pull request number. Check the linked evidence, edit the Markdown and download it before leaving.",
  ],
];
function Reading({ privacy }: { privacy: boolean }) {
  return (
    <div className="reading">
      <div className="eyebrow">
        {privacy ? "DATA & STORAGE" : "QUICK START"}
      </div>
      <h1>{privacy ? "Privacy" : "Documentation"}</h1>
      {(privacy
        ? [
            [
              "On this computer",
              "MongoDB stores repository snapshots and conversations. ChromaDB stores vectors. The signed-out workspace is shared on this installation. Use a trusted device.",
            ],
            [
              "External requests",
              "Imports and change summaries fetch public GitHub data. Optional sign-in contacts GitHub. Ollama processes prompts locally. Opening an issue draft transfers its contents to GitHub.",
            ],
            [
              "Retention",
              "Removing an index leaves saved source and chats on disk. Use Local data settings to remove the repository and all its saved branches. Drafts live in the current tab. Download your work before changing branches.",
            ],
          ]
        : guides
      ).map(([heading, copy], i) => (
        <article className="paper" key={heading}>
          <small>0{i + 1}</small>
          <h2>{heading}</h2>
          <p>{copy}</p>
        </article>
      ))}
      <Button asChild>
        <a href="#workspace">
          Go to workspace <ArrowRight size={16} />
        </a>
      </Button>{" "}
      <a className="ml-3 text-violet-300" href={github + "#readme"}>
        Setup guide ↗
      </a>
    </div>
  );
}
function Site() {
  const [still, setStill] = useState(
    () => localStorage.getItem("repomind-still") === "true",
  );
  useEffect(() => {
    document.documentElement.toggleAttribute("data-still", still);
    localStorage.setItem("repomind-still", String(still));
  }, [still]);
  const [logoutError, setLogoutError] = useState(false);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") show(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  const [hash, setHash] = useState(location.hash.slice(1));
  const [menu, show] = useState(false);
  const page: Page = Object.hasOwn(pages, hash) ? (hash as Page) : "home";
  useEffect(() => {
    const update = () => {
      show(false);
      if (location.hash === "#main") {
        document.querySelector("main")?.focus();
        return;
      }
      setHash(location.hash.slice(1));
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  useEffect(() => {
    document.title = pages[page] + " · RepoMind";
  }, [page]);

  const { data, error, refetch, isFetching } = useQuery<Session>({
    queryKey: ["session"],
    queryFn: async () => {
      const res = await fetch("/api/v1/session");
      if (!res.ok) throw Error();
      return res.json();
    },
    retry: 1,
    refetchInterval: 15000,
  });
  const rows = [
    {
      icon: Server,
      title: "Local API",
      ok: !!data,
      info: "Run npm run dev for development or npm start after building. Use the numeric loopback address.",
    },
    {
      icon: Database,
      title: "MongoDB",
      ok: data?.database,
      info: "Start MongoDB on port 27017 or set MONGODB_URI in .env and restart the API. The server retries every 30 seconds.",
    },
    {
      icon: KeyRound,
      title: "GitHub OAuth",
      ok: data?.configured,
      info: "Copy .env.example to .env and set the GitHub client ID, client secret and a random JWT secret. See README.md for callback settings. Restart the API after changes.",
    },
  ];
  return (
    <>
      <a href="#main" className="skip">
        Skip to content
      </a>
      <header>
        <nav>
          <Brand />
          <div className={"links " + (menu ? "visible" : "")}>
            {(["home", "workspace", "guide", "contact"] as Page[]).map((k) => (
              <a
                key={k}
                href={"#" + k}
                onClick={() => show(false)}
                aria-current={page === k ? "page" : undefined}
              >
                {pages[k]}
              </a>
            ))}
          </div>
          <div className="actions">
            <button
              className="motion"
              aria-label={still ? "Resume motion" : "Pause motion"}
              onClick={() => setStill(!still)}
            >
              {still ? <Play size={15} /> : <Pause size={15} />}
            </button>
            {data?.user ? (
              <Button
                variant="outline"
                onClick={async () => {
                  const result = await fetch("/api/v1/auth/logout", {
                    method: "POST",
                  }).catch(() => null);
                  if (!result?.ok) {
                    setLogoutError(true);
                    return;
                  }
                  setLogoutError(false);
                  client.clear();
                  await refetch();
                }}
              >
                Sign out
              </Button>
            ) : data?.configured && data.database ? (
              <Button asChild>
                <a href="/api/v1/auth/github">Sign in with GitHub</a>
              </Button>
            ) : (
              <a className="git" href={github} target="_blank" rel="noreferrer">
                GitHub <ArrowUpRight size={16} />
              </a>
            )}
            <button
              className="hamburger"
              aria-label="Navigation menu"
              aria-expanded={menu}
              onClick={() => show(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </nav>
      </header>
      <main data-page={page} id="main" tabIndex={-1}>
        {logoutError && (
          <p role="alert">Sign out failed. Reconnect and retry.</p>
        )}
        <div hidden={page !== "workspace" && page !== "home"}>
          {location.search.includes("auth=failed") && (
            <p role="alert">
              GitHub sign-in failed. Check the local OAuth settings.
            </p>
          )}
          {data?.configured && !data.user ? (
            <div className="launch">
              <Hero />
              <Button asChild>
                <a href="/api/v1/auth/github">Connect GitHub account</a>
              </Button>
            </div>
          ) : data?.database ? (
            <Explorer
              home={page !== "workspace"}
              key={data.user?.id || "local"}
              owner={data.user?.id || "local"}
            />
          ) : (
            <div className="launch">
              <Hero />
              <p role="status">
                {data
                  ? "Start MongoDB to import repositories."
                  : error
                    ? "Start the local API to connect."
                    : "Connecting to the workspace…"}
              </p>
            </div>
          )}
          <div className="statusHead">
            <h2>Service status</h2>
            <Button variant="outline" onClick={() => refetch()}>
              <RefreshCw
                size={14}
                className={isFetching ? "animate-spin" : ""}
              />
              Refresh
            </Button>
          </div>
          <section className="services">
            {rows.map(({ icon: Icon, title, ok, info }) => (
              <details key={title}>
                <summary>
                  <Icon size={18} />
                  {title}
                  <span className={ok ? "online" : ""}>
                    {ok
                      ? title === "GitHub OAuth"
                        ? "Configured"
                        : "Connected"
                      : !data
                        ? error
                          ? "Unavailable"
                          : "Checking…"
                        : title === "GitHub OAuth"
                          ? "Optional"
                          : "Offline"}
                  </span>
                  <ChevronDown size={14} />
                </summary>
                <p>{info}</p>
              </details>
            ))}
          </section>
        </div>
        {page === "contact" ? (
          <Contact />
        ) : page !== "workspace" && page !== "home" ? (
          <Reading privacy={page === "privacy"} />
        ) : null}
      </main>
      <footer>
        <div>
          <Brand />
          <p>Local code intelligence for developers.</p>
        </div>
        <div>
          <strong>Product</strong>
          <a href="#workspace">Workspace</a>
          <a href="#guide">Documentation</a>
        </div>
        <div>
          <strong>Support</strong>
          <a href="#contact">Contact us</a>
          <a href="#privacy">Privacy</a>
        </div>
        <div>
          <strong>Community</strong>
          <a href={github}>GitHub ↗</a>
          <a href={github + "/issues"}>Issues ↗</a>
        </div>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <Site />
  </QueryClientProvider>,
);
