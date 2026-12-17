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
  let activeUntil = 0;
  let targetX = 0,
    targetY = 0,
    energy = 0,
    field,
    last = 0,
    frame = 0;
  function resize() {
    const scale = Math.min(258 / innerWidth, 220 / innerHeight);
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
  // Grid velocities in cells per 33 ms. Pressure removes compression,
  // and vorticity confinement restores curls lost to interpolation.
  function stir(field, dt) {
    const { image } = field;
    const { width: w, height: h, data } = image;
    const count = w * h,
      step = dt / 33;
    if (!field.u) {
      for (const k of ["u", "v", "pressure", "curl", "div"])
        field[k] = new Float32Array(count);
      field.a = new Float32Array(count * 5);
      field.b = new Float32Array(count * 5);
      field.x = targetX;
      field.y = targetY;
      field.phase = 0;
    }
    const { a, b, u, v, pressure: p, curl, div } = field;
    const x0 = ((1 + field.x) * w) / 2,
      y0 = ((1 + field.y) * h) / 2;
    const dx = ((targetX - field.x) * w) / 2,
      dy = ((targetY - field.y) * h) / 2;
    field.x = targetX;
    field.y = targetY;
    const speed = Math.hypot(dx, dy),
      scale = Math.min(w, h);
    const radius = scale * (0.041 + 0.029 * energy);
    const hue = (field.phase += (speed / scale) * 1.85);
    const color = [0, -2.094, 2.094].map(
      (offset) => 0.14 + 0.86 * (0.5 + 0.5 * Math.cos(hue + offset + 3)) ** 1.6,
    );
    const drag = Math.exp(-dt / 1550),
      fade = Math.exp(-dt / 2150);
    const strength = Math.min(1, speed / radius);
    const push = (0.44 * Math.min(1, radius / (speed + 0.001))) / step;
    const inv = 1 / (speed * speed + 0.0001);
    // Deposit a ribbon along the whole sampled gesture, including fast swipes.
    for (let j = 0, i = 0; j < h; j++) {
      for (let l = 0; l < w; l++, i++) {
        const x = l - x0,
          y = j - y0;
        const f = Math.min(1, Math.max(0, (x * dx + y * dy) * inv));
        const r = ((x - f * dx) ** 2 + (y - f * dy) ** 2) / (radius * radius);
        const force = r < 12 ? Math.exp(-r * 0.7) * push : 0;
        const k = 5 * i;
        const rx = (x - f * dx) / radius,
          ry = (y - f * dy) / radius;
        const wake =
          (dx * ry - dy * rx) * 0.86 + speed * 0.38 * Math.sin(hue * 3);
        u[i] = a[k] * drag + (dx - ry * wake) * force;
        v[i] =
          a[k + 1] * drag +
          (dy + rx * wake) * force -
          0.028 * step * (a[k + 2] + a[k + 3] + a[k + 4]);
        if (r < 8 && strength > 0) {
          const ink =
            strength * (0.42 * Math.exp(-r * 0.65) + 0.5 * Math.exp(-r * 11));
          for (let c = 0; c < 3; c++)
            a[k + 2 + c] += ink * (color[c] - a[k + 2 + c] * 0.74);
        }
      }
    }
    const end = count - w - 1;
    // No through-flow or wraparound at the viewport edges.
    for (let i = 0; i < count; i += w) {
      u[i] = v[i] = u[i + w - 1] = v[i + w - 1] = 0;
    }
    for (let i = w + 1; i < end; i++) {
      if (i % w === 0 || i % w === w - 1) continue;
      curl[i] = 0.5 * (v[i + 1] - v[i - 1] - u[i + w] + u[i - w]);
    }
    for (let i = w + 1; i < end; i++) {
      if (i % w === 0 || i % w === w - 1) continue;
      const gx = Math.abs(curl[i + 1]) - Math.abs(curl[i - 1]);
      const gy = Math.abs(curl[i + w]) - Math.abs(curl[i - w]);
      const spin =
        (0.29 * step * curl[i]) / Math.sqrt(gx * gx + gy * gy + 0.00001);
      u[i] += gy * spin;
      v[i] -= gx * spin;
    }
    for (let i = w + 1; i < end; i++) {
      if (i % w === 0 || i % w === w - 1) continue;
      div[i] = 0.5 * (u[i + 1] - u[i - 1] + v[i + w] - v[i - w]);
      p[i] *= 0.8;
    }
    for (let pass = 0; pass < 10; pass++) {
      for (let j = 1; j < h - 1; j++) {
        for (let i = j * w + 1; i < (j + 1) * w - 1; i++)
          p[i] = 0.25 * (p[i - 1] + p[i + 1] + p[i - w] + p[i + w] - div[i]);
      }
    }
    for (let j = 1; j < h - 1; j++) {
      for (let i = j * w + 1; i < (j + 1) * w - 1; i++) {
        a[i * 5] = Math.max(
          -6,
          Math.min(6, u[i] - 0.5 * (p[i + 1] - p[i - 1])),
        );
        a[i * 5 + 1] = Math.max(
          -6,
          Math.min(6, v[i] - 0.5 * (p[i + w] - p[i - w])),
        );
      }
    }
    // Trace backwards through the projected flow and carry the smoke along.
    for (let j = 1; j < h - 1; j++) {
      for (let l = 1; l < w - 1; l++) {
        const i = j * w + l,
          k = 5 * i;
        const x = Math.max(0, Math.min(w - 1.001, l - a[k] * step));
        const y = Math.max(0, Math.min(h - 1.001, j - a[k + 1] * step));
        const fx = x - (x | 0),
          fy = y - (y | 0);
        const m = 5 * ((y | 0) * w + (x | 0)),
          n = m + 5 * w;
        for (let c = 0; c < 5; c++) {
          const value =
            (1 - fy) * (a[m + c] * (1 - fx) + a[m + c + 5] * fx) +
            fy * (a[n + c] * (1 - fx) + a[n + c + 5] * fx);
          b[k + c] = c < 2 ? value : value * fade;
          if (c >= 2) data[4 * i + c - 2] = 235 * b[k + c];
        }
        data[i * 4 + 3] = 237;
      }
    }
    field.a = b;
    field.b = a;
    brush.putImageData(image, 0, 0);
  }
  const projects = [...document.querySelectorAll(".project")];
  const scene = document.querySelector(".hero-scene");

  function paint(time) {
    frame = 0;
    if (root.dataset.motion !== "on" || document.hidden) return;
    const dt = Math.min(64, time - last);
    if (time < activeUntil && dt >= 30) {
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
    if (performance.now() > activeUntil) {
      if (activeUntil) resize();
      start = true;
    }
    activeUntil = performance.now() + 9500;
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
