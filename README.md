# Veerendra S R — Dynamic Personal Portfolio & Admin Dashboard

A minimal, responsive personal portfolio website paired with an integrated administrative dashboard. Built with **FastAPI**, **Pydantic**, and vanilla **HTML/CSS/JavaScript**, served from a single origin so both pages run on one URL with zero CORS configuration.

---

## Architecture

```text
veerendra-portfolio/
├── main.py              # FastAPI app, Pydantic models, in-memory store, REST API & static routes
├── requirements.txt     # Python dependencies (fastapi, uvicorn, pydantic)
├── render.yaml          # One-click Render Blueprint deployment config
├── README.md            # Project documentation
└── static/
    ├── index.html       # Public portfolio page (served at /)
    ├── admin.html       # Admin dashboard (served at /admin)
    ├── styles.css       # Shared dark-mode Bento Grid design system
    ├── background.js    # Interactive space canvas (stars, constellations, moon, rocket, asteroids, ripples)
    ├── portfolio.js     # Live data fetcher & renderer for /
    └── admin.js         # CRUD controller for /admin
```

- **Single server, zero CORS issues:** `main.py` mounts `static/` at `/static`, serves `static/index.html` at `/`, and serves `static/admin.html` at `/admin`. All API calls are same-origin (`fetch('/api/...')`).
- **Single source of truth:** Both `/` and `/admin` read and mutate the same in-memory Python dictionary (`portfolio_store`) in `main.py`.
- **Input validation:** All request payloads are validated with Pydantic v2 models (non-empty trimmed strings, valid `http://`/`https://` URLs, basic email checks, duplicate skill protection). Validation errors return clear HTTP `400` responses; missing IDs return HTTP `404`.
- **Interactive API docs:** FastAPI automatically exposes Swagger UI at `/docs` and OpenAPI JSON at `/openapi.json`.

---

## Design System

- **Palette:** Background `#0A0A0A`, card surface `#141414`, border `#262626`, primary text `#EDEDED`, muted text `#A1A1AA`, accent `#10B981` (emerald green).
- **Typography:** `Inter` for UI/headings and `JetBrains Mono` for tech tags, badges, and admin labels (via Google Fonts).
- **Layout:** Responsive Bento Grid (`max-width: 1000px`, `24px` card padding, crisp `1px` borders with subtle hover highlights).

---

## REST API Endpoints

| Method | Endpoint | Description | Success | Error Codes |
| :--- | :--- | :--- | :---: | :---: |
| `GET` | `/api/portfolio` | Return profile, skills, projects, and achievements | `200 OK` | — |
| `PUT` | `/api/profile` | Update profile fields and social links (GitHub, LinkedIn, Email) | `200 OK` | `400` |
| `POST` | `/api/projects` | Add a new project | `201 Created` | `400` |
| `PUT` | `/api/projects/{project_id}` | Update an existing project | `200 OK` | `400`, `404` |
| `DELETE` | `/api/projects/{project_id}` | Delete a project | `200 OK` | `404` |
| `POST` | `/api/skills` | Add a new skill (rejects duplicates case-insensitively) | `201 Created` | `400` |
| `PUT` | `/api/skills/{skill_id}` | Update an existing skill | `200 OK` | `400`, `404` |
| `DELETE` | `/api/skills/{skill_id}` | Delete a skill | `200 OK` | `404` |
| `GET` | `/health` | Lightweight health check endpoint | `200 OK` | — |

### Example Request Bodies

**Create / Update Project (`POST /api/projects`):**
```json
{
  "title": "Smart Weather Node",
  "description": "ESP32 sensor node streaming telemetry to a FastAPI dashboard.",
  "tags": ["Python", "FastAPI", "ESP32"],
  "link": "https://github.com/veerendrarajgiri",
  "status": "Prototype",
  "year": "2026",
  "featured": false
}
```

**Create / Update Skill (`POST /api/skills`):**
```json
{
  "name": "Docker",
  "category": "Tools"
}
```

---

## Local Setup

1. **Navigate to the project folder:**
   ```bash
   cd veerendra-portfolio
   ```

2. **(Recommended) Create and activate a virtual environment:**
   - **Windows (PowerShell):**
     ```powershell
     python -m venv .venv
     .venv\Scripts\Activate.ps1
     ```
   - **macOS / Linux:**
     ```bash
     python3 -m venv .venv
     source .venv/bin/activate
     ```

3. **Install dependencies:**
   ```bash
   pip install -r requirements.txt
   ```

4. **Start the development server:**
   ```bash
   uvicorn main:app --reload
   ```

5. **Open in your browser:**
   - Public Portfolio: `http://127.0.0.1:8000/`
   - Admin Dashboard: `http://127.0.0.1:8000/admin`
   - API Docs (Swagger UI): `http://127.0.0.1:8000/docs`

---

## Deploying to Render

This repository includes a ready-to-use `render.yaml` Blueprint.

### Option A: Blueprint Deploy
1. Push this directory to a GitHub repository.
2. In the [Render Dashboard](https://dashboard.render.com/), click **New → Blueprint** and select your repository.
3. Render automatically reads `render.yaml` and deploys the web service.

### Option B: Manual Web Service
1. Click **New → Web Service** and connect your GitHub repository.
2. Use these settings:
   - **Runtime:** Python 3
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
   - **Plan:** Free
3. Click **Create Web Service**.

---

## Known Limitations

- **Ephemeral In-Memory Storage:** Because there is no database, any projects, skills, or profile edits added via `/admin` live only in process memory. Whenever the server restarts, redeploys, or spins down due to inactivity on Render's free tier, all data resets to the default pre-filled portfolio in `main.py`.
- **Single-Worker Assumption:** Running multiple Uvicorn workers (`--workers > 1`) would give each worker its own separate in-memory dictionary. Keep a single worker unless backed by a shared database (e.g., SQLite, PostgreSQL, or Redis).
- **No Authentication on `/admin`:** The admin dashboard is intentionally open for easy demonstration and personal local use. Before using it for a permanent public portfolio, add authentication (such as HTTP Basic Auth, session login, or an API key / token check) to `/admin` and all mutating `/api/*` routes.
