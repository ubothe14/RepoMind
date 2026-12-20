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
  ArrowRight,
  Settings2,
  Check,
  ChevronDown,
  KeyRound,
  Monitor,
  RefreshCw,
  BookOpen,
} from "lucide-react";
import { Button } from "./components/ui/button";
import "./style.css";

const client = new QueryClient();
type Session = {
  database: boolean;
  configured: boolean;
  user: null | { id: string; name: string };
};
function Stack() {
  return (
    <svg className="art" viewBox="0 0 400 310" aria-hidden="true">
      <defs>
        <pattern id="grid" width="64" height="32" patternUnits="userSpaceOnUse">
          <path
            d="M0 16 32 0 64 16 32 32Z"
            stroke="#9980ff"
            strokeOpacity=".2"
            fill="none"
          />
        </pattern>
        <linearGradient id="face" x2="1" y2="1">
          <stop stopColor="#a387ff" />
          <stop offset="1" stopColor="#5121da" />
        </linearGradient>
      </defs>
      <rect width="400" height="310" fill="url(#grid)" />
      {[86, 43, 0].map((dy, i) => (
        <g key={dy} transform={"translate(0 " + dy + ")"}>
          <path
            d="M80 106v12l120 62 120-62v-12"
            fill="#5020be"
            stroke="#a790ff"
          />
          <path
            d="M80 106 200 44 320 106 200 168Z"
            fill={i === 2 ? "url(#face)" : "#28185b"}
            stroke="#b59aff"
            strokeWidth="2"
          />
        </g>
      ))}
      <path
        d="m177 90-33 16 33 16m46-32 33 16-33 16m-11-41-24 50"
        fill="none"
        stroke="white"
        strokeWidth="7"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function Workspace() {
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
      info: "Run npm run dev from the project root. The API listens on 127.0.0.1:4100.",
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
      <header>
        <nav>
          <strong className="flex items-center gap-2 text-xl tracking-tight">
            <Layers className="text-violet-400" size={27} />
            RepoMind
          </strong>
          <span className="ml-auto flex gap-2 items-center text-sm text-zinc-400">
            <Monitor size={16} />
            {data?.user?.name || "Local workspace"}
          </span>
          {data?.user && (
            <Button
              variant="outline"
              onClick={async () => {
                await fetch("/api/v1/auth/logout", { method: "POST" });
                await refetch();
              }}
            >
              Sign out
            </Button>
          )}
        </nav>
      </header>
      <main>
        <h1 className="text-3xl font-semibold tracking-tight mb-6">
          Workspace
        </h1>
        {location.search.includes("auth=failed") && (
          <p role="alert">
            GitHub sign-in failed. Check your credentials and database
            connection.
          </p>
        )}
        <section className="hero">
          <Stack />
          <div className="relative max-w-md">
            <div className="eyebrow">GITHUB IMPORT</div>
            <h2 className="text-4xl font-semibold tracking-tight my-4">
              Explore a repository
            </h2>
            <p className="mb-6 text-zinc-300 leading-7">
              Choose a public GitHub branch to browse its source locally and
              sync changes on demand.
            </p>
            {data?.configured && data.database && !data.user ? (
              <Button asChild>
                <a href="/api/v1/auth/github">
                  Sign in with GitHub <ArrowRight size={17} />
                </a>
              </Button>
            ) : (
              <Button asChild>
                <a href="#import">
                  <Settings2 size={17} />
                  Add repository
                </a>
              </Button>
            )}
          </div>
        </section>
        <div id="import" className="mt-6">
          {data?.database ? (
            <Explorer
              key={data.user?.id || "local"}
              owner={data.user?.id || "local"}
            />
          ) : (
            <p>Connect MongoDB to import repositories.</p>
          )}
        </div>
        <div
          id="setup"
          className="flex justify-between items-center mt-10 mb-4"
        >
          <h2 className="font-semibold text-xl">Service status</h2>
          <Button variant="outline" onClick={() => refetch()}>
            <RefreshCw size={14} className={isFetching ? "animate-spin" : ""} />
            Refresh
          </Button>
        </div>
        <section>
          {rows.map(({ icon: Icon, title, ok, info }) => (
            <details key={title}>
              <summary>
                <Icon size={19} className="text-violet-300" />
                {title}
                <span
                  className={
                    "ml-auto text-xs flex items-center gap-1 " +
                    (ok ? "text-emerald-300" : "text-zinc-400")
                  }
                >
                  {ok ? (
                    <>
                      <Check size={15} />
                      {title === "GitHub OAuth" ? "Configured" : "Connected"}
                    </>
                  ) : !data ? (
                    error ? (
                      "Unavailable"
                    ) : (
                      "Checking…"
                    )
                  ) : (
                    "Setup needed"
                  )}
                </span>
                <ChevronDown size={16} />
              </summary>
              <p className="px-6 pb-5 text-sm text-zinc-400">{info}</p>
            </details>
          ))}
        </section>
        <footer className="flex gap-2 items-center mt-6 text-sm text-zinc-400">
          <BookOpen size={16} />
          See README.md for the full setup guide.
        </footer>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <Workspace />
  </QueryClientProvider>,
);
