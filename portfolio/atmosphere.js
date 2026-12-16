(() => {
  const root = document.documentElement;
  const canvas = document.querySelector(".hero-waves");
  const context = canvas.getContext("2d");
  const fogLayers = new Map();
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const smallScreen = window.matchMedia("(max-width: 48rem)");
  let targetX = 0;
  let energy = 0;
  let touchId = null;
  let touchWeight = 0;
  let targetY = 0;
  let x = 0;
  let y = 0;
  let width = 0;
  let height = 0;
  let waveInk;
  let heroVisible = false;
  let frame = 0;
  let lastDraw = 0;
  let lastFrame = 0;
  let elapsed = 0;
  let lastFluidDraw = 0;
  let fluidTime = 0;

  if (!("IntersectionObserver" in window) || !("ResizeObserver" in window)) return;

  function motionEnabled() {
    return root.dataset.motion === "on" && !document.hidden;
  }

  function schedule() {
    if (!frame && motionEnabled()) frame = requestAnimationFrame(paint);
  }

  function resize() {
    if (!context) return;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    width = bounds.width;
    height = bounds.height;
    const density = Math.min(devicePixelRatio, smallScreen.matches ? 1 : 1.35);
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    context.setTransform(density, 0, 0, density, 0, 0);
    waveInk = context.createLinearGradient(0, 0, width, 0);
    waveInk.addColorStop(0, "transparent");
    waveInk.addColorStop(.2, "#3179ff60");
    waveInk.addColorStop(.53, "#549affdf");
    waveInk.addColorStop(.76, "#b4deffdc");
    waveInk.addColorStop(1, "transparent");
    schedule();
  }

  function drawWaves() {
    if (!waveInk) return;
    context.clearRect(0, 0, width, height);
    const compact = smallScreen.matches;
    const lines = compact ? 7 : 12;
    const points = compact ? 48 : 76;
    const time = elapsed / 1000;
    const opening = Math.min(1, elapsed / 880);
    const amplitude = height * (compact ? .052 : .087);
    context.strokeStyle = waveInk;

    for (let line = 0; line < lines; line++) {
      const band = line / (lines - 1);
      context.beginPath();
      for (let point = 0; point <= points; point++) {
        const fraction = point / points;
        const spread = Math.sin(Math.PI * fraction);
        const pulse = Math.sin(fraction * 6.5 - time * .95 + band * 1.4);
        const ripple = Math.sin(fraction * 11.5 + time * .62 + band * 2.2);
        const horizon = height * (.57 - fraction * .18);
        const heightAtPoint = horizon + amplitude * spread * (pulse + .32 * ripple + band * .64)
          + y * spread * 23;
        const horizontal = fraction * width + x * spread * 30;
        if (point === 0) context.moveTo(horizontal, heightAtPoint);
        else context.lineTo(horizontal, heightAtPoint);
      }
      context.globalAlpha = opening * (.20 + .28 * Math.sin(Math.PI * band));
      context.lineWidth = line === Math.floor(lines / 2) ? 1.6 : .8;
      context.stroke();
    }
  }

  function createFluid(layer) {
    const surface = layer.querySelector(".atmosphere-fluid");
    const brush = surface.getContext("2d");
    if (!brush) return null;

    const width = smallScreen.matches ? 108 : 160;
    const wide = Boolean(layer.closest(".work"));

    const heightInPage = Math.min(layer.clientHeight, wide ? innerHeight : Infinity);
    const aspect = heightInPage / Math.max(1, layer.clientWidth);
    const height = Math.max(48, Math.min(150, Math.round(width * aspect)));
    surface.width = width;
    surface.height = height;
    return {
      brush, image: brush.createImageData(width, height), surface,
      top: layer.getBoundingClientRect().top + window.scrollY,
      height: heightInPage,

      wide,
    };
  }

  // Semi-Lagrangian transport. Carry velocity and dye together so a turn
  // bends the previous stroke, even after the pointer has stopped.
  function stir(field, dt) {
    const {image, brush} = field;
    const {width:w, height:h, data} = image;
    if (!field.flow) {
      field.flow = new Float32Array(w*h*5);
      field.next = new Float32Array(w*h*5);
      field.x = targetX;
      field.y = targetY;
      field.phase = 0;
    }
    const a = field.flow, b = field.next;
    const dx = (targetX-field.x)*w*.5, dy = (targetY-field.y)*h*.5;
    const speed = Math.hypot(dx,dy);
    const radius = Math.min(w,h)*(.125+.08*energy);
    const gain = Math.min(1, speed/(radius*.5));
    const cx = (1+field.x)*w*.5+dx*.5, cy = (1+field.y)*h*.5+dy*.5;
    field.x = targetX;
    field.y = targetY;
    field.phase += Math.min(speed/radius,.8)*.32;
    const hue = field.phase;
    const color = [
      .36 + .19*Math.sin(hue*2),
      .59 + .4*Math.cos(hue),
      .71 + .29*Math.sin(hue),
    ];
    const decay = Math.exp(-dt/1300), drag = Math.exp(-dt/510);
    const step = dt/33;
    const force = .23*Math.min(1,radius/(speed+.01))/step;
    for(let j=0,i=0,k=0;j<h;j++){
      for(let l=0;l<w;l++,i+=5){
        const u = Math.max(0,Math.min(w-1.001,l-a[i]*step));
        const v = Math.max(0,Math.min(h-1.001,j-a[i+1]*step));
        const fx=u%1, fy=v%1;
        const p=5*(Math.floor(v)*w+Math.floor(u)), q=p+5*w;
        for(let c=0;c<5;c++){
          b[i+c]=(1-fy)*(a[p+c]*(1-fx)+a[p+c+5]*fx)
            +fy*(a[q+c]*(1-fx)+a[q+c+5]*fx);
        }
        // A pair of counter-rotating eddies on opposite sides of the stroke.
        const rx=(l-cx)/radius, ry=(j-cy)/radius;
        const r=rx*rx+ry*ry, fall=Math.exp(-r);
        const spin=2*(dx*ry-dy*rx);
        b[i]=b[i]*drag+force*fall*(dx-ry*spin);
        b[i+1]=b[i+1]*drag+force*fall*(dy+rx*spin);
        const ink=gain*fall*(.12+r)*(.25+energy*.78);
        for(let c=0;c<3;c++){
          const n=i+2+c;
          b[n]=b[n]*decay*(1-ink)+ink*color[c];
          data[k++]=235*b[n]*b[n];
        }
        data[k++]=240;
      }
    }
    field.flow=b;
    field.next=a;
    brush.putImageData(image,0,0);
    field.surface.classList.add("is-painted");
  }

  function drawFluid(field, dt) {
    if (field.wide) return stir(field, dt);
    const { brush, image, surface } = field;
    const { width, height, data } = image;
    const top = field.top - window.scrollY;
    const focusX = .5 + x * .36;
    const pointerY = Math.max(.08, Math.min(.92, ((y + 1) * .5 * innerHeight - top) / field.height));
    const follow = finePointer.matches ? 1 : touchWeight;
    const focusY = .48 + (pointerY - .48) * follow;
    const time = fluidTime / 1000;
    const bloom = energy * .48;
    const envelope = 6.2 - bloom * 4.85;
    const spectrum = .44 + bloom * .55;
    const drift = Math.sin(time * .55) * .11;
    const pulse = Math.cos(time * .69) * .09;
    let offset = 0;

    for (let row = 0; row < height; row++) {
      const py = row / (height - 1);
      for (let column = 0; column < width; column++) {
        const px = column / (width - 1);
        const dx = px - focusX - drift;
        const dy = py - focusY - pulse;
        const fold = Math.sin(px * 5.4 - py * 2.9 + time * .48 + x * .8);
        const ridge = dy + dx * .52 + fold * .145;
        const halo = Math.exp(-envelope * (dx * dx + dy * dy));
        const blue = Math.exp(-(38 - bloom * 23) * ridge * ridge) * halo;
        const branch = ridge + .20 + .12 * Math.cos(py * 7 - px * 4 - time * .36);
        const ice = Math.exp(-(72 - bloom * 41) * branch * branch) * halo;
        const outer = ridge - .28 + Math.sin(px * 4.3 + time * .29) * .10;
        const spill = bloom * .55 * Math.exp(-17 * outer * outer) * halo;
        const shadow = Math.exp(-60 * (dx * dx + (dy + .035) * (dy + .035)));

        const falloff = Math.min(1, py * 5, (1 - py) * 5, px * 9, (1 - px) * 9);
        const light = Math.max(0, 1 - shadow * .84) * falloff;
        const grain = ((column * 37 + row * 131 + (column * row) % 89) % 37) / 36;
        const color = px * 7.8 + py * 3.2 + fold + time * .32;
        const beam = Math.min(1, blue + ice * .75 + spill);
        data[offset++] = 18 + beam * (33 + spectrum * (84 + 78 * Math.cos(color)));
        data[offset++] = 34 + beam * (41 + spectrum * (82 + 79 * Math.cos(color - 2.094)));
        data[offset++] = 64 + beam * (87 + spectrum * (59 + 58 * Math.cos(color + 2.094)));
        data[offset++] = (blue * 176 + ice * 163 + spill * 172) * light * (1 + bloom * 1.1) + grain * 2;
      }
    }

    brush.putImageData(image, 0, 0);
    surface.classList.add("is-painted");
  }

  function paint(time) {
    frame = 0;
    if (!motionEnabled()) return;
    const delta = lastFrame ? Math.min(time - lastFrame, 45) : 16;
    lastFrame = time;
    energy *= Math.exp(-delta / 2600);
    const ease = 1 - Math.exp(-delta / 170);
    x += (targetX - x) * ease;
    y += (targetY - y) * ease;
    const touchEase = 1 - Math.exp(-delta / (touchId !== null ? 80 : 500));
    touchWeight += (Number(touchId !== null) - touchWeight) * touchEase;

    const updateFluid = fogLayers.size && time - lastFluidDraw >= (smallScreen.matches ? 31 : 25);
    if (updateFluid) fluidTime += Math.min(time - lastFluidDraw, 75);

    for (const [layer, field] of fogLayers) {
      layer.style.setProperty("--fog-x", (x * innerWidth * .28).toFixed(1) + "px");
      layer.style.setProperty("--fog-y", (y * innerHeight * .12).toFixed(1) + "px");
      if (field && updateFluid) drawFluid(field, Math.min(60,time-lastFluidDraw));
    }
    if (updateFluid) lastFluidDraw = time;

    if (heroVisible) {
      elapsed += delta;
      if (!smallScreen.matches || time - lastDraw >= 31) {
        drawWaves();
        lastDraw = time;
      }
    }

    if (heroVisible || fogLayers.size) schedule();
    else lastFrame = 0;
  }

  const visibility = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.target === canvas) {
        heroVisible = Boolean(context && entry.isIntersecting);
      } else {
        entry.target.classList.toggle("is-visible", entry.isIntersecting);
        if (entry.isIntersecting) fogLayers.set(entry.target, createFluid(entry.target));
        else fogLayers.delete(entry.target);
      }
    }
    schedule();
  });

  visibility.observe(canvas);
  document.querySelectorAll(".atmosphere").forEach((layer) => visibility.observe(layer));
  new ResizeObserver(resize).observe(canvas);
  window.addEventListener("resize", () => {
    for (const layer of fogLayers.keys()) fogLayers.set(layer, createFluid(layer));
    schedule();
  });

  function moveGlow(clientX, clientY, strength) {
    const nextX = (clientX / innerWidth - .5) * 2;
    const nextY = (clientY / innerHeight - .5) * 2;
    energy = Math.min(1, energy + Math.hypot(nextX - targetX, nextY - targetY) * strength);
    targetX = nextX;
    targetY = nextY;
    schedule();
  }

  function centerGlow() {
    for (const field of fogLayers.values()) {
      if (field?.wide) field.x = field.y = 0;
    }
    targetX = 0;
    targetY = 0;
    schedule();
  }

  window.addEventListener("pointermove", (event) => {
    if (touchId !== null || !finePointer.matches || event.pointerType !== "mouse" || !motionEnabled()) return;
    moveGlow(event.clientX, event.clientY, .62);
  }, { passive: true });

  document.documentElement.addEventListener("pointerleave", () => {
    if (touchId === null) centerGlow();
  });

  // Touch events remain available during native panning. These listeners never cancel a gesture.
  window.addEventListener("touchstart", (event) => {
    if (!motionEnabled() || event.touches.length !== 1) return;
    const touch = event.touches[0];
    touchId = touch.identifier;
    energy = Math.max(energy, .44);
    moveGlow(touch.clientX, touch.clientY, 0);
    for (const field of fogLayers.values()) {
      if (field?.wide) {
        field.x = targetX;
        field.y = targetY;
      }
    }
  }, { passive: true });

  window.addEventListener("touchmove", (event) => {
    if (!motionEnabled() || touchId === null || event.touches.length !== 1) return;
    const touch = event.touches[0];
    if (touch.identifier === touchId) moveGlow(touch.clientX, touch.clientY, .48);
  }, { passive: true });

  function releaseTouch(event) {
    if (!Array.from(event.changedTouches).some((touch) => touch.identifier === touchId)) return;
    touchId = null;
    centerGlow();
  }

  window.addEventListener("touchend", releaseTouch, { passive: true });
  window.addEventListener("touchcancel", releaseTouch, { passive: true });

  function syncMotion() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastFrame = 0;
    if (motionEnabled()) schedule();
  }

  document.addEventListener("visibilitychange", syncMotion);
  new MutationObserver(syncMotion).observe(root, { attributeFilter: ["data-motion"] });
})();
