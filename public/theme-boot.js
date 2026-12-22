try {
  var r = document.documentElement;
  var t = null, m = null;
  try {
    t = localStorage.getItem("unisphere_theme");
    m = localStorage.getItem("unisphere_reduced_motion");
  } catch (e) {}
  if (t !== "light" && t !== "dark" && t !== "her") {
    t = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  r.setAttribute("data-theme", t);
  if (t === "dark") r.classList.add("dark");
  else r.classList.remove("dark");
  var rm =
    m === "1" || m === "on"
      ? "true"
      : m === "0" || m === "off"
        ? "false"
        : window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "true"
          : "false";
  r.setAttribute("data-reduce-motion", rm);
} catch (e) {}
