# RepoMind

**Explore a public GitHub repository, trace a request through its source, and ask questions with clickable evidence.**

**[▶ Watch the demo on Google Drive · 1 min 21 sec](https://drive.google.com/file/d/1ERBmN-PBFU3zdfAcfNbRX55kgqgRplb7/view?usp=sharing)** · [Subtitles](docs/demo/repomind.srt) · 1080p

[Quick start](#quick-start) · [Demo walkthrough](#demo-walkthrough) · [Architecture](#architecture) · [Tests](#tests) · [AI development experience](#ai-development-experience)

[![Open the RepoMind video demo](docs/images/home.png)](https://drive.google.com/file/d/1ERBmN-PBFU3zdfAcfNbRX55kgqgRplb7/view?usp=sharing)

## Why RepoMind?

A developer joining a project often needs to answer a narrow question like “What happens when I click Sync?” Searching for a word can turn up dozens of unrelated matches. RepoMind connects the file tree, dependency graph, route handlers and source excerpts to **one Git commit** so the developer can check each step.

The core MERN application runs locally with MongoDB. Exploring source, analyzing imports and drawing diagrams require no model, GitHub sign-in or paid API.

## Quick start

Use Git, Node.js 24 LTS and npm 11. Internet access is needed for installation and GitHub imports.

~~~sh
git clone https://github.com/ubothe14/RepoMind.git
cd RepoMind
npm ci
~~~

1. **Start MongoDB.** If MongoDB is already listening on `127.0.0.1:27017`, skip this step. Otherwise run `npm run db` in a dedicated terminal. Allow time and disk space for the first MongoDB binary download. Leave the process running.
2. **Start the application.** In a second terminal in the project root, run `npm run dev`.
3. **Open [RepoMind](http://127.0.0.1:5173)** using the numeric loopback address. The Vite frontend proxies API requests to Express on port 4100.

For a different database, copy [.env.example](.env.example) to `.env` and set `MONGODB_URI`. The default database is `mongodb://127.0.0.1:27017/repomind`. Keep credentials out of version control.

To run the optimized build, stop the development server, leave MongoDB running and run `npm run build` followed by `npm start`. Open [the built application](http://127.0.0.1:4100).

## Demo walkthrough

Try RepoMind on its own source. These screenshots show the public `main` branch at [52b6313](https://github.com/ubothe14/RepoMind/tree/52b6313).

1. Paste `https://github.com/ubothe14/RepoMind`, choose **Find branches**, select **main** and import it.
2. Open `apps/api/src/repositories.ts`. Compare the commit shown in the workspace with the source on GitHub.
3. Choose **Analyze repository**, then **Architecture**. Select the same file to see its importers and dependencies. Switch to **Request flows** to inspect detected routes. Preview Mermaid or export a diagram.
4. Choose **Sync**. With no new commit, the snapshot stays unchanged. After a new commit, inspect the refreshed files and rebuild the semantic index before asking about the new revision.

![Workspace with branch sync, chat, indexing, documentation and analysis controls](docs/images/workspace.png)

![Dependency graph centered on repositories.ts with incoming and outgoing edges](docs/images/graph.png)

## Architecture

~~~mermaid
flowchart LR
  UI[React workspace] -->|REST and SSE| API[Express on Node.js]
  API -->|Octokit| GH[GitHub public API]
  API -->|Mongoose| DB[(MongoDB)]
  API --> TS[Tree-sitter analysis]
  API -->|Optional| AI[Ollama]
  API -->|Optional| V[(ChromaDB)]
~~~

| Layer | Responsibility |
| --- | --- |
| [React frontend](apps/web/src) | TypeScript, Vite, Tailwind CSS and TanStack Query handle navigation, forms and loading states. Monaco displays source. React Flow and Mermaid visualize relationships. |
| [Express API](apps/api/src/app.ts) | Validates requests, selects the workspace owner, handles OAuth sessions and streams chat events. |
| [Repository service](apps/api/src/repositories.ts) | Resolves branches to commits, filters files, reuses unchanged blobs and publishes a new manifest after successful ingestion. |
| [MongoDB](DATABASE.md) | Persists users, login sessions, branch snapshots, source blobs and conversations through Mongoose. |
| [Analysis](apps/api/src/analysis.ts) | Parses source to infer imports, technology choices and request paths without executing repository code. |
| [Retrieval](apps/api/src/rag.ts) | Chunks source, embeds it locally and retrieves matching excerpts from a snapshot-specific Chroma index. |

[Requirements](PRD.md) · [System design](ARCHITECTURE.md) · [HTTP contracts](API.md) · [Storage](DATABASE.md) · [Roadmap](ROADMAP.md)

## Optional local AI

Install [Ollama](https://ollama.com/) and start it with `ollama serve` if it isn't already running. In another terminal, download the models.

~~~sh
ollama pull qwen2.5-coder:3b
ollama pull nomic-embed-text
~~~

**Documentation and review** use the chat model. Choose **Open studio** to draft a README, API reference, onboarding guide, file review, commit summary or pull request summary. Inspect the evidence and edit the Markdown before using it.

**Semantic search and repository chat** also need ChromaDB. Run the following in an activated Python virtual environment from the repository root.

~~~sh
python -m pip install chromadb==1.5.9
chroma run --host 127.0.0.1 --port 8000 --path .data/rag/chroma
~~~

Keep both services running. Choose **Build index**, then **Open chat**. Ask “Where does the API handle repository sync?” Open a citation to check the commit, path and line range. Reopen the conversation to inspect its history. Limited retrieval or a small model can produce incomplete answers. Check generated claims against the source.

## Access and local data

The default workspace is shared by anyone with access to this local installation. The development MongoDB helper stores data under `.data/mongo` without a password. Keep the application, database and model services on a trusted machine.

For individual workspaces, register a [GitHub OAuth app](https://github.com/settings/developers) using the development homepage `http://127.0.0.1:5173` and callback `http://127.0.0.1:5173/api/v1/auth/github/callback`. Use the built site's port for both URLs when running the build.

- Set `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and a random `JWT_SECRET` of at least 32 characters in `.env`. Generate a value locally with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`.
- Set `REPOMIND_REQUIRE_AUTH=true` to prevent startup with incomplete credentials. Restart the server. A fully configured installation requires sign-in for repository operations.
- Removing a semantic index keeps source and chat history. To remove an imported repository, use **Local data** and confirm its full name. This covers **all saved branches** of that repository for the active owner. GitHub is unaffected.

## Tests

~~~sh
npm test
npm run build
npx playwright install chromium
npm run e2e
~~~

The first test run downloads a separate MongoDB binary for disposable databases. Playwright starts the app or reuses a running server. Use a clean local configuration with MongoDB available. Set `TEST_BUILT=1` to run against the built site on port 4174. Set `BROWSER_CHANNEL=msedge` to use installed Edge.

| Additional command | What it checks |
| --- | --- |
| `npx tsx tests/live.ts` | Public GitHub import and sync |
| `npm run test:rag` | Local embeddings, search, reuse and collection cleanup |
| `npm run test:chat` | Answers, abstentions and cited ranges with local models and Chroma |
| `npx tsx tests/drafts-live.ts` | Draft generation using Ollama and public GitHub examples |
| `npx tsx scripts/demo.ts` | Refresh the screenshots after a build using a disposable MongoDB and live GitHub import |

**Local verification** passed 18 Vitest and Supertest cases and 9 Playwright cases in Edge. The chat fixture returned the expected evidence for 10 questions, abstained on 5 missing features and produced no invalid links. These results describe the fixture only. [Review the tests](tests).

## Known limitations

- Public GitHub repositories only. Anonymous requests can hit rate limits. Retry later if GitHub throttles an import. Failed syncs preserve the previous snapshot.
- Imports support JS, JSX, TS, TSX, JSON and Markdown with limits of 2,000 tree entries, 256 KiB per file and 20 MiB of eligible source. Check **Skipped files** for omissions.
- Request flows infer literal Express routes. Computed imports, aliases, runtime dispatch and mounted prefixes can be missed. AI drafts may truncate or omit files.
- The contact page prepares a public GitHub issue for review. It sends no email. Keep sensitive details out of the draft.
- This is a single-process loopback application. Live OAuth, HTTPS deployment, distributed quotas and recovery from interrupted deletion still need verification before public hosting.

## AI development experience

Codex helped implement session revocation, separate sync and deletion feedback, and add regression tests. Verification used temporary MongoDB databases, HTTP assertions and browser journeys.

## Code0 review

[CodeZero (Code0)](https://marketplace.visualstudio.com/items?itemName=frigga.code0) is Frigga’s VS Code extension. The [review guide](docs/CODE0.md) pairs four questions for Code0 with RepoMind’s source and runnable tests. The results below come from independent tests. No Code0 findings have been recorded yet.

| Engineering question | Where to look | Verified outcome |
| --- | --- | --- |
| What happens if a file download fails during sync? | [Sync handler](apps/api/src/repositories.ts) · [Repository tests](tests/repositories.test.ts) | Sync returned `502`. The snapshot ID stayed the same and the previous file still opened. After a successful retry, the stale file request returned `409`. |
| Can a saved citation still open after the branch changes? | [Chat API](apps/api/src/chat.ts) · [Citation tests](tests/chat.test.ts) | The original owner retrieved the exact cited text after the snapshot changed. A different owner received `404` for the same link. |
| Can a saved session cookie still open the workspace after logout? | [Sessions](apps/api/src/security.ts) · [API tests](tests/api.test.ts) | Logout returned `204`. Reusing the original cookie to list repositories returned `401`. |
| Does removing a repository affect another owner’s copy? | [Removal handler](apps/api/src/repositories.ts) · [Cleanup tests](tests/release.test.ts) | A wrong confirmation returned `409`. Correct confirmation returned `204` and removed both local branches and the saved chat. The other owner’s branch remained. |

**Run the review checks** from the project root after `npm ci`. All nine tests passed across these four files.

~~~sh
npm test -- tests/repositories.test.ts tests/chat.test.ts tests/api.test.ts tests/release.test.ts
~~~
