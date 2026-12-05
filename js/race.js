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

  // ---------- Graphics toolkit: procedural textures, sky, instancing, particles ----------
  let _d, _c, pmrem, envScene, envSky, sunLight, rig, dome, fxR, fxH, skyT = 0, startMats = [], lastLit = -1;
  const envRTs = {};
  const rnd = (a, b) => a + Math.random() * (b - a);
  const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();
  const std = (o) => { if (o.color !== undefined) o.color = lin(o.color); if (o.emissive !== undefined) o.emissive = lin(o.emissive); return new THREE.MeshStandardMaterial(o); };
  const phys = (o) => { if (o.color !== undefined) o.color = lin(o.color); if (o.emissive !== undefined) o.emissive = lin(o.emissive); return new THREE.MeshPhysicalMaterial(o); };
  const basic = (o) => { o.color = lin(o.color); return new THREE.MeshBasicMaterial(o); };
  const mx = (x, y, z, rx, ry, rz) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)).setPosition(x, y, z);
  const bx = (w, h, d, hex, x, y, z, rx, ry, rz) => [new THREE.BoxGeometry(w, h, d), hex, mx(x, y, z, rx, ry, rz)];

  // Draw something and also its wrapped copies so canvas textures tile without seams
  function wrapAt(w, h, x, y, r, fn) {
    fn(x, y);
    const ox = x < r ? w : x > w - r ? -w : 0, oy = y < r ? h : y > h - r ? -h : 0;
    if (ox) fn(x + ox, y);
    if (oy) fn(x, y + oy);
    if (ox && oy) fn(x + ox, y + oy);
  }
  function ctex(w, h, draw, rx, ry) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (rx) t.repeat.set(rx, ry || rx);
    return t;
  }
  function speckle(g, w, h, n, a) {
    for (let i = 0; i < n; i++) {
      const v = (Math.random() * 255) | 0, sw = 1 + ((Math.random() * 2) | 0), sh = 1 + ((Math.random() * 2) | 0), al = a * Math.random();
      g.fillStyle = `rgba(${v},${v},${v},${al})`;
      wrapAt(w, h, Math.random() * w, Math.random() * h, 2, (x, y) => g.fillRect(x, y, sw, sh));
    }
  }
  function blotches(g, w, h, n, r0, r1, cols, a) {
    for (let i = 0; i < n; i++) {
      const r = rnd(r0, r1), c = cols[(Math.random() * cols.length) | 0];
      wrapAt(w, h, Math.random() * w, Math.random() * h, r, (x, y) => {
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, c + a); gr.addColorStop(1, c + "00");
        g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
      });
    }
  }
  function grassTex(base, cols) {
    return ctex(256, 256, (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      blotches(g, w, h, 70, 14, 34, cols, "aa");
      g.lineWidth = 1;
      for (let i = 0; i < 2600; i++) {
        const l = rnd(2, 5), dx = rnd(-1.2, 1.2);
        g.strokeStyle = cols[(Math.random() * cols.length) | 0]; g.globalAlpha = rnd(0.35, 0.9);
        wrapAt(w, h, Math.random() * w, Math.random() * h, 6, (x, y) => { g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx, y - l); g.stroke(); });
      }
      g.globalAlpha = 1;
    });
  }
  function gravelTex() {
    return ctex(256, 256, (g, w, h) => {
      g.fillStyle = "#a39b8a"; g.fillRect(0, 0, w, h);
      speckle(g, w, h, 9000, 0.55);
      for (let i = 0; i < 420; i++) {
        const v = (150 + Math.random() * 80) | 0, rr = rnd(0.8, 2.2);
        g.fillStyle = `rgb(${v},${v - 8},${v - 22})`;
        wrapAt(w, h, Math.random() * w, Math.random() * h, 3, (x, y) => { g.beginPath(); g.arc(x, y, rr, 0, 6.3); g.fill(); });
      }
    });
  }
  // One 16 m x 16 m tile of worn tarmac: aggregate grain, rubbered racing lines, oil, patches, cracks
  function asphaltTex() {
    return ctex(512, 512, (g, w, h) => {
      g.fillStyle = "#3d4047"; g.fillRect(0, 0, w, h);
      blotches(g, w, h, 22, 40, 110, ["#000000", "#ffffff"], "14");
      for (const u of [0.3, 0.7]) {
        const gr = g.createLinearGradient((u - 0.1) * w, 0, (u + 0.1) * w, 0);
        gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(0.5, "rgba(6,6,9,0.36)"); gr.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      }
      speckle(g, w, h, 16000, 0.3);
      blotches(g, w, h, 6, 8, 20, ["#000000"], "40");
      g.strokeStyle = "rgba(255,255,255,0.05)"; g.lineWidth = 3;
      for (let i = 0; i < 3; i++) g.strokeRect(rnd(0, w - 120), rnd(0, h - 120), rnd(60, 120), rnd(60, 120));
      g.strokeStyle = "rgba(8,8,10,0.6)"; g.lineWidth = 1.2;
      for (let i = 0; i < 7; i++) {
        let x = Math.random() * w, y = Math.random() * h;
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 9; k++) { x += rnd(-14, 14); y += rnd(4, 16); g.lineTo(x, y); }
        g.stroke();
      }
    });
  }
  function crowdTex() {
    return ctex(512, 160, (g, w, h) => {
      g.fillStyle = "#2a2d36"; g.fillRect(0, 0, w, h);
      const rows = 10, rh = h / rows, cols = ["#e84a4a", "#f2c230", "#3f7fd6", "#f4f4f4", "#45b36a", "#e87aa8", "#ff8a2a", "#9a6bd6", "#2b2f3a"], skin = ["#f1c9a5", "#d9a577", "#8a5a3a", "#ffe0c0"];
      for (let r = 0; r < rows; r++) {
        g.fillStyle = r % 2 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.12)"; g.fillRect(0, r * rh, w, rh);
        for (let x = rnd(0, 6); x < w; x += rnd(6, 9)) {
          const y = r * rh + rh * 0.95;
          g.fillStyle = cols[(Math.random() * cols.length) | 0]; g.fillRect(x - 3, y - rh * 0.62, 6.5, rh * 0.62);
          g.fillStyle = skin[(Math.random() * 4) | 0]; g.beginPath(); g.arc(x, y - rh * 0.78, 2.6, 0, 6.3); g.fill();
        }
        g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(0, r * rh + rh * 0.93, w, rh * 0.07);
      }
    });
  }
  function bannerTex(w, h, bg, text, fg, stripe, size) {
    return ctex(w, h, (g) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      if (stripe) {
        g.fillStyle = stripe;
        for (let x = -h; x < w; x += h * 0.9) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + h * 0.4, 0); g.lineTo(x + h * 0.6, 0); g.lineTo(x + h * 0.2, h); g.fill(); }
      }
      g.fillStyle = "rgba(0,0,0,0.45)"; g.fillRect(w * 0.1, h * 0.14, w * 0.8, h * 0.72);
      g.fillStyle = fg; g.font = `italic 900 ${h * (size || 0.56)}px Arial, Helvetica, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(text, w / 2, h * 0.52);
    });
  }
  function gridTex() {
    return ctex(64, 128, (g, w, h) => {
      g.strokeStyle = "rgba(240,240,240,0.92)"; g.lineWidth = 5;
      g.beginPath(); g.moveTo(6, 10); g.lineTo(6, 118); g.lineTo(58, 118); g.lineTo(58, 10); g.stroke();
      g.beginPath(); g.moveTo(6, 10); g.lineTo(20, 10); g.moveTo(58, 10); g.lineTo(44, 10); g.stroke();
    });
  }
  function glowTex() {
    if (glowTex.t) return glowTex.t;
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.25, "rgba(255,255,255,0.45)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return (glowTex.t = new THREE.CanvasTexture(c));
  }
  function decalTex(num, color) {
    const key = num + ":" + color;
    if (decalTex.c && decalTex.c[key]) return decalTex.c[key];
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d");
    g.fillStyle = "#f4f4f4"; g.beginPath(); g.arc(64, 64, 58, 0, 6.3); g.fill();
    g.strokeStyle = "#" + color.toString(16).padStart(6, "0"); g.lineWidth = 9; g.beginPath(); g.arc(64, 64, 52, 0, 6.3); g.stroke();
    g.fillStyle = "#14161c"; g.font = "900 78px Arial, Helvetica, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(num), 64, 68);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
    (decalTex.c = decalTex.c || {})[key] = t;
    return t;
  }

  // Large-scale colour variation in world space: no tiling, and nothing slides when the ground follows the player
  function patchy(mat) {
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vWp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWp = (modelMatrix * vec4(position, 1.0)).xz;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
varying vec2 vWp;
float h21(vec2 p){ p = mod(p, 289.0); return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }`)
        .replace("#include <map_fragment>", `#include <map_fragment>
float pn = vn(vWp * 0.011) * 0.5 + vn(vWp * 0.043) * 0.3 + vn(vWp * 0.17) * 0.2;
diffuseColor.rgb *= 0.7 + 0.6 * pn;
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.18, 1.08, 0.72), smoothstep(0.55, 0.75, vn(vWp * 0.02 + 7.0)) * 0.7);`);
    };
    return mat;
  }

  // Procedural sky: gradient, haze, sun glow and drifting clouds
  function skyMat(lin_) {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, haze: { value: new THREE.Color() }, sunD: { value: new THREE.Vector3(0, 1, 0) }, sunC: { value: new THREE.Color() }, t: { value: 0 }, cl: { value: 0.4 }, lin: { value: lin_ ? 1 : 0 } },
      vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 haze; uniform vec3 sunD; uniform vec3 sunC; uniform float t; uniform float cl; uniform float lin; varying vec3 d;
        float h21(vec2 p){ return fract(sin(dot(mod(p, 289.0), vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
        void main(){
          vec3 v = normalize(d); float h = v.y;
          vec3 c = mix(mid, top, pow(clamp(h, 0.0, 1.0), 0.5));
          c = mix(haze, c, smoothstep(0.0, 0.2, h));
          float s = max(dot(v, sunD), 0.0);
          c += sunC * (pow(s, 5.0) * 0.16 + pow(s, 36.0) * 0.32 + pow(s, 1800.0) * 7.0);
          if (h > 0.0) {
            vec2 p = v.xz / (h + 0.2) * 1.25 + vec2(t * 0.012, t * 0.004);
            float n = vn(p) * 0.55 + vn(p * 2.1) * 0.28 + vn(p * 4.4) * 0.17;
            float m = smoothstep(1.0 - cl, 1.0 - cl + 0.22, n) * smoothstep(0.0, 0.14, h);
            vec3 cc = mix(vec3(0.5, 0.5, 0.6) * (0.5 + 0.5 * haze), vec3(1.0, 0.97, 0.92), 0.35 + 0.65 * vn(p * 3.0 + 3.0));
            cc += sunC * pow(s, 6.0) * 0.55;
            c = mix(c, cc, m * 0.88);
          } else c = mix(haze, haze * 0.55, clamp(-h * 5.0, 0.0, 1.0));
          if (lin > 0.5) c = pow(c, vec3(2.2));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
  }
  function setSky(m, top, mid, haze, sd, sc, cl) {
    const u = m.uniforms;
    u.top.value.set(top); u.mid.value.set(mid); u.haze.value.set(haze); u.sunD.value.copy(sd); u.sunC.value.set(sc); u.cl.value = cl;
  }
  function makeEnv(slot) { // sky reflections (PMREM) for the paint, glass and tarmac
    if (envRTs[slot]) envRTs[slot].dispose();
    envRTs[slot] = pmrem.fromScene(envScene, 0, 0.1, 1000);
    return envRTs[slot].texture;
  }
  function makeRig(sc) { // sun with soft shadows + sky/ground fill light
    const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.3), sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 420 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
    sc.add(hemi, sun, sun.target);
    return { hemi, sun, dir: new THREE.Vector3(0, 1, 0) };
  }
  function followSun(rg, p) { // keep the shadow box around the car being drawn
    const x = Math.round(p.x / 2) * 2, z = Math.round(p.z / 2) * 2;
    rg.sun.target.position.set(x, 0, z);
    rg.sun.position.set(x + rg.dir.x * 160, rg.dir.y * 160, z + rg.dir.z * 160);
  }
  function disposeTree(o) {
    o.traverse((q) => {
      if (q.geometry) q.geometry.dispose();
      [].concat(q.material || []).forEach((m) => { if (m.map) m.map.dispose(); if (m.bumpMap) m.bumpMap.dispose(); m.dispose(); });
    });
  }

  // Merge several shapes into one geometry with baked (linear) vertex colours
  function merge(parts) {
    const pp = [], nn = [], cc = [], c = new THREE.Color();
    parts.forEach(([geo, hex, m]) => {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      if (m) g.applyMatrix4(m);
      c.set(hex).convertSRGBToLinear();
      const p = g.attributes.position.array, n = g.attributes.normal.array;
      for (let i = 0; i < p.length; i++) { pp.push(p[i]); nn.push(n[i]); }
      for (let i = 0; i < p.length / 3; i++) cc.push(c.r, c.g, c.b);
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(pp, 3));
    out.setAttribute("normal", new THREE.Float32BufferAttribute(nn, 3));
    out.setAttribute("color", new THREE.Float32BufferAttribute(cc, 3));
    return out;
  }
  // items: [x, y, z, rotY, sx, sy, sz, colourHex?]
  function inst(geo, mat, items, cast) {
    const m = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((a, i) => {
      _d.position.set(a[0], a[1], a[2]); _d.rotation.set(0, a[3] || 0, 0);
      _d.scale.set(a[4] || 1, a[5] || a[4] || 1, a[6] || a[4] || 1); _d.updateMatrix();
      m.setMatrixAt(i, _d.matrix);
      if (a[7] !== undefined) m.setColorAt(i, _c.set(a[7]).convertSRGBToLinear());
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.frustumCulled = false; m.castShadow = !!cast; m.receiveShadow = true;
    return m;
  }

  // A closed ring of mountains / hills (one mesh, vertex colours by height)
  function ridge(rad, hMin, hMax, lowHex, highHex, seed, snowHex, hazeHex) {
    const SEG = 160, ROWS = 4, pos = [], col = [], idx = [], lo = lin(lowHex), hi = lin(highHex), sn = snowHex ? lin(snowHex) : null, hz = hazeHex ? lin(hazeHex) : null, c = new THREE.Color();
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2, k = i % SEG;
      const n = 0.5 + 0.5 * (Math.sin(a * 3 + seed) * 0.4 + Math.sin(a * 7 + seed * 2.3) * 0.28 + Math.sin(a * 13 + seed * 4.1) * 0.18 + (hash(k * 7.7 + seed * 31) - 0.5) * 0.55);
      const ht = hMin + (hMax - hMin) * Math.max(0, Math.min(1, n));
      for (let r = 0; r <= ROWS; r++) {
        const f = r / ROWS, y = -14 + (ht + 14) * f;
        pos.push(Math.cos(a) * rad, y, Math.sin(a) * rad);
        c.copy(lo).lerp(hi, Math.pow(f, 0.8));
        if (sn && y > hMax * 0.6) c.lerp(sn, Math.min(1, (y - hMax * 0.6) / (hMax * 0.18)));
        if (hz) c.lerp(hz, 0.5);
        col.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < SEG; i++) for (let r = 0; r < ROWS; r++) { const a = i * (ROWS + 1) + r, b = a + ROWS + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, std({ vertexColors: true, roughness: 1, flatShading: true, side: THREE.DoubleSide, envMapIntensity: 0.4 }));
    m.material.fog = !hz; m.frustumCulled = false;
    return m;
  }

  // Ribbon along a centre line (closed loop or open path) with UVs: asphalt, kerbs, gravel, lines
  function ribbonMaker(Pa, Ra, n, closed, group) {
    const S = [0]; for (let i = 0; i < n; i++) S.push(S[i] + Pa[i].distanceTo(Pa[closed ? (i + 1) % n : i + 1]));
    const tile = S[n] / Math.max(1, Math.round(S[n] / 16)), tmp = new THREE.Color();
    return function (a, b, y, mat, colorFn, off, vt) {
      const pos = [], col = [], uv = [], idx = [], vl = vt || tile;
      for (let i = 0; i < n; i++) {
        const hex = colorFn ? colorFn(i) : 0xffffff;
        if (hex === null) continue;
        const j = closed ? (i + 1) % n : i + 1, base = pos.length / 3;
        tmp.set(hex).convertSRGBToLinear();
        [[i, a, 0, S[i]], [i, b, 1, S[i]], [j, a, 0, S[i + 1]], [j, b, 1, S[i + 1]]].forEach(([k, o, u, s]) => {
          pos.push(Pa[k].x + Ra[k].x * o, y, Pa[k].z + Ra[k].z * o);
          col.push(tmp.r, tmp.g, tmp.b); uv.push(u, s / vl);
        });
        idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      mat.vertexColors = !!colorFn;
      if (off) { mat.polygonOffset = true; mat.polygonOffsetFactor = mat.polygonOffsetUnits = -off; }
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true;
      group.add(m);
      return m;
    };
  }

  // Tree kinds (merged into one geometry each, drawn as InstancedMesh)
  function treeGeo(kind) {
    const trunk = new THREE.CylinderGeometry(0.22, 0.4, 3, 7);
    if (kind === "pine") {
      return merge([[trunk, 0x4a3524, mx(0, 1.5, 0)], [new THREE.ConeGeometry(2.5, 3.6, 9), 0x1f5a37, mx(0, 4.0, 0)], [new THREE.ConeGeometry(2, 3.2, 9), 0x287044, mx(0, 5.9, 0)], [new THREE.ConeGeometry(1.4, 2.8, 9), 0x2f7d4c, mx(0, 7.6, 0)]]);
    }
    if (kind === "round") {
      const b = (r) => new THREE.IcosahedronGeometry(r, 1);
      return merge([[trunk, 0x5a4030, mx(0, 1.5, 0)], [b(2.1), 0x3c8a45, mx(0, 4.6, 0)], [b(1.5), 0x4b9a50, mx(1.1, 5.6, 0.5)], [b(1.4), 0x347a3e, mx(-1.0, 5.3, -0.6)], [b(1.2), 0x58a85a, mx(0.1, 6.5, 0.2)]]);
    }
    // desert: a cactus
    return merge([[new THREE.CylinderGeometry(0.4, 0.45, 4, 8), 0x4a8a4a, mx(0, 2, 0)], [new THREE.SphereGeometry(0.4, 8, 6), 0x4a8a4a, mx(0, 4, 0)],
      [new THREE.CylinderGeometry(0.25, 0.25, 1.4, 7), 0x4a8a4a, mx(0.85, 2.3, 0, 0, 0, 0)], [new THREE.CylinderGeometry(0.25, 0.25, 1.1, 7), 0x4a8a4a, mx(0.6, 1.6, 0, 0, 0, 1.57)],
      [new THREE.CylinderGeometry(0.25, 0.25, 1.1, 7), 0x4a8a4a, mx(-0.6, 2.2, 0, 0, 0, 1.57)], [new THREE.CylinderGeometry(0.25, 0.25, 1.2, 7), 0x4a8a4a, mx(-1.15, 2.8, 0)]]);
  }
  function rockGeo() { const g = new THREE.IcosahedronGeometry(1, 1); g.scale(1.3, 0.7, 1); g.translate(0, 0.35, 0); return merge([[g, 0xb59a74]]); }

  // Pooled particles (tyre smoke, dust) + skid marks, one set per scene. Nothing is allocated per frame.
  function makeFx(parent) {
    const NP = 220, NS = 700, Y = 0.1;
    const pos = new Float32Array(NP * 3), col = new Float32Array(NP * 3), sz = new Float32Array(NP), al = new Float32Array(NP);
    const vel = new Float32Array(NP * 3), life = new Float32Array(NP), mxl = new Float32Array(NP), a0 = new Float32Array(NP), gr = new Float32Array(NP);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aCol", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sz, 1));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(al, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uScale: { value: 600 } },
      vertexShader: "attribute vec3 aCol; attribute float aSize; attribute float aAlpha; varying float vA; varying vec3 vC; uniform float uScale; void main(){ vA = aAlpha; vC = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uScale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }",
      fragmentShader: "varying float vA; varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.05, d) * vA; if (a < 0.01) discard; gl_FragColor = vec4(vC, a); }",
    });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 3;
    const sp = new Float32Array(NS * 12), sidx = [];
    for (let i = 0; i < NS; i++) sidx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(sp, 3)); sg.setIndex(sidx);
    const sm = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x050506, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    sm.frustumCulled = false; sm.renderOrder = 2;
    parent.add(sm, pts);
    let ph = 0, sh = 0, dirty = false;
    const lx = new Float32Array(16), lz = new Float32Array(16), lon = new Uint8Array(16);
    return {
      mat,
      emit(x, y, z, vx, vy, vz, size, grow, ttl, r, g, b, a) {
        const i = ph; ph = (ph + 1) % NP;
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
        col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b; sz[i] = size; gr[i] = grow; life[i] = mxl[i] = ttl; a0[i] = a; al[i] = a;
      },
      update(dt) {
        for (let i = 0; i < NP; i++) {
          if (life[i] <= 0) continue;
          life[i] -= dt;
          if (life[i] <= 0) { sz[i] = 0; al[i] = 0; continue; }
          const k = Math.max(0, 1 - dt * 1.8);
          pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
          vel[i * 3] *= k; vel[i * 3 + 1] *= k; vel[i * 3 + 2] *= k;
          sz[i] += gr[i] * dt; al[i] = a0[i] * (life[i] / mxl[i]);
        }
        geo.attributes.position.needsUpdate = geo.attributes.aSize.needsUpdate = geo.attributes.aAlpha.needsUpdate = geo.attributes.aCol.needsUpdate = true;
        if (dirty) { sg.attributes.position.needsUpdate = true; dirty = false; }
      },
      skid(id, x, z) { // extend a rubber line from this wheel's last point
        if (lon[id]) {
          const dx = x - lx[id], dz = z - lz[id], l = Math.hypot(dx, dz);
          if (l < 0.15) return;
          if (l < 8) {
            const nx = (-dz / l) * 0.14, nz = (dx / l) * 0.14, i = sh * 12;
            sp[i] = lx[id] + nx; sp[i + 1] = Y; sp[i + 2] = lz[id] + nz; sp[i + 3] = lx[id] - nx; sp[i + 4] = Y; sp[i + 5] = lz[id] - nz;
            sp[i + 6] = x + nx; sp[i + 7] = Y; sp[i + 8] = z + nz; sp[i + 9] = x - nx; sp[i + 10] = Y; sp[i + 11] = z - nz;
            sh = (sh + 1) % NS; dirty = true;
          }
        }
        lx[id] = x; lz[id] = z; lon[id] = 1;
      },
      skidEnd(id) { lon[id] = 0; },
      clear() { sp.fill(0); sz.fill(0); al.fill(0); life.fill(0); lon.fill(0); dirty = true; },
    };
  }

  // Per-map look: sun direction/colour/strength, cloud cover, fog, trees, distant hills
  const MAPX = [
    { sun: [-0.7, 0.3, -0.55], sc: 0xffb070, si: 2.3, hemi: 0.32, cl: 0.45, fogD: 0.0012, tree: "round", hill: [0x3a4a6e, 0x8e7aa6], hh: [26, 66], snow: 0 },
    { sun: [0.35, 0.8, -0.4], sc: 0xfff0d8, si: 2.5, hemi: 0.34, cl: 0.32, fogD: 0.001, tree: "desert", hill: [0x9a7a52, 0xd6b47e], hh: [18, 54], snow: 0 },
    { sun: [0.5, 0.2, 0.65], sc: 0xffa070, si: 1.9, hemi: 0.3, cl: 0.6, fogD: 0.0014, tree: "pine", hill: [0x33403f, 0x8f95ab], hh: [80, 210], snow: 0xf0f3fa },
    { sun: [-0.3, 0.22, 0.75], sc: 0xff9460, si: 2.3, hemi: 0.3, cl: 0.4, fogD: 0.0011, tree: "round", hill: [0x3d4b66, 0x9a86a0], hh: [34, 92], snow: 0 },
  ];

  function buildGate(label, lights) {
    const gate = new THREE.Group(), steel = std({ color: 0x4a5160, roughness: 0.5, metalness: 0.7 });
    const part = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m || steel); o.position.set(x, y, z); o.castShadow = true; gate.add(o); return o; };
    for (const px of [-HALF - 2.2, HALF + 2.2]) { part(0.9, 7.4, 0.9, px, 3.7, 0); part(1.7, 0.4, 1.7, px, 0.2, 0); }
    part(HALF * 2 + 5.2, 1.5, 0.9, 0, 7.3, 0);
    const bt = bannerTex(1024, 128, "#0f1530", label, "#ffffff", "#c23b3b"), bm = std({ map: bt, emissive: 0xffffff, emissiveMap: bt, emissiveIntensity: 0.4, roughness: 0.6 });
    for (const s of [1, -1]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + 4.6, 1.3), bm); b.position.set(0, 7.3, s * 0.47); b.rotation.y = s > 0 ? 0 : Math.PI; gate.add(b); }
    if (lights) {
      part(6.4, 1.0, 0.8, 0, 6.0, 0.1, std({ color: 0x111218, roughness: 0.5 }));
      startMats = [];
      for (let i = 0; i < 5; i++) {
        const m = new THREE.MeshBasicMaterial({ color: lin(0x2a0606) }), s = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8), m);
        s.position.set((i - 2) * 1.15, 6.0, 0.55); gate.add(s); startMats.push(m);
      }
      lastLit = -1;
    }
    return gate;
  }
  function buildStand(W, D, H) { // grandstand facing +z: concrete wedge, crowd, roof canopy, front board
    const g = new THREE.Group(), conc = std({ color: 0x8b8f98, roughness: 1 });
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(D, 0); sh.lineTo(D, H); sh.lineTo(0, 0.9); sh.lineTo(0, 0);
    const bg = new THREE.ExtrudeGeometry(sh, { depth: W, bevelEnabled: false }); bg.translate(0, 0, -W / 2); bg.rotateY(Math.PI / 2);
    const body = new THREE.Mesh(bg, conc); body.castShadow = body.receiveShadow = true; g.add(body);
    const phi = Math.atan2(H - 0.9, D), len = Math.hypot(D, H - 0.9), my = (0.9 + H) / 2, mz = -D / 2;
    const crowd = new THREE.Mesh(new THREE.PlaneGeometry(W, len), std({ map: crowdTex(), roughness: 1 }));
    crowd.position.set(0, my + 0.05, mz); crowd.rotation.x = phi - Math.PI / 2; crowd.receiveShadow = true; g.add(crowd);
    const ny = Math.cos(phi), nz = Math.sin(phi), uy = Math.sin(phi), uz = -Math.cos(phi), cy = my + ny * 3.4, cz = mz + nz * 3.4;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 1, len + 2.5, 0.25), std({ color: 0xe6e9ef, roughness: 0.7 }));
    roof.position.set(0, cy, cz); roof.rotation.x = phi - Math.PI / 2; roof.castShadow = true; g.add(roof);
    const post = std({ color: 0x5a606c, roughness: 0.6, metalness: 0.6 });
    for (const e of [-1, 1]) for (const sx of [-W / 2 + 0.4, -W / 6, W / 6, W / 2 - 0.4]) {
      const py = cy + uy * e * (len / 2 + 1.1), pz = cz + uz * e * (len / 2 + 1.1), p = new THREE.Mesh(new THREE.BoxGeometry(0.3, py, 0.3), post);
      p.position.set(sx, py / 2, pz); g.add(p);
    }
    const bt = bannerTex(1024, 64, "#c23b3b", "TURBO   NITRO   APEX   TURBO", "#ffffff", "#8c1f1f", 0.7); bt.repeat.set(2.4, 1);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(W, 0.9), std({ map: bt, roughness: 0.6 }));
    wall.position.set(0, 0.45, 0.35); g.add(wall);
    return g;
  }
  function buildPit(W) { // pit garages: shutters, signage, control tower
    const g = new THREE.Group(), tex = ctex(1024, 128, (c, w, h) => {
      c.fillStyle = "#d9dde4"; c.fillRect(0, 0, w, h); c.fillStyle = "#1c2030"; c.fillRect(0, 0, w, h * 0.22);
      const n = 8, cw = w / n, cols = ["#c23b3b", "#3f7fd6", "#e0b83a", "#45b36a"];
      for (let i = 0; i < n; i++) {
        const x = i * cw;
        c.fillStyle = "#12141c"; c.fillRect(x + cw * 0.1, h * 0.3, cw * 0.8, h * 0.7);
        c.fillStyle = cols[i % 4]; c.fillRect(x + cw * 0.1, h * 0.3, cw * 0.8, h * 0.2);
        c.fillStyle = "#8a90a0"; for (let k = 0; k < 4; k++) c.fillRect(x + cw * 0.1, h * (0.52 + k * 0.045), cw * 0.8, 2);
        c.fillStyle = "#fff"; c.font = "bold 22px Arial, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(String(i + 1), x + cw / 2, h * 0.11);
      }
    });
    const wall = std({ color: 0xcfd3da, roughness: 0.9 }), front = std({ map: tex, roughness: 0.8 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(W, 4.2, 7), [wall, wall, std({ color: 0x9aa0aa, roughness: 0.9 }), wall, front, wall]);
    b.position.set(0, 2.1, -3.5); b.castShadow = b.receiveShadow = true; g.add(b);
    const tw = new THREE.Mesh(new THREE.BoxGeometry(9, 3, 5), [wall, wall, wall, wall, phys({ color: 0x0b1118, roughness: 0.05, metalness: 0.4, clearcoat: 1, envMapIntensity: 1.6 }), wall]);
    tw.position.set(W * 0.22, 5.7, -3.5); tw.castShadow = true; g.add(tw);
    const awn = new THREE.Mesh(new THREE.BoxGeometry(W, 0.2, 2.2), std({ color: 0xe6e9ef, roughness: 0.7 }));
    awn.position.set(0, 3.9, 1.1); awn.castShadow = true; g.add(awn);
    return g;
  }

  // ---------- Scene ----------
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
    _d = new THREE.Object3D(); _c = new THREE.Color();
    pmrem = new THREE.PMREMGenerator(renderer);
    envScene = new THREE.Scene(); envSky = skyMat(true);
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), envSky));

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x6a7fc8);
    scene.fog = new THREE.FogExp2(0x7d8fd0, 0.0012);
    rig = makeRig(scene);
    dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat(false));
    dome.renderOrder = -10; dome.frustumCulled = false;
    scene.add(dome);
    domeMat = dome.material;
    fxR = makeFx(scene);

    trackGroup = new THREE.Group();
    scene.add(trackGroup);
    buildTrack();
    builtMap = mapIdx;
    cams = [0, 1].map(() => new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 2400));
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
    const M = MAPS[mapIdx], X = MAPX[mapIdx];
    while (trackGroup.children.length) { const o = trackGroup.children[0]; trackGroup.remove(o); disposeTree(o); }
    T = []; R = [];
    delete profs.limit; delete profs.god; // rival speed profiles belong to one track
    { const gc = new THREE.Color(M.ground[0]); dustC = [gc.r * 0.5 + 0.4, gc.g * 0.5 + 0.35, gc.b * 0.5 + 0.3]; }
    rig.dir.set(X.sun[0], X.sun[1], X.sun[2]).normalize();
    setSky(domeMat, M.sky[0], M.sky[1], M.fog, rig.dir, X.sc, X.cl);
    setSky(envSky, M.sky[0], M.sky[1], M.fog, rig.dir, X.sc, X.cl);
    scene.environment = makeEnv("race");
    scene.background.copy(lin(M.fog)); scene.fog.color.copy(lin(M.fog)); scene.fog.density = X.fogD;
    rig.sun.color.copy(lin(X.sc)); rig.sun.intensity = X.si;
    rig.hemi.color.copy(lin(M.sky[1]).lerp(lin(M.sky[0]), 0.5)); rig.hemi.groundColor.copy(lin(M.ground[0])); rig.hemi.intensity = X.hemi;

    const curve = new THREE.CatmullRomCurve3(M.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, "centripetal");
    P = curve.getSpacedPoints(N).slice(0, N);
    for (let i = 0; i < N; i++) {
      const t = P[(i + 1) % N].clone().sub(P[(i + N - 1) % N]).setY(0).normalize();
      T.push(t);
      R.push(new THREE.Vector3(-t.z, 0, t.x));
    }
    bounds = { x0: Math.min(...P.map((p) => p.x)), x1: Math.max(...P.map((p) => p.x)), z0: Math.min(...P.map((p) => p.z)), z1: Math.max(...P.map((p) => p.z)) };
    let LEN = 0; for (let i = 0; i < N; i++) LEN += P[i].distanceTo(P[(i + 1) % N]);
    const ds = LEN / N, K1 = 0.3, curv = [], out = [];
    for (let i = 0; i < N; i++) { // how sharp is the corner here, and which side is the outside?
      const a = T[(i + N - 4) % N], b = T[(i + 4) % N];
      curv.push(Math.abs(a.x * b.z - a.z * b.x));
      out.push((b.x - a.x) * R[i].x + (b.z - a.z) * R[i].z > 0 ? -1 : 1);
    }
    const clear = (x, z, r, i0) => { // is (x, z) at least r metres from every part of the track that is not next to index i0?
      for (let j = 0; j < N; j++) {
        if (Math.min(Math.abs(j - i0), N - Math.abs(j - i0)) < 14) continue;
        if ((P[j].x - x) ** 2 + (P[j].z - z) ** 2 < r * r) return false;
      }
      return true;
    };
    const occ = []; // circles taken by grandstands and pits

    // Ground
    const gt = grassTex(M.ground[0], M.ground[1]); gt.repeat.set(3200 / 14, 3200 / 14);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(3200, 3200), patchy(std({ map: gt, roughness: 1 })));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    trackGroup.add(ground);
    trackGroup.add(ridge(650, X.hh[0], X.hh[1], X.hill[0], X.hill[1], mapIdx * 1.7 + 1, X.snow));
    trackGroup.add(ridge(950, X.hh[0] * 1.5, X.hh[1] * 1.4, X.hill[0], X.hill[1], mapIdx * 2.9 + 4, X.snow));

    // Road, kerbs, edge lines, gravel traps
    const rb = ribbonMaker(P, R, N, true, trackGroup), at = asphaltTex(), gv = gravelTex();
    rb(-HALF, HALF, 0.05, std({ map: at, bumpMap: at, bumpScale: 1.2, roughness: 0.86 }));
    const kerb = std({ roughness: 0.55 });
    rb(-HALF - 1.2, -HALF, 0.07, kerb, (i) => (i % 4 < 2 ? 0xc23b3b : 0xeeeeee), 2);
    rb(HALF, HALF + 1.2, 0.07, kerb, (i) => (i % 4 < 2 ? 0xc23b3b : 0xeeeeee), 2);
    rb(-HALF + 0.5, -HALF + 0.9, 0.09, kerb, () => 0xe8e8ee, 3);
    rb(HALF - 0.9, HALF - 0.5, 0.09, kerb, () => 0xe8e8ee, 3);
    rb(-0.15, 0.15, 0.09, kerb, (i) => (i % 6 < 3 ? 0xe8e8ee : null), 3);
    const gMat = std({ map: gv, bumpMap: gv, bumpScale: 1.5, roughness: 1 });
    for (const s of [-1, 1]) rb(s > 0 ? HALF + 1.2 : -HALF - 7.2, s > 0 ? HALF + 7.2 : -HALF - 1.2, 0.035, gMat, (i) => (out[i] === s && curv[i] > K1 ? 0xffffff : null), 1, 6);

    // Starting grid boxes
    const gtx = gridTex(), gm = std({ map: gtx, transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), gpl = new THREE.PlaneGeometry(2.6, 5.2);
    for (let k = 0; k < 4; k++) {
      const idx = N - 4 - Math.floor(k / 2) * 3, lane = k % 2 ? 3.4 : -3.4, b = new THREE.Mesh(gpl, gm);
      b.rotation.x = -Math.PI / 2; // flat on the road
      const holder = new THREE.Group(); holder.add(b);
      holder.position.set(P[idx].x + R[idx].x * lane, 0.09, P[idx].z + R[idx].z * lane); holder.rotation.y = Math.atan2(-T[idx].x, -T[idx].z);
      trackGroup.add(holder);
    }

    // Start / finish line and gantry with start lights
    const cc = ctex(256, 32, (g) => { for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? "#f4f4f4" : "#15151a"; g.fillRect(i * 8, j * 8, 8, 8); } });
    cc.wrapS = cc.wrapT = THREE.ClampToEdgeWrapping;
    const gate = buildGate("START / FINISH", true);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, 2.4), std({ map: cc, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    line.rotation.x = -Math.PI / 2; line.position.y = 0.1; line.receiveShadow = true;
    gate.add(line);
    gate.position.copy(P[0]);
    gate.rotation.y = Math.atan2(-T[0].x, -T[0].z);
    trackGroup.add(gate);

    // Grandstands (with painted crowds) and the pit complex
    const place = (i, sd, front, size, make) => {
      const dx = R[i].x * sd, dz = R[i].z * sd, x = P[i].x + dx * front, z = P[i].z + dz * front, cx = x + dx * size[1] / 2, cz = z + dz * size[1] / 2;
      if (!clear(cx, cz, size[0] * 0.6 + 6, i) || occ.some((o) => (o[0] - cx) ** 2 + (o[1] - cz) ** 2 < (o[2] + size[0] * 0.6) ** 2)) return false;
      const o = make(); o.position.set(x, 0, z); o.rotation.y = Math.atan2(-dx, -dz); trackGroup.add(o);
      occ.push([cx, cz, size[0] * 0.6]);
      return true;
    };
    place(0, 1, HALF + 15, [34, 12], () => buildStand(34, 12, 8));
    place(0, -1, HALF + 14, [44, 7], () => buildPit(44));
    [0.25, 0.5, 0.75].forEach((f) => {
      let bi = Math.floor(N * f);
      for (let d = -12; d <= 12; d++) { const j = (Math.floor(N * f) + d + N) % N; if (curv[j] < curv[bi]) bi = j; }
      if (!place(bi, 1, HALF + 15, [34, 12], () => buildStand(34, 12, 8))) place(bi, -1, HALF + 15, [34, 12], () => buildStand(34, 12, 8));
    });

    // Barriers: tyre walls on the outside of corners, crash barrier + advert boards elsewhere; lamp posts
    const arm = [], tyr = [], hb = [[], [], []], lamps = [], halos = [], kH = Math.max(1, Math.round(5 / ds));
    for (let i = 0; i < N; i++) for (const sd of [-1, 1]) {
      const hard = out[i] === sd && curv[i] > K1, off = hard ? HALF + 8.4 : HALF + 10;
      const dx = R[i].x * sd, dz = R[i].z * sd, x = P[i].x + dx * off, z = P[i].z + dz * off;
      if (!clear(x, z, 12, i)) continue;
      if (hard) {
        const m = Math.max(1, Math.round(ds / 0.85));
        for (let q = 0; q < m; q++) {
          const a = (q / m - 0.5 + 0.5 / m) * ds;
          for (let l = 0; l < 3; l++) tyr.push([x + T[i].x * a, 0.15 + l * 0.3, z + T[i].z * a, 0, 1, 1, 1, [0x1a1a1e, 0xe8e8ea, 0xc23b3b][((i >> 1) + l) % 3]]);
        }
      } else {
        arm.push([x, 0, z, Math.atan2(T[i].x, T[i].z), 1, 1, ds * 1.02]);
        if (i % kH === 0 && curv[i] < 0.2 && !occ.some((o) => (o[0] - x) ** 2 + (o[1] - z) ** 2 < o[2] * o[2]))
          hb[Math.floor(i / kH) % 3].push([x + dx * 0.9, 0.95, z + dz * 0.9, Math.atan2(-dx, -dz), kH * ds, 1.4, 1]);
      }
      if (i % 14 === 0 && curv[i] < 0.2 && !hard && !occ.some((o) => (o[0] - x) ** 2 + (o[1] - z) ** 2 < o[2] * o[2])) {
        const lx = P[i].x + dx * (HALF + 6.8), lz = P[i].z + dz * (HALF + 6.8);
        lamps.push([lx, 0, lz, Math.atan2(-dx, -dz)]); halos.push([lx - dx * 3, 8.7, lz - dz * 3]);
      }
    }
    if (arm.length) trackGroup.add(inst(merge([bx(0.07, 0.3, 1, 0xb8bcc4, 0, 0.66, 0), bx(0.1, 0.1, 1, 0x9aa0aa, 0, 0.5, 0), bx(0.14, 0.78, 0.14, 0x6a6f78, 0, 0.39, 0)]), std({ vertexColors: true, metalness: 0.6, roughness: 0.45 }), arm, true));
    if (tyr.length) trackGroup.add(inst(merge([[new THREE.CylinderGeometry(0.42, 0.42, 0.3, 12), 0xffffff]]), std({ vertexColors: true, roughness: 0.9 }), tyr, true));
    hb.forEach((list, v) => {
      if (!list.length) return;
      const t = [["#c23b3b", "TURBO", "#fff", "#8c1f1f"], ["#1f5fc4", "NITRO", "#ffe14a", "#174a9a"], ["#14161c", "APEX", "#19f2ff", "#262a36"]][v];
      const tx = bannerTex(512, 128, t[0], t[1], t[2], t[3], 0.6);
      trackGroup.add(inst(new THREE.PlaneGeometry(1, 1), std({ map: tx, roughness: 0.7, side: THREE.DoubleSide }), list, false));
    });
    if (lamps.length) {
      trackGroup.add(inst(merge([bx(0.3, 9, 0.3, 0x4a4f5c, 0, 4.5, 0), bx(0.22, 0.22, 3.2, 0x4a4f5c, 0, 9, 1.5)]), std({ vertexColors: true, metalness: 0.5, roughness: 0.55 }), lamps, true));
      trackGroup.add(inst(new THREE.BoxGeometry(0.9, 0.18, 0.5), basic({ color: 0xfff0c0 }), halos.map((h) => [h[0], 8.85, h[2], 0]), false));
      const gl = new THREE.SphereGeometry(1.3, 10, 8), glm = new THREE.MeshBasicMaterial({ color: lin(0xffd890), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });
      const hm = inst(gl, glm, halos, false); hm.receiveShadow = false; trackGroup.add(hm);
    }

    // Trees / cacti / rocks away from the road, planted as instances
    const items = [[], []], kinds = X.tree === "desert" ? ["desert", "rock"] : [X.tree, X.tree];
    const tints = X.tree === "pine" ? [0xffffff, 0xd8e8d8, 0xe8f2e0] : [0xffffff, 0xf2e0c0, 0xd8f0d0, 0xffe6b0];
    for (let tries = 0, placed = 0; tries < 2200 && placed < 340; tries++) {
      const far = placed > 200, rr = far ? 330 + Math.random() * 280 : 330 * Math.random(), a = Math.random() * 6.283;
      const tx = far ? Math.cos(a) * rr : (Math.random() * 2 - 1) * 330, tz = far ? Math.sin(a) * rr : (Math.random() * 2 - 1) * 330;
      let near = Infinity;
      for (let i = 0; i < N; i++) near = Math.min(near, (P[i].x - tx) ** 2 + (P[i].z - tz) ** 2);
      if (near < 20 * 20 || occ.some((o) => (o[0] - tx) ** 2 + (o[1] - tz) ** 2 < (o[2] + 10) ** 2)) continue;
      const s = 0.8 + Math.random() * 0.9, k = X.tree === "desert" ? (Math.random() < 0.35 ? 0 : 1) : 0;
      items[k].push([tx, 0, tz, Math.random() * 6.283, k && X.tree === "desert" ? s * 1.4 : s, k && X.tree === "desert" ? s * 1.4 : s, k && X.tree === "desert" ? s * 1.4 : s, tints[(Math.random() * tints.length) | 0]]);
      placed++;
    }
    const tmat = std({ vertexColors: true, roughness: 0.95 });
    items.forEach((list, k) => { if (list.length) trackGroup.add(inst(k ? rockGeo() : treeGeo(kinds[0]), tmat, list, true)); });
  }

  // ---------- Cars: extruded bodies, clearcoat paint, spoked alloy wheels, light glow ----------
  let dustC = [0.6, 0.55, 0.45], CMats = null;
  const CD = { L: 4.5, W: 1.95, WB: 2.7, WR: 0.38, ride: 0.27, nose: 0.46, hoodF: 0.68, belt: 0.84, tail: 0.88, H: 1.22, cab: [-0.4, 0.4, 1.0, 1.95] };
  const HD = { L: 4.9, W: 2.1, WB: 2.8, WR: 0.4, ride: 0.2, nose: 0.36, hoodF: 0.48, belt: 0.74, tail: 0.88, H: 1.08, cab: [-1.15, -0.4, 0.3, 1.45] };
  const carGeoCache = {}, wheelCache = {};

  // Smooth shading only across edges flatter than `deg` (flat flanks, round curves)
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
      const key = `${Math.round(p[i * 3] * 1000)},${Math.round(p[i * 3 + 1] * 1000)},${Math.round(p[i * 3 + 2] * 1000)}`;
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
  function extrudeSide(shape, width, bevel, seg) { // side profile (x along car, y up) -> body with the front at -z
    const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.01, width - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: Math.min(0.035, bevel * 0.4), bevelSegments: seg || 4, curveSegments: 14, steps: 1 });
    g.translate(0, 0, -(width - bevel * 2) / 2);
    g.rotateY(-Math.PI / 2);
    return g;
  }
  function taper(g, L, yFrom, yTo, ends, top) { // narrow toward nose/tail, roll the shoulders in
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i), y = p.getY(i), e = Math.pow(Math.min(1, Math.abs(z) / (L / 2)), 3), t = Math.max(0, Math.min(1, (y - yFrom) / (yTo - yFrom)));
      p.setX(i, p.getX(i) * (1 - ends * e - top * t * t));
    }
  }
  const widthAt = (d, z) => (d.W / 2) * (1 - 0.1 * Math.pow(Math.min(1, Math.abs(z) / (d.L / 2)), 3));
  function bodyShape(d) {
    const f = -d.L / 2, r = d.L / 2, wf = -d.WB / 2, wr = d.WB / 2, ay = d.WR, ar = d.WR + 0.08, sill = d.ride;
    const del = Math.asin(Math.max(-0.9, Math.min(0.9, (ay - sill) / ar)));
    const s = new THREE.Shape();
    s.moveTo(f + 0.18, sill + 0.03);
    s.quadraticCurveTo(f - 0.01, sill + 0.06, f + 0.01, d.nose);
    s.quadraticCurveTo(f + 0.04, d.hoodF + 0.02, f + 0.38, d.hoodF);
    s.quadraticCurveTo(d.cab[0] - 0.4, d.belt + 0.01, d.cab[0], d.belt);
    s.lineTo(d.cab[3], d.belt);
    s.quadraticCurveTo(r - 0.25, Math.max(d.belt, d.tail) + 0.01, r - 0.04, d.tail);
    s.quadraticCurveTo(r + 0.03, (d.tail + sill) / 2, r - 0.14, sill + 0.03);
    s.lineTo(wr + ar * Math.cos(del), sill);
    s.absarc(wr, ay, ar, -del, Math.PI + del, false);
    s.lineTo(wf + ar * Math.cos(del), sill);
    s.absarc(wf, ay, ar, -del, Math.PI + del, false);
    s.lineTo(f + 0.18, sill + 0.03);
    return s;
  }
  function cabinShape(d, lift) {
    const [a, b, c, e] = d.cab, H = d.H + lift, y0 = d.belt - 0.03, s = new THREE.Shape();
    s.moveTo(a, y0);
    s.quadraticCurveTo(a + (b - a) * 0.55, y0 + (H - y0) * 0.72, b, H);
    s.quadraticCurveTo((b + c) / 2, H + 0.05, c, H - 0.02);
    s.quadraticCurveTo(c + (e - c) * 0.45, H - (H - y0) * 0.2, e, y0);
    s.lineTo(a, y0);
    return s;
  }
  function CM() {
    if (CMats) return CMats;
    const rim = (c, r, m) => std({ color: c, roughness: r, metalness: m, side: THREE.DoubleSide });
    return (CMats = {
      glass: phys({ color: 0x0b1118, roughness: 0.05, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6 }),
      trim: std({ vertexColors: true, roughness: 0.45, metalness: 0.45 }),
      rubber: std({ color: 0x161616, roughness: 0.92, side: THREE.DoubleSide }),
      well: std({ color: 0x050505, roughness: 1, side: THREE.DoubleSide }),
      disc: std({ color: 0x8a8d92, roughness: 0.35, metalness: 0.9 }),
      head: std({ color: 0xffffff, emissive: 0xfff1d6, emissiveIntensity: 1.4, roughness: 0.1 }),
      rims: { dark: rim(0x2a2c31, 0.3, 0.9), silver: rim(0xd4d8de, 0.2, 1), carbon: rim(0x15171b, 0.25, 0.7) },
    });
  }
  function wheelGeos(R, tw, spokes) {
    const key = R + ":" + tw + ":" + spokes;
    if (wheelCache[key]) return wheelCache[key];
    const rr = R * 0.66, h = tw / 2, V = (a, b) => new THREE.Vector2(a, b);
    const tyre = new THREE.LatheGeometry([V(rr, -h * 0.92), V(R - 0.07, -h), V(R - 0.02, -h * 0.85), V(R, -h * 0.5), V(R, h * 0.5), V(R - 0.02, h * 0.85), V(R - 0.07, h), V(rr, h * 0.92)], 32);
    tyre.rotateZ(Math.PI / 2);
    const dish = new THREE.LatheGeometry([V(0, h * 0.55), V(rr * 0.25, h * 0.62), V(rr * 0.3, h * 0.4), V(rr * 0.92, h * 0.55), V(rr * 1.02, h * 0.85), V(rr * 1.02, -h * 0.8)], 28);
    dish.rotateZ(-Math.PI / 2);
    const parts = [];
    for (let i = 0; i < spokes; i++) { const sp = new THREE.BoxGeometry(0.035, rr * 0.72, rr * 0.16); sp.translate(0, rr * 0.6, 0); sp.rotateX((i / spokes) * Math.PI * 2); parts.push([sp, 0xffffff]); }
    const sp = merge(parts); sp.deleteAttribute("color");
    const disc = new THREE.CylinderGeometry(rr * 0.82, rr * 0.82, 0.03, 24); disc.rotateZ(Math.PI / 2);
    const caliper = new THREE.BoxGeometry(0.08, rr * 0.5, rr * 0.28);
    return (wheelCache[key] = { tyre, dish, sp, disc, caliper, rr, h });
  }
  function makeWheel(R, tw, side, spokes, rimMat, calMat) {
    const m = CM(), G = wheelGeos(R, tw, spokes), steer = new THREE.Group(), spin = new THREE.Group();
    steer.add(spin);
    const tyre = new THREE.Mesh(G.tyre, m.rubber); tyre.castShadow = true;
    const dish = new THREE.Mesh(G.dish, rimMat); dish.scale.x = side;
    const sp = new THREE.Mesh(G.sp, rimMat); sp.position.x = side * G.h * 0.45;
    const disc = new THREE.Mesh(G.disc, m.disc); disc.position.x = -side * 0.02;
    spin.add(tyre, dish, sp, disc);
    const cal = new THREE.Mesh(G.caliper, calMat); cal.position.set(side * 0.02, G.rr * 0.45, -G.rr * 0.35); cal.rotation.x = 0.6;
    steer.add(cal);
    return { steer, spin };
  }
  function bodyGeos(key, d) {
    if (carGeoCache[key]) return carGeoCache[key];
    const body = extrudeSide(bodyShape(d), d.W, 0.14, 5);
    taper(body, d.L, d.belt - 0.25, d.belt + 0.02, 0.1, 0.05);
    const cabW = d.W * 0.86, cabin = extrudeSide(cabinShape(d, 0), cabW, 0.08, 3);
    taper(cabin, d.L, d.belt, d.H, 0.08, 0.2);
    const roof = extrudeSide(cabinShape(d, 0.012), cabW * 0.97, 0.06, 3);
    taper(roof, d.L, d.belt, d.H, 0.08, 0.2);
    const rp = roof.attributes.position, cut = d.H - 0.07; // keep only the roof panel
    for (let i = 0; i < rp.count; i += 3) if (Math.min(rp.getY(i), rp.getY(i + 1), rp.getY(i + 2)) < cut) for (let k = 0; k < 3; k++) rp.setXYZ(i + k, 0, cut, 0);

    // small parts, merged: dark trim + wing + exhaust, wheel wells, lamps
    const f = -d.L / 2, r = d.L / 2, hy = key === "hyper", fw = widthAt(d, f + 0.3), lampY = d.nose + (d.hoodF - d.nose) * 0.55, slope = Math.atan2(d.hoodF - d.nose, 0.38);
    const gy = d.ride + (d.nose - d.ride) * 0.45, rw = widthAt(d, r - 0.2), ty = d.tail - 0.1, wing = hy ? 0.45 : 0.3, wy = d.tail + wing, wz = r - 0.3;
    const trim = [bx(d.W - 0.3, 0.06, d.L - 0.6, 0x0c0d10, 0, d.ride + 0.02, 0), bx(d.W * 0.5, (d.nose - d.ride) * 0.45, 0.2, 0x0c0d10, 0, gy, f + 0.06),
      bx(d.W * 0.86, 0.04, 0.3, 0x1b1d21, 0, d.ride + 0.02, f + 0.18), bx(d.W * 0.7, 0.08, 0.3, 0x0c0d10, 0, d.ride + 0.04, r - 0.2),
      bx(d.W * 0.92, 0.04, 0.38, 0x1b1d21, 0, wy, wz, 0.12, 0, 0)];
    if (!hy) trim.push(bx(0.52, 0.12, 0.04, 0xf2f2f0, 0, d.ride + 0.12, f - 0.03), bx(0.52, 0.12, 0.04, 0xf2f2f0, 0, (d.ride + d.tail) / 2, r + 0.04));
    const head = [], tail = [], neon = [];
    for (const sx of [-1, 1]) {
      trim.push([new THREE.BoxGeometry(0.48, 0.13, 0.34), 0x1a1c20, mx(sx * (fw - 0.42), lampY, f + 0.2, -slope * 0.6, sx * 0.12, 0)],
        bx(0.04, wing, 0.18, 0x1b1d21, sx * 0.55, d.tail + wing / 2, wz), bx(0.03, 0.16, 0.42, 0x1b1d21, sx * d.W * 0.46, wy, wz),
        bx(0.04, 0.1, d.WB - 2 * d.WR - 0.25, 0x1b1d21, sx * (d.W / 2 - 0.02), d.ride + 0.06, 0),
        bx(0.16, 0.03, 0.06, 0x0c0d10, sx * (widthAt(d, d.cab[0]) * 0.86 + 0.05), d.belt + 0.05, d.cab[0] + 0.28),
        bx(0.1, 0.11, 0.17, 0x1a1c20, sx * (widthAt(d, d.cab[0]) * 0.86 + 0.1), d.belt + 0.08, d.cab[0] + 0.3),
        [new THREE.CylinderGeometry(0.05, 0.055, 0.2, 12), 0xdfe3e8, mx(sx * 0.45, d.ride + 0.06, r - 0.05, Math.PI / 2, 0, 0)]);
      head.push(bx(0.4, 0.05, 0.36, 0xffffff, sx * (fw - 0.42), lampY + 0.01, f + 0.19, -slope * 0.6, sx * 0.12, 0));
      tail.push(bx(0.42, 0.1, 0.22, 0xffffff, sx * (rw - 0.36), ty, r - 0.04, 0, -sx * 0.15, 0));
      if (hy) neon.push(bx(0.03, 0.04, 1.8, 0x19f2ff, sx * (d.W / 2 + 0.005), d.ride + 0.1, 0), bx(0.03, 0.2, 0.03, 0x19f2ff, sx * (d.W / 2 - 0.2), d.belt + 0.4, d.cab[3] + 0.15));
    }
    if (hy) { tail.push(bx(d.W * 0.86, 0.06, 0.2, 0xffffff, 0, ty, r - 0.03)); neon.push(bx(d.W * 0.8, 0.03, 0.04, 0x19f2ff, 0, d.ride + 0.05, f + 0.03), bx(d.W + 0.1, 0.03, 0.05, 0x19f2ff, 0, wy + 0.03, wz + 0.2)); }
    const wells = [-d.WB / 2, d.WB / 2].map((z) => [new THREE.CylinderGeometry(d.WR + 0.07, d.WR + 0.07, d.W - 0.32, 18, 1, true, 0, Math.PI), 0x050505, mx(0, d.WR, z, 0, 0, Math.PI / 2)]);
    return (carGeoCache[key] = { body: crease(body, 38), cabin: crease(cabin, 38), roof: crease(roof, 38), trim: merge(trim), well: merge(wells), head: merge(head), tail: merge(tail), neon: neon.length ? merge(neon) : null, dim: { f, r, fw, lampY, rw, ty } });
  }
  function sprite(par, color, x, y, z, s, op) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: lin(color), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: op, fog: false }));
    sp.position.set(x, y, z); sp.scale.setScalar(s); par.add(sp);
    return sp;
  }

  // The Hyperion: low, wide black chrome with neon strips, a big wing and underglow
  function makeHyperCar() { return buildCar("hyper", HD, 0x0e1020, 0); }
  function makeCar(color, hyper, plane, num) {
    if (plane) return makePlane();
    if (hyper) return makeHyperCar();
    return buildCar("race", CD, color, num);
  }
  function buildCar(key, d, color, num) {
    const m = CM(), G = bodyGeos(key, d), hy = key === "hyper", g = new THREE.Group(), shell = new THREE.Group();
    g.add(shell);
    const pm = hy ? phys({ color, metalness: 0.95, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6 })
      : phys({ color, metalness: 0.55, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.2 });
    const add = (geo, mat, cast) => { const o = new THREE.Mesh(geo, mat); o.castShadow = !!cast; shell.add(o); return o; };
    add(G.body, pm, true).receiveShadow = true;
    add(G.cabin, m.glass, true); add(G.roof, pm);
    add(G.trim, m.trim, true); add(G.well, m.well); add(G.head, m.head);
    const tailMat = std({ color: 0x5a0000, emissive: 0xff1010, emissiveIntensity: 0.7, roughness: 0.2 });
    add(G.tail, tailMat);
    if (G.neon) {
      add(G.neon, new THREE.MeshBasicMaterial({ vertexColors: true }));
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(d.W + 1.8, d.L + 1.8), new THREE.MeshBasicMaterial({ map: glowTex(), color: lin(0x19f2ff), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      glow.rotation.x = -Math.PI / 2; glow.position.y = 0.06; glow.renderOrder = 1; shell.add(glow);
    }
    if (num && !hy) { // racing number roundels on the doors
      const dm = std({ map: decalTex(num, color), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), dg = new THREE.PlaneGeometry(0.55, 0.55);
      for (const sx of [-1, 1]) { const o = new THREE.Mesh(dg, dm); o.position.set(sx * (d.W / 2 + 0.012), 0.58, 0.55); o.rotation.y = sx * Math.PI / 2; shell.add(o); }
    }
    const { f, r, fw, lampY, rw, ty } = G.dim, sT = [], sH = [];
    for (const sx of [-1, 1]) {
      sT.push(sprite(shell, 0xff2a1a, sx * (rw - 0.36), ty, r + 0.12, 1.5, 0.3));
      sH.push(sprite(shell, 0xfff0c8, sx * (fw - 0.42), lampY, f - 0.15, 1.9, 0.28));
    }
    const rim = hy ? m.rims.carbon : m.rims.dark, cal = std({ color: hy ? 0x19f2ff : 0xd4202a, roughness: 0.4, metalness: 0.3 }), tw = 0.2 + d.WR * 0.25, wheels = [];
    for (const sx of [-1, 1]) for (const z of [-d.WB / 2, d.WB / 2]) {
      const w = makeWheel(d.WR, tw, sx, 7, rim, cal);
      w.steer.position.set(sx * (widthAt(d, z) - 0.06 - tw / 2), d.WR, z);
      g.add(w.steer); wheels.push({ steer: w.steer, spin: w.spin, front: z < 0 });
    }
    g.userData.fx = { shell, wheels, R: d.WR, zr: d.WB / 2, tail: tailMat, sT, bl: 0, pitch: 0 };
    return g;
  }

  // The jet: a delta-wing fighter flying a few metres above the road (Highway only)
  function makePlane() {
    const g = new THREE.Group(), body = new THREE.Group();
    body.position.y = 6;
    g.add(body);
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; body.add(m); return m; };
    const steel = phys({ color: 0xc9d1de, roughness: 0.25, metalness: 0.85, clearcoat: 0.6, envMapIntensity: 1.3 });
    const dark = std({ color: 0x2a2f3a, roughness: 0.4, metalness: 0.7 });
    const red = std({ color: 0xd64545, roughness: 0.4, metalness: 0.5 });
    const glass = phys({ color: 0x103048, roughness: 0.05, metalness: 0.9, emissive: 0x0a2a44, clearcoat: 1, envMapIntensity: 1.6 });
    const fire = basic({ color: 0xff8a2a });
    add(new THREE.CylinderGeometry(1.1, 0.8, 9, 16), steel, 0, 0, 0).rotation.x = Math.PI / 2;
    add(new THREE.ConeGeometry(0.8, 4, 16), steel, 0, 0, -6.5).rotation.x = -Math.PI / 2;
    add(new THREE.SphereGeometry(0.8, 14, 10), glass, 0, 0.8, -1.8).scale.set(0.9, 0.7, 2.2);
    add(new THREE.BoxGeometry(6, 0.15, 3.4), steel, -4, 0, 1.6).rotation.y = 0.55;
    add(new THREE.BoxGeometry(6, 0.15, 3.4), steel, 4, 0, 1.6).rotation.y = -0.55;
    add(new THREE.BoxGeometry(4.6, 0.18, 0.5), red, -4.2, 0.06, 1.8).rotation.y = 0.55;
    add(new THREE.BoxGeometry(4.6, 0.18, 0.5), red, 4.2, 0.06, 1.8).rotation.y = -0.55;
    add(new THREE.BoxGeometry(0.15, 2.4, 1.9), steel, -1, 1.4, 3.6).rotation.z = 0.2;
    add(new THREE.BoxGeometry(0.15, 2.4, 1.9), steel, 1, 1.4, 3.6).rotation.z = -0.2;
    add(new THREE.BoxGeometry(2.6, 0.12, 1.4), steel, -1.8, 0, 4.2);
    add(new THREE.BoxGeometry(2.6, 0.12, 1.4), steel, 1.8, 0, 4.2);
    [-0.7, 0.7].forEach((x) => {
      add(new THREE.CylinderGeometry(0.5, 0.6, 1.4, 14), dark, x, 0, 4.8).rotation.x = Math.PI / 2;
      add(new THREE.ConeGeometry(0.42, 3.4, 10), fire, x, 0, 6.9).rotation.x = Math.PI / 2;
      sprite(body, 0xff9a40, x, 0, 5.8, 3.2, 0.85);
    });
    return g;
  }

  // Per-frame look of a car: wheel spin + steering, nose dive, brake lights, tyre smoke / dust, skid marks
  function vis(r, dt, i) {
    const f = r.group.userData.fx;
    if (!f) return;
    const av = Math.abs(r.v), sp = (r.v * dt) / f.R, st = (r.cs || 0) * 0.5 * (av > 1 ? 1 : 0), k = Math.min(1, dt * 12);
    for (let n = 0; n < f.wheels.length; n++) {
      const w = f.wheels[n];
      w.spin.rotation.x = (w.spin.rotation.x - sp) % 6.2832;
      if (w.front) w.steer.rotation.y += (st - w.steer.rotation.y) * k;
    }
    const acc = r.pv === undefined || dt <= 0 ? 0 : (r.v - r.pv) / dt; r.pv = r.v;
    f.pitch += (Math.max(-0.05, Math.min(0.04, acc * 0.0022)) - f.pitch) * Math.min(1, dt * 6);
    f.shell.rotation.x = f.pitch;
    f.bl += ((r.cb ? 1 : 0) - f.bl) * Math.min(1, dt * 15);
    f.tail.emissiveIntensity = 0.7 + f.bl * 2.6;
    for (let n = 0; n < f.sT.length; n++) { f.sT[n].material.opacity = 0.3 + 0.7 * f.bl; f.sT[n].scale.setScalar(1.5 + 0.9 * f.bl); }
    const fx = mode === "highway" ? fxH : fxR;
    if (!fx) return;
    const ch = Math.cos(r.h), sh = Math.sin(r.h), p = r.group.position;
    const skid = !r.off && av > 8 && (r.hb || (Math.abs(r.cs || 0) > 0.8 && av > 28 && !r.rail)), dust = r.off && av > 6;
    r.emT = (r.emT || 0) - dt;
    for (let s = -1; s <= 1; s += 2) {
      const wx = p.x + ch * s * 0.95 + sh * f.zr, wz = p.z - sh * s * 0.95 + ch * f.zr, id = i * 2 + (s > 0 ? 1 : 0);
      if (skid) fx.skid(id, wx, wz); else fx.skidEnd(id);
      if (r.emT <= 0 && (skid || dust)) {
        const kick = Math.min(av, 40) * 0.06;
        if (skid) fx.emit(wx, 0.25, wz, sh * kick + rnd(-0.5, 0.5), rnd(0.4, 1), ch * kick + rnd(-0.5, 0.5), 0.9, 2.4, 0.9, 0.86, 0.86, 0.88, 0.32);
        else fx.emit(wx, 0.3, wz, sh * kick + rnd(-1.2, 1.2), rnd(0.8, 2), ch * kick + rnd(-1.2, 1.2), 1.0, 3.0, 1.0, dustC[0], dustC[1], dustC[2], 0.45);
      }
    }
    if (r.emT <= 0) r.emT = 0.04;
  }
  function startLights(n, green) { // gantry lights: red one by one during the countdown, green on GO
    const key = green ? 10 : n;
    if (key === lastLit) return;
    lastLit = key;
    startMats.forEach((m, i) => m.color.copy(lin(green ? 0x22ff55 : i < n ? 0xff1a1a : 0x2a0606)));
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

  let hwRig;
  function buildHighway() {
    hwScene = new THREE.Scene();
    const fogHex = 0xe8b896, sunHex = 0xffc890, sd = new THREE.Vector3(-0.45, 0.26, -0.85).normalize();
    hwScene.background = lin(fogHex);
    hwScene.fog = new THREE.FogExp2(lin(fogHex), 0.0011);
    hwRig = makeRig(hwScene); hwRig.dir.copy(sd);
    hwRig.sun.color.copy(lin(sunHex)); hwRig.sun.intensity = 2.4;
    hwRig.hemi.color.copy(lin(0xbcd0f0)); hwRig.hemi.groundColor.copy(lin(0x6a8a4a)); hwRig.hemi.intensity = 0.36;
    setSky(envSky, 0x2a5fb8, 0xffc9a0, fogHex, sd, sunHex, 0.5);
    hwScene.environment = makeEnv("hw");
    fxH = makeFx(hwScene);
    dustC = [0.62, 0.56, 0.4];

    // Sky dome, distant hills and a hazy city skyline that follow the player
    const sky = new THREE.Group(), skm = skyMat(false);
    setSky(skm, 0x2a5fb8, 0xffc9a0, fogHex, sd, sunHex, 0.5);
    const dm = new THREE.Mesh(new THREE.SphereGeometry(2500, 32, 16), skm);
    dm.renderOrder = -10; dm.frustumCulled = false; sky.add(dm);
    sky.add(ridge(2050, 60, 170, 0x607a5a, 0x9a98a0, 5.3, 0, fogHex));
    const skyl = ctex(2048, 256, (g, w, h) => {
      for (let x = w * 0.04; x < w * 0.34; x += rnd(10, 34)) {
        const bw = rnd(14, 40), bh = rnd(40, 200) * Math.max(0.3, 1 - Math.abs(x / w - 0.19) * 3.6), y = h - 40 - bh;
        g.fillStyle = `rgb(${(176 + Math.random() * 14) | 0},${(140 + Math.random() * 12) | 0},${(140 + Math.random() * 12) | 0})`; g.fillRect(x, y, bw, bh + 40);
        g.fillStyle = "rgba(255,226,170,0.55)";
        for (let wy = y + 6; wy < h - 44; wy += 9) for (let wx = x + 3; wx < x + bw - 4; wx += 7) if (Math.random() < 0.28) g.fillRect(wx, wy, 3, 4);
      }
      const fade = g.createLinearGradient(0, h - 70, 0, h); fade.addColorStop(0, "rgba(232,184,150,0)"); fade.addColorStop(1, "rgba(232,184,150,1)");
      g.fillStyle = fade; g.fillRect(0, h - 70, w, 70);
    });
    const city = new THREE.Mesh(new THREE.CylinderGeometry(2300, 2300, 260, 48, 1, true), new THREE.MeshBasicMaterial({ map: skyl, transparent: true, side: THREE.BackSide, depthWrite: false, fog: false }));
    city.position.y = 90; city.renderOrder = -9; city.frustumCulled = false; sky.add(city);
    hwScene.add(sky);

    // Ground that follows the player (snapped to its texture period so it never visibly slides)
    const gt = grassTex("#6b8a4a", ["#5f7d42", "#768f52", "#6a8446", "#8a9a5c"]); gt.repeat.set(300, 300);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), patchy(std({ map: gt, roughness: 1 })));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    hwScene.add(ground);

    // The endless road: lane markings, worn wheel tracks, shoulders; re-centred in whole texture periods
    const rt = ctex(512, 1024, (g, w, h) => {
      const mpx = w / 48, my = h / 40;
      g.fillStyle = "#3a3d44"; g.fillRect(0, 0, w, h);
      blotches(g, w, h, 40, 30, 90, ["#000000", "#ffffff"], "12");
      g.fillStyle = "#6e6c64"; g.fillRect(0, 0, 4 * mpx, h); g.fillRect(44 * mpx, 0, 4 * mpx, h);
      for (const c of [9, 19, 29, 39]) for (const o of [-0.9, 0.9]) {
        const x0 = (c + o - 0.5) * mpx, gr = g.createLinearGradient(x0, 0, x0 + mpx, 0);
        gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(0.5, "rgba(4,4,6,0.3)"); gr.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = gr; g.fillRect(x0, 0, mpx, h);
      }
      speckle(g, w, h, 30000, 0.3);
      g.fillStyle = "rgba(240,240,240,0.95)"; g.fillRect(4.3 * mpx, 0, 0.6 * mpx, h); g.fillRect(43.1 * mpx, 0, 0.6 * mpx, h);
      g.fillStyle = "rgba(242,194,48,0.95)"; g.fillRect(23.5 * mpx, 0, 0.3 * mpx, h); g.fillRect(24.2 * mpx, 0, 0.3 * mpx, h);
      g.fillStyle = "rgba(235,235,235,0.93)";
      for (let k = 0; k < 4; k++) for (const x of [13.8, 33.8]) g.fillRect(x * mpx, (k * 10 + 1) * my, 0.4 * mpx, 4 * my);
      speckle(g, w, h, 5000, 0.18);
    });
    rt.wrapS = THREE.ClampToEdgeWrapping; rt.repeat.set(1, HW_L / 40); rt.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
    const road = new THREE.Mesh(new THREE.PlaneGeometry(48, HW_L), std({ map: rt, bumpMap: rt, bumpScale: 0.8, roughness: 0.85 }));
    road.rotation.x = -Math.PI / 2; road.position.set(0, 0.05, HW_C0); road.receiveShadow = true;
    hwScene.add(road);
    // Crash barriers along both sides of the highway (one long textured strip each)
    const railT = ctex(256, 64, (g, w, h) => {
      g.fillStyle = "#bfc4cc"; g.fillRect(0, 0, w, h * 0.62);
      g.fillStyle = "#8d939d"; g.fillRect(0, h * 0.18, w, 3); g.fillRect(0, h * 0.44, w, 3);
      g.fillStyle = "#4a4f5c"; g.fillRect(0, h * 0.62, w, h * 0.38);
      g.fillStyle = "#3a3e48"; for (let x = 0; x < w; x += w / 2) g.fillRect(x, h * 0.62, 7, h * 0.38);
      speckle(g, w, h, 900, 0.25);
    });
    railT.repeat.set(HW_L / 4, 1);
    const railM = std({ map: railT, roughness: 0.5, metalness: 0.5, side: THREE.DoubleSide }), rails = [];
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.PlaneGeometry(HW_L, 0.85), railM);
      r.rotation.y = s * Math.PI / 2; r.position.set(s * (HW_HALF + 3.2), 0.55, HW_C0); r.castShadow = true;
      hwScene.add(r); rails.push(r);
    }

    // Widening ramp from the small track onto the highway
    const at = asphaltTex(), taper = new THREE.BufferGeometry();
    taper.setAttribute("position", new THREE.Float32BufferAttribute([-8, 0.05, HW_ZE, 8, 0.05, HW_ZE, HW_HALF, 0.05, HW_Z0, -HW_HALF, 0.05, HW_Z0], 3));
    taper.setAttribute("uv", new THREE.Float32BufferAttribute([-0.5, HW_ZE / 16, 0.5, HW_ZE / 16, HW_HALF / 16, HW_Z0 / 16, -HW_HALF / 16, HW_Z0 / 16], 2));
    taper.setIndex([0, 1, 2, 0, 2, 3]);
    taper.computeVertexNormals();
    const tp = new THREE.Mesh(taper, std({ map: at, bumpMap: at, bumpScale: 1.2, roughness: 0.86 })); tp.receiveShadow = true;
    hwScene.add(tp);

    // The small winding track (open path from the start line to the highway)
    const pts = [[0, 0], [0, -70], [45, -130], [85, -200], [50, -270], [-25, -320], [-20, -400], [0, -470], [0, HW_ZE]];
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal");
    const cnt = Math.round(curve.getLength() / 4);
    hwP = curve.getSpacedPoints(cnt);
    const hT = hwP.map((_, i) => hwP[Math.min(i + 1, cnt)].clone().sub(hwP[Math.max(i - 1, 0)]).setY(0).normalize());
    const hR = hT.map((t) => new THREE.Vector3(-t.z, 0, t.x));
    const rb = ribbonMaker(hwP, hR, cnt, false, hwScene), kerb = std({ roughness: 0.55 });
    rb(-HALF, HALF, 0.05, std({ map: at, bumpMap: at, bumpScale: 1.2, roughness: 0.86 }));
    rb(-HALF - 1.2, -HALF, 0.07, kerb, (i) => (i % 4 < 2 ? 0xc23b3b : 0xeeeeee), 2);
    rb(HALF, HALF + 1.2, 0.07, kerb, (i) => (i % 4 < 2 ? 0xc23b3b : 0xeeeeee), 2);
    rb(-HALF + 0.5, -HALF + 0.9, 0.09, kerb, () => 0xe8e8ee, 3);
    rb(HALF - 0.9, HALF - 0.5, 0.09, kerb, () => 0xe8e8ee, 3);
    rb(-0.15, 0.15, 0.09, kerb, (i) => (i % 6 < 3 ? 0xe8e8ee : null), 3);
    hwScene.add(buildGate("HIGHWAY RUN", false));

    // Trees around the small track
    const tl = [];
    for (let i = 0; i < 150 && tl.length < 90; i++) {
      const k = (Math.random() * hwP.length) | 0, side = Math.random() < 0.5 ? -1 : 1, off = 16 + Math.random() * 60;
      const x = hwP[k].x + hR[k].x * side * off, z = hwP[k].z + hR[k].z * side * off;
      if (hwP.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < 14 * 14)) continue;
      const s = 0.8 + Math.random() * 0.8;
      tl.push([x, 0, z, Math.random() * 6.283, s, s, s, [0xffffff, 0xe0f0d0, 0xf2e6c0][(Math.random() * 3) | 0]]);
    }
    const tmat = std({ vertexColors: true, roughness: 0.95 });
    hwScene.add(inst(treeGeo("round"), tmat, tl, true));

    // Recycled roadside props (instanced): lamp posts with glow, trees, gantries and overpasses
    hw = { sky, ground, road, rails, gantries: [] };
    const pg = merge([bx(0.3, 9, 0.3, 0x4a4f5c, 0, 4.5, 0), bx(0.22, 0.22, 3.2, 0x4a4f5c, 0, 9, 1.5)]), lg = new THREE.BoxGeometry(0.9, 0.18, 0.5), hg = new THREE.SphereGeometry(1.4, 10, 8);
    lg.translate(0, 8.85, 3); hg.translate(0, 8.7, 3);
    const dummy = Array.from({ length: 140 }, () => [0, -50, 0]);
    hw.pole = inst(pg, std({ vertexColors: true, metalness: 0.5, roughness: 0.55 }), dummy, true);
    hw.lamp = inst(lg, basic({ color: 0xffe2a8 }), dummy, false);
    hw.halo = inst(hg, new THREE.MeshBasicMaterial({ color: lin(0xffd890), transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }), dummy, false);
    hw.halo.receiveShadow = false; hw.lamp.receiveShadow = false;
    hw.treeA = inst(treeGeo("pine"), tmat, Array.from({ length: 120 }, () => [0, -50, 0]), true);
    hw.treeB = inst(treeGeo("round"), tmat, Array.from({ length: 120 }, () => [0, -50, 0]), true);
    hwScene.add(hw.pole, hw.lamp, hw.halo, hw.treeA, hw.treeB);

    const poleMat = std({ color: 0x4a4f5c, metalness: 0.5, roughness: 0.6 }), neon = basic({ color: 0x19f2ff }), concrete = std({ color: 0x9a9da4, roughness: 0.95 });
    const signs = [["SKYLINE 12 km", "#0d6b3a"], ["LIGHTHOUSE 38 km", "#0b4f9a"], ["JET TRAFFIC AHEAD", "#a8321c"]].map(([t, c]) => {
      const tx = bannerTex(512, 128, c, t, "#ffffff", null, 0.34);
      return std({ map: tx, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.3, roughness: 0.6 });
    });
    for (let j = 0; j < 10; j++) {
      const g = new THREE.Group(), add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
      if (j % 3 === 0) { // concrete overpass
        add(new THREE.BoxGeometry(HW_HALF * 2 + 18, 1.5, 10), concrete, 0, 8.6, 0);
        add(new THREE.BoxGeometry(HW_HALF * 2 + 18, 0.9, 0.3), concrete, 0, 9.8, -4.8); add(new THREE.BoxGeometry(HW_HALF * 2 + 18, 0.9, 0.3), concrete, 0, 9.8, 4.8);
        for (const px of [-HW_HALF - 6, HW_HALF + 6]) add(new THREE.BoxGeometry(2.2, 8.4, 6), concrete, px, 4.2, 0);
      } else {
        for (const px of [-HW_HALF - 4, HW_HALF + 4]) add(new THREE.BoxGeometry(0.8, 9, 0.8), poleMat, px, 4.5, 0);
        add(new THREE.BoxGeometry(HW_HALF * 2 + 9, 1.2, 0.8), poleMat, 0, 9, 0);
        add(new THREE.BoxGeometry(HW_HALF * 2 + 8, 0.15, 0.1), neon, 0, 8.3, 0.45);
        for (const sx of [-1, 1]) { const s = add(new THREE.PlaneGeometry(13, 3.2), signs[(j + (sx > 0 ? 1 : 0)) % 3], sx * 10, 10.9, 0.45); s.castShadow = false; }
        add(new THREE.BoxGeometry(0.2, 2.5, 0.2), poleMat, -10, 9.8, 0.3); add(new THREE.BoxGeometry(0.2, 2.5, 0.2), poleMat, 10, 9.8, 0.3);
      }
      hwScene.add(g);
      hw.gantries.push({ g, j });
    }
  }

  function updateHighway() {
    const p = racers[0].group.position;
    if (p.z < -30000) { // floating origin: shift back by whole 9000 m periods so numbers stay small and nothing visibly changes
      const sh = 9000 * Math.floor((-p.z - 12000) / 9000);
      p.z += sh; hwOffset += sh; cams.forEach((c) => { c.position.z += sh; });
      if (fxH) fxH.clear();
    }
    hw.sky.position.set(p.x, 0, p.z);
    hw.ground.position.set(20 * Math.round(p.x / 20), -0.3, 20 * Math.round(p.z / 20));
    const rz = p.z > HW_Z0 - 4500 ? HW_C0 : HW_C0 + 40 * Math.round((p.z - HW_C0) / 40);
    hw.road.position.z = rz;
    hw.rails.forEach((r) => { r.position.z = rz; r.visible = true; });
    const clear = HW_Z0 - 30; // props only exist on the highway proper
    const pb = Math.floor(p.z / 60);
    let n = 0;
    for (const side of [-1, 1]) for (let j = 0; j < 70; j++, n++) {
      const z = (pb + 8 - j) * 60;
      _d.position.set(side * (HW_HALF + 5), 0, z); _d.rotation.set(0, -side * Math.PI / 2, 0); _d.scale.setScalar(z < clear ? 1 : 0.0001); _d.updateMatrix();
      hw.pole.setMatrixAt(n, _d.matrix); hw.lamp.setMatrixAt(n, _d.matrix); hw.halo.setMatrixAt(n, _d.matrix);
    }
    hw.pole.instanceMatrix.needsUpdate = hw.lamp.instanceMatrix.needsUpdate = hw.halo.instanceMatrix.needsUpdate = true;
    const tb = Math.floor(p.z / 45);
    n = 0;
    for (const side of [-1, 1]) for (let j = 0; j < 60; j++, n++) {
      const slot = tb + 8 - j, sp = ((slot % 200) + 200) % 200; // layout repeats every 9000 m
      const z = slot * 45 + hash(sp * 3 + side) * 30, s = 0.7 + hash(sp * 11 + side) * 1.0, kind = sp % 2;
      _d.position.set(side * (HW_HALF + 25 + hash(sp * 7 + side * 13) * 120), 0, z); _d.rotation.set(0, hash(sp * 5 + side) * 6.283, 0);
      const on = z < clear;
      _d.scale.setScalar(on && kind === 0 ? s : 0.0001); _d.updateMatrix(); hw.treeA.setMatrixAt(n, _d.matrix);
      _d.scale.setScalar(on && kind === 1 ? s : 0.0001); _d.updateMatrix(); hw.treeB.setMatrixAt(n, _d.matrix);
    }
    hw.treeA.instanceMatrix.needsUpdate = hw.treeB.instanceMatrix.needsUpdate = true;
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
      const group = makeCar(color, hyper, false, k + 1);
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
      const seat = r.plane ? [1.8, 6.9] : r.hyper ? [-0.3, 0.95] : [-0.2, 1.1];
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
    r.cs = c.steer; r.hb = !!c.brake; r.cb = !!c.brake || (c.gas < 0 && r.v > 3); // read by vis() for lights, smoke and skid marks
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

    r.off = off;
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

    // Visual-only: car animation, particles, start lights, drifting clouds
    const hwm = mode === "highway", fx = hwm ? fxH : fxR;
    if (state === "countdown" || state === "racing") racers.forEach((r, i) => vis(r, dt, i));
    if (fx) fx.update(dt);
    if (!hwm) startLights(state === "countdown" ? Math.max(0, Math.min(5, 5 - Math.ceil(tCount))) : 0, state === "racing" && goT > 0);
    skyT += dt;
    domeMat.uniforms.t.value = skyT;
    if (hw && hw.sky) hw.sky.children[0].material.uniforms.t.value = skyT;

    const W = wrap.clientWidth, H = wrap.clientHeight, views = players === 2 ? 2 : 1, pr = renderer.getPixelRatio();
    renderer.setScissorTest(true);
    for (let v = 0; v < views; v++) {
      const w = W / views;
      renderer.setViewport(v * w, 0, w, H);
      renderer.setScissor(v * w, 0, w, H);
      const rv = racers[v];
      cams[v].fov = 68 + (rv && rv.plane ? Math.min(Math.sqrt(Math.abs(rv.v) / PL_V), 1) * 35 : rv && rv.hyper ? Math.min(Math.abs(rv.v) / 277, 1) * 25 : rv ? Math.min(Math.abs(rv.v) / 45, 1) * 8 : 0); // speed rush
      cams[v].far = hwm ? 4500 : 2400;
      cams[v].near = hwm && !(rv && rv.view === "first") ? 0.5 : rv && rv.view === "first" ? 0.1 : 0.2;
      cams[v].aspect = w / H;
      cams[v].updateProjectionMatrix();
      if (rv) followSun(hwm ? hwRig : rig, rv.group.position);
      if (!hwm) dome.position.copy(cams[v].position);
      if (fx) fx.mat.uniforms.uScale.value = (H * pr) / (2 * Math.tan((cams[v].fov * Math.PI) / 360));
      renderer.render(hwm ? hwScene : scene, cams[v]);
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
