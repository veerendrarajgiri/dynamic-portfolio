/* Admin Dashboard controller — Bearer auth, CRUD for projects/skills/profile,
   and incoming Contact Requests inbox */

(function () {
  "use strict";

  const TOKEN_KEY = "admin_session_token";

  const state = {
    token: null,
    portfolio: null,
    requests: [],
    editingProjectId: null,
    editingSkillId: null,
    confirmDeleteProjectId: null,
    confirmDeleteSkillId: null,
    confirmDeleteRequestId: null,
    feedbackTimer: null,
  };

  const CATEGORY_ORDER = [
    "Languages",
    "Frontend",
    "Backend & APIs",
    "AI & Data",
    "Security",
    "Tools & DevOps",
    "Hardware & Design",
  ];

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatTimestamp(iso) {
    if (!iso) return "";
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    return parsed.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function showBanner(message, type = "success") {
    const banner = document.getElementById("feedback-banner");
    const text = document.getElementById("feedback-text");

    if (state.feedbackTimer) clearTimeout(state.feedbackTimer);

    banner.className = `feedback-banner ${type === "error" ? "feedback-error" : "feedback-success"}`;
    banner.setAttribute("role", type === "error" ? "alert" : "status");
    text.textContent = message;
    banner.hidden = false;

    if (type === "success") {
      state.feedbackTimer = setTimeout(() => {
        banner.hidden = true;
      }, 4500);
    }
  }

  function setFormError(elementId, message) {
    const el = document.getElementById(elementId);
    if (!message) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    el.textContent = message;
    el.hidden = false;
  }

  function saveToken(token) {
    state.token = token;
    try {
      if (token) window.sessionStorage.setItem(TOKEN_KEY, token);
      else window.sessionStorage.removeItem(TOKEN_KEY);
    } catch (_) {
      // Ignore storage errors
    }
  }

  function readSavedToken() {
    try {
      return window.sessionStorage.getItem(TOKEN_KEY) || null;
    } catch (_) {
      return null;
    }
  }

  function showLoginView(message = "") {
    document.getElementById("login-view").hidden = false;
    document.getElementById("dashboard-view").hidden = true;
    setFormError("login-error", message);
    document.getElementById("login-password").focus();
  }

  function showDashboardView() {
    document.getElementById("login-view").hidden = true;
    document.getElementById("dashboard-view").hidden = false;
    setFormError("login-error", "");
  }

  async function apiRequest(url, options = {}) {
    const headers = {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    };

    if (state.token && !options.skipAuth) {
      headers.Authorization = `Bearer ${state.token}`;
    }

    const response = await fetch(url, { ...options, headers });

    let payload = null;
    try {
      payload = await response.json();
    } catch (_) {
      payload = null;
    }

    if (response.status === 401 && !options.skipAuthRedirect) {
      saveToken(null);
      showLoginView("Session expired. Please sign in again.");
      throw new Error((payload && payload.detail) || "Authentication required.");
    }

    if (!response.ok) {
      const detail =
        (payload && (payload.detail || payload.message)) ||
        `Request failed with HTTP ${response.status}`;
      throw new Error(detail);
    }

    return payload;
  }

  /* ==========================================================================
     Login / Logout
     ========================================================================== */

  document.getElementById("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    setFormError("login-error", "");

    const passwordInput = document.getElementById("login-password");
    const password = passwordInput.value;
    if (!password) {
      setFormError("login-error", "Please enter your password.");
      return;
    }

    const btn = document.getElementById("login-submit-btn");
    btn.disabled = true;
    btn.textContent = "Signing in…";

    try {
      const data = await apiRequest("/api/admin/login", {
        method: "POST",
        body: JSON.stringify({ password }),
        skipAuth: true,
        skipAuthRedirect: true,
      });
      saveToken(data.token);
      passwordInput.value = "";
      showDashboardView();
      await loadAllData(false);
    } catch (err) {
      setFormError("login-error", err.message || "Invalid password.");
    } finally {
      btn.disabled = false;
      btn.textContent = "Sign In";
    }
  });

  document.getElementById("logout-btn").addEventListener("click", async () => {
    try {
      if (state.token) {
        await apiRequest("/api/admin/logout", {
          method: "POST",
          skipAuthRedirect: true,
        });
      }
    } catch (_) {
      // Proceed with local sign-out regardless
    }
    saveToken(null);
    state.portfolio = null;
    state.requests = [];
    showLoginView("");
  });

  /* ==========================================================================
     Tabs
     ========================================================================== */

  function activateTab(tabName) {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    document.querySelectorAll(".admin-panel").forEach((panel) => {
      panel.hidden = panel.id !== `panel-${tabName}`;
    });
  }

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activateTab(btn.dataset.tab);
      window.history.replaceState(null, "", `#${btn.dataset.tab}`);
    });
  });

  /* ==========================================================================
     Renderers
     ========================================================================== */

  function updateStats() {
    const data = state.portfolio || {};
    const projects = data.projects || [];
    const skills = data.skills || [];
    const reqs = state.requests || [];

    document.getElementById("stat-projects").textContent = String(projects.length);
    document.getElementById("stat-skills").textContent = String(skills.length);
    document.getElementById("stat-requests").textContent = String(reqs.length);

    const badge = document.getElementById("requests-tab-badge");
    badge.textContent = reqs.length > 0 ? `(${reqs.length})` : "";

    const categories = new Set(skills.map((s) => s.category || "General"));
    const datalist = document.getElementById("category-options");
    const allCats = new Set([...CATEGORY_ORDER, ...categories]);
    datalist.innerHTML = Array.from(allCats)
      .map((c) => `<option value="${escapeHtml(c)}"></option>`)
      .join("");
  }

  function renderProjectsList() {
    const list = document.getElementById("admin-projects-list");
    const countEl = document.getElementById("projects-list-count");
    const projects = (state.portfolio && state.portfolio.projects) || [];

    countEl.textContent = `${projects.length} total`;

    if (projects.length === 0) {
      list.innerHTML =
        '<div class="card state-card"><p>No projects yet. Use the form to add your first project.</p></div>';
      return;
    }

    list.innerHTML = projects
      .map((project) => {
        const isEditing = state.editingProjectId === project.id;
        const isConfirming = state.confirmDeleteProjectId === project.id;
        const tags = Array.isArray(project.tags) ? project.tags : [];

        const actionsHtml = isConfirming
          ? `
            <span class="mono" style="font-size:11.5px; color:var(--danger-text);">Delete?</span>
            <button type="button" class="btn btn-sm btn-danger-solid" data-action="confirm-delete-project" data-id="${project.id}">Confirm</button>
            <button type="button" class="btn btn-sm btn-ghost" data-action="cancel-delete-project">Cancel</button>
          `
          : `
            <button type="button" class="btn btn-sm" data-action="edit-project" data-id="${project.id}">Edit</button>
            <button type="button" class="btn btn-sm btn-danger" data-action="delete-project" data-id="${project.id}">Delete</button>
          `;

        return `
          <div class="admin-item${isEditing ? " admin-item-editing" : ""}">
            <div class="admin-item-top">
              <div>
                <h3 class="admin-item-title">${escapeHtml(project.title)}</h3>
                <div class="meta-left" style="margin-top:6px;">
                  <span class="${project.featured ? "badge badge-accent" : "badge"}">${escapeHtml(project.status || "Project")}</span>
                  <span class="badge">${escapeHtml(project.year || "—")}</span>
                  ${project.featured ? '<span class="badge badge-accent">Featured</span>' : ""}
                </div>
              </div>
              <span class="admin-item-id">#${project.id}</span>
            </div>

            <p class="admin-item-desc">${escapeHtml(project.description)}</p>

            <div class="admin-item-footer">
              <div class="tags-list">
                ${tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}
                ${project.link ? '<span class="tag" style="color:var(--accent); border-color:var(--accent-border);">Has Link</span>' : ""}
              </div>
              <div class="item-actions">
                ${actionsHtml}
              </div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderSkillsList() {
    const container = document.getElementById("admin-skills-list");
    const countEl = document.getElementById("skills-list-count");
    const skills = (state.portfolio && state.portfolio.skills) || [];

    countEl.textContent = `${skills.length} total`;

    if (skills.length === 0) {
      container.innerHTML =
        '<div class="card state-card"><p>No skills yet. Add a skill using the form.</p></div>';
      return;
    }

    const grouped = new Map();
    skills.forEach((skill) => {
      const cat = skill.category || "General";
      if (!grouped.has(cat)) grouped.set(cat, []);
      grouped.get(cat).push(skill);
    });

    const categories = Array.from(grouped.keys()).sort((a, b) => {
      const idxA = CATEGORY_ORDER.indexOf(a);
      const idxB = CATEGORY_ORDER.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });

    container.innerHTML = categories
      .map((cat) => {
        const items = grouped.get(cat);
        const rows = items
          .map((skill) => {
            const isEditing = state.editingSkillId === skill.id;
            const isConfirming = state.confirmDeleteSkillId === skill.id;

            const actionsHtml = isConfirming
              ? `
                <button type="button" class="btn btn-sm btn-danger-solid" data-action="confirm-delete-skill" data-id="${skill.id}">Confirm</button>
                <button type="button" class="btn btn-sm btn-ghost" data-action="cancel-delete-skill">Cancel</button>
              `
              : `
                <button type="button" class="btn btn-sm" data-action="edit-skill" data-id="${skill.id}">Edit</button>
                <button type="button" class="btn btn-sm btn-danger" data-action="delete-skill" data-id="${skill.id}">Delete</button>
              `;

            return `
              <div class="skill-admin-row${isEditing ? " admin-item-editing" : ""}">
                <div class="skill-admin-info">
                  <span class="admin-item-id">#${skill.id}</span>
                  <span class="skill-admin-name">${escapeHtml(skill.name)}</span>
                </div>
                <div class="item-actions">
                  ${actionsHtml}
                </div>
              </div>
            `;
          })
          .join("");

        return `
          <div class="skill-admin-group">
            <div class="section-meta">${escapeHtml(cat)} (${items.length})</div>
            ${rows}
          </div>
        `;
      })
      .join("");
  }

  function renderRequestsList() {
    const list = document.getElementById("admin-requests-list");
    const countEl = document.getElementById("requests-list-count");
    const reqs = state.requests || [];

    countEl.textContent = `${reqs.length} request${reqs.length === 1 ? "" : "s"}`;

    if (reqs.length === 0) {
      list.innerHTML =
        '<div class="card state-card"><p>No contact requests yet. Messages submitted via the "Get in Touch" form on <code>/</code> will appear here.</p></div>';
      return;
    }

    list.innerHTML = reqs
      .map((req) => {
        const isConfirming = state.confirmDeleteRequestId === req.id;
        const actionsHtml = isConfirming
          ? `
            <span class="mono" style="font-size:11.5px; color:var(--danger-text);">Dismiss?</span>
            <button type="button" class="btn btn-sm btn-danger-solid" data-action="confirm-delete-request" data-id="${req.id}">Confirm</button>
            <button type="button" class="btn btn-sm btn-ghost" data-action="cancel-delete-request">Cancel</button>
          `
          : `
            <button type="button" class="btn btn-sm btn-danger" data-action="delete-request" data-id="${req.id}">Delete</button>
          `;

        return `
          <div class="request-item">
            <div class="admin-item-top">
              <div>
                <h3 class="admin-item-title">${escapeHtml(req.name)}</h3>
                <a class="request-email" href="mailto:${escapeHtml(req.email)}">${escapeHtml(req.email)}</a>
              </div>
              <span class="admin-item-id">${escapeHtml(formatTimestamp(req.created_at))}</span>
            </div>

            ${
              req.message
                ? `<p class="request-message">${escapeHtml(req.message)}</p>`
                : '<p class="request-message" style="color:var(--text-dim); font-style:italic;">No message body provided.</p>'
            }

            <div class="admin-item-footer">
              <span class="badge">Request #${req.id}</span>
              <div class="item-actions">
                ${actionsHtml}
              </div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function populateProfileForm() {
    const profile = state.portfolio && state.portfolio.profile;
    if (!profile) return;

    document.getElementById("prof-name").value = profile.name || "";
    document.getElementById("prof-location").value = profile.location || "";
    document.getElementById("prof-title").value = profile.title || "";
    document.getElementById("prof-bio").value = profile.bio || "";
    document.getElementById("prof-availability").value = profile.availability || "";

    const socials = profile.socials || {};
    document.getElementById("prof-github").value = socials.github || "";
    document.getElementById("prof-linkedin").value = socials.linkedin || "";
    document.getElementById("prof-email").value = socials.email || "";
  }

  function renderAll() {
    updateStats();
    renderProjectsList();
    renderSkillsList();
    renderRequestsList();
    populateProfileForm();
  }

  /* ==========================================================================
     Load Data
     ========================================================================== */

  async function loadAllData(showNotice = false) {
    try {
      const [portfolio, requests] = await Promise.all([
        apiRequest("/api/portfolio", { skipAuth: true, skipAuthRedirect: true }),
        apiRequest("/api/contact"),
      ]);
      state.portfolio = portfolio;
      state.requests = Array.isArray(requests) ? requests : [];
      renderAll();
      if (showNotice) {
        showBanner("Portfolio data and inbox refreshed.", "success");
      }
    } catch (err) {
      if (state.token) {
        showBanner(`Failed to load data: ${err.message}`, "error");
      }
    }
  }

  /* ==========================================================================
     Project CRUD
     ========================================================================== */

  function resetProjectForm() {
    state.editingProjectId = null;
    document.getElementById("project-form").reset();
    document.getElementById("proj-status").value = "Completed";
    document.getElementById("proj-year").value = "2026";
    document.getElementById("project-form-heading").textContent = "Add Project";
    document.getElementById("project-form-mode").textContent = "POST /api/projects";
    document.getElementById("project-submit-btn").textContent = "Add Project";
    document.getElementById("project-cancel-btn").hidden = true;
    setFormError("project-form-error", "");
    renderProjectsList();
  }

  function startEditProject(projectId) {
    const project = (state.portfolio.projects || []).find((p) => p.id === projectId);
    if (!project) return;

    state.editingProjectId = projectId;
    state.confirmDeleteProjectId = null;

    document.getElementById("proj-title").value = project.title || "";
    document.getElementById("proj-description").value = project.description || "";
    document.getElementById("proj-tags").value = (project.tags || []).join(", ");
    document.getElementById("proj-link").value = project.link || "";
    document.getElementById("proj-status").value = project.status || "Completed";
    document.getElementById("proj-year").value = project.year || "2026";
    document.getElementById("proj-featured").checked = Boolean(project.featured);

    document.getElementById("project-form-heading").textContent = `Edit Project #${projectId}`;
    document.getElementById("project-form-mode").textContent = `PUT /api/projects/${projectId}`;
    document.getElementById("project-submit-btn").textContent = "Save Changes";
    document.getElementById("project-cancel-btn").hidden = false;
    setFormError("project-form-error", "");

    renderProjectsList();
    document.getElementById("proj-title").focus();
  }

  document.getElementById("project-cancel-btn").addEventListener("click", resetProjectForm);

  document.getElementById("project-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    setFormError("project-form-error", "");

    const title = document.getElementById("proj-title").value.trim();
    const description = document.getElementById("proj-description").value.trim();
    const tagsRaw = document.getElementById("proj-tags").value;
    const linkRaw = document.getElementById("proj-link").value.trim();
    const statusVal = document.getElementById("proj-status").value.trim() || "Completed";
    const yearVal = document.getElementById("proj-year").value.trim() || "2026";
    const featured = document.getElementById("proj-featured").checked;

    if (!title || !description) {
      setFormError("project-form-error", "Title and description are required.");
      return;
    }

    const tags = tagsRaw
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const payload = {
      title,
      description,
      tags,
      link: linkRaw || null,
      status: statusVal,
      year: yearVal,
      featured,
    };

    const submitBtn = document.getElementById("project-submit-btn");
    submitBtn.disabled = true;

    try {
      if (state.editingProjectId !== null) {
        const updated = await apiRequest(`/api/projects/${state.editingProjectId}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        const idx = state.portfolio.projects.findIndex((p) => p.id === updated.id);
        if (idx !== -1) state.portfolio.projects[idx] = updated;
        showBanner(`Updated project "${updated.title}".`, "success");
      } else {
        const created = await apiRequest("/api/projects", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        state.portfolio.projects.push(created);
        showBanner(`Added project "${created.title}" (#${created.id}).`, "success");
      }
      resetProjectForm();
      updateStats();
    } catch (err) {
      setFormError("project-form-error", err.message);
      showBanner(`Project error: ${err.message}`, "error");
    } finally {
      submitBtn.disabled = false;
    }
  });

  document.getElementById("admin-projects-list").addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;

    const action = button.dataset.action;
    const id = Number(button.dataset.id);

    if (action === "edit-project") {
      startEditProject(id);
    } else if (action === "delete-project") {
      state.confirmDeleteProjectId = id;
      renderProjectsList();
    } else if (action === "cancel-delete-project") {
      state.confirmDeleteProjectId = null;
      renderProjectsList();
    } else if (action === "confirm-delete-project") {
      button.disabled = true;
      try {
        const result = await apiRequest(`/api/projects/${id}`, { method: "DELETE" });
        state.portfolio.projects = state.portfolio.projects.filter((p) => p.id !== id);
        state.confirmDeleteProjectId = null;
        if (state.editingProjectId === id) resetProjectForm();
        else renderProjectsList();
        updateStats();
        showBanner(result.message || `Deleted project #${id}.`, "success");
      } catch (err) {
        showBanner(`Delete failed: ${err.message}`, "error");
        button.disabled = false;
      }
    }
  });

  /* ==========================================================================
     Skill CRUD
     ========================================================================== */

  function resetSkillForm() {
    state.editingSkillId = null;
    document.getElementById("skill-form").reset();
    document.getElementById("skill-form-heading").textContent = "Add Skill";
    document.getElementById("skill-form-mode").textContent = "POST /api/skills";
    document.getElementById("skill-submit-btn").textContent = "Add Skill";
    document.getElementById("skill-cancel-btn").hidden = true;
    setFormError("skill-form-error", "");
    renderSkillsList();
  }

  function startEditSkill(skillId) {
    const skill = (state.portfolio.skills || []).find((s) => s.id === skillId);
    if (!skill) return;

    state.editingSkillId = skillId;
    state.confirmDeleteSkillId = null;

    document.getElementById("skill-name").value = skill.name || "";
    document.getElementById("skill-category").value = skill.category || "General";
    document.getElementById("skill-form-heading").textContent = `Edit Skill #${skillId}`;
    document.getElementById("skill-form-mode").textContent = `PUT /api/skills/${skillId}`;
    document.getElementById("skill-submit-btn").textContent = "Save Changes";
    document.getElementById("skill-cancel-btn").hidden = false;
    setFormError("skill-form-error", "");

    renderSkillsList();
    document.getElementById("skill-name").focus();
  }

  document.getElementById("skill-cancel-btn").addEventListener("click", resetSkillForm);

  document.getElementById("skill-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    setFormError("skill-form-error", "");

    const name = document.getElementById("skill-name").value.trim();
    const category = document.getElementById("skill-category").value.trim();

    if (!name || !category) {
      setFormError("skill-form-error", "Skill name and category are required.");
      return;
    }

    const submitBtn = document.getElementById("skill-submit-btn");
    submitBtn.disabled = true;

    try {
      if (state.editingSkillId !== null) {
        const updated = await apiRequest(`/api/skills/${state.editingSkillId}`, {
          method: "PUT",
          body: JSON.stringify({ name, category }),
        });
        const idx = state.portfolio.skills.findIndex((s) => s.id === updated.id);
        if (idx !== -1) state.portfolio.skills[idx] = updated;
        showBanner(`Updated skill "${updated.name}".`, "success");
      } else {
        const created = await apiRequest("/api/skills", {
          method: "POST",
          body: JSON.stringify({ name, category }),
        });
        state.portfolio.skills.push(created);
        showBanner(`Added skill "${created.name}".`, "success");
      }
      resetSkillForm();
      updateStats();
    } catch (err) {
      setFormError("skill-form-error", err.message);
      showBanner(`Skill error: ${err.message}`, "error");
    } finally {
      submitBtn.disabled = false;
    }
  });

  document.getElementById("admin-skills-list").addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;

    const action = button.dataset.action;
    const id = Number(button.dataset.id);

    if (action === "edit-skill") {
      startEditSkill(id);
    } else if (action === "delete-skill") {
      state.confirmDeleteSkillId = id;
      renderSkillsList();
    } else if (action === "cancel-delete-skill") {
      state.confirmDeleteSkillId = null;
      renderSkillsList();
    } else if (action === "confirm-delete-skill") {
      button.disabled = true;
      try {
        const result = await apiRequest(`/api/skills/${id}`, { method: "DELETE" });
        state.portfolio.skills = state.portfolio.skills.filter((s) => s.id !== id);
        state.confirmDeleteSkillId = null;
        if (state.editingSkillId === id) resetSkillForm();
        else renderSkillsList();
        updateStats();
        showBanner(result.message || `Deleted skill #${id}.`, "success");
      } catch (err) {
        showBanner(`Delete failed: ${err.message}`, "error");
        button.disabled = false;
      }
    }
  });

  /* ==========================================================================
     Contact Requests Inbox Delete
     ========================================================================== */

  document.getElementById("admin-requests-list").addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;

    const action = button.dataset.action;
    const id = Number(button.dataset.id);

    if (action === "delete-request") {
      state.confirmDeleteRequestId = id;
      renderRequestsList();
    } else if (action === "cancel-delete-request") {
      state.confirmDeleteRequestId = null;
      renderRequestsList();
    } else if (action === "confirm-delete-request") {
      button.disabled = true;
      try {
        const result = await apiRequest(`/api/contact/${id}`, { method: "DELETE" });
        state.requests = state.requests.filter((r) => r.id !== id);
        state.confirmDeleteRequestId = null;
        renderRequestsList();
        updateStats();
        showBanner(result.message || `Deleted request #${id}.`, "success");
      } catch (err) {
        showBanner(`Delete failed: ${err.message}`, "error");
        button.disabled = false;
      }
    }
  });

  /* ==========================================================================
     Profile & Socials Update
     ========================================================================== */

  document.getElementById("profile-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    setFormError("profile-form-error", "");

    const payload = {
      name: document.getElementById("prof-name").value.trim(),
      title: document.getElementById("prof-title").value.trim(),
      bio: document.getElementById("prof-bio").value.trim(),
      location: document.getElementById("prof-location").value.trim(),
      availability: document.getElementById("prof-availability").value.trim(),
      socials: {
        github: document.getElementById("prof-github").value.trim() || null,
        linkedin: document.getElementById("prof-linkedin").value.trim() || null,
        email: document.getElementById("prof-email").value.trim() || null,
      },
    };

    if (!payload.name || !payload.title || !payload.bio) {
      setFormError("profile-form-error", "Name, title, and bio are required.");
      return;
    }

    const submitBtn = document.getElementById("profile-submit-btn");
    submitBtn.disabled = true;

    try {
      const updated = await apiRequest("/api/profile", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      state.portfolio.profile = updated;
      populateProfileForm();
      showBanner("Profile and social links updated.", "success");
    } catch (err) {
      setFormError("profile-form-error", err.message);
      showBanner(`Profile error: ${err.message}`, "error");
    } finally {
      submitBtn.disabled = false;
    }
  });

  /* ==========================================================================
     Global Controls & Boot
     ========================================================================== */

  document.getElementById("feedback-dismiss").addEventListener("click", () => {
    document.getElementById("feedback-banner").hidden = true;
  });

  document.getElementById("refresh-btn").addEventListener("click", () => loadAllData(true));

  const initialHash = window.location.hash.replace("#", "");
  if (["projects", "skills", "requests", "profile"].includes(initialHash)) {
    activateTab(initialHash);
  }

  async function boot() {
    const saved = readSavedToken();
    if (!saved) {
      showLoginView("");
      return;
    }

    state.token = saved;
    try {
      await apiRequest("/api/admin/verify", { skipAuthRedirect: true });
      showDashboardView();
      await loadAllData(false);
    } catch (_) {
      saveToken(null);
      showLoginView("");
    }
  }

  boot();
})();
