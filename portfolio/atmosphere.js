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
  function resize() {
    const scale = compact.matches
      ? 144 / Math.max(innerWidth,innerHeight)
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
  // Grid velocities in cells per 33 ms. Pressure removes compression,
  // and vorticity confinement restores curls lost to interpolation.
  // Split the disappearing rim into rotating plumes in the same velocity
  // field as the pointer. Integrate by scroll distance, not frame count.
  let release = 0;
  function shedLight(w, h, a, u, v) {
    const rect = scene.getBoundingClientRect();
    const cx = ((rect.left + rect.width / 2) * w) / innerWidth;
    const cy = ((rect.top + rect.height / 2) * h) / innerHeight;
    const radius = (rect.width * 0.212 * w) / innerWidth;
    const progress = Math.min(1, scrollY / (innerHeight * 0.66));
    const width = Math.max(2, radius * (0.115 + 0.105 * progress));
    const reach = Math.ceil(width * 2);
    const amount = Math.min(0.45, release * 2.5);
    release *= 0.46;
    for (let n = 0; n < 42; n++) {
      const angle = (n * Math.PI) / 21 + progress * 2;
      const wave = Math.sin(angle * 5 - progress * 9);
      const d = radius * (1 + 0.16 * progress * wave);
      const dx = Math.cos(angle),
        dy = Math.sin(angle);
      const x = cx + d * dx,
        y = cy + d * dy;
      const hue = angle + progress * 3;
      const rgb = [0, -2.094, 2.094].map(
        (off) => 0.085 + 0.915 * (0.5 + 0.5 * Math.cos(hue + off)) ** 2,
      );
      const strength = amount * (0.52 + 0.48 * wave);
      for (
        let j = Math.max(1, Math.floor(y - reach));
        j < Math.min(h - 1, y + reach);
        j++
      ) {
        for (
          let l = Math.max(1, Math.floor(x - reach));
          l < Math.min(w - 1, x + reach);
          l++
        ) {
          const i = j * w + l;
          const ink =
            strength *
            Math.exp(-((l - x) ** 2 + (j - y) ** 2) / (width * width));
          u[i] += ink * (dx * wave * 4 - dy * 4 - 2);
          v[i] += ink * (dy * wave * 4 + dx * 4 + 1.9);
          for (let c = 0; c < 3; c++) {
            const k = i * 5 + 2 + c;
            a[k] += 0.62 * ink * (rgb[c] - a[k] * 0.8);
          }
        }
      }
    }
  }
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
    const radius = scale * (0.05 + 0.04 * energy);
    const hue = (field.phase += (speed / scale) * 1.85);
    const color = [0, -2.094, 2.094].map(
      (offset) => 0.14 + 0.86 * (0.5 + 0.5 * Math.cos(hue + offset + 3)) ** 1.6,
    );
    const drag = Math.exp(-dt / 1960),
      fade = Math.exp(-dt / 3250);
    const strength = Math.min(1, speed / (radius * 0.73));
    const push = (0.28 * Math.min(1, radius / (speed + 0.001))) / step;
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
          (dx * ry - dy * rx) * 0.96 +
          speed * 0.56 * Math.sin(hue * 2.4 + Math.sin(hue));
        u[i] = a[k] * drag + (dx - ry * wake) * force;
        v[i] =
          a[k + 1] * drag +
          (dy + rx * wake) * force -
          0.019 * step * (a[k + 2] + a[k + 3] + a[k + 4]);
        if (r < 8 && strength > 0) {
          const ink =
            strength * (0.39 * Math.exp(-r * 0.52) + 0.5 * Math.exp(-r * 11));
          for (let c = 0; c < 3; c++)
            a[k + 2 + c] += ink * (color[c] - a[k + 2 + c] * 0.74);
        }
      }
    }
    if (release > 0.001) shedLight(w, h, a, u, v);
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
        (0.285 * step * curl[i]) / Math.sqrt(gx * gx + gy * gy + 0.00001);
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
    if (scrollY < innerHeight * .66 && time - lastOrbit >= (heat > 0.08 ? 15 : 30)) {
      orbitFrame(time);
      lastOrbit = time;
    }
    const dt = Math.min(64, time - last);
    if (time < activeUntil && dt >= 30) {
      energy *= Math.exp(-dt / 2300);
      stir(field, dt);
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
    const visible = scrollY < innerHeight * .66;
    if (visible) steer(e.clientX, e.clientY, start);
    activeUntil = performance.now() + 15000;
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
    if (!visible) return;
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
