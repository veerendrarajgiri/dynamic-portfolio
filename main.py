"""Dynamic Personal Portfolio & Admin Dashboard backend (FastAPI)."""

from __future__ import annotations

from pathlib import Path
from typing import Dict, List, Optional
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"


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


def _validate_optional_email(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if "@" not in cleaned or "." not in cleaned.split("@")[-1] or " " in cleaned:
        raise ValueError("Please provide a valid email address.")
    return cleaned


# ---------------------------------------------------------------------------
# Pydantic schemas
# ---------------------------------------------------------------------------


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
            {"id": 1, "name": "Python", "category": "Languages"},
            {"id": 2, "name": "C", "category": "Languages"},
            {"id": 3, "name": "HTML", "category": "Web & Backend"},
            {"id": 4, "name": "CSS", "category": "Web & Backend"},
            {"id": 5, "name": "JavaScript", "category": "Web & Backend"},
            {"id": 6, "name": "FastAPI", "category": "Web & Backend"},
            {"id": 7, "name": "Streamlit", "category": "Web & Backend"},
            {"id": 8, "name": "Git/GitHub", "category": "Tools"},
            {"id": 9, "name": "PyCharm", "category": "Tools"},
            {"id": 10, "name": "Onshape (3D Design)", "category": "Hardware & 3D"},
            {"id": 11, "name": "Bambu Lab Studio", "category": "Hardware & 3D"},
            {
                "id": 12,
                "name": "Electronics & Breadboard Prototyping",
                "category": "Hardware & 3D",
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
_next_project_id: int = max((p["id"] for p in portfolio_store["projects"]), default=0) + 1
_next_skill_id: int = max((s["id"] for s in portfolio_store["skills"]), default=0) + 1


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
    description="REST API backing the personal portfolio and integrated admin dashboard.",
    version="1.0.0",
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
# Portfolio REST API
# ---------------------------------------------------------------------------


@app.get("/api/portfolio", response_model=PortfolioResponse, tags=["Portfolio"])
def get_portfolio() -> Dict[str, object]:
    """Return the complete portfolio snapshot (profile, skills, projects, achievements)."""
    return portfolio_store


@app.put("/api/profile", response_model=Profile, tags=["Profile"])
def update_profile(payload: Profile) -> Dict[str, object]:
    """Update profile details and social links (GitHub, LinkedIn, Email)."""
    updated = payload.model_dump()
    portfolio_store["profile"] = updated
    return updated


# --- Projects ---


@app.post(
    "/api/projects",
    response_model=Project,
    status_code=status.HTTP_201_CREATED,
    tags=["Projects"],
)
def create_project(payload: ProjectCreate) -> Dict[str, object]:
    """Add a new project to the in-memory portfolio store."""
    global _next_project_id
    project = {"id": _next_project_id, **payload.model_dump()}
    _next_project_id += 1
    projects: List[dict] = portfolio_store["projects"]  # type: ignore[assignment]
    projects.append(project)
    return project


@app.put("/api/projects/{project_id}", response_model=Project, tags=["Projects"])
def update_project(project_id: int, payload: ProjectUpdate) -> Dict[str, object]:
    """Update an existing project by ID."""
    index = _find_project_index(project_id)
    updated = {"id": project_id, **payload.model_dump()}
    projects: List[dict] = portfolio_store["projects"]  # type: ignore[assignment]
    projects[index] = updated
    return updated


@app.delete("/api/projects/{project_id}", response_model=DeleteResponse, tags=["Projects"])
def delete_project(project_id: int) -> DeleteResponse:
    """Delete an existing project by ID."""
    index = _find_project_index(project_id)
    projects: List[dict] = portfolio_store["projects"]  # type: ignore[assignment]
    removed = projects.pop(index)
    return DeleteResponse(
        message=f"Deleted project '{removed['title']}'.",
        deleted_id=project_id,
    )


# --- Skills ---


@app.post(
    "/api/skills",
    response_model=Skill,
    status_code=status.HTTP_201_CREATED,
    tags=["Skills"],
)
def create_skill(payload: SkillCreate) -> Dict[str, object]:
    """Add a new skill to the in-memory portfolio store."""
    global _next_skill_id
    _ensure_unique_skill_name(payload.name)
    skill = {"id": _next_skill_id, **payload.model_dump()}
    _next_skill_id += 1
    skills: List[dict] = portfolio_store["skills"]  # type: ignore[assignment]
    skills.append(skill)
    return skill


@app.put("/api/skills/{skill_id}", response_model=Skill, tags=["Skills"])
def update_skill(skill_id: int, payload: SkillUpdate) -> Dict[str, object]:
    """Update an existing skill by ID."""
    index = _find_skill_index(skill_id)
    _ensure_unique_skill_name(payload.name, exclude_id=skill_id)
    updated = {"id": skill_id, **payload.model_dump()}
    skills: List[dict] = portfolio_store["skills"]  # type: ignore[assignment]
    skills[index] = updated
    return updated


@app.delete("/api/skills/{skill_id}", response_model=DeleteResponse, tags=["Skills"])
def delete_skill(skill_id: int) -> DeleteResponse:
    """Delete an existing skill by ID."""
    index = _find_skill_index(skill_id)
    skills: List[dict] = portfolio_store["skills"]  # type: ignore[assignment]
    removed = skills.pop(index)
    return DeleteResponse(
        message=f"Deleted skill '{removed['name']}'.",
        deleted_id=skill_id,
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
