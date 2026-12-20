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
