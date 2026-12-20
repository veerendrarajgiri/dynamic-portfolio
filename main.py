"""Dynamic Personal Portfolio & Admin Dashboard backend (FastAPI)."""

from __future__ import annotations

import os
import secrets
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Set
from urllib.parse import urlparse

from fastapi import Depends, FastAPI, Header, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"

# Configure ADMIN_PASSWORD via environment variable (defaults to admin123 for local testing)
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "admin123")


# ---------------------------------------------------------------------------
# Validation helpers
# ---------------------------------------------------------------------------


def _require_non_empty(value: str, field_name: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_name} cannot be empty.")
    return cleaned


def _validate_optional_url(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    parsed = urlparse(cleaned)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("URL must start with http:// or https:// and include a valid host.")
    return cleaned


def _validate_email(value: str) -> str:
    cleaned = value.strip()
    if not cleaned or "@" not in cleaned or "." not in cleaned.split("@")[-1] or " " in cleaned:
        raise ValueError("Please provide a valid email address.")
    return cleaned


def _validate_optional_email(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    return _validate_email(cleaned)


# ---------------------------------------------------------------------------
# Pydantic schemas
# ---------------------------------------------------------------------------


class LoginRequest(BaseModel):
    password: str = Field(..., min_length=1, max_length=200)


class LoginResponse(BaseModel):
    token: str
    message: str


class MessageResponse(BaseModel):
    message: str


class SocialLinks(BaseModel):
    github: Optional[str] = Field(default=None, max_length=300)
    linkedin: Optional[str] = Field(default=None, max_length=300)
    email: Optional[str] = Field(default=None, max_length=200)

    @field_validator("github", "linkedin")
    @classmethod
    def check_urls(cls, value: Optional[str]) -> Optional[str]:
        return _validate_optional_url(value)

    @field_validator("email")
    @classmethod
    def check_email(cls, value: Optional[str]) -> Optional[str]:
        return _validate_optional_email(value)


class Profile(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    title: str = Field(..., min_length=1, max_length=160)
    bio: str = Field(..., min_length=1, max_length=600)
    location: str = Field(default="Bengaluru, India", max_length=100)
    availability: str = Field(default="Open to collaborations & internships", max_length=120)
    socials: SocialLinks = Field(default_factory=SocialLinks)

    @field_validator("name")
    @classmethod
    def check_name(cls, value: str) -> str:
        return _require_non_empty(value, "Name")

    @field_validator("title")
    @classmethod
    def check_title(cls, value: str) -> str:
        return _require_non_empty(value, "Title")

    @field_validator("bio")
    @classmethod
    def check_bio(cls, value: str) -> str:
        return _require_non_empty(value, "Bio")

    @field_validator("location", "availability")
    @classmethod
    def check_optional_text(cls, value: str) -> str:
        return value.strip()


class SkillBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    category: str = Field(default="General", min_length=1, max_length=50)

    @field_validator("name")
    @classmethod
    def check_name(cls, value: str) -> str:
        return _require_non_empty(value, "Skill name")

    @field_validator("category")
    @classmethod
    def check_category(cls, value: str) -> str:
        return _require_non_empty(value, "Category")


class SkillCreate(SkillBase):
    pass


class SkillUpdate(SkillBase):
    pass


class Skill(SkillBase):
    id: int


class ProjectBase(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)
    description: str = Field(..., min_length=1, max_length=800)
    tags: List[str] = Field(default_factory=list, max_length=12)
    link: Optional[str] = Field(default=None, max_length=400)
    status: str = Field(default="Completed", max_length=40)
    year: str = Field(default="2026", max_length=20)
    featured: bool = Field(default=False)

    @field_validator("title")
    @classmethod
    def check_title(cls, value: str) -> str:
        return _require_non_empty(value, "Project title")

    @field_validator("description")
    @classmethod
    def check_description(cls, value: str) -> str:
        return _require_non_empty(value, "Project description")

    @field_validator("tags")
    @classmethod
    def clean_tags(cls, value: List[str]) -> List[str]:
        cleaned: List[str] = []
        seen = set()
        for item in value:
            tag = str(item).strip()
            if tag and tag.lower() not in seen:
                cleaned.append(tag[:40])
                seen.add(tag.lower())
        return cleaned

    @field_validator("link")
    @classmethod
    def check_link(cls, value: Optional[str]) -> Optional[str]:
        return _validate_optional_url(value)

    @field_validator("status", "year")
    @classmethod
    def trim_meta(cls, value: str) -> str:
        return value.strip() or "Completed"


class ProjectCreate(ProjectBase):
    pass


class ProjectUpdate(ProjectBase):
    pass


class Project(ProjectBase):
    id: int


class Achievement(BaseModel):
    id: int
    title: str
    description: str
    organization: str
    date: str
    badge: str
    link: Optional[str] = None


class ContactRequestCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    email: str = Field(..., min_length=3, max_length=200)
    message: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("name")
    @classmethod
    def check_name(cls, value: str) -> str:
        return _require_non_empty(value, "Name")

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        return _validate_email(value)

    @field_validator("message")
    @classmethod
    def clean_message(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ContactRequest(BaseModel):
    id: int
    name: str
    email: str
    message: Optional[str] = None
    created_at: str


class ContactSubmitResponse(BaseModel):
    message: str
    request: ContactRequest


class PortfolioResponse(BaseModel):
    profile: Profile
    skills: List[Skill]
    projects: List[Project]
    achievements: List[Achievement]


class DeleteResponse(BaseModel):
    message: str
    deleted_id: int


# ---------------------------------------------------------------------------
# In-memory single source of truth (resets on server restart)
# ---------------------------------------------------------------------------


def _build_default_store() -> Dict[str, object]:
    return {
        "profile": {
            "name": "Veerendra S R",
            "title": "B.Tech AI & Data Science Student @ UVCE, Bengaluru",
            "bio": (
                "Building AI-powered web apps, exploring Python & FastAPI, "
                "and tinkering with electronics hardware and 3D design."
            ),
            "location": "Bengaluru, India",
            "availability": "Open to internships & collaborations",
            "socials": {
                "github": "https://github.com/veerendrarajgiri",
                "linkedin": None,
                "email": None,
            },
        },
        "skills": [
            # Languages
            {"id": 1, "name": "Python", "category": "Languages"},
            {"id": 2, "name": "C", "category": "Languages"},
            {"id": 3, "name": "JavaScript", "category": "Languages"},
            # Frontend
            {"id": 4, "name": "HTML & CSS", "category": "Frontend"},
            {"id": 5, "name": "Streamlit", "category": "Frontend"},
            # Backend & APIs
            {"id": 6, "name": "FastAPI", "category": "Backend & APIs"},
            {"id": 7, "name": "REST API Design", "category": "Backend & APIs"},
            {"id": 8, "name": "Authentication & Rate Limiting", "category": "Backend & APIs"},
            # AI & Data
            {"id": 9, "name": "Prompt Engineering", "category": "AI & Data"},
            {"id": 10, "name": "LLM & Vision API Integration", "category": "AI & Data"},
            # Security
            {"id": 11, "name": "Prompt-Injection Defense", "category": "Security"},
            # Tools & DevOps
            {"id": 12, "name": "Git & GitHub", "category": "Tools & DevOps"},
            {"id": 13, "name": "Render Deployment", "category": "Tools & DevOps"},
            # Hardware & Design
            {"id": 14, "name": "Onshape 3D Design", "category": "Hardware & Design"},
            {"id": 15, "name": "Bambu Lab Studio", "category": "Hardware & Design"},
            {
                "id": 16,
                "name": "Electronics & Breadboard Prototyping",
                "category": "Hardware & Design",
            },
        ],
        "projects": [
            {
                "id": 1,
                "title": "BANKISM: AI Banking Security Firewall",
                "description": (
                    "1st-semester DIY project built with a UVCE team to explore AI-assisted "
                    "banking security screening and anomaly detection. Deployed live on Streamlit "
                    "for interactive testing and demonstration."
                ),
                "tags": ["Python", "Streamlit", "AI Security", "Team Project"],
                "link": "https://ffin67ebhvyknnnvnd6znj.streamlit.app",
                "status": "Deployed",
                "year": "1st Sem",
                "featured": True,
            },
            {
                "id": 2,
                "title": "CircuitMan Breadboard Scanner",
                "description": (
                    "Breadboard-scanning web prototype powered by a YOLO pose-detection backend "
                    "(Backend BB) deployed on Render to assist in recognizing circuit layouts."
                ),
                "tags": ["Python", "YOLO", "Computer Vision", "Render"],
                "link": None,
                "status": "Prototype",
                "year": "2026",
                "featured": False,
            },
            {
                "id": 3,
                "title": "MQ-135 Gas Sensor Datasheet Report",
                "description": (
                    "Technical analysis covering sensor gas calibration curves, sensitivity "
                    "characteristics, and the Freundlich Absorption Theorem applied to air-quality sensing."
                ),
                "tags": ["Electronics", "Sensors", "Calibration", "Technical Report"],
                "link": None,
                "status": "Report",
                "year": "2026",
                "featured": False,
            },
        ],
        "achievements": [
            {
                "id": 1,
                "title": "45-Hour Summer Training & Internship Bootcamp",
                "description": "Completed an intensive 45-hour technical training and internship bootcamp.",
                "organization": "IISc Bengaluru",
                "date": "June 2026",
                "badge": "Bootcamp",
                "link": None,
            },
            {
                "id": 2,
                "title": "Google Cloud Learn with Communities",
                "description": "Completed AI & Cloud hands-on labs and earned skill badges.",
                "organization": "GDG on Campus UVCE",
                "date": "2026",
                "badge": "Cloud & AI",
                "link": None,
            },
            {
                "id": 3,
                "title": "Open Source Contribution — PR #308",
                "description": "Resolved merge conflicts and submitted PR #308 to UVCE-Marvel/git-task.",
                "organization": "UVCE-Marvel/git-task",
                "date": "2026",
                "badge": "Open Source",
                "link": "https://github.com/UVCE-Marvel/git-task/pull/308",
            },
        ],
    }


portfolio_store: Dict[str, object] = _build_default_store()
contact_requests: List[dict] = []
_admin_tokens: Set[str] = set()

_next_project_id: int = max((p["id"] for p in portfolio_store["projects"]), default=0) + 1
_next_skill_id: int = max((s["id"] for s in portfolio_store["skills"]), default=0) + 1
_next_contact_id: int = 1


# ---------------------------------------------------------------------------
# Auth & Lookup helpers
# ---------------------------------------------------------------------------


def _extract_bearer_token(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    return parts[1].strip() or None


def require_admin(authorization: Optional[str] = Header(default=None)) -> str:
    """Protect admin routes with an in-memory Bearer session token."""
    token = _extract_bearer_token(authorization)
    if not token or token not in _admin_tokens:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in as admin.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return token


def _find_project_index(project_id: int) -> int:
    projects: List[dict] = portfolio_store["projects"]  # type: ignore[assignment]
    for index, project in enumerate(projects):
        if project["id"] == project_id:
            return index
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Project with id {project_id} not found.",
    )


def _find_skill_index(skill_id: int) -> int:
    skills: List[dict] = portfolio_store["skills"]  # type: ignore[assignment]
    for index, skill in enumerate(skills):
        if skill["id"] == skill_id:
            return index
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Skill with id {skill_id} not found.",
    )


def _find_contact_index(req_id: int) -> int:
    for index, item in enumerate(contact_requests):
        if item["id"] == req_id:
            return index
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Contact request with id {req_id} not found.",
    )


def _ensure_unique_skill_name(name: str, exclude_id: Optional[int] = None) -> None:
    skills: List[dict] = portfolio_store["skills"]  # type: ignore[assignment]
    target = name.strip().lower()
    for skill in skills:
        if exclude_id is not None and skill["id"] == exclude_id:
            continue
        if skill["name"].strip().lower() == target:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Skill '{name.strip()}' already exists.",
            )


# ---------------------------------------------------------------------------
# FastAPI application
# ---------------------------------------------------------------------------

app = FastAPI(
    title="Veerendra S R — Dynamic Portfolio API",
    description="REST API backing the personal portfolio and password-protected admin dashboard.",
    version="2.0.0",
)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    """Return concise, human-friendly validation messages with HTTP 400."""
    messages = []
    for err in exc.errors():
        loc = [str(part) for part in err.get("loc", []) if part != "body"]
        field_label = ".".join(loc) if loc else "request"
        msg = err.get("msg", "Invalid value.").replace("Value error, ", "")
        messages.append(f"{field_label}: {msg}")
    return JSONResponse(
        status_code=status.HTTP_400_BAD_REQUEST,
        content={"detail": "; ".join(messages) or "Invalid request payload."},
    )


# ---------------------------------------------------------------------------
# Admin Authentication
# ---------------------------------------------------------------------------


@app.post("/api/admin/login", response_model=LoginResponse, tags=["Auth"])
def admin_login(payload: LoginRequest) -> LoginResponse:
    """Validate admin password against ADMIN_PASSWORD and issue a session token."""
    if not secrets.compare_digest(payload.password, ADMIN_PASSWORD):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect password. Please try again.",
        )
    token = secrets.token_urlsafe(32)
    _admin_tokens.add(token)
    return LoginResponse(token=token, message="Signed in successfully.")


@app.post("/api/admin/logout", response_model=MessageResponse, tags=["Auth"])
def admin_logout(authorization: Optional[str] = Header(default=None)) -> MessageResponse:
    """Revoke the current admin session token if provided."""
    token = _extract_bearer_token(authorization)
    if token:
        _admin_tokens.discard(token)
    return MessageResponse(message="Signed out.")


@app.get("/api/admin/verify", response_model=MessageResponse, tags=["Auth"])
def admin_verify(_token: str = Depends(require_admin)) -> MessageResponse:
    """Verify whether the current Bearer session token is valid."""
    return MessageResponse(message="Session valid.")


# ---------------------------------------------------------------------------
# Public Portfolio API
# ---------------------------------------------------------------------------


@app.get("/api/portfolio", response_model=PortfolioResponse, tags=["Portfolio"])
def get_portfolio() -> Dict[str, object]:
    """Return the complete public portfolio snapshot (profile, skills, projects, achievements)."""
    return portfolio_store


# ---------------------------------------------------------------------------
# Protected Profile, Projects & Skills API
# ---------------------------------------------------------------------------


@app.put("/api/profile", response_model=Profile, tags=["Profile"])
def update_profile(
    payload: Profile, _token: str = Depends(require_admin)
) -> Dict[str, object]:
    """Update profile details and social links (admin-protected)."""
    updated = payload.model_dump()
    portfolio_store["profile"] = updated
    return updated


@app.post(
    "/api/projects",
    response_model=Project,
    status_code=status.HTTP_201_CREATED,
    tags=["Projects"],
)
def create_project(
    payload: ProjectCreate, _token: str = Depends(require_admin)
) -> Dict[str, object]:
    """Add a new project (admin-protected)."""
    global _next_project_id
    project = {"id": _next_project_id, **payload.model_dump()}
    _next_project_id += 1
    projects: List[dict] = portfolio_store["projects"]  # type: ignore[assignment]
    projects.append(project)
    return project


@app.put("/api/projects/{project_id}", response_model=Project, tags=["Projects"])
def update_project(
    project_id: int,
    payload: ProjectUpdate,
    _token: str = Depends(require_admin),
) -> Dict[str, object]:
    """Update an existing project by ID (admin-protected)."""
    index = _find_project_index(project_id)
    updated = {"id": project_id, **payload.model_dump()}
    projects: List[dict] = portfolio_store["projects"]  # type: ignore[assignment]
    projects[index] = updated
    return updated


@app.delete("/api/projects/{project_id}", response_model=DeleteResponse, tags=["Projects"])
def delete_project(
    project_id: int, _token: str = Depends(require_admin)
) -> DeleteResponse:
    """Delete an existing project by ID (admin-protected)."""
    index = _find_project_index(project_id)
    projects: List[dict] = portfolio_store["projects"]  # type: ignore[assignment]
    removed = projects.pop(index)
    return DeleteResponse(
        message=f"Deleted project '{removed['title']}'.",
        deleted_id=project_id,
    )


@app.post(
    "/api/skills",
    response_model=Skill,
    status_code=status.HTTP_201_CREATED,
    tags=["Skills"],
)
def create_skill(
    payload: SkillCreate, _token: str = Depends(require_admin)
) -> Dict[str, object]:
    """Add a new skill with name and category (admin-protected)."""
    global _next_skill_id
    _ensure_unique_skill_name(payload.name)
    skill = {"id": _next_skill_id, **payload.model_dump()}
    _next_skill_id += 1
    skills: List[dict] = portfolio_store["skills"]  # type: ignore[assignment]
    skills.append(skill)
    return skill


@app.put("/api/skills/{skill_id}", response_model=Skill, tags=["Skills"])
def update_skill(
    skill_id: int,
    payload: SkillUpdate,
    _token: str = Depends(require_admin),
) -> Dict[str, object]:
    """Update an existing skill by ID (admin-protected)."""
    index = _find_skill_index(skill_id)
    _ensure_unique_skill_name(payload.name, exclude_id=skill_id)
    updated = {"id": skill_id, **payload.model_dump()}
    skills: List[dict] = portfolio_store["skills"]  # type: ignore[assignment]
    skills[index] = updated
    return updated


@app.delete("/api/skills/{skill_id}", response_model=DeleteResponse, tags=["Skills"])
def delete_skill(
    skill_id: int, _token: str = Depends(require_admin)
) -> DeleteResponse:
    """Delete an existing skill by ID (admin-protected)."""
    index = _find_skill_index(skill_id)
    skills: List[dict] = portfolio_store["skills"]  # type: ignore[assignment]
    removed = skills.pop(index)
    return DeleteResponse(
        message=f"Deleted skill '{removed['name']}'.",
        deleted_id=skill_id,
    )


# ---------------------------------------------------------------------------
# Contact Form / Requests Inbox API
# ---------------------------------------------------------------------------


@app.post(
    "/api/contact",
    response_model=ContactSubmitResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Contact"],
)
def submit_contact_request(payload: ContactRequestCreate) -> ContactSubmitResponse:
    """Public endpoint to submit a 'Get in Touch' contact request."""
    global _next_contact_id
    entry = {
        "id": _next_contact_id,
        "name": payload.name,
        "email": payload.email,
        "message": payload.message,
        "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    _next_contact_id += 1
    contact_requests.append(entry)
    return ContactSubmitResponse(
        message="Thanks for reaching out! Your message has been sent.",
        request=ContactRequest(**entry),
    )


@app.get("/api/contact", response_model=List[ContactRequest], tags=["Contact"])
def list_contact_requests(_token: str = Depends(require_admin)) -> List[dict]:
    """Return all submitted contact requests (newest first, admin-protected)."""
    return list(reversed(contact_requests))


@app.delete("/api/contact/{req_id}", response_model=DeleteResponse, tags=["Contact"])
def delete_contact_request(
    req_id: int, _token: str = Depends(require_admin)
) -> DeleteResponse:
    """Dismiss/delete a submitted contact request (admin-protected)."""
    index = _find_contact_index(req_id)
    removed = contact_requests.pop(index)
    return DeleteResponse(
        message=f"Deleted request from '{removed['name']}'.",
        deleted_id=req_id,
    )


# ---------------------------------------------------------------------------
# Health & Static Frontend Routes
# ---------------------------------------------------------------------------


@app.get("/health", tags=["System"])
def health_check() -> Dict[str, str]:
    """Lightweight health check endpoint for Render."""
    return {"status": "ok"}


app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/", include_in_schema=False)
def serve_portfolio() -> FileResponse:
    """Serve the public portfolio page."""
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/admin", include_in_schema=False)
def serve_admin() -> FileResponse:
    """Serve the integrated admin dashboard."""
    return FileResponse(STATIC_DIR / "admin.html")
