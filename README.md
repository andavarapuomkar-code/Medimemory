# MediMemory — Personal Digital Medical-Record Management Platform

> **"Your Health Records. One Secure Memory."**

MediMemory is a full-stack healthcare information management platform designed to help users securely organize, verify, and interact with their personal medical documents, medications, appointments, family health profiles, chronological health events, and emergency medical card in one centralized dashboard.

---

## 1. Architecture Overview

MediMemory follows a modular client–server architecture with clear separation between the React/TypeScript frontend and the FastAPI/SQLAlchemy backend, plus an isolated frontend mock service layer (`frontend/src/services/mock/`) for offline UI demonstrations:

```
┌────────────────────────────────────────────────────────────────────┐
│                    React + TypeScript + Vite                       │
│  Auth (Supabase SDK / Demo) • Dashboard • Documents • AI & Voice   │
│  Medications • Appointments • Family • Timeline • Emergency Card   │
└──────────────────────────────┬─────────────────────────────────────┘
                               │ Axios + Bearer Token (JWT / Demo)
                               ▼
┌────────────────────────────────────────────────────────────────────┐
│                     FastAPI Backend (Python)                       │
│  • Token Validation (Supabase JWT / API or HMAC Demo Token)        │
│  • Document Processor (PyPDF + Pillow + Tesseract OCR fallback)    │
│  • Fernet Encryption for extracted text & verified text chunks     │
│  • Verified-Only RAG (Ephemeral SQLite FTS5 + OpenAI API)          │
│  • ElevenLabs STT/TTS Voice Pipeline                               │
│  • APScheduler Medication Reminder Engine                          │
│  • Optional Neo4j Graph Sync (non-mandatory)                       │
└──────────────────────────────┬─────────────────────────────────────┘
                               │ SQLAlchemy ORM (Owner-scoped queries)
                               ▼
┌────────────────────────────────────────────────────────────────────┐
│         SQLite (local prototype) / PostgreSQL (production)         │
└────────────────────────────────────────────────────────────────────┘
```

### Two Supported Operating Modes

1. **Real Integration Mode (`DEMO_MODE=false`)**:
   - Supabase Authentication issues and validates real user JWTs.
   - OpenAI API generates grounded responses strictly from verified, Fernet-decrypted document chunks.
   - ElevenLabs handles Speech-to-Text and Text-to-Speech.
   - Tesseract OCR extracts text from uploaded PNG/JPEG images and image-only PDF pages.
2. **Local Demonstration Mode (`DEMO_MODE=true`)**:
   - Allows immediate evaluation when external API keys (Supabase, OpenAI, ElevenLabs) are not configured.
   - Supports both **FastAPI + SQLite Demo Mode** (`POST /api/auth/demo-session` with HMAC-signed tokens) and **Frontend Offline Demo Data Mode** (`frontend/src/services/mock/`) clearly labeled `"Demo data"`.
   - Never pretends a demo login is real Supabase authentication or a mock reply is an OpenAI response.

---

## 2. Features

- **Authentication & Session Security**: Supabase email/password registration, login, password reset, session restoration, token expiration handling, and clearly separated Local Demonstration Mode.
- **Health Dashboard**: Live statistics for medical documents, active medications, upcoming appointments, family profiles, quick actions, and recent timeline preview.
- **Medical Document Management**:
  - Drag-and-drop upload for PDF, PNG, and JPEG with server-side magic-byte & structural validation (`pypdf`, `Pillow`) and configurable size limits.
  - PyPDF text extraction with page references and Tesseract OCR fallback for scanned/image-only pages.
  - Dedicated **Extracted Text Review** editor with **Save Corrections** and **Verify Document** controls.
  - **Verification Gate**: Only documents marked `Verified` are chunked, Fernet-encrypted, and eligible for AI/Voice retrieval.
- **AI Medical Assistant**:
  - Conversational Q&A in **English**, **Telugu**, and **Hindi** grounded strictly in the authenticated user's verified records.
  - Displays supporting document names, dates, page references, and excerpts.
  - Refuses to diagnose conditions, prescribe medicines, or recommend dosage changes.
- **Voice Assistant**:
  - Browser `MediaRecorder` audio capture, audio file upload, waveform animation, and ElevenLabs STT/TTS pipeline (with clearly labeled browser Web Speech demo fallback when ElevenLabs is unconfigured).
- **Medications & APScheduler Reminders**: Add, edit, discontinue medications; schedule non-duplicate reminders (`daily`, `weekdays`, `weekly`) that trigger in-app notifications.
- **Appointments, Family Profiles, Health Timeline, Emergency Card, Notifications & Audit Log**: Full CRUD with strict owner-based authorization checks on every endpoint.

---

## 3. Technology Stack

- **Frontend**: React 18, TypeScript, Vite, Axios, Supabase JS SDK, Lucide React, Custom Responsive CSS.
- **Backend**: Python, FastAPI, Pydantic v2, SQLAlchemy 2.x, Uvicorn, PyJWT, Cryptography (Fernet), PyPDF, Pillow, PyTesseract, OpenAI SDK, HTTPX (ElevenLabs), APScheduler, Neo4j driver (optional).
- **Database**: SQLite (default local prototype) with PostgreSQL compatibility via `DATABASE_URL`.

---

## 4. Folder Structure

```
medimemory2/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── models.py
│   │   ├── schemas.py
│   │   ├── security.py
│   │   ├── dependencies.py
│   │   ├── routes/
│   │   └── services/
│   ├── tests/
│   │   └── test_medimemory.py
│   ├── uploads/
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── contexts/
│   │   ├── pages/
│   │   ├── services/
│   │   │   └── mock/
│   │   ├── types/
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   └── index.css
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   └── .env.example
├── README.md
└── .gitignore
```

---

## 5. Prerequisites

- **Python** 3.11+ (tested on Python 3.14)
- **Node.js** 18+ and **npm**
- **Tesseract OCR** (optional, required for server-side image/scanned-PDF OCR)

---

## 6. Setup & Configuration

### A. Generate a Fernet Encryption Key

Run the following command to generate a 32-byte URL-safe base64 Fernet key:

```bash
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Store the output in `backend/.env` as `ENCRYPTION_KEY=...` (mandatory when `DEMO_MODE=false`).

### B. Backend Setup

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
```

Edit `backend/.env`:
- `DATABASE_URL`: Leave `sqlite:///./medimemory.db` for local prototype or set a PostgreSQL URL (`postgresql+psycopg2://user:pass@host:5432/medimemory`).
- `DEMO_MODE`: `true` for local demo mode, `false` for strict production integrations.
- `SUPABASE_URL`, `SUPABASE_KEY`, `SUPABASE_JWT_SECRET`: Required for real Supabase token verification.
- `OPENAI_API_KEY`, `OPENAI_MODEL`: Required for OpenAI RAG answers.
- `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`: Required for ElevenLabs STT/TTS.
- `ENCRYPTION_KEY`: Your generated Fernet key.

Start the FastAPI backend:

```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Interactive Swagger API documentation is available at:
- `http://localhost:8000/docs`
- `http://localhost:8000/health`

### C. Frontend Setup

```bash
cd frontend
npm install
cp .env.example .env
```

Edit `frontend/.env` if connecting to Supabase:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_API_URL=http://localhost:8000`

Start the development server:

```bash
npm run dev
```

Open `http://localhost:5173` in your browser.

### D. Tesseract OCR Installation (Optional)

- **Windows**: Install from UB Mannheim Tesseract builds and add `C:\Program Files\Tesseract-OCR` to your system `PATH`.
- **macOS**: `brew install tesseract`
- **Ubuntu/Debian**: `sudo apt-get install tesseract-ocr`

If Tesseract is not installed, MediMemory handles image uploads gracefully and lets you enter or edit extracted text manually in the Document Review screen before verifying.

---

## 7. Running Automated Tests

### Backend Tests

```bash
cd backend
python -m unittest discover -s tests -v
```

Tests verify:
- Health check and authentication protection (401 on missing/invalid tokens)
- File magic-byte validation, corrupted file rejection, and upload size limits
- Fernet encryption at rest in SQLite (no plaintext stored in database)
- Verification gate (unverified documents excluded from AI retrieval)
- Cross-user data isolation (User B cannot access, verify, query, or delete User A's records)
- Full E2E workflows for Documents + AI RAG and Medications + Reminders + Appointments + Family + Timeline + Emergency Card + Audit logs

### Frontend Build Verification

```bash
cd frontend
npm run build
```

---

## 8. Scheduler Behavior on Restart

Medication reminders are persisted in the `medication_reminders` database table. Whenever the FastAPI backend starts (`lifespan` startup hook), `start_scheduler()` queries all enabled reminders linked to `Active` medications and registers deterministic job IDs (`reminder_<id>`) with `replace_existing=True` to avoid duplicate jobs.

---

## 9. Known Limitations

- **Notifications**: Medication reminders deliver in-app notifications; browser Web Push, email, or SMS delivery require external provider configuration.
- **Tesseract OCR**: Requires the native `tesseract` binary on system `PATH` for automated image/scanned-PDF OCR.
- **Retrieval Layer**: Uses ephemeral in-memory SQLite FTS5 over decrypted verified chunks for the prototype so no plaintext is indexed on disk; vector embeddings can be swapped into `VerifiedRecordRetriever` in `backend/app/services/rag.py`.
- **Medical Disclaimer**: MediMemory is an academic/prototype health-record organization tool and is not a certified medical device or HIPAA-audited production deployment.

---

## 10. Deploying to Vercel

### Recommended Setup: Frontend on Vercel + Persistent Backend on Render

Because MediMemory runs a continuous **APScheduler** background worker for scheduled medication reminders and stores uploaded documents locally, the cleanest production architecture is:

1. **Deploy the Backend on Render** (using the included `render.yaml` & `backend/Procfile`):
   - Connect your GitHub repo (`andavarapuomkar-code/Medimemory`) on https://render.com (**New → Blueprint** or **Web Service** with root directory `backend`).
   - Add environment variables: `SUPABASE_URL`, `SUPABASE_KEY`, `DATABASE_URL` (e.g. your Supabase Postgres connection string), `ENCRYPTION_KEY`, `SMTP_USER`, `SMTP_PASSWORD`, `DEMO_MODE=false`, and `CORS_ORIGINS=https://your-vercel-app.vercel.app`.
   - Copy your Render backend URL (e.g. `https://medimemory-api.onrender.com`).

2. **Deploy the Frontend on Vercel**:
   - Import `andavarapuomkar-code/Medimemory` on https://vercel.com/new.
   - Set **Root Directory** to **`frontend`** (`frontend/vercel.json` is already configured with SPA fallback rewrites).
   - Add Vercel Environment Variables:
     - `VITE_SUPABASE_URL`
     - `VITE_SUPABASE_PUBLISHABLE_KEY`
     - `VITE_API_URL=https://medimemory-api.onrender.com`
   - Click **Deploy**.

3. **Allow Your Vercel URL in Supabase**:
   - In Supabase Dashboard → **Authentication → URL Configuration**, add your Vercel URL (`https://your-app.vercel.app` and `https://your-app.vercel.app/**`) to **Site URL** and **Redirect URLs**.

### Alternative: Backend Serverless on Vercel
`backend/vercel.json` and `backend/api/index.py` are also included if you want to deploy `backend` as a second Vercel project (Root Directory: `backend`). Note that Vercel Serverless functions are stateless: set `DATABASE_URL` to a hosted PostgreSQL database (such as Supabase Postgres), and note that `APScheduler` background cron jobs do not persist between serverless invocations.
