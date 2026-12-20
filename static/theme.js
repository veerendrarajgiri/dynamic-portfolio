/* Shared Dark / Light theme toggle — persisted in localStorage */

(function () {
  "use strict";

  const STORAGE_KEY = "portfolio-theme";
  const SUN_ICON =
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>';
  const MOON_ICON =
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';

  function getSavedTheme() {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "light" || saved === "dark") return saved;
    } catch (_) {
      // Ignore storage access errors
    }
    return "dark";
  }

  function applyTheme(theme, notify = true) {
    const normalized = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", normalized);

    try {
      window.localStorage.setItem(STORAGE_KEY, normalized);
    } catch (_) {
      // Ignore storage access errors
    }

    const btn = document.getElementById("theme-toggle");
    if (btn) {
      const isLight = normalized === "light";
      btn.innerHTML = isLight ? MOON_ICON : SUN_ICON;
      btn.setAttribute(
        "aria-label",
        isLight ? "Switch to dark mode" : "Switch to light mode"
      );
      btn.setAttribute(
        "title",
        isLight ? "Switch to dark mode" : "Switch to light mode"
      );
    }

    if (notify) {
      window.dispatchEvent(
        new CustomEvent("themechange", { detail: { theme: normalized } })
      );
    }
  }

  function init() {
    const current =
      document.documentElement.getAttribute("data-theme") || getSavedTheme();
    applyTheme(current, false);

    const btn = document.getElementById("theme-toggle");
    if (btn) {
      btn.addEventListener("click", () => {
        const now = document.documentElement.getAttribute("data-theme");
        applyTheme(now === "light" ? "dark" : "light", true);
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
