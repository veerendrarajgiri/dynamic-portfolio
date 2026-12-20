/* Public portfolio loader — fetches live data from GET /api/portfolio,
   handles scroll-reveal animations and contact form */

(function () {
  "use strict";

  const ICONS = {
    github:
      '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5a12 12 0 0 0-3.79 23.4c.6.11.82-.26.82-.58v-2.03c-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.74.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.84 2.81 1.31 3.5 1 .1-.78.42-1.31.76-1.61-2.66-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.12-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.24 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.81 5.63-5.48 5.92.43.37.81 1.1.81 2.22v3.29c0 .32.22.7.82.58A12 12 0 0 0 12 .5Z"/></svg>',
    linkedin:
      '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77Z"/></svg>',
    mail:
      '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
    external:
      '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>',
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

  const prefersReducedMotion =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let revealObserver = null;

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(raw) {
    if (!raw) return null;
    try {
      const parsed = new URL(raw, window.location.origin);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.href;
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  /* ==========================================================================
     Scroll-Reveal Observer
     ========================================================================== */

  function ensureRevealObserver() {
    if (revealObserver) return revealObserver;

    if (prefersReducedMotion || !("IntersectionObserver" in window)) {
      revealObserver = null;
      return null;
    }

    revealObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      {
        threshold: 0.14,
        rootMargin: "0px 0px -36px 0px",
      }
    );

    return revealObserver;
  }

  function observeReveals(root = document) {
    const targets = root.querySelectorAll(
      ".reveal-heading, .reveal-left, .reveal-right"
    );
    const observer = ensureRevealObserver();

    targets.forEach((el) => {
      if (!observer) {
        el.classList.add("is-visible");
      } else if (!el.classList.contains("is-visible")) {
        observer.observe(el);
      }
    });
  }

  /* ==========================================================================
     Renderers
     ========================================================================== */

  function renderProfile(profile) {
    if (!profile) return;

    const nameEl = document.getElementById("hero-name");
    const titleEl = document.getElementById("hero-title");
    const bioEl = document.getElementById("hero-bio");
    const locationEl = document.getElementById("hero-location");
    const availabilityEl = document.getElementById("hero-availability");
    const socialsEl = document.getElementById("hero-socials");
    const footerCopy = document.getElementById("footer-copy");

    document.title = `${profile.name} — Portfolio`;
    nameEl.textContent = profile.name;
    titleEl.textContent = profile.title;
    bioEl.textContent = profile.bio;
    locationEl.textContent = profile.location || "Bengaluru, India";
    availabilityEl.textContent = profile.availability || "Building & learning";
    footerCopy.textContent = `© ${new Date().getFullYear()} ${profile.name}`;

    const socials = profile.socials || {};
    const items = [];

    const githubHref = safeUrl(socials.github);
    if (githubHref) {
      items.push(
        `<a class="btn btn-primary" href="${escapeHtml(githubHref)}" target="_blank" rel="noopener noreferrer">${ICONS.github}<span>GitHub</span></a>`
      );
    }

    const linkedinHref = safeUrl(socials.linkedin);
    if (linkedinHref) {
      items.push(
        `<a class="btn" href="${escapeHtml(linkedinHref)}" target="_blank" rel="noopener noreferrer">${ICONS.linkedin}<span>LinkedIn</span></a>`
      );
    } else {
      items.push(
        `<a class="btn social-placeholder" href="/admin#profile" title="Add your LinkedIn URL in Admin">${ICONS.linkedin}<span>Add LinkedIn</span></a>`
      );
    }

    if (socials.email) {
      items.push(
        `<a class="btn" href="mailto:${escapeHtml(socials.email)}">${ICONS.mail}<span>${escapeHtml(socials.email)}</span></a>`
      );
    } else {
      items.push(
        `<a class="btn" href="#contact">${ICONS.mail}<span>Contact Me</span></a>`
      );
    }

    socialsEl.innerHTML = items.join("");
  }

  function renderProjects(projects) {
    const grid = document.getElementById("projects-grid");
    const countEl = document.getElementById("projects-count");

    if (!Array.isArray(projects) || projects.length === 0) {
      countEl.textContent = "0 projects";
      grid.innerHTML =
        '<div class="card state-card reveal-left" style="grid-column: 1 / -1;"><p>No projects listed yet.</p><a class="btn btn-sm" href="/admin">Add project in /admin</a></div>';
      observeReveals(grid);
      return;
    }

    countEl.textContent = `${projects.length} project${projects.length === 1 ? "" : "s"}`;
    const sorted = [...projects].sort(
      (a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured))
    );

    grid.innerHTML = sorted
      .map((project, idx) => {
        const href = safeUrl(project.link);
        const tags = Array.isArray(project.tags) ? project.tags : [];
        const statusBadgeClass = project.featured ? "badge badge-accent" : "badge";
        const revealClass = idx % 2 === 0 ? "reveal-left" : "reveal-right";

        const tagsHtml = tags.length
          ? `<div class="tags-list">${tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}</div>`
          : '<div class="tags-list"></div>';

        const linkHtml = href
          ? `<a class="project-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"><span>Live Demo</span>${ICONS.external}</a>`
          : '<span class="project-link-muted">Internal / Docs</span>';

        return `
          <article class="card card-interactive project-card ${revealClass}${project.featured ? " featured" : ""}" style="transition-delay: ${Math.min(idx * 60, 240)}ms">
            <div>
              <div class="project-meta">
                <div class="meta-left">
                  <span class="${statusBadgeClass}">${escapeHtml(project.status || "Project")}</span>
                  ${project.featured ? '<span class="badge">Featured</span>' : ""}
                </div>
                <span class="project-year">${escapeHtml(project.year || "")}</span>
              </div>
              <h3 class="project-title">${escapeHtml(project.title)}</h3>
              <p class="project-description">${escapeHtml(project.description)}</p>
            </div>
            <div class="project-footer">
              ${tagsHtml}
              ${linkHtml}
            </div>
          </article>
        `;
      })
      .join("");

    observeReveals(grid);
  }

  function renderSkills(skills) {
    const grid = document.getElementById("skills-grid");
    const countEl = document.getElementById("skills-count");

    if (!Array.isArray(skills) || skills.length === 0) {
      countEl.textContent = "0 skills";
      grid.innerHTML =
        '<div class="card state-card reveal-left" style="grid-column: 1 / -1;"><p>No skills added yet.</p><a class="btn btn-sm" href="/admin">Add skills in /admin</a></div>';
      observeReveals(grid);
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

    countEl.textContent = `${skills.length} skill${skills.length === 1 ? "" : "s"} · ${categories.length} group${categories.length === 1 ? "" : "s"}`;

    grid.innerHTML = categories
      .map((category, idx) => {
        const items = grouped.get(category);
        const revealClass = idx % 2 === 0 ? "reveal-left" : "reveal-right";

        return `
          <div class="card card-interactive skill-card ${revealClass}" style="transition-delay: ${Math.min(idx * 55, 220)}ms">
            <div class="skill-group-header">
              <h3 class="skill-group-title">${escapeHtml(category)}</h3>
              <span class="skill-group-count">${items.length}</span>
            </div>
            <div class="skill-badges">
              ${items.map((skill) => `<span class="skill-badge">${escapeHtml(skill.name)}</span>`).join("")}
            </div>
          </div>
        `;
      })
      .join("");

    observeReveals(grid);
  }

  function renderAchievements(achievements) {
    const list = document.getElementById("achievements-list");
    const countEl = document.getElementById("achievements-count");

    if (!Array.isArray(achievements) || achievements.length === 0) {
      countEl.textContent = "0 entries";
      list.innerHTML =
        '<div class="card state-card reveal-left"><p>No achievements recorded yet.</p></div>';
      observeReveals(list);
      return;
    }

    countEl.textContent = `${achievements.length} highlight${achievements.length === 1 ? "" : "s"}`;

    list.innerHTML = achievements
      .map((item, idx) => {
        const href = safeUrl(item.link);
        const revealClass = idx % 2 === 0 ? "reveal-left" : "reveal-right";
        const orgHtml = href
          ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.organization)} ↗</a>`
          : escapeHtml(item.organization);

        return `
          <article class="card card-interactive achievement-card ${revealClass}" style="transition-delay: ${Math.min(idx * 65, 240)}ms">
            <div class="achievement-main">
              <div class="achievement-header">
                <h3 class="achievement-title">${escapeHtml(item.title)}</h3>
                <span class="badge">${escapeHtml(item.badge || "Milestone")}</span>
              </div>
              <p class="achievement-desc">${escapeHtml(item.description)}</p>
            </div>
            <div class="achievement-meta">
              <span class="achievement-date">${escapeHtml(item.date || "")}</span>
              <span class="achievement-org">${orgHtml}</span>
            </div>
          </article>
        `;
      })
      .join("");

    observeReveals(list);
  }

  /* ==========================================================================
     Get in Touch Contact Form
     ========================================================================== */

  function setupContactForm() {
    const form = document.getElementById("contact-form");
    const errorEl = document.getElementById("contact-error");
    const successEl = document.getElementById("contact-success");
    const submitBtn = document.getElementById("contact-submit-btn");

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      errorEl.hidden = true;
      successEl.hidden = true;

      const name = document.getElementById("contact-name").value.trim();
      const email = document.getElementById("contact-email").value.trim();
      const message = document.getElementById("contact-message").value.trim();

      if (!name || !email) {
        errorEl.textContent = "Please enter both your name and email address.";
        errorEl.hidden = false;
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = "Sending…";

      try {
        const response = await fetch("/api/contact", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ name, email, message: message || null }),
        });

        let payload = null;
        try {
          payload = await response.json();
        } catch (_) {
          payload = null;
        }

        if (!response.ok) {
          throw new Error(
            (payload && payload.detail) || `Failed with HTTP ${response.status}`
          );
        }

        form.reset();
        successEl.textContent =
          (payload && payload.message) || "Thanks! Your message has been sent.";
        successEl.hidden = false;
      } catch (err) {
        errorEl.textContent = err.message || "Could not send message. Please try again.";
        errorEl.hidden = false;
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Send Message";
      }
    });
  }

  /* ==========================================================================
     Load Portfolio
     ========================================================================== */

  async function loadPortfolio() {
    const errorBox = document.getElementById("portfolio-error");
    const errorText = document.getElementById("portfolio-error-text");
    errorBox.hidden = true;

    try {
      const response = await fetch("/api/portfolio", {
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        throw new Error(`Server returned HTTP ${response.status}`);
      }
      const data = await response.json();
      renderProfile(data.profile);
      renderProjects(data.projects);
      renderSkills(data.skills);
      renderAchievements(data.achievements);
    } catch (err) {
      errorText.textContent = `Could not load portfolio data: ${err.message}`;
      errorBox.hidden = false;
    }
  }

  document.getElementById("retry-btn").addEventListener("click", loadPortfolio);
  observeReveals(document);
  setupContactForm();
  loadPortfolio();
})();
