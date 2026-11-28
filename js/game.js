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

  // ---------- Setup ----------
  function glowTexture(color) {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const x = c.getContext("2d");
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, color); g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  function groundTexture() {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const x = c.getContext("2d");
    x.fillStyle = "#1c3020"; x.fillRect(0, 0, 256, 256);
    const greens = ["#16281a", "#22402a", "#2b4a2c", "#1a2f1f", "#34502e", "#3a3524"];
    for (let i = 0; i < 5000; i++) {
      x.fillStyle = greens[(Math.random() * greens.length) | 0];
      x.globalAlpha = 0.5 + Math.random() * 0.5;
      x.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 3, 1 + Math.random() * 3);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(70, 70);
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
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
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    wrap.insertBefore(renderer.domElement, wrap.firstChild);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0d1f);
    scene.fog = new THREE.FogExp2(0x0c1130, 0.022);

    camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.1, 500);
    camera.rotation.order = "YXZ";
    scene.add(camera);

    // Lighting
    scene.add(new THREE.HemisphereLight(0x7080d0, 0x14201a, 0.6));
    moon = new THREE.DirectionalLight(0xa9b8ff, 0.9);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    const sc = moon.shadow.camera;
    sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 1; sc.far = 140;
    moon.shadow.bias = -0.0006;
    scene.add(moon, moon.target);
    camera.add(new THREE.PointLight(0xffe2b0, 0.7, 20));

    muzzleLight = new THREE.PointLight(0xffb44a, 0, 14);

    buildSky();

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 1, metalness: 0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Shared geometries for zombies & effects
    G = {
      torso: new THREE.BoxGeometry(0.72, 0.95, 0.42),
      head: new THREE.SphereGeometry(0.27, 14, 12),
      jaw: new THREE.BoxGeometry(0.28, 0.1, 0.22),
      arm: new THREE.BoxGeometry(0.2, 0.2, 0.9),
      leg: new THREE.BoxGeometry(0.28, 0.78, 0.3),
      wound: new THREE.BoxGeometry(0.22, 0.2, 0.05),
      eye: new THREE.BoxGeometry(0.07, 0.05, 0.03),
      blood: new THREE.BoxGeometry(0.07, 0.07, 0.07),
    };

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

  function buildSky() {
    sky = new THREE.Group();
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(300, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: new THREE.Color(0x02030c) }, bottom: { value: new THREE.Color(0x232a68) } },
        vertexShader: "varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "uniform vec3 top; uniform vec3 bottom; varying float h; void main(){ float t = clamp(h, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(t, 0.55)), 1.0); }",
      })
    );
    sky.add(dome);

    const pts = [];
    for (let i = 0; i < 700; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * 1.3 + 0.05;
      pts.push(Math.cos(a) * Math.cos(e) * 280, Math.sin(e) * 280, Math.sin(a) * Math.cos(e) * 280);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    sky.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false })));

    const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(14, 24, 16), new THREE.MeshBasicMaterial({ color: 0xf2f4ff, fog: false }));
    moonMesh.position.set(-120, 170, -200);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture("rgba(170,190,255,0.8)"), blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    halo.scale.set(150, 150, 1);
    halo.position.copy(moonMesh.position);
    sky.add(moonMesh, halo);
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
  function buildPlane() {
    const g = new THREE.Group();
    g.rotation.order = "YXZ";
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
    const white = new THREE.MeshStandardMaterial({ color: 0xeef1f6, roughness: 0.4, metalness: 0.3 });
    const red = new THREE.MeshStandardMaterial({ color: 0xd64545, roughness: 0.5 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x23262e, roughness: 0.6, metalness: 0.4 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x15324a, roughness: 0.1, metalness: 0.8, emissive: 0x0a2438 });
    add(new THREE.BoxGeometry(0.9, 0.9, 3.4), white, 0, 0.9, 0);          // fuselage
    add(new THREE.BoxGeometry(0.9, 0.9, 0.7), red, 0, 0.9, -1.9);          // nose
    add(new THREE.BoxGeometry(0.7, 0.45, 1.1), glass, 0, 1.5, -0.2);       // canopy
    add(new THREE.BoxGeometry(5.4, 0.12, 1.1), white, 0, 1.1, -0.3);       // wings
    add(new THREE.BoxGeometry(5.4, 0.13, 0.35), red, 0, 1.12, -0.3);       // wing stripe
    add(new THREE.BoxGeometry(0.12, 1.0, 0.9), red, 0, 1.6, 1.6);          // tail fin
    add(new THREE.BoxGeometry(1.9, 0.1, 0.6), white, 0, 1.0, 1.6);         // stabilizer
    const prop = add(new THREE.BoxGeometry(1.7, 0.12, 0.06), dark, 0, 0.9, -2.3);
    [-0.6, 0.6].forEach((x) => add(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 10), dark, x, 0.3, -0.7).rotation.z = Math.PI / 2);
    add(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 10), dark, 0, 0.35, 1.5).rotation.z = Math.PI / 2;
    g.position.set(6, 0.35, 3);
    scene.add(g);
    planeObj = { group: g, prop, h: 0, v: 0, y: 0.35, x0: 6, z0: 3 };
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

  function buildScenery() {
    const mat = (c, r = 0.9, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
    const box = (w, h, d, m, x, y, z, shadow = true) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true;
      scene.add(o);
      return o;
    };
    const solid = (x0, z0, x1, z1) => colliders.push({ x0, z0, x1, z1 });

    const trunkMat = mat(0x3a2a1a, 1);
    const leafMats = [0x14361f, 0x1a4526, 0x102d19].map((c) => mat(c));
    const stoneMat = mat(0x5b606c, 0.95);
    const bushMat = mat(0x193a22, 1);
    const trunkGeo = new THREE.CylinderGeometry(0.2, 0.32, 2.4, 7);
    const coneGeos = [0, 1, 2].map((j) => new THREE.ConeGeometry(1.9 - j * 0.45, 2.4, 8));
    const slabGeo = new THREE.BoxGeometry(0.8, 1.2, 0.22);
    const crossV = new THREE.BoxGeometry(0.15, 0.9, 0.15), crossH = new THREE.BoxGeometry(0.55, 0.14, 0.14);
    const bushGeo = new THREE.SphereGeometry(0.8, 8, 6);
    const put = (geo, m, x, y, z) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true;
      scene.add(o);
      return o;
    };

    function tree(x, z, solidTrunk) {
      const s = 0.8 + Math.random() * 0.7;
      put(trunkGeo, trunkMat, x, 1.2 * s, z).scale.setScalar(s);
      for (let j = 0; j < 3; j++) put(coneGeos[j], leafMats[j], x, (2.8 + j * 1.3) * s, z).scale.setScalar(s);
      if (solidTrunk) solid(x - 0.4, z - 0.4, x + 0.4, z + 0.4);
    }
    function grave(x, z) {
      const s = put(slabGeo, stoneMat, x, 0.6, z);
      s.rotation.y = Math.random() * Math.PI; s.rotation.z = (Math.random() - 0.5) * 0.25;
      if (Math.random() < 0.4) { put(crossV, stoneMat, x + 1.1, 0.45, z); put(crossH, stoneMat, x + 1.1, 0.7, z); }
    }
    function bush(x, z) { put(bushGeo, bushMat, x, 0.45, z).scale.y = 0.7; }

    // Dirt crossroads and stone plaza
    const dirt = mat(0x4a3b2a, 1);
    box(160, 0.04, 7, dirt, 0, 0.02, 0, false);
    box(7, 0.04, 160, dirt, 0, 0.02, 0, false);
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 0.07, 32), mat(0x2b2e38, 0.8));
    plaza.position.y = 0.035; plaza.receiveShadow = true;
    scene.add(plaza);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(8, 0.12, 6, 40), mat(0x555a69, 0.7));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.08;
    scene.add(ring);

    // Border wall with pillars and torches
    const W = 82, T = 2, H = 3.2, L = 2 * W + T;
    const wallMat = mat(0x3b3f4c, 0.9), trimMat = mat(0x555a69, 0.8);
    box(L, H, T, wallMat, 0, H / 2, -W); box(L, H, T, wallMat, 0, H / 2, W);
    box(T, H, L, wallMat, -W, H / 2, 0); box(T, H, L, wallMat, W, H / 2, 0);
    const torchTex = glowTexture("rgba(255,160,60,0.9)");
    for (let i = -5; i <= 5; i++) {
      const p = i * 16;
      [[p, -W], [p, W], [-W, p], [W, p]].forEach(([x, z]) => {
        box(2.6, 4.2, 2.6, trimMat, x, 2.1, z);
        box(3, 0.3, 3, wallMat, x, 4.35, z);
        const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: torchTex, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
        f.scale.set(3.2, 3.2, 1); f.position.set(x, 5, z);
        scene.add(f);
      });
    }

    // Ruined houses in the four corners
    const winMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xff9a40, emissiveIntensity: 0.5 });
    const roofMat = mat(0x241c1c, 1);
    function house(cx, cz, w, d, h, c) {
      const wm = mat(c, 0.95);
      box(w, h, d, wm, cx, h / 2, cz);
      box(w + 0.8, 0.5, d + 0.8, roofMat, cx, h + 0.25, cz);
      for (const k of [-1, 1]) {
        box(1, 1.2, 0.1, winMat, cx + k * w / 4, h * 0.55, cz + d / 2 + 0.03, false);
        box(1, 1.2, 0.1, winMat, cx + k * w / 4, h * 0.55, cz - d / 2 - 0.03, false);
        box(0.1, 1.2, 1, winMat, cx + w / 2 + 0.03, h * 0.55, cz + k * d / 4, false);
      }
      box(1.3, 2.2, 0.15, mat(0x1a110a, 1), cx, 1.1, cz + d / 2 + 0.05, false);
      solid(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2);
    }
    house(-29, -29, 10, 8, 4.5, 0x5c4a3e);
    house(30, -30, 9, 9, 5.2, 0x4a4f5c);
    house(-31, 30, 8, 10, 4.2, 0x57503f);
    house(29, 29, 11, 8, 5.6, 0x4b3f52);
    [[-62, -20, 9, 8, 4.5, 0x5c4a3e], [63, -22, 10, 9, 5, 0x4a4f5c], [-60, 26, 9, 9, 4.4, 0x57503f], [62, 24, 11, 8, 5.4, 0x4b3f52],
     [-22, -64, 8, 9, 4.6, 0x4a4f5c], [24, -62, 10, 8, 5, 0x5c4a3e], [-26, 62, 9, 8, 4.8, 0x4b3f52], [22, 64, 8, 9, 4.4, 0x57503f],
     [-64, -62, 10, 9, 5.2, 0x57503f], [64, -64, 9, 10, 4.8, 0x5c4a3e], [-64, 64, 10, 8, 5, 0x4a4f5c], [64, 62, 9, 9, 5.6, 0x4b3f52]].forEach((h) => house(...h));

    // Wrecked cars
    const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 12);
    const tyre = mat(0x0d0d10, 1);
    function car(x, z, turned, color) {
      const g = new THREE.Group();
      const body = mat(color, 0.5, 0.4);
      const add = (geo, m, px, py, pz) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, pz); o.castShadow = true; g.add(o); return o; };
      add(new THREE.BoxGeometry(2, 0.7, 4.2), body, 0, 0.65, 0);
      add(new THREE.BoxGeometry(1.7, 0.65, 2.1), mat(0x15181f, 0.3, 0.2), 0, 1.3, -0.2);
      for (const sx of [-1, 1]) for (const sz of [-1.3, 1.3]) add(wheelGeo, tyre, sx * 1.0, 0.4, sz).rotation.z = Math.PI / 2;
      const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff2c0 });
      add(new THREE.BoxGeometry(0.4, 0.2, 0.1), lampMat, -0.65, 0.75, -2.12).castShadow = false;
      add(new THREE.BoxGeometry(0.4, 0.2, 0.1), lampMat, 0.65, 0.75, -2.12).castShadow = false;
      add(new THREE.BoxGeometry(0.4, 0.15, 0.1), new THREE.MeshBasicMaterial({ color: 0xaa1111 }), -0.65, 0.75, 2.12).castShadow = false;
      add(new THREE.BoxGeometry(0.4, 0.15, 0.1), new THREE.MeshBasicMaterial({ color: 0xaa1111 }), 0.65, 0.75, 2.12).castShadow = false;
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
    const crateMat = mat(0x6b4a2a, 0.9), barrelMats = [mat(0x9a2a2a, 0.5, 0.4), mat(0x2a5a9a, 0.5, 0.4)];
    [[-12, -7], [11, 9], [16, -19], [-18, 18], [9, -31], [-37, 6], [-50, -35], [48, 40], [-58, 12], [40, -48], [-30, 48], [60, -10]].forEach(([x, z], i) => {
      box(1.2, 1.2, 1.2, crateMat, x, 0.6, z);
      box(1.2, 1.2, 1.2, crateMat, x + 1.3, 0.6, z + 0.2);
      box(1, 1, 1, crateMat, x + 0.5, 1.7, z + 0.1);
      const b = put(new THREE.CylinderGeometry(0.4, 0.4, 1.1, 12), barrelMats[i % 2], x - 1, 0.55, z + 0.8);
      b.rotation.y = Math.random();
      solid(x - 1.5, z - 0.8, x + 2, z + 1.4);
    });

    // Forest, graves and bushes inside the walls
    const lampSpots = [[14, 14], [-14, 14], [14, -14], [-14, -14], [42, 42], [-42, 42], [42, -42], [-42, -42]];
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

    // Street lamps at the plaza corners, flickering
    const poleMat = mat(0x23262e, 0.6, 0.5);
    lampSpots.forEach(([x, z]) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 4.2, 8), poleMat);
      pole.position.set(x, 2.1, z); pole.castShadow = true;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }));
      bulb.position.set(x, 4.3, z);
      const light = new THREE.PointLight(0xffc477, 1.4, 20, 2);
      light.position.set(x, 4.1, z);
      scene.add(pole, bulb, light);
      lamps.push({ light, base: 1.4, ph: Math.random() * 10 });
    });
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
  function buildGunModel(id, lvl) {
    const w = WEAPONS[id];
    const g = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: w.color, roughness: 0.45, metalness: 0.55 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.5, metalness: 0.6 });
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
    const [bw, bh, bl] = w.body;
    add(new THREE.BoxGeometry(bw, bh, bl), metal, 0, 0, -bl / 2 + 0.1);
    const barrel = add(new THREE.CylinderGeometry(0.025, 0.028, w.barrel, 10), dark, 0, 0.02, -bl - w.barrel / 2 + 0.1);
    barrel.rotation.x = Math.PI / 2;
    add(new THREE.BoxGeometry(0.09, 0.22, 0.12), new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 0.8 }), 0, -0.16, 0.1);
    if (id === "smg" || id === "rifle") add(new THREE.BoxGeometry(0.07, 0.24, 0.1), dark, 0, -0.18, -bl * 0.45);
    if (id === "shotgun" || id === "rifle") add(new THREE.BoxGeometry(0.1, 0.16, 0.35), new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.8 }), 0, -0.03, 0.34);
    if (id === "shotgun") add(new THREE.BoxGeometry(0.14, 0.09, 0.3), new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.8 }), 0, -0.06, -bl * 0.75);
    if (id === "rifle") add(new THREE.CylinderGeometry(0.03, 0.03, 0.25, 10), dark, 0, 0.11, -bl * 0.4).rotation.x = Math.PI / 2;
    if (lvl > 1) {
      const c = LEVEL_COLORS[lvl];
      add(new THREE.BoxGeometry(bw + 0.012, 0.025, bl * 0.8), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.4 }), 0, bh / 2, -bl / 2 + 0.1);
    }
    g.traverse((m) => { if (m.isMesh) m.castShadow = false; });
    return { group: g, muzzleZ: -bl - w.barrel + 0.1 };
  }

  function buildGun() {
    if (gun) camera.remove(gun);
    const { group, muzzleZ } = buildGunModel(current, owned[current].lvl);
    gun = group;
    gun.position.set(0.26, -0.24, -0.5);
    muzzleFlash = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd060, fog: false }));
    muzzleFlash.position.set(0, 0.02, muzzleZ - 0.05);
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
  function spawnPickup(type, x, z) {
    const g = new THREE.Group();
    const item = new THREE.Group();
    if (type === "health") {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.4, 0.4), new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.5 }));
      const red = new THREE.MeshStandardMaterial({ color: 0xe02828, emissive: 0x801010 });
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.42), red);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 0.42), red);
      item.add(box, a, b);
    } else {
      const m = buildGunModel(type, 1).group;
      m.scale.setScalar(1.3);
      item.add(m);
    }
    const col = PICKUP_COLORS[type];
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.3, 7, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })
    );
    beam.position.y = 3.5;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture("#" + col.toString(16).padStart(6, "0")), blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    glow.scale.set(2.6, 2.6, 1);
    glow.position.y = 1;
    g.add(item, beam, glow);
    g.position.set(x, 0, z);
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
  const SKINS = [0x7fae6a, 0x8fb08a, 0x6e9a78, 0xa3b57a];
  const SHIRTS = [0x39466e, 0x6e3939, 0x3d5a3d, 0x555555];
  const PANTS = [0x2c2a3a, 0x3a3226, 0x242a30];
  const pick = (a) => a[(Math.random() * a.length) | 0];

  function makeZombie() {
    const g = new THREE.Group();
    const std = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 });
    const skin = std(pick(SKINS)), shirt = std(pick(SHIRTS)), pants = std(pick(PANTS));
    const gore = std(0x5a0e0e);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, fog: false });
    g.userData.mats = [skin, shirt, pants];

    function mesh(geo, mat, parent, x, y, z, kind) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.userData.part = kind;
      m.userData.zombie = g;
      parent.add(m);
      return m;
    }
    const lean = new THREE.Group(); // whole body leans forward
    lean.rotation.x = 0.18;
    g.add(lean);

    mesh(G.torso, shirt, lean, 0, 1.2, 0, "body");
    for (let i = 0; i < 2; i++) {
      const w = mesh(G.wound, gore, lean, (Math.random() - 0.5) * 0.4, 1.0 + Math.random() * 0.4, 0.22, "body");
      w.rotation.z = Math.random() * 3;
    }
    const head = mesh(G.head, skin, lean, 0, 1.88, 0.05, "head");
    head.scale.set(1, 1.1, 1);
    const jaw = new THREE.Mesh(G.jaw, gore); jaw.position.set(0, -0.21, 0.1); head.add(jaw);
    const e1 = new THREE.Mesh(G.eye, eyeMat); e1.position.set(-0.1, 0.04, 0.25);
    const e2 = e1.clone(); e2.position.x = 0.1;
    head.add(e1, e2);

    const armL = new THREE.Group(), armR = new THREE.Group();
    armL.position.set(-0.47, 1.5, 0); armR.position.set(0.47, 1.5, 0);
    mesh(G.arm, skin, armL, 0, 0, 0.42, "body");
    mesh(G.arm, skin, armR, 0, 0, 0.42, "body");
    lean.add(armL, armR);

    const legL = new THREE.Group(), legR = new THREE.Group();
    legL.position.set(-0.18, 0.78, 0); legR.position.set(0.18, 0.78, 0);
    mesh(G.leg, pants, legL, 0, -0.39, 0, "body");
    mesh(G.leg, pants, legR, 0, -0.39, 0, "body");
    g.add(legL, legR);

    const s = 0.92 + Math.random() * 0.2;
    g.scale.setScalar(s);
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

  // ---------- Effects ----------
  function blood(point, n, speed) {
    for (let i = 0; i < n && particles.length < 220; i++) {
      const m = new THREE.Mesh(G.blood, new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? 0x8a0f0f : 0x5e0808 }));
      m.position.copy(point);
      scene.add(m);
      particles.push({
        m, life: 0.5 + Math.random() * 0.6,
        v: new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed * 0.8, (Math.random() - 0.5) * speed),
      });
    }
  }

  function tracer(from, to) {
    const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    const mat = new THREE.LineBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.9, fog: false });
    const line = new THREE.Line(geo, mat);
    scene.add(line);
    tracers.push({ line, life: 0.07 });
  }

  function updateEffects(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.v.y -= 9 * dt;
      p.m.position.addScaledVector(p.v, dt);
      if (p.m.position.y < 0.04) { p.m.position.y = 0.04; p.v.set(0, 0, 0); }
      if (p.life <= 0) { scene.remove(p.m); p.m.material.dispose(); particles.splice(i, 1); }
    }
    for (let i = tracers.length - 1; i >= 0; i--) {
      const t = tracers[i];
      t.life -= dt;
      t.line.material.opacity = Math.max(0, t.life / 0.07);
      if (t.life <= 0) { scene.remove(t.line); t.line.geometry.dispose(); t.line.material.dispose(); tracers.splice(i, 1); }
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
    lamps.forEach((l) => { l.light.intensity = l.base * (0.85 + 0.15 * Math.sin(t * 7 + l.ph) * Math.sin(t * 2.3 + l.ph)); });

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
