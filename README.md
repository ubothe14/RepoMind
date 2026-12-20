# RepoMind

Local development foundation for a repository intelligence workspace. The dashboard reports API, MongoDB and GitHub sign-in readiness. Repository import begins in Phase 3.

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