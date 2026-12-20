# Code0 review guide

Open RepoMind in VS Code and use these prompts with [Code0](https://marketplace.visualstudio.com/items?itemName=frigga.code0). Ask for a source reference for each conclusion, then compare the answer with the corresponding test. The [README](../README.md#code0-review) reports the independent test results.

## 1. Failed synchronization

In [repositories.ts](../apps/api/src/repositories.ts), trace a sync from the first download to the database update. Which write makes the new snapshot visible? What can the file explorer read if a download fails first?

Run `npm test -- tests/repositories.test.ts`. Compare the snapshot ID before and after the simulated failure, then check the old file URL after the retry.

## 2. Citation history

In [chat.ts](../apps/api/src/chat.ts), follow a saved source link after the branch moves to a new commit. Which stored values locate the original text? Where does the handler check who owns the conversation?

Run `npm test -- tests/chat.test.ts`. The test replaces the active file list with an empty one and requests the same citation as two different owners.

## 3. Logout

Trace the logout handler in [app.ts](../apps/api/src/app.ts) through [security.ts](../apps/api/src/security.ts). What prevents a client from using a copied cookie before its one-hour expiry?

Run `npm test -- tests/api.test.ts`. Check the repository request made with the original cookie after logout. GitHub responses are simulated and session records use a temporary MongoDB instance.

## 4. Repository removal

In [repositories.ts](../apps/api/src/repositories.ts), identify how the deletion handler selects branches, chats and source blobs. Why does confirming one branch also remove its sibling branch? Which condition protects a different owner’s copy?

Run `npm test -- tests/release.test.ts`. Inspect the fixture with two owners sharing the same GitHub repository ID. Compare the remaining database records after confirmation. This test does not simulate a crash during deletion.
