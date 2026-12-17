// Grid velocities in cells per 33 ms. Pressure removes compression,
// and vorticity confinement restores curls lost to interpolation.
// Split the disappearing rim into rotating plumes in the same velocity
// field as the pointer. Integrate by scroll distance, not frame count.

function shedLight(
  w,
  h,
  a,
  u,
  v,
  { rect, innerWidth, innerHeight, scrollY, release },
  spread,
) {
  const cx = ((rect.left + rect.width / 2) * w) / innerWidth;
  const cy = ((rect.top + rect.height / 2) * h) / innerHeight;
  const radius = (rect.width * 0.212 * w) / innerWidth;
  const progress = Math.min(1, scrollY / (innerHeight * 0.66));
  const width = spread * Math.max(2, radius * (0.106 + 0.097 * progress));
  const reach = Math.ceil(width * 2);
  const amount = Math.min(0.45, release * 2.5);

  // The Gaussian is separable. Evaluate each axis once per plume.
  const weights = new Float64Array(w);
  const falloff = -1 / (width * width);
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
    const left = Math.max(1, Math.floor(x - reach)),
      right = Math.min(w - 1, x + reach);
    for (let l = left; l < right; l++)
      weights[l] = Math.exp((l - x) ** 2 * falloff);
    const vx = dx * wave * 4 - dy * 4 - 2,
      vy = dy * wave * 4 + dx * 4 + 1.9;
    for (
      let j = Math.max(1, Math.floor(y - reach));
      j < Math.min(h - 1, y + reach);
      j++
    ) {
      const row = strength * Math.exp((j - y) ** 2 * falloff);
      for (let l = left; l < right; l++) {
        const i = j * w + l;
        const ink = row * weights[l];
        u[i] += ink * vx;
        v[i] += ink * vy;
        for (let c = 0; c < 3; c++) {
          const k = i * 5 + 2 + c;
          a[k] += 0.59 * ink * (rgb[c] - a[k] * 0.8);
        }
      }
    }
  }
}
function stir(field, { dt, targetX, targetY, energy, plume, origin, spread = 1, idle }) {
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
  if (origin) {
    field.x = origin.x;
    field.y = origin.y;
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
  const radius = spread * scale * (0.045 + 0.036 * energy);
  const hue = (field.phase += (speed / scale) * 1.85);
  const color = [0, -2.094, 2.094].map(
    (offset) => 0.14 + 0.86 * (0.5 + 0.5 * Math.cos(hue + offset + 3)) ** 1.6,
  );
  const drag = Math.exp(-dt / (idle ? 650 : 1960)),
    fade = Math.exp(-dt / (idle ? 1880 : 3250));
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
          a[k + 2 + c] += ink * (0.94 * color[c] - a[k + 2 + c] * 0.74);
      }
    }
  }
  if (plume) shedLight(w, h, a, u, v, plume, spread);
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
      a[i * 5] = Math.max(-6, Math.min(6, u[i] - 0.5 * (p[i + 1] - p[i - 1])));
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
}

// The worker retains the velocity and colour grids between frames.
// Only the small RGBA output buffer travels back and forth.
if (typeof document === "undefined") {
  let field;
  self.onmessage = ({ data }) => {
    const { width, height, generation, pixels } = data;
    if (field?.generation !== generation)
      field = { generation, image: { width, height } };
    field.image.data = pixels;
    stir(field, data);
    self.postMessage({ generation, pixels }, [pixels.buffer]);
  };
}
