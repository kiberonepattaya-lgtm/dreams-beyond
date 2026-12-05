// ===== Open World: walk around a city, steal cars and planes =====
(function () {
  const wrap = document.getElementById("world-wrap");
  if (!wrap) return;
  const $ = (id) => document.getElementById(id);
  const overlay = $("world-overlay"), ovTitle = $("world-ov-title"), ovText = $("world-ov-text");
  const startBtn = $("world-start"), backBtn = $("world-back");
  const hudMode = $("world-mode"), hudSpeed = $("world-speed"), hudStolen = $("world-stolen");
  const hintEl = $("world-hint"), toastEl = $("world-toast"), mapCanvas = $("world-map");
  const mapCtx = mapCanvas.getContext("2d");

  const DEFAULT_TEXT = "Desktop only (needs mouse &amp; keyboard). A whole city, an airport and a lake to explore.<br>" +
    "<b>On foot:</b> WASD move &middot; Shift sprint &middot; Space jump &middot; Mouse look<br>" +
    "<b>F</b> get into the nearest car or plane &mdash; if someone is driving, you steal it! Press <b>F</b> again to get out.<br>" +
    "<b>Car:</b> W/S gas &amp; brake &middot; A/D steer &middot; Space handbrake<br>" +
    "<b>Plane:</b> W/S throttle &middot; A/D turn &middot; E nose up &middot; Q nose down (build speed on the runway first, at the airport to the east)<br>" +
    "<b>V</b> first / third-person view &middot; <b>Esc</b> pause";

  const GRID = 80, RH = 7, NB = 4, LANE = 3.5, EDGE = 780, PLANE_EDGE = 1100;
  const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // east, south, west, north (x east, z south)
  const CO = []; // sidewalk corner coordinates
  for (let k = -NB; k <= NB; k++) CO.push(k * GRID - 9, k * GRID + 9);
  const PARKS = new Set(["-1,0", "2,2", "-3,1", "1,-3"]);
  const LAKE = { x: -520, z: 430, r: 108 };

  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

  let renderer, scene, camera, clock, sun, dome, raf = 0, built = false;
  let state = "idle";
  let yaw = 0, pitch = 0.15, keys = {}, view = "third";
  const boxes = [], circles = [], vehicles = [], peds = [];
  let player, cur = null, stolen = 0, camH = 0;
  let toastT = 0, spawnT = 0, crashT = 0;
  const tmp = { x: 0, z: 0 };
  let HG, skinMat;

  const CARS = {
    sedan: { name: "Sedan", len: 4.5, w: 1.9, max: 36, acc: 13, cam: 8, camH: 3.2, fp: [-0.45, 1.3, -0.1], cabZ: 0.15 },
    sports: { name: "Sports car", len: 4.2, w: 1.95, max: 66, acc: 26, sport: true, cam: 8, camH: 2.8, fp: [-0.45, 1.15, 0.1], cabZ: 0.3 },
    taxi: { name: "Taxi", len: 4.5, w: 1.9, max: 34, acc: 12, taxi: true, cam: 8, camH: 3.2, fp: [-0.45, 1.3, -0.1], cabZ: 0.15 },
    truck: { name: "Pickup truck", len: 5.6, w: 2.2, max: 27, acc: 9, truck: true, cam: 10, camH: 3.8, fp: [-0.55, 1.95, -1.0], cabZ: -1.1 },
  };
  const PLANES = {
    cessna: { name: "Cessna", max: 58, vr: 24, acc: 10, r: 3.6, cam: 16, camH: 5, fp: [0, 2.4, -0.7] },
    jet: { name: "Jet", max: 150, vr: 50, acc: 28, r: 5.5, cam: 26, camH: 7.5, fp: [0, 2.5, -4.2] },
  };
  const CAR_COLORS = [0xc0392b, 0x2e86c1, 0x27ae60, 0x7d3c98, 0x2c3e50, 0xecf0f1, 0xe67e22, 0x16a085, 0x95a5a6];

  // ---------- Small helpers ----------
  const lc = (c) => new THREE.Color(c).convertSRGBToLinear(); // hex (sRGB) -> linear colour
  const lam = (c, r, m, o) => new THREE.MeshStandardMaterial(Object.assign({ color: lc(c), roughness: r == null ? 0.8 : r, metalness: m || 0 }, o));
  const phys = (c, o) => new THREE.MeshPhysicalMaterial(Object.assign({ color: lc(c) }, o));
  let ANISO = 4;
  function bx(parent, w, h, d, mat, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
  }
  function canvasTex(w, h, draw, rx, ry, lin) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    if (!lin) t.encoding = THREE.sRGBEncoding;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx || 1, ry || 1);
    t.anisotropy = ANISO;
    return t;
  }
  function rep(tex, rx, ry) { const t = tex.clone(); t.needsUpdate = true; t.repeat.set(rx, ry); return t; }
  function noise(g, w, h, base, amt, n) {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      const v = (Math.random() * amt) | 0;
      g.fillStyle = Math.random() < 0.5 ? "rgba(0,0,0," + v / 255 + ")" : "rgba(255,255,255," + v / 255 + ")";
      g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
  }
  // Matrix from position / rotation / scale (build-time only)
  function mx(x, y, z, rx, ry, rz, sx, sy, sz) {
    const o = mx.o || (mx.o = new THREE.Object3D());
    o.position.set(x, y, z); o.rotation.set(rx || 0, ry || 0, rz || 0);
    o.scale.set(sx == null ? 1 : sx, sy == null ? (sx == null ? 1 : sx) : sy, sz == null ? (sx == null ? 1 : sx) : sz);
    o.updateMatrix(); return o.matrix.clone();
  }
  const _c = new THREE.Color();
  const gray = (v) => _c.setRGB(v, v, v);
  // Per-vertex colour (fn returns a THREE.Color, linear)
  function vcolor(g, fn) {
    const p = g.attributes.position, a = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const k = fn(p.getX(i), p.getY(i), p.getZ(i), i); a[i * 3] = k.r; a[i * 3 + 1] = k.g; a[i * 3 + 2] = k.b; }
    g.setAttribute("color", new THREE.BufferAttribute(a, 3)); return g;
  }
  // Merge [geometry, matrix?, hexColor?] items into one non-indexed geometry
  function mergeG(list) {
    const P = [], N = [], U = [], C = []; let n = 0, col = false;
    const items = list.map((it) => {
      const g = it[0].index ? it[0].toNonIndexed() : it[0].clone();
      if (it[1]) g.applyMatrix4(it[1]);
      if (it[2] != null || g.attributes.color) col = true;
      return [g, it[2]];
    });
    for (const it of items) {
      const g = it[0], c = g.attributes.position.count; n += c;
      P.push(g.attributes.position.array); N.push(g.attributes.normal.array);
      U.push(g.attributes.uv ? g.attributes.uv.array : new Float32Array(c * 2));
      if (col) {
        if (g.attributes.color) C.push(g.attributes.color.array);
        else { const k = it[1] == null ? new THREE.Color(1, 1, 1) : lc(it[1]), a = new Float32Array(c * 3); for (let i = 0; i < c; i++) { a[i * 3] = k.r; a[i * 3 + 1] = k.g; a[i * 3 + 2] = k.b; } C.push(a); }
      }
    }
    const cat = (arr, len) => { const o = new Float32Array(len); let off = 0; arr.forEach((a) => { o.set(a, off); off += a.length; }); return o; };
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(cat(P, n * 3), 3));
    out.setAttribute("normal", new THREE.BufferAttribute(cat(N, n * 3), 3));
    out.setAttribute("uv", new THREE.BufferAttribute(cat(U, n * 2), 2));
    if (col) out.setAttribute("color", new THREE.BufferAttribute(cat(C, n * 3), 3));
    items.forEach((it) => it[0].dispose());
    return out;
  }
  // Smooth shading only across edges flatter than `deg` (flat flanks, smooth curves)
  function crease(geo, deg) {
    if (geo.index) geo = geo.toNonIndexed();
    const p = geo.attributes.position.array, n = p.length / 3, lim = Math.cos((deg * Math.PI) / 180);
    const raw = new Float32Array(n * 3), unit = new Float32Array(n * 3), map = new Map();
    for (let t = 0; t < n; t += 3) {
      const ax = p[t * 3], ay = p[t * 3 + 1], az = p[t * 3 + 2];
      const ux = p[t * 3 + 3] - ax, uy = p[t * 3 + 4] - ay, uz = p[t * 3 + 5] - az;
      const vx = p[t * 3 + 6] - ax, vy = p[t * 3 + 7] - ay, vz = p[t * 3 + 8] - az;
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, l = Math.hypot(cx, cy, cz) || 1;
      for (let k = 0; k < 3; k++) { const i = (t + k) * 3; raw[i] = cx; raw[i + 1] = cy; raw[i + 2] = cz; unit[i] = cx / l; unit[i + 1] = cy / l; unit[i + 2] = cz / l; }
    }
    for (let i = 0; i < n; i++) {
      const key = Math.round(p[i * 3] * 1000) + "," + Math.round(p[i * 3 + 1] * 1000) + "," + Math.round(p[i * 3 + 2] * 1000);
      let list = map.get(key); if (!list) map.set(key, (list = [])); list.push(i);
    }
    const out = new Float32Array(n * 3);
    map.forEach((list) => {
      for (const i of list) {
        let x = 0, y = 0, z = 0;
        for (const j of list) {
          if (unit[i * 3] * unit[j * 3] + unit[i * 3 + 1] * unit[j * 3 + 1] + unit[i * 3 + 2] * unit[j * 3 + 2] < lim) continue;
          x += raw[j * 3]; y += raw[j * 3 + 1]; z += raw[j * 3 + 2];
        }
        const l = Math.hypot(x, y, z) || 1;
        out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
      }
    });
    geo.setAttribute("normal", new THREE.BufferAttribute(out, 3));
    return geo;
  }
  // Extrude a (x, y) outline: x -> z (front at -z), thickness -> x (width), centred
  function extrudeSide(shape, width, bevel, seg) {
    const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.01, width - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: Math.min(0.035, bevel * 0.4), bevelSegments: seg || 3, curveSegments: 10, steps: 1 });
    g.translate(0, 0, -(width - bevel * 2) / 2);
    g.rotateY(-Math.PI / 2);
    return g;
  }
  // Flat horizontal plate from [x, z] points, `t` thick, centred on y = 0
  function flatPlate(pts, t) {
    const s = new THREE.Shape(); pts.forEach((p, i) => (i ? s.lineTo(p[0], -p[1]) : s.moveTo(p[0], -p[1])));
    const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false });
    g.rotateX(-Math.PI / 2); g.translate(0, -t / 2, 0); return g;
  }
  // Vertical plate in the (z, y) plane from [z, y] points, `t` thick across x
  function sidePlate(pts, t) {
    const s = new THREE.Shape(); pts.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])));
    const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false });
    g.translate(0, 0, -t / 2); g.rotateY(-Math.PI / 2); return g;
  }
  // Lathe body along z (profile = [radius, z] pairs, smoothed)
  function lathe(prof, seg) {
    const pts = new THREE.SplineCurve(prof.map((p) => new THREE.Vector2(p[0], p[1]))).getPoints(prof.length * 4);
    pts.forEach((p) => { p.x = Math.max(0.005, p.x); });
    const g = new THREE.LatheGeometry(pts, seg || 18); g.rotateX(Math.PI / 2); return g;
  }
  // Round bar between two points (x, y, z)
  function bar(x0, y0, z0, x1, y1, z1, th) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, len = Math.hypot(dx, dy, dz) || 1;
    const g = new THREE.BoxGeometry(th, len, th);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
    return [g, new THREE.Matrix4().compose(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), q, new THREE.Vector3(1, 1, 1))];
  }
  const hash3 = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
  function meshOf(parent, geo, mat, shadow) { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow !== false; parent.add(m); return m; }

  const inst = (g, m, n) => { const i = new THREE.InstancedMesh(g, m, n); i.frustumCulled = false; return i; }; // r128 culls instances by the origin only


  function show(title, text, btn) {
    ovTitle.textContent = title; ovText.innerHTML = text; startBtn.textContent = btn; overlay.hidden = false;
  }
  function toast(t) { toastEl.textContent = t; toastEl.classList.add("on"); toastT = 3; }

  // ---------- Collision ----------
  // Pushes object o (with x,z) out of buildings/trees. y = height of the object (for planes).
  function resolve(o, r, y) {
    const yy = y || 0;
    let hit = false;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (yy > b.h + 1.5) continue;
      const cx = Math.max(b.x0, Math.min(o.x, b.x1)), cz = Math.max(b.z0, Math.min(o.z, b.z1));
      const dx = o.x - cx, dz = o.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      hit = true;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; o.x += dx * k; o.z += dz * k; }
      else {
        const l = o.x - b.x0, rr = b.x1 - o.x, t = o.z - b.z0, bt = b.z1 - o.z, m = Math.min(l, rr, t, bt);
        if (m === l) o.x = b.x0 - r; else if (m === rr) o.x = b.x1 + r; else if (m === t) o.z = b.z0 - r; else o.z = b.z1 + r;
      }
    }
    for (let i = 0; i < circles.length; i++) {
      const c = circles[i];
      if (yy > c.h + 1.5) continue;
      const dx = o.x - c.x, dz = o.z - c.z, rr = r + c.r;
      const d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr) continue;
      hit = true;
      const d = Math.sqrt(d2) || 0.001, k = (rr - d) / d;
      o.x = c.x + dx * k; o.z = c.z + dz * k;
    }
    return hit;
  }
  function inBox(x, y, z) {
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (y < b.h && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return true;
    }
    return false;
  }

  // ---------- Textures & scenery ----------
  let skyMat, lakeNormal, windsock, SUN_DIR;

  function buildSky() {
    skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sun: { value: SUN_DIR }, time: { value: 0 } },
      vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: [
        "uniform vec3 sun; uniform float time; varying vec3 d;",
        "float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }",
        "float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hs(i), hs(i + vec2(1.0, 0.0)), f.x), mix(hs(i + vec2(0.0, 1.0)), hs(i + vec2(1.0, 1.0)), f.x), f.y); }",
        "float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + vec2(17.0, 9.0); a *= 0.5; } return s; }",
        "void main(){",
        "  float h = d.y;",
        "  vec3 zen = vec3(0.13, 0.34, 0.74), hor = vec3(0.75, 0.86, 0.95);",
        "  vec3 c = h > 0.0 ? mix(hor, zen, pow(clamp(h, 0.0, 1.0), 0.5)) : hor;",
        "  float s = max(dot(d, sun), 0.0);",
        "  c += vec3(1.0, 0.85, 0.6) * (pow(s, 6.0) * 0.2 + pow(s, 48.0) * 0.35);",
        "  c += vec3(1.0, 0.96, 0.82) * smoothstep(0.9993, 0.9997, s) * 3.0;",
        "  if (h > 0.0) {",
        "    vec2 uv = d.xz / (h + 0.2) * 1.5 + vec2(time * 0.006, 0.0);",
        "    float n = fbm(uv);",
        "    float cl = smoothstep(0.5, 0.8, n) * smoothstep(0.0, 0.1, h);",
        "    vec3 cc = mix(vec3(0.66, 0.72, 0.82), vec3(1.0), smoothstep(0.5, 0.9, n));",
        "    cc += vec3(1.0, 0.9, 0.7) * pow(s, 5.0) * 0.35;",
        "    c = mix(c, cc, cl * 0.92);",
        "  }",
        "  gl_FragColor = vec4(c, 1.0);",
        "}",
      ].join("\n"),
    });
    dome = new THREE.Mesh(new THREE.SphereGeometry(2600, 32, 16), skyMat);
    dome.renderOrder = -2; dome.frustumCulled = false;
    scene.add(dome);
    // Distant mountains: lumpy cones, one merged mesh with vertex colours
    const parts = [];
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + rnd(-0.1, 0.1), r = rnd(1550, 1850), h = rnd(170, 400), rad = rnd(190, 320);
      const g = new THREE.ConeGeometry(rad, h, 12, 5); g.translate(0, h / 2 - 5, 0);
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k), y = p.getY(k), z = p.getZ(k), j = 1 + (hash3(x * 0.05 + i, y * 0.05, z * 0.05) - 0.5) * 0.35;
        if (y > -4) p.setXYZ(k, x * j, y * (1 + (hash3(x * 0.03, i, z * 0.03) - 0.5) * 0.12), z * j);
      }
      g.computeVertexNormals();
      const snow = new THREE.Color(0xf2f6fa).convertSRGBToLinear(), rock = new THREE.Color(0x6e7782).convertSRGBToLinear(), grn = new THREE.Color(0x3d5d44).convertSRGBToLinear(), out = new THREE.Color();
      vcolor(g, (x, y) => { const t = (y + 5) / h; return t > 0.72 ? out.copy(snow) : t > 0.35 ? out.copy(rock).lerp(grn, 0.15) : out.copy(grn).lerp(rock, t / 0.35 * 0.6); });
      g.translate(Math.cos(a) * r, 0, Math.sin(a) * r);
      parts.push([g]);
    }
    const mt = new THREE.Mesh(mergeG(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
    scene.add(mt);
  }

  function skyEnv() {
    const t = canvasTex(512, 256, (g, w, h) => {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, "#2f5fa8"); grd.addColorStop(0.42, "#a9c6e6"); grd.addColorStop(0.5, "#e4ecf4");
      grd.addColorStop(0.52, "#7a8570"); grd.addColorStop(1, "#4a5240");
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(255,255,255,0.35)"; // soft clouds
      for (let i = 0; i < 26; i++) { g.beginPath(); g.ellipse(Math.random() * w, rnd(20, 90), rnd(20, 50), rnd(4, 9), 0, 0, 7); g.fill(); }
      g.fillStyle = "rgba(90,100,110,0.5)";
      for (let x = 0; x < w; x += 6) { const bh = 3 + Math.random() * 12; g.fillRect(x, h * 0.5 - bh, 5, bh); }
      const sx = w * (0.5 + Math.atan2(SUN_DIR.x, -SUN_DIR.z) / (2 * Math.PI)), sy = h * (0.5 - Math.asin(SUN_DIR.y) / Math.PI);
      const sun = g.createRadialGradient(sx, sy, 0, sx, sy, 40);
      sun.addColorStop(0, "rgba(255,250,235,1)"); sun.addColorStop(0.15, "rgba(255,240,200,0.9)"); sun.addColorStop(1, "rgba(255,230,180,0)");
      g.fillStyle = sun; g.fillRect(sx - 40, sy - 40, 80, 80);
    });
    t.repeat.set(1, 1); t.mapping = THREE.EquirectangularReflectionMapping;
    const pm = new THREE.PMREMGenerator(renderer);
    const out = pm.fromEquirectangular(t).texture;
    pm.dispose(); t.dispose();
    return out;
  }

  function asphalt(g, w, h, base) {
    noise(g, w, h, base, 30, Math.round((w * h) / 16));
    for (let i = 0; i < (w * h) / 700; i++) { g.fillStyle = "rgba(190,190,196," + (0.06 + Math.random() * 0.12) + ")"; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
  }

  function buildGround() {
    const grass = canvasTex(512, 512, (x) => {
      x.fillStyle = "#5c9448"; x.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 34; i++) { // soft large-scale colour patches (wrapped so the tile stays seamless)
        const px = Math.random() * 512, py = Math.random() * 512, r = rnd(40, 110), c = pick(["rgba(120,170,80,0.16)", "rgba(60,100,50,0.16)", "rgba(150,170,80,0.12)"]);
        for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) {
          const gr = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r); gr.addColorStop(0, c); gr.addColorStop(1, "rgba(0,0,0,0)");
          x.fillStyle = gr; x.fillRect(px + ox - r, py + oy - r, r * 2, r * 2);
        }
      }
      const gs = ["#4e8340", "#6aa656", "#477a3b", "#78b35e", "#8ab45e", "#3f6f35"];
      for (let i = 0; i < 9000; i++) { x.fillStyle = pick(gs); x.globalAlpha = 0.45 + Math.random() * 0.5; x.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 2, 2 + Math.random() * 4); }
      x.globalAlpha = 1;
    }, 380, 380);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), new THREE.MeshStandardMaterial({ map: grass, roughness: 1, envMapIntensity: 0.5 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    // Soft ground patches (lighter / darker / dry / dirt) outside the city
    const pt = canvasTex(128, 128, (g, w, h) => {
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, "rgba(255,255,255,0.75)"); gr.addColorStop(0.6, "rgba(255,255,255,0.4)"); gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 120; i++) { g.fillStyle = "rgba(255,255,255," + Math.random() * 0.25 + ")"; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
    });
    const N = 170, pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
    const pm = inst(pg, new THREE.MeshStandardMaterial({ map: pt, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), N);
    const o = new THREE.Object3D(), col = new THREE.Color(), tones = [0x7dbb58, 0x3f7236, 0x9c9a5c, 0x75603f, 0x6aa24e];
    let n = 0, tries = 0;
    while (n < N && tries++ < 2000) {
      const x = rnd(-EDGE * 1.8, EDGE * 1.8), z = rnd(-EDGE * 1.8, EDGE * 1.8);
      if (Math.abs(x) < 345 && Math.abs(z) < 345) continue;
      if (x > 520 && x < 720 && Math.abs(z) < 330) continue;
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 10) continue;
      const s = rnd(14, 60); o.position.set(x, 0.02, z); o.rotation.set(0, rnd(0, 6), 0); o.scale.set(s, 1, s * rnd(0.6, 1.2)); o.updateMatrix();
      pm.setMatrixAt(n, o.matrix); pm.setColorAt(n, col.setHex(pick(tones)).convertSRGBToLinear()); n++;
    }
    pm.count = n; pm.instanceMatrix.needsUpdate = true; if (pm.instanceColor) pm.instanceColor.needsUpdate = true;
    scene.add(pm);
  }

  function buildRoads() {
    const base = canvasTex(512, 512, (g, w, h) => {
      asphalt(g, w, h, "#383b42");
      g.fillStyle = "rgba(0,0,0,0.13)";
      for (const cy of [0.27, 0.73]) { g.fillRect(0, h * cy - 30, w, 18); g.fillRect(0, h * cy + 12, w, 18); }
      g.strokeStyle = "rgba(8,8,10,0.5)"; g.lineWidth = 1;
      for (let i = 0; i < 6; i++) { let x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += rnd(-16, 16); y += rnd(-16, 16); g.lineTo(x, y); } g.stroke(); }
      for (let i = 0; i < 4; i++) { g.fillStyle = "rgba(0,0,0," + rnd(0.05, 0.1) + ")"; g.fillRect(Math.random() * w, Math.random() * h, rnd(30, 90), rnd(20, 60)); }
      g.fillStyle = "#dedfd8"; g.fillRect(0, 14, w, 6); g.fillRect(0, h - 20, w, 6);
      g.fillStyle = "#e8c94c"; g.fillRect(0, h / 2 - 4, 128, 8); g.fillRect(256, h / 2 - 4, 128, 8);
    });
    const lenC = 2 * (NB * GRID + RH);
    const mat = (tex) => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, envMapIntensity: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const cityMat = mat(rep(base, lenC / 16, 1));
    const gh = new THREE.PlaneGeometry(lenC, 14); gh.rotateX(-Math.PI / 2);
    const gv = new THREE.PlaneGeometry(lenC, 14); gv.rotateX(-Math.PI / 2); gv.rotateY(Math.PI / 2);
    for (let k = -NB; k <= NB; k++) {
      const h = new THREE.Mesh(gh, cityMat); h.position.set(0, 0.03, k * GRID); h.receiveShadow = true; scene.add(h);
      const v = new THREE.Mesh(gv, cityMat); v.position.set(k * GRID, 0.03, 0); v.receiveShadow = true; scene.add(v);
    }
    // Intersections + zebra crossings (instanced)
    const itex = canvasTex(256, 256, (g, w, h) => { asphalt(g, w, h, "#383b42"); g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(40, 40, 176, 176); });
    const xm = new THREE.MeshStandardMaterial({ map: itex, roughness: 0.92, envMapIntensity: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const xg = new THREE.PlaneGeometry(14, 14); xg.rotateX(-Math.PI / 2);
    const nI = (2 * NB + 1) * (2 * NB + 1);
    const xi = inst(xg, xm, nI); xi.receiveShadow = true;
    const zebra = canvasTex(256, 64, (g, w, h) => {
      g.fillStyle = "#e8e8e0";
      for (let x = 10; x < w - 8; x += 36) g.fillRect(x, 0, 18, h);
      for (let i = 0; i < 500; i++) { g.clearRect(Math.random() * w, Math.random() * h, 2, 2); }
    });
    const zg = new THREE.PlaneGeometry(14, 3); zg.rotateX(-Math.PI / 2);
    const zi = inst(zg, new THREE.MeshStandardMaterial({ map: zebra, transparent: true, alphaTest: 0.4, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), nI * 4);
    zi.receiveShadow = true;
    const o = new THREE.Object3D(); let a = 0, b = 0;
    for (let i = -NB; i <= NB; i++) for (let j = -NB; j <= NB; j++) {
      o.position.set(i * GRID, 0.05, j * GRID); o.rotation.set(0, 0, 0); o.updateMatrix(); xi.setMatrixAt(a++, o.matrix);
      for (const s of [-1, 1]) {
        o.position.set(i * GRID, 0.056, j * GRID + s * 9); o.rotation.y = 0; o.updateMatrix(); zi.setMatrixAt(b++, o.matrix);
        o.position.set(i * GRID + s * 9, 0.056, j * GRID); o.rotation.y = Math.PI / 2; o.updateMatrix(); zi.setMatrixAt(b++, o.matrix);
      }
    }
    scene.add(xi, zi);
    // Highway to the airport
    const hwLen = 541 - (NB * GRID + RH);
    const hg = new THREE.PlaneGeometry(hwLen, 14); hg.rotateX(-Math.PI / 2);
    const hw = new THREE.Mesh(hg, mat(rep(base, hwLen / 16, 1)));
    hw.position.set((NB * GRID + RH + 541) / 2, 0.03, 0); hw.receiveShadow = true; scene.add(hw);
    // Sidewalk slabs (instanced) and park lawns
    const pave = canvasTex(256, 256, (g, w, h) => {
      noise(g, w, h, "#b4b6b8", 22, 3000);
      g.fillStyle = "rgba(60,62,66,0.35)";
      for (let i = 0; i <= w; i += 64) { g.fillRect(i, 0, 2, h); g.fillRect(0, i, w, 2); }
    }, 66 / 2.5, 66 / 2.5);
    const slabGeo = new THREE.BoxGeometry(66, 0.08, 66);
    const slabs = inst(slabGeo, new THREE.MeshStandardMaterial({ map: pave, roughness: 0.95, envMapIntensity: 0.4 }), 4 * NB * NB);
    slabs.receiveShadow = true;
    const lawn = canvasTex(256, 256, (g, w, h) => {
      noise(g, w, h, "#5f9a49", 40, 5000);
      g.fillStyle = "#b9ad8c"; g.fillRect(w / 2 - 9, 0, 18, h); g.fillRect(0, h / 2 - 9, w, 18);
      g.beginPath(); g.arc(w / 2, h / 2, 34, 0, 7); g.fill();
      g.fillStyle = "#4f8a3f"; g.beginPath(); g.arc(w / 2, h / 2, 20, 0, 7); g.fill();
    });
    const lawnGeo = new THREE.PlaneGeometry(66, 66); lawnGeo.rotateX(-Math.PI / 2);
    const lawnMat = new THREE.MeshStandardMaterial({ map: lawn, roughness: 1, envMapIntensity: 0.5 });
    let s = 0;
    for (let i = -NB; i < NB; i++) for (let j = -NB; j < NB; j++) {
      if (PARKS.has(i + "," + j)) { const l = new THREE.Mesh(lawnGeo, lawnMat); l.position.set(i * GRID + 40, 0.03, j * GRID + 40); l.receiveShadow = true; scene.add(l); continue; }
      o.position.set(i * GRID + 40, 0.04, j * GRID + 40); o.rotation.set(0, 0, 0); o.updateMatrix(); slabs.setMatrixAt(s++, o.matrix);
    }
    slabs.count = s; slabs.instanceMatrix.needsUpdate = true; scene.add(slabs);
    // Street lamps (instanced pole + arm + head)
    const lamp = mergeG([
      [new THREE.CylinderGeometry(0.07, 0.11, 6.2, 6), mx(0, 3.1, 0)],
      [new THREE.BoxGeometry(0.1, 0.1, 1.4), mx(0, 6.15, 0.6)],
      [new THREE.BoxGeometry(0.34, 0.1, 0.6), mx(0, 6.05, 1.3)],
    ]);
    const spots = [];
    for (let k = -NB; k <= NB; k++) for (let m = -NB; m < NB; m++) {
      const t = m * GRID + 40;
      spots.push([t, k * GRID - 8, 0], [t, k * GRID + 8, Math.PI], [k * GRID - 8, t, Math.PI / 2], [k * GRID + 8, t, -Math.PI / 2]);
    }
    const lamps = inst(lamp, lam(0x3a3f46, 0.5, 0.6), spots.length); lamps.castShadow = true;
    spots.forEach((p, i) => { o.position.set(p[0], 0, p[1]); o.rotation.set(0, p[2], 0); o.updateMatrix(); lamps.setMatrixAt(i, o.matrix); });
    const lampHead = inst(new THREE.BoxGeometry(0.26, 0.05, 0.5), new THREE.MeshBasicMaterial({ color: lc(0xfff4cf) }), spots.length);
    spots.forEach((p, i) => { o.position.set(p[0], 0, p[1]); o.rotation.set(0, p[2], 0); o.updateMatrix(); const m = o.matrix.clone().multiply(mx(0, 6.0, 1.3)); lampHead.setMatrixAt(i, m); });
    scene.add(lamps, lampHead);
  }

  function bGeo(w, h, d) {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    const ru = (e) => Math.max(2, Math.round(e / 4)) / 4, rv = Math.max(2, Math.round(h / 4)) / 4;
    for (let i = 0; i < uv.count; i++) {
      const face = (i / 4) | 0;
      if (face === 2 || face === 3) uv.setXY(i, 0.003, 0.003);
      else uv.setXY(i, uv.getX(i) * ru(face < 2 ? d : w), uv.getY(i) * rv);
    }
    uv.needsUpdate = true;
    return g;
  }

  // 16 m x 16 m facade tile (4 columns x 4 floors) with colour + roughness/metalness maps (glass is shiny)
  function facade(style) {
    const S = 256, mk = () => { const c = document.createElement("canvas"); c.width = c.height = S; return c; };
    const cc = mk(), rc = mk(), g = cc.getContext("2d"), r = rc.getContext("2d");
    noise(g, S, S, ["#a9bccb", "#a35a44", "#b9b4a8", "#e2dac8"][style], 28, 2600);
    if (style === 1) {
      g.fillStyle = "rgba(0,0,0,0.14)"; for (let y = 4; y < S; y += 5) g.fillRect(0, y, S, 1);
      for (let y = 0; y < S; y += 10) for (let x = (y / 10) % 2 ? 0 : 6; x < S; x += 12) g.fillRect(x, y, 1, 5);
    }
    r.fillStyle = "rgb(0,215,0)"; r.fillRect(0, 0, S, S);
    const cw = S / 4;
    for (let f = 0; f < 4; f++) for (let c = 0; c < 4; c++) {
      const x = c * cw, y = f * cw, lit = Math.random(), warm = lit > 0.84;
      let wx, wy, ww, wh;
      if (style === 0) { wx = x + 3; wy = y + 3; ww = cw - 6; wh = cw - 6; }
      else if (style === 1) { wx = x + 15; wy = y + 12; ww = 34; wh = 38; }
      else if (style === 2) { wx = x + 2; wy = y + 14; ww = cw - 4; wh = 28; }
      else { wx = x + 12; wy = y + 9; ww = 40; wh = 36; }
      if (style === 1) { g.fillStyle = "#ddd5c4"; g.fillRect(wx - 3, wy - 3, ww + 6, wh + 6); g.fillRect(wx - 5, wy + wh + 1, ww + 10, 4); }
      const gr = g.createLinearGradient(0, wy, 0, wy + wh), L = 20 + lit * 24;
      if (warm) { gr.addColorStop(0, "#ffe6a8"); gr.addColorStop(1, "#d9a35a"); }
      else { gr.addColorStop(0, "hsl(208,40%," + (L + 22) + "%)"); gr.addColorStop(0.55, "hsl(212,34%," + L + "%)"); gr.addColorStop(1, "hsl(216,30%," + (L - 8) + "%)"); }
      g.fillStyle = gr; g.fillRect(wx, wy, ww, wh);
      if (!warm && lit < 0.3) { g.fillStyle = "rgba(235,225,205,0.55)"; g.fillRect(wx, wy, ww, wh * (0.25 + lit)); } // blinds
      g.fillStyle = "rgba(255,255,255,0.14)"; g.beginPath(); g.moveTo(wx, wy + wh); g.lineTo(wx + ww * 0.45, wy); g.lineTo(wx + ww * 0.7, wy); g.lineTo(wx + ww * 0.2, wy + wh); g.fill();
      if (style === 1 || style === 3) { g.fillStyle = "rgba(25,30,36,0.6)"; g.fillRect(wx + ww / 2 - 1, wy, 2, wh); }
      if (style === 3) { g.fillStyle = "#c2baa9"; g.fillRect(x + 4, y + 50, cw - 8, 5); g.fillStyle = "rgba(40,40,46,0.75)"; g.fillRect(x + 6, y + 55, cw - 12, 2); }
      if (style === 2 && c % 2 === 0) { g.fillStyle = "rgba(30,34,40,0.6)"; g.fillRect(wx + ww - 1, wy, 2, wh); }
      r.fillStyle = "rgb(0," + (warm ? 110 : 34) + "," + (warm ? 30 : 160) + ")"; r.fillRect(wx, wy, ww, wh);
    }
    const mkT = (cv, lin) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO; if (!lin) t.encoding = THREE.sRGBEncoding; return t; };
    return { map: mkT(cc, false), rm: mkT(rc, true) };
  }

  function buildCity() {
    const tex = [0, 1, 2, 3].map(facade);
    const tints = [[0, 0xffffff], [0, 0xd4e6f5], [1, 0xffffff], [1, 0xf0cfa8], [2, 0xffffff], [2, 0xe9e0cf], [3, 0xffffff], [3, 0xf2dcc8]];
    const mats = tints.map((t) => new THREE.MeshStandardMaterial({ map: tex[t[0]].map, roughnessMap: tex[t[0]].rm, metalnessMap: tex[t[0]].rm, roughness: 1, metalness: 1, color: lc(t[1]), envMapIntensity: 0.9 }));
    const lists = mats.map(() => []);
    const decor = []; // [x, y, z, sx, sy, sz, hex]
    const add = (x0, z0, w, d, h, low) => {
      const k = low ? 4 + ((Math.random() * 4) | 0) : (Math.random() * 8) | 0;
      const cx = x0 + w / 2, cz = z0 + d / 2, g = bGeo(w, h, d); g.translate(cx, h / 2, cz);
      lists[k].push([g]);
      boxes.push({ x0, x1: x0 + w, z0, z1: z0 + d, h });
      decor.push([cx, 0.45, cz, w + 0.4, 0.9, d + 0.4, 0x6f6c68]);
      decor.push([cx, h + 0.35, cz, w + 0.5, 0.7, d + 0.5, pick([0xcfc9bd, 0xbfc4c8, 0xd8cdb8])]);
      decor.push([cx, h + 0.74, cz, w - 1.0, 0.1, d - 1.0, 0x3a3c42]);
      const na = 1 + ((Math.random() * 3) | 0);
      for (let i = 0; i < na; i++) decor.push([cx + rnd(-w / 3, w / 3), h + 1.4, cz + rnd(-d / 3, d / 3), rnd(1.4, 3.2), 1.2, rnd(1.4, 2.4), pick([0x9aa0a6, 0xb4b9bd, 0x8a9096])]);
      if (h > 20 && Math.random() < 0.7) decor.push([cx + rnd(-w / 4, w / 4), h + 4, cz + rnd(-d / 4, d / 4), 0.25, 6.5, 0.25, 0x5a5e66]);
      if (h < 16 && Math.random() < 0.5) decor.push([cx + rnd(-w / 4, w / 4), h + 1.8, cz + rnd(-d / 4, d / 4), 2.2, 2.0, 2.2, 0x8a6a4a]); // water tank
    };
    for (let i = -NB; i < NB; i++) for (let j = -NB; j < NB; j++) {
      const bx0 = i * GRID + 7, bz0 = j * GRID + 7;
      if (PARKS.has(i + "," + j)) { parkTrees(bx0, bz0); continue; }
      const dc = Math.hypot(i + 0.5, j + 0.5);
      if (Math.random() < 0.1) { add(bx0 + 4, bz0 + 4, 58, 58, rnd(9, 14), true); continue; }
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        if (Math.random() < 0.08) continue;
        const w = rnd(18, 27), d = rnd(18, 27);
        const h = 9 + Math.random() * 14 + Math.max(0, 4.5 - dc) * 11 * Math.random();
        add(bx0 + 4 + a * 31 + rnd(0, 27 - w), bz0 + 4 + b * 31 + rnd(0, 27 - d), w, d, h, false);
      }
    }
    lists.forEach((l, i) => {
      if (!l.length) return;
      const m = new THREE.Mesh(mergeG(l), mats[i]); m.castShadow = m.receiveShadow = true; scene.add(m);
    });
    const dm = inst(new THREE.BoxGeometry(1, 1, 1), lam(0xffffff, 0.85, 0, { envMapIntensity: 0.6 }), decor.length);
    const o = new THREE.Object3D(), col = new THREE.Color();
    decor.forEach((d, i) => { o.position.set(d[0], d[1], d[2]); o.scale.set(d[3], d[4], d[5]); o.updateMatrix(); dm.setMatrixAt(i, o.matrix); dm.setColorAt(i, col.setHex(d[6]).convertSRGBToLinear()); });
    dm.castShadow = dm.receiveShadow = true; scene.add(dm);
  }

  const treeSpots = [];
  function parkTrees(bx0, bz0) { for (let n = 0; n < 16; n++) treeSpots.push([bx0 + rnd(6, 60), bz0 + rnd(6, 60)]); }

  function buildAirport() {
    // Apron: concrete panels, yellow taxi lines and stand outlines
    const apronTex = canvasTex(512, 1024, (g, w, h) => {
      noise(g, w, h, "#8e9197", 24, 14000);
      g.fillStyle = "rgba(40,42,46,0.4)";
      for (let x = 0; x <= w; x += 64) g.fillRect(x, 0, 2, h);
      for (let y = 0; y <= h; y += 64) g.fillRect(0, y, w, 2);
      for (let i = 0; i < 14; i++) { g.fillStyle = "rgba(20,20,24," + rnd(0.05, 0.12) + ")"; g.beginPath(); g.ellipse(rnd(60, 450), rnd(40, 980), rnd(8, 26), rnd(6, 18), 0, 0, 7); g.fill(); }
      const py = (z) => ((z + 85) / 170) * h;
      g.strokeStyle = "#e8c53a"; g.lineWidth = 5;
      g.beginPath(); g.moveTo(375, 0); g.lineTo(375, h); g.stroke();
      for (const z of [-60, -20, 35, 75]) {
        g.beginPath(); g.moveTo(375, py(z)); g.lineTo(190, py(z)); g.stroke();
        g.strokeStyle = "rgba(245,245,240,0.85)"; g.lineWidth = 3; g.setLineDash([16, 12]); g.strokeRect(80, py(z) - 66, 100, 132); g.setLineDash([]);
        g.strokeStyle = "#e8c53a"; g.lineWidth = 5;
      }
      g.strokeStyle = "rgba(245,245,240,0.8)"; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12);
    });
    const apron = new THREE.Mesh(new THREE.BoxGeometry(75, 0.05, 170), [lam(0x8e9197, 0.95), lam(0x8e9197, 0.95), new THREE.MeshStandardMaterial({ map: apronTex, roughness: 0.9, envMapIntensity: 0.5 }), lam(0x8e9197, 0.95), lam(0x8e9197, 0.95), lam(0x8e9197, 0.95)]);
    apron.position.set(578.5, 0.025, 0); apron.receiveShadow = true; scene.add(apron);
    // Runway (marked on one big texture; north is +x of the canvas)
    const rwTex = canvasTex(3072, 192, (g, w, h) => {
      const X = (m) => (m / 560) * w, Y = (m) => (m / 28) * h;
      asphalt(g, w, h, "#3c3f46");
      g.fillStyle = "rgba(0,0,0,0.2)";
      for (const [a, b] of [[30, 120], [440, 530]]) for (const y of [8.5, 17.5]) g.fillRect(X(a), Y(y), X(b - a), Y(2));
      g.fillStyle = "#e8e8e2";
      g.fillRect(0, Y(0.6), w, Y(0.4)); g.fillRect(0, Y(27), w, Y(0.4));
      for (let m = 90; m < 470; m += 40) g.fillRect(X(m), Y(13.75), X(24), Y(0.5));
      for (const e of [0, 1]) {
        const from = (m, len) => (e ? X(560 - m - len) : X(m));
        for (let k = 0; k < 4; k++) for (const y of [2.8 + k * 2.6, 27 - 2.8 - k * 2.6 - 1.4]) g.fillRect(from(6, 30), Y(y), X(30), Y(1.4));
        for (const y of [6.0, 19.0]) g.fillRect(from(220, 42), Y(y), X(42), Y(3));
        for (const y of [8.2, 18.6]) { g.fillRect(from(150, 22), Y(y), X(22), Y(1.2)); g.fillRect(from(100, 14), Y(y - 0.2), X(14), Y(1.2)); }
        g.save(); g.translate(X(e ? 515 : 45), h / 2); g.rotate(e ? -Math.PI / 2 : Math.PI / 2); g.scale(1.25, 1);
        g.font = "bold 78px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(e ? "18" : "36", 0, 0); g.restore();
      }
    });
    rwTex.repeat.set(1, 1);
    const rg = new THREE.PlaneGeometry(560, 28); rg.rotateX(-Math.PI / 2); rg.rotateY(Math.PI / 2);
    const rw = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ map: rwTex, roughness: 0.88, envMapIntensity: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    rw.position.set(630, 0.04, 0); rw.receiveShadow = true; scene.add(rw);
    // Runway edge lights + threshold lights
    const lp = [];
    for (let z = -266; z <= 266; z += 28) { lp.push([615.2, z, 0xfff2c0], [644.8, z, 0xfff2c0]); }
    for (let x = 617; x <= 643; x += 4) { lp.push([x, 281.5, 0x38d96a], [x, -281.5, 0xe25555]); }
    const rl = inst(new THREE.SphereGeometry(0.32, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }), lp.length);
    const o = new THREE.Object3D(), col = new THREE.Color();
    lp.forEach((p, i) => { o.position.set(p[0], 0.3, p[1]); o.scale.set(1, 0.7, 1); o.updateMatrix(); rl.setMatrixAt(i, o.matrix); rl.setColorAt(i, col.setHex(p[2]).convertSRGBToLinear()); });
    scene.add(rl);

    const concrete = canvasTex(128, 128, (g, w, h) => { noise(g, w, h, "#d6d7d9", 24, 1500); g.fillStyle = "rgba(60,60,64,0.12)"; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 2, h); }, 2, 2);
    const solid = (x0, z0, w, d, h, mat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x0 + w / 2, h / 2, z0 + d / 2); m.castShadow = m.receiveShadow = true; scene.add(m);
      boxes.push({ x0, x1: x0 + w, z0, z1: z0 + d, h });
      return m;
    };
    // Hangar: panel walls, parabolic corrugated roof, big door
    const hwall = canvasTex(128, 128, (g, w, h) => { noise(g, w, h, "#9aa5b1", 22, 1800); g.fillStyle = "rgba(30,36,44,0.22)"; for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 2, h); }, 8, 1);
    const hmat = new THREE.MeshStandardMaterial({ map: hwall, roughness: 0.6, metalness: 0.4, envMapIntensity: 0.9 });
    const hg = new THREE.BoxGeometry(34, 9.5, 25);
    const hm = new THREE.Mesh(hg, hmat); hm.position.set(560, 4.75, -112.5); hm.castShadow = hm.receiveShadow = true; scene.add(hm);
    boxes.push({ x0: 543, x1: 577, z0: -125, z1: -100, h: 14 });
    const pts = [[-12.9, 0]]; for (let z = -12.9; z <= 12.9; z += 1.075) pts.push([z, 4.6 * (1 - (z / 12.9) * (z / 12.9))]); pts.push([12.9, 0]);
    const roofT = canvasTex(64, 64, (g, w, h) => { noise(g, w, h, "#c9d0d8", 20, 300); g.fillStyle = "rgba(40,48,58,0.35)"; g.fillRect(0, 0, w, 6); g.fillRect(0, 32, w, 6); }, 1, 1);
    const roof = new THREE.Mesh(sidePlate(pts, 34.6), new THREE.MeshStandardMaterial({ map: roofT, roughness: 0.4, metalness: 0.6, envMapIntensity: 1.2 }));
    roof.position.set(560, 9.5, -112.5); roof.castShadow = true; scene.add(roof);
    const door = canvasTex(256, 128, (g, w, h) => {
      g.fillStyle = "#3a4654"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#2f3a46"; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 3, h);
      g.fillStyle = "#e0b83a"; for (let x = -h; x < w; x += 24) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 12, h); g.lineTo(x + 12 + 18, h - 18); g.lineTo(x + 18, h - 18); g.fill(); }
    });
    const dm = new THREE.Mesh(new THREE.PlaneGeometry(24, 7.6), new THREE.MeshStandardMaterial({ map: door, roughness: 0.55, metalness: 0.5 }));
    dm.position.set(560, 3.8, -99.95); scene.add(dm);
    // Control tower: shaft, glass cab, antenna
    const tw = solid(525, 97, 6, 6, 24, new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.8 }));
    const bands = mergeG([24, 17, 10, 3].map((y) => [new THREE.BoxGeometry(6.3, 0.5, 6.3), mx(528, y, 100)]));
    meshOf(scene, bands, lam(0xc43c34, 0.6));
    const cabG = phys(0x274a66, { roughness: 0.04, metalness: 0.6, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.75, envMapIntensity: 1.8 });
    const cab = new THREE.Mesh(new THREE.BoxGeometry(9, 3.4, 9), cabG); cab.position.set(528, 25.7, 100); scene.add(cab);
    const trim = mergeG([
      [new THREE.BoxGeometry(10.4, 0.5, 10.4), mx(528, 27.65, 100)], [new THREE.BoxGeometry(10.2, 0.4, 10.2), mx(528, 23.95, 100)],
      [new THREE.CylinderGeometry(0.1, 0.1, 5, 6), mx(528, 30.2, 100)], [new THREE.BoxGeometry(0.12, 1.0, 0.12), mx(525.4, 25.7, 97.4)],
      [new THREE.BoxGeometry(0.12, 1.0, 0.12), mx(530.6, 25.7, 97.4)], [new THREE.BoxGeometry(0.12, 1.0, 0.12), mx(525.4, 25.7, 102.6)], [new THREE.BoxGeometry(0.12, 1.0, 0.12), mx(530.6, 25.7, 102.6)],
    ]);
    meshOf(scene, trim, lam(0xeeeeee, 0.5, 0.3));
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), new THREE.MeshBasicMaterial({ color: lc(0xff3030) })); beacon.position.set(528, 32.8, 100); scene.add(beacon);
    // Terminal: concrete box with a glass front facing the apron, canopy, columns and a sign
    const glassT = canvasTex(1024, 256, (g, w, h) => {
      noise(g, w, h, "#d9dbdd", 14, 800);
      g.fillStyle = "#26384a"; g.fillRect(0, 26, w, 150);
      const gr = g.createLinearGradient(0, 26, 0, 176); gr.addColorStop(0, "#5f86a8"); gr.addColorStop(1, "#1e2f40"); g.fillStyle = gr; g.fillRect(6, 30, w - 12, 142);
      g.fillStyle = "rgba(255,255,255,0.12)"; for (let x = 0; x < w; x += 140) { g.beginPath(); g.moveTo(x, 172); g.lineTo(x + 60, 30); g.lineTo(x + 90, 30); g.lineTo(x + 30, 172); g.fill(); }
      g.fillStyle = "#d9dbdd"; for (let x = 0; x <= w; x += 64) g.fillRect(x - 2, 26, 5, 150);
      g.fillRect(0, 100, w, 4);
      g.fillStyle = "#3a3d44"; g.fillRect(0, 176, w, 80);
      g.fillStyle = "#1a2530"; for (let x = 120; x < w - 100; x += 230) g.fillRect(x, 176, 90, 70);
    }, 1, 1);
    const glassRM = canvasTex(1024, 256, (g, w, h) => { g.fillStyle = "rgb(0,215,0)"; g.fillRect(0, 0, w, h); g.fillStyle = "rgb(0,30,170)"; g.fillRect(6, 30, w - 12, 142); g.fillStyle = "rgb(0,215,0)"; for (let x = 0; x <= w; x += 64) g.fillRect(x - 2, 26, 5, 150); }, 1, 1, true);
    const wallM = new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.85 });
    const frontM = new THREE.MeshStandardMaterial({ map: glassT, roughnessMap: glassRM, metalnessMap: glassRM, roughness: 1, metalness: 1, envMapIntensity: 1.1 });
    solid(548, 108, 56, 20, 10, [wallM, wallM, lam(0x555a62, 0.8), wallM, wallM, frontM]);
    const canopy = mergeG([
      [new THREE.BoxGeometry(60, 0.5, 9), mx(576, 10.2, 106)],
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => [new THREE.CylinderGeometry(0.25, 0.25, 10, 8), mx(550 + k * 7.7, 5, 102.5)]),
    ]);
    meshOf(scene, canopy, lam(0xe8e8ea, 0.5, 0.2));
    const sign = canvasTex(512, 96, (g, w, h) => { g.fillStyle = "#14325a"; g.fillRect(0, 0, w, h); g.fillStyle = "#fff"; g.font = "bold 58px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("✈ AIRPORT", w / 2, h / 2 + 3); g.strokeStyle = "#fff"; g.lineWidth = 4; g.strokeRect(3, 3, w - 6, h - 6); }, 1, 1);
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(22, 4.1), new THREE.MeshBasicMaterial({ map: sign })); sg.position.set(576, 12.7, 107.6); sg.rotation.y = Math.PI; scene.add(sg);
    // Apron floodlight masts
    const mast = mergeG([[new THREE.CylinderGeometry(0.18, 0.28, 14, 6), mx(0, 7, 0)], [new THREE.BoxGeometry(2.6, 0.4, 0.5), mx(0, 14.2, 0)]]);
    const lights = mergeG([[new THREE.BoxGeometry(2.4, 0.2, 0.3), mx(0, 14.0, 0)]]);
    [[544, -80], [544, 80], [613, -80], [613, 80]].forEach((p) => {
      const m = meshOf(scene, mast, lam(0x6b7078, 0.5, 0.5)); m.position.set(p[0], 0, p[1]);
      const l = new THREE.Mesh(lights, new THREE.MeshBasicMaterial({ color: lc(0xfff4d0) })); l.position.set(p[0], 0, p[1]); scene.add(l);
    });
    // Windsock
    windsock = new THREE.Group(); windsock.position.set(652, 0, -150); scene.add(windsock);
    meshOf(windsock, new THREE.CylinderGeometry(0.08, 0.12, 7, 6), lam(0xdddddd, 0.5, 0.4)).position.y = 3.5;
    const sock = new THREE.Group(); sock.position.y = 7.1; windsock.add(sock);
    const stripes = canvasTex(64, 64, (g) => { for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? "#ffffff" : "#ff6a1f"; g.fillRect(0, i * 16, 64, 16); } }, 1, 1);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.5, 3.2, 12, 1, true), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.8, side: THREE.DoubleSide }));
    cone.rotation.z = Math.PI / 2; cone.position.x = 1.7; cone.castShadow = true; sock.add(cone);
    windsock.userData.sock = sock;
  }

  function rippleNormal() {
    return canvasTex(256, 256, (g, w, h) => {
      const hh = new Float32Array(w * h), waves = [];
      for (let i = 0; i < 8; i++) waves.push([((Math.random() * 6) | 0) + 1, (((Math.random() * 6) | 0) + 1) * (Math.random() < 0.5 ? -1 : 1), Math.random() * 6.28, 1 / (1 + i * 0.5)]);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let s = 0; for (const v of waves) s += v[3] * Math.sin((2 * Math.PI * (v[0] * x + v[1] * y)) / w + v[2]);
        hh[y * w + x] = s;
      }
      const id = g.createImageData(w, h), at = (x, y) => hh[((y + h) % h) * w + ((x + w) % w)];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const nx = (at(x - 1, y) - at(x + 1, y)) * 0.9, ny = (at(x, y - 1) - at(x, y + 1)) * 0.9, l = Math.hypot(nx, ny, 1), i = (y * w + x) * 4;
        id.data[i] = (nx / l * 0.5 + 0.5) * 255; id.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; id.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; id.data[i + 3] = 255;
      }
      g.putImageData(id, 0, 0);
    }, 18, 18, true);
  }

  function buildNature() {
    // Lake: sandy shore, shallow band, rippling reflective water
    const sand = canvasTex(128, 128, (g, w, h) => noise(g, w, h, "#cdbf94", 40, 2200), 12, 12);
    const shore = new THREE.Mesh(new THREE.RingGeometry(LAKE.r - 3, LAKE.r + 8, 56), new THREE.MeshStandardMaterial({ map: sand, roughness: 1 }));
    shore.rotation.x = -Math.PI / 2; shore.position.set(LAKE.x, 0.025, LAKE.z); shore.receiveShadow = true; scene.add(shore);
    lakeNormal = rippleNormal();
    const lake = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r, 56), new THREE.MeshStandardMaterial({ color: lc(0x2a6f9c), roughness: 0.06, metalness: 0.15, normalMap: lakeNormal, normalScale: new THREE.Vector2(0.45, 0.45), envMapIntensity: 1.7 }));
    lake.rotation.x = -Math.PI / 2; lake.position.set(LAKE.x, 0.04, LAKE.z); lake.receiveShadow = true; scene.add(lake);
    const shal = new THREE.Mesh(new THREE.RingGeometry(LAKE.r - 9, LAKE.r, 56), new THREE.MeshBasicMaterial({ color: lc(0x6fc0c4), transparent: true, opacity: 0.35, depthWrite: false }));
    shal.rotation.x = -Math.PI / 2; shal.position.set(LAKE.x, 0.05, LAKE.z); scene.add(shal);
    circles.push({ x: LAKE.x, z: LAKE.z, r: LAKE.r, h: 0 });
    const okSpot = (x, z, lakePad) => {
      if (Math.abs(x) < 345 && Math.abs(z) < 345) return false;
      if (x > 470 && x < 720 && Math.abs(z) < 330) return false;
      if (x > 300 && x < 560 && Math.abs(z) < 16) return false;
      return Math.hypot(x - LAKE.x, z - LAKE.z) >= LAKE.r + lakePad;
    };
    let tries = 0;
    while (treeSpots.length < 520 && tries++ < 4000) {
      const x = rnd(-EDGE + 10, EDGE - 10), z = rnd(-EDGE + 10, EDGE - 10);
      if (okSpot(x, z, 14)) treeSpots.push([x, z]);
    }
    // Two tree shapes (pine + leafy), merged with a light-to-dark vertical gradient
    const shade = (y0, y1, a, b) => (x, y) => gray(a + (b - a) * clamp((y - y0) / (y1 - y0), 0, 1));
    const pine = mergeG([[3.7, 2.5, 3.4], [5.4, 2.0, 3.2], [7.2, 1.4, 2.8]].map((c) => {
      const g = new THREE.ConeGeometry(c[1], c[2], 9, 2); g.translate(0, c[0], 0);
      const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), j = 1 + (hash3(x, y, z) - 0.5) * 0.22; p.setXYZ(i, x * j, y, z * j); }
      g.computeVertexNormals(); vcolor(g, shade(2, 8.6, 0.5, 1)); return [g];
    }));
    const leafy = mergeG([[0, 5.2, 0, 2.3], [1.4, 4.5, 0.6, 1.7], [-1.3, 4.4, -0.7, 1.8], [0.3, 6.6, -0.2, 1.5], [-0.6, 4.2, 1.3, 1.5]].map((b) => {
      const g = new THREE.IcosahedronGeometry(b[3], 1);
      const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), j = 1 + (hash3(x + b[0], y + b[1], z + b[2]) - 0.5) * 0.3; p.setXYZ(i, x * j, y * j, z * j); }
      g.translate(b[0], b[1], b[2]); g.computeVertexNormals(); vcolor(g, shade(2.8, 8, 0.45, 1)); return [g];
    }));
    const n = treeSpots.length;
    const trunkGeo = new THREE.CylinderGeometry(0.25, 0.4, 3.4, 6); trunkGeo.translate(0, 1.7, 0);
    const trunks = inst(trunkGeo, lam(0x5c4128, 1), n);
    const cmat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, envMapIntensity: 0.6 });
    const kinds = treeSpots.map(() => Math.random() < 0.45);
    const nP = kinds.filter(Boolean).length;
    const pines = inst(pine, cmat(), nP), leaves = inst(leafy, cmat(), n - nP);
    pines.castShadow = leaves.castShadow = trunks.castShadow = true;
    const o = new THREE.Object3D(), col = new THREE.Color();
    const greensP = [0x2a6e3a, 0x2f7d3a, 0x255f36, 0x35803f], greensL = [0x4a9a3e, 0x3d8f45, 0x5aa648, 0x6aaa4a, 0x7da63e, 0x4a8a3a];
    let ip = 0, il = 0;
    treeSpots.forEach((s, i) => {
      const sc = rnd(0.8, 1.6);
      o.position.set(s[0], 0, s[1]); o.rotation.set(0, Math.random() * 6, 0); o.scale.set(sc, sc * rnd(0.9, 1.15), sc); o.updateMatrix();
      trunks.setMatrixAt(i, o.matrix);
      if (kinds[i]) { pines.setMatrixAt(ip, o.matrix); pines.setColorAt(ip++, col.setHex(pick(greensP)).convertSRGBToLinear()); }
      else { leaves.setMatrixAt(il, o.matrix); leaves.setColorAt(il++, col.setHex(pick(greensL)).convertSRGBToLinear()); }
      circles.push({ x: s[0], z: s[1], r: 0.45 * sc, h: 8 });
    });
    [trunks, pines, leaves].forEach((m) => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; scene.add(m); });
    // Bushes and rocks (decoration only)
    const bushG = new THREE.IcosahedronGeometry(1, 1); bushG.scale(1, 0.7, 1);
    const bp = bushG.attributes.position; for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i), j = 1 + (hash3(x, y, z) - 0.5) * 0.3; bp.setXYZ(i, x * j, y, z * j); }
    bushG.computeVertexNormals(); vcolor(bushG, (x, y) => gray(0.55 + 0.45 * clamp((y + 0.3) / 1, 0, 1)));
    const bushes = inst(bushG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 260);
    let nb = 0; tries = 0;
    while (nb < 260 && tries++ < 3000) {
      const x = rnd(-EDGE, EDGE), z = rnd(-EDGE, EDGE);
      if (!okSpot(x, z, 4)) continue;
      const s = rnd(0.8, 2); o.position.set(x, 0.3 * s, z); o.rotation.set(0, Math.random() * 6, 0); o.scale.set(s, s, s * rnd(0.8, 1.2)); o.updateMatrix();
      bushes.setMatrixAt(nb, o.matrix); bushes.setColorAt(nb++, col.setHex(pick([0x3d7a38, 0x4f8a3f, 0x5f9444, 0x6b8f3a, 0x8a5a7a])).convertSRGBToLinear());
    }
    bushes.count = nb; bushes.instanceMatrix.needsUpdate = true; if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
    bushes.castShadow = true; scene.add(bushes);
    const rockG = new THREE.IcosahedronGeometry(1, 0);
    const rp = rockG.attributes.position; for (let i = 0; i < rp.count; i++) { const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i), j = 1 + (hash3(x, y, z) - 0.5) * 0.5; rp.setXYZ(i, x * j, y * j * 0.75, z * j); }
    rockG.computeVertexNormals();
    const rocks = inst(rockG, lam(0x8c8a85, 0.95, 0, { flatShading: true }), 60);
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * 6.283, r = LAKE.r + rnd(0.5, 6), s = rnd(0.6, 2.2);
      o.position.set(LAKE.x + Math.cos(a) * r, 0.2 * s, LAKE.z + Math.sin(a) * r); o.rotation.set(rnd(0, 3), rnd(0, 6), rnd(0, 3)); o.scale.set(s, s, s * rnd(0.7, 1.2)); o.updateMatrix();
      rocks.setMatrixAt(i, o.matrix); rocks.setColorAt(i, col.setHex(pick([0x8c8a85, 0x777570, 0x9a968c])).convertSRGBToLinear());
    }
    rocks.castShadow = true; scene.add(rocks);
  }

  // ---------- Vehicles ----------
  // Car outlines: y = height, x = along the car (front is -x here, which becomes -z). cab = [windscreen base, roof front, roof rear, rear glass base]
  const CST = {
    sedan: { sill: 0.3, nose: 0.56, hood: 0.85, belt: 0.98, tail: 0.96, roof: 1.5, cab: [-0.9, -0.15, 1.0, 1.5] },
    sports: { sill: 0.28, nose: 0.5, hood: 0.72, belt: 0.88, tail: 0.9, roof: 1.38, cab: [-0.55, 0.1, 0.9, 1.35] },
    truck: { sill: 0.4, nose: 0.72, hood: 1.02, belt: 1.12, tail: 1.1, roof: 1.68, cab: [-1.95, -1.6, -0.5, -0.25] },
  };
  let CMAT = null, WHEELG = null;
  const CG = {}, paintMats = {};
  const paintMat = (c) => paintMats[c] || (paintMats[c] = phys(c, { metalness: 0.55, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.1 }));
  function carMats() {
    return CMAT || (CMAT = {
      dark: lam(0x16181d, 0.7, 0.1, { envMapIntensity: 0.4 }),
      glass: phys(0x0d1722, { roughness: 0.04, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.62, envMapIntensity: 1.8 }),
      rim: lam(0xd3d8de, 0.22, 0.95, { envMapIntensity: 1.2 }),
      head: new THREE.MeshBasicMaterial({ color: lc(0xfff2c8) }),
      tail: new THREE.MeshBasicMaterial({ color: lc(0xe02424) }),
      taxi: new THREE.MeshBasicMaterial({ color: lc(0xffd34d) }),
      shirt: lam(0x3a5f8a, 0.8),
    });
  }
  // Lathe-turned tyre, alloy wheel (outer face towards +x) and brake disc
  function wheelParts() {
    if (WHEELG) return WHEELG;
    const prof = [[0.2, -0.13], [0.3, -0.14], [0.365, -0.115], [0.382, -0.06], [0.382, 0.06], [0.365, 0.115], [0.3, 0.14], [0.2, 0.13]].map((p) => new THREE.Vector2(p[0], p[1]));
    const tyre = new THREE.LatheGeometry(prof, 20); tyre.rotateZ(-Math.PI / 2);
    const list = [];
    for (let k = 0; k < 5; k++) { const g = new THREE.BoxGeometry(0.035, 0.22, 0.06); g.translate(0.1, 0.13, 0); g.rotateX((k * 2 * Math.PI) / 5); list.push([g]); }
    const ring = new THREE.TorusGeometry(0.235, 0.025, 6, 22); ring.rotateY(Math.PI / 2); ring.translate(0.1, 0, 0); list.push([ring]);
    const hub = new THREE.CylinderGeometry(0.065, 0.065, 0.06, 10); hub.rotateZ(-Math.PI / 2); hub.translate(0.1, 0, 0); list.push([hub]);
    const disc = new THREE.CylinderGeometry(0.2, 0.2, 0.03, 16); disc.rotateZ(-Math.PI / 2); disc.translate(0.05, 0, 0);
    return (WHEELG = { tyre, rim: mergeG(list), disc });
  }
  function carShape(L, st) {
    const f = -L / 2, r = L / 2, wz = L * 0.32, ay = 0.38, ar = 0.47, sill = st.sill, c0 = st.cab[0], c3 = st.cab[3];
    const del = Math.asin(clamp((ay - sill) / ar, -0.9, 0.9)), ca = ar * Math.cos(del);
    const s = new THREE.Shape();
    s.moveTo(f + 0.2, sill);
    s.quadraticCurveTo(f - 0.01, sill + 0.02, f, st.nose);
    s.quadraticCurveTo(f + 0.02, st.hood + 0.02, f + 0.45, st.hood);
    s.quadraticCurveTo(c0 - 0.5, st.hood + 0.01, c0, st.belt);
    s.lineTo(c3, st.belt);
    s.quadraticCurveTo(r - 0.3, st.belt, r - 0.03, st.tail);
    s.quadraticCurveTo(r + 0.02, (st.tail + sill) / 2, r - 0.15, sill);
    s.lineTo(wz + ca, sill); s.absarc(wz, ay, ar, -del, Math.PI + del, false);
    s.lineTo(-wz + ca, sill); s.absarc(-wz, ay, ar, -del, Math.PI + del, false);
    return s;
  }
  // Narrow the body toward the nose/tail and roll the shoulders inward
  function taper(g, L, yFrom, yTo, ends, top) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const e = Math.pow(Math.min(1, Math.abs(p.getZ(i)) / (L / 2)), 3), t = clamp((p.getY(i) - yFrom) / (yTo - yFrom), 0, 1);
      p.setX(i, p.getX(i) * (1 - ends * e - top * t * t));
    }
  }
  function carGeos(def) {
    const key = def.truck ? "truck" : def.sport ? "sports" : "sedan";
    if (CG[key]) return CG[key];
    const st = CST[key], L = def.len, W = def.w, wp = wheelParts(), f = -L / 2, r = L / 2, wz = L * 0.32, wx = W / 2 - 0.17, c = st.cab, mid = (c[1] + c[2]) / 2;
    const body = extrudeSide(carShape(L, st), W, 0.12, 3); taper(body, L, st.sill, st.belt, 0.1, 0.07);
    const gs = new THREE.Shape();
    gs.moveTo(c[0], st.belt - 0.02); gs.quadraticCurveTo(c[0] + (c[1] - c[0]) * 0.45, st.belt + (st.roof - st.belt) * 0.55, c[1], st.roof - 0.04);
    gs.lineTo(c[2], st.roof - 0.04); gs.quadraticCurveTo(c[2] + (c[3] - c[2]) * 0.55, st.belt + (st.roof - st.belt) * 0.55, c[3], st.belt - 0.02);
    const glass = extrudeSide(gs, W * 0.9, 0.03, 2); taper(glass, L, st.belt, st.roof, 0.04, 0.2);
    const paint = [[crease(body, 38)], [new THREE.BoxGeometry(W * 0.74, 0.07, c[2] - c[1] + 0.3), mx(0, st.roof, mid)]];
    const dark = [], head = [], tail = [], rims = [];
    for (const s of [-1, 1]) {
      const b = (x0, y0, z0, x1, y1, z1, th) => paint.push(bar(x0 * s, y0, z0, x1 * s, y1, z1, th));
      b(W * 0.43, st.belt, c[0], W * 0.35, st.roof - 0.03, c[1], 0.07);
      b(W * 0.35, st.roof - 0.03, c[2], W * 0.43, st.belt, c[3], 0.08);
      b(W * 0.44, st.belt, mid, W * 0.37, st.roof - 0.03, mid, 0.06);
      paint.push([new THREE.BoxGeometry(0.1, 0.1, 0.17), mx(s * (W / 2 + 0.04), st.belt + 0.14, c[0] + 0.3)]);
      dark.push([new THREE.BoxGeometry(0.03, 0.08, wz * 2), mx(s * (W / 2 + 0.005), st.sill + 0.05, 0)]);
      head.push([new THREE.BoxGeometry(W * 0.26, 0.13, 0.08), mx(s * W * 0.3, (st.nose + st.hood) / 2 + 0.02, f + 0.005)]);
      tail.push([new THREE.BoxGeometry(W * 0.24, 0.1, 0.07), mx(s * W * 0.33, st.tail - 0.14, r - 0.005)]);
      dark.push([new THREE.CylinderGeometry(0.04, 0.04, 0.16, 8), mx(s * W * 0.3, st.sill + 0.04, r - 0.02, Math.PI / 2, 0, 0)]);
      // seats
      const sx = s * W * 0.22, cz = def.cabZ;
      dark.push([new THREE.BoxGeometry(0.46, 0.14, 0.5), mx(sx, st.belt + 0.07, cz + 0.28)], [new THREE.BoxGeometry(0.46, 0.5, 0.12), mx(sx, st.belt + 0.35, cz + 0.55)]);
      for (const sz of [-1, 1]) {
        const m = mx(s * wx, 0.38, sz * wz, 0, s > 0 ? 0 : Math.PI, 0);
        dark.push([wp.tyre, m], [wp.disc, m]); rims.push([wp.rim, m]);
      }
    }
    dark.push([new THREE.BoxGeometry(W * 0.34, (st.hood - st.nose) * 0.6, 0.06), mx(0, (st.nose + st.hood) / 2, f + 0.0)]);
    dark.push([new THREE.BoxGeometry(W * 0.84, 0.1, 0.1), mx(0, st.sill + 0.1, f + 0.02)], [new THREE.BoxGeometry(W * 0.84, 0.1, 0.1), mx(0, st.sill + 0.1, r - 0.02)]);
    dark.push([new THREE.BoxGeometry(W * 0.74, 0.04, c[0] > -1 ? 0.4 : 0.5), mx(0, st.belt + 0.02, c[0] + 0.3)]); // dashboard
    dark.push([new THREE.TorusGeometry(0.15, 0.022, 6, 14), mx(-W * 0.22, st.belt + 0.3, c[0] + 0.7, -1.1, 0, 0)]);
    head.push([new THREE.BoxGeometry(W * 0.26, 0.11, 0.03), mx(0, st.sill + 0.2, f - 0.005)], [new THREE.BoxGeometry(W * 0.26, 0.12, 0.03), mx(0, st.tail - 0.3, r + 0.0)]);
    if (def.sport) {
      paint.push([new THREE.BoxGeometry(W * 0.9, 0.05, 0.42), mx(0, st.tail + 0.2, r - 0.3)]);
      for (const s of [-1, 1]) paint.push([new THREE.BoxGeometry(0.06, 0.2, 0.1), mx(s * W * 0.3, st.tail + 0.1, r - 0.3)]);
      dark.push([new THREE.BoxGeometry(W * 0.86, 0.04, 0.3), mx(0, st.sill + 0.0, f + 0.1)]);
    }
    if (def.truck) {
      dark.push([new THREE.BoxGeometry(W * 0.82, 0.03, r - 0.15 - (c[3] + 0.1)), mx(0, st.belt + 0.012, (r - 0.15 + c[3] + 0.1) / 2)]);
      dark.push([new THREE.BoxGeometry(W * 0.7, 0.07, 0.07), mx(0, 0.78, f - 0.1)], [new THREE.BoxGeometry(0.07, 0.4, 0.07), mx(-W * 0.3, 0.6, f - 0.08)], [new THREE.BoxGeometry(0.07, 0.4, 0.07), mx(W * 0.3, 0.6, f - 0.08)]);
    }
    return (CG[key] = { paint: mergeG(paint.filter(Boolean)), glass: mergeG([[crease(glass, 40)]]), dark: mergeG(dark), rim: mergeG(rims), head: mergeG(head), tail: mergeG(tail), st });
  }
  function buildCar(def, color) {
    const g = new THREE.Group(), geo = carGeos(def), M = carMats(), st = geo.st, W = def.w;
    const add = (ge, mat, sh) => { const m = new THREE.Mesh(ge, mat); m.castShadow = sh; g.add(m); return m; };
    add(geo.paint, paintMat(color), true); add(geo.dark, M.dark, true); add(geo.rim, M.rim, false);
    add(geo.glass, M.glass, false); add(geo.head, M.head, false); add(geo.tail, M.tail, false);
    if (def.taxi) bx(g, 0.6, 0.2, 0.3, M.taxi, 0, st.roof + 0.12, def.cabZ).castShadow = false;
    // Driver: head + torso (shown while an NPC drives)
    const drv = new THREE.Group(); drv.position.set(-W * 0.22, 0, def.cabZ); drv.visible = false;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), skinMat); head.position.y = st.belt + 0.32; drv.add(head);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.24), M.shirt); torso.position.y = st.belt + 0.08; drv.add(torso);
    g.add(drv); g.userData.driver = drv;
    return g;
  }

  // ---------- Planes ----------
  let PLM = null;
  function planeMats() {
    return PLM || (PLM = {
      paint: phys(0xffffff, { vertexColors: true, metalness: 0.5, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.1 }),
      dark: lam(0x22252c, 0.6, 0.3),
      glass: phys(0x0e2233, { roughness: 0.03, metalness: 0.6, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2 }),
    });
  }
  const basicMesh = (hex, r) => new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial({ color: lc(hex) }));
  let CESSG = null, JETG = null;

  function buildCessna() {
    const o = new THREE.Group(); o.rotation.order = "YXZ";
    const g = new THREE.Group(); g.scale.setScalar(1.5); o.add(g);
    const pm = planeMats(), M = carMats(), wp = wheelParts();
    if (!CESSG) {
      const WHT = 0xf2f4f7, RED = 0xcf3a3a, GRY = 0xaab1ba, cw = lc(WHT), cr = lc(RED);
      const P = [], D = [], R = [];
      const fus = lathe([[0.05, -2.05], [0.3, -1.95], [0.42, -1.7], [0.47, -1.2], [0.5, -0.6], [0.49, 0.3], [0.42, 1.0], [0.3, 1.6], [0.17, 2.1], [0.1, 2.35]], 22);
      fus.scale(0.95, 1.05, 1); fus.translate(0, 0.9, 0);
      vcolor(fus, (x, y, z) => (Math.abs(y - 0.9) < 0.07 || z < -1.95 ? cr : cw));
      P.push([fus]);
      P.push([flatPlate([[-2.9, -0.45], [-0.5, -0.8], [0.5, -0.8], [2.9, -0.45], [2.9, 0.3], [0.5, 0.55], [-0.5, 0.55], [-2.9, 0.3]], 0.12), mx(0, 1.5, -0.1), WHT]);
      for (const s of [-1, 1]) {
        P.push([new THREE.BoxGeometry(0.34, 0.14, 0.78), mx(s * 2.9, 1.5, -0.08), RED]);
        P.push(bar(s * 0.42, 0.78, -0.1, s * 1.7, 1.46, -0.12, 0.06).concat([GRY]));
        P.push(bar(s * 0.42, 0.78, -0.3, s * 1.7, 1.46, -0.3, 0.05).concat([GRY]));
        D.push(bar(s * 0.28, 0.75, -0.3, s * 0.8, 0.26, -0.3, 0.07));
        for (const q of [[s * 0.84, -0.3]]) { const m = mx(q[0], 0.21, q[1], 0, s > 0 ? 0 : Math.PI, 0, 0.55); D.push([wp.tyre, m]); D.push([wp.disc, m]); R.push([wp.rim, m]); }
      }
      D.push(bar(0, 0.7, -1.3, 0, 0.2, -1.3, 0.06)); { const m = mx(0, 0.2, -1.3, 0, 0, 0, 0.5); D.push([wp.tyre, m]); R.push([wp.rim, m]); }
      P.push([sidePlate([[1.0, 1.2], [1.75, 2.4], [2.15, 2.4], [2.3, 1.0]], 0.07), null, WHT]);
      P.push([sidePlate([[1.75, 2.4], [2.15, 2.4], [2.13, 2.05], [1.62, 2.05]], 0.08), mx(0, 0, 0), RED]);
      P.push([flatPlate([[-1.1, 2.25], [-0.25, 1.5], [0.25, 1.5], [1.1, 2.25], [1.1, 2.5], [0.3, 2.4], [-0.3, 2.4], [-1.1, 2.5]], 0.07), mx(0, 0.98, 0), WHT]);
      const sp = new THREE.ConeGeometry(0.17, 0.42, 12); sp.rotateX(-Math.PI / 2); P.push([sp, mx(0, 0.9, -2.2), RED]);
      const cn = new THREE.SphereGeometry(1, 14, 10); cn.scale(0.4, 0.28, 0.85);
      const cesG = { paint: mergeG(P), dark: mergeG(D), rim: mergeG(R), glass: mergeG([[cn, mx(0, 1.28, -0.35)]]) };
      CESSG = cesG;
    }
    const mk = (geo, mat) => { const m = new THREE.Mesh(geo, mat); g.add(m); return m; };
    mk(CESSG.paint, pm.paint); mk(CESSG.dark, pm.dark); mk(CESSG.rim, M.rim); mk(CESSG.glass, pm.glass);
    const prop = new THREE.Group(); prop.position.set(0, 0.9, -2.38); g.add(prop);
    meshOf(prop, new THREE.BoxGeometry(0.15, 1.74, 0.035), pm.dark);
    meshOf(prop, new THREE.CylinderGeometry(0.06, 0.06, 0.1, 8).rotateX(Math.PI / 2), pm.dark);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.88, 24), new THREE.MeshBasicMaterial({ color: lc(0x5a6068), transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
    disc.position.set(0, 0.9, -2.38); disc.visible = false; g.add(disc);
    [[-2.9, 0xff3030], [2.9, 0x30ff60]].forEach((n) => { const l = basicMesh(n[1], 0.07); l.position.set(n[0], 1.5, -0.1); g.add(l); });
    const ll = basicMesh(0xffffff, 0.08); ll.position.set(-1.2, 1.46, -0.75); g.add(ll);
    o.userData.prop = prop; o.userData.disc = disc; o.userData.blades = prop;
    return o;
  }

  function buildJet() {
    const o = new THREE.Group(); o.rotation.order = "YXZ";
    const pm = planeMats(), M = carMats(), wp = wheelParts();
    if (!JETG) {
      const WHT = 0xeaeff4, BLU = 0x2b4c7e, GRY = 0xb9c2cc, cw = lc(WHT), cb = lc(BLU), cg = lc(GRY);
      const P = [], D = [], R = [], G = [];
      const fus = lathe([[0.03, -9.5], [0.3, -9.0], [0.55, -8.0], [0.72, -6.8], [0.8, -5.2], [0.83, -3.5], [0.83, 3.2], [0.75, 4.8], [0.58, 6.0], [0.4, 7.0], [0.3, 7.5]], 28);
      fus.scale(0.98, 1.05, 1); fus.translate(0, 1.4, 0);
      vcolor(fus, (x, y, z) => { const ry = y - 1.4; return z > 5.8 || (ry > 0.0 && ry < 0.13 && z > -6.5 && z < 6) ? cb : ry < -0.3 ? cg : cw; });
      P.push([fus]);
      P.push([flatPlate([[0.8, -1.0], [6.0, 2.6], [6.0, 3.6], [0.8, 3.2], [-0.8, 3.2], [-6.0, 3.6], [-6.0, 2.6], [-0.8, -1.0]], 0.18), mx(0, 1.05, 0), WHT]);
      for (const s of [-1, 1]) {
        P.push([sidePlate([[2.6, 1.05], [3.6, 1.05], [3.5, 2.3], [3.0, 2.3]], 0.08), mx(s * 6.0, 0, 0), BLU]);
        const eng = lathe([[0.32, -1.5], [0.52, -1.35], [0.55, -0.9], [0.52, 0.8], [0.38, 1.6], [0.2, 1.9]], 18); eng.translate(s * 2.5, 0.58, -0.6);
        P.push([eng, null, GRY]);
        P.push([new THREE.BoxGeometry(0.2, 0.5, 2.0), mx(s * 2.5, 0.95, 0.1), GRY]);
        const ic = new THREE.CircleGeometry(0.36, 14); ic.rotateY(Math.PI); D.push([ic, mx(s * 2.5, 0.58, -2.08)]);
        D.push([new THREE.CylinderGeometry(0.2, 0.26, 0.4, 10).rotateX(Math.PI / 2), mx(s * 2.5, 0.58, 1.5)]);
        D.push(bar(s * 1.7, 0.98, 1.1, s * 1.7, 0.36, 1.1, 0.12));
        for (const dx of [-0.2, 0.2]) { const m = mx(s * 1.7 + dx, 0.34, 1.1, 0, dx > 0 ? 0 : Math.PI, 0, 0.9); D.push([wp.tyre, m]); R.push([wp.rim, m]); }
        for (const dx of [-0.2, 0.2]) { if (s < 0) continue; const m = mx(dx, 0.34, -5.2, 0, dx > 0 ? 0 : Math.PI, 0, 0.8); D.push([wp.tyre, m]); R.push([wp.rim, m]); }
        for (let z = -5; z < 3.7; z += 0.75) D.push([new THREE.BoxGeometry(0.04, 0.2, 0.28), mx(s * 0.79, 1.68, z)]);
      }
      P.push([flatPlate([[-4.8, 6.8], [-0.6, 5.2], [0.6, 5.2], [4.8, 6.8], [4.8, 7.6], [0.6, 7.2], [-0.6, 7.2], [-4.8, 7.6]], 0.1), mx(0, 1.55, 0), WHT]);
      P.push([sidePlate([[4.4, 1.9], [6.9, 5.4], [7.6, 5.4], [7.5, 1.9]], 0.2), mx(0, 0, 0), BLU]);
      D.push(bar(0, 1.0, -5.2, 0, 0.36, -5.2, 0.12));
      const gl = new THREE.SphereGeometry(1, 14, 10); gl.scale(0.55, 0.38, 1.2); G.push([gl, mx(0, 2.05, -6.6, -0.1, 0, 0)]);
      D.push([new THREE.CylinderGeometry(0.28, 0.34, 0.5, 12).rotateX(Math.PI / 2), mx(0, 1.4, 7.6)]);
      JETG = { paint: mergeG(P), dark: mergeG(D), rim: mergeG(R), glass: mergeG(G) };
    }
    const mk = (geo, mat) => { const m = new THREE.Mesh(geo, mat); o.add(m); return m; };
    mk(JETG.paint, pm.paint); mk(JETG.dark, pm.dark); mk(JETG.rim, M.rim); mk(JETG.glass, pm.glass);
    const fg = new THREE.ConeGeometry(0.27, 1.5, 10); fg.rotateX(Math.PI / 2);
    const glow = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: lc(0xff8a2b), transparent: true, opacity: 0.8, depthWrite: false })); glow.position.set(0, 1.4, 8.5); glow.visible = false; o.add(glow);
    [[-6.0, 0xff3030], [6.0, 0x30ff60]].forEach((n) => { const l = basicMesh(n[1], 0.12); l.position.set(n[0], 1.05, 3.1); o.add(l); });
    const ll = basicMesh(0xffffff, 0.14); ll.position.set(0, 0.8, -5.45); o.add(ll);
    const st = basicMesh(0xffffff, 0.12); st.position.set(0, 5.5, 7.6); o.add(st);
    o.userData.glow = glow;
    return o;
  }


  function placeVehicle(v) {
    const g = v.group;
    g.position.set(v.x, v.y, v.z);
    if (v.kind === "car") g.rotation.y = v.h; else g.rotation.set(v.pitch, v.h, v.roll);
  }

  function addCar(def, color, x, z, h, driver) {
    const grp = buildCar(def, color); scene.add(grp);
    const v = { kind: "car", def, group: grp, x, y: 0, z, h, v: 0, driver: driver || null, ai: null, pilotPed: null };
    grp.userData.driver.visible = !!driver;
    placeVehicle(v); vehicles.push(v); return v;
  }
  function addPlane(def, builder, x, z, h, withPilot) {
    const grp = builder(); scene.add(grp);
    grp.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    const v = { kind: "plane", def, group: grp, x, y: 0, z, h, v: 0, pitch: 0, roll: 0, driver: withPilot ? "pilot" : null, ai: null, pilotPed: null, prop: grp.userData.prop || null };
    placeVehicle(v); vehicles.push(v);
    if (withPilot) {
      const f = [-Math.sin(h), -Math.cos(h)], dist = def.r + 1.8;
      const p = makePed(0xf4f4f4, 0x2a3140, true);
      p.x = x + f[0] * dist - Math.cos(h) * 1.5; p.z = z + f[1] * dist + Math.sin(h) * 1.5;
      p.state = "stand"; p.model.rotation.y = h + Math.PI; peds.push(p); v.pilotPed = p;
    }
    return v;
  }
  function removeVehicle(v) {
    scene.remove(v.group);
    const i = vehicles.indexOf(v); if (i >= 0) vehicles.splice(i, 1);
  }

  // ---------- Traffic AI ----------
  function entryPoint(i, j, d) {
    const f = DIRS[d], r = DIRS[(d + 1) % 4];
    return { x: i * GRID - f[0] * 10 + r[0] * LANE, z: j * GRID - f[1] * 10 + r[1] * LANE };
  }
  function planRoute(v, i, j, d) {
    const opts = [[d, 4], [(d + 1) % 4, 1.2], [(d + 3) % 4, 1.2]].filter((o) => {
      const ni = i + DIRS[o[0]][0], nj = j + DIRS[o[0]][1];
      return Math.abs(ni) <= NB && Math.abs(nj) <= NB;
    });
    let tot = 0; opts.forEach((o) => { tot += o[1]; });
    let r = Math.random() * tot, e = opts[0][0];
    for (const o of opts) { r -= o[1]; if (r <= 0) { e = o[0]; break; } }
    const a = v.ai; a.wp.length = 0;
    if (e !== d) {
      const rd = DIRS[(d + 1) % 4], re = DIRS[(e + 1) % 4];
      a.wp.push({ x: i * GRID + (rd[0] + re[0]) * LANE, z: j * GRID + (rd[1] + re[1]) * LANE, turn: true });
    }
    const ni = i + DIRS[e][0], nj = j + DIRS[e][1];
    a.wp.push(entryPoint(ni, nj, e));
    a.i = ni; a.j = nj; a.d = e;
  }
  function spawnNpc(i, j, d) {
    const e = entryPoint(i, j, d);
    for (const o of vehicles) if (Math.hypot(o.x - e.x, o.z - e.z) < 9) return null;
    const def = CARS[pick(["sedan", "sedan", "sports", "taxi", "truck"])];
    const color = def.taxi ? 0xf4c20d : pick(CAR_COLORS);
    const f = DIRS[d];
    const v = addCar(def, color, e.x, e.z, Math.atan2(-f[0], -f[1]), "npc");
    v.ai = { wp: [], i, j, d, cruise: rnd(10, 15), stuck: 0, ignore: 0 };
    v.v = v.ai.cruise * 0.8;
    planRoute(v, i, j, d);
    return v;
  }
  function randomNpc(minDist) {
    for (let n = 0; n < 12; n++) {
      const i = ((Math.random() * (2 * NB + 1)) | 0) - NB, j = ((Math.random() * (2 * NB + 1)) | 0) - NB, d = (Math.random() * 4) | 0;
      const e = entryPoint(i, j, d);
      if (minDist && camera && Math.hypot(e.x - camera.position.x, e.z - camera.position.z) < minDist) continue;
      if (spawnNpc(i, j, d)) return;
    }
  }

  function isBlocked(v, fx, fz) {
    const look = Math.min(16, 5 + v.v * 0.8);
    for (const o of vehicles) {
      if (o === v || (o.kind === "plane" && o.y > 3)) continue;
      const rx = o.x - v.x, rz = o.z - v.z, f = rx * fx + rz * fz;
      if (f <= 0 || f > look) continue;
      if (Math.abs(rx * fz - rz * fx) < 1.7) return true;
    }
    const check = (px, pz) => {
      const rx = px - v.x, rz = pz - v.z, f = rx * fx + rz * fz;
      return f > 0 && f < look * 0.8 && Math.abs(rx * fz - rz * fx) < 1.4;
    };
    for (const p of peds) if (p.state !== "flee" && check(p.x, p.z)) return true;
    if (!cur && check(player.x, player.z)) return true;
    return false;
  }

  function npcUpdate(v, dt) {
    const a = v.ai;
    let wp = a.wp[0];
    let dx = wp.x - v.x, dz = wp.z - v.z, dist = Math.hypot(dx, dz);
    if (dist < (wp.turn ? 3 : 4)) {
      a.wp.shift();
      if (!a.wp.length) planRoute(v, a.i, a.j, a.d);
      wp = a.wp[0]; dx = wp.x - v.x; dz = wp.z - v.z; dist = Math.hypot(dx, dz);
    }
    const diff = wrapA(Math.atan2(-dx, -dz) - v.h);
    v.h += clamp(diff * 4, -2.6, 2.6) * dt;
    const fx = -Math.sin(v.h), fz = -Math.cos(v.h);
    let tgt = a.cruise;
    if (Math.abs(diff) > 0.45 || (wp.turn && dist < 18)) tgt = 6.5;
    if (a.ignore > 0) a.ignore -= dt;
    else if (isBlocked(v, fx, fz)) { tgt = 0; a.stuck += dt; if (a.stuck > 6) { a.ignore = 3; a.stuck = 0; } }
    else a.stuck = 0;
    v.v += clamp(tgt - v.v, -14 * dt, 6 * dt);
    v.x += fx * v.v * dt; v.z += fz * v.v * dt;
  }

  // ---------- People ----------
  function makeHumanGeos() {
    const white = new THREE.Color(1, 1, 1), belt = lc(0x15171c), shoe = lc(0x101114), dark = lc(0x141414), lip = lc(0x8a3b3b);
    const torso = new THREE.CylinderGeometry(0.24, 0.2, 0.62, 12, 4); torso.scale(1.25, 1, 0.7); torso.translate(0, 1.2, 0);
    vcolor(torso, (x, y) => (y < 0.96 ? belt : white));
    const sh = (s) => { const g = new THREE.SphereGeometry(0.1, 8, 6); g.translate(s * 0.31, 1.46, 0); return vcolor(g, () => white); };
    const head = [
      [vcolor(new THREE.SphereGeometry(0.18, 14, 10).scale(0.92, 1.08, 1).translate(0, 1.77, 0), () => white)],
      [vcolor(new THREE.CylinderGeometry(0.065, 0.07, 0.16, 8).translate(0, 1.6, 0), () => white)],
      [vcolor(new THREE.SphereGeometry(0.035, 6, 5).translate(0, 1.75, -0.18), () => white)],
      [vcolor(new THREE.SphereGeometry(0.04, 6, 5).translate(-0.17, 1.77, 0), () => white)],
      [vcolor(new THREE.SphereGeometry(0.04, 6, 5).translate(0.17, 1.77, 0), () => white)],
      [vcolor(new THREE.SphereGeometry(0.022, 6, 5).translate(-0.065, 1.8, -0.165), () => dark)],
      [vcolor(new THREE.SphereGeometry(0.022, 6, 5).translate(0.065, 1.8, -0.165), () => dark)],
      [vcolor(new THREE.BoxGeometry(0.07, 0.012, 0.01).translate(0, 1.7, -0.172), () => lip)],
    ];
    const leg = new THREE.CylinderGeometry(0.105, 0.085, 0.82, 8); leg.translate(0, -0.41, 0); vcolor(leg, () => white);
    const foot = new THREE.BoxGeometry(0.17, 0.1, 0.3); foot.translate(0, -0.84, -0.06); vcolor(foot, () => shoe);
    const arm = new THREE.CylinderGeometry(0.07, 0.06, 0.5, 8); arm.translate(0, -0.26, 0); vcolor(arm, () => white);
    const hairCap = (a) => new THREE.SphereGeometry(0.195, 14, 8, 0, Math.PI * 2, 0, Math.PI * a).translate(0, 1.79, 0.015);
    HG = {
      torso: mergeG([[torso], [sh(-1)], [sh(1)]]), head: mergeG(head), leg: mergeG([[leg], [foot]]), arm: mergeG([[arm]]),
      hand: new THREE.SphereGeometry(0.06, 8, 6).translate(0, -0.56, 0),
      hairs: [mergeG([[hairCap(0.42)]]), mergeG([[hairCap(0.42)], [new THREE.BoxGeometry(0.3, 0.22, 0.1).translate(0, 1.74, 0.14)]]), mergeG([[hairCap(0.42)], [new THREE.BoxGeometry(0.32, 0.46, 0.1).translate(0, 1.6, 0.14)]])],
      cap: mergeG([[new THREE.SphereGeometry(0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.45).translate(0, 1.8, 0)], [new THREE.BoxGeometry(0.26, 0.025, 0.16).translate(0, 1.82, -0.2)]]),
      pack: new THREE.BoxGeometry(0.32, 0.42, 0.16).translate(0, 1.22, 0.2),
    };
    const tones = [0xe0ac84, 0xc68a60, 0x8d5a3b, 0xf1c9a5];
    HG.skinHead = tones.map((c) => lam(c, 0.75, 0, { vertexColors: true }));
    HG.skinHand = tones.map((c) => lam(c, 0.75));
    HG.mats = {};
  }
  function hmat(c, vc) { const k = c + (vc ? "v" : ""); return HG.mats[k] || (HG.mats[k] = lam(c, 0.8, 0, vc ? { vertexColors: true } : null)); }
  function buildHuman(shirt, pants, hair, shadow) {
    const g = new THREE.Group(), si = (Math.random() * 4) | 0;
    const ms = hmat(shirt, true), mp = hmat(pants, true);
    const part = (geo, mat, x, y, z, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = !!shadow; (parent || g).add(m); return m; };
    const limb = (geo, mat, x, y, hand) => { const p = new THREE.Group(); p.position.set(x, y, 0); part(geo, mat, 0, 0, 0, p); if (hand) part(HG.hand, HG.skinHand[si], 0, 0, 0, p); g.add(p); return p; };
    part(HG.torso, ms, 0, 0, 0);
    part(HG.head, HG.skinHead[si], 0, 0, 0);
    if (!shadow && Math.random() < 0.2) part(HG.cap, hmat(pick([0xd9534f, 0x2b5fa8, 0x222222, 0xeeeeee]), false), 0, 0, 0);
    else part(pick(HG.hairs), hmat(hair, false), 0, 0, 0);
    if (!shadow && Math.random() < 0.3) part(HG.pack, hmat(pick([0x2f4f6f, 0x7a3b2e, 0x333333, 0x3f6f4a]), false), 0, 0, 0);
    g.userData = { legL: limb(HG.leg, mp, -0.12, 0.88, false), legR: limb(HG.leg, mp, 0.12, 0.88, false), armL: limb(HG.arm, ms, -0.34, 1.47, true), armR: limb(HG.arm, ms, 0.34, 1.47, true) };
    return g;
  }
  function animHuman(g, ph, amp) {
    const u = g.userData, s = Math.sin(ph) * amp;
    u.legL.rotation.x = s; u.legR.rotation.x = -s; u.armL.rotation.x = -s * 0.8; u.armR.rotation.x = s * 0.8;
  }
  function makePed(shirt, pants, noRandom) {
    const model = buildHuman(shirt == null ? pick([0xd9534f, 0x5b8def, 0xf0ad4e, 0x5cb85c, 0xa77ee0, 0x4fc1c9, 0xeeeeee]) : shirt, pants == null ? pick([0x2b3a55, 0x3d3d3d, 0x6b5b45, 0x1f4d5c]) : pants, pick([0x2a1d12, 0x5a3a1c, 0xc9a24a, 0x161616]), false);
    scene.add(model);
    return { x: 0, z: 0, a: 0, b: 0, ta: 0, tb: 0, model, state: "walk", prev: "walk", wait: 0, t: 0, ph: Math.random() * 6, vx: 0, vz: 0, h: 0 };
  }
  function pedPick(p) {
    const opts = [];
    if (p.a > 0) opts.push([p.a - 1, p.b]);
    if (p.a < CO.length - 1) opts.push([p.a + 1, p.b]);
    if (p.b > 0) opts.push([p.a, p.b - 1]);
    if (p.b < CO.length - 1) opts.push([p.a, p.b + 1]);
    const o = pick(opts); p.ta = o[0]; p.tb = o[1];
  }
  function spawnPed(minDist) {
    for (let n = 0; n < 10; n++) {
      const a = (Math.random() * CO.length) | 0, b = (Math.random() * CO.length) | 0;
      if (minDist && camera && Math.hypot(CO[a] - camera.position.x, CO[b] - camera.position.z) < minDist) continue;
      const p = makePed(); p.a = a; p.b = b; p.x = CO[a]; p.z = CO[b]; pedPick(p); peds.push(p); return;
    }
  }
  function pedUpdate(p, dt) {
    const m = p.model;
    if (p.state === "walk") {
      if (p.wait > 0) { p.wait -= dt; animHuman(m, p.ph, 0); }
      else {
        const tx = CO[p.ta], tz = CO[p.tb], dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
        if (d < 0.3) { p.a = p.ta; p.b = p.tb; p.x = tx; p.z = tz; if (Math.random() < 0.3) p.wait = rnd(1, 4); pedPick(p); }
        else {
          p.x += (dx / d) * 1.5 * dt; p.z += (dz / d) * 1.5 * dt;
          p.h = Math.atan2(-dx, -dz); p.ph += dt * 6; animHuman(m, p.ph, 0.7);
        }
      }
    } else if (p.state === "down") {
      p.t -= dt;
      if (p.t <= 0) { p.state = p.prev; m.rotation.x = 0; m.position.y = 0; }
    } else if (p.state === "flee") {
      p.x += p.vx * dt; p.z += p.vz * dt;
      resolve(p, 0.45, 0);
      p.h = Math.atan2(-p.vx, -p.vz); p.ph += dt * 14; animHuman(m, p.ph, 1);
      p.t -= dt;
    } else { animHuman(m, 0, 0); }
    if (p.state !== "down") m.rotation.y = p.h;
    m.position.x = p.x; m.position.z = p.z;
    const dc = Math.hypot(p.x - camera.position.x, p.z - camera.position.z);
    m.visible = dc < 260;
  }
  function knockPeds(v, r) {
    if (Math.abs(v.v) < 4 || v.y > 2) return;
    for (const p of peds) {
      if (p.state !== "walk" && p.state !== "stand") continue;
      const dx = p.x - v.x, dz = p.z - v.z;
      if (dx * dx + dz * dz > r * r) continue;
      const d = Math.hypot(dx, dz) || 1;
      p.prev = p.state; p.state = "down"; p.t = 3.5;
      p.x += (dx / d) * 1.2; p.z += (dz / d) * 1.2;
      p.model.rotation.x = -Math.PI / 2; p.model.position.y = 0.2;
      toast("Careful! You knocked someone over.");
    }
  }

  // ---------- Player on foot ----------
  function footUpdate(dt) {
    const p = player;
    const mz = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    const sp = keys.ShiftLeft || keys.ShiftRight ? 9 : 4.8;
    let dx = -Math.sin(yaw) * mz + Math.cos(yaw) * mx, dz = -Math.cos(yaw) * mz - Math.sin(yaw) * mx;
    const len = Math.hypot(dx, dz), moving = len > 0.01;
    if (moving) { dx /= len; dz /= len; p.x += dx * sp * dt; p.z += dz * sp * dt; p.h += wrapA(Math.atan2(-dx, -dz) - p.h) * Math.min(1, 12 * dt); }
    if (keys.Space && p.y <= 0.001) p.vy = 6.5;
    p.vy -= 18 * dt; p.y += p.vy * dt;
    if (p.y <= 0) { p.y = 0; p.vy = 0; }
    resolve(p, 0.45, p.y);
    for (const v of vehicles) {
      if (v.kind === "plane" && v.y > 1) continue;
      const rx = p.x - v.x, rz = p.z - v.z, d = Math.hypot(rx, rz), min = (v.kind === "plane" ? v.def.r * 0.55 : 1.6) + 0.3;
      if (d < min && d > 0.001) { p.x = v.x + (rx / d) * min; p.z = v.z + (rz / d) * min; }
    }
    p.x = clamp(p.x, -EDGE, EDGE); p.z = clamp(p.z, -EDGE, EDGE);
    p.ph += moving ? dt * (sp > 6 ? 11 : 7) : 0;
    animHuman(p.model, p.ph, moving ? (sp > 6 ? 1.0 : 0.7) : 0);
    p.model.position.set(p.x, p.y, p.z);
    p.model.rotation.y = p.h;
  }

  // ---------- Driving & flying ----------
  function driveCar(v, dt) {
    const d = v.def;
    const gas = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const steer = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
    if (gas) {
      const same = v.v === 0 || Math.sign(v.v) === gas;
      const lim = gas > 0 ? d.max : d.max * 0.3;
      if (same) v.v += gas * d.acc * Math.max(0.12, 1 - Math.abs(v.v) / lim) * dt; else v.v += gas * 30 * dt;
      v.v = clamp(v.v, -d.max * 0.3, d.max);
    } else v.v -= Math.sign(v.v) * Math.min(Math.abs(v.v), 5 * dt);
    if (keys.Space) v.v -= Math.sign(v.v) * Math.min(Math.abs(v.v), 38 * dt);
    const grip = Math.min(1, Math.abs(v.v) / 5), hi = 1 - 0.5 * Math.min(1, Math.abs(v.v) / d.max);
    v.h += steer * 2.0 * grip * hi * (v.v < 0 ? -1 : 1) * dt;
    const fx = -Math.sin(v.h), fz = -Math.cos(v.h);
    v.x += fx * v.v * dt; v.z += fz * v.v * dt;

    let hit = false;
    const half = d.len / 2 - 0.9;
    for (const s of [1, -1, 0]) {
      tmp.x = v.x + fx * half * s; tmp.z = v.z + fz * half * s;
      const ox = tmp.x, oz = tmp.z;
      if (resolve(tmp, d.w / 2 + 0.2, 0)) { v.x += tmp.x - ox; v.z += tmp.z - oz; hit = true; }
    }
    if (hit) v.v *= Math.max(0, 1 - 6 * dt);
    if (Math.abs(v.x) > EDGE) { v.x = clamp(v.x, -EDGE, EDGE); v.v *= 0.6; }
    if (Math.abs(v.z) > EDGE) { v.z = clamp(v.z, -EDGE, EDGE); v.v *= 0.6; }

    for (const o of vehicles) {
      if (o === v || (o.kind === "plane" && o.y > 2)) continue;
      const rx = o.x - v.x, rz = o.z - v.z, dd = Math.hypot(rx, rz);
      const R = o.kind === "plane" ? o.def.r + 1.6 : 3.4;
      if (dd >= R || dd < 0.001) continue;
      const push = R - dd, nx = rx / dd, nz = rz / dd;
      o.x += nx * push * 0.6; o.z += nz * push * 0.6; v.x -= nx * push * 0.4; v.z -= nz * push * 0.4;
      v.v *= 0.8; if (o.kind === "car") o.v *= 0.6;
      placeVehicle(o);
    }
    knockPeds(v, d.w / 2 + 0.9);
  }

  function flyPlane(v, dt) {
    const d = v.def;
    const gas = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const turn = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
    const pi = (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0);
    const air = v.y > 0.3;
    if (gas > 0) v.v += d.acc * dt;
    else if (gas < 0) v.v -= (air ? d.acc * 0.4 : d.acc * 1.2) * dt;
    else v.v -= (air ? 0.8 : 3) * dt;
    v.v = clamp(v.v, air ? d.vr * 0.35 : 0, d.max * 1.1);

    if (pi) v.pitch += pi * 0.9 * dt; else v.pitch -= v.pitch * Math.min(1, 1.4 * dt);
    const stall = air && v.v < d.vr * 0.72;
    if (stall) v.pitch -= 0.7 * dt;
    v.pitch = clamp(v.pitch, -0.6, 0.6);
    if (!air) v.pitch = v.v < d.vr ? 0 : Math.max(0, v.pitch);

    let vy = Math.sin(v.pitch) * v.v;
    if (stall) vy -= (d.vr * 0.72 - v.v) * 0.5;
    v.v -= Math.sin(v.pitch) * 9 * dt;
    v.y += vy * dt;
    if (v.y <= 0) { if (vy < -10 && air) toast("Hard landing!"); v.y = 0; }
    v.y = Math.min(v.y, 1500);

    const yawRate = air ? 0.55 * turn * (0.5 + 0.5 * Math.min(1, v.v / d.vr)) : 0.9 * turn * Math.min(1, v.v / 8);
    v.h += yawRate * dt;
    v.roll += ((air ? turn * 0.55 : 0) - v.roll) * Math.min(1, 4 * dt);
    const fx = -Math.sin(v.h), fz = -Math.cos(v.h), hv = Math.cos(v.pitch) * v.v;
    v.x += fx * hv * dt; v.z += fz * hv * dt;

    tmp.x = v.x; tmp.z = v.z;
    if (resolve(tmp, d.r, v.y)) {
      v.x = tmp.x; v.z = tmp.z; v.v *= Math.pow(0.1, dt);
      if (performance.now() - crashT > 2000) { crashT = performance.now(); toast("Crash! Watch the buildings."); }
    }
    if (Math.abs(v.x) > PLANE_EDGE || Math.abs(v.z) > PLANE_EDGE) {
      v.x = clamp(v.x, -PLANE_EDGE, PLANE_EDGE); v.z = clamp(v.z, -PLANE_EDGE, PLANE_EDGE);
      if (performance.now() - crashT > 3000) { crashT = performance.now(); toast("Edge of the map — turn back!"); }
    }
    if (v.prop) v.prop.rotation.z += dt * (18 + v.v * 2);
    knockPeds(v, d.r * 0.7);
  }

  // ---------- Entering & leaving ----------
  function nearVehicle() {
    let best = null, bd = 1e9;
    for (const v of vehicles) {
      if (v === cur) continue;
      const d = Math.hypot(v.x - player.x, v.z - player.z) - (v.kind === "plane" ? v.def.r : 1.9);
      if (d < 2.6 && d < bd) { best = v; bd = d; }
    }
    return best;
  }

  function eject(v) {
    let p = v.pilotPed;
    const rx = Math.cos(v.h), rz = -Math.sin(v.h), side = v.kind === "plane" ? v.def.r + 1 : v.def.w / 2 + 1.1;
    if (!p) { p = makePed(); peds.push(p); p.x = v.x - rx * side; p.z = v.z - rz * side; }
    let ax = p.x - player.x, az = p.z - player.z, l = Math.hypot(ax, az);
    if (l < 0.01) { ax = -rx; az = -rz; l = 1; }
    p.vx = (ax / l) * 6; p.vz = (az / l) * 6; p.state = "flee"; p.t = 7;
    v.pilotPed = null;
  }

  function enterVehicle(v) {
    if (v.kind === "car" && Math.abs(v.v) > 16) { toast("Too fast to grab!"); return; }
    if (v.driver) {
      eject(v); stolen++; hudStolen.textContent = stolen;
      toast(v.kind === "plane" ? "You took the plane from the pilot!" : "Carjacked a " + v.def.name + "!");
    }
    v.ai = null; v.driver = null;
    if (v.group.userData.driver) v.group.userData.driver.visible = false;
    cur = v; camH = v.h; player.model.visible = false;
    if (v.kind === "plane") { v.pitch = 0; v.roll = 0; }
    startEngine();
    setTimeout(() => {
      if (cur !== v) return;
      toast(v.kind === "plane"
        ? "W/S throttle · A/D turn · E up · Q down · take off at " + Math.round(v.def.vr * 3.6) + " km/h"
        : "W/S gas/brake · A/D steer · Space handbrake · V camera · F get out");
    }, 1700);
  }

  function exitVehicle() {
    const v = cur;
    if (v.kind === "car" && Math.abs(v.v) > 9) { toast("Slow down to get out"); return; }
    if (v.kind === "plane" && v.y > 1.2) { toast("Land first!"); return; }
    if (v.kind === "plane" && Math.abs(v.v) > 12) { toast("Slow down to get out"); return; }
    const rx = Math.cos(v.h), rz = -Math.sin(v.h), side = v.kind === "plane" ? v.def.r + 1.2 : v.def.w / 2 + 1.2;
    let sx = v.x - rx * side, sz = v.z - rz * side;
    tmp.x = sx; tmp.z = sz;
    if (resolve(tmp, 0.5, 0)) { sx = v.x + rx * side; sz = v.z + rz * side; }
    player.x = sx; player.z = sz; player.y = 0; player.vy = 0; player.h = v.h;
    player.model.visible = true;
    yaw = v.h; pitch = 0.15;
    v.v = 0;
    if (v.kind === "plane") { v.pitch = 0; v.roll = 0; placeVehicle(v); }
    cur = null;
    stopEngine();
  }

  function interact() {
    if (cur) { exitVehicle(); return; }
    const v = nearVehicle();
    if (v) enterVehicle(v);
  }

  // ---------- Engine sound ----------
  let ac = null, osc = null, gainN = null;
  function startEngine() {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === "suspended") ac.resume();
      if (osc) return;
      osc = ac.createOscillator(); osc.type = "sawtooth";
      const f = ac.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 520;
      gainN = ac.createGain(); gainN.gain.value = 0.03;
      osc.connect(f); f.connect(gainN); gainN.connect(ac.destination); osc.start();
    } catch (e) { osc = null; }
  }
  function stopEngine() { try { if (osc) { osc.stop(); osc.disconnect(); } } catch (e) {} osc = null; }
  function engineUpdate() {
    if (!osc || !cur) return;
    const r = Math.min(1, Math.abs(cur.v) / cur.def.max);
    osc.frequency.value = (cur.kind === "plane" ? 70 : 45) + r * (cur.kind === "plane" ? 170 : 120);
    gainN.gain.value = 0.03 + r * 0.04;
  }

  // ---------- Camera, HUD, minimap ----------
  function updateCamera(dt) {
    if (!cur) {
      if (view === "first") { camera.position.set(player.x, player.y + 1.65, player.z); camera.rotation.set(pitch, yaw, 0); return; }
      const cp = Math.cos(pitch), fdx = -Math.sin(yaw) * cp, fdy = Math.sin(pitch), fdz = -Math.cos(yaw) * cp;
      const hx = player.x, hy = player.y + 1.55, hz = player.z;
      let t = 4.2;
      for (let s = 0.5; s <= 4.2; s += 0.5) {
        const px = hx - fdx * s, py = hy - fdy * s, pz = hz - fdz * s;
        if (py < 0.3 || inBox(px, py, pz)) { t = Math.max(0.5, s - 0.5); break; }
      }
      camera.position.set(hx - fdx * t, Math.max(0.3, hy - fdy * t), hz - fdz * t);
      camera.rotation.set(pitch, yaw, 0);
      return;
    }
    const v = cur, d = v.def;
    if (view === "first") {
      const c = Math.cos(v.h), s = Math.sin(v.h), lx = d.fp[0], lz = d.fp[2];
      camera.position.set(v.x + lx * c + lz * s, v.y + d.fp[1], v.z - lx * s + lz * c);
      camera.rotation.set(v.kind === "plane" ? v.pitch : 0, v.h, v.kind === "plane" ? v.roll * 0.6 : 0);
      return;
    }
    camH += wrapA(v.h - camH) * Math.min(1, 6 * dt);
    const fx = -Math.sin(camH), fz = -Math.cos(camH);
    const hh = d.camH - (v.kind === "plane" ? Math.sin(v.pitch) * d.cam * 0.5 : 0);
    camera.position.set(v.x - fx * d.cam, Math.max(0.8, v.y + hh), v.z - fz * d.cam);
    camera.lookAt(v.x + fx * 8, v.y + 1.5 + (v.kind === "plane" ? Math.sin(v.pitch) * 8 : 0), v.z + fz * 8);
  }

  function updateHud() {
    if (cur) {
      hudMode.textContent = cur.def.name + (cur.kind === "plane" ? " · alt " + Math.round(cur.y) + " m" : "");
      hudSpeed.textContent = Math.round(Math.abs(cur.v) * 3.6);
      if (cur.kind === "plane" && cur.y > 0.3 && cur.v < cur.def.vr * 0.72) hintEl.textContent = "STALL! Speed up (W) and nose down (Q)";
      else if (cur.kind === "plane" && cur.y <= 0.3 && Math.abs(cur.v) < 12) hintEl.textContent = "F — get out";
      else if (cur.kind === "car" && Math.abs(cur.v) < 5) hintEl.textContent = "F — get out";
      else hintEl.textContent = "";
    } else {
      hudMode.textContent = "On foot"; hudSpeed.textContent = "0";
      const v = nearVehicle();
      hintEl.textContent = v ? (v.driver ? "F — steal the " : v.kind === "plane" ? "F — fly the " : "F — get in the ") + v.def.name : "";
    }
    hintEl.classList.toggle("on", !!hintEl.textContent);
  }

  function drawMap() {
    const S = 150, fx = cur ? cur.x : player.x, fz = cur ? cur.z : player.z;
    const R = cur && cur.kind === "plane" ? 520 : 170, k = S / (2 * R);
    const X = (x) => (x - fx) * k + S / 2, Z = (z) => (z - fz) * k + S / 2;
    const c = mapCtx;
    c.fillStyle = "#3e6a3f"; c.fillRect(0, 0, S, S);
    c.fillStyle = "#4f8fb8"; c.beginPath(); c.arc(X(LAKE.x), Z(LAKE.z), LAKE.r * k, 0, 7); c.fill();
    c.fillStyle = "#8f9aa3";
    for (let i = -NB; i < NB; i++) for (let j = -NB; j < NB; j++) if (!PARKS.has(i + "," + j)) c.fillRect(X(i * GRID + 7), Z(j * GRID + 7), 66 * k, 66 * k);
    c.strokeStyle = "#2c2f36"; c.lineWidth = Math.max(1.5, 14 * k); c.beginPath();
    const e = NB * GRID + RH;
    for (let n = -NB; n <= NB; n++) {
      c.moveTo(X(-e), Z(n * GRID)); c.lineTo(X(e), Z(n * GRID));
      c.moveTo(X(n * GRID), Z(-e)); c.lineTo(X(n * GRID), Z(e));
    }
    c.moveTo(X(e), Z(0)); c.lineTo(X(541), Z(0));
    c.stroke();
    c.fillStyle = "#555a63"; c.fillRect(X(541), Z(-85), 75 * k, 170 * k);
    c.fillStyle = "#d8d8d8"; c.fillRect(X(616), Z(-280), 28 * k, 560 * k);
    for (const v of vehicles) {
      c.fillStyle = v.kind === "plane" ? "#5ee7ff" : v.ai ? "#e8c35a" : "#f08a4b";
      const r = v.kind === "plane" ? 3 : 2;
      c.fillRect(X(v.x) - r / 2, Z(v.z) - r / 2, r, r);
    }
    c.save(); c.translate(S / 2, S / 2); c.rotate(-(cur ? cur.h : yaw));
    c.fillStyle = "#ffffff"; c.strokeStyle = "#000"; c.lineWidth = 1;
    c.beginPath(); c.moveTo(0, -6); c.lineTo(4, 5); c.lineTo(0, 2.5); c.lineTo(-4, 5); c.closePath(); c.fill(); c.stroke();
    c.restore();
  }

  // ---------- Main update / loop ----------
  function update(dt) {
    if (cur) { if (cur.kind === "car") driveCar(cur, dt); else flyPlane(cur, dt); player.x = cur.x; player.z = cur.z; }
    else footUpdate(dt);

    for (const v of vehicles) {
      if (v.ai) npcUpdate(v, dt);
      if (v.ai || v === cur) placeVehicle(v);
    }
    for (let i = peds.length - 1; i >= 0; i--) {
      const p = peds[i];
      pedUpdate(p, dt);
      if (p.state === "flee" && p.t <= 0) { scene.remove(p.model); peds.splice(i, 1); }
    }

    spawnT += dt;
    if (spawnT > 3) {
      spawnT = 0;
      if (vehicles.filter((v) => v.ai).length < 14) randomNpc(130);
      if (peds.filter((p) => p.state === "walk").length < 34) spawnPed(110);
      if (vehicles.length > 46) {
        let far = null, fd = 0;
        for (const v of vehicles) {
          if (v === cur || v.ai || v.kind === "plane" || v.driver) continue;
          const d = Math.hypot(v.x - player.x, v.z - player.z);
          if (d > fd) { fd = d; far = v; }
        }
        if (far) removeVehicle(far);
      }
    }

    updateCamera(dt);
    const fx = cur ? cur.x : player.x, fz = cur ? cur.z : player.z;
    const sx = Math.round(fx / 3) * 3, sz = Math.round(fz / 3) * 3; // snap the shadow window to a grid so shadows don't shimmer
    sun.position.set(sx + 70, 110, sz + 45); sun.target.position.set(sx, 0, sz);
    dome.position.copy(camera.position);
    visuals(dt);
    toastT -= dt; if (toastT <= 0) toastEl.classList.remove("on");
    engineUpdate(); updateHud(); drawMap();
  }

  // Visual-only animation: sky clouds, lake ripples, windsock, spinning propeller blur, jet afterburner
  let tAnim = 0;
  function visuals(dt) {
    tAnim += dt;
    skyMat.uniforms.time.value = tAnim;
    lakeNormal.offset.x += dt * 0.012; lakeNormal.offset.y += dt * 0.007;
    if (windsock) windsock.userData.sock.rotation.y = -0.5 + Math.sin(tAnim * 0.4) * 0.3 + Math.sin(tAnim * 1.7) * 0.05;
    for (const v of vehicles) {
      if (v.kind !== "plane") continue;
      const u = v.group.userData;
      if (u.disc) { const on = v === cur; u.disc.visible = on; u.disc.castShadow = false; u.blades.visible = !on; }
      if (u.glow) { u.glow.castShadow = false; u.glow.visible = v === cur && v.v > 4; u.glow.scale.z = 0.8 + Math.random() * 0.5; }
    }
  }

  function loop() {
    if (state !== "playing") return;
    raf = requestAnimationFrame(loop);
    update(Math.min(0.05, clock.getDelta()));
    renderer.render(scene, camera);
  }

  // ---------- Setup ----------
  function resize() {
    if (!renderer) return;
    const w = wrap.clientWidth, h = wrap.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  function init() {
    if (typeof THREE === "undefined") {
      show("3D engine not loaded", "This game needs an internet connection to load Three.js. Check your connection and reload.", "OK");
      return false;
    }
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    wrap.insertBefore(renderer.domElement, wrap.firstChild);
    ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xbfd8f0, 0.0006);
    camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.25, 6000);
    camera.rotation.order = "YXZ";
    scene.add(camera);
    clock = new THREE.Clock();

    SUN_DIR = new THREE.Vector3(70, 110, 45).normalize();
    scene.environment = skyEnv();
    scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x4a5240, 0.45));
    sun = new THREE.DirectionalLight(0xfff0dc, 2.4);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -100; sc.right = 100; sc.top = 100; sc.bottom = -100; sc.near = 10; sc.far = 400;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
    scene.add(sun, sun.target);

    skinMat = lam(0xe0ac84, 0.8);
    makeHumanGeos();
    buildSky(); buildGround(); buildRoads(); buildCity(); buildAirport(); buildNature();

    // Player
    player = { x: 9, y: 0, z: 9, vy: 0, h: 0, ph: 0, model: buildHuman(0xe0594b, 0x2b3a55, 0x2a1d12, true) };
    scene.add(player.model);

    // Starter cars next to the spawn, then traffic, parked cars, planes and people
    addCar(CARS.sports, 0xd63a3a, 28, 5.7, -Math.PI / 2);
    addCar(CARS.sedan, 0x2e86c1, 5.7, 30, 0);
    addCar(CARS.truck, 0x7d8c3a, -5.7, 38, Math.PI);
    for (let n = 0; n < 14; n++) randomNpc(0);
    for (let n = 0; n < 16; n++) {
      const horiz = Math.random() < 0.5, k = ((Math.random() * 9) | 0) - NB, m = ((Math.random() * 8) | 0) - NB;
      const s = m * GRID + rnd(20, 60), side = Math.random() < 0.5 ? 1 : -1;
      const def = CARS[pick(["sedan", "sedan", "sports", "taxi", "truck"])];
      const color = def.taxi ? 0xf4c20d : pick(CAR_COLORS);
      let x, z, h;
      if (horiz) { x = s; z = k * GRID + side * 5.7; h = side > 0 ? -Math.PI / 2 : Math.PI / 2; }
      else { x = k * GRID + side * 5.7; z = s; h = side > 0 ? 0 : Math.PI; }
      if (vehicles.some((o) => Math.hypot(o.x - x, o.z - z) < 7)) continue;
      addCar(def, color, x, z, h);
    }
    addPlane(PLANES.cessna, buildCessna, 560, -60, 0, true);
    addPlane(PLANES.cessna, buildCessna, 560, -20, 0, false);
    addPlane(PLANES.jet, buildJet, 560, 35, 0, true);
    addPlane(PLANES.cessna, buildCessna, 560, 75, 0, false);
    for (let n = 0; n < 36; n++) spawnPed(0);

    resize();
    window.addEventListener("resize", resize);
    document.addEventListener("keydown", (e) => {
      if (state !== "playing") return;
      keys[e.code] = true;
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
      if (e.repeat) return;
      if (e.code === "KeyF") interact();
      else if (e.code === "KeyV") view = view === "third" ? "first" : "third";
    });
    document.addEventListener("keyup", (e) => { keys[e.code] = false; });
    document.addEventListener("mousemove", (e) => {
      if (state !== "playing" || cur || document.pointerLockElement !== renderer.domElement) return;
      yaw -= e.movementX * 0.0022;
      pitch = clamp(pitch - e.movementY * 0.0022, -0.5, 1.2);
    });
    document.addEventListener("pointerlockchange", () => {
      if (document.pointerLockElement === renderer.domElement) return;
      if (state === "playing") { state = "paused"; keys = {}; stopEngine(); show("Paused", "Click to get back into the city.", "Resume"); }
    });
    document.addEventListener("pointerlockerror", () => {
      if (state === "playing") state = "paused";
      show("Mouse capture blocked", "Your browser wouldn't lock the mouse. Click the button to try again.", "Try again");
    });
    built = true;
    return true;
  }

  startBtn.addEventListener("click", () => {
    if (!built && !init()) return;
    overlay.hidden = true;
    state = "playing"; keys = {};
    renderer.domElement.requestPointerLock();
    clock.getDelta();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
    if (cur) startEngine();
  });
  backBtn.addEventListener("click", () => { if (window.GameMenu) window.GameMenu.show(); });

  function close() {
    state = "idle";
    cancelAnimationFrame(raf);
    stopEngine();
    if (renderer && document.pointerLockElement === renderer.domElement) document.exitPointerLock();
    show("Open World", DEFAULT_TEXT, built ? "Resume" : "Start");
  }
  window.World = { close };
})();
