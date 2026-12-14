const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
const motionButton = document.querySelector(".motion-toggle");
let paused = false;

function updateMotion() {
  const disabled = paused || motionPreference.matches;
  document.documentElement.dataset.motion = disabled ? "off" : "on";
  motionButton.hidden = motionPreference.matches;
  motionButton.textContent = paused ? "Resume motion" : "Pause motion";
}

motionButton.addEventListener("click", () => {
  paused = !paused;
  updateMotion();
});
motionPreference.addEventListener("change", updateMotion);
updateMotion();

const hasScrollReveals = CSS.supports("animation-timeline: view()")
  && CSS.supports("animation-range: entry 0% entry 75%");

if (!hasScrollReveals && "IntersectionObserver" in window) {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      if (!paused && !motionPreference.matches) entry.target.classList.add("is-entering");
      observer.unobserve(entry.target);
    }
  }, { threshold: 0.12 });

  document.querySelectorAll("[data-reveal]").forEach((section) => observer.observe(section));
}

const header = document.querySelector(".site-header");
const sectionLinks = Array.from(header.querySelectorAll("nav a")).map((link) => ({
  link,
  section: document.getElementById(link.hash.slice(1)),
}));
let activeLink = null;
let navFrame = 0;

function highlightSection() {
  navFrame = 0;
  const readingLine = header.offsetHeight + Math.min(150, window.innerHeight * .18);
  const atBottom = window.scrollY > 0
    && Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight - 2;
  let current = null;

  for (const { link, section } of sectionLinks) {
    if (section.getBoundingClientRect().top <= readingLine) current = link;
  }
  if (atBottom) current = sectionLinks.at(-1).link;

  if (current === activeLink) return;
  activeLink?.removeAttribute("aria-current");
  current?.setAttribute("aria-current", "location");
  activeLink = current;
}

function scheduleNavHighlight() {
  if (!navFrame) navFrame = requestAnimationFrame(highlightSection);
}

window.addEventListener("scroll", scheduleNavHighlight, { passive: true });
window.addEventListener("resize", scheduleNavHighlight);
window.addEventListener("pageshow", scheduleNavHighlight);
scheduleNavHighlight();

const screenshotViewer = document.querySelector(".screenshot-viewer");
if (typeof screenshotViewer?.showModal === "function") {
  const stage = screenshotViewer.querySelector(".screenshot-stage");
  const screenshot = stage.querySelector("img");
  const viewerTitle = screenshotViewer.querySelector("h2");
  const zoom = screenshotViewer.querySelector(".screenshot-zoom");
  let opener;

  function setZoom(enabled) {
    stage.classList.toggle("is-zoomed", enabled);
    zoom.textContent = enabled ? "Fit screen" : "Zoom in";
    stage.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }

  document.querySelectorAll(".screenshot-enlarge").forEach((link) => {
    link.setAttribute("aria-haspopup", "dialog");
    link.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = link;
      viewerTitle.textContent = link.dataset.screenshot;
      screenshot.src = link.href;
      screenshot.alt = link.closest(".project-frame").querySelector("img").alt;
      setZoom(false);
      screenshotViewer.showModal();
    });
  });

  zoom.addEventListener("click", () => setZoom(!stage.classList.contains("is-zoomed")));
  screenshotViewer.addEventListener("close", () => opener?.focus({ preventScroll: true }));
}
