// ===== Car Career — drive a city, do jobs, earn money, buy better cars (Three.js r128) =====
(function () {
  const wrap = document.getElementById("career-wrap");
  if (!wrap) return;
  const $ = (id) => document.getElementById(id);
  const overlay = $("cr-overlay"), ovTitle = $("cr-ov-title"), ovText = $("cr-ov-text");
  const startBtn = $("cr-start"), showBtn = $("cr-showroom-btn"), backBtn = $("cr-back");
  const moneyEl = $("cr-money"), jobEl = $("cr-job"), hintEl = $("cr-hint"), toastEl = $("cr-toast");
  const kmhEl = $("cr-kmh"), gearEl = $("cr-gear"), speedo = $("cr-speedo"), jobsEl = $("cr-jobs"), showEl = $("cr-show");
  const mapCanvas = $("cr-map"), mapCtx = mapCanvas.getContext("2d");
  const K = (k) => (window.Account ? window.Account.key(k) : k);
  const CLASSES = ["Economy", "Comfort", "Sport", "Luxury", "Exotic"];

  // ---------- Save ----------
  let save = { money: 0, owned: { pebble: { paint: 3 } }, car: "pebble", jobs: 0, earned: 0, planes: {}, plane: null };
  try {
    const s = JSON.parse(localStorage.getItem(K("careerSave")) || "null");
    if (s && s.owned) save = { ...save, ...s, money: +s.money || 0 };
  } catch {}
  if (!save.owned.pebble) save.owned.pebble = { paint: 3 };
  if (!save.planes || typeof save.planes !== "object") save.planes = {};
  const persist = () => { try { localStorage.setItem(K("careerSave"), JSON.stringify(save)); } catch {} };
  const money = (n) => "$" + Math.round(n).toLocaleString("en-US");

  // ---------- City layout ----------
  const G = 80, NR = 4, RH = 7, LANE = 2, PARK = 5.3, SOLID = 10, EDGE = NR * G + RH; // road every 80 m, -320..320
  const cells = []; // blocks between roads
  for (let i = 0; i < 2 * NR; i++) for (let k = 0; k < 2 * NR; k++) cells.push({ i, k, cx: (i - NR + 0.5) * G, cz: (k - NR + 0.5) * G });
  const DEALER = { cx: 40, cz: 40, x: 40, z: PARK }; // Dream Motors: block north of the spawn road
  // Skyport airport: east of the city, through a gate in the city wall. Runway runs north-south.
  const GAPH = RH; // half width of the gate in the east wall
  const AP = { x1: 800, zHalf: 980, apron: [400, -75, 560, 75], hangar: { x: 480, z: 56 }, run: { x: 650, z0: -900, z1: 900, w: 44 }, spawn: { x: 650, z: 800 }, fly: 8000 };
  const towers = []; // [x, z, w, d, height] — things a plane can hit
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[(Math.random() * a.length) | 0];

  let renderer, scene, camera, clock, sun, cityEnv, inited = false;
  let showScene, showCam, showEnv, turntable, showCar = null;
  let state = "idle", raf = 0, started = false;

  function show(title, html, btn) {
    ovTitle.textContent = title; ovText.innerHTML = html; startBtn.textContent = btn;
    overlay.hidden = false;
  }

  // ---------- Textures ----------
  function tex(w, h, draw, rx, ry) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    if (rx) t.repeat.set(rx, ry || rx);
    return t;
  }
  function noise(g, w, h, base, amt, n) {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      const v = (Math.random() * amt) | 0;
      g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${v / 255})` : `rgba(255,255,255,${v / 255})`;
      g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
  }
  function facade(style) {
    return tex(256, 512, (g, w, h) => {
      const cols = 4, floors = 8, cw = w / cols, fh = h / floors;
      const base = ["#7d93a8", "#cbbfa8", "#8a4a3a", "#23262d"][style];
      noise(g, w, h, base, 30, 2500);
      for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) {
        const lit = Math.random();
        if (style === 0) { // glass curtain wall
          const grd = g.createLinearGradient(0, f * fh, 0, f * fh + fh);
          grd.addColorStop(0, `hsl(205,35%,${52 + lit * 18}%)`); grd.addColorStop(1, `hsl(210,30%,${28 + lit * 12}%)`);
          g.fillStyle = grd; g.fillRect(c * cw + 2, f * fh + 2, cw - 4, fh - 4);
          g.fillStyle = "rgba(220,230,240,0.5)"; g.fillRect(c * cw, f * fh + fh - 4, cw, 4);
        } else {
          const wx = c * cw + cw * 0.17, wy = f * fh + fh * 0.22, ww = cw * 0.66, wh = fh * 0.55;
          if (style === 2) { g.fillStyle = "#e9e2d4"; g.fillRect(wx - 3, wy - 3, ww + 6, wh + 6); }
          g.fillStyle = lit > 0.82 ? "#f3d9a0" : `hsl(210,25%,${style === 3 ? 12 + lit * 14 : 20 + lit * 22}%)`;
          g.fillRect(wx, wy, ww, wh);
          g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(wx, wy, ww, wh * 0.3);
          if (style === 3) { g.fillStyle = "#3a3f48"; g.fillRect(c * cw, f * fh, 3, fh); }
        }
      }
    });
  }

  // ---------- Sky + reflections ----------
  const SUN_DIR = new THREE.Vector3(0.55, 0.62, 0.56).normalize();
  function skyMaterial(sunDir) {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sun: { value: sunDir }, flying: { value: 0 } },
      vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `uniform vec3 sun; uniform float flying; varying vec3 d;
        void main(){
          float h = d.y;
          vec3 zen = vec3(0.16,0.36,0.72), hor = vec3(0.78,0.86,0.95), grd = vec3(0.30,0.30,0.31);
          vec3 c = h > 0.0 ? mix(hor, zen, pow(max(h, 0.0), 0.55)) : mix(hor * mix(0.8, 1.0, flying), mix(grd, hor, flying), pow(clamp(-h * 6.0, 0.0, 1.0), 0.6));
          float s = max(dot(d, sun), 0.0);
          c += vec3(1.0,0.85,0.6) * (pow(s, 600.0) * 8.0 + pow(s, 12.0) * 0.35);
          c = clamp(c, 0.0, 16.0);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
  }
  function envFrom(sceneForEnv) {
    const pm = new THREE.PMREMGenerator(renderer);
    const rt = pm.fromScene(sceneForEnv, 0.02, 0.1, 1000);
    pm.dispose();
    return rt.texture;
  }
  // Sky reflections for the city, painted into an equirectangular image (sky, sun, horizon, ground)
  function skyEnv() {
    const t = tex(512, 256, (g, w, h) => {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, "#2f5fa8"); grd.addColorStop(0.42, "#a9c6e6"); grd.addColorStop(0.5, "#e4ecf4");
      grd.addColorStop(0.52, "#8a8c8e"); grd.addColorStop(1, "#4a4b4d");
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(90,100,110,0.55)"; // distant buildings on the horizon
      for (let x = 0; x < w; x += 6) { const bh = 4 + Math.random() * 18; g.fillRect(x, h * 0.5 - bh, 5, bh); }
      const sx = w * (0.5 + Math.atan2(SUN_DIR.x, -SUN_DIR.z) / (2 * Math.PI)), sy = h * (0.5 - Math.asin(SUN_DIR.y) / Math.PI);
      const sun = g.createRadialGradient(sx, sy, 0, sx, sy, 40);
      sun.addColorStop(0, "rgba(255,250,235,1)"); sun.addColorStop(0.15, "rgba(255,240,200,0.9)"); sun.addColorStop(1, "rgba(255,230,180,0)");
      g.fillStyle = sun; g.fillRect(sx - 40, sy - 40, 80, 80);
    });
    t.mapping = THREE.EquirectangularReflectionMapping;
    const pm = new THREE.PMREMGenerator(renderer);
    const out = pm.fromEquirectangular(t).texture;
    pm.dispose(); t.dispose();
    return out;
  }

  // ---------- Build the city ----------
  const solids = []; // collision boxes [x0, z0, x1, z1]
  function quads() {
    const pos = [], uv = [], idx = [];
    return {
      add(x0, z0, x1, z1, y, u1, v1, alongX) {
        const n = pos.length / 3;
        pos.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
        if (alongX) uv.push(0, 0, 0, v1, u1, v1, u1, 0); else uv.push(0, 0, u1, 0, u1, v1, 0, v1);
        idx.push(n, n + 2, n + 1, n, n + 3, n + 2);
      },
      geo() {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx); g.computeVertexNormals();
        return g;
      },
    };
  }

  function buildCity() {
    const std = (o) => new THREE.MeshStandardMaterial(o);
    // Grass outskirts
    const grass = tex(256, 256, (g, w, h) => noise(g, w, h, "#4d6b35", 40, 9000), 300);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), std({ map: grass, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.4; ground.receiveShadow = true;
    scene.add(ground);

    // Roads: straight segments, intersections and zebra crossings
    const road = tex(256, 256, (g, w, h) => {
      noise(g, w, h, "#3a3c40", 26, 14000);
      const m = (x) => (x / 14) * w;
      g.fillStyle = "#e3b23c"; g.fillRect(m(6.85) - 3, 0, 3, h); g.fillRect(m(7.15), 0, 3, h);
      g.fillStyle = "rgba(235,235,235,0.85)"; g.fillRect(m(3.4), 0, 2, h); g.fillRect(m(10.6) - 2, 0, 2, h);
    });
    const plain = tex(256, 256, (g, w, h) => noise(g, w, h, "#3a3c40", 26, 14000));
    const zebra = tex(256, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = "rgba(240,240,240,0.9)";
      for (let i = 0; i < 9; i++) g.fillRect(8 + i * 27.5, 6, 16, h - 12);
    });
    const rq = quads(), iq = quads(), zq = quads();
    for (let r = -NR; r <= NR; r++) for (let s = -NR; s < NR; s++) {
      const a = s * G + RH, b = (s + 1) * G - RH, c = r * G, L = (b - a) / 14;
      rq.add(a, c - RH, b, c + RH, 0.01, 1, L, true);   // along x
      rq.add(c - RH, a, c + RH, b, 0.01, 1, L, false);  // along z
      zq.add(a, c - RH, a + 4, c + RH, 0.02, 1, 1, true); zq.add(b - 4, c - RH, b, c + RH, 0.02, 1, 1, true);
      zq.add(c - RH, a, c + RH, a + 4, 0.02, 1, 1, false); zq.add(c - RH, b - 4, c + RH, b, 0.02, 1, 1, false);
    }
    for (let x = -NR; x <= NR; x++) for (let z = -NR; z <= NR; z++) iq.add(x * G - RH, z * G - RH, x * G + RH, z * G + RH, 0.01, 1, 1, false);
    rq.add(EDGE, -RH, 430, RH, 0.01, 1, (430 - EDGE) / 14, true); // road from the east gate to the airport apron
    const roadMat = std({ map: road, roughness: 0.85 });
    [[rq, roadMat], [iq, std({ map: plain, roughness: 0.85 })], [zq, std({ map: zebra, transparent: true, roughness: 0.8, depthWrite: false })]].forEach(([q, m]) => {
      const mesh = new THREE.Mesh(q.geo(), m); mesh.receiveShadow = true; scene.add(mesh);
    });
    // Concrete barrier around the city edge
    const barrierMat = std({ color: 0xb9b6ae, roughness: 0.9 });
    [[0, -EDGE - 1.5, 2 * EDGE + 6, 1.2], [0, EDGE + 1.5, 2 * EDGE + 6, 1.2], [-EDGE - 1.5, 0, 1.2, 2 * EDGE + 6], [EDGE + 1.5, -(EDGE + 3 + GAPH) / 2, 1.2, EDGE + 3 - GAPH], [EDGE + 1.5, (EDGE + 3 + GAPH) / 2, 1.2, EDGE + 3 - GAPH]].forEach(([x, z, w, d]) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, d), barrierMat); b.position.set(x, 0.45, z); b.castShadow = b.receiveShadow = true; scene.add(b);
    });

    // Blocks: sidewalk slab, then towers, shops, a park or the dealership
    const walk = tex(128, 128, (g, w, h) => {
      noise(g, w, h, "#a8a49c", 22, 3000);
      g.strokeStyle = "rgba(60,60,60,0.35)"; g.lineWidth = 2;
      for (let i = 0; i <= 2; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); }
    }, (G - 2 * RH) / 4);
    const slabGeo = new THREE.BoxGeometry(G - 2 * RH, 0.16, G - 2 * RH);
    const slabs = new THREE.InstancedMesh(slabGeo, std({ map: walk, roughness: 0.9 }), cells.length);
    const facades = [0, 1, 2, 3].map((s) => std({ map: facade(s), roughness: s === 0 ? 0.15 : 0.8, metalness: s === 0 ? 0.5 : 0.05 }));
    const roofMat = std({ color: 0x5d6066, roughness: 0.95 });
    const lawn = std({ map: tex(128, 128, (g, w, h) => noise(g, w, h, "#4f7a38", 35, 4000), 8), roughness: 1 });
    const trees = [], lamps = [], m4 = new THREE.Matrix4();
    cells.forEach((cell, n) => {
      m4.makeTranslation(cell.cx, 0.08, cell.cz); slabs.setMatrixAt(n, m4);
      solids.push([cell.cx - G / 2 + SOLID, cell.cz - G / 2 + SOLID, cell.cx + G / 2 - SOLID, cell.cz + G / 2 - SOLID]);
      for (const sx of [-1, 1]) for (let t = -2; t <= 2; t++) { // street trees and lamps along each side
        const o = G / 2 - 11.4;
        if (t !== 0) { trees.push([cell.cx + sx * o, cell.cz + t * 12]); trees.push([cell.cx + t * 12, cell.cz + sx * o]); }
        if (Math.abs(t) === 2) { lamps.push([cell.cx + sx * (G / 2 - 10.4), cell.cz + t * 14.5, sx > 0 ? -Math.PI / 2 : Math.PI / 2]); }
      }
      if (cell.cx === DEALER.cx && cell.cz === DEALER.cz) return buildDealer(cell, std);
      const center = 1 - Math.min(1, Math.hypot(cell.cx, cell.cz) / 380);
      if (Math.random() < 0.1 && center < 0.8) { // park
        const p = new THREE.Mesh(new THREE.BoxGeometry(G - 2 * SOLID - 4, 0.2, G - 2 * SOLID - 4), lawn);
        p.position.set(cell.cx, 0.2, cell.cz); p.receiveShadow = true; scene.add(p);
        for (let t = 0; t < 14; t++) trees.push([cell.cx + rnd(-24, 24), cell.cz + rnd(-24, 24), 1.4]);
        return;
      }
      const lots = center > 0.55 && Math.random() < 0.6 ? [[0, 0, 50]] : [[-13, -13, 24], [13, -13, 24], [-13, 13, 24], [13, 13, 24]];
      lots.forEach(([ox, oz, size]) => {
        const w = size - rnd(0, 4), d = size - rnd(0, 4);
        const h = size > 30 ? rnd(45, 70) + center * rnd(30, 90) : rnd(8, 18) + center * rnd(5, 45);
        const style = h > 50 ? pick([0, 0, 3, 1]) : pick([1, 2, 2, 3, 1]);
        building(cell.cx + ox, cell.cz + oz, w, h, d, facades[style], roofMat);
      });
    });
    slabs.receiveShadow = true; scene.add(slabs);

    // Instanced trees and street lamps
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 2.6, 7); trunkGeo.translate(0, 1.3, 0);
    const crownGeo = new THREE.IcosahedronGeometry(1.9, 1); crownGeo.translate(0, 3.9, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, std({ color: 0x5a4030, roughness: 1 }), trees.length + 500);
    const crowns = new THREE.InstancedMesh(crownGeo, std({ color: 0x3f6e2e, roughness: 0.9, flatShading: true }), trees.length + 500);
    const col = new THREE.Color(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    let ti = 0;
    const plant = (x, z, s) => {
      s = (s || 1) * rnd(0.8, 1.25);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd(0, 6.28)); sc.set(s, s, s); ps.set(x, 0.15, z);
      m4.compose(ps, q, sc); trunks.setMatrixAt(ti, m4); crowns.setMatrixAt(ti, m4);
      crowns.setColorAt(ti, col.setHSL(rnd(0.22, 0.32), rnd(0.35, 0.55), rnd(0.22, 0.32))); ti++;
    };
    trees.forEach(([x, z, s]) => plant(x, z, s));
    for (let t = 0; t < 500; t++) { // countryside around the city
      const a = rnd(0, 6.28), r = rnd(EDGE + 12, EDGE + 260);
      const tx = Math.cos(a) * r, tz = Math.sin(a) * r;
      if (tx > EDGE - 30 && tx < AP.x1 + 80 && Math.abs(tz) < AP.zHalf + 80) continue; // keep the airport clear
      plant(tx, tz, 1.6);
    }
    trunks.count = crowns.count = ti;
    crowns.castShadow = trunks.castShadow = true;
    scene.add(trunks, crowns);

    const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 7, 8); poleGeo.translate(0, 3.5, 0);
    const armGeo = new THREE.BoxGeometry(0.1, 0.1, 2.2); armGeo.translate(0, 7, 1.0);
    const headGeo = new THREE.BoxGeometry(0.35, 0.12, 0.7); headGeo.translate(0, 6.92, 2.0);
    const metal = std({ color: 0x3b3f45, roughness: 0.5, metalness: 0.7 });
    const parts = [new THREE.InstancedMesh(poleGeo, metal, lamps.length), new THREE.InstancedMesh(armGeo, metal, lamps.length),
      new THREE.InstancedMesh(headGeo, std({ color: 0xfff6e0, emissive: 0xfff0c8, emissiveIntensity: 0.6 }), lamps.length)];
    lamps.forEach(([x, z, r], n) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r); sc.set(1, 1, 1); ps.set(x, 0.16, z);
      m4.compose(ps, q, sc); parts.forEach((p) => p.setMatrixAt(n, m4));
    });
    parts.forEach((p) => { p.castShadow = true; scene.add(p); });

    // Distant hills
    const hillMat = std({ color: 0x55704a, roughness: 1, flatShading: true });
    for (let n = 0; n < 26; n++) {
      const a = (n / 26) * Math.PI * 2 + rnd(-0.1, 0.1), r = rnd(900, 1300), h = rnd(60, 190);
      if (Math.cos(a) > 0.45) continue; // no hills in front of the runway
      const hill = new THREE.Mesh(new THREE.ConeGeometry(rnd(180, 320), h, 7), hillMat);
      hill.position.set(Math.cos(a) * r, h / 2 - 5, Math.sin(a) * r); scene.add(hill);
    }
    buildAirport(std);
    buildSkyExtras(std);
  }

  function building(x, z, w, h, d, mat, roofMat) {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) { // windows stay the right size whatever the building size
      const face = Math.floor(i / 4);
      if (face === 2 || face === 3) continue;
      const span = face < 2 ? d : w;
      uv.setXY(i, uv.getX(i) * span / 16, uv.getY(i) * h / 28);
    }
    const b = new THREE.Mesh(g, [mat, mat, roofMat, roofMat, mat, mat]);
    b.position.set(x, h / 2 + 0.16, z); b.castShadow = b.receiveShadow = true;
    scene.add(b); towers.push([x, z, w, d, h + 0.2]);
    if (h > 20 && Math.random() < 0.7) { // rooftop plant room
      const r = new THREE.Mesh(new THREE.BoxGeometry(w * 0.35, 3, d * 0.3), roofMat);
      r.position.set(x + rnd(-w, w) * 0.2, h + 1.66, z + rnd(-d, d) * 0.2); r.castShadow = true; scene.add(r);
    }
  }

  function buildDealer(cell, std) {
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x9fb8c8, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.35, clearcoat: 1 });
    const white = std({ color: 0xf2f3f5, roughness: 0.4 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(56, 0.3, 56), std({ color: 0xd9dadd, roughness: 0.25, metalness: 0.1 }));
    floor.position.set(cell.cx, 0.2, cell.cz); floor.receiveShadow = true; scene.add(floor);
    const hall = new THREE.Mesh(new THREE.BoxGeometry(44, 9, 24), glass); hall.position.set(cell.cx, 4.85, cell.cz + 8); scene.add(hall);
    towers.push([cell.cx, cell.cz + 8, 48, 28, 11]);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(48, 0.8, 28), white); roof.position.set(cell.cx, 9.7, cell.cz + 8); roof.castShadow = true; scene.add(roof);
    [-22, 22].forEach((ox) => { const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 9, 0.6), white); p.position.set(cell.cx + ox, 4.85, cell.cz - 4); scene.add(p); });
    const sign = tex(512, 96, (g, w, h) => {
      g.fillStyle = "#101521"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#ffd37a"; g.font = "bold 54px Outfit, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("DREAM MOTORS", w / 2, h / 2 + 2);
    });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(22, 4.1), std({ map: sign, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 0.5 }));
    s.position.set(cell.cx, 12.4, cell.cz - 5.95); s.rotation.y = Math.PI; scene.add(s);
    const post = new THREE.Mesh(new THREE.BoxGeometry(22.6, 4.6, 0.4), white); post.position.set(cell.cx, 12.4, cell.cz - 5.7); scene.add(post);
    // Display cars inside and on the forecourt
    const C = window.CareerCars.CATALOG, P = window.CareerCars.PAINTS;
    [[C[4], -14, 10, 0.6], [C[6], 0, 10, -0.5], [C[7], 14, 10, 0.4], [C[3], -12, -14, 1.1], [C[5], 12, -14, -1.1]].forEach(([car, ox, oz, r]) => {
      const m = window.CareerCars.build(car, pick(P).c, false);
      m.root.position.set(cell.cx + ox, 0.35, cell.cz + oz); m.root.rotation.y = r; scene.add(m.root);
    });
  }

  // ---------- Skyport airport (east of the city, through the gate) ----------
  function buildAirport(std) {
    const box = (w, h, d, mat, x, y, z, cast) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y + h / 2, z);
      m.castShadow = cast !== false; m.receiveShadow = true; scene.add(m); return m;
    };
    const flat = (w, d, mat, x, z, y) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); return m;
    };
    const solid = (x, z, w, d, h) => { solids.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]); towers.push([x, z, w, d, h]); };
    const concrete = tex(256, 256, (g, w, h) => {
      noise(g, w, h, "#a09e98", 22, 7000);
      g.strokeStyle = "rgba(50,50,50,0.4)"; g.lineWidth = 2; g.strokeRect(0, 0, w, h);
      g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
      g.fillStyle = "rgba(60,50,40,0.1)"; for (let i = 0; i < 14; i++) g.fillRect(Math.random() * w, Math.random() * h, 40, 3 + Math.random() * 6);
    }, 8, 7.5);
    const [ax0, az0, ax1, az1] = AP.apron;
    flat(ax1 - ax0, az1 - az0, std({ map: concrete, roughness: 0.9 }), (ax0 + ax1) / 2, (az0 + az1) / 2, 0.03);

    // Taxiway to the runway, with a yellow centre line
    const taxi = tex(256, 64, (g, w, h) => {
      noise(g, w, h, "#3b3d41", 26, 5000);
      g.fillStyle = "#e3b23c"; g.fillRect(0, h / 2 - 1.5, w, 3);
    }, 2.1, 1);
    flat(AP.run.x - AP.run.w / 2 - ax1, 24, std({ map: taxi, roughness: 0.85 }), (ax1 + AP.run.x - AP.run.w / 2) / 2, 0, 0.04);

    // Runway: edge lines, centre dashes, threshold bars, touchdown marks and numbers
    const RL = AP.run.z1 - AP.run.z0;
    const runTex = tex(256, 4096, (g, w, h) => {
      noise(g, w, h, "#303236", 28, 160000);
      g.save(); g.scale(2, 2); w /= 2; h /= 2; // draw in a 128 x 2048 grid
      g.fillStyle = "rgba(0,0,0,0.12)"; for (let i = 0; i < 40; i++) g.fillRect(w * 0.3 + Math.random() * w * 0.12, Math.random() * h, 5, 20 + Math.random() * 60); // tyre rubber
      g.fillStyle = "rgba(240,240,240,0.9)";
      g.fillRect(4, 0, 3, h); g.fillRect(w - 7, 0, 3, h);
      for (let y = 120; y < h - 120; y += 76) g.fillRect(w / 2 - 2, y, 4, 38);
      const bars = (y0) => { for (let i = 0; i < 8; i++) g.fillRect(14 + i * 13, y0, 7, 40); };
      bars(14); bars(h - 54);
      [240, 400, 560].forEach((o) => { [o, h - o - 24].forEach((y) => { g.fillRect(w / 2 - 36, y, 14, 24); g.fillRect(w / 2 + 22, y, 14, 24); }); });
      g.font = "bold 46px Outfit, Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      const num = (txt, y, flip) => { g.save(); g.translate(w / 2, y); if (flip) g.rotate(Math.PI); g.scale(1, 0.385); g.fillText(txt, 0, 0); g.restore(); }; // runway pixels are 2.6x longer than wide, so squash the glyphs
      num("36", h - 150, false); num("18", 150, true);
      g.restore();
    });
    flat(AP.run.w, RL, std({ map: runTex, roughness: 0.82 }), AP.run.x, (AP.run.z0 + AP.run.z1) / 2, 0.05);

    // Runway edge lights
    const lampGeo = new THREE.SphereGeometry(0.3, 8, 6), n = Math.floor(RL / 30) + 1;
    const lights = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ color: 0xfff1c9 }), n * 2 + 8), m4 = new THREE.Matrix4();
    let li = 0;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) { m4.makeTranslation(AP.run.x + s * (AP.run.w / 2 + 0.6), 0.3, AP.run.z0 + i * 30); lights.setMatrixAt(li++, m4); }
    lights.count = li; scene.add(lights);
    const col = new THREE.Color();
    [[AP.run.z1 - 1, 0x3dff74], [AP.run.z0 + 1, 0xff4a4a]].forEach(([z, c]) => {
      const g = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ color: c }), 6);
      for (let i = 0; i < 6; i++) { m4.makeTranslation(AP.run.x - 15 + i * 6, 0.3, z); g.setMatrixAt(i, m4); }
      scene.add(g); void col;
    });

    // "HANGAR" painted in front of the hangar door
    const hangarMark = tex(256, 96, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.fillStyle = "rgba(122,215,255,0.9)"; g.font = "bold 62px Outfit, Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("HANGAR", w / 2, h / 2 + 3);
    });
    flat(26, 9.7, std({ map: hangarMark, transparent: true, roughness: 0.8, depthWrite: false }), AP.hangar.x, AP.hangar.z + 8, 0.06).rotation.z = Math.PI; // reads upright for drivers coming in from the north

    // Terminal: glass front facing the apron, white concrete everywhere else
    const glassTex = tex(512, 128, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#6fa6c9"); gr.addColorStop(0.55, "#2f5f84"); gr.addColorStop(1, "#1b3550");
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(255,255,255,0.18)"; for (let i = 0; i < 6; i++) g.fillRect(i * 90 + 20, 0, 24, h);
      g.fillStyle = "#e9edf1"; for (let x = 0; x <= w; x += 32) g.fillRect(x - 2, 0, 4, h); g.fillRect(0, h * 0.5 - 2, w, 4); g.fillRect(0, 0, w, 6);
      g.fillStyle = "rgba(255,225,160,0.35)"; for (let i = 0; i < 12; i++) g.fillRect(Math.random() * w, h * 0.55 + Math.random() * 30, 14, 26); // people / lights inside
    });
    const wall = std({ color: 0xe6e7e8, roughness: 0.6 });
    const tm = new THREE.Mesh(new THREE.BoxGeometry(72, 13, 22), [wall, wall, wall, wall, std({ map: glassTex, roughness: 0.12, metalness: 0.4 }), wall]);
    tm.position.set(480, 6.5 + 0.03, -90); tm.castShadow = tm.receiveShadow = true; scene.add(tm);
    box(78, 0.9, 30, std({ color: 0x3d4452, roughness: 0.5, metalness: 0.4 }), 480, 13, -92);
    box(40, 4, 6, wall, 480, 13.9, -92);
    solid(480, -90, 76, 28, 15);
    const sign = tex(512, 96, (g, w, h) => {
      g.fillStyle = "#0e1a2c"; g.fillRect(0, 0, w, h); g.fillStyle = "#7ad7ff"; g.font = "bold 58px Outfit, Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("SKYPORT", w / 2, h / 2 + 3);
    });
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(26, 4.9), std({ map: sign, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 0.55 }));
    sg.position.set(480, 16.6, -77.2); scene.add(sg);

    // Control tower
    const shaft = std({ color: 0xd9dcdf, roughness: 0.6 });
    box(5.2, 26, 5.2, shaft, 548, 0, -96);
    box(11, 5, 11, std({ color: 0x78a6c0, roughness: 0.08, metalness: 0.5, transparent: true, opacity: 0.8 }), 548, 26, -96, false);
    box(13, 0.7, 13, std({ color: 0x3d4452, roughness: 0.5 }), 548, 31, -96);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 7, 8), std({ color: 0x9aa0a8, metalness: 0.7, roughness: 0.4 })); mast.position.set(548, 35.2, -96); scene.add(mast);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3b3b })); beacon.position.set(548, 39, -96); scene.add(beacon);
    solid(548, -96, 7, 7, 40);

    // Arched hangar (door faces the apron) with a dark, lit interior
    const R = 17, HZ0 = 78, HL = 40;
    const rib = tex(256, 64, (g, w, h) => { noise(g, w, h, "#8c929a", 24, 1500); g.fillStyle = "rgba(0,0,0,0.22)"; for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 2, h); }, 4, 5);
    const arch = new THREE.Mesh(new THREE.CylinderGeometry(R, R, HL, 36, 1, true, Math.PI / 2, Math.PI), std({ map: rib, roughness: 0.45, metalness: 0.55, side: THREE.DoubleSide }));
    arch.rotation.x = Math.PI / 2; arch.position.set(AP.hangar.x, 0.03, HZ0 + HL / 2); arch.castShadow = arch.receiveShadow = true; scene.add(arch);
    const door = tex(256, 128, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#232a36"); gr.addColorStop(0.7, "#4b5564"); gr.addColorStop(1, "#7a8494"); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 2; for (let x = 8; x < w; x += 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } // back wall panels
      g.fillStyle = "rgba(255,244,214,0.95)"; for (let i = 0; i < 5; i++) g.fillRect(34 + i * 44, 8, 30, 5);
      g.fillStyle = "rgba(255,244,214,0.18)"; g.fillRect(0, h * 0.8, w, h * 0.2);
      g.fillStyle = "#e3b23c"; g.fillRect(0, h - 5, w, 3);
    });
    const cap = new THREE.Mesh(new THREE.CircleGeometry(R, 36, 0, Math.PI), new THREE.MeshBasicMaterial({ map: door })); cap.rotation.y = Math.PI; cap.position.set(AP.hangar.x, 0.03, HZ0 + 0.1); scene.add(cap);
    const back = new THREE.Mesh(new THREE.CircleGeometry(R, 36, 0, Math.PI), std({ color: 0x777d86, roughness: 0.6 })); back.position.set(AP.hangar.x, 0.03, HZ0 + HL - 0.05); scene.add(back);
    solid(AP.hangar.x, HZ0 + HL / 2, 2 * R, HL, R);

    // Windsock
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 8, 8), std({ color: 0xdadde0 })); pole.position.set(600, 4, -60); scene.add(pole);
    const sockTex = tex(64, 64, (g, w, h) => { for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? "#ffffff" : "#ff7a1a"; g.fillRect(0, i * (h / 5), w, h / 5); } });
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.6, 3.6, 12, 1, true), std({ map: sockTex, roughness: 0.8, side: THREE.DoubleSide }));
    sock.rotation.z = Math.PI / 2 + 0.12; sock.position.set(601.9, 7.6, -60); scene.add(sock);

    // Floodlight masts around the apron
    const mastMat = std({ color: 0x3b3f45, roughness: 0.5, metalness: 0.7 }), headMat = new THREE.MeshBasicMaterial({ color: 0xfff6dc });
    [[ax0 + 6, az0 + 4], [ax1 - 6, az0 + 4], [ax1 - 6, az1 - 4], [ax0 + 6, 46]].forEach(([x, z]) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 16, 8), mastMat); p.position.set(x, 8, z); p.castShadow = true; scene.add(p);
      const h = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.3, 1.0), headMat); h.position.set(x, 16.2, z); scene.add(h);
      solids.push([x - 0.5, z - 0.5, x + 0.5, z + 0.5]);
    });

    // Gate gantry over the road at the city wall
    const gSign = tex(512, 96, (g, w, h) => {
      g.fillStyle = "#0b5a2f"; g.fillRect(0, 0, w, h); g.strokeStyle = "#fff"; g.lineWidth = 5; g.strokeRect(5, 5, w - 10, h - 10);
      g.fillStyle = "#fff"; g.font = "bold 50px Outfit, Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("SKYPORT AIRPORT \u2192", w / 2, h / 2 + 3);
    });
    const gs = new THREE.Mesh(new THREE.PlaneGeometry(20, 3.75), std({ map: gSign, roughness: 0.5 })); gs.rotation.y = -Math.PI / 2; gs.position.set(340 - 0.3, 8.2, 0); scene.add(gs);
    box(0.6, 6.4, 0.6, mastMat, 340, 0, -10.5); box(0.6, 6.4, 0.6, mastMat, 340, 0, 10.5); box(0.7, 0.7, 22, mastMat, 340, 6.4, 0);
    solids.push([339.4, -10.8, 340.6, -10.2], [339.4, 10.2, 340.6, 10.8]);

    // Parked planes on the apron
    const P = window.CareerPlanes, pc = window.CareerCars.PAINTS;
    [[P.CATALOG[0], 428, -36, 1.2, 4], [P.CATALOG[1], 520, -44, -0.5, 8], [P.CATALOG[2], 520, 22, 2.4, 6], [P.CATALOG[0], 430, 30, -2.0, 11]].forEach(([def, x, z, r, c]) => {
      const m = P.build(def, pc[c].c); m.root.position.set(x, 0.03, z); m.root.rotation.y = r; scene.add(m.root);
      const rr = def.span * 0.5 + 1; solids.push([x - rr, z - rr, x + rr, z + rr]);
    });
  }

  // Clouds in the sky and a big patchwork of fields so the view from the air looks like countryside
  function buildSkyExtras(std) {
    const puff = new THREE.IcosahedronGeometry(1, 2);
    const count = 110 * 6;
    const clouds = new THREE.InstancedMesh(puff, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0x9fb2c8, emissiveIntensity: 0.35, transparent: true, opacity: 0.93 }), count);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    let ci = 0;
    for (let k = 0; k < 110; k++) {
      const cx = rnd(-7000, 7000), cy = rnd(480, 950), cz = rnd(-7000, 7000), big = rnd(0.7, 1.5);
      for (let j = 0; j < 6; j++) {
        ps.set(cx + rnd(-130, 130) * big, cy + rnd(-20, 25), cz + rnd(-80, 80) * big);
        sc.set(rnd(60, 120) * big, rnd(26, 48) * big, rnd(50, 95) * big);
        m4.compose(ps, q, sc); clouds.setMatrixAt(ci++, m4);
      }
    }
    clouds.count = ci; scene.add(clouds);

    const fields = tex(512, 512, (g, w, h) => {
      g.fillStyle = "#58773a"; g.fillRect(0, 0, w, h);
      const cols = ["#6a8a3e", "#8aa044", "#a8a04a", "#5a7a38", "#7b6a3e", "#47683a", "#93a74e"];
      for (let i = 0; i < 70; i++) { g.fillStyle = cols[(Math.random() * cols.length) | 0]; g.fillRect(Math.random() * w, Math.random() * h, 40 + Math.random() * 130, 30 + Math.random() * 110); }
      g.strokeStyle = "rgba(30,50,25,0.5)"; g.lineWidth = 2; for (let i = 0; i < 24; i++) { g.beginPath(); g.moveTo(Math.random() * w, 0); g.lineTo(Math.random() * w, h); g.stroke(); }
      for (let i = 0; i < 22000; i++) { g.fillStyle = Math.random() < 0.5 ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.06)"; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    }, 70, 70);
    const far = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), std({ map: fields, roughness: 1, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 }));
    far.rotation.x = -Math.PI / 2; far.position.y = -1.4; far.receiveShadow = true; scene.add(far);
  }

  // ---------- Showroom (studio turntable) ----------
  function buildShowroom() {
    showScene = new THREE.Scene();
    showScene.background = new THREE.Color(0x0b0d14);
    showScene.fog = new THREE.Fog(0x0b0d14, 18, 40);
    // Studio environment: soft light panels reflected in the paint
    const studio = new THREE.Scene();
    studio.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), new THREE.MeshBasicMaterial({ color: 0x15171d, side: THREE.BackSide })));
    const panel = new THREE.MeshBasicMaterial({ color: 0xffffff });
    [[0, 18, 0, 30, 0.5, 8], [-20, 8, 0, 0.5, 8, 26], [20, 8, 0, 0.5, 8, 26], [0, 6, -22, 24, 6, 0.5]].forEach(([x, y, z, w, h, d]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), panel); m.position.set(x, y, z); studio.add(m);
    });
    showEnv = envFrom(studio);
    showScene.environment = showEnv;
    showScene.add(new THREE.HemisphereLight(0xdfe8ff, 0x202020, 0.5));
    const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(6, 10, 5); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
    const rim = new THREE.DirectionalLight(0x9fc4ff, 0.8); rim.position.set(-6, 4, -8);
    showScene.add(key, rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ color: 0x0b0c10, roughness: 0.55, metalness: 0.2, envMapIntensity: 0.25 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; showScene.add(floor);
    turntable = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.3, 0.12, 64), new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.3, metalness: 0.6, envMapIntensity: 0.35 }));
    turntable.position.y = 0.06; turntable.receiveShadow = true; showScene.add(turntable);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.25, 0.03, 8, 96), new THREE.MeshBasicMaterial({ color: 0x5ee7ff }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.12; showScene.add(ring);
    showCam = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 100);
  }

  // ---------- Init ----------
  const keys = {};
  let player = null, traffic = [], parked = [], markers = {}, arrow, sky, camMode = "chase", camH = 0;
  let job = null, offers = [], hudT = 0, toastT = 0, hitCool = 0;
  function init() {
    if (inited) return true;
    if (typeof THREE === "undefined" || !window.CareerCars || !window.CareerPlanes) {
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

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xc7dbf2, 0.0011);
    sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), skyMaterial(SUN_DIR));
    scene.add(sky);
    cityEnv = skyEnv();
    scene.environment = cityEnv;
    scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x4a4a40, 0.55));
    sun = new THREE.DirectionalLight(0xfff0dc, 1.7);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 420 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);
    camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.2, 3200);
    clock = new THREE.Clock();

    buildCity();
    buildShowroom();
    markers.dealer = makeMarker(0xffd37a); markers.dealer.position.set(DEALER.x, 0, DEALER.z);
    markers.hangar = makeMarker(0x7ad7ff); markers.hangar.position.set(AP.hangar.x, 0, AP.hangar.z);
    markers.job = makeMarker(0x5ee7ff); markers.job.visible = false;
    arrow = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.3, 16), new THREE.MeshBasicMaterial({ color: 0x5ee7ff, transparent: true, opacity: 0.85 }));
    arrow.geometry.rotateX(-Math.PI / 2); arrow.visible = false; scene.add(arrow);
    for (let n = 0; n < 26; n++) spawnParked();
    for (let n = 0; n < 18; n++) spawnTraffic();

    window.addEventListener("resize", resize);
    document.addEventListener("keydown", onKey);
    document.addEventListener("keyup", (e) => { keys[e.code] = false; });
    let drag = null;
    wrap.addEventListener("pointerdown", (e) => { if (state === "show" && e.target === renderer.domElement) drag = e.clientX; });
    window.addEventListener("pointermove", (e) => { if (drag !== null) { turntable.rotation.y += (e.clientX - drag) * 0.01; drag = e.clientX; } });
    window.addEventListener("pointerup", () => { drag = null; });
    resize();
    inited = true;
    return true;
  }
  function resize() {
    if (!renderer) return;
    const w = wrap.clientWidth, h = wrap.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = showCam.aspect = w / h;
    camera.updateProjectionMatrix(); showCam.updateProjectionMatrix();
  }

  function makeMarker(color) {
    const g = new THREE.Group();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 40, 32, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = 20;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.12, 8, 48), new THREE.MeshBasicMaterial({ color }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.15;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.7), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.8, metalness: 0.3, roughness: 0.2 }));
    gem.position.y = 4;
    g.add(beam, ring, gem);
    g.userData.gem = gem;
    g.userData.setColor = (c) => { beam.material.color.set(c); ring.material.color.set(c); gem.material.color.set(c); gem.material.emissive.set(c); };
    scene.add(g);
    return g;
  }

  // ---------- Road helpers ----------
  const right = (dx, dz) => [-dz, dx];
  const hOf = (fx, fz) => Math.atan2(-fx, -fz);
  const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  function curbSpot(near, minD, maxD) {
    for (let t = 0; t < 80; t++) {
      const horiz = Math.random() < 0.5, road = ((Math.random() * (2 * NR + 1)) | 0) - NR, seg = ((Math.random() * 2 * NR) | 0) - NR;
      const along = seg * G + rnd(RH + 10, G - RH - 10), side = Math.random() < 0.5 ? -1 : 1;
      const p = horiz ? { x: along, z: road * G + side * PARK, horiz } : { x: road * G + side * PARK, z: along, horiz };
      if (parked.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 9)) continue;
      if (Math.hypot(p.x - DEALER.x, p.z - DEALER.z) < 20) continue;
      const d = near ? Math.abs(p.x - near.x) + Math.abs(p.z - near.z) : 0;
      if (!near || (d >= minD && d <= maxD)) return p;
    }
    return { x: G / 2, z: -PARK, horiz: true };
  }

  // ---------- Traffic & parked cars ----------
  const TRAFFIC_CARS = [0, 0, 1, 1, 1, 2, 2, 3, 4, 5];
  function spawnTraffic() {
    const C = window.CareerCars.CATALOG, def = C[pick(TRAFFIC_CARS)], m = window.CareerCars.build(def, pick(window.CareerCars.PAINTS).c, true);
    const horiz = Math.random() < 0.5, road = ((Math.random() * (2 * NR + 1)) | 0) - NR, d = Math.random() < 0.5 ? 1 : -1;
    const dx = horiz ? d : 0, dz = horiz ? 0 : d, [rx, rz] = right(dx, dz);
    const along = (((Math.random() * 2 * NR) | 0) - NR) * G + rnd(RH + 6, G - RH - 6);
    const t = { def, m, v: rnd(6, 11), dx, dz, x: horiz ? along : road * G + rx * LANE, z: horiz ? road * G + rz * LANE : along };
    const next = d > 0 ? Math.ceil(along / G) : Math.floor(along / G);
    t.node = horiz ? [next, road] : [road, next];
    t.h = hOf(dx, dz);
    aimEntry(t);
    scene.add(m.root); traffic.push(t);
  }
  function aimEntry(t) {
    const [rx, rz] = right(t.dx, t.dz);
    t.tx = t.node[0] * G - t.dx * (RH + 3) + rx * LANE; t.tz = t.node[1] * G - t.dz * (RH + 3) + rz * LANE; t.phase = "approach";
  }
  function chooseTurn(t) {
    const opts = [[t.dx, t.dz], [t.dx, t.dz], [-t.dz, t.dx], [t.dz, -t.dx]].filter(([dx, dz]) => Math.abs(t.node[0] + dx) <= NR && Math.abs(t.node[1] + dz) <= NR);
    const [dx, dz] = pick(opts), [rx, rz] = right(dx, dz);
    t.turning = dx !== t.dx || dz !== t.dz; t.dx = dx; t.dz = dz;
    t.tx = t.node[0] * G + dx * (RH + 3) + rx * LANE; t.tz = t.node[1] * G + dz * (RH + 3) + rz * LANE; t.phase = "exit";
  }
  function updateTraffic(dt) {
    for (const t of traffic) {
      if (Math.hypot(t.tx - t.x, t.tz - t.z) < 2.5) {
        if (t.phase === "approach") chooseTurn(t);
        else { t.node = [t.node[0] + t.dx, t.node[1] + t.dz]; t.turning = false; aimEntry(t); }
      }
      const want = hOf(t.tx - t.x, t.tz - t.z), turn = wrapA(want - t.h), maxTurn = (Math.max(t.v, 2) / 6) * dt;
      t.h += Math.max(-maxTurn, Math.min(maxTurn, turn));
      const fx = -Math.sin(t.h), fz = -Math.cos(t.h);
      let target = t.phase === "exit" && t.turning ? 6 : 12.5;
      const blocked = (ox, oz) => { const ax = ox - t.x, az = oz - t.z, ahead = ax * fx + az * fz, side = Math.abs(ax * fz - az * fx); return ahead > 0 && ahead < 11 && side < 2.6; };
      if (blocked(player.x, player.z)) target = 0;
      else for (const o of traffic) if (o !== t && blocked(o.x, o.z)) { target = 0; break; }
      t.v += Math.max(-9 * dt, Math.min(4 * dt, target - t.v));
      t.x += fx * t.v * dt; t.z += fz * t.v * dt;
      t.m.root.position.set(t.x, 0, t.z); t.m.root.rotation.y = t.h;
      t.m.wheels.forEach((w) => { w.spin.rotation.x -= (t.v / t.def.d.WR) * dt; if (w.front) w.steer.rotation.y = Math.max(-0.5, Math.min(0.5, turn * 2)); });
      t.m.tail.emissiveIntensity = target < t.v - 0.5 ? 3 : 0.9;
    }
  }
  function spawnParked() {
    const C = window.CareerCars.CATALOG, def = C[pick(TRAFFIC_CARS)];
    const p = curbSpot(null), m = window.CareerCars.build(def, pick(window.CareerCars.PAINTS).c, true);
    // face the same way as the traffic in the nearest lane
    const h = p.horiz ? (p.z > Math.round(p.z / G) * G ? -Math.PI / 2 : Math.PI / 2) : (p.x > Math.round(p.x / G) * G ? 0 : Math.PI);
    m.root.position.set(p.x, 0, p.z); m.root.rotation.y = h; scene.add(m.root);
    parked.push({ x: p.x, z: p.z, m });
  }

  // ---------- Player car ----------
  function setCar(id) {
    const C = window.CareerCars.CATALOG, def = C.find((c) => c.id === id) || C[0];
    const keep = player ? { x: player.x, z: player.z, h: player.h } : { x: DEALER.x - 22, z: LANE, h: -Math.PI / 2 };
    if (player) scene.remove(player.m.root);
    const m = window.CareerCars.build(def, window.CareerCars.PAINTS[(save.owned[def.id] || {}).paint || 0].c, false);
    m.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(m.root);
    player = { ...keep, vx: 0, vz: 0, def, m, steer: 0, yaw: 0, vf: 0, acc: 0, rpm: 900, gear: "N", slip: 0, zone: keep.x > EDGE + 1 ? 1 : 0 };
    camH = player.h;
    save.car = def.id; persist();
  }
  const carIdx = () => CLASSES.indexOf(player ? player.def.cls : "Economy");

  function physics(dt) {
    const p = player, c = p.def, d = c.d, vmax = c.top / 3.6;
    const up = keys.KeyW || keys.ArrowUp, down = keys.KeyS || keys.ArrowDown, hb = keys.Space;
    const sIn = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
    const maxSteer = 0.58 / (1 + Math.abs(p.vf) / 13);
    p.steer += Math.max(-3.5 * dt, Math.min(3.5 * dt, sIn * maxSteer - p.steer));
    let yaw = (p.vf * Math.tan(p.steer)) / d.WB;
    const lim = (c.grip * 1.15) / Math.max(Math.abs(p.vf), 1);
    if (!hb) yaw = Math.max(-lim, Math.min(lim, yaw)); else yaw *= 1.3;
    p.yaw = yaw;
    p.h += yaw * dt;
    const fx = -Math.sin(p.h), fz = -Math.cos(p.h), rx = Math.cos(p.h), rz = -Math.sin(p.h);
    let vf = p.vx * fx + p.vz * fz, vs = p.vx * rx + p.vz * rz;
    const before = vf;
    let braking = false;
    if (up && vf > -0.5) vf += c.acc * Math.max(0, 1 - Math.pow(Math.max(vf, 0) / vmax, 2)) * dt;
    else if (up) { vf = Math.min(0, vf + c.brake * dt); braking = true; }
    if (down && vf > 0.5) { vf = Math.max(0, vf - c.brake * dt); braking = true; }
    else if (down) vf = Math.max(-9, vf - 5 * dt);
    if (!up && !down) vf -= Math.sign(vf) * Math.min(Math.abs(vf), (0.5 + Math.abs(vf) * 0.02) * dt);
    if (hb) { vf -= Math.sign(vf) * Math.min(Math.abs(vf), 4 * dt); braking = true; }
    vs -= Math.sign(vs) * Math.min(Math.abs(vs), c.grip * (hb ? 0.3 : 1) * dt);
    p.vx = fx * vf + rx * vs; p.vz = fz * vf + rz * vs;
    p.vf = vf; p.slip = Math.abs(vs); p.acc = dt > 0 ? (vf - before) / dt : 0;
    p.x += p.vx * dt; p.z += p.vz * dt;
    if (Math.abs(p.z) < GAPH) p.zone = p.x > EDGE + 1 ? 1 : 0; // which side of the city wall we are on
    collide(p, fx, fz);

    // Visuals: wheels, steering, body roll/pitch, brake lights
    const m = p.m;
    m.root.position.set(p.x, 0, p.z); m.root.rotation.y = p.h;
    m.wheels.forEach((w) => { w.spin.rotation.x -= (vf / d.WR) * dt; if (w.front) w.steer.rotation.y = p.steer; });
    m.shell.rotation.z += (Math.max(-0.05, Math.min(0.05, -yaw * vf * 0.0045)) - m.shell.rotation.z) * Math.min(1, 6 * dt);
    m.shell.rotation.x += (Math.max(-0.035, Math.min(0.035, p.acc * 0.0035)) - m.shell.rotation.x) * Math.min(1, 6 * dt);
    m.tail.emissiveIntensity = braking ? 3.2 : 0.9;

    // Gears and rpm (for the sound and the HUD)
    const sp = Math.abs(vf);
    if (c.ev) { p.gear = vf < -0.3 ? "R" : sp < 0.3 && !up ? "P" : "D"; p.rpm = sp / vmax; }
    else if (vf < -0.3) { p.gear = "R"; p.rpm = 1200 + sp * 250; }
    else if (sp < 0.3 && !up) { p.gear = "N"; p.rpm = 900; }
    else {
      const ratio = Math.min(0.999, sp / vmax), n = c.gears, g = Math.min(n, 1 + Math.floor(Math.pow(ratio, 0.8) * n));
      const lo = Math.pow((g - 1) / n, 1.25), hi = Math.pow(g / n, 1.25);
      p.gear = String(g); p.rpm = 1500 + Math.max(0, Math.min(1, (ratio - lo) / (hi - lo))) * 5600;
    }
  }

  function collide(p, fx, fz) {
    const d = p.def.d, r = d.W / 2, off = d.L / 2 - r;
    let worst = 0;
    for (const s of [1, -1]) {
      let cx = p.x + fx * off * s, cz = p.z + fz * off * s;
      const hit = (nx, nz, depth) => {
        p.x += nx * depth; p.z += nz * depth; cx += nx * depth; cz += nz * depth;
        const vn = p.vx * nx + p.vz * nz;
        if (vn < 0) { p.vx -= nx * vn * 1.3; p.vz -= nz * vn * 1.3; worst = Math.max(worst, -vn); }
      };
      for (const b of solids) {
        if (cx < b[0] - r || cx > b[2] + r || cz < b[1] - r || cz > b[3] + r) continue;
        const qx = Math.max(b[0], Math.min(cx, b[2])), qz = Math.max(b[1], Math.min(cz, b[3]));
        const dx = cx - qx, dz = cz - qz, dist = Math.hypot(dx, dz);
        if (dist < r && dist > 1e-4) hit(dx / dist, dz / dist, r - dist);
        else if (dist <= 1e-4) { // centre went inside the block: push out the shortest way
          const opts = [[cx - b[0], -1, 0], [b[2] - cx, 1, 0], [cz - b[1], 0, -1], [b[3] - cz, 0, 1]].sort((a, b2) => a[0] - b2[0]);
          hit(opts[0][1], opts[0][2], opts[0][0] + r);
        }
      }
      const lim = EDGE + 0.5 - r, gapOK = Math.abs(cz) < GAPH - r;
      if (p.zone === 1) { // airport side
        const aw = EDGE + 2.6 + r;
        if (cx < aw && !gapOK) hit(1, 0, aw - cx);
        if (cx > AP.x1 - r) hit(-1, 0, cx - (AP.x1 - r));
        if (cz > AP.zHalf - r) hit(0, -1, cz - (AP.zHalf - r));
        if (cz < -AP.zHalf + r) hit(0, 1, -AP.zHalf + r - cz);
      } else { // city side (the east wall has a gate)
        if (cx > lim && !gapOK) hit(-1, 0, cx - lim);
        if (cx < -lim) hit(1, 0, -lim - cx);
        if (cz > lim) hit(0, -1, cz - lim);
        if (cz < -lim) hit(0, 1, -lim - cz);
      }
      for (const o of traffic) {
        const dx = cx - o.x, dz = cz - o.z, dist = Math.hypot(dx, dz), rr = r + 1.9;
        if (dist < rr && dist > 1e-4) { hit(dx / dist, dz / dist, rr - dist); o.v = 0; }
      }
      for (const o of parked) {
        const dx = cx - o.x, dz = cz - o.z, dist = Math.hypot(dx, dz), rr = r + 1.9;
        if (dist < rr && dist > 1e-4) hit(dx / dist, dz / dist, rr - dist);
      }
    }
    if (worst > 2.5 && hitCool <= 0) { hitCool = 0.6; crashSound(worst); onImpact(worst); }
  }

  // ---------- Jobs ----------
  const JOBS = {
    taxi: { name: "Taxi fare", icon: "\u{1F695}", req: 0, min: 300, base: 120, rate: 1.1, speed: 11, slack: 25, color: 0xffd37a,
      desc: "Pick up a passenger and drive them across town. Fast, smooth rides earn tips.", got: "Passenger in! Take them to the marker." },
    delivery: { name: "Parcel delivery", icon: "\u{1F4E6}", req: 0, min: 400, base: 200, rate: 1.5, speed: 14, slack: 15, color: 0x5ee7ff,
      desc: "A fragile parcel on a tight clock. Every crash cuts your pay.", got: "Parcel loaded. Careful, it is fragile!" },
    race: { name: "Street race", icon: "\u{1F3C1}", req: 1, cps: 6, base: 800, rate: 2.5, speed: 21, slack: 10, color: 0xff7ad9,
      desc: "Hit every checkpoint before the clock runs out. Needs a Comfort car or better." },
    vip: { name: "VIP chauffeur", icon: "\u{1F3A9}", req: 2, min: 450, base: 1500, rate: 4, speed: 13, slack: 20, color: 0xa78bfa,
      desc: "A celebrity wants a smooth, stylish ride. One big crash and they walk. Needs a Sport car or better.", got: "Your VIP is aboard. Smooth driving only!" },
    hotlap: { name: "Hypercar hot lap", icon: "\u{1F525}", req: 4, cps: 8, base: 15000, rate: 8, speed: 36, slack: 8, color: 0xff5a3c,
      desc: "A sponsor pays a fortune for a blistering run through the city. Needs an Exotic car." },
  };
  const round10 = (n) => Math.round(n / 10) * 10;
  function makeOffer(type) {
    const J = JOBS[type], o = { type, J };
    if (J.cps) {
      let n = [Math.round(player.x / G), Math.round(player.z / G)], dir = [1, 0];
      o.cps = [{ x: n[0] * G, z: n[1] * G }]; o.dist = Math.hypot(player.x - n[0] * G, player.z - n[1] * G);
      for (let i = 1; i < J.cps; i++) {
        const opts = [dir, [-dir[1], dir[0]], [dir[1], -dir[0]]].filter((d) => Math.abs(n[0] + d[0]) <= NR && Math.abs(n[1] + d[1]) <= NR);
        dir = pick(opts);
        let steps = 1 + ((Math.random() * 3) | 0);
        while (steps-- > 0 && Math.abs(n[0] + dir[0]) <= NR && Math.abs(n[1] + dir[1]) <= NR) n = [n[0] + dir[0], n[1] + dir[1]];
        const prev = o.cps[o.cps.length - 1], pt = { x: n[0] * G, z: n[1] * G };
        if (pt.x === prev.x && pt.z === prev.z) { i--; continue; }
        o.dist += Math.abs(pt.x - prev.x) + Math.abs(pt.z - prev.z); o.cps.push(pt);
      }
    } else {
      o.A = curbSpot(player, 40, 260); o.B = curbSpot(o.A, J.min, J.min + 520);
      o.dist = Math.abs(o.A.x - o.B.x) + Math.abs(o.A.z - o.B.z);
    }
    o.pay = round10(J.base + o.dist * J.rate);
    o.time = Math.round(o.dist / J.speed + J.slack);
    return o;
  }
  const makeOffers = () => { offers = Object.keys(JOBS).map(makeOffer); };

  function accept(o) {
    job = { ...o, stage: o.cps ? "start" : "pickup", idx: 0, t: o.time, rating: 1 };
    markers.job.userData.setColor(o.J.color); arrow.material.color.set(o.J.color);
    toast(o.cps ? "Drive to the start line" : "Head to the pickup marker", 3);
    closeBoard();
  }
  const target = () => job.stage === "pickup" ? job.A : job.stage === "drive" ? job.B : job.cps[job.idx];
  function updateJob(dt) {
    markers.job.visible = arrow.visible = !!job;
    if (!job) return;
    const t = target(), dist = Math.hypot(t.x - player.x, t.z - player.z), slow = Math.abs(player.vf) < 3;
    markers.job.position.set(t.x, 0, t.z);
    arrow.position.set(player.x, player.def.d.H + 1.4, player.z);
    arrow.rotation.y = hOf(t.x - player.x, t.z - player.z);
    if (job.stage === "drive" || job.stage === "race") {
      job.t -= dt;
      if (job.t <= 0) return fail("Out of time! The job was cancelled.");
    }
    if (job.stage === "pickup" && dist < 7 && slow) { job.stage = "drive"; ding(); toast(job.J.got, 3); }
    else if (job.stage === "drive" && dist < 7 && slow) complete();
    else if (job.stage === "start" && dist < 11) { job.stage = "race"; job.idx = 1; ding(); toast("GO! GO! GO!", 2); }
    else if (job.stage === "race" && dist < 11) {
      job.idx++; ding();
      if (job.idx >= job.cps.length) complete();
      else toast(`Checkpoint ${job.idx - 1} / ${job.cps.length - 1}`, 1.5);
    }
  }
  function complete() {
    const left = Math.max(0, job.t) / job.time;
    const bonus = job.cps ? 1 + 0.3 * left : job.type === "taxi" ? 1 + 0.4 * left : 1 + 0.15 * left;
    const pay = Math.round(job.pay * job.rating * bonus);
    save.money += pay; save.jobs++; save.earned += pay; persist();
    toast(`${job.J.icon} Job done! +${money(pay)}${job.rating < 1 ? ` (damage cut ${Math.round((1 - job.rating) * 100)}%)` : ""}`, 4.5);
    cash();
    job = null; makeOffers();
  }
  function fail(msg) { toast(msg, 4); job = null; makeOffers(); }
  function onImpact(v) {
    if (!job || job.stage === "pickup" || job.stage === "start") return;
    if (job.type === "vip" && v > 6) return fail("That crash scared your VIP away. No pay!");
    const cut = { taxi: 0.08, delivery: 0.15, vip: 0.12 }[job.type] || 0;
    if (!cut) return;
    job.rating = Math.max(0.2, job.rating - cut);
    toast(`Crash! Pay now ${Math.round(job.rating * 100)}%`, 2);
  }

  function openBoard() {
    state = "board"; engineUpdate();
    jobsEl.replaceChildren();
    const h = document.createElement("h4"); h.textContent = "Job board";
    const sub = document.createElement("p");
    sub.textContent = `Bank ${money(save.money)} · Your car: ${player.def.name} (${player.def.cls}) · Jobs done: ${save.jobs}`;
    jobsEl.append(h, sub);
    if (job) {
      const row = document.createElement("div"); row.className = "cr-job";
      row.innerHTML = `<div><strong>${job.J.icon} Current: ${job.J.name}</strong><small>Pay up to ${money(job.pay)}</small></div>`;
      const b = document.createElement("button"); b.type = "button"; b.className = "btn btn-ghost"; b.textContent = "Cancel job";
      b.addEventListener("click", () => { job = null; makeOffers(); closeBoard(); });
      row.appendChild(b); jobsEl.appendChild(row);
    }
    offers.forEach((o) => {
      const row = document.createElement("div"); row.className = "cr-job";
      const locked = carIdx() < o.J.req;
      row.innerHTML = `<div><strong>${o.J.icon} ${o.J.name} <span class="pay">${money(o.pay)}</span></strong>` +
        `<small>${o.J.desc}</small><small>${(o.dist / 1000).toFixed(1)} km · ${o.time} s${locked ? ` · Needs ${CLASSES[o.J.req]}+` : ""}</small></div>`;
      const b = document.createElement("button"); b.type = "button"; b.className = "btn btn-primary";
      b.textContent = locked ? "Locked" : "Accept"; b.disabled = locked || !!job;
      b.addEventListener("click", () => accept(o));
      row.appendChild(b); jobsEl.appendChild(row);
    });
    const close = document.createElement("button"); close.type = "button"; close.className = "btn btn-ghost"; close.textContent = "Close (J)";
    close.style.width = "100%"; close.addEventListener("click", closeBoard);
    jobsEl.appendChild(close);
    jobsEl.hidden = false;
  }
  function closeBoard() { jobsEl.hidden = true; if (state === "board") { state = "drive"; clock.getDelta(); loopStart(); } }

  // ---------- Sound ----------
  let ac = null, snd = {};
  function audioInit() {
    if (ac) { if (ac.state === "suspended") ac.resume(); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const master = ac.createGain(); master.gain.value = 0.5; master.connect(ac.destination);
    const o1 = ac.createOscillator(), o2 = ac.createOscillator(), o3 = ac.createOscillator();
    o1.type = "sawtooth"; o2.type = "square"; o3.type = "sine";
    const filt = ac.createBiquadFilter(); filt.type = "lowpass"; filt.Q.value = 2;
    const g = ac.createGain(), g3 = ac.createGain(); g.gain.value = g3.gain.value = 0;
    o1.connect(filt); o2.connect(filt); filt.connect(g); g.connect(master); o3.connect(g3); g3.connect(master);
    const buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    const ns = ac.createBufferSource(); ns.buffer = buf; ns.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1500; bp.Q.value = 1.5;
    const gn = ac.createGain(); gn.gain.value = 0;
    ns.connect(bp); bp.connect(gn); gn.connect(master);
    [o1, o2, o3, ns].forEach((o) => o.start());
    snd = { master, o1, o2, o3, filt, g, g3, gn, buf };
  }
  function engineUpdate() {
    if (!ac || !snd.g) return;
    const on = (state === "drive" && player) || (state === "fly" && plane), now = ac.currentTime, set = (p, v) => p.setTargetAtTime(v, now, 0.05);
    if (!on) { set(snd.g.gain, 0); set(snd.g3.gain, 0); set(snd.gn.gain, 0); return; }
    if (state === "fly") {
      const t = plane.thr, jet = plane.def.kind !== "prop" && plane.def.kind !== "twin";
      set(snd.o1.frequency, (jet ? 55 : 42) + t * (jet ? 40 : 70) + plane.v * 0.04); set(snd.o2.frequency, (jet ? 28 : 21) + t * 30);
      set(snd.filt.frequency, jet ? 500 + t * 900 : 320 + t * 700); set(snd.g.gain, jet ? 0.03 + t * 0.03 : 0.05 + t * 0.06); set(snd.g3.gain, 0);
      set(snd.gn.gain, jet ? 0.03 + t * 0.14 : 0.01 + t * 0.03);
      return;
    }
    const p = player, thr = keys.KeyW || keys.ArrowUp ? 1 : 0;
    if (p.def.ev) {
      set(snd.g.gain, 0); set(snd.o3.frequency, 160 + p.rpm * 1100); set(snd.g3.gain, 0.015 + p.rpm * 0.035);
    } else {
      const f = p.rpm / 30;
      set(snd.o1.frequency, f); set(snd.o2.frequency, f / 2); set(snd.filt.frequency, 250 + p.rpm * 0.3 + thr * 500);
      set(snd.g.gain, 0.045 + thr * 0.05); set(snd.g3.gain, 0);
    }
    set(snd.gn.gain, p.slip > 3.5 ? Math.min(0.16, (p.slip - 3.5) * 0.03) : 0);
  }
  function blip(freq, dur, type, vol, delay) {
    if (!ac) return;
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + (delay || 0);
    o.type = type || "sine"; o.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(snd.master); o.start(t); o.stop(t + dur);
  }
  const ding = () => { blip(880, 0.25); blip(1320, 0.4, "sine", 0.2, 0.12); };
  const cash = () => { [1047, 1319, 1568, 2093].forEach((f, i) => blip(f, 0.35, "triangle", 0.18, i * 0.08)); };
  const horn = () => { blip(392, 0.45, "square", 0.08); blip(494, 0.45, "square", 0.08); };
  function crashSound(v) {
    if (!ac) return;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
    s.buffer = snd.buf; f.type = "lowpass"; f.frequency.value = 700;
    g.gain.setValueAtTime(Math.min(0.6, v * 0.05), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    s.connect(f); f.connect(g); g.connect(snd.master); s.start(t); s.stop(t + 0.4);
  }

  // ---------- Camera, HUD, minimap ----------
  function updateCamera(dt) {
    const p = player, d = p.def.d, fx = -Math.sin(p.h), fz = -Math.cos(p.h);
    if (camMode === "chase") {
      camH += wrapA(p.h - camH) * Math.min(1, 4.5 * dt);
      const cx = -Math.sin(camH), cz = -Math.cos(camH), dist = d.L / 2 + 4.4 + Math.min(Math.abs(p.vf) * 0.03, 2.2);
      camera.position.set(p.x - cx * dist, 1.5 + d.H * 0.55, p.z - cz * dist);
      camera.lookAt(p.x + fx * 3, 0.8 + d.H * 0.35, p.z + fz * 3);
    } else {
      const back = -(d.cab[0] + 0.6);
      camera.position.set(p.x + fx * back, d.H - 0.2, p.z + fz * back);
      camera.lookAt(p.x + fx * 30, d.H - 0.6, p.z + fz * 30);
    }
    camera.fov = 60 + Math.min(16, Math.abs(p.vf) * 0.16);
    camera.updateProjectionMatrix();
  }
  function toast(msg, sec) { toastEl.textContent = msg; toastEl.classList.add("on"); toastT = sec || 2.5; }
  const nearDealer = () => Math.hypot(player.x - DEALER.x, player.z - DEALER.z) < 8;
  const nearHangar = () => Math.hypot(player.x - AP.hangar.x, player.z - AP.hangar.z) < 9;
  function hud() {
    moneyEl.textContent = money(save.money);
    if (plane) {
      kmhEl.textContent = Math.round(plane.v * 3.6);
      gearEl.textContent = "ALT " + Math.round(plane.y) + " m";
      const air = plane.y > 0.3;
      jobEl.innerHTML = `\u2708 <b>${plane.def.name}</b> · throttle <strong>${Math.round(plane.thr * 100)}%</strong>`;
      hintEl.textContent = !air && plane.v < 6 ? "Press E to park the plane" : !air && plane.v < plane.def.vr ? "Takeoff speed: " + Math.round(plane.def.vr * 3.6) + " km/h, then pull up (\u2193 arrow)" : "";
      hintEl.classList.toggle("on", !!hintEl.textContent);
      return;
    }
    kmhEl.textContent = Math.round(Math.abs(player.vf) * 3.6);
    gearEl.textContent = player.gear;
    if (job) {
      const t = target(), dist = Math.round(Math.hypot(t.x - player.x, t.z - player.z));
      const what = job.stage === "pickup" ? (job.type === "delivery" ? "Collect the parcel" : "Pick up") : job.stage === "drive" ? "Drop off" : job.stage === "start" ? "Go to the start" : `Checkpoint ${job.idx} / ${job.cps.length - 1}`;
      const timed = job.stage === "drive" || job.stage === "race";
      jobEl.innerHTML = `${job.J.icon} <b>${what}</b> · ${dist} m${timed ? ` · <strong>${Math.ceil(job.t)} s</strong>` : ""}${job.rating < 1 ? ` · pay ${Math.round(job.rating * 100)}%` : ""}`;
    } else jobEl.innerHTML = "Press <b>J</b> for jobs · gold beam = Dream Motors · blue beam = Skyport hangar";
    const slow = Math.abs(player.vf) < 5, nd = nearDealer() && slow, nh = nearHangar() && slow;
    hintEl.textContent = nd ? "Press E to enter Dream Motors" : nh ? "Press E to enter the Skyport hangar" : "";
    hintEl.classList.toggle("on", nd || nh);
  }
  function drawMap() {
    const c = mapCtx, W = mapCanvas.width, p = plane || player, S = plane ? (plane.def.top > 800 ? 0.016 : 0.04) : 0.26;
    c.clearRect(0, 0, W, W);
    c.fillStyle = "rgba(10,12,24,0.85)"; c.fillRect(0, 0, W, W);
    c.save();
    c.translate(W / 2, W / 2); c.rotate(p.h); c.scale(S, S); c.translate(-p.x, -p.z);
    c.strokeStyle = "#5d6472"; c.lineWidth = Math.max(14, 1.6 / S);
    for (let r = -NR; r <= NR; r++) {
      c.beginPath(); c.moveTo(r * G, -EDGE); c.lineTo(r * G, EDGE); c.moveTo(-EDGE, r * G); c.lineTo(EDGE, r * G); c.stroke();
    }
    c.beginPath(); c.moveTo(EDGE, 0); c.lineTo(AP.apron[0] + 30, 0); c.stroke();
    c.fillStyle = "#4a5160"; c.fillRect(AP.apron[0], AP.apron[1], AP.apron[2] - AP.apron[0], AP.apron[3] - AP.apron[1]);
    c.strokeStyle = "#7d8696"; c.lineWidth = Math.max(AP.run.w, 2.2 / S); // runway and taxiway
    c.beginPath(); c.moveTo(AP.run.x, AP.run.z0); c.lineTo(AP.run.x, AP.run.z1); c.moveTo(AP.apron[2], 0); c.lineTo(AP.run.x, 0); c.stroke();
    c.restore();
    const toMap = (x, z) => {
      const dx = (x - p.x) * S, dz = (z - p.z) * S, ch = Math.cos(p.h), sh = Math.sin(p.h);
      let X = dx * ch - dz * sh, Y = dx * sh + dz * ch;
      const l = Math.hypot(X, Y), lim = W / 2 - 8;
      if (l > lim) { X *= lim / l; Y *= lim / l; }
      return [W / 2 + X, W / 2 + Y];
    };
    const dot = (x, z, col, r) => { const [X, Y] = toMap(x, z); c.fillStyle = col; c.beginPath(); c.arc(X, Y, r, 0, 7); c.fill(); };
    dot(DEALER.x, DEALER.z, "#ffd37a", 5);
    dot(AP.hangar.x, AP.hangar.z, "#7ad7ff", 5);
    if (job && !plane) {
      if (job.cps) for (let i = job.idx + 1; i < job.cps.length; i++) dot(job.cps[i].x, job.cps[i].z, "rgba(255,255,255,0.35)", 3);
      const t = target(); dot(t.x, t.z, "#" + job.J.color.toString(16).padStart(6, "0"), 6);
    }
    c.fillStyle = "#fff"; c.beginPath(); c.moveTo(W / 2, W / 2 - 7); c.lineTo(W / 2 + 5, W / 2 + 6); c.lineTo(W / 2 - 5, W / 2 + 6); c.fill();
  }
  function resetCar() {
    const p = player;
    if (p.x > EDGE + 3) { p.x = 380; p.z = LANE; p.h = hOf(-1, 0); p.vx = p.vz = p.vf = 0; p.zone = 1; camH = p.h; return; }
    const nx = Math.round(p.x / G) * G, nz = Math.round(p.z / G) * G;
    const onVert = Math.abs(p.x - nx) < Math.abs(p.z - nz);
    const fx = -Math.sin(p.h), fz = -Math.cos(p.h);
    const d = onVert ? [0, fz >= 0 ? 1 : -1] : [fx >= 0 ? 1 : -1, 0], [rx, rz] = right(d[0], d[1]);
    if (onVert) { p.x = nx + rx * LANE; p.z = Math.max(-EDGE + 5, Math.min(EDGE - 5, p.z)); } else { p.z = nz + rz * LANE; p.x = Math.max(-EDGE + 5, Math.min(EDGE - 5, p.x)); }
    p.h = hOf(d[0], d[1]); p.vx = p.vz = p.vf = 0; camH = p.h;
  }

  // ---------- Showroom UI (cars at Dream Motors, planes in the Skyport hangar) ----------
  const C = () => window.CareerCars.CATALOG, PAINTS = () => window.CareerCars.PAINTS;
  let sIdx = 0, sPaint = 4, sMode = "car";
  const LIST = () => (sMode === "plane" ? window.CareerPlanes.CATALOG : C());
  const OWN = () => (sMode === "plane" ? save.planes : save.owned);
  function zeroTo100(car) {
    let v = 0, t = 0; const vmax = car.top / 3.6;
    while (v < 27.78 && t < 30) { v += car.acc * Math.max(0, 1 - (v / vmax) ** 2) * 0.01; t += 0.01; }
    return t.toFixed(1);
  }
  const planeTo100 = (d) => { const vmax = d.top / 3.6; return Math.max(0.1, (-vmax / d.acc) * Math.log(Math.max(0.01, 1 - 27.78 / vmax))).toFixed(1); };
  function openShowroom(mode) {
    if (!init()) return;
    if (plane) endFlight();
    sMode = mode === "plane" ? "plane" : "car";
    state = "show"; engineUpdate();
    overlay.hidden = jobsEl.hidden = speedo.hidden = true; hintEl.classList.remove("on");
    sIdx = Math.max(0, LIST().findIndex((c) => c.id === (sMode === "plane" ? save.plane : save.car)));
    turntable.rotation.y = 2.4; // start on a front three-quarter view
    renderShow(); showEl.hidden = false;
    clock.getDelta(); loopStart();
  }
  function renderShow() {
    const isP = sMode === "plane", item = LIST()[sIdx], own = OWN()[item.id], pi = own ? own.paint : sPaint, current = (isP ? save.plane : save.car) === item.id;
    if (showCar) turntable.remove(showCar.root);
    showCar = isP ? window.CareerPlanes.build(item, PAINTS()[pi].c) : window.CareerCars.build(item, PAINTS()[pi].c, false);
    showCar.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    if (isP) showCar.root.scale.setScalar(6.6 / Math.max(item.span, item.len));
    showCar.root.position.y = 0.12; turntable.add(showCar.root);
    const bar = (label, v, max, txt) => `<div class="cr-stat">${label}<i style="--v:${Math.min(100, (v / max) * 100)}%"></i><span>${txt}</span></div>`;
    const short = Math.max(0, item.price - save.money);
    const stats = isP
      ? bar("Top speed", item.top, 2300, item.top.toLocaleString("en-US") + " km/h") + bar("0-100", 14 - planeTo100(item), 12, planeTo100(item) + " s") +
        bar("Agility", item.turn, 1.2, item.turn.toFixed(2)) + bar("Takeoff", item.vr, 90, Math.round(item.vr * 3.6) + " km/h")
      : bar("Top speed", item.top, 420, item.top + " km/h") + bar("0-100", 13 - zeroTo100(item), 11, zeroTo100(item) + " s") +
        bar("Handling", item.grip, 14, (item.grip / 9.81).toFixed(2) + " g") + bar("Braking", item.brake, 14, item.ev ? "EV" : item.gears + "-spd");
    showEl.innerHTML =
      `<div class="cr-show-top"><div><span class="cls">${isP ? "\u2708 " : ""}${item.cls.toUpperCase()} · ${sIdx + 1} / ${LIST().length}</span><h3>${item.name}</h3><p>${item.desc}</p>` +
      `<p class="bank">Bank ${money(save.money)}</p></div><div class="cr-stats">${stats}</div></div>` +
      `<div class="cr-show-bot"><button class="btn btn-ghost" data-s="prev" type="button">&larr;</button>` +
      `<div class="cr-paints">${PAINTS().map((p, i) => `<button type="button" data-paint="${i}" title="${p.name}" class="${i === pi ? "on" : ""}" style="--c:#${p.c.toString(16).padStart(6, "0")}"></button>`).join("")}</div>` +
      `<span class="cr-price">${own ? "Owned" : item.price ? money(item.price) : "Free"}</span>` +
      (own ? (isP ? `<button class="btn btn-primary" data-s="fly" type="button">Fly this plane</button>`
          : `<button class="btn btn-primary" data-s="drive" type="button" ${current ? "disabled" : ""}>${current ? "Driving now" : "Drive this car"}</button>`)
        : `<button class="btn btn-primary" data-s="buy" type="button" ${short ? "disabled" : ""}>${short ? `Need ${money(short)} more` : "Buy"}</button>`) +
      `<button class="btn btn-ghost" data-s="next" type="button">&rarr;</button><button class="btn btn-ghost" data-s="back" type="button">${isP ? "Back to the airport" : "Back to the city"}</button></div>`;
    showEl.querySelectorAll("[data-paint]").forEach((b) => b.addEventListener("click", () => {
      const i = +b.dataset.paint;
      if (own) { own.paint = i; persist(); if (!isP && current && player) setCar(item.id); } else sPaint = i;
      renderShow();
    }));
    showEl.querySelectorAll("[data-s]").forEach((b) => b.addEventListener("click", () => {
      const a = b.dataset.s;
      if (a === "prev" || a === "next") { sIdx = (sIdx + (a === "next" ? 1 : LIST().length - 1)) % LIST().length; renderShow(); }
      else if (a === "buy" && save.money >= item.price) {
        save.money -= item.price; OWN()[item.id] = { paint: pi }; persist(); cash();
        if (isP) { save.plane = item.id; persist(); renderShow(); } else useCar(item.id);
      } else if (a === "drive") useCar(item.id);
      else if (a === "fly") flyFromShowroom(item.id);
      else if (a === "back") leaveShowroom();
    }));
  }
  function useCar(id) {
    if (player) setCar(id); else { save.car = id; persist(); }
    if (job && carIdx() < job.J.req) { job = null; makeOffers(); }
    renderShow();
  }
  function flyFromShowroom(id) {
    showEl.hidden = true;
    if (!started) { started = true; setCar(save.car); makeOffers(); }
    audioInit(); speedo.hidden = false;
    for (const k in keys) keys[k] = false;
    startFlight(id);
    clock.getDelta(); loopStart();
  }
  function leaveShowroom() {
    showEl.hidden = true;
    if (started) { speedo.hidden = false; state = "drive"; toast(`Enjoy your ${player.def.name}!`, 2.5); clock.getDelta(); loopStart(); }
    else intro();
  }

  // ---------- Flying ----------
  const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
  let plane = null, pitchSm = 0;
  function setFlightView(on) {
    scene.fog.density = on ? 0.0005 : 0.0011;
    camera.near = on ? 1 : 0.2; camera.far = on ? 16000 : 3200; camera.updateProjectionMatrix();
    sky.scale.setScalar(on ? 7 : 1); sky.material.uniforms.flying.value = on ? 1 : 0;
  }
  function placeOnRunway() {
    const p = plane;
    p.x = AP.spawn.x; p.z = AP.spawn.z; p.y = 0; p.h = 0; p.pitch = p.roll = 0; p.v = 0; p.thr = 0; camH = 0; pitchSm = 0;
  }
  function startFlight(id) {
    const def = window.CareerPlanes.CATALOG.find((d) => d.id === id) || window.CareerPlanes.CATALOG[0], own = save.planes[def.id];
    if (!own) return;
    if (plane) scene.remove(plane.m.root);
    const m = window.CareerPlanes.build(def, PAINTS()[own.paint || 0].c);
    m.root.rotation.order = "YXZ"; scene.add(m.root);
    plane = { def, m, x: 0, y: 0, z: 0, h: 0, pitch: 0, roll: 0, v: 0, thr: 0 };
    placeOnRunway(); updatePlaneModel(0);
    save.plane = def.id; persist();
    markers.job.visible = arrow.visible = false;
    setFlightView(true);
    showEl.hidden = jobsEl.hidden = true; overlay.hidden = true; speedo.hidden = false;
    state = "fly"; camH = 0;
    toast(`${def.name} on the runway. Hold W for throttle, then pull up (\u2193 arrow) at ${Math.round(def.vr * 3.6)} km/h`, 6);
  }
  function endFlight() {
    if (!plane) return;
    scene.remove(plane.m.root); plane = null;
    setFlightView(false);
    if (player.zone !== 1) { // bring the car to the airport so you can drive home
      Object.assign(player, { x: AP.hangar.x + 14, z: AP.hangar.z - 12, h: hOf(-1, 0), vx: 0, vz: 0, vf: 0, zone: 1 });
    }
    camH = player.h;
  }
  function parkPlane() {
    if (!plane) return;
    if (plane.y > 0.3 || plane.v > 6) { toast("Land and come to a stop first", 2); return; }
    const name = plane.def.name;
    endFlight();
    state = "drive"; clock.getDelta();
    toast(`${name} parked in the hangar. Back in your car!`, 3.5);
  }
  function crashPlane(msg) {
    toast(msg, 3.5); crashSound(14);
    placeOnRunway();
  }
  function updatePlaneModel(dt) {
    const p = plane;
    p.m.root.position.set(p.x, p.y + 0.03, p.z);
    p.m.root.rotation.set(p.pitch, p.h, p.roll);
    p.m.update(p.thr, dt, p.y > 4);
  }
  function flight(dt) {
    const p = plane, d = p.def, vmax = d.top / 3.6;
    const gas = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
    const turn = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
    const pit = (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0);
    p.thr = clampN(p.thr + gas * 0.7 * dt, 0, 1);
    const air = p.y > 0.05;
    const tgt = air ? Math.max(p.thr * vmax, d.vr * 0.8) : p.thr * vmax;
    p.v += (d.acc * (tgt - p.v) / vmax) * dt;
    if (!air) p.v -= (keys.Space ? 16 : 1.2) * dt; else if (keys.Space) p.v -= 6 * dt;
    p.v -= Math.sin(p.pitch) * 9 * dt; // climbing costs speed, diving gains it
    p.v = clampN(p.v, 0, vmax * 1.12);

    const stall = air && p.v < d.vr * 0.7;
    if (pit) p.pitch += pit * 0.75 * dt; else if (air) p.pitch -= p.pitch * Math.min(1, 1.2 * dt);
    if (stall) p.pitch -= 0.9 * dt;
    p.pitch = clampN(p.pitch, -0.7, 0.7);
    if (!air) p.pitch = p.v >= d.vr * 0.9 ? Math.max(0, p.pitch) : 0;
    let vy = Math.sin(p.pitch) * p.v;
    if (stall) vy -= (d.vr * 0.7 - p.v) * 0.8;
    if (p.y > 1800 && vy > 0) vy = 0;
    p.y += vy * dt;
    if (p.y <= 0) {
      if (air && vy < -16) return crashPlane("Crash landing! A new plane is waiting on the runway.");
      if (air && vy < -7) toast("Hard landing!", 1.5);
      p.y = 0; if (p.pitch < 0) p.pitch = 0;
    }

    const ctl = clampN(p.v / (air ? d.vr : 12), 0, 1);
    const rate = turn * d.turn * (air ? 0.6 / (1 + p.v * 0.0012) : 0.8) * ctl;
    p.h += rate * dt;
    p.roll += ((air ? turn * 0.8 * ctl : 0) - p.roll) * Math.min(1, 4 * dt);
    const hv = Math.cos(p.pitch) * p.v;
    p.x += -Math.sin(p.h) * hv * dt; p.z += -Math.cos(p.h) * hv * dt;

    // keep inside the flight zone
    const cx = AP.run.x - p.x, cz = -p.z, far = Math.hypot(cx, cz);
    if (far > AP.fly && air) {
      p.h += clampN(wrapA(hOf(cx, cz) - p.h), -1.0 * dt, 1.0 * dt);
      if (hitCool <= 0) { hitCool = 3; toast("Leaving the flight zone \u2014 turning back", 2); }
    }
    // buildings, hangar and tower
    const reach = d.span * 0.3 + 2;
    for (const t of towers) {
      if (Math.abs(p.x - t[0]) < t[2] / 2 + reach && Math.abs(p.z - t[1]) < t[3] / 2 + reach && p.y < t[4] + 1.5) return crashPlane("You hit a building! A new plane is waiting on the runway.");
    }
    updatePlaneModel(dt);
  }
  function flightCamera(dt) {
    const p = plane, d = p.def;
    camH += wrapA(p.h - camH) * Math.min(1, 2.8 * dt);
    pitchSm += (p.pitch - pitchSm) * Math.min(1, 3 * dt);
    const cx = -Math.sin(camH), cz = -Math.cos(camH), dist = d.len * 1.1 + 9, up = d.span * 0.15 + 3;
    camera.position.set(p.x - cx * dist, Math.max(2, p.y + up - Math.sin(pitchSm) * dist * 0.55), p.z - cz * dist);
    camera.lookAt(p.x + cx * 14, p.y + 1.5 + Math.sin(pitchSm) * 10, p.z + cz * 14);
    camera.fov = 62 + Math.min(22, p.v * 0.045);
    camera.updateProjectionMatrix();
  }

  // ---------- Input, loop, menu API ----------
  function onKey(e) {
    if (state === "fly") {
      keys[e.code] = true;
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
      if (e.repeat) return;
      if (e.code === "KeyE") parkPlane();
      else if (e.code === "KeyR") crashPlane("Plane reset to the runway");
      else if (e.code === "Escape") pause();
    } else if (state === "drive") {
      keys[e.code] = true;
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
      if (e.repeat) return;
      if (e.code === "KeyE" && nearDealer()) openShowroom("car");
      else if (e.code === "KeyE" && nearHangar()) openShowroom("plane");
      else if (e.code === "KeyJ") openBoard();
      else if (e.code === "KeyC") camMode = camMode === "chase" ? "hood" : "chase";
      else if (e.code === "KeyR") resetCar();
      else if (e.code === "KeyH") horn();
      else if (e.code === "Escape") pause();
    } else if (state === "board" && (e.code === "KeyJ" || e.code === "Escape")) closeBoard();
    else if (state === "show" && e.code === "Escape") leaveShowroom();
  }
  const HELP = "<b>W / S</b> gas &amp; brake · <b>A / D</b> steer · <b>Space</b> handbrake · <b>J</b> job board · <b>E</b> enter Dream Motors (gold beam) or the Skyport hangar (blue beam, through the east gate) · <b>C</b> camera · <b>R</b> reset car · <b>H</b> horn · <b>Esc</b> pause";
  function intro() {
    state = "idle"; engineUpdate();
    showEl.hidden = jobsEl.hidden = true; speedo.hidden = true; hintEl.classList.remove("on");
    show(started ? "Paused" : "Car Career",
      `Start in a little hatchback with ${money(save.money)} in the bank. Take taxi fares, parcel deliveries, street races and VIP jobs to earn cash, then buy any of 8 cars at Dream Motors, from a family sedan to a 410 km/h hypercar. Drive out of the east gate to Skyport airport and buy one of 5 planes, from a 230 km/h trainer to a 2,200 km/h rocket-plane.<br><br>${HELP}<br><b>Flying:</b> <b>W / S</b> throttle · <b>A / D</b> turn · <b>&uarr; / &darr;</b> nose down / up · <b>Space</b> brake · <b>E</b> park after landing · <b>R</b> back to the runway<br><small>Progress saves to your account in this browser. Desktop keyboard needed.</small>`,
      started ? "Resume" : "Start driving");
  }
  function pause() { intro(); }
  function loopStart() { if (!raf) raf = requestAnimationFrame(loop); }
  function loop() {
    raf = 0;
    if (state !== "drive" && state !== "show" && state !== "fly") return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!(dt > 0)) return; // no time passed (or a bad clock value): skip this frame
    if (state === "show") {
      turntable.rotation.y += dt * 0.25;
      if (showCar.update) showCar.update(0.25, dt, false);
      const item = LIST()[sIdx], dist = sMode === "plane" ? 11.5 : 4.4 + item.d.L * 0.5;
      showCam.position.set(dist * 0.78, sMode === "plane" ? 3.2 : 1.7, dist * 0.78); showCam.lookAt(0, sMode === "plane" ? 1.1 : 0.45, 0);
      renderer.render(showScene, showCam);
      return;
    }
    hitCool -= dt;
    if (plane) { flight(dt); if (plane) flightCamera(dt); updateTraffic(dt); } else { physics(dt); updateTraffic(dt); updateJob(dt); updateCamera(dt); }
    const f = plane || player;
    sun.position.set(f.x + SUN_DIR.x * 200, SUN_DIR.y * 200, f.z + SUN_DIR.z * 200);
    sun.target.position.set(f.x, 0, f.z);
    sky.position.copy(camera.position);
    const el = clock.elapsedTime;
    [markers.dealer, markers.hangar, markers.job].forEach((m) => { const g = m.userData.gem; g.rotation.y += dt * 1.5; g.position.y = 4 + Math.sin(el * 2) * 0.4; });
    hudT -= dt; if (hudT <= 0) { hudT = 0.1; hud(); drawMap(); }
    toastT -= dt; if (toastT <= 0) toastEl.classList.remove("on");
    engineUpdate();
    renderer.render(scene, camera);
  }

  startBtn.addEventListener("click", () => {
    if (!init()) return;
    audioInit();
    if (!started) { started = true; setCar(save.car); makeOffers(); toast("Press J to open the job board", 4); }
    overlay.hidden = true; speedo.hidden = false;
    for (const k in keys) keys[k] = false;
    state = plane ? "fly" : "drive"; clock.getDelta(); loopStart();
  });
  showBtn.addEventListener("click", () => { if (init()) { audioInit(); openShowroom("car"); } });
  $("cr-hangar-btn").addEventListener("click", () => { if (init()) { audioInit(); openShowroom("plane"); } });
  backBtn.addEventListener("click", () => { if (window.GameMenu) window.GameMenu.show(); });

  // ---------- Codes ----------
  const CODES = { YENOM: 1000000 };
  const codeToggle = $("cr-code-toggle"), codeForm = $("cr-code"), codeInput = $("cr-code-input"), codeMsg = $("cr-code-msg");
  codeToggle.addEventListener("click", () => {
    codeForm.hidden = !codeForm.hidden;
    codeMsg.textContent = ""; codeMsg.className = "cr-code-msg";
    if (!codeForm.hidden) codeInput.focus();
  });
  codeInput.addEventListener("keydown", (e) => e.stopPropagation()); // typing must not drive the car or trigger other game keys
  codeForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const code = codeInput.value.trim().toUpperCase(), pay = CODES[code];
    if (pay) {
      save.money += pay; persist();
      moneyEl.textContent = money(save.money);
      codeMsg.textContent = `Code accepted! +${money(pay)} · Bank ${money(save.money)}`;
      codeMsg.className = "cr-code-msg ok";
      codeInput.value = "";
    } else {
      codeMsg.textContent = code ? "That code doesn't work." : "Type a code first.";
      codeMsg.className = "cr-code-msg bad";
    }
  });
  speedo.hidden = true;

  window.Career = { open: intro, close: intro };
})();
