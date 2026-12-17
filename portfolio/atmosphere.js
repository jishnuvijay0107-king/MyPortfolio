(() => {
  const root = document.documentElement;
  const canvas = document.querySelector("#smoke");
  const mobile = matchMedia("(pointer: coarse), (max-width: 48rem)").matches;
  const brush = canvas.getContext("2d");
  const orbit = document.querySelector("#orbit").getContext("2d");
  const sparks = Array.from({ length: mobile ? 210 : 560 }, () => ({
    radius: 1.14 + Math.random() ** 1.7 * 1.78,
    phase: Math.random() * Math.PI * 2,
    tilt: 0.13 + 0.065 * Math.random(),
    length: 0.005 + 0.082 * Math.random() ** 4,
  }));
  if (mobile) {
    orbit.canvas.width = orbit.canvas.height = 600;
    orbit.scale(600 / 960, 600 / 960);
  }
  orbit.translate(480, 480);
  orbit.rotate(-0.349);
  orbit.scale(960 / 6.8, 960 / 6.8);
  // Track the pointer in polar coordinates around the actual artwork.
  const tau = 2 * Math.PI;
  const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
  let angle = 0,
    aim = 0,
    momentum = 0,
    heat = 0,
    phaseTime = 0;
  let inputTime = -Infinity,
    lastOrbit = 0;
  const dust = Array.from({ length: mobile ? 90 : 240 }, () => ({
    angle: Math.random() * tau,
    offset: Math.random() ** 2,
    size: 0.002 + Math.random() * 0.009,
  }));
  function steer(px, py, start) {
    const now = performance.now();
    const bounds = scene.getBoundingClientRect();
    const x = px - bounds.left - bounds.width / 2,
      y = py - bounds.top - bounds.height / 2;
    const distance = Math.hypot(x, y);
    const next =
      distance > bounds.width * 0.055 ? Math.atan2(y, x) + 0.349 : aim;
    const delta = wrap(next - aim);
    if (!start && now - inputTime < 180) {
      momentum = Math.max(-5, Math.min(5, momentum + delta * 2.1));
    }
    heat = Math.min(1, heat + 0.3 + Math.abs(delta));
    inputTime = now;
    aim = next;
  }

  const flare = orbit.createRadialGradient(0, 0, 0, 0, 0, 0.62);
  flare.addColorStop(0, "#ffffff");
  flare.addColorStop(0.08, "#abeaffed");
  flare.addColorStop(0.3, "#227aff80");
  flare.addColorStop(1, "#003cff00");
  function orbitFrame(time) {
    const dt = Math.min(0.05, (time - lastOrbit) / 1000);
    const tracking = time - inputTime < 150;
    heat *= Math.exp(-dt / 1.35);
    momentum *= Math.exp(-dt / 1.1);
    const turn = tracking
      ? wrap(aim - angle) * (1 - Math.exp(-dt * 9))
      : (0.27 + momentum) * dt;
    angle += turn;
    phaseTime += (0.62 + momentum * 0.9) * dt + turn * 0.46;
    orbit.clearRect(-5, -5, 10, 10);
    orbit.save();
    orbit.globalCompositeOperation = "lighter";
    orbit.strokeStyle = "#b3eaff";
    orbit.lineWidth = 0.008 + 0.004 * heat;
    for (const { radius, phase, tilt, length } of sparks) {
      const a = phase + phaseTime / radius ** 1.5;
      const x = radius * Math.cos(a),
        y = radius * tilt * Math.sin(a);
      if (y < 0 && x * x + y * y < 1.04) continue;
      orbit.globalAlpha = (0.58 + 0.4 * heat) * (1 - (radius - 1.14) / 1.78);
      orbit.beginPath();
      orbit.ellipse(
        0,
        0,
        radius,
        radius * tilt,
        0,
        a,
        a + length * (1 + heat * 2),
      );
      orbit.stroke();
    }

    // The bright leading edge trails a softer arc and a spiral of dust.
    const direction = momentum < -0.1 ? -1 : 1;
    orbit.rotate(angle);
    orbit.globalAlpha = 0.22 + 0.72 * heat;
    orbit.save();
    if (mobile) {
      orbit.canvas.width = orbit.canvas.height = 600;
      orbit.scale(600 / 960, 600 / 960);
    }
    orbit.translate(1, 0);
    orbit.fillStyle = flare;
    orbit.fillRect(-0.62, -0.62, 1.24, 1.24);
    orbit.restore();
    for (let i = 0; i < 42; i++) {
      const a = -direction * i * 0.04;
      orbit.globalAlpha = (0.22 + 0.75 * heat) * (1 - i / 42) ** 2;
      orbit.lineWidth = 0.022 - i * 0.0004;
      orbit.beginPath();
      orbit.arc(0, 0, 1.01, a - 0.022, a + 0.022);
      orbit.stroke();
    }
    orbit.strokeStyle = "#91dbff";
    for (const dot of dust) {
      const a = dot.angle + phaseTime / (1 + dot.offset) - angle;
      const r =
        1.03 +
        dot.offset * (0.42 + 0.39 * heat) +
        0.035 * Math.sin(a * 3 + phaseTime);
      orbit.globalAlpha =
        (0.13 + 0.84 * heat) *
        (1 - dot.offset * 0.75) *
        (0.58 + 0.41 * Math.cos(a + dot.offset * 3));
      orbit.lineWidth = dot.size;
      orbit.beginPath();
      orbit.arc(0, 0, r, a, a + 0.008 + dot.size * heat * 6);
      orbit.stroke();
    }
    orbit.restore();
  }
  let prevScroll = -1;
  let activeUntil = 0;
  let targetX = 0,
    targetY = 0,
    energy = 0,
    field,
    last = 0,
    frame = 0;
  let worker,
    busy = false,
    reset = true,
    origin = null;
  function resize() {
    reset = true;
    const scale = mobile
      ? Math.min(174 / innerWidth, 174 / innerHeight)
      : Math.min(258 / innerWidth, 220 / innerHeight);
    canvas.width = Math.round(innerWidth * scale);
    canvas.height = Math.round(innerHeight * scale);
    prevScroll = -1;
    field = {
      brush,
      image: brush.createImageData(canvas.width, canvas.height),
    };
  }
  resize();
  window.addEventListener("resize", () => {
    if (Math.abs(canvas.width / canvas.height - innerWidth / innerHeight) > 0.1)
      resize();
    prevScroll = -1;
  });
  // Never queue stale frames if a phone is busy rendering a swipe.

  if (mobile && window.Worker && location.protocol !== "file:") {
    try {
      worker = new Worker("smoke.js");
      worker.onmessage = ({ data }) => {
        busy = false;
        if (
          !reset &&
          data.width === canvas.width &&
          data.height === canvas.height
        )
          brush.putImageData(
            new ImageData(data.data, data.width, data.height),
            0,
            0,
          );
      };
      worker.onerror = () => {
        worker.terminate();
        worker = null;
        busy = false;
      };
    } catch {
      worker = null;
    }
  }
  function renderSmoke(dt) {
    if (worker) {
      busy = true;
      worker.postMessage({
        dt,
        width: canvas.width,
        height: canvas.height,
        x: targetX,
        y: targetY,
        energy,
        reset,
        origin,
      });
      reset = false;
      origin = null;
    } else {
      stir(field, dt, targetX, targetY, energy);
      brush.putImageData(field.image, 0, 0);
    }
  }
  const projects = [...document.querySelectorAll(".project")];
  const scene = document.querySelector(".hero-scene");

  function paint(time) {
    frame = 0;
    if (root.dataset.motion !== "on" || document.hidden) return;
    if (
      scrollY < innerHeight &&
      time - lastOrbit >= (!mobile && heat > 0.08 ? 15 : 30)
    ) {
      orbitFrame(time);
      lastOrbit = time;
    }
    const dt = Math.min(64, time - last);
    if (!busy && time < activeUntil && dt >= (mobile && !worker ? 45 : 30)) {
      energy *= Math.exp(-dt / 2300);
      renderSmoke(dt);
      last = time;
    }
    if (scrollY !== prevScroll) {
      prevScroll = scrollY;
      const tops = projects.map((el) => el.offsetTop - scrollY);
      scene.style.setProperty("--exit", Math.min(1, scrollY / innerHeight));
      projects.forEach((el, i) => {
        const progress = Math.max(
          0,
          Math.min(1, (innerHeight - tops[i]) / (innerHeight * 0.52)),
        );
        el.style.setProperty("--rest", (1 - progress) ** 2);
      });
    }
    frame = requestAnimationFrame(paint);
  }
  function point(e, start = false) {
    if (root.dataset.motion !== "on") return;
    const x = (2 * e.clientX) / innerWidth - 1,
      y = (2 * e.clientY) / innerHeight - 1;
    if (performance.now() > activeUntil) {
      if (activeUntil) resize();
      start = true;
    }
    if (scrollY < innerHeight) steer(e.clientX, e.clientY, start);
    activeUntil = performance.now() + 15000;
    if (start) {
      if (worker) origin = { x, y };
      field.x = x;
      field.y = y;
    }
    energy = Math.min(
      1,
      energy + (start ? 0.45 : Math.hypot(x - targetX, y - targetY) * 0.6),
    );
    targetX = x;
    targetY = y;
    if (scrollY >= innerHeight) return;
    scene.style.setProperty("--dx", x * 10 + "px");
    scene.style.setProperty("--dy", y * 8 + "px");
  }
  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "touch") point(e);
    },
    { passive: true },
  );
  for (const name of ["touchstart", "touchmove"]) {
    window.addEventListener(
      name,
      (e) => {
        if (e.touches.length === 1) point(e.touches[0], name === "touchstart");
      },
      { passive: true },
    );
  }
  function sync() {
    cancelAnimationFrame(frame);
    prevScroll = -1;
    frame = requestAnimationFrame(paint);
  }
  document.addEventListener("visibilitychange", sync);
  new MutationObserver(sync).observe(root, {
    attributeFilter: ["data-motion"],
  });
  sync();
})();
