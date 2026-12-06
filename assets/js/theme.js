(function () {
  "use strict";

  var STORAGE_KEY = "jp-de-freelance-tools-theme";
  var root = document.documentElement;

  function applyTheme(theme) {
    if (theme === "dark") {
      root.setAttribute("data-theme", "dark");
    } else {
      root.removeAttribute("data-theme");
    }
    var btn = document.getElementById("theme-toggle");
    if (btn) {
      var darkLabel = btn.getAttribute("data-label-dark") || "Dark";
      var lightLabel = btn.getAttribute("data-label-light") || "Light";
      btn.textContent = theme === "dark" ? lightLabel : darkLabel;
      btn.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
    }
  }

  function getInitialTheme() {
    try {
      var saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "dark" || saved === "light") {
        return saved;
      }
    } catch (e) {
      // Ignore storage access restriction
    }
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
    return "light";
  }

  function init() {
    var current = getInitialTheme();
    applyTheme(current);
    var btn = document.getElementById("theme-toggle");
    if (btn) {
      btn.addEventListener("click", function () {
        var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
        applyTheme(next);
        try {
          window.localStorage.setItem(STORAGE_KEY, next);
        } catch (e) {
          // Ignore storage write error
        }
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
