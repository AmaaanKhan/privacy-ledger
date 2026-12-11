# Privacy Ledger

**Privacy Ledger** is a privacy-by-design web application built around India's **Digital Personal Data Protection Act, 2023 (DPDP Act)**. It enables Data Principals to generate statutory rights requests locally in the browser, track response and escalation deadlines against Data Fiduciaries, and monitor versioned changes in corporate privacy policies.

**Live Demo:** [https://privacy-ledger-dqpk.onrender.com](https://privacy-ledger-dqpk.onrender.com) *(supports 1-click Demo Mode with pre-seeded statutory timelines and policy diffs)*

---

## Core Capabilities

* **Zero-Email Accounts & 1-Click Demo Mode:** Users register with only a username and password (`bcrypt` hashed, `httpOnly` JWT cookies)—no email address, phone number, or personal profile metadata is collected.
* **Client-Side DPDP Request Wizard (§11–§13):** Generates formal drafts for **Section 11 (Access)**, **Section 12 (Correction & Erasure)**, and **Section 13 (Grievance Redressal)** entirely in the browser. Sensitive identifiers (name, phone/account reference, request notes) never leave the client; only anonymized lifecycle metadata is stored when a user logs a request.
* **Statutory Deadline Engine:** Automatically computes and flags key compliance windows from dispatch date:
  * **72 Hours:** Acknowledgment window
  * **7 Working Days:** Target resolution window
  * **90 Days:** Escalation ceiling before approaching the **Data Protection Board of India (DPB)**
* **Privacy Policy Monitor & Line-Level Diff Viewer:** Periodically fetches curated Data Fiduciary privacy policies via Cheerio, normalizes text, hashes content with SHA-256 to avoid duplicate storage, and renders line-by-line additions and removals across snapshots.
* **Data Portability & Right to Erasure:** Authenticated users can export their entire account and request history as JSON or permanently delete their account and associated records in one action.

---

## Architecture & Tech Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Frontend** | React 19, Vite, Tailwind CSS v4 | Client-side DPDP draft generator, deadline board, policy diff viewer |
| **Backend** | Node.js, Express, Zod | REST API, cookie-based JWT auth, rate limiting, Helmet security headers |
| **Database** | MongoDB Atlas, Mongoose | Users, Data Fiduciaries, Request lifecycles, deduplicated Policy Snapshots |
| **Automation** | GitHub Actions (`cron` + `workflow_dispatch`) | Triggers `/api/policies/refresh` daily via `x-cron-secret` without exposing DB credentials |
| **Hosting** | Render (Single Web Service) | Express serves both `/api/*` endpoints and the static `client/dist` production bundle |

---

## Project Structure

```text
privacy-ledger/
├── .github/
│   └── workflows/
│       └── refresh-policies.yml   # Daily scheduled trigger for policy snapshot checks
├── client/
│   ├── src/
│   │   ├── utils/
│   │   │   └── dpdpDrafts.js      # Browser-only §11/§12/§13 draft & mailto builder
│   │   ├── App.jsx                # Main dashboard, wizard, diff viewer & account controls
│   │   └── index.css              # Tailwind CSS v4 entry
│   └── vite.config.js             # Vite config with /api dev proxy
├── server/
│   └── src/
│       ├── config/db.js           # MongoDB Atlas connection
│       ├── middleware/auth.js     # JWT cookie verification middleware
│       ├── models/                # User, Company, DataRequest, PolicySnapshot schemas
│       ├── routes/                # /api/auth, /api/requests, /api/policies
│       ├── services/              # deadlineEngine, policyMonitor, seedService
│       └── index.js               # Express entry point + production static serving
└── package.json                   # Root scripts
```

---

## Local Development Setup

### 1. Prerequisites
* Node.js 20+
* A MongoDB Atlas cluster (or local MongoDB instance)

### 2. Environment Variables
Create `server/.env`:

```env
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/privacy-ledger?retryWrites=true&w=majority
JWT_SECRET=replace-with-a-long-random-secret
CRON_SECRET=replace-with-a-second-random-secret
CLIENT_URL=http://localhost:5173
```

### 3. Install & Run

```bash
# Install backend and frontend dependencies
npm install --prefix server
npm install --prefix client

# Terminal 1: Start Express API (port 5000)
npm run dev --prefix server

# Terminal 2: Start Vite React dev server (port 5173)
npm run dev --prefix client
```

Open `http://localhost:5173` and click **Launch Demo Mode** to explore pre-populated requests and policy diffs immediately.

---

## API Overview

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Create username-only account |
| `POST` | `/api/auth/login` | Public | Issue `httpOnly` session cookie |
| `POST` | `/api/auth/demo` | Public | Spin up ephemeral demo account with seeded data |
| `GET` | `/api/auth/export` | Cookie | Download all user & request records as JSON |
| `DELETE` | `/api/auth/account` | Cookie | Permanently erase user account and requests |
| `GET` | `/api/requests` | Cookie | List tracked requests with computed deadline flags |
| `POST` | `/api/requests` | Cookie | Log request metadata (no draft body stored) |
| `PATCH` | `/api/requests/:id/status` | Cookie | Transition request status (`SENT`, `ACKNOWLEDGED`, `RESOLVED`, `ESCALATED_DPB`) |
| `GET` | `/api/policies/companies` | Cookie | Fetch curated & custom companies with latest snapshot hash |
| `POST` | `/api/policies/companies` | Cookie | Add a custom Data Fiduciary to the directory |
| `GET` | `/api/policies/:companyId/history` | Cookie | Retrieve stored snapshots and line-level diffs |
| `POST` | `/api/policies/refresh` | `x-cron-secret` | Fetch curated policy URLs and store new snapshots on hash change |

---

## License

MIT