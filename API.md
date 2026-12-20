# HTTP API proposal

Base path is /api/v1. JSON unless streaming. Local mode uses a server-selected owner and loopback access with host and origin checks. Reject cross-origin mutations. Configured OAuth sessions require a JWT in an HttpOnly cookie and an active database session. Never accept an owner ID from the client.

| Method and path | Input | Success |
| --- | --- | --- |
| POST /github/resolve | url | 200 fullName, defaultBranch, branches, nextCursor |
| GET /github/branches | fullName, cursor | 200 branches, nextCursor |
| POST /repositories | url, branch | 202 repoId, jobId |
| GET /repositories | cursor | 200 items, nextCursor |
| GET /repositories/:repoId | — | 200 state, branch, activeSnapshotId, commitSha, stats, exclusions |
| POST /repositories/:repoId/sync | empty object | 202 jobId |
| GET /jobs/:jobId | — | 200 state, counts, errorCode |
| GET /repositories/:repoId/files | snapshotId, cursor | 200 items with fileId, path, language, nextCursor |
| GET /repositories/:repoId/files/:fileId | snapshotId | 200 path, commitSha, text |
| POST /repositories/:repoId/conversations | empty object | 201 conversationId, snapshotId pinned to active revision |
| GET /repositories/:repoId/conversations | cursor | 200 items, nextCursor |
| GET /conversations/:id/messages | cursor | 200 items, nextCursor |
| POST /conversations/:id/messages | requestId, question | 200 text/event-stream |
| DELETE /repositories/:id | snapshotId, confirm | 204 after local removal |

GET inputs are query parameters. Use opaque cursors and return null at the end. Check parent membership for every nested ID. Duplicate import returns 409 with the existing accessible repoId. Concurrent sync returns the active sync job. Poll jobs until terminal.

## Streaming example

Use fetch with a POST body and consume SSE frames separated by blank lines. Each data field is JSON. Example identifiers are illustrative.

    event: delta
    data: {"text":"The profile route is registered in routes.ts."}

    event: citation
    data: {"id":"s1","fileId":"f1","path":"src/routes.ts","commitSha":"abc123","startLine":12,"endLine":18}

    event: done
    data: {"messageId":"m1","status":"complete","citationIds":["s1"]}

Only validated citations become links. A done frame with status insufficient_evidence and an empty citation list represents abstention. A terminal error frame carries code, message and retryable. On disconnect cancel generation and mark partial output interrupted. Reusing a requestId replays a completed response or returns 409 for an unfinished request. Retry interrupted questions with a fresh ID.

## Errors

Before streaming return JSON such as `{"code":"MODEL_UNAVAILABLE","message":"Start the local model service.","retryable":true}`. Use 400 for malformed input, 404 for missing or inaccessible resources, 409 for state conflicts, 413 for size limits, 422 for unsupported content, 429 with Retry-After for throttling and 503 for unavailable dependencies. Never expose upstream credentials or stack traces.
## Implemented local foundation

GET /api/v1/session returns database and configured booleans plus user (null or id and name). GET /api/v1/auth/github starts sign-in. GET /api/v1/auth/github/callback consumes a single-use state, exchanges the code with PKCE and sets a one-hour HttpOnly SameSite=Lax cookie over local HTTP. POST /api/v1/auth/logout requires a matching Origin and revokes the server session before clearing the cookie with 204. Secure cookies and HTTPS are required before remote deployment. See subsequent sections for implemented repository routes.

## Phase 3 implemented routes

These local contracts override the proposed job and cursor shapes above until the worker is introduced. All paths use /api/v1. POST uses same-origin JSON. Errors include a message. GitHub access limits return 429 with Retry-After.

| Route | Behavior |
| --- | --- |
| POST /github/resolve | Send url and optional page starting at 1. Returns fullName, defaultBranch, branches and more. |
| POST /repositories | Send url and branch. Wait for 201 with id and unchanged. Duplicate branch returns 409. |
| GET /repositories | Array of owner-scoped summaries with _id, fullName, branch and commitSha. |
| GET /repositories/:id | Current manifest including snapshotId, files with _id, path and sha, and excluded paths with reasons. |
| GET /repositories/:id/files/:fileId?snapshotId=... | Read text, path and commitSha. A stale snapshot returns 409. |
| POST /repositories/:id/sync | Send an empty object. Returns 200 with id and unchanged. Failed requests leave the published manifest intact. |

The current version supports the latest snapshot only. Durable jobs, historical access and deletion are pending.

## Phase 4 analysis

GET /api/v1/repositories/:id/analysis?snapshotId=... reads the current owner-scoped manifest. Returns 404 for inaccessible repositories, 409 for a missing or outdated snapshot ID and 503 for missing source blobs. A successful response includes snapshotId, commitSha and the following fields.

| Field | Meaning |
| --- | --- |
| languages | File counts by language label |
| statuses | One path and status per included file, using parsed, syntax errors, parse failed or plain text |
| symbols | Name, kind, path, startLine and endLine |
| technologies | Recognized technology name, evidence kind, path and line range, deduplicated by name, kind and path |
| edges | Import specifier in name, kind (internal, external, builtin or unresolved), path, line range and nullable target path |

All line ranges are one-based and inclusive. Evidence links must use the returned commit. Counts represent static observations on included files.

## Phase 5 retrieval

Use the same owner-scoped repository ID and current snapshotId as analysis. All three requests require a JSON body containing snapshotId and the usual matching Origin header.

| Method and route | Behavior |
| --- | --- |
| POST /api/v1/repositories/:id/index | Build or replace a local collection. Returns snapshotId, count, reused and cleanupPending. |
| POST /api/v1/repositories/:id/search | Also supply query of 1–1,000 characters. Returns snapshotId, commitSha and matches with id, path, startLine, endLine and text. |
| DELETE /api/v1/repositories/:id/index | Drop the branch index, leaving source intact. Returns 204. |

Repository detail includes optional vectorIndex metadata. Enable search only when snapshot IDs match. A stale or missing index returns 409. Service failures return 503. An empty snapshot returns 422 and oversized chunk sets return 413. Results are limited to eight non-overlapping excerpts and 8,000 UTF-16 code units.

## Implemented Phase 6 chat

These repository-scoped routes replace the proposed conversation routes above. The server derives the owner and loads the selected repository before looking up any history. The base is /api/v1/repositories/:repoId/chats.

| Method and suffix | Result |
| --- | --- |
| GET base | Conversations ordered by last activity with _id, title, snapshotId, commitSha and updatedAt |
| GET /:conversationId | Chronological turns including question, answer, status and citations |
| GET /:conversationId/:requestId/source/:label | Original file text for a saved citation. URL-encode the complete bracketed label. |
| POST base | JSON with snapshotId, question (1–1,000 characters), requestId (UUID) and optional conversationId (UUID). Omit conversationId to start a thread named by its first question. |

POST uses same-origin fetch and SSE. The first request ID becomes the conversation ID. A start event returns conversationId. Each delta has provisional text. The done event contains the authoritative saved turn with status complete or insufficient_evidence and all citations. Replace the draft with that turn. A terminal error has code, message and retryable. Read history to recover from disconnection.

Reusing an identical completed request replays delta and done. Interrupted requests require fresh IDs. Stale snapshots, missing indexes and simultaneous requests on one thread return 409 before streaming. New turns can only use the current indexed snapshot.

## Phase 7 architecture

GET /api/v1/repositories/:id/analysis?snapshotId=... also returns routes. Each route has method, pattern, path, startLine, endLine and steps. A step includes name, kind, path, inclusive startLine and endLine, and parent. Parent is a zero-based step index or -1 for the route. Step kinds are handler, inline, expression and call. Resolved handlers point at definitions and unresolved calls retain their call sites. Interpret links as static inferences. The dependency graph consumes the existing edges field.

## Phase 8 studio

POST /api/v1/repositories/:id/drafts requires the current snapshotId and a kind of readme, api, onboarding, review, commit or pr. For review, value is a path in the saved manifest. For pr, value is a positive integer. The server selects the owner and repository. The commit is the saved revision. A PR uses its own current head and the API rejects a detected head or base change during the fetch.

Success returns markdown, revision, partial and references containing label and url. Treat the text as untrusted Markdown. Input errors return 400, missing resources 404, stale snapshots and concurrent generation 409, missing evidence 422, GitHub rate limits 429 and model failures 503. Generation is request-bound with one concurrent draft per owner per API process.

## Phase 9 local access and deletion

When OAuth is configured, repository requests require a session (401 if absent). REPOMIND_REQUIRE_AUTH=true rejects incomplete configuration at startup. Logout returns 503 if a configured session cannot be revoked because MongoDB is offline. API responses use no-store. Per minute the server allows 240 API requests per socket address, including at most 20 auth requests, and 30 non-GET workspace requests or analysis reads per owner combined. A 429 includes Retry-After in seconds.

DELETE /api/v1/repositories/:id accepts JSON with the current snapshotId and confirm equal to the full owner/repository name. A 409 indicates a mismatch or concurrent operation. A 204 covers all locally saved branches of the same GitHub repository for that owner, their linked indexes, turns and shared source. Removing just the index uses the separate index endpoint.
