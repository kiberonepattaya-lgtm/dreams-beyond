// ===== Car racing — 1 player vs bots, or 2-player split screen (Three.js r128) =====
(function () {
  const wrap = document.getElementById("race-wrap");
  if (!wrap) return;
  const K = (k) => (window.Account ? window.Account.key(k) : k); // per-account storage keys

  const overlay = document.getElementById("race-overlay");
  const ovTitle = document.getElementById("race-ov-title");
  const ovText = document.getElementById("race-ov-text");
  const startBtn = document.getElementById("race-start");
  const backBtn = document.getElementById("race-back");
  const huds = [document.getElementById("race-hud-1"), document.getElementById("race-hud-2")];
  const divider = document.getElementById("race-divider");
  const countEl = document.getElementById("race-count");
  const mapCanvas = document.getElementById("race-map");
  const mapCtx = mapCanvas.getContext("2d");

  let LAPS = 3; // 1 in MONEY! mode
  const N = 240, HALF = 8;
  const CARS = [
    { color: 0xd64545, name: "Red" }, { color: 0x3f7fd6, name: "Blue" },
    { color: 0xe0b83a, name: "Ruby Bot" }, { color: 0x45b36a, name: "Moss Bot" },
  ];
  // Difficulty: bot top speed, how far ahead they look, cornering caution, steering sloppiness, catch-up help
  const DIFFS = {
    easy:   { label: "Easy",   speed: 0.72, look: 6,  curve: 1.8, noise: 0.25, help: true },
    medium: { label: "Medium", speed: 0.88, look: 8,  curve: 1.3, noise: 0.1,  help: true },
    hard:   { label: "Hard",   speed: 0.97, look: 9,  curve: 1.0, noise: 0.03, help: false },
    insane: { label: "Insane", speed: 1.06, look: 10, curve: 0.8, noise: 0,    help: false },
  };
  // Secret "GOD" mode: one rival with a top speed of 173 km/h (the HUD shows speed as m/s x 3.6)
  const GOD_V = 173 / 3.6;
  const GOD = { label: "GOD", speed: 1, look: 10, curve: 0.8, noise: 0, help: false };
  let god = false, cash = false; // cash = secret "MONEY!" mode: 1 lap vs GOD, $5000 for the lap
  // Secret "GOD?" mode: a hypercar on rails, 490 km/h top speed, 4.5 g cornering
  const LIM_V = 490 / 3.6, LIM_LAT = 32, LIM_ACC = 30, LIM_BRAKE = 50;
  let limit = false, DS = 1;
  const profs = {}; // cached speed profiles
  // Garage: lap money buys upgrades for your car (solo races only; 2 Player stays stock for fairness)
  const NO_UP = { engine: 0, accel: 0, handling: 0 };
  const UPGRADES = {
    engine:   { label: "Engine",   desc: "+2.5 m/s top speed per level" },
    accel:    { label: "Turbo",    desc: "+12% acceleration per level" },
    handling: { label: "Handling", desc: "+6% steering grip per level" },
  };
  const UP_COST = [100, 200, 350, 550, 800], UP_MAX = UP_COST.length;
  // Hyperion skin: unlocked by beating GOD?, tops out at 1000 km/h and never brakes for you
  const HY_V = 1000 / 3.6, PL_V = 50000 / 3.6; // jet plane: 50000 km/h, unlocked by driving 50 km on the Highway
  let save = { money: 0, up: { ...NO_UP }, skin: "stock", unlocked: { hyper: false, plane: false } }, raceEarned = 0;
  try {
    const s = JSON.parse(localStorage.getItem(K("raceGarage")) || "null");
    if (s && s.up) {
      const hyper = !!(s.unlocked && s.unlocked.hyper), plane = !!(s.unlocked && s.unlocked.plane);
      const skin = (s.skin === "hyper" && hyper) || (s.skin === "plane" && plane) ? s.skin : "stock";
      save = { money: +s.money || 0, up: { ...NO_UP, ...s.up }, skin, unlocked: { hyper, plane } };
    }
  } catch {}
  function persist() { try { localStorage.setItem(K("raceGarage"), JSON.stringify(save)); } catch {} }
  function earn(n) {
    save.money += n; raceEarned += n; persist();
    countEl.textContent = "+$" + n; goT = 1;
  }
  // Race maps: spline control points (x, z), sky colours [top, horizon], fog colour, ground [base, speckles]
  const MAPS = [
    { name: "Sunset Circuit", pts: [[0, -120], [90, -110], [150, -40], [130, 50], [60, 100], [-20, 70], [-70, 110], [-140, 60], [-150, -30], [-90, -100]],
      sky: [0x1b2a6a, 0xf0b890], fog: 0x7d8fd0, ground: ["#3d6b3a", ["#336033", "#487a44", "#3a6636", "#527f48"]] },
    { name: "Oval Speedway", pts: [[0, -90], [110, -80], [170, 0], [110, 80], [0, 90], [-110, 80], [-170, 0], [-110, -80]],
      sky: [0x2a5fb8, 0xffe0b0], fog: 0xe8cfa0, ground: ["#b79a62", ["#a98b55", "#c4a870", "#b09260", "#cdb27c"]] },
    { name: "Mountain Twist", pts: [[0, -90], [60, -95], [100, -55], [75, -15], [105, 25], [70, 75], [15, 70], [-15, 95], [-70, 75], [-95, 30], [-60, -5], [-100, -45], [-60, -85]],
      sky: [0x141a3a, 0x8a7fb8], fog: 0x6a6a96, ground: ["#4a5a46", ["#3f4e3c", "#56684f", "#4a5946", "#62745a"]] },
    { name: "Grand Prix", pts: [[0, -200], [120, -190], [200, -110], [210, 0], [160, 100], [60, 150], [-40, 120], [-110, 170], [-200, 120], [-230, 20], [-180, -80], [-100, -110], [-60, -170]],
      sky: [0x0e1a4a, 0xff9a70], fog: 0xc88a78, ground: ["#3d6b3a", ["#336033", "#487a44", "#3a6636", "#527f48"]] },
  ];
  let mapIdx = 0, builtMap = -1, trackGroup, domeMat;
  try { mapIdx = +localStorage.getItem("raceMap") || 0; } catch {}
  if (!MAPS[mapIdx]) mapIdx = 0;
  let level = "medium";
  try { level = localStorage.getItem("raceDiff") || "medium"; } catch {}
  if (!DIFFS[level]) level = "medium";
  let players = 1, mode = "race", state = "idle", inited = false, raf = 0;
  let renderer, scene, cams = [], P = [], T = [], R = [], racers = [], clock;
  let tCount = 0, raceTime = 0, finishOrder = [], hudT = 0, bounds, audio, goT = 0;
  const keys = {}, camPref = { 1: "third", 2: "third" };

  function show(title, text, btn, showBack = true) {
    ovTitle.textContent = title;
    ovText.innerHTML = text;
    startBtn.textContent = btn;
    backBtn.hidden = !showBack;
    overlay.hidden = false;
  }

  function beep(f, d) {
    if (!audio) return;
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = "sine"; o.frequency.value = f;
    g.gain.setValueAtTime(0.2, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + d);
    o.connect(g); g.connect(audio.destination);
    o.start(); o.stop(audio.currentTime + d);
  }

  const wrapAngle = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;

  // ---------- Scene ----------
  function init() {
    if (typeof THREE === "undefined") {
      show("3D engine not loaded", "This game needs an internet connection to load Three.js. Check your connection and reload.", "OK");
      return false;
    }
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    wrap.insertBefore(renderer.domElement, wrap.firstChild);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x6a7fc8);
    scene.fog = new THREE.FogExp2(0x7d8fd0, 0.0035);
    scene.add(new THREE.HemisphereLight(0xc4d0ff, 0x2c3a2c, 0.95));
    const sun = new THREE.DirectionalLight(0xffd9aa, 0.9);
    sun.position.set(120, 150, 70);
    scene.add(sun);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(800, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: new THREE.Color(0x1b2a6a) }, bottom: { value: new THREE.Color(0xf0b890) } },
        vertexShader: "varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "uniform vec3 top; uniform vec3 bottom; varying float h; void main(){ float t = clamp(h, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(t, 0.5)), 1.0); }",
      })
    );
    scene.add(dome);
    domeMat = dome.material;

    trackGroup = new THREE.Group();
    scene.add(trackGroup);
    buildTrack();
    builtMap = mapIdx;
    cams = [0, 1].map(() => new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 1200));
    clock = new THREE.Clock();

    window.addEventListener("resize", resize);
    document.addEventListener("keydown", (e) => {
      keys[e.code] = true;
      if (e.code === "Escape" && state === "racing" && mode === "highway") endHighway();
      if (!e.repeat && (e.code === "KeyC" || (e.code === "Slash" && players === 2))) toggleView(e.code === "KeyC" ? 1 : 2);
      if ((state === "racing" || state === "countdown") && /^(Space|Arrow.*)$/.test(e.code)) e.preventDefault();
    });
    document.addEventListener("keyup", (e) => { keys[e.code] = false; });
    resize();
    return true;
  }

  function resize() {
    if (renderer) renderer.setSize(wrap.clientWidth, wrap.clientHeight);
  }

  function buildTrack() {
    const M = MAPS[mapIdx];
    while (trackGroup.children.length) { const o = trackGroup.children[0]; trackGroup.remove(o); if (o.geometry) o.geometry.dispose(); }
    T = []; R = [];
    delete profs.limit; delete profs.god; // rival speed profiles belong to one track
    domeMat.uniforms.top.value.set(M.sky[0]); domeMat.uniforms.bottom.value.set(M.sky[1]);
    scene.background.set(M.fog); scene.fog.color.set(M.fog);
    const curve = new THREE.CatmullRomCurve3(
      M.pts
        .map(([x, z]) => new THREE.Vector3(x, 0, z)),
      true, "centripetal"
    );
    P = curve.getSpacedPoints(N).slice(0, N);
    for (let i = 0; i < N; i++) {
      const t = P[(i + 1) % N].clone().sub(P[(i + N - 1) % N]).setY(0).normalize();
      T.push(t);
      R.push(new THREE.Vector3(-t.z, 0, t.x));
    }
    bounds = { x0: Math.min(...P.map((p) => p.x)), x1: Math.max(...P.map((p) => p.x)), z0: Math.min(...P.map((p) => p.z)), z1: Math.max(...P.map((p) => p.z)) };

    // Ground
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const x = c.getContext("2d");
    x.fillStyle = M.ground[0]; x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 1500; i++) {
      x.fillStyle = M.ground[1][(Math.random() * 4) | 0];
      x.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(160, 160);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    trackGroup.add(ground);

    // Road ribbons: 4 vertices per segment so colours stay crisp
    function ribbon(a, b, y, colorFn) {
      const pos = [], col = [], idx = [];
      for (let i = 0; i < N; i++) {
        const hex = colorFn(i);
        if (hex === null) continue;
        const j = (i + 1) % N, color = new THREE.Color(hex), base = pos.length / 3;
        [[i, a], [i, b], [j, a], [j, b]].forEach(([k, o]) => {
          pos.push(P[k].x + R[k].x * o, y, P[k].z + R[k].z * o);
          col.push(color.r, color.g, color.b);
        });
        idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      trackGroup.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })));
    }
    ribbon(-HALF, HALF, 0.05, () => 0x34373f);
    ribbon(-HALF - 1.2, -HALF, 0.06, (i) => (i % 4 < 2 ? 0xc23b3b : 0xeeeeee));
    ribbon(HALF, HALF + 1.2, 0.06, (i) => (i % 4 < 2 ? 0xc23b3b : 0xeeeeee));
    ribbon(-HALF + 0.5, -HALF + 0.9, 0.07, () => 0xe8e8ee);
    ribbon(HALF - 0.9, HALF - 0.5, 0.07, () => 0xe8e8ee);
    ribbon(-0.15, 0.15, 0.07, (i) => (i % 6 < 3 ? 0xe8e8ee : null));

    // Start / finish line and gantry
    const cc = document.createElement("canvas"); cc.width = 128; cc.height = 16;
    const cx = cc.getContext("2d");
    for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { cx.fillStyle = (i + j) % 2 ? "#fff" : "#111"; cx.fillRect(i * 8, j * 8, 8, 8); }
    const gate = new THREE.Group();
    const line = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, 2.4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cc) }));
    line.rotation.x = -Math.PI / 2; line.position.y = 0.09;
    const postMat = new THREE.MeshStandardMaterial({ color: 0x444a58, roughness: 0.6 });
    const bannerMat = new THREE.MeshStandardMaterial({ color: 0xe8e8ee, emissive: 0x333344 });
    [-HALF - 1.8, HALF + 1.8].forEach((px) => { const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 6.5, 0.6), postMat); p.position.set(px, 3.25, 0); gate.add(p); });
    const banner = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2 + 4.2, 1.3, 0.4), bannerMat);
    banner.position.y = 6.4;
    gate.add(line, banner);
    gate.position.copy(P[0]);
    gate.rotation.y = Math.atan2(-T[0].x, -T[0].z);
    trackGroup.add(gate);

    // Trees away from the road
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 1 });
    const leafMat = [0x2a6b3a, 0x357a44, 0x24593a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
    const trunkGeo = new THREE.CylinderGeometry(0.25, 0.4, 3, 7), coneA = new THREE.ConeGeometry(2.4, 3.6, 8), coneB = new THREE.ConeGeometry(1.8, 3, 8);
    let placed = 0;
    for (let tries = 0; tries < 900 && placed < 220; tries++) {
      const tx = (Math.random() * 2 - 1) * 330, tz = (Math.random() * 2 - 1) * 330;
      let near = Infinity;
      for (let i = 0; i < N; i++) near = Math.min(near, (P[i].x - tx) ** 2 + (P[i].z - tz) ** 2);
      if (near < 18 * 18) continue;
      const s = 0.8 + Math.random() * 0.8, m = leafMat[(Math.random() * 3) | 0];
      const t = new THREE.Mesh(trunkGeo, trunkMat); t.position.set(tx, 1.5 * s, tz); t.scale.setScalar(s);
      const a = new THREE.Mesh(coneA, m); a.position.set(tx, 4.2 * s, tz); a.scale.setScalar(s);
      const b = new THREE.Mesh(coneB, m); b.position.set(tx, 6.4 * s, tz); b.scale.setScalar(s);
      trackGroup.add(t, a, b);
      placed++;
    }
  }

  // The Hyperion: low, wide, black chrome with neon strips, a big wing and underglow
  function makeHyperCar() {
    const g = new THREE.Group();
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
    const chrome = new THREE.MeshStandardMaterial({ color: 0x0e1020, roughness: 0.15, metalness: 0.95 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x0a1a2a, roughness: 0.1, metalness: 0.8, emissive: 0x062a3a });
    const neon = new THREE.MeshBasicMaterial({ color: 0x19f2ff });
    const hot = new THREE.MeshBasicMaterial({ color: 0xff2fa0 });
    add(new THREE.BoxGeometry(2.1, 0.42, 4.9), chrome, 0, 0.55, 0);
    add(new THREE.BoxGeometry(1.7, 0.28, 1.6), chrome, 0, 0.45, -2.6);
    add(new THREE.BoxGeometry(1.3, 0.38, 1.9), glass, 0, 0.95, 0.3);
    add(new THREE.BoxGeometry(0.1, 0.05, 4.6), neon, -0.5, 0.78, 0);
    add(new THREE.BoxGeometry(0.1, 0.05, 4.6), neon, 0.5, 0.78, 0);
    add(new THREE.BoxGeometry(1.6, 0.06, 0.1), neon, 0, 0.52, -3.4);
    add(new THREE.BoxGeometry(1.7, 0.08, 0.1), hot, 0, 0.7, 2.46);
    add(new THREE.BoxGeometry(2.4, 0.08, 0.8), chrome, 0, 1.3, 2.3);
    add(new THREE.BoxGeometry(2.4, 0.04, 0.06), neon, 0, 1.34, 2.68);
    [-0.8, 0.8].forEach((px) => add(new THREE.BoxGeometry(0.1, 0.55, 0.15), chrome, px, 1.02, 2.2));
    const glow = add(new THREE.BoxGeometry(2.5, 0.02, 5.2), new THREE.MeshBasicMaterial({ color: 0x19f2ff, transparent: true, opacity: 0.35 }), 0, 0.05, 0);
    glow.renderOrder = 1;
    const wheel = new THREE.CylinderGeometry(0.46, 0.46, 0.42, 16), rim = new THREE.CylinderGeometry(0.3, 0.3, 0.44, 12);
    for (const sx of [-1, 1]) for (const sz of [-1.5, 1.5]) {
      add(wheel, chrome, sx * 1.1, 0.46, sz).rotation.z = Math.PI / 2;
      add(rim, neon, sx * 1.1, 0.46, sz).rotation.z = Math.PI / 2;
    }
    return g;
  }

  // The jet: a delta-wing fighter flying a few metres above the road (Highway only)
  function makePlane() {
    const g = new THREE.Group(), body = new THREE.Group();
    body.position.y = 6;
    g.add(body);
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); body.add(m); return m; };
    const steel = new THREE.MeshStandardMaterial({ color: 0xc9d1de, roughness: 0.3, metalness: 0.85 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.4, metalness: 0.7 });
    const red = new THREE.MeshStandardMaterial({ color: 0xd64545, roughness: 0.4, metalness: 0.5 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x103048, roughness: 0.1, metalness: 0.9, emissive: 0x0a2a44 });
    const fire = new THREE.MeshBasicMaterial({ color: 0xff8a2a });
    add(new THREE.CylinderGeometry(1.1, 0.8, 9, 12), steel, 0, 0, 0).rotation.x = Math.PI / 2;
    add(new THREE.ConeGeometry(0.8, 4, 12), steel, 0, 0, -6.5).rotation.x = -Math.PI / 2;
    add(new THREE.SphereGeometry(0.8, 12, 10), glass, 0, 0.8, -1.8).scale.set(0.9, 0.7, 2.2);
    add(new THREE.BoxGeometry(6, 0.15, 3.4), steel, -4, 0, 1.6).rotation.y = 0.55;
    add(new THREE.BoxGeometry(6, 0.15, 3.4), steel, 4, 0, 1.6).rotation.y = -0.55;
    add(new THREE.BoxGeometry(4.6, 0.18, 0.5), red, -4.2, 0.06, 1.8).rotation.y = 0.55;
    add(new THREE.BoxGeometry(4.6, 0.18, 0.5), red, 4.2, 0.06, 1.8).rotation.y = -0.55;
    add(new THREE.BoxGeometry(0.15, 2.4, 1.9), steel, -1, 1.4, 3.6).rotation.z = 0.2;
    add(new THREE.BoxGeometry(0.15, 2.4, 1.9), steel, 1, 1.4, 3.6).rotation.z = -0.2;
    add(new THREE.BoxGeometry(2.6, 0.12, 1.4), steel, -1.8, 0, 4.2);
    add(new THREE.BoxGeometry(2.6, 0.12, 1.4), steel, 1.8, 0, 4.2);
    [-0.7, 0.7].forEach((x) => {
      add(new THREE.CylinderGeometry(0.5, 0.6, 1.4, 12), dark, x, 0, 4.8).rotation.x = Math.PI / 2;
      add(new THREE.ConeGeometry(0.42, 3.4, 10), fire, x, 0, 6.9).rotation.x = Math.PI / 2;
    });
    return g;
  }

  function makeCar(color, hyper, plane) {
    if (plane) return makePlane();
    if (hyper) return makeHyperCar();
    const g = new THREE.Group();
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
    const body = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.5 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x14171e, roughness: 0.3, metalness: 0.3 });
    add(new THREE.BoxGeometry(2, 0.6, 4.4), body, 0, 0.65, 0);
    add(new THREE.BoxGeometry(1.6, 0.55, 1.9), dark, 0, 1.2, 0.2);
    add(new THREE.BoxGeometry(2.1, 0.1, 0.6), body, 0, 1.3, 2.0);
    add(new THREE.BoxGeometry(0.12, 0.35, 0.12), dark, -0.7, 1.12, 2.0);
    add(new THREE.BoxGeometry(0.12, 0.35, 0.12), dark, 0.7, 1.12, 2.0);
    const wheel = new THREE.CylinderGeometry(0.42, 0.42, 0.35, 14);
    for (const sx of [-1, 1]) for (const sz of [-1.4, 1.4]) add(wheel, dark, sx * 1.05, 0.42, sz).rotation.z = Math.PI / 2;
    const lamp = new THREE.MeshBasicMaterial({ color: 0xfff2c0 });
    add(new THREE.BoxGeometry(0.4, 0.2, 0.1), lamp, -0.65, 0.75, -2.22);
    add(new THREE.BoxGeometry(0.4, 0.2, 0.1), lamp, 0.65, 0.75, -2.22);
    return g;
  }

  // ---------- Highway: a short winding track that leads onto an endless straight road ----------
  const HW_HALF = 20, HW_ZE = -560, HW_Z0 = HW_ZE - 60, HW_L = 8000, HW_C0 = HW_Z0 - HW_L / 2;
  let hwOffset = 0, hwNewPlane = false, hwMsgT = 0, hwScene = null, hw = null, hwP = [], hwTop = 0, hwKm = 0, hwBest = { dist: 0, top: 0 };
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

  // Is this spot off the tarmac? (small track: distance to the centre line; highway: sideways distance)
  function hwOff(x, z) {
    if (z > HW_ZE) {
      let best = Infinity;
      for (let i = 0; i < hwP.length; i++) { const d = (hwP[i].x - x) ** 2 + (hwP[i].z - z) ** 2; if (d < best) best = d; }
      return best > 9.2 * 9.2;
    }
    const half = z > HW_Z0 ? 8 + ((HW_ZE - z) / 60) * (HW_HALF - 8) : HW_HALF;
    return Math.abs(x) > half + 1.2;
  }

  function buildHighway() {
    hwScene = new THREE.Scene();
    hwScene.background = new THREE.Color(0xe8b896);
    hwScene.fog = new THREE.FogExp2(0xe8b896, 0.0011);
    hwScene.add(new THREE.HemisphereLight(0xcfe0ff, 0x6a5a40, 1.0));
    const sun = new THREE.DirectionalLight(0xffc890, 1.0);
    sun.position.set(-200, 120, -300);
    hwScene.add(sun);

    const sky = new THREE.Group();
    sky.add(new THREE.Mesh(
      new THREE.SphereGeometry(2500, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: new THREE.Color(0x2a5fb8) }, bottom: { value: new THREE.Color(0xffc9a0) } },
        vertexShader: "varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "uniform vec3 top; uniform vec3 bottom; varying float h; void main(){ float t = clamp(h, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(t, 0.45)), 1.0); }",
      })
    ));
    const disc = new THREE.Mesh(new THREE.SphereGeometry(120, 20, 14), new THREE.MeshBasicMaterial({ color: 0xfff1c8, fog: false }));
    disc.position.set(-900, 500, -2000);
    sky.add(disc);
    hwScene.add(sky);

    // Ground that follows the player (snapped to its texture period so it never visibly slides)
    const gc = document.createElement("canvas"); gc.width = gc.height = 128;
    const gx = gc.getContext("2d");
    gx.fillStyle = "#6b8a4a"; gx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 1600; i++) {
      gx.fillStyle = ["#5f7d42", "#768f52", "#6a8446", "#8a9a5c"][(Math.random() * 4) | 0];
      gx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
    }
    const gtex = new THREE.CanvasTexture(gc);
    gtex.wrapS = gtex.wrapT = THREE.RepeatWrapping; gtex.repeat.set(300, 300);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshStandardMaterial({ map: gtex, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    hwScene.add(ground);

    // The endless road: one long strip with a lane-marking texture, re-centred in whole texture periods
    const rc = document.createElement("canvas"); rc.width = 128; rc.height = 256;
    const rx = rc.getContext("2d");
    rx.fillStyle = "#33363e"; rx.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 1200; i++) {
      rx.fillStyle = Math.random() < 0.5 ? "#3b3e47" : "#2c2f36";
      rx.fillRect(Math.random() * 128, Math.random() * 256, 2, 2);
    }
    rx.fillStyle = "#eeeeee"; rx.fillRect(5, 0, 4, 256); rx.fillRect(119, 0, 4, 256);
    rx.fillStyle = "#f2c230"; rx.fillRect(60, 0, 3, 256); rx.fillRect(65, 0, 3, 256);
    rx.fillStyle = "#dddddd"; [31, 95].forEach((x) => rx.fillRect(x, 0, 3, 110));
    const rtex = new THREE.CanvasTexture(rc);
    rtex.wrapT = THREE.RepeatWrapping; rtex.repeat.set(1, HW_L / 40); rtex.anisotropy = 8;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(HW_HALF * 2, HW_L), new THREE.MeshStandardMaterial({ map: rtex, roughness: 0.9 }));
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.05, HW_C0);
    hwScene.add(road);

    // Widening ramp from the small track onto the highway
    const taper = new THREE.BufferGeometry();
    taper.setAttribute("position", new THREE.Float32BufferAttribute([-8, 0.05, HW_ZE, 8, 0.05, HW_ZE, HW_HALF, 0.05, HW_Z0, -HW_HALF, 0.05, HW_Z0], 3));
    taper.setIndex([0, 1, 2, 0, 2, 3]);
    taper.computeVertexNormals();
    hwScene.add(new THREE.Mesh(taper, new THREE.MeshStandardMaterial({ color: 0x33363e, roughness: 0.9, side: THREE.DoubleSide })));

    // The small winding track (open path from the start line to the highway)
    const pts = [[0, 0], [0, -70], [45, -130], [85, -200], [50, -270], [-25, -320], [-20, -400], [0, -470], [0, HW_ZE]];
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal");
    const cnt = Math.round(curve.getLength() / 4);
    hwP = curve.getSpacedPoints(cnt);
    const hT = hwP.map((_, i) => hwP[Math.min(i + 1, cnt)].clone().sub(hwP[Math.max(i - 1, 0)]).setY(0).normalize());
    const hR = hT.map((t) => new THREE.Vector3(-t.z, 0, t.x));
    function ribbon(a, b, y, colorFn) {
      const pos = [], col = [], idx = [];
      for (let i = 0; i < cnt; i++) {
        const hex = colorFn(i);
        if (hex === null) continue;
        const j = i + 1, color = new THREE.Color(hex), base = pos.length / 3;
        [[i, a], [i, b], [j, a], [j, b]].forEach(([k, o]) => {
          pos.push(hwP[k].x + hR[k].x * o, y, hwP[k].z + hR[k].z * o);
          col.push(color.r, color.g, color.b);
        });
        idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      hwScene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })));
    }
    ribbon(-HALF, HALF, 0.05, () => 0x33363e);
    ribbon(-HALF - 1.2, -HALF, 0.06, (i) => (i % 4 < 2 ? 0xc23b3b : 0xeeeeee));
    ribbon(HALF, HALF + 1.2, 0.06, (i) => (i % 4 < 2 ? 0xc23b3b : 0xeeeeee));
    ribbon(-HALF + 0.5, -HALF + 0.9, 0.07, () => 0xe8e8ee);
    ribbon(HALF - 0.9, HALF - 0.5, 0.07, () => 0xe8e8ee);
    ribbon(-0.15, 0.15, 0.07, (i) => (i % 6 < 3 ? 0xe8e8ee : null));

    // Start arch
    const postMat = new THREE.MeshStandardMaterial({ color: 0x444a58, roughness: 0.6 });
    [-HALF - 1.8, HALF + 1.8].forEach((px) => { const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 6.5, 0.6), postMat); p.position.set(px, 3.25, 0); hwScene.add(p); });
    const arch = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2 + 4.2, 1.3, 0.4), new THREE.MeshStandardMaterial({ color: 0xe8e8ee, emissive: 0x333344 }));
    arch.position.set(0, 6.4, 0);
    hwScene.add(arch);

    // Trees around the small track
    const trunkGeo = new THREE.CylinderGeometry(0.25, 0.4, 3, 7), coneGeo = new THREE.ConeGeometry(2.4, 6, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.9 });
    for (let i = 0; i < 80; i++) {
      const k = (Math.random() * hwP.length) | 0, side = Math.random() < 0.5 ? -1 : 1, off = 16 + Math.random() * 50;
      const x = hwP[k].x + hR[k].x * side * off, z = hwP[k].z + hR[k].z * side * off;
      if (hwP.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < 14 * 14)) continue;
      const s = 0.8 + Math.random() * 0.8;
      const t = new THREE.Mesh(trunkGeo, trunkMat); t.position.set(x, 1.5 * s, z); t.scale.setScalar(s);
      const c = new THREE.Mesh(coneGeo, leafMat); c.position.set(x, 5.5 * s, z); c.scale.setScalar(s);
      hwScene.add(t, c);
    }

    // Recycled roadside props: lamp posts, trees and overhead gantries
    hw = { sky, ground, road, poles: [], trees: [], gantries: [] };
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x4a4f5c, metalness: 0.5, roughness: 0.6 });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe2a8 });
    const greens = [0x2f6b3a, 0x3a7a45, 0x275a34].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
    for (const side of [-1, 1]) {
      for (let j = 0; j < 70; j++) {
        const g = new THREE.Group();
        const pole = new THREE.Mesh(new THREE.BoxGeometry(0.4, 9, 0.4), poleMat); pole.position.y = 4.5;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.25, 0.25), poleMat); arm.position.set(-side * 1.6, 9, 0);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.2, 0.5), lampMat); lamp.position.set(-side * 3, 8.85, 0);
        g.add(pole, arm, lamp);
        hwScene.add(g);
        hw.poles.push({ g, side, j });
      }
      for (let j = 0; j < 60; j++) {
        const g = new THREE.Group();
        const t = new THREE.Mesh(trunkGeo, trunkMat); t.position.y = 1.5;
        const c = new THREE.Mesh(coneGeo, greens[(Math.random() * 3) | 0]); c.position.y = 5.5;
        g.add(t, c);
        hwScene.add(g);
        hw.trees.push({ g, side, j });
      }
    }
    const neon = new THREE.MeshBasicMaterial({ color: 0x19f2ff });
    for (let j = 0; j < 10; j++) {
      const g = new THREE.Group();
      [-HW_HALF - 4, HW_HALF + 4].forEach((px) => { const p = new THREE.Mesh(new THREE.BoxGeometry(0.8, 9, 0.8), poleMat); p.position.set(px, 4.5, 0); g.add(p); });
      const beam = new THREE.Mesh(new THREE.BoxGeometry(HW_HALF * 2 + 9, 1.2, 0.8), poleMat); beam.position.y = 9;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(HW_HALF * 2 + 8, 0.15, 0.1), neon); strip.position.set(0, 8.3, 0.45);
      g.add(beam, strip);
      hwScene.add(g);
      hw.gantries.push({ g, j });
    }
  }

  function updateHighway() {
    const p = racers[0].group.position;
    if (p.z < -30000) { // floating origin: shift back by whole 9000 m periods so numbers stay small and nothing visibly changes
      const sh = 9000 * Math.floor((-p.z - 12000) / 9000);
      p.z += sh; hwOffset += sh; cams.forEach((c) => { c.position.z += sh; });
    }
    hw.sky.position.set(p.x, 0, p.z);
    hw.ground.position.set(20 * Math.round(p.x / 20), -0.3, 20 * Math.round(p.z / 20));
    hw.road.position.z = p.z > HW_Z0 - 4500 ? HW_C0 : HW_C0 + 40 * Math.round((p.z - HW_C0) / 40);
    const clear = HW_Z0 - 30; // props only exist on the highway proper
    const pb = Math.floor(p.z / 60);
    hw.poles.forEach((o) => {
      const z = (pb + 8 - o.j) * 60;
      o.g.visible = z < clear;
      o.g.position.set(o.side * (HW_HALF + 3), 0, z);
    });
    const tb = Math.floor(p.z / 45);
    hw.trees.forEach((o) => {
      const slot = tb + 8 - o.j, sp = ((slot % 200) + 200) % 200; // layout repeats every 9000 m
      const z = slot * 45 + hash(sp * 3 + o.side) * 30;
      o.g.visible = z < clear;
      o.g.position.set(o.side * (HW_HALF + 25 + hash(sp * 7 + o.side * 13) * 120), 0, z);
      o.g.scale.setScalar(0.7 + hash(sp * 11 + o.side) * 1.0);
    });
    const gb = Math.floor(p.z / 500);
    hw.gantries.forEach((o) => {
      const z = (gb + 2 - o.j) * 500;
      o.g.visible = z < HW_Z0 - 100;
      o.g.position.set(0, 0, z);
    });
  }

  function resetHighway() {
    if (!hwScene) buildHighway();
    hwTop = 0; hwKm = 0; hwNewPlane = false; hwMsgT = 0; hwOffset = 0;
    try { hwBest = JSON.parse(localStorage.getItem(K("hwBest")) || "null") || { dist: 0, top: 0 }; } catch { hwBest = { dist: 0, top: 0 }; }
    const hyper = save.skin === "hyper", plane = save.skin === "plane";
    const group = makeCar(0xd64545, hyper, plane);
    group.position.set(0, 0, 0);
    hwScene.add(group);
    racers = [{
      name: "You", color: 0xd64545, group, h: 0, v: 0, idx: 0, lap: -1, finished: false, finishRank: 0, time: 0,
      human: 1, view: camPref[1], hyper, plane, god: false, rail: false, top: 1, lane: 0, phase: 0,
    }];
    chaseCam(cams[0], racers[0], 1);
    updateHighway();
  }

  function endHighway() {
    state = "done";
    countEl.textContent = "";
    const dist = Math.max(0, hwOffset - racers[0].group.position.z);
    const newD = dist > hwBest.dist, newT = hwTop > hwBest.top;
    hwBest = { dist: Math.max(hwBest.dist, dist), top: Math.max(hwBest.top, hwTop) };
    try { localStorage.setItem(K("hwBest"), JSON.stringify(hwBest)); } catch {}
    show("Run over",
      `Distance: ${(dist / 1000).toFixed(2)} km${newD ? " (new record!)" : ""}<br>Top speed: ${Math.round(hwTop)} km/h${newT ? " (new record!)" : ""}<br>Best: ${(hwBest.dist / 1000).toFixed(2)} km, ${Math.round(hwBest.top)} km/h<br>Bank: $${save.money}${hwNewPlane ? "<br><br>You drove 50 km! Unlocked the <b>Jet plane</b> (50000 km/h). Equip it in the Garage." : ""}`,
      "Drive again");
    renderGarage();
  }

  // ---------- Race flow ----------
  function resetRace() {
    racers.forEach((r) => r.group.parent && r.group.parent.remove(r.group));
    racers = [];
    finishOrder = []; raceTime = 0; goT = 0; raceEarned = 0;
    if (mode === "highway") { resetHighway(); return; }
    if (god) {
      if (limit && !profs.limit) profs.limit = buildProfile(LIM_V, LIM_LAT, LIM_ACC, LIM_BRAKE);
      if (!limit && !profs.god) profs.god = buildProfile(GOD_V, 20, 18, 30); // almost, but not quite, beatable
    }
    const names = players === 2 ? ["Player 1", "Player 2", CARS[2].name, CARS[3].name] : ["You", "Blue Bot", CARS[2].name, CARS[3].name];
    const count = god ? players + 1 : 4;
    for (let k = 0; k < count; k++) {
      const isGod = god && k === players, color = isGod ? (limit ? 0xff3d9a : 0xffd54a) : CARS[k].color;
      const row = Math.floor(k / 2), lane = k % 2 ? 3.4 : -3.4, idx = N - 4 - row * 3;
      const hyper = k === 0 && players === 1 && save.skin === "hyper";
      const group = makeCar(color, hyper);
      const p = P[idx].clone().addScaledVector(R[idx], lane);
      group.position.set(p.x, 0, p.z);
      const h = Math.atan2(-T[idx].x, -T[idx].z);
      group.rotation.y = h;
      scene.add(group);
      racers.push({
        name: isGod ? (limit ? "LIMIT" : "GOD") : names[k], color, group, god: isGod,
        rail: isGod, prof: isGod ? (limit ? profs.limit : profs.god) : null, accel: limit ? LIM_ACC : 18, brake: limit ? LIM_BRAKE : 30,
        stumbleP: limit ? 0.18 : 0.12, stumbleLen: limit ? 9 : 6, stumbleT: 0, hyper, s: idx, laneOff: lane, h, v: 0, idx, lap: -1, finished: false, finishRank: 0, time: 0,
        human: k < players ? k + 1 : 0, view: camPref[k + 1] || "third", lane: (Math.random() - 0.5) * 6, top: isGod ? GOD_V / 42 : DIFFS[level].speed * (0.94 + Math.random() * 0.12), phase: Math.random() * 6,
      });
    }
    cams.forEach((c, i) => { const r = racers[i]; if (r) chaseCam(c, r, 1); });
  }

  function toggleView(who) {
    if (state !== "racing" && state !== "countdown") return;
    const r = racers.find((x) => x.human === who);
    if (!r) return;
    r.view = r.view === "first" ? "third" : "first";
    camPref[who] = r.view;
  }

  function chaseCam(cam, r, k) {
    const fx = -Math.sin(r.h), fz = -Math.cos(r.h), p = r.group.position;
    if (r.view === "first") { // driver's seat: [forward offset, height]
      const seat = r.plane ? [1.8, 6.9] : r.hyper ? [-0.3, 0.95] : [-0.2, 1.2];
      cam.position.set(p.x + fx * seat[0], seat[1], p.z + fz * seat[0]);
      cam.lookAt(p.x + fx * 60, seat[1] - 0.15, p.z + fz * 60);
      return;
    }
    const back = r.plane ? 26 : 9;
    const want = new THREE.Vector3(p.x - fx * back, r.plane ? 10 : 4.4, p.z - fz * back);
    if (k >= 1) cam.position.copy(want); else cam.position.lerp(want, k);
    cam.lookAt(p.x + fx * 6, r.plane ? 6 : 1.3, p.z + fz * 6);
  }

  function startRace() {
    if (!inited) { inited = init(); if (!inited) return; }
    if (mode !== "highway" && builtMap !== mapIdx) { buildTrack(); builtMap = mapIdx; }
    if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch {} }
    else if (audio.state === "suspended") audio.resume();
    resetRace();
    mapCanvas.hidden = mode === "highway";
    huds[1].hidden = players !== 2;
    divider.hidden = players !== 2;
    huds[0].classList.toggle("wide", players !== 2);
    overlay.hidden = true;
    state = "countdown"; tCount = 3.99;
    clock.getDelta();
    wrap.scrollIntoView({ block: "center", behavior: "smooth" });
    if (!raf) raf = requestAnimationFrame(loop);
  }

  function endRace() {
    state = "done";
    countEl.textContent = "";
    const order = ranking();
    const lines = `Map: ${MAPS[mapIdx].name}<br>Difficulty: ${god ? (limit ? "GOD? MODE" : cash ? "MONEY! MODE" : "GOD MODE") : DIFFS[level].label}<br><br>` + order.map((r, i) => `${i + 1}. ${r.name}${r.finished ? " — " + fmt(r.time) : ""}`).join("<br>");
    const winner = finishOrder[0];
    const title = players === 2 ? `${winner.name} wins!` : winner.human ? "You won!" : `You finished ${order.indexOf(racers[0]) + 1}${["st", "nd", "rd", "th"][Math.min(order.indexOf(racers[0]), 3)]}`;
    let extra = "";
    if (players === 1) {
      const bonus = cash ? 0 : [150, 90, 50][order.indexOf(racers[0])] || 25;
      save.money += bonus; raceEarned += bonus; persist();
      extra = `<br><br>Earned $${raceEarned}${bonus ? ` (incl. $${bonus} finish bonus)` : ""}. Bank: $${save.money}`;
    }
    if (limit && players === 1 && winner.human === 1 && !save.unlocked.hyper) {
      save.unlocked.hyper = true; persist();
      extra += "<br><br>You beat GOD?! Unlocked the <b>Hyperion</b> skin (1000 km/h). Equip it in the Garage.";
    }
    show(title, lines + extra, "Race again");
    renderGarage();
  }

  function ranking() {
    return racers.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.finishRank - b.finishRank;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return (b.lap * N + b.idx) - (a.lap * N + a.idx);
    });
  }

  // ---------- Driving ----------
  function control(r) {
    if (r.human) {
      const wasd = r.human === 1 || players === 1, arrows = r.human === 2 || players === 1;
      const k = (a, b) => (a && keys[a] ? 1 : 0) - (b && keys[b] ? 1 : 0);
      let gas = 0, steer = 0;
      if (wasd) { gas += k("KeyW", "KeyS"); steer += k("KeyA", "KeyD"); }
      if (arrows) { gas += k("ArrowUp", "ArrowDown"); steer += k("ArrowLeft", "ArrowRight"); }
      const brake = r.human === 2 && players === 2 ? keys.ShiftRight || keys.Enter : keys.Space;
      return { gas: Math.max(-1, Math.min(1, gas)), steer: Math.max(-1, Math.min(1, steer)), brake: !!brake };
    }
    // Bots follow the racing line with a lane offset
    const D = r.god ? GOD : DIFFS[level], p = r.group.position, tIdx = (r.idx + D.look) % N;
    const tx = P[tIdx].x + R[tIdx].x * r.lane, tz = P[tIdx].z + R[tIdx].z * r.lane;
    const diff = wrapAngle(Math.atan2(-(tx - p.x), -(tz - p.z)) - r.h);
    const ahead = T[(r.idx + 14) % N], now = T[r.idx];
    const curve = Math.abs(Math.atan2(now.x * ahead.z - now.z * ahead.x, now.x * ahead.x + now.z * ahead.z));
    let target = (r.god ? GOD_V : 40 * r.top) * (1 - Math.min(curve * D.curve, 0.55));
    if (D.help) { // easier levels let the player catch up if a bot gets far ahead
      const lead = Math.max(...racers.filter((x) => x.human).map((x) => x.lap * N + x.idx));
      if (r.lap * N + r.idx - lead > 30) target *= 0.8;
    }
    const wobble = Math.sin(raceTime * 1.7 + r.phase) * D.noise;
    return { gas: r.v < target ? 1 : r.v > target + 4 ? -0.5 : 0, steer: Math.max(-1, Math.min(1, diff * 2.5 + wobble)), brake: false };
  }

  // Speed profile for the on-rails rivals: corner-limited, then smoothed by their acceleration and braking
  function buildProfile(vmax, lat, acc, brake) {
    DS = 0;
    for (let i = 0; i < N; i++) DS += P[i].distanceTo(P[(i + 1) % N]);
    DS /= N;
    const ang = (i) => Math.atan2(T[i].z, T[i].x);
    const v = [];
    for (let i = 0; i < N; i++) {
      const k = Math.abs(wrapAngle(ang((i + 1) % N) - ang((i + N - 1) % N))) / (2 * DS);
      v.push(k < 1e-4 ? vmax : Math.min(vmax, Math.sqrt(lat / k)));
    }
    for (let n = 0; n < 2 * N; n++) { const i = N - 1 - (n % N), j = (i + 1) % N; v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * brake * DS)); }
    for (let n = 0; n < 2 * N; n++) { const i = n % N, j = (i + 1) % N; v[j] = Math.min(v[j], Math.sqrt(v[i] * v[i] + 2 * acc * DS)); }
    return v;
  }

  function rail(r, dt) {
    const i = Math.floor(r.s), f = r.s - i, j = (i + 1) % N;
    let cap = 1;
    if (r.stumbleT > 0) { r.stumbleT -= dt; cap = 0.35; } // rare slip-up: the only way to beat GOD
    const target = (r.prof[i] + (r.prof[j] - r.prof[i]) * f) * cap;
    r.v = r.v > target ? Math.max(target, r.v - r.brake * 1.5 * dt) : Math.min(target, r.v + r.accel * dt);
    const prev = r.idx;
    r.s = (r.s + (r.v * dt) / DS) % N;
    const i2 = Math.floor(r.s), f2 = r.s - i2, j2 = (i2 + 1) % N;
    const px = P[i2].x + (P[j2].x - P[i2].x) * f2, pz = P[i2].z + (P[j2].z - P[i2].z) * f2;
    const tx = T[i2].x + (T[j2].x - T[i2].x) * f2, tz = T[i2].z + (T[j2].z - T[i2].z) * f2;
    r.laneOff *= 1 - Math.min(1, dt * 0.8);
    r.group.position.set(px + R[i2].x * r.laneOff, 0, pz + R[i2].z * r.laneOff);
    r.h = Math.atan2(-tx, -tz);
    r.group.rotation.y = r.h + (r.stumbleT > 0 ? Math.sin(raceTime * 14) * 0.18 : 0);
    if (prev > N * 0.75 && i2 < N * 0.25) {
      r.lap++;
      if (r.stumbleP && r.lap < LAPS && Math.random() < r.stumbleP) r.stumbleT = r.stumbleLen;
    }
    r.idx = i2;
    if (r.lap >= LAPS && !r.finished) {
      r.finished = true; r.time = raceTime; r.finishRank = finishOrder.length; finishOrder.push(r);
    }
  }

  function drive(r, dt) {
    if (r.rail) { rail(r, dt); return; }
    const c = control(r), g = r.group, p = g.position;
    // Where are we on the track?
    let off;
    if (mode === "highway") off = hwOff(p.x, p.z);
    else {
      let best = Infinity, bi = r.idx;
      for (let d = -12; d <= 28; d++) {
        const j = (r.idx + d + N) % N, dd = (P[j].x - p.x) ** 2 + (P[j].z - p.z) ** 2;
        if (dd < best) { best = dd; bi = j; }
      }
      if (r.idx > N * 0.75 && bi < N * 0.25) {
        r.lap++;
        if (r.human === 1 && players === 1 && r.lap >= 1 && r.lap <= LAPS) earn(cash ? 5000 : 50); // lap money
      }
      else if (r.idx < N * 0.25 && bi > N * 0.75) r.lap--;
      r.idx = bi;
      const lat = (p.x - P[bi].x) * R[bi].x + (p.z - P[bi].z) * R[bi].z;
      off = Math.abs(lat) > HALF + 1.2;
    }

    const up = r.human === 1 && players === 1 ? save.up : NO_UP;
    if (c.gas > 0) r.v += (r.v < 0 ? 32 : r.plane ? 2000 : r.hyper ? 75 : 20 * (1 + 0.12 * up.accel)) * dt;
    else if (c.gas < 0) r.v -= (r.v > 0 ? (r.plane ? 2000 : 34) : 12) * Math.abs(c.gas) * dt;
    else r.v -= Math.sign(r.v) * Math.min(Math.abs(r.v), 6 * dt);
    if (c.brake) r.v -= Math.sign(r.v) * Math.min(Math.abs(r.v), (r.plane ? 2000 : 36) * dt);
    const maxV = r.plane ? PL_V : r.hyper ? (off ? 14 : HY_V) : (off ? 14 : 42 + 2.5 * up.engine) * (r.human ? 1 : r.top);
    if (r.v > maxV) r.v -= (r.v - maxV) * Math.min(1, (r.hyper ? 8 : 3) * dt);
    r.v = Math.max(-10, r.v);

    r.h += c.steer * 2.2 * (1 + 0.06 * up.handling) * dt * Math.max(-1, Math.min(1, r.v / 8)) * (r.plane ? 0.8 / (1 + Math.abs(r.v) / 1500) : r.hyper ? 1.3 / (1 + Math.abs(r.v) / 100) : 1 - Math.min(Math.abs(r.v) / 90, 0.35));
    g.rotation.y = r.h;
    p.x += -Math.sin(r.h) * r.v * dt;
    p.z += -Math.cos(r.h) * r.v * dt;
    g.rotation.z = -c.steer * Math.min(Math.abs(r.v) / 60, 0.5) * 0.12; // body lean

    if (r.lap >= LAPS && !r.finished) {
      r.finished = true; r.time = raceTime; r.finishRank = finishOrder.length; finishOrder.push(r);
    }
  }

  function collide() {
    for (let i = 0; i < racers.length; i++) for (let j = i + 1; j < racers.length; j++) {
      const a = racers[i].group.position, b = racers[j].group.position;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d < 3 && d > 0.001) {
        // A hypercar on rails can't be shoved: the other car takes the whole push
        const wa = racers[i].rail ? 0 : 1, wb = racers[j].rail ? 0 : 1, tot = wa + wb;
        if (!tot) continue;
        const push = 3 - d, nx = dx / d, nz = dz / d;
        a.x -= nx * push * wa / tot; a.z -= nz * push * wa / tot; b.x += nx * push * wb / tot; b.z += nz * push * wb / tot;
        racers[i].v *= 0.985; racers[j].v *= 0.985;
      }
    }
  }

  function updateHud() {
    if (mode === "highway") {
      const r = racers[0], d = Math.max(0, hwOffset - r.group.position.z);
      hwTop = Math.max(hwTop, Math.abs(r.v) * 3.6);
      const km = Math.floor(d / 1000);
      if (km > hwKm) { earn((km - hwKm) * 10); hwKm = km; }
      if (d >= 50000 && !save.unlocked.plane) { save.unlocked.plane = true; persist(); hwNewPlane = true; hwMsgT = 8; }
      if (hwMsgT > 0) hwMsgT -= 0.1;
      huds[0].innerHTML = `<b>${Math.round(Math.abs(r.v) * 3.6)}</b> km/h<br><b>${(d / 1000).toFixed(2)}</b> km &nbsp; top ${Math.round(hwTop)}<br>Best ${(hwBest.dist / 1000).toFixed(2)} km<br><b>$</b>${save.money} &nbsp; <small>Esc ends the run</small>${hwMsgT > 0 ? "<br><b>JET PLANE UNLOCKED!</b> Equip it in the Garage." : ""}`;
      return;
    }
    const order = ranking();
    huds.forEach((el, i) => {
      const r = racers[i];
      if (!r || el.hidden) return;
      const lap = Math.min(Math.max(r.lap + 1, 1), LAPS);
      el.innerHTML = (players === 2 ? `<span class="who">${r.name}</span><br>` : "") +
        `<b>LAP</b> ${lap}/${LAPS} &nbsp; <b>POS</b> ${order.indexOf(r) + 1}/${racers.length}<br>` +
        `<b>${Math.round(Math.abs(r.v) * 3.6)}</b> km/h &nbsp; ${fmt(raceTime)}` +
        (players === 1 ? ` &nbsp; <b>$</b>${save.money}` : "") +
        (god ? `<br><b>${limit ? "LIMIT" : "GOD"}</b> ${Math.round(Math.abs(racers[racers.length - 1].v) * 3.6)} km/h` : "");
    });
  }

  function drawMap() {
    const S = mapCanvas.width, pad = 10;
    const sc = (S - pad * 2) / Math.max(bounds.x1 - bounds.x0, bounds.z1 - bounds.z0);
    const X = (x) => pad + (x - bounds.x0) * sc, Z = (z) => pad + (z - bounds.z0) * sc;
    mapCtx.clearRect(0, 0, S, S);
    mapCtx.fillStyle = "rgba(7,8,23,0.6)"; mapCtx.fillRect(0, 0, S, S);
    mapCtx.strokeStyle = "#8a90a6"; mapCtx.lineWidth = 4; mapCtx.lineJoin = "round";
    mapCtx.beginPath();
    P.forEach((p, i) => (i ? mapCtx.lineTo(X(p.x), Z(p.z)) : mapCtx.moveTo(X(p.x), Z(p.z))));
    mapCtx.closePath(); mapCtx.stroke();
    mapCtx.fillStyle = "#fff"; mapCtx.fillRect(X(P[0].x) - 4, Z(P[0].z) - 1, 8, 2);
    racers.forEach((r) => {
      mapCtx.fillStyle = "#" + r.color.toString(16).padStart(6, "0");
      mapCtx.beginPath(); mapCtx.arc(X(r.group.position.x), Z(r.group.position.z), r.human ? 4.5 : 3, 0, 6.3); mapCtx.fill();
      if (r.human) { mapCtx.strokeStyle = "#fff"; mapCtx.lineWidth = 1.5; mapCtx.stroke(); }
    });
  }

  function loop() {
    raf = requestAnimationFrame(loop);
    if (state === "idle") { cancelAnimationFrame(raf); raf = 0; return; }
    const dt = Math.min(clock.getDelta(), 0.05);

    if (state === "countdown") {
      const before = Math.ceil(tCount);
      tCount -= dt;
      const now = Math.ceil(tCount);
      if (now !== before && now > 0) beep(440, 0.15);
      countEl.textContent = now > 0 ? String(now) : "GO!";
      if (tCount <= 0) { state = "racing"; goT = 0.9; beep(880, 0.4); }
    }
    if (state === "racing") {
      raceTime += dt;
      racers.forEach((r) => drive(r, dt));
      collide();
      goT -= dt;
      if (goT <= 0) countEl.textContent = "";
      const humans = racers.filter((r) => r.human);
      if (mode !== "highway" && (players === 1 ? humans[0].finished : humans.some((r) => r.finished))) endRace();
      hudT -= dt;
      if (hudT <= 0) { hudT = 0.1; updateHud(); }
    }
    if (state !== "done") cams.forEach((c, i) => { if (racers[i] && (i === 0 || players === 2)) chaseCam(c, racers[i], 1 - Math.exp(-(racers[i].hyper || racers[i].plane ? 7 + Math.abs(racers[i].v) * 0.4 : 7) * dt)); });
    if (mode === "highway") updateHighway(); else drawMap();

    const W = wrap.clientWidth, H = wrap.clientHeight, views = players === 2 ? 2 : 1;
    renderer.setScissorTest(true);
    for (let v = 0; v < views; v++) {
      const w = W / views;
      renderer.setViewport(v * w, 0, w, H);
      renderer.setScissor(v * w, 0, w, H);
      const rv = racers[v];
      cams[v].fov = 68 + (rv && rv.plane ? Math.min(Math.sqrt(Math.abs(rv.v) / PL_V), 1) * 35 : rv && rv.hyper ? Math.min(Math.abs(rv.v) / 277, 1) * 25 : 0); // speed rush
      cams[v].far = mode === "highway" ? 4500 : 1200;
      cams[v].near = mode === "highway" && !(rv && rv.view === "first") ? 0.5 : 0.1;
      cams[v].aspect = w / H;
      cams[v].updateProjectionMatrix();
      renderer.render(mode === "highway" ? hwScene : scene, cams[v]);
    }
  }

  // ---------- Public API used by the menu ----------
  window.Race = {
    open(n, m) {
      players = n;
      mode = m || "race";
      state = "idle";
      diffGroup.hidden = codeRow.hidden = mapGroup.hidden = mode === "highway";
      if (god) codeInput.value = "", setGod(false);
      garage.hidden = true;
      garageBtn.hidden = n === 2; // 2 Player stays stock
      renderGarage();
      countEl.textContent = "";
      huds.forEach((h) => (h.textContent = ""));
      const keysText = n === 2
        ? "<b>Player 1:</b> W / S gas &amp; brake, A / D steer, Space handbrake<br><b>Player 2:</b> &uarr; / &darr; gas &amp; brake, &larr; / &rarr; steer, Enter handbrake<br><b>C</b> / <b>/</b> switch each player's camera (first / third person)"
        : "<b>W / S</b> or <b>&uarr; / &darr;</b> gas &amp; brake &middot; <b>A / D</b> or <b>&larr; / &rarr;</b> steer &middot; <b>Space</b> handbrake<br><b>C</b> switches first / third person camera";
      if (mode === "highway") {
        show("Highway Run",
          `Drive the short winding track, then put your foot down on the endless highway. Equip the Hyperion in the Garage for 1000 km/h: it has no limiter, so brake for the corners yourself! You earn $10 per km, and 50 km unlocks a jet plane that does 50000 km/h!<br>${keysText}<br><b>Esc</b> ends the run`,
          "Start Run");
        return;
      }
      show(n === 2 ? "2 Player Race" : "Car Racing",
        `${LAPS} laps${n === 2 ? ", split screen vs 2 bots" : " against 3 bots"}. Stay on the tarmac &mdash; grass slows you down!<br>${keysText}`,
        "Start Race");
    },
    close() { state = "idle"; },
  };

  // Garage panel
  const garageBtn = document.getElementById("race-garage-btn");
  const garage = document.getElementById("race-garage");
  const diffGroup = document.getElementById("race-diff");
  const codeRow = document.querySelector(".code-row");
  function renderGarage() {
    garageBtn.textContent = `Garage ($${save.money})`;
    garage.replaceChildren();
    const head = document.createElement("p");
    head.className = "garage-money";
    head.textContent = `${window.Account && window.Account.user() ? window.Account.user() : "Guest"} | Bank: $${save.money} — earn $50 per lap plus a finish bonus`;
    garage.appendChild(head);
    Object.keys(UPGRADES).forEach((key) => {
      const lvl = save.up[key], cost = UP_COST[lvl];
      const row = document.createElement("div"); row.className = "garage-row";
      const info = document.createElement("div"); info.className = "garage-info";
      const name = document.createElement("strong"); name.textContent = `${UPGRADES[key].label}  ${"●".repeat(lvl)}${"○".repeat(UP_MAX - lvl)}`;
      const desc = document.createElement("small"); desc.textContent = UPGRADES[key].desc;
      info.append(name, desc);
      const buy = document.createElement("button");
      buy.type = "button"; buy.className = "btn btn-primary";
      buy.textContent = lvl >= UP_MAX ? "MAX" : `Upgrade $${cost}`;
      buy.disabled = lvl >= UP_MAX || save.money < cost;
      buy.addEventListener("click", () => {
        if (save.money < cost) return;
        save.money -= cost; save.up[key]++; persist(); renderGarage();
      });
      row.append(info, buy);
      garage.appendChild(row);
    });

    // Skins
    const SKINS = [
      { key: "hyper", label: "Hyperion skin", open: "1000 km/h hypercar. No limiter: brake for corners yourself!", lock: "Locked: beat GOD? (3 laps) to unlock" },
      { key: "plane", label: "Jet plane", open: "50000 km/h. Highway only: it flies over everything!", lock: "Locked: drive 50 km on the Highway" },
    ];
    SKINS.forEach((s) => {
      const have = save.unlocked[s.key];
      const row = document.createElement("div"); row.className = "garage-row";
      const info = document.createElement("div"); info.className = "garage-info";
      const name = document.createElement("strong"); name.textContent = s.label;
      const desc = document.createElement("small"); desc.textContent = have ? s.open : s.lock;
      info.append(name, desc);
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "btn btn-primary";
      btn.disabled = !have;
      btn.textContent = !have ? "Locked" : save.skin === s.key ? "Unequip" : "Equip";
      btn.addEventListener("click", () => { save.skin = save.skin === s.key ? "stock" : s.key; persist(); renderGarage(); });
      row.append(info, btn);
      garage.appendChild(row);
    });
  }
  garageBtn.addEventListener("click", () => { garage.hidden = !garage.hidden; });

  const mapGroup = document.getElementById("race-maps");
  const mapBtns = document.querySelectorAll("#race-maps button");
  const markMap = () => mapBtns.forEach((b) => b.classList.toggle("on", +b.dataset.map === mapIdx));
  mapBtns.forEach((b) => b.addEventListener("click", () => {
    mapIdx = +b.dataset.map;
    try { localStorage.setItem("raceMap", String(mapIdx)); } catch {}
    markMap();
  }));
  markMap();

  const diffBtns = document.querySelectorAll("#race-diff button");
  diffBtns.forEach((b) => b.addEventListener("click", () => {
    level = b.dataset.diff;
    try { localStorage.setItem("raceDiff", level); } catch {}
    setGod(false);
  }));

  // Secret word box under the difficulty buttons
  const codeInput = document.getElementById("race-code");
  const codeMsg = document.getElementById("race-code-msg");
  function setGod(on, hyper = false, money = false) {
    god = on; limit = on && hyper; cash = on && money;
    LAPS = cash ? 1 : 3;
    markDiff();
    codeMsg.textContent = !on ? "" : hyper
      ? "GOD? mode on: 3 laps vs a hypercar at the limit (up to 490 km/h)!"
      : cash ? "MONEY! mode on: 1 lap vs GOD (173 km/h). Finish the lap to earn $5000!"
      : "GOD mode on: 3 laps vs one car at 173 km/h. Almost impossible to beat!";
    if (!on && codeInput) codeInput.value = "";
  }
  function markDiff() { diffBtns.forEach((b) => b.classList.toggle("on", !god && b.dataset.diff === level)); }
  codeInput.addEventListener("input", () => {
    const word = codeInput.value.trim().toUpperCase();
    if (word === "GOD") setGod(true);
    else if (word === "GOD?") setGod(true, true);
    else if (word === "MONEY!") setGod(true, false, true);
    else if (god) setGod(false);
  });
  markDiff();

  startBtn.addEventListener("click", startRace);
  backBtn.addEventListener("click", () => { window.Race.close(); if (window.GameMenu) window.GameMenu.show(); });
})();
