// ===== Zombie Night — a tiny 3D shooter (Three.js r128) =====
(function () {
  const wrap = document.getElementById("game-wrap");
  if (!wrap) return;

  const overlay = document.getElementById("game-overlay");
  const ovTitle = document.getElementById("game-ov-title");
  const ovText = document.getElementById("game-ov-text");
  const startBtn = document.getElementById("game-start");
  const hudScore = document.getElementById("hud-score");
  const hudHealth = document.getElementById("hud-health");
  const hudWave = document.getElementById("hud-wave");
  const hudWeapon = document.getElementById("hud-weapon");
  const hudSlots = document.getElementById("hud-slots");
  const toastEl = document.getElementById("game-toast");
  const hurt = document.getElementById("game-hurt");

  // ---------- Weapons ----------
  const WEAPONS = {
    pistol:  { name: "Pistol",  dmg: 34, rate: 0.30, pellets: 1, spread: 0.004, auto: false, grant: Infinity, body: [0.10, 0.13, 0.42], barrel: 0.28, color: 0x555c68, snd: [900, 0.12, 0.5] },
    smg:     { name: "SMG",     dmg: 20, rate: 0.085, pellets: 1, spread: 0.03,  auto: true,  grant: 60,       body: [0.10, 0.15, 0.60], barrel: 0.32, color: 0x2f3440, snd: [1500, 0.08, 0.4] },
    shotgun: { name: "Shotgun", dmg: 22, rate: 0.85, pellets: 8, spread: 0.075, auto: false, grant: 14,       body: [0.12, 0.14, 0.75], barrel: 0.55, color: 0x6a4a30, snd: [450, 0.28, 0.75] },
    rifle:   { name: "Rifle",   dmg: 75, rate: 0.60, pellets: 1, spread: 0.002, auto: false, grant: 20,       body: [0.09, 0.14, 0.85], barrel: 0.60, color: 0x33452f, snd: [700, 0.22, 0.6] },
  };
  const ORDER = ["pistol", "smg", "shotgun", "rifle"];
  const PICKUP_COLORS = { smg: 0x5ee7ff, shotgun: 0xff9a3c, rifle: 0x7dff6a, health: 0x33ff88 };
  const MAX_LEVEL = 3;
  const LEVEL_COLORS = [0x000000, 0x000000, 0x35d0ff, 0xffc83a];

  // ---------- State ----------
  let state = "idle"; // idle | playing | paused | over
  let inited = false;
  let renderer, scene, camera, gun, muzzleFlash, muzzleLight, clock, raycaster, moon, sky, lamps = [];
  let G, audio, noiseBuf;
  let zombies = [], pickups = [], particles = [], tracers = [];
  let score, health, wave, kills, spawnTimer, pickupTimer, shootCd, hurtCd, flashT, recoil, bobT, toastT;
  let owned, current, mouseDown = false;
  let yaw = 0, pitch = 0;
  const keys = {};
  const ARENA = 80;
  let colliders = [], mapCanvas, mapCtx;
  let cars = [], driving = null, engine = null, tmpQ, flying = null, planeObj = null;
  const hintEl = document.getElementById("game-hint");
  const tmpV = () => new THREE.Vector3();

  function show(title, text, btn) {
    ovTitle.textContent = title;
    ovText.textContent = text;
    startBtn.textContent = btn;
    overlay.hidden = false;
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("on");
    toastT = 2.2;
  }

  // ---------- Audio (synthesised, no files) ----------
  function initAudio() {
    try {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      noiseBuf = audio.createBuffer(1, audio.sampleRate * 0.5, audio.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch { audio = null; }
  }
  function noise(freq, dur, vol) {
    if (!audio) return;
    const s = audio.createBufferSource(); s.buffer = noiseBuf;
    const f = audio.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = freq;
    const g = audio.createGain();
    g.gain.setValueAtTime(vol, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    s.connect(f); f.connect(g); g.connect(audio.destination);
    s.start(); s.stop(audio.currentTime + dur);
  }
  function tone(f0, f1, dur, type, vol) {
    if (!audio) return;
    const o = audio.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, audio.currentTime);
    o.frequency.exponentialRampToValueAtTime(f1, audio.currentTime + dur);
    const g = audio.createGain();
    g.gain.setValueAtTime(vol, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    o.connect(g); g.connect(audio.destination);
    o.start(); o.stop(audio.currentTime + dur);
  }

  // ---------- Procedural textures & helpers (no external assets) ----------
  const C = (hex) => new THREE.Color(hex).convertSRGBToLinear();
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[(Math.random() * a.length) | 0];
  let ENV = null, skyMat = null, TX = null, GM = null, CARG = null;
  let decals = [], decalI = 0, lampFx = [], torchFx = [], mistFx = [];

  function glowTexture(color) {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const x = c.getContext("2d");
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, color); g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function bumpOf(t) {
    const src = t.image, c = document.createElement("canvas"); c.width = src.width; c.height = src.height;
    const g = c.getContext("2d"); g.drawImage(src, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) { const l = p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11; p[i] = p[i + 1] = p[i + 2] = l; }
    g.putImageData(d, 0, 0);
    const b = new THREE.CanvasTexture(c);
    b.wrapS = b.wrapT = THREE.RepeatWrapping; b.repeat.copy(t.repeat);
    b.anisotropy = t.anisotropy;
    return b;
  }

  function canvasTex(w, h, draw, rx, ry, bump) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (rx) t.repeat.set(rx, ry || rx);
    if (bump) t.bumpTex = bumpOf(t);
    return t;
  }

  function rr(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  // soft coloured blotches that wrap around the tile edges (cols are "r,g,b" strings)
  function blots(g, w, h, n, cols, r0, r1, a) {
    for (let i = 0; i < n; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = rnd(r0, r1), col = pick(cols);
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
        const px = x + ox, py = y + oy;
        if (px < -r || px > w + r || py < -r || py > h + r) continue;
        const gr = g.createRadialGradient(px, py, 0, px, py, r);
        gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`);
        g.fillStyle = gr; g.fillRect(px - r, py - r, r * 2, r * 2);
      }
    }
  }
  function grime(g, w, h, n, a) {
    for (let i = 0; i < n; i++) {
      const x = Math.random() * w, y = Math.random() * h * 0.7, l = rnd(h * 0.1, h * 0.5), sw = rnd(2, 10);
      const gr = g.createLinearGradient(0, y, 0, y + l);
      gr.addColorStop(0, `rgba(10,8,6,${a})`); gr.addColorStop(1, "rgba(10,8,6,0)");
      g.fillStyle = gr; g.fillRect(x, y, sw, l);
    }
    for (let i = 0; i < (w * h) / 80; i++) {
      g.fillStyle = Math.random() < 0.5 ? "rgba(0,0,0,0.13)" : "rgba(255,255,255,0.07)";
      g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
  }
  function cracks(g, w, h, n, col) {
    g.strokeStyle = col; g.lineWidth = 1;
    for (let i = 0; i < n; i++) {
      let x = Math.random() * w, y = Math.random() * h;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += rnd(-12, 12); y += rnd(2, 16); g.lineTo(x, y); }
      g.stroke();
    }
  }
  function bricks(g, w, h, rows, bw, base, vary, mortar) {
    g.fillStyle = mortar; g.fillRect(0, 0, w, h);
    const bh = h / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * bw / 2;
      for (let x = -bw; x < w + bw; x += bw) {
        const v = rnd(-vary, vary), X = x + off + 1.5, Y = r * bh + 1.5;
        g.fillStyle = `rgb(${(base[0] + v) | 0},${(base[1] + v) | 0},${(base[2] + v) | 0})`;
        g.fillRect(X, Y, bw - 3, bh - 3);
        g.fillStyle = "rgba(255,255,255,0.08)"; g.fillRect(X, Y, bw - 3, 2);
        g.fillStyle = "rgba(0,0,0,0.2)"; g.fillRect(X, Y + bh - 5, bw - 3, 2);
      }
    }
  }

  function makeTextures() {
    const T = {};
    // Grass ground: blotches, blades, pebbles
    T.ground = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = "#1d3322"; g.fillRect(0, 0, w, h);
      blots(g, w, h, 46, ["12,24,14", "50,76,44", "66,54,32", "26,44,28", "30,24,18"], 24, 80, 0.5);
      const greens = ["#14261a", "#26482d", "#325532", "#1c3322", "#3f6036", "#44422a"];
      g.lineWidth = 1;
      for (let i = 0; i < 9000; i++) {
        const x = Math.random() * w, y = Math.random() * h;
        g.strokeStyle = pick(greens); g.globalAlpha = 0.45 + Math.random() * 0.5;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-2, 2), y - rnd(2, 7)); g.stroke();
      }
      g.globalAlpha = 1;
      for (let i = 0; i < 240; i++) {
        const v = (80 + Math.random() * 50) | 0;
        g.fillStyle = `rgba(${v},${v},${v + 8},0.6)`;
        g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(1, 3), rnd(0.8, 2), 0, 0, 6.3); g.fill();
      }
    }, 70, 70, true);
    // Dirt road with wheel ruts, grassy edges (tile = 8 m along, 7 m across)
    T.road = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = "#4e3d2b"; g.fillRect(0, 0, w, h);
      blots(g, w, h, 40, ["38,28,18", "84,66,46", "62,50,36", "28,22,16"], 20, 70, 0.5);
      for (const yy of [0.3, 0.7]) {
        const gr = g.createLinearGradient(0, yy * h - 28, 0, yy * h + 28);
        gr.addColorStop(0, "rgba(20,14,8,0)"); gr.addColorStop(0.5, "rgba(20,14,8,0.65)"); gr.addColorStop(1, "rgba(20,14,8,0)");
        g.fillStyle = gr; g.fillRect(0, yy * h - 28, w, 56);
      }
      for (let i = 0; i < 1400; i++) {
        const v = (70 + Math.random() * 70) | 0;
        g.fillStyle = `rgba(${v},${v - 8},${v - 20},0.7)`;
        g.fillRect(Math.random() * w, Math.random() * h, rnd(1, 3), rnd(1, 2.5));
      }
      for (const [y0, dir] of [[0, 1], [h, -1]]) { // grassy verges
        const gr = g.createLinearGradient(0, y0, 0, y0 + dir * 70);
        gr.addColorStop(0, "rgba(29,51,34,1)"); gr.addColorStop(1, "rgba(29,51,34,0)");
        g.fillStyle = gr; g.fillRect(0, Math.min(y0, y0 + dir * 70), w, 70);
        for (let i = 0; i < 260; i++) {
          const x = Math.random() * w, y = y0 + dir * Math.random() * 50;
          g.strokeStyle = pick(["#2f5030", "#3f6036", "#1c3322"]); g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-2, 2), y - dir * rnd(3, 8)); g.stroke();
        }
      }
    }, 20, 1, true);
    // Plaza cobbles
    T.cobble = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = "#101116"; g.fillRect(0, 0, w, h);
      const rows = 8, rh = h / rows;
      for (let r = 0; r < rows; r++) {
        let x = 0;
        while (x < w - 4) {
          let sw = rnd(46, 80); if (x + sw > w - 40) sw = w - x;
          const v = rnd(50, 98);
          g.fillStyle = `rgb(${v | 0},${(v + 3) | 0},${(v + 11) | 0})`;
          rr(g, x + 2.5, r * rh + 2.5, sw - 5, rh - 5, 9); g.fill();
          g.fillStyle = "rgba(255,255,255,0.1)"; g.fillRect(x + 8, r * rh + 4, sw - 16, 3);
          x += sw;
        }
      }
      blots(g, w, h, 18, ["40,70,40", "20,30,20"], 14, 46, 0.35);
      grime(g, w, h, 20, 0.22); cracks(g, w, h, 10, "rgba(0,0,0,0.5)");
    }, 4, 4, true);
    // Boundary wall stone blocks
    T.wall = canvasTex(512, 512, (g, w, h) => {
      bricks(g, w, h, 8, 128, [128, 131, 142], 22, "#25272e");
      blots(g, w, h, 16, ["36,60,36", "20,20,24"], 20, 70, 0.3);
      grime(g, w, h, 26, 0.28); cracks(g, w, h, 8, "rgba(0,0,0,0.45)");
    }, 0, 0, true);
    T.brick = canvasTex(512, 512, (g, w, h) => {
      bricks(g, w, h, 32, 32, [198, 184, 170], 24, "#8a857c");
      blots(g, w, h, 14, ["30,24,20", "60,80,50"], 24, 80, 0.3);
      grime(g, w, h, 30, 0.3);
    }, 0, 0, true);
    T.plaster = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = "#c2bcae"; g.fillRect(0, 0, w, h);
      blots(g, w, h, 26, ["110,104,94", "230,226,214", "60,52,44"], 14, 60, 0.35);
      for (let i = 0; i < 5; i++) { // peeling patches
        g.fillStyle = "rgba(90,78,66,0.35)";
        g.beginPath(); const x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y);
        for (let k = 0; k < 6; k++) g.lineTo(x + rnd(-24, 24), y + rnd(-24, 24)); g.fill();
      }
      cracks(g, w, h, 9, "rgba(20,14,10,0.6)"); grime(g, w, h, 22, 0.3);
    }, 0, 0, true);
    T.planks = canvasTex(256, 256, (g, w, h) => {
      for (let i = 0; i < 8; i++) {
        const v = rnd(-14, 14);
        g.fillStyle = `rgb(${(150 + v) | 0},${(122 + v) | 0},${(94 + v) | 0})`; g.fillRect(i * 32, 0, 32, h);
        g.fillStyle = "rgba(0,0,0,0.55)"; g.fillRect(i * 32, 0, 2, h);
        g.strokeStyle = "rgba(40,24,10,0.35)";
        for (let k = 0; k < 9; k++) { const x = i * 32 + rnd(4, 28); g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 4, h * 0.3, x - 4, h * 0.6, x + 2, h); g.stroke(); }
        g.fillStyle = "rgba(30,20,10,0.6)"; g.fillRect(i * 32 + 6, 20, 2, 2); g.fillRect(i * 32 + 24, h - 20, 2, 2);
      }
      grime(g, w, h, 18, 0.35);
    }, 0, 0, true);
    T.shingle = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = "#14141a"; g.fillRect(0, 0, w, h);
      for (let r = 0; r < 16; r++) for (let x = -32; x < w + 32; x += 32) {
        const v = rnd(-14, 14), X = x + (r % 2) * 16;
        g.fillStyle = `rgb(${(88 + v) | 0},${(82 + v) | 0},${(90 + v) | 0})`; g.fillRect(X + 1, r * 16 + 1, 30, 14);
        g.fillStyle = "rgba(0,0,0,0.3)"; g.fillRect(X + 1, r * 16 + 11, 30, 4);
      }
      blots(g, w, h, 14, ["40,70,36", "20,20,20"], 14, 50, 0.4);
    }, 0.5, 0.5, true);
    T.leaf = canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = "#3a5a3c"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 700; i++) {
        const x = Math.random() * w, y = Math.random() * h, v = (Math.random() * 60) | 0;
        g.strokeStyle = `rgba(${40 + v},${90 + v},${44 + v / 2},0.7)`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-5, 5), y + rnd(2, 8)); g.stroke();
        if (i % 3) { g.strokeStyle = "rgba(10,25,12,0.55)"; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-5, 5), y + rnd(2, 8)); g.stroke(); }
      }
    }, 0, 0, true);
    T.bark = canvasTex(64, 128, (g, w, h) => {
      g.fillStyle = "#5a4630"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {
        const x = Math.random() * w; g.strokeStyle = Math.random() < 0.5 ? "rgba(20,12,6,0.6)" : "rgba(130,104,74,0.4)";
        g.lineWidth = rnd(1, 3); g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 5, h * 0.3, x - 5, h * 0.7, x + 2, h); g.stroke();
      }
    }, 0, 0, true);
    T.rock = canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = "#8b909c"; g.fillRect(0, 0, w, h);
      blots(g, w, h, 12, ["50,56,66", "170,176,186", "60,100,56"], 10, 40, 0.5);
      cracks(g, w, h, 4, "rgba(10,10,14,0.6)"); grime(g, w, h, 8, 0.3);
    }, 0, 0, true);
    T.crate = canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = "#6d4c2c"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(${i % 2 ? 0 : 255},${i % 2 ? 0 : 220},${i % 2 ? 0 : 160},0.09)`; g.fillRect(0, i * 21.3, w, 21); }
      g.strokeStyle = "rgba(30,16,6,0.4)"; for (let i = 0; i < 80; i++) { const y = Math.random() * h; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + rnd(-2, 2)); g.stroke(); }
      g.fillStyle = "#3d2814"; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10); g.fillRect(0, 0, 10, h); g.fillRect(w - 10, 0, 10, h);
      g.strokeStyle = "#3d2814"; g.lineWidth = 9; g.beginPath(); g.moveTo(8, 8); g.lineTo(w - 8, h - 8); g.stroke();
      g.fillStyle = "rgba(20,12,6,0.8)"; [[5, 5], [w - 5, 5], [5, h - 5], [w - 5, h - 5]].forEach(([x, y]) => g.fillRect(x - 1, y - 1, 3, 3));
      grime(g, w, h, 6, 0.35);
    }, 0, 0, true);
    T.barrel = canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = "#d8d8dc"; g.fillRect(0, 0, w, h);
      for (const y of [8, 40, 88, 120]) { g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(0, y - 3, w, 6); g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(0, y - 4, w, 2); }
      blots(g, w, h, 14, ["120,60,20", "60,30,10", "20,20,20"], 8, 30, 0.45);
      for (let i = 0; i < 30; i++) { g.fillStyle = "rgba(90,40,10,0.45)"; g.fillRect(Math.random() * w, Math.random() * h * 0.8, rnd(1, 3), rnd(10, 40)); }
      grime(g, w, h, 8, 0.3);
    }, 0, 0, true);
    T.tuft = canvasTex(64, 64, (g) => {
      for (let i = 0; i < 26; i++) {
        const x = 32 + rnd(-22, 22), tip = rnd(8, 52), lean = rnd(-9, 9);
        g.strokeStyle = pick(["#2a4a2c", "#3d6a38", "#1d3a22", "#4f7a40", "#5a5a30"]);
        g.lineWidth = rnd(1.2, 2.4); g.beginPath(); g.moveTo(x, 64); g.quadraticCurveTo(x + lean * 0.4, 64 - tip * 0.6, x + lean, 64 - tip); g.stroke();
      }
    }, 0, 0, false);
    T.splat = canvasTex(128, 128, (g, w, h) => {
      blots(g, w, h, 1, ["92,6,6"], 40, 44, 0.9);
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * 6.3, d = rnd(14, 52), r = rnd(2, 9);
        g.fillStyle = pick(["rgba(100,8,8,0.9)", "rgba(70,4,4,0.9)"]);
        g.beginPath(); g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r, 0, 6.3); g.fill();
      }
      for (let i = 0; i < 6; i++) { const a = Math.random() * 6.3; g.strokeStyle = "rgba(90,6,6,0.85)"; g.lineWidth = rnd(2, 5); g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * rnd(30, 58), 64 + Math.sin(a) * rnd(30, 58)); g.stroke(); }
    }, 0, 0, false);
    T.flash = canvasTex(128, 128, (g, w, h) => {
      g.translate(64, 64);
      for (let i = 0; i < 7; i++) {
        g.save(); g.rotate((i / 7) * 6.283 + rnd(-0.2, 0.2));
        const L = rnd(34, 62), gr = g.createLinearGradient(0, 0, L, 0);
        gr.addColorStop(0, "rgba(255,240,170,0.95)"); gr.addColorStop(1, "rgba(255,120,20,0)");
        g.fillStyle = gr; g.beginPath(); g.moveTo(0, -5); g.lineTo(L, 0); g.lineTo(0, 5); g.fill(); g.restore();
      }
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 30);
      gr.addColorStop(0, "rgba(255,255,230,1)"); gr.addColorStop(0.4, "rgba(255,200,90,0.8)"); gr.addColorStop(1, "rgba(255,120,20,0)");
      g.fillStyle = gr; g.fillRect(-64, -64, 128, 128);
    }, 0, 0, false);
    T.mist = canvasTex(128, 128, (g, w, h) => {
      blots(g, w, h, 14, ["150,165,200"], 22, 52, 0.22);
      const gr = g.createRadialGradient(64, 64, 10, 64, 64, 64);
      gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,1)");
      g.globalCompositeOperation = "destination-out"; g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }, 0, 0, false);
    // Zombie skin & rags
    T.skin = canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = "#d4ddcd"; g.fillRect(0, 0, w, h);
      blots(g, w, h, 18, ["120,140,110", "150,100,140", "90,110,80", "230,235,220"], 10, 34, 0.4);
      g.lineWidth = 1;
      for (let i = 0; i < 14; i++) {
        let x = Math.random() * w, y = Math.random() * h; g.strokeStyle = "rgba(86,60,110,0.5)"; g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 5; k++) { x += rnd(-9, 9); y += rnd(-9, 9); g.lineTo(x, y); } g.stroke();
      }
      grime(g, w, h, 0, 0);
    }, 0, 0, false);
    T.cloth = canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = "#dadada"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < w; i += 3) { g.fillStyle = "rgba(0,0,0,0.07)"; g.fillRect(i, 0, 1, h); g.fillRect(0, i, w, 1); }
      blots(g, w, h, 14, ["34,26,22", "110,10,10", "70,60,50"], 6, 24, 0.55);
      g.strokeStyle = "rgba(20,16,14,0.8)"; g.lineWidth = 2;
      for (let i = 0; i < 5; i++) { let x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += rnd(-8, 12); y += rnd(-6, 6); g.lineTo(x, y); } g.stroke(); }
    }, 0, 0, false);
    // Windows: lit, dark, boarded-up lit
    T.win = [0, 1, 2].map((kind) => canvasTex(128, 160, (g, w, h) => {
      g.fillStyle = "#1a130d"; g.fillRect(0, 0, w, h);
      const gl = g.createLinearGradient(0, 10, 0, 150);
      if (kind === 1) { gl.addColorStop(0, "#142030"); gl.addColorStop(1, "#05080e"); }
      else { gl.addColorStop(0, "#ffd78a"); gl.addColorStop(1, "#b8661c"); }
      g.fillStyle = gl; g.fillRect(10, 10, 108, 140);
      if (kind !== 1) { g.fillStyle = "rgba(40,20,8,0.55)"; g.beginPath(); g.moveTo(10, 10); g.lineTo(40, 10); g.lineTo(10, 60); g.fill(); g.beginPath(); g.moveTo(118, 10); g.lineTo(88, 10); g.lineTo(118, 70); g.fill(); }
      g.fillStyle = "#1a130d"; g.fillRect(60, 10, 8, 140); g.fillRect(10, 72, 108, 8);
      g.strokeStyle = kind === 1 ? "rgba(200,220,255,0.35)" : "rgba(40,20,10,0.6)"; g.lineWidth = 1;
      for (let i = 0; i < 3; i++) { g.beginPath(); const x = rnd(14, 112), y = rnd(14, 140); g.moveTo(x, y); g.lineTo(x + rnd(-20, 20), y + rnd(-20, 20)); g.lineTo(x + rnd(-30, 30), y + rnd(-30, 30)); g.stroke(); }
      if (kind === 2) {
        for (const [y, a] of [[40, -0.12], [82, 0.1], [122, -0.08]]) {
          g.save(); g.translate(64, y); g.rotate(a); g.fillStyle = "#3c2a18"; g.fillRect(-70, -9, 140, 18);
          g.fillStyle = "rgba(255,255,255,0.12)"; g.fillRect(-70, -9, 140, 3); g.fillStyle = "#14100a"; g.fillRect(-48, -2, 3, 3); g.fillRect(46, -2, 3, 3); g.restore();
        }
      }
    }, 0, 0, false));
    T.glow = {
      warm: glowTexture("rgba(255,205,130,0.95)"), orange: glowTexture("rgba(255,150,50,0.9)"), core: glowTexture("rgba(255,240,190,1)"),
      red: glowTexture("rgba(255,50,40,0.95)"), green: glowTexture("rgba(60,255,110,0.95)"), eye: glowTexture("rgba(255,50,30,0.9)"),
      pool: (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d"); const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
        g.addColorStop(0, "rgba(255,196,120,0.55)"); g.addColorStop(0.35, "rgba(255,170,90,0.22)"); g.addColorStop(1, "rgba(255,150,70,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
        const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t; })(),
    };
    return T;
  }

  function init() {
    if (typeof THREE === "undefined") {
      show("3D engine not loaded", "This game needs an internet connection to load Three.js. Check your connection and reload.", "OK");
      return false;
    }
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    wrap.insertBefore(renderer.domElement, wrap.firstChild);

    scene = new THREE.Scene();
    scene.background = C(0x0a0d1f);
    scene.fog = new THREE.FogExp2(C(0x10163a), 0.021);

    camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.1, 500);
    camera.rotation.order = "YXZ";
    scene.add(camera);

    TX = makeTextures();
    ENV = makeEnv();

    // Lighting
    scene.add(new THREE.HemisphereLight(0x7080d0, 0x14201a, 0.5));
    moon = new THREE.DirectionalLight(0xa9b8ff, 0.85);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    const sc = moon.shadow.camera;
    sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 1; sc.far = 140;
    moon.shadow.bias = -0.0005;
    moon.shadow.normalBias = 0.03;
    scene.add(moon, moon.target);
    camera.add(new THREE.PointLight(0xffe2b0, 0.7, 20));

    muzzleLight = new THREE.PointLight(0xffb44a, 0, 14);

    buildSky();

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      new THREE.MeshStandardMaterial({ map: TX.ground, bumpMap: TX.ground.bumpTex, bumpScale: 0.7, roughness: 1, metalness: 0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Shared geometries & materials for zombies & effects
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const flat = (c, r = 0.9) => new THREE.MeshStandardMaterial({ color: C(c), roughness: r });
    G = {
      torso: box(0.72, 0.95, 0.42),
      head: new THREE.SphereGeometry(0.27, 16, 12),
      jaw: box(0.26, 0.07, 0.2),
      teeth: box(0.2, 0.04, 0.03),
      upper: box(0.21, 0.21, 0.46),
      fore: box(0.17, 0.17, 0.46),
      hand: box(0.15, 0.08, 0.18),
      claws: box(0.13, 0.02, 0.1),
      leg: box(0.28, 0.78, 0.3),
      shoe: box(0.3, 0.12, 0.42),
      belt: box(0.74, 0.08, 0.44),
      neck: new THREE.CylinderGeometry(0.1, 0.12, 0.16, 8),
      hair: new THREE.SphereGeometry(0.285, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
      patch: box(0.26, 0.28, 0.02),
      rib: box(0.24, 0.025, 0.02),
      wound: box(0.22, 0.2, 0.05),
      eye: box(0.08, 0.05, 0.03),
      blood: box(0.07, 0.07, 0.07),
      flashGeo: new THREE.PlaneGeometry(0.5, 0.5),
      flashCore: new THREE.SphereGeometry(0.035, 8, 6),
      tracerGeo: new THREE.CylinderGeometry(0.014, 0.014, 1, 6).rotateX(Math.PI / 2),
      flashMat: new THREE.MeshBasicMaterial({ map: TX.flash, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
      flashCoreMat: new THREE.MeshBasicMaterial({ color: 0xfff0c0, fog: false }),
      tracerMat: new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      bloodMats: [0x8a0f0f, 0x5e0808, 0xb01818].map((c) => new THREE.MeshStandardMaterial({ color: C(c), roughness: 0.25, metalness: 0.1 })),
      m: {
        gore: flat(0x5a0e0e, 0.35), bone: flat(0xd8d0b8, 0.7), shoe: flat(0x1c1612, 0.9), belt: flat(0x1a1410, 0.8),
        eye: new THREE.MeshBasicMaterial({ color: 0xff3030, fog: false }),
        eyeGlow: new THREE.SpriteMaterial({ map: TX.glow.eye, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85 }),
      },
    };
    const splatMat = new THREE.MeshStandardMaterial({ map: TX.splat, transparent: true, depthWrite: false, roughness: 0.35, metalness: 0, emissiveMap: TX.splat, emissive: C(0x500808), envMap: ENV, envMapIntensity: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const splatGeo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 48; i++) {
      const d = new THREE.Mesh(splatGeo, splatMat);
      d.rotation.x = -Math.PI / 2; d.visible = false; d.receiveShadow = true;
      scene.add(d); decals.push(d);
    }

    buildScenery();
    buildPlane();
    mapCanvas = document.getElementById("game-map");
    mapCtx = mapCanvas.getContext("2d");

    tmpQ = new THREE.Vector3();
    raycaster = new THREE.Raycaster();
    clock = new THREE.Clock();

    resize();
    window.addEventListener("resize", resize);
    document.addEventListener("keydown", (e) => {
      keys[e.code] = true;
      if (state === "playing" && (e.code === "Space" || e.code.startsWith("Arrow"))) e.preventDefault();
      if (state === "playing" && !e.repeat) {
        if (e.code === "KeyF") { if (flying) exitPlane(); else if (nearPlane()) enterPlane(); }
        else if (e.code === "KeyE" && !flying) { if (nearPlane()) enterPlane(); else toggleCar(); }
      }
      if (state === "playing" && /^Digit[1-4]$/.test(e.code)) switchTo(ORDER[+e.code.slice(5) - 1]);
    });
    document.addEventListener("keyup", (e) => { keys[e.code] = false; });
    document.addEventListener("mousemove", (e) => {
      if (state !== "playing" || driving || flying || document.pointerLockElement !== renderer.domElement) return;
      yaw -= e.movementX * 0.0022;
      pitch = Math.max(-1.2, Math.min(1.2, pitch - e.movementY * 0.0022));
    });
    document.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      mouseDown = true;
      if (state === "playing" && document.pointerLockElement === renderer.domElement) shoot();
    });
    document.addEventListener("mouseup", () => { mouseDown = false; });
    document.addEventListener("wheel", (e) => {
      if (state !== "playing") return;
      const have = ORDER.filter((id) => owned[id]);
      const i = have.indexOf(current);
      switchTo(have[(i + (e.deltaY > 0 ? 1 : -1) + have.length) % have.length]);
    }, { passive: true });
    document.addEventListener("pointerlockchange", () => {
      if (document.pointerLockElement === renderer.domElement) return;
      mouseDown = false;
      if (state === "playing") {
        state = "paused";
        stopEngine();
        show("Paused", "Click to get back into the fight.", "Resume");
      }
    });
    document.addEventListener("pointerlockerror", () => {
      if (state === "playing") state = "paused";
      show("Mouse capture blocked", "Your browser wouldn't lock the mouse. Click the button to try again.", "Try again");
    });
    return true;
  }

  function resize() {
    if (!renderer) return;
    const w = wrap.clientWidth, h = wrap.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  const MOON_DIR = new THREE.Vector3(-120, 170, -200).normalize();
  function skyMaterial() {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { time: { value: 0 }, moonDir: { value: MOON_DIR } },
      vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform float time; uniform vec3 moonDir; varying vec3 d;
        float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float vn(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(h31(i), h31(i + vec3(1.0,0.0,0.0)), f.x), mix(h31(i + vec3(0.0,1.0,0.0)), h31(i + vec3(1.0,1.0,0.0)), f.x), f.y),
                     mix(mix(h31(i + vec3(0.0,0.0,1.0)), h31(i + vec3(1.0,0.0,1.0)), f.x), mix(h31(i + vec3(0.0,1.0,1.0)), h31(i + vec3(1.0,1.0,1.0)), f.x), f.y), f.z); }
        void main(){
          vec3 n = normalize(d);
          float h = n.y;
          vec3 zen = vec3(0.010,0.016,0.055), mid = vec3(0.035,0.055,0.16), hor = vec3(0.15,0.18,0.38);
          vec3 c = mix(hor, mid, smoothstep(0.0, 0.28, h));
          c = mix(c, zen, smoothstep(0.2, 0.95, h));
          if (h < 0.0) c = mix(hor, vec3(0.02,0.03,0.07), clamp(-h * 8.0, 0.0, 1.0));
          float ms = max(dot(n, moonDir), 0.0);
          vec3 p = n * 190.0; vec3 id = floor(p); float r = h31(id);
          float star = step(0.9955, r) * (1.0 - smoothstep(0.0, 0.34, length(fract(p) - 0.5)));
          star *= (0.5 + 0.5 * h31(id + 3.1)) * (0.6 + 0.4 * sin(time * (1.5 + r * 3.0) + r * 60.0)) * smoothstep(0.03, 0.3, h);
          float cl = 0.0;
          if (h > 0.01) {
            vec3 q = vec3(n.xz / (h + 0.22) * 1.4, time * 0.02); q.x += time * 0.012;
            float a = 0.5, s = 0.0;
            for (int i = 0; i < 4; i++) { s += a * vn(q); q = q * 2.03 + 7.1; a *= 0.5; }
            cl = smoothstep(0.5, 0.82, s) * smoothstep(0.01, 0.22, h);
          }
          vec3 cc = mix(vec3(0.03,0.04,0.09), vec3(0.30,0.35,0.55), pow(ms, 6.0));
          c = mix(c, cc, cl * 0.85);
          c += vec3(0.8,0.85,1.0) * star * (1.0 - cl);
          float disc = smoothstep(0.99760, 0.99790, ms);
          float crater = 0.78 + 0.14 * vn(n * 95.0) + 0.08 * vn(n * 16.0);
          c = mix(c, vec3(0.92,0.94,1.0) * crater, disc * (1.0 - cl * 0.75));
          c += vec3(0.30,0.42,0.9) * (pow(ms, 80.0) * 0.5 + pow(ms, 9.0) * 0.08) * (1.0 - cl * 0.5);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
  }

  // Night-sky reflections for car paint, glass, puddles and metal
  function makeEnv() {
    const es = new THREE.Scene();
    es.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMaterial()));
    const blob = (x, y, z, r, col) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial({ color: col }));
      m.position.set(x, y, z); es.add(m);
    };
    blob(MOON_DIR.x * 92, MOON_DIR.y * 92, MOON_DIR.z * 92, 7, new THREE.Color(5, 5.5, 7));
    [[-60, 12, -25], [55, 10, 40], [12, 10, 62], [-22, 14, -70], [70, 9, -30]].forEach(([x, y, z]) => blob(x, y, z, 3, new THREE.Color(4, 2.4, 1)));
    const pm = new THREE.PMREMGenerator(renderer);
    const rt = pm.fromScene(es, 0.03, 0.1, 500);
    pm.dispose();
    return rt.texture;
  }

  function buildSky() {
    sky = new THREE.Group();
    skyMat = skyMaterial();
    sky.add(new THREE.Mesh(new THREE.SphereGeometry(300, 32, 20), skyMat));
    scene.add(sky);
  }

  // ---------- Map ----------
  function blocked(x, z, m) {
    return colliders.some((b) => !b.off && x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m);
  }

  function collide(pos, rad) {
    for (const b of colliders) {
      if (b.off) continue;
      const cx = Math.max(b.x0, Math.min(pos.x, b.x1)), cz = Math.max(b.z0, Math.min(pos.z, b.z1));
      const dx = pos.x - cx, dz = pos.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= rad * rad) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2), k = (rad - d) / d;
        pos.x += dx * k; pos.z += dz * k;
      } else { // centre is inside the box: shove out through the nearest face
        const l = pos.x - b.x0, r = b.x1 - pos.x, f = pos.z - b.z0, bk = b.z1 - pos.z, m = Math.min(l, r, f, bk);
        if (m === l) pos.x = b.x0 - rad; else if (m === r) pos.x = b.x1 + rad;
        else if (m === f) pos.z = b.z0 - rad; else pos.z = b.z1 + rad;
      }
    }
  }

  // ---------- Little plane (F to board; W/S speed, A/D turn, E up, Q down) ----------
  function glowSprite(col, size, opacity, x, y, z, parent, fog) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TX.glow[col], blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity, fog: !!fog }));
    s.scale.set(size, size, 1); s.position.set(x, y, z); s.raycast = () => {};
    parent.add(s);
    return s;
  }

  function buildPlane() {
    const g = new THREE.Group();
    g.rotation.order = "YXZ";
    const env = { envMap: ENV, envMapIntensity: 0.9 };
    const add = (geo, mat, x, y, z, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; (parent || g).add(m); return m; };
    const white = new THREE.MeshStandardMaterial({ color: C(0xe9edf4), roughness: 0.32, metalness: 0.45, ...env });
    const red = new THREE.MeshStandardMaterial({ color: C(0xc83838), roughness: 0.38, metalness: 0.4, ...env });
    const dark = new THREE.MeshStandardMaterial({ color: C(0x1c1f26), roughness: 0.6, metalness: 0.5, ...env });
    const rubber = new THREE.MeshStandardMaterial({ color: C(0x0c0c0e), roughness: 1 });
    const glass = new THREE.MeshPhysicalMaterial({ color: C(0x0e2a40), roughness: 0.05, metalness: 0.85, clearcoat: 1, emissive: C(0x061a2a), envMapIntensity: 1.6, envMap: ENV });
    const fus = add(new THREE.CylinderGeometry(0.2, 0.5, 3.4, 16), white, 0, 0.9, 0);
    fus.rotation.x = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.5, 0.5, 0.6, 16), red, 0, 0.9, -1.95).rotation.x = Math.PI / 2;
    add(new THREE.ConeGeometry(0.2, 0.4, 12), red, 0, 0.9, -2.45).rotation.x = -Math.PI / 2;
    const dome = add(new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), glass, 0, 1.25, -0.25);
    dome.scale.set(0.78, 0.75, 1.7);
    add(new THREE.BoxGeometry(5.4, 0.1, 1.1), white, 0, 1.12, -0.3);                 // wing
    add(new THREE.BoxGeometry(5.4, 0.11, 0.3), red, 0, 1.125, -0.3);                 // wing stripe
    [-1, 1].forEach((s) => {
      add(new THREE.BoxGeometry(0.4, 0.12, 1.1), red, s * 2.7, 1.12, -0.3);          // wing tips
      const strut = add(new THREE.BoxGeometry(0.05, 1.486, 0.08), dark, s * 1.1, 0.8, -0.3);
      strut.rotation.z = -s * Math.atan2(1.4, 0.5);
      // main gear
      const leg = add(new THREE.BoxGeometry(0.06, 0.65, 0.06), dark, s * 0.5, 0.33, -0.7); leg.rotation.z = s * 0.4;
      const wheel = add(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 14), rubber, s * 0.66, -0.13, -0.7); wheel.rotation.z = Math.PI / 2;
      const hub = add(new THREE.CylinderGeometry(0.1, 0.1, 0.16, 8), white, s * 0.66, -0.13, -0.7); hub.rotation.z = Math.PI / 2;
    });
    add(new THREE.BoxGeometry(0.1, 1.0, 0.9), white, 0, 1.55, 1.55).rotation.x = -0.18;   // fin
    add(new THREE.BoxGeometry(0.11, 0.8, 0.35), red, 0, 1.5, 1.95).rotation.x = -0.18;     // rudder
    add(new THREE.BoxGeometry(1.9, 0.09, 0.6), white, 0, 1.0, 1.65);                       // stabilizer
    add(new THREE.BoxGeometry(1.92, 0.095, 0.2), red, 0, 1.0, 1.98);                       // elevator
    add(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 10), rubber, 0, -0.14, 1.5).rotation.z = Math.PI / 2;
    add(new THREE.BoxGeometry(0.04, 0.6, 0.04), dark, 0, 0.55, 1.5);
    // propeller (rotates around z)
    const prop = new THREE.Group(); prop.position.set(0, 0.9, -2.35); g.add(prop);
    add(new THREE.BoxGeometry(0.15, 1.7, 0.035), dark, 0, 0, 0, prop);
    add(new THREE.BoxGeometry(0.04, 0.3, 0.04), red, 0, 0.8, 0, prop);
    const blur = new THREE.Mesh(new THREE.CircleGeometry(0.88, 20), new THREE.MeshBasicMaterial({ color: 0x15181f, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    prop.add(blur);
    // navigation lights
    [[-2.88, 0xff3030], [2.88, 0x30ff60]].forEach(([x, col]) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: col }));
      m.position.set(x, 1.15, -0.3); g.add(m);
      glowSprite(col === 0xff3030 ? "red" : "green", 0.8, 0.8, x, 1.15, -0.3, g, true);
    });
    g.position.set(6, 0.35, 3);
    scene.add(g);
    planeObj = { group: g, prop, h: 0, v: 0, y: 0.35, x0: 6, z0: 3 };
  }

  // Car model: extruded side profile body, glass, wheels, lights (front is -z, ~2 x 4.2 m)
  function carGeos() {
    if (CARG) return CARG;
    const prof = [[-2.0, 0.32], [-2.0, 0.7], [-1.85, 0.84], [-1.0, 0.97], [-0.62, 0.99], [-0.22, 1.5], [0.2, 1.55], [0.95, 1.52], [1.45, 1.02], [1.9, 0.98], [2.0, 0.72], [1.98, 0.32]];
    const s = new THREE.Shape();
    prof.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    s.closePath();
    const body = new THREE.ExtrudeGeometry(s, { depth: 1.7, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 3, curveSegments: 1, steps: 1 });
    body.translate(0, 0, -0.85); body.rotateY(-Math.PI / 2);
    const win = (pts) => {
      const sh = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y))); sh.closePath();
      const gg = new THREE.ShapeGeometry(sh); gg.rotateY(-Math.PI / 2); return gg;
    };
    const slope = (ax, ay, bx, by, wd) => { // a flat window laid on a sloped body panel
      const dz = bx - ax, dy = by - ay, len = Math.hypot(dz, dy), nz = -dy / len, ny = dz / len;
      const gg = new THREE.PlaneGeometry(wd, len * 0.86);
      gg.rotateX(Math.atan2(-ny, nz));
      gg.translate(0, (ay + by) / 2 + ny * 0.11, (ax + bx) / 2 + nz * 0.11);
      return gg;
    };
    const cyl = (r, l, n) => { const gg = new THREE.CylinderGeometry(r, r, l, n); gg.rotateZ(Math.PI / 2); return gg; };
    CARG = {
      body,
      winF: win([[-0.5, 1.06], [-0.22, 1.46], [0.28, 1.49], [0.3, 1.06]]),
      winR: win([[0.44, 1.06], [0.44, 1.49], [0.9, 1.47], [1.3, 1.06]]),
      windshield: slope(-0.62, 0.99, -0.22, 1.5, 1.62),
      rearglass: slope(0.95, 1.52, 1.45, 1.02, 1.6),
      tyre: cyl(0.4, 0.3, 16), rim: cyl(0.27, 0.32, 12), hub: cyl(0.09, 0.34, 8),
      lamp: new THREE.BoxGeometry(0.42, 0.17, 0.08), grille: new THREE.BoxGeometry(0.9, 0.15, 0.06),
      bumper: new THREE.BoxGeometry(1.96, 0.15, 0.14), mirror: new THREE.BoxGeometry(0.1, 0.1, 0.16),
      under: new THREE.BoxGeometry(1.6, 0.14, 3.8),
      glass: new THREE.MeshPhysicalMaterial({ color: C(0x0b1824), roughness: 0.05, metalness: 0.9, clearcoat: 1, side: THREE.DoubleSide, envMap: ENV, envMapIntensity: 1.5 }),
      tyreM: new THREE.MeshStandardMaterial({ color: C(0x0d0d10), roughness: 1 }),
      rimM: new THREE.MeshStandardMaterial({ color: C(0xb8bcc6), roughness: 0.25, metalness: 0.95, envMap: ENV, envMapIntensity: 1 }),
      trim: new THREE.MeshStandardMaterial({ color: C(0x14161b), roughness: 0.55, metalness: 0.5, envMap: ENV, envMapIntensity: 0.6 }),
      head: new THREE.MeshBasicMaterial({ color: 0xfff2c0 }), tail: new THREE.MeshBasicMaterial({ color: 0xb01414 }),
    };
    return CARG;
  }

  function buildCarModel(color) {
    const K = carGeos(), g = new THREE.Group();
    const paint = new THREE.MeshPhysicalMaterial({ color: C(color), roughness: 0.42, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.14, envMap: ENV, envMapIntensity: 1.1 });
    const add = (geo, m, x, y, z, cast = true) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = cast; g.add(o); return o; };
    add(K.body, paint, 0, 0, 0);
    add(K.winF, K.glass, -0.957, 0, 0, false); add(K.winR, K.glass, -0.957, 0, 0, false);
    add(K.winF, K.glass, 0.957, 0, 0, false).scale.x = -1; add(K.winR, K.glass, 0.957, 0, 0, false).scale.x = -1;
    add(K.windshield, K.glass, 0, 0, 0, false); add(K.rearglass, K.glass, 0, 0, 0, false);
    add(K.under, K.trim, 0, 0.26, 0, false);
    add(K.bumper, K.trim, 0, 0.36, -2.06, false); add(K.bumper, K.trim, 0, 0.36, 2.06, false);
    add(K.grille, K.trim, 0, 0.54, -2.1, false);
    for (const sx of [-1, 1]) {
      add(K.lamp, K.head, sx * 0.64, 0.68, -2.1, false);
      add(K.lamp, K.tail, sx * 0.64, 0.7, 2.1, false);
      add(K.mirror, K.trim, sx * 1.03, 1.08, -0.55, false);
      glowSprite("warm", 1.7, 0.5, sx * 0.64, 0.68, -2.35, g, true);
      glowSprite("red", 1.1, 0.45, sx * 0.64, 0.7, 2.3, g, true);
      for (const sz of [-1.3, 1.3]) {
        add(K.tyre, K.tyreM, sx * 1.0, 0.4, sz);
        add(K.rim, K.rimM, sx * 1.0 + sx * 0.02, 0.4, sz, false);
        add(K.hub, K.trim, sx * 1.0 + sx * 0.02, 0.4, sz, false);
      }
    }
    return g;
  }

  function nearPlane() {
    if (!planeObj || flying || driving) return false;
    const dx = planeObj.group.position.x - camera.position.x, dz = planeObj.group.position.z - camera.position.z;
    return dx * dx + dz * dz < 4.5 * 4.5;
  }

  function enterPlane() {
    flying = planeObj;
    mouseDown = false;
    toast("Flying! W/S speed · A/D turn · E up · Q down · F land & exit");
  }

  function exitPlane() {
    const f = flying, p = f.group.position;
    if (f.y > 2.5) { toast("Land first: hold Q to descend"); return; }
    if (Math.abs(p.x) > ARENA - 2 || Math.abs(p.z) > ARENA - 2) { toast("Fly back inside the walls to land"); return; }
    const rx = Math.cos(f.h), rz = -Math.sin(f.h);
    let spot = [p.x + rx * 3.2, p.z + rz * 3.2];
    if (blocked(spot[0], spot[1], 0.6)) spot = [p.x - rx * 3.2, p.z - rz * 3.2];
    camera.position.set(Math.max(-ARENA, Math.min(ARENA, spot[0])), 1.6, Math.max(-ARENA, Math.min(ARENA, spot[1])));
    yaw = f.h; pitch = 0;
    f.v = 0; f.y = 0.35; p.y = 0.35;
    f.group.rotation.x = f.group.rotation.z = 0;
    flying = null;
  }

  function flyUpdate(dt) {
    const f = flying, g = f.group;
    const gas = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const turn = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
    const climb = (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0);
    if (gas) f.v += gas * 16 * dt;
    else f.v -= Math.sign(f.v) * Math.min(Math.abs(f.v), 5 * dt);
    f.v = Math.max(-8, Math.min(36, f.v));
    f.h += turn * 1.7 * dt;
    f.y = Math.max(0.35, Math.min(90, f.y + climb * 12 * dt));
    const fx = -Math.sin(f.h), fz = -Math.cos(f.h);
    g.position.x += fx * f.v * dt;
    g.position.z += fz * f.v * dt;
    g.position.y = f.y;

    // Low flying hits buildings, trees, crates and cars
    if (f.y < 7) {
      tmpQ.set(g.position.x, 0, g.position.z);
      collide(tmpQ, 1.8);
      if (tmpQ.x !== g.position.x || tmpQ.z !== g.position.z) {
        g.position.x = tmpQ.x; g.position.z = tmpQ.z;
        f.v *= Math.pow(0.2, dt);
      }
    }
    // Below the wall height you stay inside the arena; above it you can fly away
    const lim = f.y > 5 ? 170 : ARENA - 1.5;
    g.position.x = Math.max(-lim, Math.min(lim, g.position.x));
    g.position.z = Math.max(-lim, Math.min(lim, g.position.z));

    // Banking and pitch, propeller
    const k = Math.min(1, 6 * dt);
    g.rotation.y = f.h;
    g.rotation.z += (turn * 0.4 - g.rotation.z) * k;
    g.rotation.x += (climb * 0.22 - g.rotation.x) * k;
    f.prop.rotation.z += dt * (20 + Math.abs(f.v) * 3);

    // Chase camera
    yaw = f.h; pitch = 0;
    camera.position.set(g.position.x - fx * 9, g.position.y + 3.4, g.position.z - fz * 9);
    camera.rotation.y = f.h;
    camera.rotation.x = -0.2;
  }

  // ---------- Cars ----------
  function syncCar(c) {
    const p = c.group.position, s = Math.abs(Math.sin(c.h)), co = Math.abs(Math.cos(c.h));
    const hw = s * 2.1 + co * 1.0, hd = co * 2.1 + s * 1.0;
    Object.assign(c.collider, { x0: p.x - hw, x1: p.x + hw, z0: p.z - hd, z1: p.z + hd });
  }

  function nearestCar() {
    let best = null, bd = 4.5 * 4.5;
    cars.forEach((c) => {
      const dx = c.group.position.x - camera.position.x, dz = c.group.position.z - camera.position.z;
      if (dx * dx + dz * dz < bd) { bd = dx * dx + dz * dz; best = c; }
    });
    return best;
  }

  function startEngine() {
    if (!audio || engine) return;
    const o = audio.createOscillator(); o.type = "sawtooth";
    const f = audio.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 320;
    const g = audio.createGain(); g.gain.value = 0.05;
    o.connect(f); f.connect(g); g.connect(audio.destination);
    o.start();
    engine = { o };
  }
  function stopEngine() {
    if (engine) { try { engine.o.stop(); } catch {} engine = null; }
  }

  function enterCar(c) {
    driving = c;
    c.collider.off = true;
    mouseDown = false;
    if (!c.lamp) {
      const s = new THREE.SpotLight(0xfff0c0, 2.4, 45, 0.55, 0.5, 1);
      s.position.set(0, 1, -1.5); s.target.position.set(0, 0.3, -14);
      c.group.add(s, s.target);
      c.lamp = s;
    }
    c.lamp.visible = true;
    startEngine();
    toast("Driving! W/S gas & brake · A/D steer · Space handbrake · E exit");
  }

  function exitCar() {
    const c = driving, p = c.group.position, h = c.h;
    const rx = Math.cos(h), rz = -Math.sin(h);
    let spot = [p.x + Math.sin(h) * 3.4, p.z + Math.cos(h) * 3.4];
    for (const s of [2.8, -2.8]) {
      const x = p.x + rx * s, z = p.z + rz * s;
      if (Math.abs(x) < ARENA && Math.abs(z) < ARENA && !blocked(x, z, 0.6)) { spot = [x, z]; break; }
    }
    camera.position.set(Math.max(-ARENA, Math.min(ARENA, spot[0])), 1.6, Math.max(-ARENA, Math.min(ARENA, spot[1])));
    yaw = h; pitch = 0;
    c.v = 0;
    c.collider.off = false;
    syncCar(c);
    if (c.lamp) c.lamp.visible = false;
    driving = null;
    stopEngine();
  }

  function toggleCar() {
    if (driving) { exitCar(); return; }
    const c = nearestCar();
    if (c) enterCar(c);
  }

  function driveUpdate(dt) {
    const c = driving, g = c.group;
    const gas = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const steer = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
    if (gas > 0) c.v += (c.v < 0 ? 20 : 13) * dt;
    else if (gas < 0) c.v -= (c.v > 0 ? 20 : 9) * dt;
    else c.v -= Math.sign(c.v) * Math.min(Math.abs(c.v), 4 * dt);
    if (keys.Space) c.v -= Math.sign(c.v) * Math.min(Math.abs(c.v), 22 * dt);
    c.v = Math.max(-8, Math.min(24, c.v));
    c.h += steer * 1.9 * dt * Math.max(-1, Math.min(1, c.v / 6));
    g.rotation.y = c.h;
    const fx = -Math.sin(c.h), fz = -Math.cos(c.h);
    g.position.x += fx * c.v * dt;
    g.position.z += fz * c.v * dt;

    // Collide using three circles along the car's length
    let hit = false;
    for (const off of [-1.3, 0, 1.3]) {
      const px = g.position.x + fx * off, pz = g.position.z + fz * off;
      tmpQ.set(px, 0, pz);
      collide(tmpQ, 1.15);
      const ddx = tmpQ.x - px, ddz = tmpQ.z - pz;
      if (ddx || ddz) { g.position.x += ddx; g.position.z += ddz; hit = true; }
    }
    if (hit) {
      if (Math.abs(c.v) > 9) tone(90, 40, 0.25, "square", 0.3);
      c.v *= Math.pow(0.3, dt);
    }
    g.position.x = Math.max(-(ARENA - 1.5), Math.min(ARENA - 1.5, g.position.x));
    g.position.z = Math.max(-(ARENA - 1.5), Math.min(ARENA - 1.5, g.position.z));

    // Run zombies over
    if (Math.abs(c.v) > 3) {
      zombies.forEach((z) => {
        if (z.userData.dying) return;
        for (const off of [-1.3, 0, 1.3]) {
          if (Math.hypot(z.position.x - (g.position.x + fx * off), z.position.z - (g.position.z + fz * off)) < 1.5) {
            hitZombie({ userData: { zombie: z, part: "body" } }, z.position.clone().setY(1), 9999);
            c.v *= 0.97;
            break;
          }
        }
      });
    }
    if (engine) engine.o.frequency.value = 45 + Math.abs(c.v) * 5;

    // Chase camera
    yaw = c.h; pitch = 0;
    camera.position.set(g.position.x - fx * 7.5, 3.6, g.position.z - fz * 7.5);
    camera.rotation.y = c.h;
    camera.rotation.x = -0.22;
    syncCar(c);
  }

  // Scale a box's UVs so a texture tiles at `t` metres per repeat on every face
  function tileUV(geo, w, h, d, t) {
    const uv = geo.attributes.uv, dim = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]], ou = Math.random(), ov = Math.random();
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, uv.getX(i) * dim[f][0] / t + ou, uv.getY(i) * dim[f][1] / t + ov);
    }
    return geo;
  }
  const groundY = (x, z) => (Math.hypot(x, z) < 8 ? 0.065 : Math.abs(x) < 3.5 || Math.abs(z) < 3.5 ? 0.04 : 0);

  function tuftGeo() {
    const a = new THREE.PlaneGeometry(0.75, 0.6); a.translate(0, 0.3, 0);
    const b = a.clone(); b.rotateY(Math.PI / 2);
    const g = new THREE.BufferGeometry();
    const cat = (k, n) => { const A = a.attributes[k].array, B = b.attributes[k].array, o = new Float32Array(A.length + B.length); o.set(A); o.set(B, A.length); g.setAttribute(k, new THREE.BufferAttribute(o, n)); };
    cat("position", 3); cat("uv", 2);
    const nrm = new Float32Array(24); for (let i = 1; i < 24; i += 3) nrm[i] = 1;
    g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    const ia = a.index.array, ib = b.index.array, idx = new Uint16Array(ia.length + ib.length);
    idx.set(ia); for (let i = 0; i < ib.length; i++) idx[ia.length + i] = ib[i] + 4;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  }

  function buildScenery() {
    const mat = (c, r = 0.9, m = 0, o) => new THREE.MeshStandardMaterial(Object.assign({ color: C(c), roughness: r, metalness: m }, o));
    const texMat = (t, c, r = 0.9, o) => mat(c, r, 0, Object.assign({ map: t, bumpMap: t.bumpTex || null, bumpScale: 0.6 }, o));
    const box = (w, h, d, m, x, y, z, shadow = true, tile = 0) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      if (tile) tileUV(geo, w, h, d, tile);
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true;
      scene.add(o);
      return o;
    };
    const solid = (x0, z0, x1, z1) => colliders.push({ x0, z0, x1, z1 });
    const dummy = new THREE.Object3D();
    const inst = (geo, m, list, cast = true, recv = true) => {
      const im = new THREE.InstancedMesh(geo, m, Math.max(1, list.length));
      im.count = list.length;
      list.forEach((a, i) => {
        dummy.position.set(a.x, a.y, a.z);
        dummy.rotation.set(a.rx || 0, a.ry || 0, a.rz || 0);
        dummy.scale.set(a.sx || a.s || 1, a.sy || a.s || 1, a.sz || a.s || 1);
        dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
        if (a.c) im.setColorAt(i, a.c);
      });
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = cast; im.receiveShadow = recv; im.frustumCulled = false;
      scene.add(im);
      return im;
    };
    const wet = (extra) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.06, metalness: 0.7, envMap: ENV, envMapIntensity: 1.5, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, extra));
    const lampSpots = [[14, 14], [-14, 14], [14, -14], [-14, -14], [42, 42], [-42, 42], [42, -42], [-42, -42]];

    // Dirt crossroads and cobbled plaza
    const roadMat = texMat(TX.road, 0xffffff, 1, { bumpScale: 0.8 });
    const roadMat2 = roadMat.clone(); roadMat2.polygonOffset = true; roadMat2.polygonOffsetFactor = -1; roadMat2.polygonOffsetUnits = -1;
    const roadGeo = new THREE.PlaneGeometry(160, 7);
    const rx = new THREE.Mesh(roadGeo, roadMat); rx.rotation.x = -Math.PI / 2; rx.position.y = 0.03; rx.receiveShadow = true;
    const rz = new THREE.Mesh(roadGeo, roadMat2); rz.rotation.order = "YXZ"; rz.rotation.set(-Math.PI / 2, Math.PI / 2, 0); rz.position.y = 0.036; rz.receiveShadow = true;
    scene.add(rx, rz);
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(8, 56), texMat(TX.cobble, 0xc4c6d0, 0.7, { bumpScale: 0.2 }));
    plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.07; plaza.receiveShadow = true;
    const rockMat = texMat(TX.rock, 0xffffff, 0.9);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(8, 0.15, 8, 72), rockMat);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.07; ring.receiveShadow = true;
    scene.add(plaza, ring);

    // Border wall with pillars and flickering torches
    const W = 82, T = 2, H = 3.2, L = 2 * W + T;
    const wallMat = texMat(TX.wall, 0xffffff, 0.92);
    box(L, H, T, wallMat, 0, H / 2, -W, true, 3); box(L, H, T, wallMat, 0, H / 2, W, true, 3);
    box(T, H, L, wallMat, -W, H / 2, 0, true, 3); box(T, H, L, wallMat, W, H / 2, 0, true, 3);
    box(L + 0.6, 0.3, T + 0.6, rockMat, 0, H + 0.15, -W, true, 2); box(L + 0.6, 0.3, T + 0.6, rockMat, 0, H + 0.15, W, true, 2);
    box(T + 0.6, 0.3, L + 0.6, rockMat, -W, H + 0.15, 0, true, 2); box(T + 0.6, 0.3, L + 0.6, rockMat, W, H + 0.15, 0, true, 2);
    const pillars = [], caps = [], sticks = [];
    const pillarGeo = new THREE.BoxGeometry(2.6, 4.2, 2.6); tileUV(pillarGeo, 2.6, 4.2, 2.6, 2);
    const capGeo = new THREE.BoxGeometry(3, 0.3, 3); tileUV(capGeo, 3, 0.3, 3, 2);
    const flameMat = new THREE.SpriteMaterial({ map: TX.glow.orange, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
    const coreMat = new THREE.SpriteMaterial({ map: TX.glow.core, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
    for (let i = -5; i <= 5; i++) {
      const p = i * 16;
      [[p, -W], [p, W], [-W, p], [W, p]].forEach(([x, z]) => {
        pillars.push({ x, y: 2.1, z }); caps.push({ x, y: 4.35, z }); sticks.push({ x, y: 4.95, z });
        const f = new THREE.Sprite(flameMat), c = new THREE.Sprite(coreMat);
        f.scale.set(3.4, 3.4, 1); f.position.set(x, 5.55, z); c.scale.set(1.1, 1.1, 1); c.position.set(x, 5.45, z);
        f.raycast = c.raycast = () => {};
        scene.add(f, c);
        torchFx.push({ glow: f, core: c, ph: Math.random() * 20 });
      });
    }
    inst(pillarGeo, rockMat, pillars); inst(capGeo, wallMat, caps);
    inst(new THREE.CylinderGeometry(0.07, 0.1, 1.1, 6), mat(0x2a1a0e, 1), sticks, false, false);
    inst(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff9a30 }), sticks.map((s) => ({ x: s.x, y: s.y + 0.6, z: s.z })), false, false);

    // Ruined houses (plaster / brick / boarded planks) with gable roofs and lit windows
    const woodMats = [TX.plaster, TX.brick, TX.planks];
    const roofMat = texMat(TX.shingle, 0xffffff, 0.95);
    const doorMat = texMat(TX.planks, 0x6a5848, 0.9);
    const winGeo = new THREE.PlaneGeometry(1.0, 1.25);
    const winMats = TX.win.map((t, i) => new THREE.MeshStandardMaterial({ map: t, emissiveMap: i === 1 ? null : t, emissive: i === 1 ? 0x000000 : 0xffffff, emissiveIntensity: 1.05, roughness: 0.35, metalness: 0.2, envMap: ENV, envMapIntensity: 0.8 }));
    const winGlow = new THREE.SpriteMaterial({ map: TX.glow.warm, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.38 });
    const chimMat = texMat(TX.brick, 0x907060, 0.95);
    function gable(span, len, rh) {
      const s = new THREE.Shape(); s.moveTo(-span / 2, 0); s.lineTo(span / 2, 0); s.lineTo(0, rh); s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false }); g.translate(0, 0, -len / 2); return g;
    }
    function house(cx, cz, w, d, h, c) {
      const wm = texMat(pick(woodMats), 0xffffff, 0.95);
      wm.color.copy(C(c)).multiplyScalar(2.6);
      box(w, h, d, wm, cx, h / 2, cz, true, 3);
      const rh = 1.7, along = d >= w;
      const roof = new THREE.Mesh(gable(along ? w + 1.2 : d + 1.2, (along ? d : w) + 1.2, rh), roofMat);
      roof.position.set(cx, h, cz); if (!along) roof.rotation.y = Math.PI / 2;
      roof.castShadow = true; roof.receiveShadow = true; scene.add(roof);
      if (Math.random() < 0.6) box(0.8, 2.4, 0.8, chimMat, cx + (along ? w * 0.25 : 0), h + 1.1, cz + (along ? 0 : d * 0.25), true, 1.5);
      const wp = (x, z, ry, nx, nz) => {
        const r = Math.random(), kind = r < 0.45 ? 0 : r < 0.75 ? 1 : 2;
        const m = new THREE.Mesh(winGeo, winMats[kind]);
        m.position.set(x + nx * 0.03, h * 0.55, z + nz * 0.03); m.rotation.y = ry; scene.add(m);
        if (kind !== 1) { const s = new THREE.Sprite(winGlow); s.scale.set(3.2, 3.6, 1); s.position.set(x + nx * 0.45, h * 0.55, z + nz * 0.45); s.raycast = () => {}; scene.add(s); }
      };
      for (const k of [-1, 1]) { wp(cx + k * w / 4, cz + d / 2, 0, 0, 1); wp(cx + k * w / 4, cz - d / 2, Math.PI, 0, -1); wp(cx + w / 2, cz + k * d / 4, Math.PI / 2, 1, 0); wp(cx - w / 2, cz + k * d / 4, -Math.PI / 2, -1, 0); }
      box(1.3, 2.2, 0.15, doorMat, cx, 1.1, cz + d / 2 + 0.05, false);
      box(2.0, 0.16, 0.9, rockMat, cx, 0.08, cz + d / 2 + 0.45, false, 1);
      solid(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2);
    }
    house(-29, -29, 10, 8, 4.5, 0x5c4a3e);
    house(30, -30, 9, 9, 5.2, 0x4a4f5c);
    house(-31, 30, 8, 10, 4.2, 0x57503f);
    house(29, 29, 11, 8, 5.6, 0x4b3f52);
    [[-62, -20, 9, 8, 4.5, 0x5c4a3e], [63, -22, 10, 9, 5, 0x4a4f5c], [-60, 26, 9, 9, 4.4, 0x57503f], [62, 24, 11, 8, 5.4, 0x4b3f52],
     [-22, -64, 8, 9, 4.6, 0x4a4f5c], [24, -62, 10, 8, 5, 0x5c4a3e], [-26, 62, 9, 8, 4.8, 0x4b3f52], [22, 64, 8, 9, 4.4, 0x57503f],
     [-64, -62, 10, 9, 5.2, 0x57503f], [64, -64, 9, 10, 4.8, 0x5c4a3e], [-64, 64, 10, 8, 5, 0x4a4f5c], [64, 62, 9, 9, 5.6, 0x4b3f52]].forEach((h) => house(...h));

    // Wrecked cars (drivable)
    function car(x, z, turned, color) {
      const g = buildCarModel(color);
      g.position.set(x, 0, z);
      const h = turned ? Math.PI / 2 : 0;
      g.rotation.y = h;
      scene.add(g);
      const c = { group: g, h, v: 0, x0: x, z0: z, h0: h, lamp: null, collider: { x0: 0, z0: 0, x1: 0, z1: 0, off: false } };
      colliders.push(c.collider);
      syncCar(c);
      cars.push(c);
    }
    car(-21, 2, true, 0x6b2020); car(3, -22, false, 0x2a4a6b); car(2, 27, false, 0x555a60);
    car(22, -3, true, 0x6b5a20); car(-9, -37, false, 0x3b6b3b);
    car(-48, 2, true, 0x2a6b6b); car(46, -2, true, 0x7a3a8a); car(3, -52, false, 0x8a6b2a); car(-2, 54, false, 0x2a3b8a);

    // Crate and barrel stacks
    const crateMat = texMat(TX.crate, 0xffffff, 0.9);
    const barrelMats = [0xc84040, 0x3a78c8].map((c) => texMat(TX.barrel, c, 0.45, { metalness: 0.5, envMap: ENV, envMapIntensity: 0.7 }));
    const barrelGeo = new THREE.CylinderGeometry(0.4, 0.4, 1.1, 14);
    [[-12, -7], [11, 9], [16, -19], [-18, 18], [9, -31], [-37, 6], [-50, -35], [48, 40], [-58, 12], [40, -48], [-30, 48], [60, -10]].forEach(([x, z], i) => {
      box(1.2, 1.2, 1.2, crateMat, x, 0.6, z).rotation.y = rnd(-0.12, 0.12);
      box(1.2, 1.2, 1.2, crateMat, x + 1.3, 0.6, z + 0.2).rotation.y = rnd(-0.12, 0.12);
      box(1, 1, 1, crateMat, x + 0.5, 1.7, z + 0.1).rotation.y = rnd(-0.3, 0.3);
      const b = new THREE.Mesh(barrelGeo, barrelMats[i % 2]);
      b.position.set(x - 1, 0.55, z + 0.8); b.castShadow = true; b.receiveShadow = true; b.rotation.y = Math.random();
      scene.add(b);
      solid(x - 1.5, z - 0.8, x + 2, z + 1.4);
    });

    // Forest, graves and bushes inside the walls (instanced)
    const treeL = { trunk: [], cone: [[], [], []], slab: [], cv: [], ch: [], bush: [] };
    const tint = (v, a = 0.85) => new THREE.Color(v * a, v, v * a);
    function tree(x, z, solidTrunk) {
      const s = 0.8 + Math.random() * 0.7;
      treeL.trunk.push({ x, y: 1.2 * s, z, s, ry: Math.random() * 6, c: tint(rnd(0.8, 1.2), 1) });
      for (let j = 0; j < 3; j++) treeL.cone[j].push({ x, y: (2.8 + j * 1.3) * s, z, s, ry: Math.random() * 6, c: tint(rnd(0.7, 1.15) * [1, 1.1, 0.85][j]) });
      if (solidTrunk) solid(x - 0.4, z - 0.4, x + 0.4, z + 0.4);
    }
    function grave(x, z) {
      treeL.slab.push({ x, y: 0.6, z, ry: Math.random() * Math.PI, rz: (Math.random() - 0.5) * 0.25, c: tint(rnd(0.8, 1.15), 1) });
      if (Math.random() < 0.4) { treeL.cv.push({ x: x + 1.1, y: 0.45, z }); treeL.ch.push({ x: x + 1.1, y: 0.7, z }); }
    }
    function bush(x, z) { treeL.bush.push({ x, y: 0.45, z, sx: 1, sy: 0.7, sz: 1, ry: Math.random() * 6, c: tint(rnd(0.7, 1.1)) }); }
    let placed = 0;
    for (let tries = 0; tries < 1800 && placed < 230; tries++) {
      const x = (Math.random() * 2 - 1) * 78, z = (Math.random() * 2 - 1) * 78;
      if (Math.abs(x) < 5 || Math.abs(z) < 5 || Math.hypot(x, z) < 11 || blocked(x, z, 3)) continue;
      if (lampSpots.some(([lx, lz]) => Math.hypot(x - lx, z - lz) < 3)) continue;
      const k = Math.random();
      if (k < 0.5) tree(x, z, true); else if (k < 0.8) grave(x, z); else bush(x, z);
      placed++;
    }
    // Backdrop forest outside the walls
    for (let i = 0; i < 80; i++) {
      const a = Math.random() * Math.PI * 2, r = 92 + Math.random() * 60;
      tree(Math.cos(a) * r, Math.sin(a) * r, false);
    }
    const leafMat = texMat(TX.leaf, 0xffffff, 1, { bumpMap: null });
    inst(new THREE.CylinderGeometry(0.2, 0.32, 2.4, 8), texMat(TX.bark, 0xffffff, 1), treeL.trunk);
    [0, 1, 2].forEach((j) => inst(new THREE.ConeGeometry(1.9 - j * 0.45, 2.4, 9), leafMat, treeL.cone[j]));
    inst(new THREE.BoxGeometry(0.8, 1.2, 0.22), rockMat, treeL.slab);
    inst(new THREE.BoxGeometry(0.15, 0.9, 0.15), rockMat, treeL.cv); inst(new THREE.BoxGeometry(0.55, 0.14, 0.14), rockMat, treeL.ch);
    inst(new THREE.SphereGeometry(0.8, 9, 7), leafMat, treeL.bush);

    // Ground detail: grass tufts, rubble, blood stains and rain puddles
    const tufts = [], rubble = [], stains = [], puddles = [];
    for (let i = 0, n = 0; i < 4000 && n < 1100; i++) {
      const x = (Math.random() * 2 - 1) * 84, z = (Math.random() * 2 - 1) * 84;
      if (Math.abs(x) < 4.5 || Math.abs(z) < 4.5 || Math.hypot(x, z) < 9.5) continue;
      tufts.push({ x, y: 0, z, ry: Math.random() * 3, s: rnd(0.7, 1.5), c: tint(rnd(0.55, 1.1), 0.9) }); n++;
    }
    inst(tuftGeo(), new THREE.MeshStandardMaterial({ map: TX.tuft, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 }), tufts, false, true);
    for (let i = 0, n = 0; i < 1200 && n < 170; i++) {
      const x = (Math.random() * 2 - 1) * 80, z = (Math.random() * 2 - 1) * 80;
      if (blocked(x, z, 0.4)) continue;
      const sx = rnd(0.12, 0.5), sy = rnd(0.06, 0.24), sz = rnd(0.1, 0.4), v = rnd(0.55, 1.1);
      rubble.push({ x, y: groundY(x, z) + sy / 2 - 0.02, z, sx, sy, sz, ry: Math.random() * 6, rz: rnd(-0.3, 0.3), c: new THREE.Color(v, v * 0.95, v * 0.9) }); n++;
    }
    inst(new THREE.BoxGeometry(1, 1, 1), texMat(TX.rock, 0xb0b0b0, 0.95, { bumpMap: null }), rubble, true, true);
    for (let i = 0; i < 30; i++) {
      const x = (Math.random() * 2 - 1) * 78, z = (Math.random() * 2 - 1) * 78, s = rnd(1.2, 3.2);
      stains.push({ x, y: groundY(x, z) + 0.014, z, rx: -Math.PI / 2, rz: Math.random() * 6, s });
    }
    inst(new THREE.PlaneGeometry(1, 1), wet({ map: TX.splat, emissiveMap: TX.splat, emissive: C(0x500808), roughness: 0.35, metalness: 0, envMapIntensity: 0.5 }), stains, false, true);
    for (let i = 0; i < 14; i++) {
      const x = (Math.random() * 2 - 1) * 74, z = (Math.random() * 2 - 1) * 74, s = rnd(0.9, 2.6);
      puddles.push({ x, y: groundY(x, z) + 0.02, z, rx: -Math.PI / 2, sx: s, sy: s * rnd(0.55, 1), sz: 1, ry: 0, rz: Math.random() * 3 });
    }
    inst(new THREE.CircleGeometry(1, 20), wet({ color: C(0x06080f), opacity: 0.82 }), puddles, false, true);

    // Street lamps at the plaza corners, flickering (real light + halo + light pool on the ground)
    const poleMat = mat(0x23262e, 0.5, 0.7, { envMap: ENV, envMapIntensity: 0.8 });
    const poolGeo = new THREE.CircleGeometry(7, 32);
    lampSpots.forEach(([x, z]) => {
      const gy = groundY(x, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 4.2, 8), poleMat);
      pole.position.set(x, 2.1, z); pole.castShadow = true;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.4, 8), poleMat); base.position.set(x, 0.2, z);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.42, 0.26, 10, 1, true), new THREE.MeshStandardMaterial({ color: C(0x1c1e24), roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide }));
      shade.position.set(x, 4.5, z); shade.castShadow = true;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffe0a8 }));
      bulb.position.set(x, 4.3, z);
      const light = new THREE.PointLight(0xffc477, 1.4, 20, 2);
      light.position.set(x, 4.1, z);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: TX.glow.warm, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9, fog: false }));
      halo.scale.set(6.5, 6.5, 1); halo.position.set(x, 4.3, z); halo.raycast = () => {};
      const pool = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({ map: TX.glow.pool, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      pool.rotation.x = -Math.PI / 2; pool.position.set(x, gy + 0.03, z);
      scene.add(pole, base, shade, bulb, light, halo, pool);
      lampFx.push({ light, base: 1.4, ph: Math.random() * 10, halo, pool });
    });

    // Low drifting ground mist
    const mistMat = new THREE.SpriteMaterial({ map: TX.mist, color: 0x7f90bf, transparent: true, opacity: 0.2, depthWrite: false });
    for (let i = 0; i < 26; i++) {
      const s = new THREE.Sprite(mistMat), x = (Math.random() * 2 - 1) * 80, z = (Math.random() * 2 - 1) * 80;
      s.scale.set(rnd(18, 30), rnd(5, 8), 1); s.position.set(x, rnd(1.2, 2.2), z); s.raycast = () => {};
      scene.add(s);
      mistFx.push({ s, x, z, ph: Math.random() * 20 });
    }
  }

  function flicker(t) {
    skyMat.uniforms.time.value = t;
    for (let i = 0; i < lampFx.length; i++) {
      const l = lampFx[i], f = 0.85 + 0.15 * Math.sin(t * 7 + l.ph) * Math.sin(t * 2.3 + l.ph);
      l.light.intensity = l.base * f; l.halo.material.opacity = 0.9 * f; l.pool.material.opacity = 0.5 * f;
    }
    for (let i = 0; i < torchFx.length; i++) {
      const s = torchFx[i], f = 0.8 + 0.2 * Math.sin(t * 12 + s.ph) + 0.1 * Math.sin(t * 5.3 + s.ph * 2);
      s.glow.scale.setScalar(3.4 * f); s.core.scale.setScalar(1.1 * f);
    }
    for (let i = 0; i < mistFx.length; i++) {
      const m = mistFx[i];
      m.s.position.x = m.x + Math.sin(t * 0.07 + m.ph) * 4; m.s.position.z = m.z + Math.cos(t * 0.05 + m.ph) * 4;
    }
  }

  function drawMap() {
    const S = mapCanvas.width, k = S / 170, c = mapCtx;
    const X = (x) => (x + 85) * k, Z = (z) => (z + 85) * k;
    c.clearRect(0, 0, S, S);
    c.fillStyle = "rgba(7,8,23,0.7)"; c.fillRect(0, 0, S, S);
    c.fillStyle = "rgba(150,110,70,0.45)";
    c.fillRect(X(-81), Z(-3.5), 162 * k, 7 * k); c.fillRect(X(-3.5), Z(-81), 7 * k, 162 * k);
    c.fillStyle = "#8a90a6";
    colliders.forEach((b) => c.fillRect(X(b.x0), Z(b.z0), Math.max(1.5, (b.x1 - b.x0) * k), Math.max(1.5, (b.z1 - b.z0) * k)));
    c.strokeStyle = "#ff9a3c"; c.lineWidth = 2; c.strokeRect(X(-81), Z(-81), 162 * k, 162 * k);
    pickups.forEach((p) => {
      c.fillStyle = "#" + PICKUP_COLORS[p.type].toString(16).padStart(6, "0");
      c.beginPath(); c.arc(X(p.group.position.x), Z(p.group.position.z), 3, 0, 6.3); c.fill();
    });
    c.fillStyle = "#ff4040";
    zombies.forEach((z) => { if (!z.userData.dying) c.fillRect(X(z.position.x) - 1.5, Z(z.position.z) - 1.5, 3, 3); });
    c.save();
    const me = driving ? driving.group.position : flying ? flying.group.position : camera.position;
    c.translate(X(me.x), Z(me.z));
    c.rotate(Math.atan2(-Math.cos(yaw), -Math.sin(yaw)));
    c.fillStyle = "#5ee7ff";
    c.beginPath(); c.moveTo(7, 0); c.lineTo(-4, -4.5); c.lineTo(-4, 4.5); c.closePath(); c.fill();
    c.restore();
  }

  // ---------- Guns ----------
  function gunMats() {
    if (GM) return GM;
    const env = { envMap: ENV, envMapIntensity: 1.6 };
    GM = {
      cache: new Map(),
      dark: new THREE.MeshStandardMaterial({ color: C(0x2a2d35), roughness: 0.42, metalness: 0.5, emissive: C(0x07080c), ...env }),
      steel: new THREE.MeshStandardMaterial({ color: C(0xaab0bb), roughness: 0.32, metalness: 0.7, emissive: C(0x0a0b0e), ...env }),
      wood: new THREE.MeshStandardMaterial({ color: C(0x6a4428), roughness: 0.62, metalness: 0.05, envMap: ENV, envMapIntensity: 0.3 }),
      grip: new THREE.MeshStandardMaterial({ color: C(0x1e1e22), roughness: 0.9, metalness: 0.1 }),
      shell: new THREE.MeshStandardMaterial({ color: C(0xc8302a), roughness: 0.5, metalness: 0.2 }),
      lens: new THREE.MeshBasicMaterial({ color: 0x4ab8ff }),
      lvl: {},
    };
    return GM;
  }
  const gbox = (w, h, d) => { const M = gunMats().cache, k = `b${w},${h},${d}`; if (!M.has(k)) M.set(k, new THREE.BoxGeometry(w, h, d)); return M.get(k); };
  const gcyl = (r1, r2, l, n = 12) => { const M = gunMats().cache, k = `c${r1},${r2},${l},${n}`; if (!M.has(k)) { const g = new THREE.CylinderGeometry(r1, r2, l, n); g.rotateX(Math.PI / 2); M.set(k, g); } return M.get(k); };

  function buildGunModel(id, lvl) {
    const w = WEAPONS[id], M = gunMats();
    const g = new THREE.Group();
    if (!M[id]) M[id] = new THREE.MeshStandardMaterial({ color: C(w.color), roughness: 0.45, metalness: 0.45, emissive: C(0x0a0c10), envMap: ENV, envMapIntensity: 1.6 });
    const metal = M[id], dark = M.dark, steel = M.steel;
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
    const [bw, bh, bl] = w.body, cz = -bl / 2 + 0.1, front = -bl + 0.1, tip = front - w.barrel;
    add(gbox(bw, bh, bl), metal, 0, 0, cz);                                                       // receiver
    add(gbox(bw * 0.7, 0.022, bl * 0.96), dark, 0, bh / 2 + 0.011, cz);                           // top rail
    add(gbox(bw + 0.008, bh * 0.3, bl * 0.28), dark, 0, bh * 0.1, cz + bl * 0.12);                // ejection port
    add(gcyl(0.025, 0.028, w.barrel, 12), steel, 0, 0.02, front - w.barrel / 2);                  // barrel
    add(gcyl(0.036, 0.036, 0.04, 12), dark, 0, 0.02, tip + 0.02);                                  // muzzle ring
    add(gbox(0.012, 0.03, 0.014), dark, 0, 0.05, tip + 0.05);                                      // front sight
    add(gbox(0.05, 0.024, 0.02), dark, 0, bh / 2 + 0.03, 0.06);                                    // rear sight
    add(gbox(0.014, 0.012, 0.14), dark, 0, -bh / 2 - 0.055, cz + bl * 0.12);                       // trigger guard
    add(gbox(0.014, 0.05, 0.012), dark, 0, -bh / 2 - 0.03, cz + bl * 0.12 - 0.07);
    add(gbox(0.01, 0.035, 0.012), steel, 0, -bh / 2 - 0.025, cz + bl * 0.12 + 0.01);               // trigger
    const grip = add(gbox(0.09, 0.22, 0.12), M.grip, 0, -0.16, 0.1); grip.rotation.x = 0.18;
    if (id === "pistol") add(gbox(bw * 1.02, bh * 0.42, bl * 0.98), steel, 0, bh * 0.3, cz);       // slide
    if (id === "smg" || id === "rifle") add(gbox(0.07, id === "smg" ? 0.3 : 0.24, 0.1), dark, 0, -0.19, -bl * 0.45).rotation.x = 0.12;
    if (id === "smg") {
      add(gcyl(0.045, 0.045, 0.2, 12), dark, 0, 0.02, front - 0.1);                               // barrel shroud
      add(gbox(0.014, 0.014, 0.3), dark, -0.03, -0.01, 0.25); add(gbox(0.014, 0.014, 0.3), dark, 0.03, -0.01, 0.25);
      add(gbox(0.075, 0.12, 0.02), dark, 0, -0.03, 0.4);                                           // folding stock
    }
    if (id === "shotgun" || id === "rifle") add(gbox(0.1, 0.16, 0.35), M.wood, 0, -0.03, 0.34);     // stock
    if (id === "shotgun") {
      add(gbox(0.14, 0.09, 0.3), M.wood, 0, -0.06, -bl * 0.75);                                   // pump
      for (let i = 0; i < 4; i++) add(gbox(0.145, 0.095, 0.012), dark, 0, -0.06, -bl * 0.75 - 0.1 + i * 0.065);
      add(gcyl(0.03, 0.03, 0.5, 10), dark, 0, -0.045, front - 0.18);                              // magazine tube
      for (let i = 0; i < 3; i++) add(gcyl(0.017, 0.017, 0.07, 8), M.shell, 0.066, 0.01, cz + 0.1 - i * 0.055);
    }
    if (id === "rifle") {
      add(gcyl(0.032, 0.032, 0.3, 12), dark, 0, 0.12, -bl * 0.4);                                  // scope
      add(gcyl(0.04, 0.04, 0.05, 12), dark, 0, 0.12, -bl * 0.4 - 0.16); add(gcyl(0.036, 0.036, 0.04, 12), dark, 0, 0.12, -bl * 0.4 + 0.15);
      add(gcyl(0.028, 0.028, 0.006, 12), M.lens, 0, 0.12, -bl * 0.4 - 0.188);                      // lens glint
      add(gbox(0.03, 0.04, 0.03), dark, 0, 0.085, -bl * 0.4 - 0.08); add(gbox(0.03, 0.04, 0.03), dark, 0, 0.085, -bl * 0.4 + 0.08);
      add(gbox(0.02, 0.02, 0.07), steel, 0.065, 0.03, cz + 0.12);                                  // bolt handle
    }
    if (lvl > 1) {
      if (!M.lvl[lvl]) { const c = C(LEVEL_COLORS[lvl]); M.lvl[lvl] = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.6 }); }
      add(gbox(bw + 0.012, 0.025, bl * 0.8), M.lvl[lvl], 0, bh / 2 + 0.02, cz);
      add(gbox(0.008, bh * 0.5, bl * 0.6), M.lvl[lvl], bw / 2 + 0.003, 0, cz).castShadow = false;
    }
    g.traverse((m) => { if (m.isMesh) m.castShadow = false; });
    return { group: g, muzzleZ: tip };
  }

  function buildGun() {
    if (gun) camera.remove(gun);
    const { group, muzzleZ } = buildGunModel(current, owned[current].lvl);
    gun = group;
    gun.position.set(0.26, -0.24, -0.5);
    muzzleFlash = new THREE.Mesh(G.flashGeo, G.flashMat);
    muzzleFlash.add(new THREE.Mesh(G.flashCore, G.flashCoreMat));
    muzzleFlash.position.set(0, 0.02, muzzleZ - 0.07);
    muzzleFlash.visible = false;
    muzzleLight.position.copy(muzzleFlash.position);
    gun.add(muzzleFlash, muzzleLight);
    camera.add(gun);
  }

  function switchTo(id) {
    if (!id || !owned[id] || id === current) return;
    current = id;
    buildGun();
    updateHud();
  }

  // ---------- Pickups ----------
  const BEAMS = {};
  function spawnPickup(type, x, z) {
    const g = new THREE.Group();
    const item = new THREE.Group();
    if (type === "health") {
      if (!BEAMS.hm) BEAMS.hm = {
        box: new THREE.MeshStandardMaterial({ color: C(0xf2f2f2), roughness: 0.4, metalness: 0.1 }),
        red: new THREE.MeshStandardMaterial({ color: C(0xe02828), emissive: C(0xa01414), roughness: 0.4 }),
        gb: new THREE.BoxGeometry(0.55, 0.4, 0.4), ga: new THREE.BoxGeometry(0.34, 0.1, 0.42), gc: new THREE.BoxGeometry(0.1, 0.34, 0.42), clasp: new THREE.BoxGeometry(0.1, 0.06, 0.42),
      };
      const H = BEAMS.hm;
      item.add(new THREE.Mesh(H.gb, H.box), new THREE.Mesh(H.ga, H.red), new THREE.Mesh(H.gc, H.red));
      const lid = new THREE.Mesh(H.clasp, H.box); lid.position.set(0.2, 0.18, 0); item.add(lid);
    } else {
      const m = buildGunModel(type, 1).group;
      m.scale.setScalar(1.3);
      item.add(m);
    }
    const col = PICKUP_COLORS[type];
    if (!BEAMS[col]) {
      const hex = "#" + col.toString(16).padStart(6, "0");
      BEAMS[col] = {
        beam: new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
        glow: new THREE.SpriteMaterial({ map: glowTexture(hex), blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
        ring: new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
        pool: new THREE.MeshBasicMaterial({ map: glowTexture(hex), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }),
      };
    }
    const B = BEAMS[col];
    if (!BEAMS.geo) BEAMS.geo = { beam: new THREE.CylinderGeometry(0.3, 0.3, 7, 12, 1, true), core: new THREE.CylinderGeometry(0.08, 0.08, 7, 6, 1, true), ring: new THREE.RingGeometry(0.85, 1.05, 40), pool: new THREE.CircleGeometry(1.8, 24) };
    const beam = new THREE.Mesh(BEAMS.geo.beam, B.beam);
    beam.position.y = 3.5;
    const core = new THREE.Mesh(BEAMS.geo.core, B.beam); core.position.y = 3.5;
    const glow = new THREE.Sprite(B.glow);
    glow.scale.set(2.6, 2.6, 1);
    glow.position.y = 1;
    const ring = new THREE.Mesh(BEAMS.geo.ring, B.ring); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.09;
    const pool = new THREE.Mesh(BEAMS.geo.pool, B.pool); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.085;
    g.add(item, beam, core, glow, ring, pool);
    g.position.set(x, groundY(x, z), z);
    scene.add(g);
    pickups.push({ group: g, item, type, t: Math.random() * 6 });
  }

  function randomPickupType() {
    const r = Math.random();
    return r < 0.28 ? "smg" : r < 0.55 ? "shotgun" : r < 0.78 ? "rifle" : "health";
  }

  function randomSpot() {
    let x, z;
    do {
      const a = Math.random() * Math.PI * 2, r = 6 + Math.random() * 52;
      x = Math.max(-72, Math.min(72, camera.position.x * 0.3 + Math.cos(a) * r));
      z = Math.max(-72, Math.min(72, camera.position.z * 0.3 + Math.sin(a) * r));
    } while (blocked(x, z, 1.5));
    return [x, z];
  }

  function collect(p) {
    scene.remove(p.group);
    pickups.splice(pickups.indexOf(p), 1);
    tone(500, 1000, 0.12, "sine", 0.25); setTimeout(() => tone(800, 1500, 0.15, "sine", 0.25), 90);
    if (p.type === "health") {
      health = Math.min(100, health + 35);
      toast("+35 health");
      updateHud();
      return;
    }
    const w = WEAPONS[p.type];
    if (owned[p.type]) {
      const o = owned[p.type];
      o.ammo += w.grant;
      if (o.lvl < MAX_LEVEL) { o.lvl++; toast(`${w.name} upgraded to Lv ${o.lvl}!  (+damage, faster fire)`); }
      else toast(`${w.name} is max level — ammo refilled`);
      if (current === p.type) buildGun(); else switchTo(p.type);
    } else {
      owned[p.type] = { lvl: 1, ammo: w.grant };
      toast(`Picked up ${w.name}!`);
      switchTo(p.type);
    }
    updateHud();
  }

  // ---------- Zombies ----------
  const SKINS = [0x9ec28a, 0xa9c0a2, 0x8aae94, 0xb6c691, 0x9db4a6];
  const SHIRTS = [0x4a5a96, 0x964a4a, 0x4e7650, 0x6a6a6a, 0x8a7a3a, 0x3a3a46];
  const PANTS = [0x35334a, 0x4a4030, 0x2e363e, 0x3a2e2e];
  const HAIRS = [0x16120e, 0x2a2018, 0x4a4a4a, 0x5a3a1a];

  function makeZombie() {
    const g = new THREE.Group();
    const std = (c, map) => new THREE.MeshStandardMaterial({ color: C(c), map, roughness: 0.88 });
    const skin = std(pick(SKINS), TX.skin), shirt = std(pick(SHIRTS), TX.cloth), pants = std(pick(PANTS), TX.cloth);
    const M = G.m;
    g.userData.mats = [skin, shirt, pants];

    function mesh(geo, mat, parent, x, y, z, kind, cast) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = !!cast;
      m.userData.part = kind;
      m.userData.zombie = g;
      parent.add(m);
      return m;
    }
    const lean = new THREE.Group(); // whole body leans forward
    lean.rotation.x = 0.18;
    g.add(lean);

    const ripped = Math.random() < 0.3;
    mesh(G.torso, shirt, lean, 0, 1.2, 0, "body", true);
    mesh(G.belt, M.belt, lean, 0, 0.77, 0, "body");
    for (let i = 0; i < 2; i++) {
      const w = mesh(G.wound, M.gore, lean, (Math.random() - 0.5) * 0.4, 1.0 + Math.random() * 0.4, 0.22, "body");
      w.rotation.z = Math.random() * 3;
    }
    if (ripped) { // shirt torn open: ribs showing
      mesh(G.patch, skin, lean, 0.12, 1.28, 0.215, "body");
      for (let i = 0; i < 3; i++) mesh(G.rib, M.bone, lean, 0.12, 1.2 + i * 0.075, 0.228, "body");
    }
    mesh(G.neck, skin, lean, 0, 1.7, 0.02, "body");
    const head = mesh(G.head, skin, lean, 0, 1.9, 0.05, "head", true);
    head.scale.set(1, 1.1, 1);
    if (Math.random() < 0.65) { // patchy hair
      const hair = mesh(G.hair, new THREE.MeshStandardMaterial({ color: C(pick(HAIRS)), roughness: 1 }), head, 0, 0.02, -0.02, "head");
      hair.rotation.x = -0.35;
    }
    const jaw = mesh(G.jaw, M.gore, head, 0, -0.2, 0.1, "head");
    jaw.rotation.x = 0.3;
    mesh(G.teeth, M.bone, jaw, 0, 0.055, 0.075, "head");
    mesh(G.eye, M.eye, head, -0.1, 0.05, 0.25, "head");
    mesh(G.eye, M.eye, head, 0.1, 0.05, 0.25, "head");
    for (const sx of [-1, 1]) {
      const s = new THREE.Sprite(M.eyeGlow);
      s.scale.set(0.34, 0.34, 1); s.position.set(sx * 0.1, 0.05, 0.3); s.raycast = () => {};
      head.add(s);
    }

    const armL = new THREE.Group(), armR = new THREE.Group();
    armL.position.set(-0.47, 1.5, 0); armR.position.set(0.47, 1.5, 0);
    for (const a of [armL, armR]) {
      mesh(G.upper, shirt, a, 0, 0, 0.22, "body", true);
      mesh(G.fore, skin, a, 0, 0, 0.66, "body");
      mesh(G.hand, skin, a, 0, -0.02, 0.97, "body");
      mesh(G.claws, M.bone, a, 0, -0.03, 1.08, "body");
    }
    lean.add(armL, armR);

    const legL = new THREE.Group(), legR = new THREE.Group();
    legL.position.set(-0.18, 0.78, 0); legR.position.set(0.18, 0.78, 0);
    for (const l of [legL, legR]) {
      mesh(G.leg, pants, l, 0, -0.39, 0, "body", true);
      mesh(G.shoe, M.shoe, l, 0, -0.72, 0.07, "body");
    }
    mesh(G.patch, skin, legR, 0, -0.45, 0.155, "body").scale.set(0.8, 1.2, 1);
    g.add(legL, legR);

    const s = 0.9 + Math.random() * 0.25, wd = 0.92 + Math.random() * 0.22;
    g.scale.set(s * wd, s, s * wd);
    g.userData.hp = 100 + wave * 8;
    g.userData.dying = 0;
    g.userData.phase = Math.random() * 6;
    g.userData.speed = 1.4 + Math.random() * 0.8 + Math.min(wave, 8) * 0.18;
    g.userData.limbs = { armL, armR, legL, legR };
    return g;
  }

  function spawnZombie() {
    const z = makeZombie();
    const a = Math.random() * Math.PI * 2;
    const r = 30 + Math.random() * 8;
    z.position.set(
      Math.max(-ARENA, Math.min(ARENA, camera.position.x + Math.cos(a) * r)), 0,
      Math.max(-ARENA, Math.min(ARENA, camera.position.z + Math.sin(a) * r))
    );
    scene.add(z);
    zombies.push(z);
  }

  function splat(x, z, s) {
    if (!decals.length) return;
    const d = decals[decalI = (decalI + 1) % decals.length];
    d.visible = true;
    d.position.set(x, groundY(x, z) + 0.016 + (decalI % 7) * 0.0006, z);
    d.rotation.z = Math.random() * 6.3;
    d.scale.set(s, s, 1);
  }

  function blood(point, n, speed) {
    for (let i = 0; i < n && particles.length < 220; i++) {
      const m = new THREE.Mesh(G.blood, G.bloodMats[(Math.random() * 3) | 0]);
      m.position.copy(point);
      m.scale.setScalar(0.5 + Math.random() * 1.1);
      scene.add(m);
      particles.push({
        m, life: 0.5 + Math.random() * 0.6, landed: false,
        v: new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed * 0.8, (Math.random() - 0.5) * speed),
      });
    }
  }

  function tracer(from, to) {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 0.05) return;
    const line = new THREE.Mesh(G.tracerGeo, G.tracerMat);
    line.position.set(from.x + dx / 2, from.y + dy / 2, from.z + dz / 2);
    line.lookAt(to);
    line.scale.set(1, 1, len);
    line.raycast = () => {};
    scene.add(line);
    tracers.push({ line, life: 0.07 });
  }

  function updateEffects(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.v.y -= 9 * dt;
      p.m.position.addScaledVector(p.v, dt);
      if (p.m.position.y < 0.04) {
        p.m.position.y = 0.04; p.v.set(0, 0, 0);
        if (!p.landed) { p.landed = true; if (Math.random() < 0.2) splat(p.m.position.x, p.m.position.z, 0.3 + Math.random() * 0.5); }
      }
      if (p.life <= 0) { scene.remove(p.m); particles.splice(i, 1); }
    }
    for (let i = tracers.length - 1; i >= 0; i--) {
      const t = tracers[i];
      t.life -= dt;
      const k = Math.max(0, t.life / 0.07);
      t.line.scale.x = t.line.scale.y = k;
      if (t.life <= 0) { scene.remove(t.line); tracers.splice(i, 1); }
    }
  }

  // ---------- Game flow ----------
  function resetGame() {
    zombies.forEach((z) => scene.remove(z)); zombies = [];
    pickups.forEach((p) => scene.remove(p.group)); pickups = [];
    particles.forEach((p) => scene.remove(p.m)); particles = [];
    tracers.forEach((t) => scene.remove(t.line)); tracers = [];
    if (driving) { driving.collider.off = false; if (driving.lamp) driving.lamp.visible = false; driving = null; }
    stopEngine();
    if (flying) flying = null;
    planeObj.group.position.set(planeObj.x0, 0.35, planeObj.z0); planeObj.group.rotation.set(0, 0, 0);
    planeObj.h = 0; planeObj.v = 0; planeObj.y = 0.35;
    decals.forEach((d) => { d.visible = false; });
    cars.forEach((c) => { c.group.position.set(c.x0, 0, c.z0); c.h = c.h0; c.v = 0; c.group.rotation.y = c.h0; syncCar(c); });
    score = 0; health = 100; wave = 1; kills = 0;
    spawnTimer = 0; pickupTimer = 9; shootCd = 0; hurtCd = 0; flashT = 0; recoil = 0; bobT = 0; toastT = 0;
    yaw = 0; pitch = 0;
    camera.position.set(0, 1.6, 0);
    owned = { pistol: { lvl: 1, ammo: Infinity } };
    current = "pistol";
    buildGun();
    // Two starter pickups right in front of the player
    spawnPickup("shotgun", -3, -8);
    spawnPickup("smg", 3.5, -9);
    updateHud();
    toast("Grab the glowing weapons! Pick up a duplicate to upgrade it.");
  }

  function updateHud() {
    hudScore.textContent = score;
    hudHealth.textContent = Math.max(0, Math.round(health));
    hudWave.textContent = wave;
    const o = owned[current], w = WEAPONS[current];
    hudWeapon.textContent = `${w.name}  ${"★".repeat(o.lvl)}  ${o.ammo === Infinity ? "∞" : o.ammo}`;
    hudSlots.replaceChildren();
    ORDER.forEach((id, i) => {
      const s = document.createElement("span");
      s.textContent = `${i + 1} ${WEAPONS[id].name}`;
      if (!owned[id]) s.className = "locked";
      else if (id === current) s.className = "sel";
      hudSlots.appendChild(s);
    });
  }

  function shoot() {
    if (shootCd > 0 || driving || flying) return;
    const w = WEAPONS[current], o = owned[current];
    if (o.ammo <= 0) { switchTo("pistol"); return; }
    shootCd = w.rate * (1 - 0.1 * (o.lvl - 1));
    if (o.ammo !== Infinity) o.ammo--;
    flashT = 0.06;
    muzzleFlash.rotation.z = Math.random() * 6.28; muzzleFlash.scale.setScalar(0.75 + Math.random() * 0.6);
    recoil = w.pellets > 1 ? 0.14 : 0.07;
    noise(w.snd[0] * 3, w.snd[1], w.snd[2]);
    tone(w.snd[0] / 4, 40, w.snd[1], "sawtooth", w.snd[2] * 0.4);

    const dmg = w.dmg * (1 + 0.3 * (o.lvl - 1));
    const alive = zombies.filter((z) => !z.userData.dying);
    const from = tmpV();
    muzzleFlash.getWorldPosition(from);
    for (let i = 0; i < w.pellets; i++) {
      raycaster.setFromCamera({ x: (Math.random() - 0.5) * 2 * w.spread, y: (Math.random() - 0.5) * 2 * w.spread }, camera);
      const hits = raycaster.intersectObjects(alive, true);
      const end = hits.length ? hits[0].point.clone() : raycaster.ray.at(60, tmpV());
      tracer(from, end);
      if (hits.length && hits[0].object.userData.zombie) hitZombie(hits[0].object, hits[0].point, dmg);
    }
    if (o.ammo <= 0 && current !== "pistol") { toast(`${w.name} out of ammo — back to pistol`); switchTo("pistol"); }
    updateHud();
  }

  function hitZombie(obj, point, dmg) {
    const z = obj.userData.zombie, u = z.userData;
    if (u.dying) return;
    const head = obj.userData.part === "head";
    u.hp -= dmg * (head ? 4 : 1);
    blood(point, head ? 8 : 4, 3);
    u.mats.forEach((m) => m.emissive.setHex(0x771111));
    setTimeout(() => u.mats.forEach((m) => m.emissive.setHex(0x000000)), 70);
    if (u.hp <= 0) {
      u.dying = 0.001;
      score += head ? 25 : 10;
      kills++;
      if (kills % 8 === 0) { wave++; toast(`Wave ${wave}! They're getting faster...`); }
      blood(point, 18, 5);
      splat(z.position.x, z.position.z, 1.4 + Math.random() * 0.8);
      tone(160, 50, 0.5, "sawtooth", 0.22);
      if (pickups.length < 4 && Math.random() < 0.14) spawnPickup(randomPickupType(), z.position.x, z.position.z);
      updateHud();
    }
  }

  function update(dt) {
    const t = clock.elapsedTime;
    // Movement
    const fwd = driving || flying ? 0 : (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const str = driving || flying ? 0 : (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    const moving = fwd !== 0 || str !== 0;
    const speed = (keys.ShiftLeft ? 8 : 5.5) * dt;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    camera.position.x = Math.max(-ARENA, Math.min(ARENA, camera.position.x + (-sin * fwd + cos * str) * speed));
    camera.position.z = Math.max(-ARENA, Math.min(ARENA, camera.position.z + (-cos * fwd - sin * str) * speed));
    if (!driving && !flying) collide(camera.position, 0.45);
    if (moving) bobT += dt * (keys.ShiftLeft ? 12 : 9);
    camera.position.y = 1.6 + (moving ? Math.sin(bobT) * 0.035 : 0);
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;
    if (driving) driveUpdate(dt); else if (flying) flyUpdate(dt);
    const me = driving ? driving.group.position : flying ? flying.group.position : camera.position;
    const hint = driving ? "E — exit car" : flying ? "E up · Q down · F land & exit" : nearPlane() ? "Press F to fly the plane" : nearestCar() ? "Press E to drive" : "";
    if (hintEl.textContent !== hint) { hintEl.textContent = hint; hintEl.classList.toggle("on", !!hint); }

    // Environment follows player
    sky.position.copy(camera.position);
    moon.position.set(camera.position.x - 30, 60, camera.position.z + 20);
    moon.target.position.set(camera.position.x, 0, camera.position.z);
    flicker(t);

    // Gun
    shootCd -= dt;
    flashT -= dt;
    muzzleFlash.visible = flashT > 0;
    muzzleLight.intensity = flashT > 0 ? 2.2 : 0;
    recoil = Math.max(0, recoil - dt * 0.6);
    gun.visible = !driving && !flying;
    gun.position.z = -0.5 + recoil;
    gun.position.y = -0.24 + (moving ? Math.sin(bobT * 2) * 0.008 : 0) - recoil * 0.2;
    if (mouseDown && WEAPONS[current].auto) shoot();

    // Spawning
    spawnTimer -= dt;
    if (spawnTimer <= 0 && zombies.length < 8 + wave * 2) {
      spawnZombie();
      spawnTimer = Math.max(0.5, 2.2 - wave * 0.2);
    }
    pickupTimer -= dt;
    if (pickupTimer <= 0) {
      pickupTimer = 11;
      if (pickups.length < 3) { const [x, z] = randomSpot(); spawnPickup(randomPickupType(), x, z); }
    }

    // Pickups
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.t += dt;
      p.item.rotation.y += dt * 1.6;
      p.item.position.y = 1 + Math.sin(p.t * 2.2) * 0.12;
      const dx = p.group.position.x - me.x, dz = p.group.position.z - me.z;
      if (dx * dx + dz * dz < (driving ? 6 : 2.2) && !(flying && flying.y > 3)) collect(p);
    }

    // Zombies
    hurtCd -= dt;
    const pp = me;
    for (let i = zombies.length - 1; i >= 0; i--) {
      const z = zombies[i], u = z.userData;
      if (u.dying) {
        u.dying += dt;
        z.rotation.x = -Math.min(u.dying / 0.45, 1) * Math.PI / 2;
        if (u.dying > 1.0) z.position.y -= dt * 0.8;
        if (u.dying > 2.2) { scene.remove(z); u.mats.forEach((m) => m.dispose()); zombies.splice(i, 1); }
        continue;
      }
      const dx = pp.x - z.position.x, dz = pp.z - z.position.z;
      const dist = Math.hypot(dx, dz);
      z.rotation.y = Math.atan2(dx, dz);
      if (dist > 1.1) {
        z.position.x += (dx / dist) * u.speed * dt;
        z.position.z += (dz / dist) * u.speed * dt;
        collide(z.position, 0.5);
      } else if (hurtCd <= 0 && !(driving && Math.abs(driving.v) > 5) && !(flying && flying.y > 3)) {
        hurtCd = 0.7;
        health -= 9;
        hurt.style.opacity = 0.7;
        tone(120, 60, 0.18, "square", 0.25);
        updateHud();
      }
      u.phase += dt * u.speed * 3;
      const L = u.limbs;
      L.legL.rotation.x = Math.sin(u.phase) * 0.6;
      L.legR.rotation.x = -Math.sin(u.phase) * 0.6;
      L.armL.rotation.x = -0.15 + Math.sin(u.phase + 1) * 0.12;
      L.armR.rotation.x = -0.15 - Math.sin(u.phase + 1) * 0.12;
    }
    updateEffects(dt);
    drawMap();

    hurt.style.opacity = Math.max(0, (parseFloat(hurt.style.opacity) || 0) - dt * 1.2);
    if (toastT > 0 && (toastT -= dt) <= 0) toastEl.classList.remove("on");

    if (health <= 0) {
      state = "over";
      mouseDown = false;
      stopEngine();
      document.exitPointerLock();
      show("You were overrun", `Score: ${score} · Wave: ${wave}. The dawn will come — try again!`, "Play again");
    }
  }

  function loop() {
    if (state === "playing") update(Math.min(clock.getDelta(), 0.05));
    else clock.getDelta();
    renderer.render(scene, camera);
    if (state !== "idle") requestAnimationFrame(loop);
  }

  startBtn.addEventListener("click", () => {
    if (!inited) {
      inited = init();
      if (!inited) return;
    }
    if (!audio) initAudio();
    else if (audio.state === "suspended") audio.resume();
    if (state === "idle" || state === "over") {
      const first = state === "idle";
      resetGame();
      if (first) requestAnimationFrame(loop);
    }
    state = "playing";
    if (driving) startEngine();
    overlay.hidden = true;
    renderer.domElement.requestPointerLock();
  });
})();
