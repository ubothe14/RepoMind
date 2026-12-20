# Storage design

Use MongoDB through Mongoose for control data. All records use UTC timestamps. IDs are opaque strings at the API boundary. Scope every repository lookup to the current principal, initially a fixed local installation owner.

| Collection | Important fields | Index or constraint |
| --- | --- | --- |
| users | provider, providerSubject, displayName | unique provider + providerSubject |
| repositories | ownerId, githubId, fullName, branch, activeSnapshotId, state | unique ownerId + githubId + branch |
| jobs | repoId, kind, state, leaseUntil, attempt, counts, errorCode | state + leaseUntil, unique repoId for active jobs via partial index |
| snapshots | repoId, commitSha, pipelineVersion, state, stats | unique repoId + commitSha + pipelineVersion |
| files | snapshotId, path, blobSha, language, lineCount, parseStatus | unique snapshotId + path |
| chunks | snapshotId, fileId, symbol, startLine, endLine, contentHash, vectorId | unique vectorId, fileId + startLine |
| edges | snapshotId, fromFileId, importText, toFileId, kind | snapshotId + fromFileId |
| conversations | ownerId, repoId, snapshotId, title | ownerId + repoId + updatedAt |
| messages | conversationId, requestId, role, text, citations, status | unique conversationId + requestId + role, conversationId + createdAt |

## Storage boundaries

Store original bytes under a repository-specific directory keyed by validated blob SHA. Never construct disk paths from submitted filenames. Count lines from one, inclusive, treating CRLF as one newline. Store citation objects with file ID, path, commit SHA and line range.

Use a Chroma collection per embedding model revision and dimension. Include ownerId, repoId, snapshotId and chunkId in metadata. Derive vector IDs from snapshot, file and range. Cache embeddings by repository, model revision and exact input hash. Include parser, chunker, filters and embedding revision in pipelineVersion.

## Recovery and retention

- Job states are queued, running, succeeded and failed. Use an active flag for the partial unique index. Claim with a conditional update and renew the lease. Reclaim expired jobs with a bounded retry count.
- Reuse staging IDs on retry and upsert artifacts idempotently. Mark the snapshot ready before switching the repository pointer using a compare-and-set against its previous value. Readers follow only published snapshots or pinned conversations.
- Retain snapshots referenced by conversations and active readers. Collect unreferenced snapshots and blobs after a grace period.
- Deletion marks the repository deleting, denies reads and blocks publication. Drain jobs and streams, delete vectors, cached embeddings, blobs, messages and related metadata, then remove the repository last. Retry interrupted cleanup. Never persist provider secrets in these records.