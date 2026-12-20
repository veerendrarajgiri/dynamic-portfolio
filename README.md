# Veerendra S R — Dynamic Personal Portfolio & Admin Dashboard

A minimal, responsive personal portfolio website paired with a **password-protected** administrative dashboard, **Dark / White theme toggle with Sunrise/Sunset transition**, **categorized skill badges**, **scroll-reveal animations**, and a **Get in Touch** contact inbox. Built with **FastAPI**, **Pydantic**, and vanilla **HTML/CSS/JavaScript**, served from a single origin with zero CORS configuration.

---

## Architecture

```text
veerendra-portfolio/
├── main.py              # FastAPI app, Bearer token auth, Pydantic models, in-memory store & routes
├── requirements.txt     # Python dependencies (fastapi, uvicorn, pydantic)
├── render.yaml          # One-click Render Blueprint deployment config
├── .gitignore           # Excludes caches, virtualenvs, secrets, and IDE files
├── README.md            # Project documentation
└── static/
    ├── index.html       # Public portfolio page (served at /)
    ├── admin.html       # Password-protected admin dashboard (served at /admin)
    ├── styles.css       # Shared Dark/Light CSS variable theme, hero & scroll reveals
    ├── theme.js         # Sun/Moon theme toggle persisted in localStorage
    ├── background.js    # Dark: space canvas · Light: daytime sky · Sunrise/Sunset transition
    ├── portfolio.js     # Live data loader, IntersectionObserver reveals & contact form
    └── admin.js         # Auth session, CRUD controller & contact requests inbox
```

- **Single server, zero CORS issues:** `main.py` mounts `static/` at `/static`, serves `static/index.html` at `/`, and serves `static/admin.html` at `/admin`. All API calls are same-origin (`fetch('/api/...')`).
- **In-memory source of truth:** Profile, projects, skills (`name` & `category`), achievements, contact requests, and admin session tokens all live in memory in `main.py`.
- **Password-protected `/admin`:** Controlled via the `ADMIN_PASSWORD` environment variable (defaults to `admin123` for local testing). `POST /api/admin/login` issues an in-memory Bearer token required on all mutating endpoints and on the contact requests inbox.

---

## Design & Interactive Features

- **Dark / Light Theme Toggle:** Persisted in `localStorage` (`portfolio-theme`) with a Sun/Moon button in the navbar.
  - **Dark Mode:** `#0A0A0A` background, frosted dark cards (`rgba(20, 20, 20, 0.78)`), emerald `#10B981` accent, and the full interactive space canvas (3D twinkling starfield, cursor glow + constellation lines, orbiting crescent moon, shooting stars, vector rocket launch, accumulating asteroids with zero-G repel, click-to-ping ripple).
  - **Light Mode:** Soft airy sky (`#F0F7FF` → `#FFFFFF`), frosted white cards (`rgba(255, 255, 255, 0.78)`), subtle `#DCE6F2` borders, dark slate `#0F172A` text, slow-moving sun with diagonal volumetric light rays, dense layered interactive clouds that part gently around the cursor, and periodic silhouette bird flocks.
  - **Smooth Sunrise / Sunset Transition:** Toggling between Dark Mode and White Mode animates a ~1.2s horizon wash while the sun rises/sets and stars/moon/clouds cross-fade cleanly.
- **Categorized Skill Badges:** 16 pre-filled skills organized into 7 clean category cards (`Languages`, `Frontend`, `Backend & APIs`, `AI & Data`, `Security`, `Tools & DevOps`, `Hardware & Design`) displayed as crisp pill badges.
- **Scroll-Reveal Animations:** `IntersectionObserver` slides cards in alternating left/right and reveals section headings left-to-right (respects `prefers-reduced-motion`).
- **Get in Touch → Admin Requests Inbox:** Public contact form (`POST /api/contact`) delivers messages directly to the **Requests** tab inside `/admin`.

---

## REST API Endpoints

| Method | Endpoint | Auth | Description | Success | Error Codes |
| :--- | :--- | :---: | :--- | :---: | :---: |
| `GET` | `/api/portfolio` | Public | Return profile, skills, projects, and achievements | `200 OK` | — |
| `POST` | `/api/contact` | Public | Submit a "Get in Touch" contact request | `201 Created` | `400` |
| `POST` | `/api/admin/login` | Public | Validate `ADMIN_PASSWORD` and return Bearer token | `200 OK` | `401` |
| `POST` | `/api/admin/logout` | Optional | Revoke the current Bearer session token | `200 OK` | — |
| `GET` | `/api/admin/verify` | Bearer | Check whether the current session token is valid | `200 OK` | `401` |
| `PUT` | `/api/profile` | Bearer | Update profile fields and social links | `200 OK` | `400`, `401` |
| `POST` | `/api/projects` | Bearer | Add a new project | `201 Created` | `400`, `401` |
| `PUT` | `/api/projects/{project_id}` | Bearer | Update an existing project | `200 OK` | `400`, `401`, `404` |
| `DELETE` | `/api/projects/{project_id}` | Bearer | Delete a project | `200 OK` | `401`, `404` |
| `POST` | `/api/skills` | Bearer | Add a new skill (`name`, `category`) | `201 Created` | `400`, `401` |
| `PUT` | `/api/skills/{skill_id}` | Bearer | Update an existing skill | `200 OK` | `400`, `401`, `404` |
| `DELETE` | `/api/skills/{skill_id}` | Bearer | Delete a skill | `200 OK` | `401`, `404` |
| `GET` | `/api/contact` | Bearer | List all submitted contact requests (newest first) | `200 OK` | `401` |
| `DELETE` | `/api/contact/{req_id}` | Bearer | Dismiss/delete a contact request | `200 OK` | `401`, `404` |
| `GET` | `/health` | Public | Lightweight health check endpoint | `200 OK` | — |

---

## Local Setup

1. **Install dependencies:**
   ```bash
   pip install -r requirements.txt
   ```

2. **(Optional) Set a custom admin password:**
   - **Windows (PowerShell):**
     ```powershell
     $env:ADMIN_PASSWORD = "your-strong-password"
     ```
   - **macOS / Linux:**
     ```bash
     export ADMIN_PASSWORD="your-strong-password"
     ```
   If omitted, the default local fallback password is `admin123`.

3. **Start the server:**
   ```bash
   uvicorn main:app --reload
   ```

4. **Open in your browser:**
   - Public Portfolio: `http://127.0.0.1:8000/`
   - Admin Dashboard: `http://127.0.0.1:8000/admin`
   - API Docs (Swagger UI): `http://127.0.0.1:8000/docs`

---

## Deploying to Render

1. Push this repository to GitHub (`veerendrarajgiri/dynamic-portfolio`).
2. Create a Web Service on [Render](https://dashboard.render.com/) (or deploy via Blueprint using `render.yaml`):
   - **Runtime:** Python 3
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
   - **Environment Variable:** Set `ADMIN_PASSWORD` to a strong secret password.
   - **Plan:** Free

---

## Known Limitations

- **Ephemeral In-Memory Storage:** Because there is no database, all projects, skills, profile edits, contact requests, and active admin sessions live only in process memory. When the server restarts, redeploys, or spins down on Render's free tier, all data resets to the default pre-filled portfolio in `main.py` and you will need to sign in again.
- **Single-Worker Assumption:** Running multiple Uvicorn workers (`--workers > 1`) would isolate memory per worker. Keep a single worker unless backed by a shared database (e.g., PostgreSQL or Redis).
