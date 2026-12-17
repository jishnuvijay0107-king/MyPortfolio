(() => {
  const root = document.documentElement;
  const canvas = document.querySelector("#smoke");
  const brush = canvas.getContext("2d");
  const print = document.querySelector("#print").getContext("2d");
  // Synthetic whorl with broken ridges dissolving into specks at the edges.
  function fingerprint() {
    let seed = 153;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    print.translate(600, 575);
    print.rotate(0.35);
    const light = print.createLinearGradient(-380, -320, 350, 320);
    ["#1652ff", "#98faff", "#409bff", "#305bfb", "#8ccfff"].forEach((c, i) =>
      light.addColorStop(i / 4, c),
    );
    print.fillStyle = light;
    for (let y = -525; y < 530; y += 2) {
      for (let x = -400; x < 400; x += 2) {
        const v = y / 490,
          u = x / 370;
        const edge = Math.hypot(u * (1 + 0.11 * v), v);
        if (edge > 1.05) continue;
        const a = u + 0.12 * Math.sin(v * 4 + u) - 0.06;
        const b = v + 0.12 * Math.sin(u * 3 + v) + 0.11;
        const r = Math.hypot(a, b);
        const fold =
          Math.hypot(a, b * 0.8) - 0.22 * Math.exp(-8 * a * a) * Math.max(0, b);
        const phase =
          fold * 136 + 2 * Math.atan2(b, a) + 0.85 * Math.sin(14 * u + 6 * v);
        const dissolve = Math.max(0, edge - 0.61 + 0.18 * Math.sin(4 * v - u));
        if (
          Math.cos(phase) < 0.22 + 0.18 * Math.sin(y * 0.06 + x * 0.04) ||
          rand() < dissolve ||
          r < 0.02
        )
          continue;
        const scatter = rand() < 0.045 ? 230 : 90 * dissolve * dissolve;
        print.globalAlpha =
          Math.min(1, (1.06 - edge) * 5) * (0.3 + 0.7 * rand());
        const size = 1 + rand() * 2;
        print.fillRect(
          x + (rand() - 0.5) * scatter,
          y + (rand() - 0.5) * scatter,
          size,
          size,
        );
      }
    }
  }
  fingerprint();
  let prevScroll = -1;
  let targetX = 0,
    targetY = 0,
    energy = 0,
    field,
    last = 0,
    frame = 0;
  function resize() {
    const scale = Math.min(190 / innerWidth, 192 / innerHeight);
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
  // Semi-Lagrangian transport. Carry velocity and dye together so a turn
  // bends the previous stroke, even after the pointer has stopped.
  function stir(field, dt) {
    const { image, brush } = field;
    const { width: w, height: h, data } = image;
    if (!field.flow) {
      field.flow = new Float32Array(w * h * 5);
      field.next = new Float32Array(w * h * 5);
      field.x = targetX;
      field.y = targetY;
      field.phase = 0;
    }
    const a = field.flow,
      b = field.next;
    const dx = (targetX - field.x) * w * 0.5,
      dy = (targetY - field.y) * h * 0.5;
    const speed = Math.hypot(dx, dy);
    const radius = Math.min(w, h) * (0.095 + 0.07 * energy);
    const gain = Math.min(1, speed / (radius * 0.5));
    const cx = (1 + field.x) * w * 0.5 + dx * 0.5,
      cy = (1 + field.y) * h * 0.5 + dy * 0.5;
    field.x = targetX;
    field.y = targetY;
    field.phase += Math.min(speed / radius, 0.8) * 0.32;
    const hue = field.phase;
    const color = [
      0.51 + 0.36 * Math.sin(hue * 2),
      0.59 + 0.4 * Math.cos(hue),
      0.71 + 0.29 * Math.sin(hue),
    ];
    const decay = Math.exp(-dt / 1700),
      drag = Math.exp(-dt / 680);
    const step = dt / 33;
    const force = (0.23 * Math.min(1, radius / (speed + 0.01))) / step;
    const t = performance.now() * 0.0008;
    const sx = Array.from(
      { length: w },
      (_, i) => Math.sin(i * 0.16 + t) + 0.48 * Math.cos(i * 0.31 - t),
    );
    const sy = Array.from(
      { length: h },
      (_, i) => Math.cos(i * 0.15 - t) + 0.52 * Math.sin(i * 0.28 + t),
    );
    for (let j = 0, i = 0, k = 0; j < h; j++) {
      const center =
        0.5 + 0.32 * Math.sin(t * 0.54 + (j / h) * 4) - 0.04 * sy[j];
      for (let l = 0; l < w; l++, i += 5) {
        const curl = 0.28 * step;
        const u = Math.max(
          0,
          Math.min(w - 1.001, l - a[i] * step + curl * sy[j]),
        );
        const v = Math.max(
          0,
          Math.min(h - 1.001, j - a[i + 1] * step + curl * sx[l]),
        );
        const fx = u % 1,
          fy = v % 1;
        const p = 5 * (Math.floor(v) * w + Math.floor(u)),
          q = p + 5 * w;
        for (let c = 0; c < 5; c++) {
          b[i + c] =
            (1 - fy) * (a[p + c] * (1 - fx) + a[p + c + 5] * fx) +
            fy * (a[q + c] * (1 - fx) + a[q + c + 5] * fx);
        }
        // A pair of counter-rotating eddies on opposite sides of the stroke.
        const rx = (l - cx) / radius,
          ry = (j - cy) / radius;
        const r = rx * rx + ry * ry,
          fall = Math.exp(-r);
        const spin = 2 * (dx * ry - dy * rx);
        b[i] = b[i] * drag + force * fall * (dx - ry * spin);
        b[i + 1] = b[i + 1] * drag + force * fall * (dy + rx * spin);
        const ink = gain * fall * (0.035 + r) * (0.32 + energy * 0.95);
        const mist = 0.003 * step * Math.exp(-((l / w - center) ** 2) * 32);
        for (let c = 0; c < 3; c++) {
          const n = i + 2 + c;
          b[n] = b[n] * decay * (1 - ink) + ink * color[c] + mist * (c + 1);
          data[k++] = 255 * b[n] * Math.sqrt(b[n]);
        }
        data[k++] = 240;
      }
    }
    field.flow = b;
    field.next = a;
    brush.putImageData(image, 0, 0);
  }

  const projects = [...document.querySelectorAll(".project")];
  const scene = document.querySelector(".hero-scene");

  function paint(time) {
    frame = 0;
    if (root.dataset.motion !== "on" || document.hidden) return;
    const dt = Math.min(64, time - last);
    if (dt >= 30) {
      energy *= Math.exp(-dt / 2300);
      stir(field, dt);
      last = time;
    }
    if (scrollY !== prevScroll) {
      prevScroll = scrollY;
      scene.style.setProperty("--exit", Math.min(1, scrollY / innerHeight));
      const tops = projects.map((el) => el.offsetTop - scrollY);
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
    if (start) {
      field.x = x;
      field.y = y;
    }
    energy = Math.min(
      1,
      energy + (start ? 0.45 : Math.hypot(x - targetX, y - targetY) * 0.6),
    );
    targetX = x;
    targetY = y;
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
