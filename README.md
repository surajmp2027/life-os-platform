# Life OS

A responsive, installable web app that combines **career roadmaps**, **gym and diet plans**, a **daily schedule and tracker**,
a **mental-health check-in**, and a **code playground**, with an AI that adapts everything to each user.

Built as a MERN app: **MongoDB + Express + React + Node.js**, with **Prisma** as the ORM.

- `server/`: Express API, Prisma (MongoDB), AI generation with RAG, auth, admin
- `client/`: React + TypeScript + Vite PWA (user app at `/`, admin console at `/admin`)

> General guidance only. Life OS is not medical or mental-health treatment. India helpline: Tele-MANAS 14416.

---

## Contents

1. [Status: what works and what is unverified](#1-status)
2. [Features](#2-features)
3. [Tech stack and project structure](#3-tech-stack-and-project-structure)
4. [Setup](#4-setup)
5. [Environment variables](#5-environment-variables)
6. [Scripts](#6-scripts)
7. [Security model](#7-security-model)
8. [How the AI works and saves tokens](#8-how-the-ai-works-and-saves-tokens)
9. [Code playground](#9-code-playground)
10. [API overview](#10-api-overview)
11. [Data model](#11-data-model)
12. [Testing](#12-testing)
13. [Deploy](#13-deploy)
14. [Troubleshooting](#14-troubleshooting)
15. [Not built yet](#15-not-built-yet)
16. [Build history](#16-build-history)

---

## 1. Status

| Area | State |
|---|---|
| Server type-check, build and 22 unit tests | Passing |
| Client type-check and production build | Passing |
| Auth, onboarding, roadmaps, plans, logs, dashboard, account, admin APIs | Written; admin login verified against the real database |
| Admin login (username + password, then authenticator code) | Verified against the live API (reaches the authenticator step; wrong password and unknown user give the same error; admin routes return 401 without a session) |
| Code playground sandbox | Attack-tested in a real browser (infinite loop stopped at 5 s, network blocked, parent page and storage unreachable, TypeScript and top-level await work) |
| UI (sign-in, dashboard, today, roadmap, plans) | Checked in screenshots on desktop and mobile widths using sample data |
| **Not yet verified** | A full run with a real AI key (signup, onboarding, generating a roadmap and plans), the complete Code page flow in the browser (Run button, exercise checking), the Docker build, installing on a real phone and Safari |

## 2. Features

### For users
- **Sign-in with a User | Admin tab.** Users sign up and log in with email. Admins use the Admin tab (see Security).
- **Onboarding (4 steps):**
  - Career tracks (multi-select: Full Stack, Data Engineering, Data Science, DevOps and Cloud, QA, AI/ML, Mobile, Cybersecurity) and a target package.
  - Age, height, weight, gender (optional), gym goal, experience, equipment, diet type.
  - Wake, sleep and work times, business and study hours per day.
  - Mental-health check-in (stress, sleep quality, mood, goals).
- **Home dashboard:** greeting, current rollout phase, streak, gym sessions, meal adherence, quiz accuracy, progress per track, weight/mood/sleep charts, 12-week consistency map, weekly numbers, wellbeing alerts, AI-written weekly review, and today's AI usage.
- **Roadmap:**
  - A roadmap per selected track, adapted to the target package and weekly hours.
  - Mark topics not started, in progress or done, with progress per roadmap.
  - Edit, add or delete topics; regenerate one phase while keeping completed topics.
  - Per-topic quiz and interview Q&A with scoring, plus a "revise these" list for topics under 60% accuracy.
- **Gym, Diet and Schedule:**
  - Weekly gym plan from your body, goal and equipment.
  - Diet plan built from the active gym plan (pre/post-workout meals on training days).
  - Weekday and weekend schedule across business, study and health, phased by the gradual rollout (weeks 1-2, 3-4, 5-6, 7+).
- **Today:** daily log (weight, mood, sleep, gym done, habits, meals eaten, journal). Works offline and syncs later.
- **Code playground:** write and run React (TSX), TypeScript or JavaScript in the browser, with exercises (see section 9).
- **Settings:** light/dark/system theme, schedule reminders (while the app is open or installed), download all your data, delete your account.
- **PWA:** installable, offline-readable (saved data), responsive: sidebar on desktop, bottom navigation on phones.

### For the platform admin (`/admin` or the Admin tab)
- **Overview:** users, activation and onboarding rate, roadmaps and topic completion, quiz accuracy, AI calls and tokens per day (14 days), signups (30 days), track popularity, knowledge base size.
- **Users:** search, disable or enable accounts (takes effect immediately).
- **Knowledge:** add or delete the chunks the AI retrieves.
- **Audit log** of admin actions.
- Admins see aggregates and basic account info only. Journals, weights, moods and health answers are never shown.

### Safety features
- Calorie targets are clamped to a safe window around maintenance and never go below 1500 kcal.
- Weight-loss plans are blocked for underweight users; very low BMI, under-18 and high-BMI flags are shown.
- Alerts for sustained low mood (with the Tele-MANAS number), low sleep and fast weight change.
- "Not medical advice" notes throughout.

## 3. Tech stack and project structure

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, React Router, vite-plugin-pwa, CodeMirror (editor), Sucrase (in-browser compile) |
| Backend | Node.js, Express 5, TypeScript, Zod validation, Helmet, CORS, express-rate-limit |
| Database | MongoDB (replica set, e.g. Atlas) via Prisma 6 |
| Auth | bcrypt passwords, JWT, TOTP (RFC 6238) for admins, AES-256-GCM for stored secrets |
| AI | Anthropic Claude (server-side only) with BM25 retrieval over a curated knowledge base |
| Tests | Vitest |
| Deploy | One Docker image (API serves the built app), GitHub Actions CI |

```
life-os-platform/
├─ client/
│  ├─ index.html, sandbox.html          two pages: the app and the isolated code sandbox
│  ├─ vite.config.ts                    PWA, API proxy, two-page build
│  └─ src/
│     ├─ App.tsx                        app shell, routing, offline banner, reminders
│     ├─ api.ts                         fetch wrapper and shared types
│     ├─ index.css                      design system (tokens, light/dark, components)
│     ├─ components/                    Icon, ui (PageHeader, Empty, Spinner, Logo), Charts, CodeEditor
│     ├─ pages/                         Auth, Onboarding, DashboardPage, Today, RoadmapPage,
│     │                                 PlansPage, CodePage, SettingsPage, AdminPage
│     ├─ lib/compile.ts                 TypeScript/JSX to CommonJS (Sucrase, loaded on demand)
│     ├─ data/challenges.ts             playground exercises
│     └─ sandbox/                       code that runs inside the sandboxed iframe
├─ server/
│  ├─ prisma/                           schema.prisma, seed.ts
│  ├─ scripts/create-admin.ts           create or reset the admin
│  ├─ tests/core.test.ts                22 unit tests
│  └─ src/
│     ├─ index.ts                       app setup, rate limits, static hosting, sandbox headers
│     ├─ routes/                        auth, onboarding, roadmap, plans, logs, dashboard, account, admin
│     ├─ lib/                           ai, rag, safety, stats, totp, auth, admin, limits, schemas, prisma
│     └─ data/knowledge.ts              curated RAG content
├─ Dockerfile, .dockerignore
├─ .github/workflows/ci.yml
└─ README.md
```

## 4. Setup

**Prerequisites:** Node.js 20+ (built with 24), a MongoDB Atlas account, an Anthropic API key.

1. **Database:** in MongoDB Atlas create a free cluster (M0). Under Database Access add a user, under Network Access add your IP, then
   Connect, Drivers, Node.js, and copy the `mongodb+srv://...` string. Put your password in it and add the database name:
   `...mongodb.net/lifeos?retryWrites=true&w=majority`. Prisma needs a replica set, which Atlas provides.
2. **AI key:** create one at console.anthropic.com (API Keys). Billing is separate from a Claude chat subscription.
3. **Server:**
   ```
   cd server
   copy .env.example .env          # then fill in the values (see section 5)
   npm install
   npm run prisma:generate
   npm run prisma:push             # creates collections and indexes
   npm run seed                    # tracks, knowledge base, default admin
   npm run dev                     # http://localhost:4000
   ```
4. **Client:**
   ```
   cd client
   npm install
   npm run dev                     # http://localhost:5173 (proxies /api to :4000)
   ```
5. Open http://localhost:5173, create an account, and complete onboarding.

**Admin:** `npm run seed` creates the admin from `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`. Defaults in `.env.example`:
username `suraj.mp`, password `suraj@123` (**development only**). On the login page choose the **Admin** tab, enter the username
and password, scan the QR code with Google Authenticator / Authy / 1Password, and enter the 6-digit code. Every later login
needs the password and a code. Lost your authenticator? Run `npm run create-admin` to reset it.

## 5. Environment variables

Set in `server/.env` (template: `server/.env.example`). `.env` is git-ignored. Never commit real keys.

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | MongoDB Atlas connection string (replica set) |
| `JWT_SECRET` | Yes in production | Signs login tokens. Use a long random string |
| `TOTP_ENC_KEY` | Recommended | Encrypts admin authenticator secrets at rest. Changing it invalidates existing admin authenticators |
| `ANTHROPIC_API_KEY` | For AI features | Enables roadmap, plan, Q&A and review generation |
| `AI_MODEL` | No | Overrides the default model (`claude-sonnet-5-5`) |
| `DAILY_AI_LIMIT` | No | Per-user daily AI generation cap (default 15) |
| `CLIENT_ORIGIN` | No | Allowed browser origin(s), comma separated, for CORS |
| `PORT` | No | API port (default 4000) |
| `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | For admin creation | Used by `seed` and `create-admin` |
| `NODE_ENV` | No | `production` enables strict checks (JWT secret required, default admin password refused) |

Generate secrets: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

## 6. Scripts

**server/**

| Command | What it does |
|---|---|
| `npm run dev` | Start the API with auto-reload (use this for development) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Build, then run `dist/src/index.js` |
| `npm run prisma:generate` / `prisma:push` | Generate the client / sync the schema to the database |
| `npm run seed` | Seed tracks and knowledge chunks; create the admin if missing |
| `npm run create-admin` | Create the admin or reset its authenticator |
| `npm test` | Run the unit tests |

**client/**: `npm run dev`, `npm run build`.

## 7. Security model

- **Passwords:** bcrypt; unknown users and wrong passwords return the same error and take similar time.
- **Login tokens:** JWT (30 days for users). Disabled accounts are rejected on every request.
- **Admin access:** requires the admin role (re-checked in the database each request) **and** a verified TOTP session (8 hours).
  A password alone never opens an admin session. Codes cannot be reused within their 30-second window. The authenticator secret is encrypted at rest.
- **Admins cannot be created by signup.** Roles never come from user input.
- **Rate limits:** 120 requests per minute on the API, 20 attempts per 15 minutes on auth, and a daily per-user AI cap stored in the database.
- **Data ownership:** every roadmap, topic, plan and log query is checked against the signed-in user.
- **Privacy:** users can download all their data and delete their account. Admin views are aggregates only.
- **Offline cache:** admin responses are never cached on the device, and logging out clears the API cache.
- **Production guards:** the server refuses to start without `JWT_SECRET`, and refuses the documented default admin password.
- **Code playground:** user code runs in the browser sandbox described in section 9, never on the server.

## 8. How the AI works and saves tokens

All AI calls are made on the server so the key never reaches the browser. Every generation is saved to the database and reused.

- **RAG:** curated syllabi (Data Engineering from your plan, Full Stack, Data Science), gym and diet guidance, schedule habits and interview themes live in `KnowledgeChunk` (`server/src/data/knowledge.ts`). Each request retrieves only the top relevant chunks with BM25, a local ranking method that costs no tokens, capped by characters.
- **Shared Q&A bank:** a topic's questions are generated once and reused for every user.
- **Small prompts:** per-task `max_tokens`, prompt caching on the system prompt, JSON-only replies, and one cheap repair retry.
- **Cost control:** daily per-user cap; tokens recorded per user per day and shown to admins.
- **Validated output:** replies are checked against Zod schemas before saving. Calorie targets are then clamped by safety logic.
- **Provider note:** only Anthropic is wired in today. Other models (GPT, DeepSeek, Ollama) can be added behind `server/src/lib/ai.ts`, since all AI calls go through one function.

## 9. Code playground

Run React (TSX), TypeScript or JavaScript in the browser, with 7 exercises (FizzBuzz, Two Sum, Reverse words, Word count, a
React counter and todo list, and async/await). Exercises with expected output show Passed or the expected output.

- **How it runs:** code is compiled in the browser by Sucrase (types removed, JSX converted), then executed inside a sandboxed iframe
  (`sandbox="allow-scripts"`, no same-origin access). React renders in the iframe; JS/TS runs in a Web Worker that is terminated after 5 seconds.
- **Isolation (verified in a real browser):** no network, cannot read the parent page, cookies or storage, infinite loops are stopped, only `react` can be imported.
- **Server headers:** `/sandbox.html` is served with its own strict Content-Security-Policy (no network, eval allowed only there).
- **Limits:** types are removed but **not checked** (syntax errors only); an infinite loop in React render code can freeze the tab until refresh; backend languages (Python, SQL) are not available because they would need a separate isolated runner service.
- Press **Ctrl+Enter** to run. Drafts in free mode and passed exercises are saved in the browser.

## 10. API overview

All routes are under `/api`. Everything except `auth`, `health` needs `Authorization: Bearer <token>`.

| Area | Endpoints |
|---|---|
| Health | `GET /health` |
| Auth | `POST /auth/register`, `POST /auth/login` (email or admin username), `POST /auth/mfa/setup`, `POST /auth/mfa/verify`, `GET /auth/me` |
| Onboarding | `GET /onboarding/tracks`, `POST /onboarding` |
| Roadmaps | `GET /roadmaps`, `POST /roadmaps/generate`, `POST /roadmaps/phases/:id/regenerate`, `POST /roadmaps/phases/:id/topics`, `PATCH`/`DELETE /roadmaps/topics/:id`, `GET /roadmaps/topics/:id/questions`, `POST /roadmaps/questions/:id/attempt`, `GET /roadmaps/weak-topics` |
| Plans | `GET /plans`, `POST /plans/gym`, `POST /plans/diet`, `POST /plans/schedule` |
| Logs | `GET /logs`, `PUT /logs/:date` |
| Dashboard | `GET /dashboard`, `GET /dashboard/review`, `POST /dashboard/review` |
| Account | `GET /account/export`, `DELETE /account` |
| Admin (admin + TOTP session) | `GET /admin/stats`, `GET /admin/users`, `PATCH /admin/users/:id`, `GET /admin/audit`, `GET`/`POST`/`DELETE /admin/knowledge` |

## 11. Data model

Prisma collections: `User` (role, disabled, optional username, encrypted TOTP secret), `Profile`, `Track`, `UserTrack`, `Roadmap`, `Phase`,
`Topic`, `Question`, `GymPlan`, `DietPlan`, `Schedule`, `LogEntry`, `AiUsage`, `Attempt`, `Review`, `KnowledgeChunk`, `QaBank`, `AuditLog`.
Schema: `server/prisma/schema.prisma`.

## 12. Testing

```
cd server && npm test            # 22 tests
cd server && npx tsc --noEmit    # type-check
cd client && npm run build       # type-check + build
```

The unit tests cover: TOTP against the RFC 6238 and RFC 4226 test vectors, secret encryption and tamper detection, BMI and calorie safety logic,
wellbeing alerts, streaks, rollout phases, BM25 retrieval, weekly stats, and the admin password policy.
There are no automated API or browser tests yet.

## 13. Deploy

One Docker image serves both the API and the built app (single origin):

```
docker build -t life-os .
docker run -p 4000:4000 --env-file server/.env -e NODE_ENV=production life-os
```

Works on Render, Railway, Fly.io or any container host, with Atlas for the database. Set `JWT_SECRET`, `TOTP_ENC_KEY`, a strong `ADMIN_PASSWORD`
(12+ characters, not the dev default) and `CLIENT_ORIGIN`. CI (`.github/workflows/ci.yml`) runs the server type-check and tests and the client build.
The Docker build and CI have not been run yet.

## 14. Troubleshooting

- **`Cannot find module ...\dist\src\index.js`:** you ran `npm start` without a build. Use `npm run dev` for development; `npm start` now builds first.
- **Port 4000 already in use:** another API instance is running. Stop it, or set `PORT` and update the client proxy in `client/vite.config.ts`.
- **Prisma errors about transactions or replica sets:** your MongoDB is not a replica set. Use Atlas.
- **Admin code rejected:** make sure your phone's clock is set to automatic. A code can't be reused, so wait for the next one.
- **Lost admin authenticator:** run `npm run create-admin` with the admin env values.
- **AI features say "unavailable":** `ANTHROPIC_API_KEY` is not set, or the machine is offline.
- **Stray `pnpm-lock.yaml` / `pnpm-workspace.yaml` in `server/`:** not part of this project's setup (it uses `package-lock.json`). Safe to delete.

## 15. Not built yet

- Backend request and event logging to local files (planned).
- Other AI providers (GPT, DeepSeek, Ollama).
- httpOnly cookie sessions with refresh tokens, email verification, password reset, admin backup codes.
- Background generation jobs and streaming replies; server push notifications.
- Adaptive plans that lighten themselves when tasks are skipped.
- TypeScript type-checking in the playground; Python and SQL execution (needs an isolated runner).
- Curated syllabi for DevOps, QA, Mobile and Cybersecurity (they currently rely on the AI).
- Automated API and browser tests; error monitoring; Hindi and Kannada.

## 16. Build history

1. **Foundation:** MERN project with Prisma on MongoDB; auth, onboarding, roadmap generation, plans, daily logs, PWA.
2. **Safety and quality:** calorie clamps, BMI flags, wellbeing alerts, rate limits and daily AI caps, account export and delete, tests.
3. **RAG and token savings:** curated knowledge base, BM25 retrieval, shared Q&A bank, token accounting.
4. **User dashboard and weekly review.**
5. **Platform admin:** analytics, user management, knowledge management, audit log, authenticator (TOTP) login with encrypted secrets.
6. **Professional UI redesign:** design system, light/dark themes, app shell with sidebar and bottom navigation, polished sign-in and onboarding.
7. **Login tabs and default admin:** User | Admin tabs, username-or-email admin login, seeded default admin (dev only, refused in production).
8. **Code playground:** sandboxed in-browser React/TypeScript/JavaScript runner with exercises and server-side isolation headers.
9. **Deployment:** Dockerfile, CI workflow, single-origin hosting; `npm start` now builds first.
