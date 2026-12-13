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
