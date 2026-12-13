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

if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      if (!paused && !motionPreference.matches) entry.target.classList.add("is-entering");
      observer.unobserve(entry.target);
    }
  }, { threshold: 0.12 });

  document.querySelectorAll("[data-reveal]").forEach((section) => observer.observe(section));
}

let sculptureRequested = false;
function requestSculpture() {
  if (sculptureRequested || paused || motionPreference.matches) return;
  sculptureRequested = true;
  import("./sculpture.js")
    .then(({ mountSculpture }) => mountSculpture(document.querySelector(".sculpture-canvas")))
    .catch(() => { /* The artwork stays visible if WebGL or the module is unavailable. */ });
}

motionPreference.addEventListener("change", requestSculpture);
motionButton.addEventListener("click", requestSculpture);
if (document.readyState === "complete") requestSculpture();
else window.addEventListener("load", requestSculpture, { once: true });
