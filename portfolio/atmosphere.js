(() => {
  const root = document.documentElement;
  const canvas = document.querySelector("#smoke");
  const brush = canvas.getContext("2d");
  const orbit = document.querySelector("#orbit").getContext("2d");
  const sparks = Array.from({ length: 560 }, () => ({
    radius: 1.14 + Math.random() ** 1.7 * 1.78,
    phase: Math.random() * Math.PI * 2,
    tilt: 0.13 + 0.065 * Math.random(),
    length: 0.005 + 0.082 * Math.random() ** 4,
  }));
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
  const dust = Array.from({ length: 240 }, () => ({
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
  const compact = matchMedia("(pointer: coarse), (max-width: 48rem)");
  let generation = 0;
  function resize() {
    generation++;
    pixels = null;
    const scale = compact.matches
      ? 144 / Math.max(innerWidth, innerHeight)
      : Math.min(258 / innerWidth, 220 / innerHeight);
    canvas.width = Math.round(innerWidth * scale);
    canvas.height = Math.round(innerHeight * scale);
    prevScroll = -1;
    field = {
      brush,
      image: brush.createImageData(canvas.width, canvas.height),
    };
  }
  window.addEventListener("resize", () => {
    if (Math.abs(canvas.width / canvas.height - innerWidth / innerHeight) > 0.1)
      resize();
    prevScroll = -1;
    schedule();
  });
  let release = 0,
    origin = null,
    worker = null,
    busy = false,
    pixels;
  // One pending frame at most. A slow device picks up the newest gesture
  // instead of replaying queued scroll events.
  if (compact.matches && window.Worker && location.protocol !== "file:") {
    try {
      worker = new Worker("smoke-flow.js");
      worker.onmessage = ({ data }) => {
        busy = false;
        if (data.generation !== generation) return;
        pixels = data.pixels;
        if (root.dataset.motion === "on")
          brush.putImageData(
            new ImageData(pixels, canvas.width, canvas.height),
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
    let plume;
    if (release > 0.001) {
      const { left, top, width, height } = scene.getBoundingClientRect();
      plume = {
        rect: { left, top, width, height },
        innerWidth,
        innerHeight,
        scrollY,
        release,
      };
      release *= 0.46;
    }
    const input = { dt, targetX, targetY, energy, plume, origin };
    origin = null;
    if (worker) {
      pixels ??= new Uint8ClampedArray(canvas.width * canvas.height * 4);
      worker.postMessage(
        {
          ...input,
          pixels,
          generation,
          width: canvas.width,
          height: canvas.height,
        },
        [pixels.buffer],
      );
      pixels = null;
      busy = true;
    } else {
      stir(field, input);
      brush.putImageData(field.image, 0, 0);
    }
  }
  resize();
  const projects = [...document.querySelectorAll(".project")];
  const scene = document.querySelector(".hero-scene");

  let gesture = null;
  function schedule() {
    if (!frame && !document.hidden && root.dataset.motion === "on")
      frame = requestAnimationFrame(paint);
  }
  window.addEventListener("scroll", schedule, { passive: true });
  function paint(time) {
    frame = 0;
    if (root.dataset.motion !== "on" || document.hidden) return;
    if (gesture) {
      const { px, py, x, y, start } = gesture;
      gesture = null;
      steer(px, py, start);
      scene.style.setProperty("--dx", x * 10 + "px");
      scene.style.setProperty("--dy", y * 8 + "px");
    }
    if (
      scrollY < innerHeight * 0.66 &&
      time - lastOrbit >= (heat > 0.08 ? 15 : 30)
    ) {
      orbitFrame(time);
      lastOrbit = time;
    }
    const dt = Math.min(64, time - last);
    if (!busy && time < activeUntil && dt >= 30) {
      energy *= Math.exp(-dt / 2300);
      renderSmoke(dt);
      last = time;
    }
    if (scrollY !== prevScroll) {
      const position = (y) =>
        Math.max(0, Math.min(1, y / (innerHeight * 0.66)));
      const progress = position(scrollY);
      if (prevScroll >= 0 && progress > position(prevScroll)) {
        release += progress - position(prevScroll);
        activeUntil = time + 15000;
      }
      if (scrollY < prevScroll) release = 0;
      const tops = projects.map((el) => el.offsetTop - scrollY);
      prevScroll = scrollY;
      scene.style.setProperty(
        "--exit",
        progress * progress * (3 - 2 * progress),
      );
      scene.style.setProperty(
        "--carry",
        Math.min(scrollY, innerHeight * 0.66) * 0.79 + "px",
      );

      projects.forEach((el, i) => {
        const progress = Math.max(
          0,
          Math.min(
            1,
            (innerHeight - tops[i] - i * innerHeight * 0.055) /
              (innerHeight * 0.395),
          ),
        );
        el.style.setProperty(
          "--rest",
          1 - progress * progress * (3 - 2 * progress),
        );
      });
    }
    if (time < activeUntil || scrollY < innerHeight * 0.66) schedule();
  }
  function point(e, start = false) {
    if (root.dataset.motion !== "on") return;
    const x = (2 * e.clientX) / innerWidth - 1,
      y = (2 * e.clientY) / innerHeight - 1;
    if (performance.now() > activeUntil) {
      if (activeUntil) resize();
      start = true;
    }
    const visible = scrollY < innerHeight * 0.66;
    if (visible)
      gesture = {
        px: e.clientX,
        py: e.clientY,
        x,
        y,
        start: start || gesture?.start,
      };
    activeUntil = performance.now() + 15000;
    if (start) {
      origin = { x, y };
    }
    energy = Math.min(
      1,
      energy + (start ? 0.45 : Math.hypot(x - targetX, y - targetY) * 0.6),
    );
    targetX = x;
    targetY = y;
    schedule();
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
