(() => {
  const root = document.documentElement;
  const canvas = document.querySelector("#smoke");
  const brush = canvas.getContext("2d");
  const compact = matchMedia("(pointer: coarse), (max-width: 48rem)");
  const phone = matchMedia("(max-width: 48rem), (pointer: coarse) and (max-height: 32rem)");
  let orbitCanvas = document.querySelector("#orbit");
  let transferred = false,
    drawOrbit,
    orbitWorker,
    orbitBusy = false,
    transfer;
  function fallbackOrbit() {
    orbitWorker?.terminate();
    orbitWorker = null;
    if (transferred) {
      const replacement = orbitCanvas.cloneNode(false);
      orbitCanvas.replaceWith(replacement);
      orbitCanvas = replacement;
      transfer = null;
    }
    drawOrbit = createOrbitRenderer(orbitCanvas);
    orbitBusy = false;
  }
  if (
    compact.matches &&
    orbitCanvas.transferControlToOffscreen &&
    window.Worker &&
    location.protocol !== "file:"
  ) {
    try {
      orbitWorker = new Worker("orbit-renderer.js");
      orbitWorker.onmessage = () => {
        orbitBusy = false;
      };
      orbitWorker.onerror = fallbackOrbit;
      transfer = orbitCanvas.transferControlToOffscreen();
      transferred = true;
    } catch {
      fallbackOrbit();
    }
  } else fallbackOrbit();

  // Track the pointer in polar coordinates around the actual artwork.

  const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
  let angle = 0,
    aim = 0,
    momentum = 0,
    heat = 0,
    phaseTime = 0;
  let inputTime = -Infinity,
    lastOrbit = 0;
  function steer(px, py, start, bounds) {
    const now = performance.now();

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
    // Advance motion every frame, but never enqueue stale draws.
    if (orbitBusy) return;
    const state = { angle, phaseTime, heat, momentum };
    if (!orbitWorker) {
      drawOrbit(state);
      return;
    }
    orbitBusy = true;
    if (transfer) {
      orbitWorker.postMessage({ ...state, canvas: transfer }, [transfer]);
    } else orbitWorker.postMessage(state);
    transfer = null;
  }
  let prevScroll = -1;
  const smokeLifetime = 9000;
  let activeUntil = 0;
  let targetX = 0,
    targetY = 0,
    energy = 0,
    field,
    last = 0,
    frame = 0;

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
  function renderSmoke(dt, bounds) {
    let plume;
    if (release > 0.001) {
      const { left, top, width, height } = bounds;
      plume = {
        rect: { left, top, width, height },
        innerWidth,
        innerHeight,
        scrollY,
        release,
      };
      release *= 0.46;
    }
    const spread = phone.matches ? 0.92 : 1;
    const idle = performance.now() > activeUntil - smokeLifetime + 150;
    const input = { dt, targetX, targetY, energy, plume, origin, spread, idle };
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
    // Sample geometry once, before changing any styles.
    const dt = Math.min(64, time - last);
    if (activeUntil && time >= activeUntil) {
      // Clear the last frame and invalidate any pending worker response.
      activeUntil = 0;
      energy = release = 0;
      resize();
    }
    const smokeDue = !busy && time < activeUntil && dt >= 30;
    const bounds =
      gesture || (smokeDue && release > 0.001)
        ? scene.getBoundingClientRect()
        : null;
    const tops =
      scrollY !== prevScroll
        ? projects.map((el) => el.offsetTop - scrollY)
        : null;
    if (gesture) {
      const { px, py, x, y, start } = gesture;
      gesture = null;
      steer(px, py, start, bounds);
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
    if (smokeDue) {
      energy *= Math.exp(-dt / 2300);
      renderSmoke(dt, bounds);
      last = time;
    }
    if (scrollY !== prevScroll) {
      const position = (y) =>
        Math.max(0, Math.min(1, y / (innerHeight * 0.66)));
      const progress = position(scrollY);
      if (prevScroll >= 0 && progress > position(prevScroll)) {
        release += progress - position(prevScroll);
        activeUntil = time + smokeLifetime;
      }
      if (scrollY < prevScroll) release = 0;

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
    activeUntil = performance.now() + smokeLifetime;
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
