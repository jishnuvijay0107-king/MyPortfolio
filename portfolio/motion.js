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
