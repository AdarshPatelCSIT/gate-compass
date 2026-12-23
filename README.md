# GATE Compass — email OTP edition

A buildless responsive GATE study tracker with syllabus, daily planner, focus logs, revision, mock tests, mistake notebook, analytics and themes. Guest mode works immediately. Account mode requires one configured Appwrite Cloud project and real email OTP.

## Deploying
The site files are in `dist/`. For GitHub Pages, publish the **contents** of dist at the root of a new public repository. Enable Settings → Pages → Deploy from a branch → main → /(root). For local use, serve `dist` over localhost, rather than opening files directly. The app can be installed as a PWA on supported HTTPS browsers. No build or backend server is required for the frontend.

## Live deployment
The existing public Appwrite configuration is already set up for the GitHub Pages and ChatGPT Site hostnames. Keep the project on the Free plan. The following instructions are for rebuilding it or creating a separate instance.

## Activate real email OTP and secure cloud sync
See `dist/email-setup.html` for complete configuration. Use Appwrite Cloud Free, a Web platform for the frontend hostname, enable Email OTP and disable password and phone login; review unused methods, create database `gate-compass` and table `progress` with required text column `payload` (at least 65,535 characters), enable Row security, and grant verified users (custom role `users/verified`) CREATE only. Do not grant broad table-level read, update, delete, or guest permissions. Set the public endpoint and project ID in `dist/cloud-config.js`. The SDK is pinned to 29.0.0 per the Appwrite web quick start. Use the legacy createSession({userId: tokenId, secret}) argument for the OTP token; SDK 30.x instead expects tokenId. Do not upgrade without updating the matching method. No API key is necessary; never publish secrets.

Each OTP must be delivered and verified by Appwrite, then the current account is checked using the authenticated Account API. The same account restores synced progress regardless of device. The SDK persists login across page refreshes, subject to browser settings and server session expiry. User-level read-only row permissions protect progress; each edit is an immutable operation with a retry-safe ID. Browser cache and journals preserve pending updates per project and user ID. Sync runs after changes, when online, and while the app is open and visible. The prior Google Drive flow is removed; old Google cloud data is not automatically migrated. Current guest data can be copied to a new account only with explicit confirmation.

## Tests
From the source repository, run `for t in tests/*.test.js; do node "$t" || exit 1; done`. Mock tests do not replace live OTP delivery or real database permission tests. Before enabling access for users, validate actual onboarding, session persistence, cross-device restore, account isolation, network reconnect, and mobile UI.
