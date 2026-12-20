# RepoMind development tracker

Checkboxes record locally verified deliverables. See the evidence below for test scope and open work.

- [x] **1. Planning** — [PRD](PRD.md), [architecture and layout](ARCHITECTURE.md), [storage](DATABASE.md), [API](API.md), [agent guide](AGENTS.md) and this tracker.
- [ ] **2. Foundation** — The MERN stack and local mode run. Verify GitHub OAuth with a live account to close this phase.
- [x] **3. GitHub integration** — Resolve public repositories, choose branches, import a pinned tree, browse source and sync. Test limits, rate errors and unchanged revisions.
- [x] **4. Analysis** — Parse supported languages, report stack evidence, imports, file counts and language distribution. Test malformed files, moves and missing imports.
- [x] **5. Retrieval** — Index chunks with Ollama and Chroma. Verify incremental reuse, deletion, isolation and recovery after failed publication.
- [x] **6. Assistant** — Stream repository answers, persist history and open verified Monaco ranges. Pass the question suite in the PRD and demonstrate abstention.
- [x] **7. Architecture** — Explore dependency edges with React Flow and export Mermaid diagrams. Distinguish inferred request flows from observed execution.
- [x] **8. Documentation and review** — Generate grounded README, API and onboarding drafts. Add maintainability suggestions and commit and pull request summaries with evidence.
- [ ] **9. Quality and privacy** — Run regression, isolation, cleanup, performance and failure recovery suites. Record results and unresolved risks.
- [ ] **10. Delivery** — Verify a clean Docker setup, GitHub Actions checks, backup and restore instructions and local deployment documentation. Evaluate optional free hosting separately.

## Release sequence

Phases 2–6 form the first product slice. Bring automated checks, local Docker dependencies, privacy safeguards and setup instructions forward as each feature lands. Require the applicable Phase 9 and 10 checks before distributing the MVP. Phases 7 and 8 can follow the first release.

Private repository permissions, Google OAuth, team roles, advanced agents, complexity analytics and provider usage dashboards require later scope review. Keep external AI disabled by default.
### Phase 2 local implementation

The GitHub repository was empty before the planning push. The local foundation now includes the React dashboard, Express session routes, Mongoose user storage and GitHub OAuth with JWT cookies. See README.md for setup. Live OAuth verification remains pending.

### Phase 3 local implementation

Public branch selection, pinned imports, file browsing and manual sync are available. The live RepoMind smoke test imported 19 supported files from 1a8a4ba and verified an unchanged sync. Mocked tests cover rate limits, tree limits, changed and deleted files, and failed publication. The first implementation uses request-bound downloads and a read-only text viewer. Durable job progress, retained historical snapshots and Monaco remain follow-up work.

### Phase 4 local implementation

The analyzer inspected 24 files at published commit 2bfc992, returning 52 dependency references, 175 symbols and 13 distinct recognized technologies. Fixtures cover malformed JSON and TypeScript, missing imports and moved targets. Browser checks cover filtering and commit-pinned line links. Analysis runs on demand. Persistent incremental analysis and project-specific alias resolution remain open.

### Phase 5 local implementation

The production build, eight Vitest tests and four browser tests passed. Real Ollama and ChromaDB checks verified ranking, reuse and deletion on a two-file fixture. Deterministic tests cover isolation and failed publication. Search returns pinned excerpts. Background indexing, performance evaluation on larger repositories and generated answers remain open.

### Phase 6 local implementation

The local Qwen2.5 Coder 3B evaluation returned the expected helper and source for 10 of 10 fixture questions, abstained on all five missing features and produced zero invalid links. Ten automated API and logic tests and five browser tests passed, including saved history and highlighted Monaco ranges. Larger repository quality and latency remain unmeasured.

### Phase 7 local implementation

React Flow and Mermaid share a filtered graph. The local API source check found 16 literal HTTP route registrations and resolved the search handler to retrieve in rag.ts. Twelve logic and API tests passed. All six Edge browser cases passed serially, including the graph, diagram export and source links. If parallel browser runs time out, use npm run e2e -- --workers=1. Request paths remain inferred.

### Phase 8 local implementation

Six Markdown draft types were exercised with local Ollama, including the published Phase 7 commit and a public GitHub PR. Fifteen logic and API tests and eight browser tests passed. The local production build generated a README in Edge and flagged the output limit. Mobile navigation, contact drafting, Markdown editing and export were tested. Public deployment and independent review of generated content remain outstanding.

### Phase 9 local verification

The production build, 18 API and logic cases and nine Edge browser tests passed. Coverage includes rejected origins, session revocation, owner-scoped deletion, cache isolation and reduced motion. A 60-file fixture measured about 74 ms cold and 0.81 ms warm in one run. This is a local measurement, not a throughput guarantee. Live retrieval and chat fixtures passed. Open items include real OAuth, interrupted cross-store deletion recovery, larger load tests and public hosting controls.
