// Theme, language and the mobile menu, shared by the four landing pages.
//
// The theme and the language are read and applied by the inline script in each
// page's <head>, before the first paint, so a choice made on one page is already
// in place on the next one. This file only handles the switches.
(function () {
  var root = document.documentElement;

  // Every translatable string carries its English text; the Arabic that is in
  // the markup is kept here so the toggle can put it back.
  Array.prototype.forEach.call(document.querySelectorAll("[data-en]"), function (el) {
    el.setAttribute("data-ar", el.textContent.trim());
  });
  Array.prototype.forEach.call(document.querySelectorAll("[data-en-aria]"), function (el) {
    el.setAttribute("data-aria-ar", el.getAttribute("aria-label") || "");
  });
  Array.prototype.forEach.call(document.querySelectorAll("[data-en-alt]"), function (el) {
    el.setAttribute("data-alt-ar", el.getAttribute("alt") || "");
  });

  var titleAr = root.getAttribute("data-title-ar") || document.title;
  var titleEn = root.getAttribute("data-title-en") || document.title;
  var themeMeta = document.querySelector('meta[name="theme-color"]');
  var themeBtn = document.getElementById("theme-toggle");
  var langBtn = document.getElementById("lang-toggle");
  var menuBtn = document.getElementById("menu-toggle");
  var menu = document.getElementById("mobile-menu");

  function paintThemeMeta() {
    if (themeMeta) themeMeta.setAttribute("content", root.classList.contains("dark") ? "#0F1115" : "#FFF7FA");
  }

  function applyLang(lang) {
    var en = lang === "en";
    root.lang = en ? "en" : "ar";
    root.dir = en ? "ltr" : "rtl";
    root.setAttribute("data-lang", lang);
    Array.prototype.forEach.call(document.querySelectorAll("[data-en]"), function (el) {
      el.textContent = en ? el.getAttribute("data-en") : el.getAttribute("data-ar");
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-en-aria]"), function (el) {
      el.setAttribute("aria-label", en ? el.getAttribute("data-en-aria") : el.getAttribute("data-aria-ar"));
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-en-alt]"), function (el) {
      el.setAttribute("alt", en ? el.getAttribute("data-en-alt") : el.getAttribute("data-alt-ar"));
    });
    document.title = en ? titleEn : titleAr;
    langBtn.textContent = en ? "عربي" : "EN";
    langBtn.setAttribute("aria-label", en ? "Switch to Arabic" : "تغيير اللغة إلى الإنجليزية");
    try { localStorage.setItem("language", en ? "en" : "ar"); } catch (e) {}
  }

  function closeMenu() {
    if (!menu || !menuBtn) return;
    menu.hidden = true;
    menuBtn.setAttribute("aria-expanded", "false");
  }

  paintThemeMeta();
  applyLang(root.getAttribute("data-lang") === "en" ? "en" : "ar");

  themeBtn.addEventListener("click", function () {
    var dark = root.classList.toggle("dark");
    try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch (e) {}
    paintThemeMeta();
  });

  langBtn.addEventListener("click", function () {
    applyLang(root.getAttribute("data-lang") === "en" ? "ar" : "en");
  });

  if (menuBtn && menu) {
    menuBtn.addEventListener("click", function () {
      var open = menu.hidden;
      menu.hidden = !open;
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    Array.prototype.forEach.call(menu.querySelectorAll("a"), function (a) {
      a.addEventListener("click", closeMenu);
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth >= 900) closeMenu();
    });
  }

  // The FAQ answers: the panel's height is tweened while the answer itself fades,
  // and the chevron turns with them. The fade sits on the paragraph rather than
  // on the panel, because a transition on the panel's own opacity does not run
  // inside a <details> that has just opened. With reduced motion asked for the
  // native <details> takes the click instead, so nothing moves.
  var reduceMotion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var FAQ_MS = 220;

  Array.prototype.forEach.call(document.querySelectorAll("details.faq-item"), function (item) {
    var summary = item.querySelector("summary");
    var panel = item.querySelector(".faq-panel");
    var answer = panel ? panel.querySelector(".faq-body") : null;
    if (!summary || !panel || !answer) return;

    var running = false;

    function settle() {
      panel.style.transition = "";
      panel.style.height = "";
      answer.style.transition = "";
      answer.style.opacity = "";
      running = false;
    }

    if (!item.open && !(reduceMotion && reduceMotion.matches)) {
      panel.style.height = "0px";
      answer.style.opacity = "0";
    }

    summary.addEventListener("click", function (event) {
      if (reduceMotion && reduceMotion.matches) {
        // The browser's own toggle, with nothing left over from the tween.
        settle();
        return;
      }
      event.preventDefault();
      if (running) return;
      running = true;

      var from = panel.getBoundingClientRect().height;

      function tween(to, onDone) {
        panel.style.transition = "height " + FAQ_MS + "ms ease";
        answer.style.transition = "opacity " + FAQ_MS + "ms ease";
        panel.style.height = to + "px";
        answer.style.opacity = to === 0 ? "0" : "1";
        panel.addEventListener("transitionend", function onEnd(e) {
          if (e.propertyName !== "height") return;
          panel.removeEventListener("transitionend", onEnd);
          onDone();
        });
      }

      if (item.open) {
        panel.style.height = from + "px";
        answer.style.opacity = "1";
        item.classList.remove("is-open");
        requestAnimationFrame(function () {
          tween(0, function () {
            item.open = false;
            settle();
          });
        });
      } else {
        item.open = true;
        item.classList.add("is-open");
        var to = panel.scrollHeight;
        panel.style.height = "0px";
        answer.style.opacity = "0";
        requestAnimationFrame(function () {
          tween(to, settle);
        });
      }
    });
  });
})();
