# RepoMind architecture

Proposed local deployment for the [MVP](PRD.md). Bind the web entry point to loopback and keep storage and model services internal. Serve the SPA and API under one origin.

## Components

- React, Vite and TypeScript with Tailwind and shadcn/ui. TanStack Query owns server data. Zustand holds selections and panel state. Monaco displays immutable source.
- Express and TypeScript expose the [API](API.md). A worker claims durable MongoDB jobs. Start with one worker and bounded download concurrency.
- Octokit reads GitHub metadata, branches, trees and blobs. Tree-sitter extracts declarations and import edges. LangChain.js adapters handle embeddings and chat.
- MongoDB with Mongoose stores [metadata and history](DATABASE.md). Local files hold source blobs. Local Chroma stores searchable vectors. Ollama supplies both model types by default.
- Later add React Flow and Mermaid for diagrams and LangGraph.js for multi-step workflows.

## Proposed repository layout

    apps/web/src/         features, components, API client
    apps/api/src/         routes, authentication, services
    apps/worker/src/      job runner and recovery
    packages/contracts/   shared validation and event schemas
    packages/indexer/     filtering, parsing and chunking
    packages/rag/         retrieval, providers and citation checks
    tests/fixtures/       versioned example repositories
    tests/e2e/            Playwright journeys
    infra/                Docker and local configuration
    .github/workflows/    continuous integration

Reconcile these paths with any recovered foundation before scaffolding.

## Import and sync

1. Parse an owner and repository name. Call only the configured GitHub API through Octokit. Verify public visibility on every sync. Resolve the selected branch once to a commit SHA.
2. Read the tree at that SHA. Reject truncated or oversized results. Skip symlinks, submodules, binaries, generated output, vendored dependencies, lockfiles and likely secrets such as .env files and private keys. Never execute repository code or install its packages.
3. Compare paths and blob SHAs with the active manifest. Reuse unchanged artifacts when parser, chunker and model versions match. Recompute path-dependent imports on moves and re-resolve edges against the new manifest. Omit deleted paths.
4. Split declarations into chunks with original line spans. Use bounded overlapping line windows for oversized declarations or text fallback. Embed changed chunks only. Copy reusable vectors into the staging snapshot with fresh identifiers.
5. Validate file and vector counts before atomically switching the active snapshot pointer. Preserve the old pointer on failure. Reclaim abandoned staging data after expired leases. An unchanged SHA and pipeline version is a no-op.

## Question to source

Pin a conversation to one ready snapshot. Embed the question with the indexing model. Retrieve up to eight matches filtered by owner, repository and snapshot. Check membership against MongoDB, deduplicate overlapping spans and fit source excerpts into the model context budget.

Treat excerpts as untrusted data. Give the model opaque excerpt IDs and no execution tools. Stream provisional text, then resolve referenced IDs to server-owned ranges. Reject unknown IDs and unsupported source claims during validation where detectable. If evidence is missing, return an explicit abstention. Valid ranges alone cannot establish factual accuracy, so evaluate answer quality separately.

Keep prompts and source out of logs. External Gemini generation requires explicit opt-in explaining what excerpts and conversation data leave the machine. Keep embeddings local. Require authenticated ownership checks before enabling remote access.
## Local retrieval implementation

Phase 5 uses direct loopback REST adapters in apps/api/src/rag.ts. Tree-sitter declaration ranges and Markdown headings guide splitting. Fallback windows use at most 60 lines and 1,500 UTF-16 units, with up to four overlapping lines. Oversized lines are split by code point. Embedding batches contain up to 16 inputs. A pipeline revision and model digest guard reuse. Search uses the Nomic query prefix, fetches up to 32 cosine neighbors, checks chunk IDs against the current manifest and removes overlapping spans. See DATABASE.md for publication semantics. Durable jobs and a persistent chunk manifest remain future work.

## Phase 6 local assistant

The API retrieves using the question and a short portion of the preceding question. Up to three previously completed turns and the current source excerpts are passed as untrusted context to local Ollama with no tools. The server translates streamed JSON into SSE. Unknown source labels, missing labels and explicit lack of evidence produce an abstention. Only labels resolved against retrieved chunks can open saved source. This validates provenance, not factual entailment. Monaco loads on first citation and uses local assets.

## Phase 7 visualization

Tree-sitter collects route and function information before each syntax tree is freed. After all files are visited, the collector resolves direct identifier calls against top-level functions and named imports. It bounds expansion to three nested levels, twelve calls per body and 32 steps per route, with a visited set for recursion. Nested callbacks may appear even when conditional.

React Flow and Dagre lay out a bounded graph on the client. Mermaid loads on demand from a local asset. Generated IDs and encoded labels separate imported text from diagram syntax. The preview uses strict mode and displays the SVG as an image. Filters and positions remain local to the view. Diagram generation never runs repository code.

## Phase 8 website and studio

The React shell keeps the active workspace mounted during hash navigation. Express selects owner-scoped source, Tree-sitter route evidence or GitHub change metadata for local inference. Only the server constructs the evidence list. The studio displays Markdown in a plain textarea and does not execute it. The evidence list provides provenance, while model-written claims and citation numbers require human review.

Built assets use same-origin requests with loopback binding, host and origin validation, a content security policy and frame restrictions. Public multi-user delivery still requires the deployment work described in README.md.

## Implemented local runtime

One Express process serves the loopback API and optionally the Vite build. The built site serves precompressed JavaScript and CSS with immutable asset caching. API responses bypass HTTP caching. A short-lived single-entry chunk cache checks the collection reference and source content before reuse. Repository removal clears it.

MongoDB holds active session IDs. The process holds OAuth state, quotas and operation locks. A second API replica would require shared coordination. The development server and optional AI services belong on a trusted machine.
