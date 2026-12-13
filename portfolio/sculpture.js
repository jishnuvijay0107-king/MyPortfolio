import {
  BufferGeometry, Float32BufferAttribute, Mesh, PerspectiveCamera,
  Scene, ShaderMaterial, WebGLRenderer,
} from "./vendor/three.module.min.js";

const vertexShader = `
  varying vec3 surface;
  varying vec3 direction;
  varying vec2 coordinates;

  void main() {
    vec4 point = modelViewMatrix * vec4(position, 1.0);
    surface = normalize(normalMatrix * normal);
    direction = -point.xyz;
    coordinates = uv;
    gl_Position = projectionMatrix * point;
  }
`;

const fragmentShader = `
  varying vec3 surface;
  varying vec3 direction;
  varying vec2 coordinates;

  float reflection(vec3 reflected, vec3 light, float sharpness) {
    return pow(max(0.0, dot(reflected, normalize(light))), sharpness);
  }

  void main() {
    vec3 view = normalize(direction);
    vec3 normal = normalize(surface);
    vec3 reflected = reflect(-view, normal);
    float edge = pow(1.0 - max(0.0, dot(normal, view)), 2.7);
    float key = reflection(reflected, vec3(-1.0, 1.5, 1.0), 11.0);
    float strip = reflection(reflected, vec3(1.0, 0.65, -0.5), 33.0);
    float bounce = reflection(reflected, vec3(0.2, -1.0, 0.15), 6.0);
    float filament = exp(-3800.0 * pow(coordinates.y - 0.27, 2.0));
    float halo = exp(-130.0 * pow(coordinates.y - 0.27, 2.0));

    vec3 color = vec3(0.018, 0.029, 0.074);
    color += vec3(0.12, 0.23, 0.39) * key;
    color += vec3(0.65, 0.78, 1.0) * strip;
    color += vec3(0.02, 0.14, 0.45) * bounce;
    color += vec3(0.11, 0.31, 0.68) * edge;
    color += vec3(0.025, 0.13, 0.55) * halo;
    color += vec3(0.11, 0.47, 1.0) * filament;
    gl_FragColor = vec4(color, 1.0);
  }
`;

function createRibbon() {
  const lengthSteps = 128;
  const ringSteps = 24;
  const positions = [];
  const coordinates = [];
  const indices = [];

  for (let i = 0; i <= lengthSteps; i++) {
    const t = i / lengthSteps * Math.PI * 2;
    const twist = 2 * t + 0.48 * Math.sin(t);
    const radius = 1.27 + 0.17 * Math.cos(3 * t);
    const width = 0.46 + 0.1 * Math.sin(3 * t + 0.8);

    for (let j = 0; j <= ringSteps; j++) {
      const angle = j / ringSteps * Math.PI * 2;
      const wide = width * Math.cos(angle);
      const thin = 0.125 * Math.sin(angle);
      const radial = wide * Math.cos(twist) - thin * Math.sin(twist);
      const height = wide * Math.sin(twist) + thin * Math.cos(twist);
      positions.push(
        1.19 * (radius + radial) * Math.cos(t),
        (radius + radial) * Math.sin(t),
        0.29 * Math.sin(2 * t) + height,
      );
      coordinates.push(i / lengthSteps, j / ringSteps);

      if (i === 0 || j === 0) continue;
      const end = i * (ringSteps + 1) + j;
      const previous = end - ringSteps - 1;
      indices.push(previous - 1, previous, end - 1, previous, end, end - 1);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(coordinates, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute("normal");

  // Blend normals across the duplicated UV seams so highlights stay continuous.
  function blendNormals(first, second) {
    const x = normals.getX(first) + normals.getX(second);
    const y = normals.getY(first) + normals.getY(second);
    const z = normals.getZ(first) + normals.getZ(second);
    const length = Math.hypot(x, y, z) || 1;
    normals.setXYZ(first, x / length, y / length, z / length);
    normals.setXYZ(second, x / length, y / length, z / length);
  }

  for (let i = 0; i <= lengthSteps; i++) {
    const start = i * (ringSteps + 1);
    blendNormals(start, start + ringSteps);
  }
  for (let j = 0; j <= ringSteps; j++) {
    blendNormals(j, lengthSteps * (ringSteps + 1) + j);
  }
  return geometry;
}

export function mountSculpture(canvas) {
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch {
    return;
  }

  const hero = canvas.closest(".hero");
  const sequence = hero.parentElement;
  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1, 0.1, 30);
  const ribbon = new Mesh(createRibbon(), new ShaderMaterial({
    vertexShader, fragmentShader,
  }));
  scene.add(ribbon);

  const root = document.documentElement;
  let frame = 0;
  let visible = true;
  let available = true;
  let scrollDistance = 1;
  let scrollStart = 0;
  let angle = -0.55;
  let lastTime = 0;

  function schedule() {
    if (!frame && available && visible && !document.hidden && root.dataset.motion !== "off") {
      frame = requestAnimationFrame(render);
    }
  }

  function render(time) {
    frame = 0;
    if (!available || !visible || root.dataset.motion === "off") return;

    // Leave a short hold at the end of the pinned scene before the handoff.
    const progress = Math.min(1, Math.max(0, (window.scrollY - scrollStart) / (scrollDistance * 0.94)));
    const eased = progress * progress * (3 - 2 * progress);
    const target = -0.55 + eased * Math.PI * 2;
    const elapsed = lastTime ? Math.min(45, time - lastTime) : 16;
    lastTime = time;
    const remaining = target - angle;
    angle = Math.abs(remaining) < 0.003 ? target : angle + remaining * (1 - Math.exp(-elapsed / 55));

    ribbon.rotation.set(-0.48 + 0.20 * Math.sin(angle), angle, -0.24);
    renderer.render(scene, camera);
    hero.classList.add("has-sculpture");

    if (angle !== target) schedule();
    else lastTime = 0;
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio, 1.5, Math.sqrt(1300000 / (width * height)));
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.position.z = Math.max(5.6, 5.6 / camera.aspect);
    camera.updateProjectionMatrix();
    scrollStart = sequence.getBoundingClientRect().top + window.scrollY;
    scrollDistance = Math.max(1, sequence.offsetHeight - hero.offsetHeight);
    if (root.dataset.motion === "off" && available && visible) renderer.render(scene, camera);
    schedule();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  resizeObserver.observe(sequence);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible) {
      cancelAnimationFrame(frame);
      frame = 0;
      lastTime = 0;
    }
    schedule();
  }).observe(hero);
  new MutationObserver(schedule).observe(root, { attributeFilter: ["data-motion"] });
  window.addEventListener("scroll", schedule, { passive: true });
  document.addEventListener("visibilitychange", schedule);
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    available = false;
    hero.classList.remove("has-sculpture");
  });
  canvas.addEventListener("webglcontextrestored", () => {
    available = true;
    schedule();
  });

  resize();
}
