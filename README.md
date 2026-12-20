# RepoMind

Local development foundation for a repository intelligence workspace. The dashboard reports API, MongoDB and GitHub sign-in readiness. Import public GitHub branches and explore pinned source snapshots.

## Run locally

Use Node.js 22.12+ and npm. Run npm ci from the project root. Start npm run db in one terminal and npm run dev in another. Open http://127.0.0.1:5173 using the numeric host. Stop both with Ctrl+C.

The optional development database downloads MongoDB on first use (about 600 MB on Windows), binds to loopback on port 27017 without credentials and keeps data in .data/mongo. Use only on a trusted single-user machine. For an existing MongoDB, skip npm run db and supply MONGODB_URI in .env. Without MongoDB the dashboard still works and sign-in is unavailable.

## Optional GitHub sign-in

Copy .env.example to .env. Register a [GitHub OAuth app](https://github.com/settings/developers) with homepage http://127.0.0.1:5173 and callback http://127.0.0.1:5173/api/v1/auth/github/callback. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET. Generate JWT_SECRET locally with the command below and keep the result private.

    node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"

Restart the API, sign in and check the username, reload and sign out. OAuth state is in memory and expires after ten minutes. Restart sign-in if the API restarts. The GitHub token is discarded after the profile lookup. Sign-out clears the browser cookie. Existing JWT copies expire after one hour.

## Verification

- npm test runs Supertest with simulated GitHub responses and temporary MongoDB.
- npm run build checks TypeScript and builds the dashboard. npm start serves that build on http://127.0.0.1:4100. Use port 4100 in the OAuth settings for this mode.
- npx playwright install chromium followed by npm run e2e runs desktop and mobile smoke tests. To use installed Edge in PowerShell set $env:BROWSER_CHANNEL='msedge' instead of downloading Chromium.

See [roadmap](ROADMAP.md) for scope and [API](API.md) for contracts.
## Import and sync a public repository

With MongoDB connected, paste https://github.com/ubothe14/RepoMind into the workspace. Choose Find branches, select a branch and click Import branch. Expand folders, filter paths and select a file to read source. The path above the viewer opens the pinned GitHub revision. Select a saved branch and click Sync to check for changes. Import each branch separately.

GitHub sign-in is optional. The signed-out workspace is shared by anyone with access to this local installation. Signed-in users have separate libraries. Imports use anonymous GitHub API access and commit-pinned raw.githubusercontent.com downloads. Rate limits apply. Only import public data suitable for local storage.

Supported extensions are .js, .jsx, .ts, .tsx, .json and .md. Limits are 2,000 tree entries, 256 KiB per file and 20 MiB total eligible content. Inspect Skipped files for exclusions. A failed sync preserves the previous view. Retry Sync after restoring connectivity. Downloads run sequentially and larger imports can take time.

Run npx tsx tests/live.ts for an optional network smoke test against the public RepoMind default branch using disposable MongoDB. It expects README.md to exist.

## Analyze a branch

Select an imported branch and click **Analyze repository**. Existing snapshots work without reimporting. The API reads saved blobs locally. The browser caches results by owner, repository and snapshot. Syncing to a new commit starts a fresh view.

- Language counts are files by extension. Markdown uses plain text. JSON is validated. Tree-sitter parses JS, JSX, TS, TSX and package manifests. Files with syntax errors may yield partial results.
- Stack evidence lists recognized packages in dependency sections and literal imports. A declaration alone does not establish runtime use. The list is curated and incomplete.
- Dependencies include static imports, re-exports, literal require and dynamic import calls. Relative paths use extension and index lookup against the imported files. Bare names other than Node built-ins are labeled external. Aliases, workspace mappings, custom bundler resolution and computed names are not evaluated.
- Symbols include functions, variables, classes, methods and TypeScript declarations. Select a source location to open the commit and inclusive line range on GitHub.

Analysis runs on demand in the API process. Large snapshots may delay other requests. No repository scripts are run. The live smoke command also checks that the published repository yields symbols, dependencies and technology evidence.

## Semantic code search

Open a saved branch, select **Build index**, then ask a short question in **Search code**. The results are ranked excerpts with links to the exact commit and inclusive lines. Similarity alone does not establish relevance. Chat generation belongs to Phase 6.

### Local services

Keep MongoDB and the app running. Start Ollama on 127.0.0.1 port 11434 and ChromaDB on 127.0.0.1 port 8000. Only use these unauthenticated services on a trusted machine. Run ollama pull nomic-embed-text once. Indexing and queries use local HTTP with the model digest checked against the index. No hosted embeddings or API keys are needed.

On this Windows installation the portable services are already set up. To restart them use npm run ollama and npm run chroma in separate terminals. For another Windows checkout, unpack the official Ollama Windows archive into .data/rag/ollama and create the isolated Chroma environment below. The runtime folders, data and logs are ignored by Git.

    python -m venv .data/rag/venv
    .data/rag/venv/Scripts/python.exe -m pip install chromadb==1.5.9
    npm run chroma

In another terminal run npm run ollama. While it is serving, use .data/rag/ollama/ollama.exe pull nomic-embed-text. For other platforms use ollama serve and chroma run --host 127.0.0.1 --port 8000 --path .data/rag/chroma.

### Verification and limits

- npm run test:rag uses the real local services and disposable collections with a small two-file fixture. The API check also starts temporary MongoDB. The tested configuration used Ollama 0.40.25, nomic-embed-text (768 dimensions), ChromaDB 1.5.9 and an RTX 3050 Laptop GPU.
- After syncing a changed branch, build a new index. Unchanged path and content inputs reuse vectors when the model and pipeline versions match. **Remove index** deletes the branch vector collection and keeps source files.
- Indexing runs in the request, with a limit of 20,000 chunks. Cold model loads may take time. Retrieval re-parses the current snapshot to verify evidence. Long-line excerpts can cover part of a line. Very long inputs can exceed the model context and fail the build. No large-repository latency or answer-quality benchmark has been run.

## Repository chat

With the local services running, pull qwen2.5-coder:3b once with Ollama. The portable Windows command is .data/rag/ollama/ollama.exe pull qwen2.5-coder:3b. This checkout already has the model installed locally. A fresh clone requires both the chat and embedding models.

1. Select an imported branch. Build its semantic index if needed.
2. Click Open chat and ask a question. Stop cancels generation. Draft text may change when source labels are checked.
3. Open a source button under the answer to see the original file with inclusive lines highlighted in read-only Monaco. The GitHub link opens the pinned commit.
4. Use Conversation history to reopen earlier exchanges. After a sync changes the snapshot, build the new index and start a new chat. Older threads remain readable.

Questions and completed answers are stored in local MongoDB. The signed-out workspace is shared on this installation. Removing an index retains conversation history and source. There is no automatic history expiry. Source labels establish where excerpts came from. Check the cited lines before relying on a claim.

Run npm run test:chat with both models, Chroma and Ollama available. It creates a temporary MongoDB database and a disposable vector collection. The local evaluation checks ten fixture questions, five missing features and the original file ranges. It does not measure accuracy on arbitrary projects.

## Architecture explorer

Select a saved branch and click **Architecture** beside Code analysis. This uses the local snapshot and works without embeddings or chat.

- In **Dependency graph**, arrows point from each importing file to the imported module. Drag nodes to rearrange them, pan and zoom, or use Inspect node for keyboard access. Focus file shows direct incoming and outgoing connections. Enable External and unresolved to include package names, built-ins and missing relative imports.
- In **Request flows**, select a method and route. Dashed arrows are inferred from static syntax. Follow the source links below the graph to inspect the route, handler definition or call site at the selected commit.
- **Mermaid preview** renders the visible graph locally. **Export .mmd** downloads its Mermaid source with the active filters. Manual node positions are specific to React Flow.

The dependency overview shows up to 40 nodes and 80 distinct connections. Repeated imports share the first reference. Choose a focus file for a narrower view. Request flows support literal Express-style registrations on app, router, api, server and routes. Prefix mounting, runtime branches, callback order, dynamic dispatch and aliases beyond named ES imports may be missing or ambiguous. These diagrams cannot establish which code actually ran.

## Documentation and review studio

Open Workspace, select a public branch, then choose **Open studio**. A semantic index is optional. The studio uses the same local qwen2.5-coder:3b model as chat.

- README and onboarding use a sample of package metadata, entry points, existing documentation and other files.
- API reference uses detected literal HTTP routes. Check mounted prefixes and schemas manually.
- Code review takes a single selected file. Treat recommendations as suggestions and verify them with tests.
- Commit summary reads the saved revision from GitHub. Pull request summary uses the current public PR number for the saved repository. The PR can differ from the selected branch. Its head revision appears in the draft.

Edit or copy the Markdown and download before changing snapshot, signing out, closing or reloading the page. Output is transient. The app never commits the draft or comments on the PR. Input is bounded to 10,500 source characters and 2,100 per excerpt. Generation stops at 1,150 model tokens. Partial results can end mid-section. Inspect the appended evidence links and check all claims, commands and Markdown before publication.

The local smoke command npx tsx tests/drafts-live.ts uses Ollama, synthetic documentation fixtures and read-only requests to the published RepoMind commit and octocat/Hello-World PR 12030. It checks that output and references exist, not prose quality.

## Site and release scope

Hash navigation supports Home, Workspace, Documentation, Contact us and Privacy. Contact opens a prefilled public GitHub issue for review. No email is sent and the user must submit the issue on GitHub. Avoid sensitive details even in a draft.

Run npm run build and npm start for the local built site. The default loopback port is 4100. To run beside the dev server use the following PowerShell commands and update any OAuth callback URL to the same port.

    $env:REPOMIND_PORT = '4173'
    npm start

This installation is single-user. Do not expose it to the public internet. Before hosting, enforce authentication for every workspace operation, replace loopback HTTP with HTTPS and Secure cookies, validate OAuth live, add durable job limits and request quotas, and verify tenant isolation, recovery and deletion. Keep MongoDB, Ollama and Chroma private. The client build includes large optional Monaco and Mermaid assets.
