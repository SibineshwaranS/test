# TalentSphere Assess — Professional Technical Assessment Portal

A full-stack, production-quality online technical assessment platform modeled on real IT recruitment coding portals (Cognizant, Infosys, Accenture, TCS). Candidates solve **3 Programming problems (Python 3 / Java)** and **2 ANSI SQL challenges (PostgreSQL)** in an isolated, backend-timed, monitored workspace while administrators manage questions, monitor sessions, inspect submitted source code, and export CSV/Excel reports.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 18, Vite, Tailwind CSS, CodeMirror 6 (Python / Java / PostgreSQL SQL), Lucide Icons |
| **Backend** | Node.js, Express.js, JWT Auth, bcryptjs, Zod validation, Helmet, Rate Limiting, ExcelJS |
| **Database** | **PostgreSQL** (`pg` pool via `DATABASE_URL`) with automatic zero-setup fallback to embedded real PostgreSQL (`@electric-sql/pglite`) persisted locally |
| **Code Execution** | Isolated sandbox supporting **Python 3** & **Java** (`process` mode with timeouts, sanitized env, output caps & static guards; optional hardened `docker` mode) |
| **SQL Execution** | Read-only ANSI SQL query validation + isolated per-query PostgreSQL transaction (`SET LOCAL search_path`, `transaction_read_only = on`, `statement_timeout`, always `ROLLBACK`) |

---

## Project Structure

```
frontend/
  src/
    components/       # CodeEditor, ConsoleOutput, BrandLogo, ConfirmModal
    hooks/            # useAuth, useFullscreenMonitor
    layouts/          # AdminLayout
    pages/            # LoginPage, InstructionsPage, AssessmentPage, ResultPage
      admin/          # AdminDashboard, AdminQuestionsPanel, AdminResultsPanel
    services/         # api.js (JWT fetch & CSV/XLSX download helper)
    styles/           # Tailwind CSS + CodeMirror styling
backend/
  code_executor/      # sandbox.js (Python 3 & Java isolated runner + Docker driver)
  controllers/        # authController, assessmentController, adminController
  database/           # db.js (pg / pglite), seed.js, initDb.js
  middleware/         # auth.js (JWT, RBAC, error handler)
  routes/             # authRoutes, assessmentRoutes, adminRoutes
  services/           # evaluationService.js (deterministic scoring, timer, sweeper)
  sql_executor/       # validator.js, executor.js
database/
  schema.sql          # All 13 PostgreSQL tables + indexes
  seed.sql            # Standalone SQL sandbox datasets (Q4 & Q5)
.env.example
README.md
```

---

## Quick Start

### 1. Configure Environment (Optional)

Copy `.env.example` to `.env`:
- Leave `DATABASE_URL` empty to run immediately using embedded real PostgreSQL (**PGlite** persisted to `backend/data/pglite`).
- Or set `DATABASE_URL=postgresql://postgres:password@localhost:5432/assessment_portal` to connect to PostgreSQL 14–17.

### 2. Install & Start Backend

```bash
cd backend
npm install
npm start
```

The backend automatically applies `database/schema.sql`, creates isolated SQL sandbox schemas (`assessment_sql_q4`, `assessment_sql_q5`), seeds the 5 assessment questions and demo accounts, and starts the API on **http://localhost:5000**.

### 3. Install & Start Frontend

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** in your browser.

---

## Demo Credentials

| Role | Login | Password | Notes |
|---|---|---|---|
| **Candidate** | `CAND-2026-001` (or `riya.deshpande@example.com`) | `Candidate@123` | Fresh unstarted session |
| **Candidate (Completed)** | `CAND-2026-002` (or `aditya.kulkarni@example.com`) | `Candidate@123` | Pre-seeded scorecard & violations |
| **Administrator** | `admin@talentsphere.io` | `Admin@123` | Full admin dashboard access |

You can also register new candidates directly from the **Register** tab on the login page.

---

## Assessment Structure (200 Marks · 90 Minutes)

| Question | Section | Type | Difficulty | Marks |
|---|---|---|---|---|
| **Q1** | Section A | Programming (Subarray Sum Equals Target K) | Moderate | 20 |
| **Q2** | Section A | Programming (Minimum Window Substring) | Hard | 30 |
| **Q3** | Section A | Programming (Weighted Job Scheduling) | Advanced | 50 |
| **Q4** | Section B | ANSI SQL (Department Top Earners & Compensation Band) | Hard | 40 |
| **Q5** | Section B | ANSI SQL (Monthly Customer Spend Momentum & Ranking) | Advanced | 60 |

---

## Security & Sandboxing Notes

- **Password Security & RBAC:** All passwords are hashed with `bcryptjs`. Candidate APIs strictly strip `sql_expected_query`, `sql_setup_script`, and hidden test case inputs/expected outputs.
- **SQL Isolation:** Every candidate SQL query passes a strict comment/literal-aware validator (single `SELECT` or `WITH ... SELECT` only; blocks DML/DDL, stacked queries, system catalogs, and application tables) and executes inside a rolled-back read-only transaction scoped exclusively to the question's dedicated schema.
- **Code Execution Isolation:** Local `process` mode runs Python (`-I -u`) and compiled Java (`-Xmx128m`) inside ephemeral temp directories with minimal sanitized environments, strict wall-clock timeouts, stdout/stderr caps, and static dangerous-API guards. For untrusted public internet deployments, set `CODE_EXEC_MODE=docker` to execute inside `--network none --memory=256m --cpus=0.5 --pids-limit=64` containers.
- **Full-Screen Monitoring Limitation:** Modern browsers prohibit websites from permanently locking full-screen or disabling OS shortcuts. This portal implements realistic monitoring via the Fullscreen, Page Visibility, and Focus APIs — logging exits and tab switches with timestamps for recruiter review rather than claiming cheat-proof enforcement.

---

## Database Schema (13 Tables)

1. `users`
2. `candidates`
3. `assessments`
4. `questions`
5. `question_test_cases`
6. `assessment_questions`
7. `assessment_sessions`
8. `candidate_answers`
9. `submissions`
10. `code_execution_results`
11. `sql_execution_results`
12. `violation_logs`
13. `assessment_results`
