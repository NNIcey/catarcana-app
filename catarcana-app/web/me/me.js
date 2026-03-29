(function () {
  "use strict";

  var clockEl = document.getElementById("clock");
  var navBtns = document.querySelectorAll(".lab-nav__btn");
  var views = {
    profile: document.getElementById("view-profile"),
    work: document.getElementById("view-work"),
    portfolio: document.getElementById("view-portfolio"),
    docs: document.getElementById("view-docs")
  };

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function tickClock() {
    if (!clockEl) return;
    var now = new Date();
    clockEl.textContent = pad(now.getHours()) + ":" + pad(now.getMinutes()) + ":" + pad(now.getSeconds());
    clockEl.setAttribute("datetime", now.toISOString());
  }

  function showView(id) {
    Object.keys(views).forEach(function (key) {
      var el = views[key];
      if (!el) return;
      var on = key === id;
      el.hidden = !on;
      el.classList.toggle("is-active", on);
    });
    navBtns.forEach(function (btn) {
      btn.classList.toggle("is-active", btn.getAttribute("data-view") === id);
    });
    if (history.replaceState) {
      history.replaceState(null, "", "#" + id);
    }
    var reduceMotion =
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  }

  function viewFromHash() {
    var h = (location.hash || "").replace(/^#/, "").toLowerCase();
    var allowed = ["profile", "work", "portfolio", "docs"];
    if (allowed.indexOf(h) >= 0) return h;
    if (h === "about") return "profile";
    if (h === "exp") return "work";
    if (h === "works") return "portfolio";
    return "profile";
  }

  navBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var v = btn.getAttribute("data-view");
      if (v) showView(v);
    });
  });

  window.addEventListener("hashchange", function () {
    showView(viewFromHash());
  });

  tickClock();
  setInterval(tickClock, 1000);

  showView(viewFromHash());
})();
