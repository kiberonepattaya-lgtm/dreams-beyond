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

  let renderer, scene, camera, clock, sun, dome, sunDisc, raf = 0, built = false;
  let state = "idle";
  let yaw = 0, pitch = 0.15, keys = {}, view = "third";
  const boxes = [], circles = [], vehicles = [], peds = [];
  let player, cur = null, stolen = 0, camH = 0;
  let toastT = 0, spawnT = 0, crashT = 0;
  const tmp = { x: 0, z: 0 };
  let HG, wheelGeo, skinMat;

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
  const lam = (c, r, m) => new THREE.MeshStandardMaterial({ color: c, roughness: r == null ? 0.8 : r, metalness: m || 0 });
  function bx(parent, w, h, d, mat, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
  }
  function canvasTex(w, h, draw, rx, ry) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx || 1, ry || 1);
    t.anisotropy = 4;
    return t;
  }
  function rep(tex, rx, ry) { const t = tex.clone(); t.needsUpdate = true; t.repeat.set(rx, ry); return t; }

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
  function drawRoad(line) {
    return (x, w, h) => {
      x.fillStyle = "#3b3e46"; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 700; i++) { x.fillStyle = Math.random() < 0.5 ? "#34373e" : "#454851"; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
      x.fillStyle = "#d8d8d0"; x.fillRect(0, 3, w, 3); x.fillRect(0, h - 6, w, 3);
      x.fillStyle = line; x.fillRect(0, h / 2 - 2, w / 2, 4);
    };
  }
  function buildingGeo(w, h, d) {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    const ru = (e) => Math.max(1, Math.round(e / 4)), rv = Math.max(1, Math.round(h / 4));
    for (let i = 0; i < uv.count; i++) {
      const face = (i / 4) | 0;
      if (face === 2 || face === 3) uv.setXY(i, 0.03, 0.03);
      else uv.setXY(i, uv.getX(i) * ru(face < 2 ? d : w), uv.getY(i) * rv);
    }
    uv.needsUpdate = true;
    return g;
  }

  function buildSky() {
    dome = new THREE.Mesh(
      new THREE.SphereGeometry(2600, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: new THREE.Color(0x2f6fd0) }, bottom: { value: new THREE.Color(0xcfe3f2) } },
        vertexShader: "varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "uniform vec3 top; uniform vec3 bottom; varying float h; void main(){ float t = clamp(h, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(t, 0.55)), 1.0); }",
      })
    );
    dome.renderOrder = -2;
    scene.add(dome);
    sunDisc = new THREE.Mesh(new THREE.SphereGeometry(70, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false }));
    scene.add(sunDisc);
    const cm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 26; i++) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), cm);
      c.scale.set(rnd(40, 90), rnd(6, 12), rnd(25, 50));
      c.position.set(rnd(-1500, 1500), rnd(190, 340), rnd(-1500, 1500));
      scene.add(c);
    }
    const mm = lam(0x6e8296, 1);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + rnd(-0.1, 0.1), r = rnd(1550, 1850), h = rnd(160, 380);
      const m = new THREE.Mesh(new THREE.ConeGeometry(rnd(180, 300), h, 7), mm);
      m.position.set(Math.cos(a) * r, h / 2 - 5, Math.sin(a) * r);
      scene.add(m);
    }
  }

  function buildGround() {
    const grass = canvasTex(256, 256, (x) => {
      x.fillStyle = "#5f9a4c"; x.fillRect(0, 0, 256, 256);
      const gs = ["#548a42", "#6aa656", "#4f8040", "#73ad5c", "#8ab45e"];
      for (let i = 0; i < 4500; i++) { x.fillStyle = pick(gs); x.globalAlpha = 0.5 + Math.random() * 0.5; x.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 3, 1 + Math.random() * 3); }
      x.globalAlpha = 1;
    }, 400, 400);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), new THREE.MeshStandardMaterial({ map: grass, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  }

  function buildRoads() {
    const base = canvasTex(128, 64, drawRoad("#e8d36a"), 1, 1);
    const lenC = 2 * (NB * GRID + RH);
    const mat = (tex) => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const cityMat = mat(rep(base, lenC / 16, 1));
    const gh = new THREE.PlaneGeometry(lenC, 14); gh.rotateX(-Math.PI / 2);
    const gv = new THREE.PlaneGeometry(lenC, 14); gv.rotateX(-Math.PI / 2); gv.rotateY(Math.PI / 2);
    for (let k = -NB; k <= NB; k++) {
      const h = new THREE.Mesh(gh, cityMat); h.position.set(0, 0.03, k * GRID); h.receiveShadow = true; scene.add(h);
      const v = new THREE.Mesh(gv, cityMat); v.position.set(k * GRID, 0.03, 0); v.receiveShadow = true; scene.add(v);
    }
    const xm = new THREE.MeshStandardMaterial({ color: 0x3b3e46, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const xg = new THREE.PlaneGeometry(14, 14); xg.rotateX(-Math.PI / 2);
    for (let i = -NB; i <= NB; i++) for (let j = -NB; j <= NB; j++) {
      const m = new THREE.Mesh(xg, xm); m.position.set(i * GRID, 0.05, j * GRID); m.receiveShadow = true; scene.add(m);
    }
    // Highway to the airport
    const hwLen = 541 - (NB * GRID + RH);
    const hg = new THREE.PlaneGeometry(hwLen, 14); hg.rotateX(-Math.PI / 2);
    const hw = new THREE.Mesh(hg, mat(rep(base, hwLen / 16, 1)));
    hw.position.set((NB * GRID + RH + 541) / 2, 0.03, 0); hw.receiveShadow = true; scene.add(hw);
    // Sidewalk slabs
    const slabGeo = new THREE.BoxGeometry(66, 0.06, 66), slabMat = lam(0xb9bcc0, 0.95);
    for (let i = -NB; i < NB; i++) for (let j = -NB; j < NB; j++) {
      const s = new THREE.Mesh(slabGeo, slabMat); s.position.set(i * GRID + 40, 0.03, j * GRID + 40); s.receiveShadow = true; scene.add(s);
    }
  }

  function buildCity() {
    const win = canvasTex(64, 64, (x) => {
      x.fillStyle = "#f3efe6"; x.fillRect(0, 0, 64, 64);
      x.fillStyle = "#2c3e50"; x.fillRect(9, 14, 18, 30); x.fillRect(37, 14, 18, 30);
      x.fillStyle = "#6f8aa0"; x.fillRect(10, 15, 16, 10); x.fillRect(38, 15, 16, 10);
    });
    const palette = [0xf1e6d2, 0xd9e4ee, 0xe9d3c0, 0xcfd6d2, 0xe8cfd6, 0xd6e6cf, 0xe6e0b8];
    const mats = palette.map((c) => new THREE.MeshStandardMaterial({ map: win, color: c, roughness: 0.85 }));
    const add = (x0, z0, w, d, h) => {
      const m = new THREE.Mesh(buildingGeo(w, h, d), pick(mats));
      m.position.set(x0 + w / 2, h / 2, z0 + d / 2); m.castShadow = m.receiveShadow = true; scene.add(m);
      boxes.push({ x0, x1: x0 + w, z0, z1: z0 + d, h });
    };
    for (let i = -NB; i < NB; i++) for (let j = -NB; j < NB; j++) {
      const bx0 = i * GRID + 7, bz0 = j * GRID + 7;
      if (PARKS.has(i + "," + j)) { parkTrees(bx0, bz0); continue; }
      const dc = Math.hypot(i + 0.5, j + 0.5);
      if (Math.random() < 0.1) { add(bx0 + 4, bz0 + 4, 58, 58, rnd(9, 14)); continue; }
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        if (Math.random() < 0.08) continue;
        const w = rnd(18, 27), d = rnd(18, 27);
        const h = 9 + Math.random() * 14 + Math.max(0, 4.5 - dc) * 11 * Math.random();
        add(bx0 + 4 + a * 31 + rnd(0, 27 - w), bz0 + 4 + b * 31 + rnd(0, 27 - d), w, d, h);
      }
    }
  }

  const treeSpots = [];
  function parkTrees(bx0, bz0) { for (let n = 0; n < 16; n++) treeSpots.push([bx0 + rnd(6, 60), bz0 + rnd(6, 60)]); }

  function buildAirport() {
    const asph = lam(0x4a4d55, 0.95);
    const apron = new THREE.Mesh(new THREE.BoxGeometry(75, 0.05, 170), asph);
    apron.position.set(578.5, 0.025, 0); apron.receiveShadow = true; scene.add(apron);
    const rwTex = canvasTex(128, 64, (x, w, h) => {
      x.fillStyle = "#44474f"; x.fillRect(0, 0, w, h);
      x.fillStyle = "#e8e8e8"; x.fillRect(0, 2, w, 2); x.fillRect(0, h - 4, w, 2);
      x.fillRect(8, h / 2 - 2, 56, 4);
    });
    const rg = new THREE.PlaneGeometry(560, 28); rg.rotateX(-Math.PI / 2); rg.rotateY(Math.PI / 2);
    const rw = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ map: rep(rwTex, 560 / 40, 1), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    rw.position.set(630, 0.04, 0); rw.receiveShadow = true; scene.add(rw);
    const solid = (x0, z0, w, d, h, col) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lam(col, 0.7));
      m.position.set(x0 + w / 2, h / 2, z0 + d / 2); m.castShadow = m.receiveShadow = true; scene.add(m);
      boxes.push({ x0, x1: x0 + w, z0, z1: z0 + d, h });
    };
    solid(543, -125, 34, 25, 14, 0x9aa5b1);       // hangar
    solid(525, 97, 6, 6, 24, 0xf2f2f2);           // tower shaft
    const cab = new THREE.Mesh(new THREE.BoxGeometry(9, 3.4, 9), new THREE.MeshStandardMaterial({ color: 0x4a6b8a, roughness: 0.2, metalness: 0.5 }));
    cab.position.set(528, 25.7, 100); scene.add(cab);
  }

  function buildNature() {
    const lake = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r, 40), new THREE.MeshStandardMaterial({ color: 0x4f8fb8, roughness: 0.15, metalness: 0.2 }));
    lake.rotation.x = -Math.PI / 2; lake.position.set(LAKE.x, 0.04, LAKE.z); scene.add(lake);
    circles.push({ x: LAKE.x, z: LAKE.z, r: LAKE.r, h: 0 });
    let tries = 0;
    while (treeSpots.length < 520 && tries++ < 4000) {
      const x = rnd(-EDGE + 10, EDGE - 10), z = rnd(-EDGE + 10, EDGE - 10);
      if (Math.abs(x) < 345 && Math.abs(z) < 345) continue;
      if (x > 470 && x < 720 && Math.abs(z) < 330) continue;
      if (x > 300 && x < 560 && Math.abs(z) < 16) continue;
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 14) continue;
      treeSpots.push([x, z]);
    }
    const n = treeSpots.length;
    const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 3, 6); trunkGeo.translate(0, 1.5, 0);
    const crownGeo = new THREE.ConeGeometry(2.2, 6.5, 7); crownGeo.translate(0, 6, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, lam(0x6b4a2f, 1), n);
    const crowns = new THREE.InstancedMesh(crownGeo, lam(0xffffff, 0.9), n);
    crowns.castShadow = true; trunks.castShadow = true;
    const o = new THREE.Object3D(), col = new THREE.Color();
    const greens = [0x2f7d3a, 0x3d8f45, 0x2a6e35, 0x4a9a4a, 0x35803f];
    treeSpots.forEach((s, i) => {
      const sc = rnd(0.8, 1.6);
      o.position.set(s[0], 0, s[1]); o.rotation.y = Math.random() * 6; o.scale.setScalar(sc); o.updateMatrix();
      trunks.setMatrixAt(i, o.matrix); crowns.setMatrixAt(i, o.matrix);
      crowns.setColorAt(i, col.setHex(pick(greens)));
      circles.push({ x: s[0], z: s[1], r: 0.45 * sc, h: 8 });
    });
    trunks.instanceMatrix.needsUpdate = true; crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    scene.add(trunks, crowns);
  }

  // ---------- Vehicles ----------
  function buildCar(def, color) {
    const g = new THREE.Group();
    const W = def.w, L = def.len;
    const body = lam(color, 0.4, 0.2), dark = lam(0x1d2026, 0.7);
    const glass = new THREE.MeshStandardMaterial({ color: 0x1c2f44, roughness: 0.1, metalness: 0.6, transparent: true, opacity: 0.55 });
    const lightM = new THREE.MeshBasicMaterial({ color: 0xfff2c0 }), tailM = new THREE.MeshBasicMaterial({ color: 0xd63a3a });
    bx(g, W, 0.65, L, body, 0, 0.6, 0);
    if (def.truck) {
      bx(g, W * 0.88, 0.55, 1.8, glass, 0, 1.2, def.cabZ);
      bx(g, W * 0.9, 0.07, 1.9, body, 0, 1.5, def.cabZ);
      bx(g, W * 0.95, 0.45, L * 0.42, dark, 0, 0.95, L * 0.28);
    } else {
      const cl = L * (def.sport ? 0.4 : 0.48);
      bx(g, W * 0.88, 0.5, cl, glass, 0, 1.2, def.cabZ);
      bx(g, W * 0.9, 0.07, cl + 0.1, body, 0, 1.49, def.cabZ);
    }
    [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => {
      const w = new THREE.Mesh(wheelGeo, dark); w.rotation.z = Math.PI / 2;
      w.position.set(sx * (W / 2 - 0.05), 0.38, sz * L * 0.32); g.add(w);
    }));
    [-1, 1].forEach((s) => { bx(g, 0.38, 0.2, 0.06, lightM, s * W * 0.3, 0.72, -L / 2); bx(g, 0.38, 0.2, 0.06, tailM, s * W * 0.3, 0.72, L / 2); });
    if (def.taxi) bx(g, 0.6, 0.2, 0.3, new THREE.MeshBasicMaterial({ color: 0xffd34d }), 0, 1.62, def.cabZ);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), skinMat);
    head.position.set(-W * 0.22, 1.3, def.cabZ); head.visible = false; g.add(head);
    g.userData.driver = head;
    return g;
  }

  function buildCessna() {
    const o = new THREE.Group(); o.rotation.order = "YXZ";
    const g = new THREE.Group(); g.scale.setScalar(1.5); o.add(g);
    const white = lam(0xeef1f6, 0.4, 0.3), red = lam(0xd64545, 0.5), dark = lam(0x23262e, 0.6, 0.4);
    const glass = new THREE.MeshStandardMaterial({ color: 0x15324a, roughness: 0.1, metalness: 0.8, emissive: 0x0a2438 });
    bx(g, 0.9, 0.9, 3.4, white, 0, 0.9, 0);
    bx(g, 0.9, 0.9, 0.7, red, 0, 0.9, -1.9);
    bx(g, 0.7, 0.45, 1.1, glass, 0, 1.5, -0.2);
    bx(g, 5.4, 0.12, 1.1, white, 0, 1.1, -0.3);
    bx(g, 5.4, 0.13, 0.35, red, 0, 1.12, -0.3);
    bx(g, 0.12, 1.0, 0.9, red, 0, 1.6, 1.6);
    bx(g, 1.9, 0.1, 0.6, white, 0, 1.0, 1.6);
    const prop = bx(g, 1.7, 0.12, 0.06, dark, 0, 0.9, -2.3);
    [-0.6, 0.6].forEach((x) => { bx(g, 0.22, 0.22, 0.14, dark, x, 0.3, -0.7).geometry = new THREE.CylinderGeometry(0.22, 0.22, 0.14, 10); });
    o.userData.prop = prop;
    o.children[0].children.forEach((m) => { if (m.geometry && m.geometry.type === "CylinderGeometry") m.rotation.z = Math.PI / 2; });
    return o;
  }

  function buildJet() {
    const o = new THREE.Group(); o.rotation.order = "YXZ";
    const white = lam(0xdfe5ec, 0.35, 0.3), blue = lam(0x2b4c7e, 0.5, 0.2), dark = lam(0x23262e, 0.6, 0.4);
    const glass = new THREE.MeshStandardMaterial({ color: 0x15324a, roughness: 0.1, metalness: 0.8, emissive: 0x0a2438 });
    bx(o, 1.5, 1.5, 13, white, 0, 1.4, 0);
    const noseGeo = new THREE.ConeGeometry(0.75, 3.2, 10); noseGeo.rotateX(-Math.PI / 2);
    const nose = new THREE.Mesh(noseGeo, blue); nose.position.set(0, 1.4, -8.1); nose.castShadow = true; o.add(nose);
    bx(o, 0.9, 0.5, 2.2, glass, 0, 2.2, -3.2);
    const wr = bx(o, 5.2, 0.15, 4, white, 3.3, 1.2, 1.2); wr.rotation.y = -0.45;
    const wl = bx(o, 5.2, 0.15, 4, white, -3.3, 1.2, 1.2); wl.rotation.y = 0.45;
    bx(o, 0.15, 2.4, 2.2, blue, 0, 3.0, 5.2);
    bx(o, 4.2, 0.12, 1.6, white, 0, 1.5, 5.6);
    bx(o, 1.1, 0.9, 1.2, dark, 0, 1.4, 6.9);
    bx(o, 0.8, 0.6, 0.2, new THREE.MeshBasicMaterial({ color: 0xff8a2b }), 0, 1.4, 7.55);
    [[-1, 1.5], [1, 1.5], [0, -3]].forEach((p) => {
      const w = new THREE.Mesh(wheelGeo, dark); w.scale.set(0.9, 1, 0.9); w.rotation.z = Math.PI / 2; w.position.set(p[0], 0.38, p[1]); o.add(w);
    });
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
    HG = {
      leg: new THREE.BoxGeometry(0.24, 0.85, 0.26), torso: new THREE.BoxGeometry(0.58, 0.7, 0.32),
      arm: new THREE.BoxGeometry(0.17, 0.65, 0.2), head: new THREE.SphereGeometry(0.19, 10, 8), hair: new THREE.BoxGeometry(0.34, 0.12, 0.34),
    };
  }
  function buildHuman(shirt, pants, hair, shadow) {
    const g = new THREE.Group();
    const ms = lam(shirt, 0.8), mp = lam(pants, 0.8), mh = lam(hair, 0.9);
    const part = (geo, mat, x, y, z, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = !!shadow; (parent || g).add(m); return m; };
    const limb = (geo, mat, x, y, off) => { const p = new THREE.Group(); p.position.set(x, y, 0); part(geo, mat, 0, off, 0, p); g.add(p); return p; };
    part(HG.torso, ms, 0, 1.22, 0);
    part(HG.head, skinMat, 0, 1.78, 0);
    part(HG.hair, mh, 0, 1.93, 0);
    g.userData = { legL: limb(HG.leg, mp, -0.14, 0.85, -0.42), legR: limb(HG.leg, mp, 0.14, 0.85, -0.42), armL: limb(HG.arm, ms, -0.38, 1.5, -0.3), armR: limb(HG.arm, ms, 0.38, 1.5, -0.3) };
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
    sun.position.set(fx + 70, 110, fz + 45); sun.target.position.set(fx, 0, fz);
    dome.position.copy(camera.position);
    sunDisc.position.set(camera.position.x + 1300, camera.position.y + 1500, camera.position.z + 1000);
    toastT -= dt; if (toastT <= 0) toastEl.classList.remove("on");
    engineUpdate(); updateHud(); drawMap();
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
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    wrap.insertBefore(renderer.domElement, wrap.firstChild);

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xcfe3f2, 0.0007);
    camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.25, 6000);
    camera.rotation.order = "YXZ";
    scene.add(camera);
    clock = new THREE.Clock();

    scene.add(new THREE.HemisphereLight(0xdcecff, 0x6a7a55, 0.9));
    sun = new THREE.DirectionalLight(0xfff2d8, 1.05);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -90; sc.right = 90; sc.top = 90; sc.bottom = -90; sc.near = 10; sc.far = 400;
    sun.shadow.bias = -0.0005;
    scene.add(sun, sun.target);

    skinMat = lam(0xe0ac84, 0.8);
    wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 12);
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
