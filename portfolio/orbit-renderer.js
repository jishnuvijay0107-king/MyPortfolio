// Share the exact particle paths and blending between both rendering modes.
function createOrbitRenderer(canvas) {
  const orbit = canvas.getContext("2d");
  const tau = Math.PI * 2;
  const sparks = Array.from({ length: 560 }, () => ({
    radius: 1.14 + Math.random() ** 1.7 * 1.78,
    phase: Math.random() * Math.PI * 2,
    tilt: 0.13 + 0.065 * Math.random(),
    length: 0.005 + 0.082 * Math.random() ** 4,
  }));
  orbit.translate(480, 480);
  orbit.rotate(-0.349);
  orbit.scale(960 / 6.8, 960 / 6.8);
  const dust = Array.from({ length: 240 }, () => ({
    angle: Math.random() * tau,
    offset: Math.random() ** 2,
    size: 0.002 + Math.random() * 0.009,
  }));
  const flare = orbit.createRadialGradient(0, 0, 0, 0, 0, 0.62);
  flare.addColorStop(0, "#ffffff");
  flare.addColorStop(0.08, "#abeaffed");
  flare.addColorStop(0.3, "#227aff80");
  flare.addColorStop(1, "#003cff00");
  return function draw({ angle, phaseTime, heat, momentum }) {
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
  };
}

if (typeof document === "undefined") {
  let draw;
  self.onmessage = ({ data }) => {
    if (data.canvas) draw = createOrbitRenderer(data.canvas);
    draw(data);
    self.postMessage("done");
  };
}
