# RepoMind product requirements

RepoMind helps a developer joining an unfamiliar project answer “Where does this happen, and how can I check it?” The first release supports public GitHub repositories and one developer per local installation.

## First session

1. Paste a public GitHub repository URL, confirm the resolved repository and select a branch. Show the default branch first.
2. Display indexing progress, the resolved commit, included file count and reasons for exclusions. Allow retry after failure.
3. Browse the indexed file tree and open a read-only file. Ask a question such as “Where is the profile route registered?”
4. Stream the answer. Each citation opens the matching revision with the cited lines highlighted. Offer a permalink to GitHub.
5. Return to the conversation or sync the branch. Keep earlier answers tied to their original revision.

## Release criteria

- A clean installation can complete the flow with local Ollama models, MongoDB and Chroma, without paid credentials. Document the models and hardware used for the release test.
- Start with UTF-8 JavaScript, TypeScript, JSX, TSX, JSON and Markdown. Label plain-text fallback and unsupported files. Reject private repositories with a helpful message.
- Initial configurable limits are 2,000 tree entries, 256 KiB per eligible file and 20 MiB of included source per snapshot. Reject incomplete trees and over-budget snapshots explicitly. Report individual skipped files.
- A fixture with two similarly named handlers must yield a citation to the correct handler. For an absent feature, explain the evidence gap without inventing a location.
- Switching repositories must isolate chat and retrieval. A failed sync must leave the last successful revision usable. Deleting a repository must remove its local source, vectors and history.
- Show actionable states for empty branches, rate limits, unavailable models, unsupported content and interrupted streams. Support keyboard navigation to citations.

## Evaluation

Maintain ten answerable questions with expected source ranges and five unanswerable questions on pinned fixtures. Target at least eight correct answers with supporting ranges, five abstentions and zero invalid links. Record indexing time, time to first token and disk use locally with model and hardware details. These are proposed targets.

## Later releases

Defer private access, shared workspaces, advanced agents and hosted multi-user operation. Add diagrams, generated documentation, review, commit and pull request summaries after the core question-to-source workflow passes evaluation. See [roadmap](ROADMAP.md).