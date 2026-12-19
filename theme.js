// Theme-Auswahl (schlicht / park / barock). Läuft im <head>, damit beim Laden nichts flackert.
(function () {
  "use strict";
  const THEMES = ["schlicht", "park", "barock"];
  const KEY = "regionews.theme";
  const root = document.documentElement;

  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { /* privater Modus */ }
  root.dataset.theme = THEMES.includes(saved) ? saved : "park";

  // Himmel vorab nach Uhrzeit; app.js setzt ihn später nach dem echten Wetter.
  const h = new Date().getHours();
  root.dataset.sky = h < 7 || h >= 18 ? "night" : h < 9 ? "dawn" : "clear";

  function sync() {
    document.querySelectorAll("[data-theme-btn]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.themeBtn === root.dataset.theme));
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    sync();
    document.querySelectorAll("[data-theme-btn]").forEach((b) => {
      b.addEventListener("click", () => {
        root.dataset.theme = b.dataset.themeBtn;
        try { localStorage.setItem(KEY, b.dataset.themeBtn); } catch (e) { /* egal */ }
        sync();
      });
    });
  });
})();
