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
## Phase 3 local storage

Mongoose creates repositories and sourceblobs on first use. No migration from Phase 2 is needed. Each repository has a unique ownerId, githubId and branch combination. The owner is local for signed-out access or the verified JWT subject. The current snapshotId, commitSha, file manifest and exclusions live together in one document. Source text is stored in MongoDB under owner, GitHub repository ID and blob SHA instead of the planned disk layout.

Sync writes immutable blobs first, then replaces the manifest using the previous snapshotId as a condition. A failed or interrupted request can leave cached blobs. Retry the import or sync to reuse them. Removed files disappear from the manifest but cached text remains. Automatic garbage collection and historical snapshot retention are pending. For database recovery restore both collections from the same backup. Keep the database local.

## Phase 4 analysis

No migration or persistent analysis collections are required. The API reads only blobs listed in the selected owner and repository manifest. Each analysis request recomputes declarations and resolves references against that snapshot. The proposed edges collection and persistent parser cache remain future work.

## Phase 5 vector storage

The optional repositories.vectorIndex subdocument stores name, version, snapshotId and count. No migration is required. Existing branches start unindexed. A random collection per build isolates each owner, branch and snapshot through its MongoDB pointer. Only server-selected names are used. Chroma stores embeddings and line metadata. Text is reconstructed from the current MongoDB manifest and returned only for matching chunk IDs.

A rebuild reads reusable vectors from the previous collection, verifies the staged count and model digest, then conditionally updates the pointer using owner, repository, snapshot and prior collection name. Failed staging leaves the prior pointer intact. Successful replacement removes the old collection. Sync keeps the old pointer for reuse but disables retrieval until publication for the current snapshot.

If the collection is lost, rebuild from source. A crash, ambiguous MongoDB write or failed cleanup can leave an orphaned collection. Stop writers and compare collection names against all live pointers before manually reclaiming any orphan. Index deletion does not remove the MongoDB source cache.

## Phase 6 history

Mongoose creates chatturns with one document per question and response. No migration is required. A unique index covers ownerId, repoId, conversationId and requestId. Conversations are grouped from turns by ID. Each turn includes the snapshot, repository name, commit SHA, status, timestamps and citations containing a label, file path, blob SHA and inclusive line range.

After a branch moves, citations resolve through retained owner and GitHub repository scoped blobs. Do not reclaim blobs referenced by saved turns. Restore chatturns, repositories and sourceblobs together. Removing a vector index leaves history untouched. Turns left streaming after process failure appear interrupted when there is no matching active stream. In-flight tracking assumes one API process.

## Phase 7 architecture

No schema migration or new collection is needed. Routes, dependency links and diagram layouts are derived from the selected snapshot. Syncing a new revision replaces the architecture view and keeps evidence links pinned to the commit used for analysis.

## Phase 8 studio

No migration. Drafts are held in component memory by snapshot and format, including the selected path or PR number when applicable. Edits are discarded when the component unmounts. Model outputs and contact submissions are not stored in MongoDB. GitHub receives the contact text when the user continues to the external issue editor.

## Phase 9 storage and recovery

Mongoose creates loginsessions with a random JWT ID as _id, ownerId and an expiresAt TTL index. Every authenticated lookup checks expiration directly. Logout deletes the matching row. Existing pre-upgrade cookies have no matching record and require sign-in again. No repository migration is needed. The local owner is used only when OAuth is disabled.

Removal drops referenced Chroma collections before deleting chat turns, shared blobs and finally the owner's branch manifests. This spans two stores without a transaction. If interrupted, stop competing operations, restore service connectivity and retry removal from the surviving manifest. Reimport and reindex for a fresh workspace. Reimport cannot recover deleted chats. Recovery of orphaned staging collections and interrupted cleanup requires operator review. Back up both stores together before upgrades.
