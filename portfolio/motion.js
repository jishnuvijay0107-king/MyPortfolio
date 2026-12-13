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

const sequence = document.querySelector(".hero-sequence");
const hero = sequence.querySelector(".hero");
const preview = sequence.querySelector(".hero-nextstep");
let previewReady = false;
let frame = 0;
let start = 0;
let distance = 1;

function ease(value) {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

function renderTransition() {
  frame = 0;
  const progress = Math.min(1, Math.max(0, (window.scrollY - start) / distance));
  const dissolve = ease((progress - 0.18) / 0.76);
  const copyExit = ease((progress - 0.08) / 0.52);

  hero.style.setProperty("--passage-scale", 1 + 0.075 * progress);
  hero.style.setProperty("--nextstep-opacity", dissolve);
  hero.style.setProperty("--nextstep-scale", 1.055 - 0.055 * dissolve);
  hero.style.setProperty("--hero-copy-opacity", 1 - copyExit);
  hero.style.setProperty("--hero-copy-offset", `${-18 * copyExit}px`);
}

function scheduleTransition() {
  if (!frame && sequence.classList.contains("has-transition")) {
    frame = requestAnimationFrame(renderTransition);
  }
}

function measureSequence() {
  start = sequence.getBoundingClientRect().top + window.scrollY;
  distance = Math.max(1, sequence.offsetHeight - hero.offsetHeight);
  scheduleTransition();
}

function syncSequence() {
  const enabled = previewReady && !paused && !motionPreference.matches;
  sequence.classList.toggle("has-transition", enabled);
  measureSequence();
}

if ("ResizeObserver" in window) {
  const observer = new ResizeObserver(measureSequence);
  observer.observe(sequence);
  observer.observe(hero);
  window.addEventListener("scroll", scheduleTransition, { passive: true });
  motionPreference.addEventListener("change", syncSequence);
  motionButton.addEventListener("click", syncSequence);

  preview.decode().then(() => {
    previewReady = true;
    syncSequence();
  }).catch(() => { /* Without the project image, the opening scrolls normally. */ });
}
