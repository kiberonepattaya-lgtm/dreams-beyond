// ===== Car Career — car catalogue and detailed procedural car models (Three.js r128) =====
// Bodies are smooth extruded side profiles with wheel arches, tapered nose/tail, a glass
// greenhouse, clearcoat metallic paint, lathe-turned tyres and spoked alloy wheels.
(function () {
  // y = height above ground, z = along the car (front is -z). cab = [windscreen base, roof front, roof rear, rear glass base]
  const CATALOG = [
    { id: "pebble", name: "Pebble 1.2", cls: "Economy", price: 0, desc: "A cheerful little hatchback. Slow, but it gets the job done.",
      top: 160, acc: 4.2, grip: 8.0, brake: 9, gears: 5,
      d: { L: 3.95, W: 1.74, WB: 2.5, WR: 0.31, ride: 0.32, nose: 0.55, hoodF: 0.78, belt: 0.95, tail: 0.97, H: 1.5, cab: [-0.95, -0.15, 1.35, 1.88] },
      s: { rim: "steel", spokes: 8 } },
    { id: "vela", name: "Vela Sedan", cls: "Comfort", price: 8000, desc: "A smooth family sedan. Passengers love the quiet ride.",
      top: 195, acc: 5.2, grip: 8.8, brake: 10, gears: 6,
      d: { L: 4.75, W: 1.83, WB: 2.8, WR: 0.33, ride: 0.33, nose: 0.58, hoodF: 0.8, belt: 0.98, tail: 0.99, H: 1.45, cab: [-0.75, 0.1, 1.05, 1.75] },
      s: { rim: "silver", spokes: 5, chrome: true } },
    { id: "ridge", name: "Ridge 4x4", cls: "Comfort", price: 18000, desc: "A tall, tough SUV with big wheels and lots of room for parcels.",
      top: 190, acc: 5.0, grip: 8.0, brake: 9.5, gears: 6,
      d: { L: 4.8, W: 1.95, WB: 2.85, WR: 0.4, ride: 0.5, nose: 0.82, hoodF: 1.1, belt: 1.24, tail: 1.26, H: 1.82, cab: [-0.75, 0.0, 2.0, 2.3] },
      s: { rim: "dark", spokes: 6, rails: true, cladding: true } },
    { id: "brute", name: "Brute V8", cls: "Sport", price: 35000, desc: "Old-school muscle with a huge V8 and a roar to match.",
      top: 255, acc: 7.5, grip: 9.0, brake: 10.5, gears: 6,
      d: { L: 4.85, W: 1.92, WB: 2.75, WR: 0.35, ride: 0.3, nose: 0.62, hoodF: 0.82, belt: 0.92, tail: 0.93, H: 1.32, cab: [-0.25, 0.45, 1.0, 2.05] },
      s: { rim: "dark", spokes: 5, scoop: true, lip: true, stripes: true, exhaust: 2 } },
    { id: "strada", name: "Strada GT", cls: "Sport", price: 70000, desc: "A sleek front-engined grand tourer. Fast, sharp and elegant.",
      top: 290, acc: 8.5, grip: 11, brake: 12, gears: 7,
      d: { L: 4.55, W: 1.95, WB: 2.6, WR: 0.35, ride: 0.27, nose: 0.48, hoodF: 0.7, belt: 0.85, tail: 0.88, H: 1.25, cab: [-0.35, 0.35, 0.95, 1.9] },
      s: { rim: "silver", spokes: 10, lip: true, caliper: 0xd4202a, exhaust: 4 } },
    { id: "aurora", name: "Aurora EV", cls: "Luxury", price: 120000, desc: "Silent electric luxury with instant, brutal acceleration.",
      top: 260, acc: 10, grip: 10.5, brake: 12, gears: 1, ev: true,
      d: { L: 4.95, W: 1.97, WB: 2.95, WR: 0.36, ride: 0.3, nose: 0.55, hoodF: 0.75, belt: 0.92, tail: 0.95, H: 1.42, cab: [-0.95, -0.05, 1.3, 2.25] },
      s: { rim: "aero", spokes: 12, chrome: true, lightbar: true, caliper: 0x2a7fff } },
    { id: "volta", name: "Volta Phantom", cls: "Exotic", price: 220000, desc: "A mid-engined supercar. Low, wide and terrifyingly quick.",
      top: 340, acc: 10.5, grip: 12.5, brake: 13, gears: 7,
      d: { L: 4.55, W: 2.02, WB: 2.65, WR: 0.35, ride: 0.24, nose: 0.42, hoodF: 0.55, belt: 0.82, tail: 0.9, H: 1.15, cab: [-1.25, -0.45, 0.35, 1.6] },
      s: { rim: "dark", spokes: 10, lip: true, wing: 0.25, caliper: 0xf2c21b, exhaust: 2, intakes: true } },
    { id: "zenith", name: "Zenith X", cls: "Exotic", price: 450000, desc: "The hypercar. 400+ km/h, a giant wing and carbon everything.",
      top: 410, acc: 12, grip: 13.5, brake: 14, gears: 7,
      d: { L: 4.7, W: 2.05, WB: 2.75, WR: 0.36, ride: 0.22, nose: 0.38, hoodF: 0.5, belt: 0.78, tail: 0.9, H: 1.12, cab: [-1.2, -0.4, 0.3, 1.4] },
      s: { rim: "carbon", spokes: 7, lip: true, wing: 0.45, caliper: 0x19f2ff, exhaust: 1, intakes: true } },
  ];
  const PAINTS = [
    { name: "Arctic White", c: 0xe9ecef }, { name: "Obsidian", c: 0x111317 }, { name: "Gunmetal", c: 0x4a5058 },
    { name: "Liquid Silver", c: 0xb8bec6 }, { name: "Racing Red", c: 0xb3121d }, { name: "Sunset Orange", c: 0xe2611b },
    { name: "Acid Lime", c: 0x8fc31f }, { name: "British Green", c: 0x16402e }, { name: "Royal Blue", c: 0x1c3f94 },
    { name: "Sky Blue", c: 0x5fa8d8 }, { name: "Canary", c: 0xf2c21b }, { name: "Midnight Violet", c: 0x5b2a86 },
  ];

  // ---------- Geometry helpers ----------
  // Smooth shading only across edges flatter than `deg` (keeps the flanks flat and the curves smooth)
  function crease(geo, deg) {
    if (geo.index) geo = geo.toNonIndexed();
    const p = geo.attributes.position.array, n = p.length / 3, lim = Math.cos((deg * Math.PI) / 180);
    const raw = new Float32Array(n * 3), unit = new Float32Array(n * 3), map = new Map();
    for (let t = 0; t < n; t += 3) {
      const ax = p[t * 3], ay = p[t * 3 + 1], az = p[t * 3 + 2];
      const ux = p[t * 3 + 3] - ax, uy = p[t * 3 + 4] - ay, uz = p[t * 3 + 5] - az;
      const vx = p[t * 3 + 6] - ax, vy = p[t * 3 + 7] - ay, vz = p[t * 3 + 8] - az;
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, l = Math.hypot(cx, cy, cz) || 1;
      for (let k = 0; k < 3; k++) {
        const i = (t + k) * 3;
        raw[i] = cx; raw[i + 1] = cy; raw[i + 2] = cz;
        unit[i] = cx / l; unit[i + 1] = cy / l; unit[i + 2] = cz / l;
      }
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

  // Extrude a side profile (x = along car, y = up) to a given width, then centre it with the front at -z
  function extrudeSide(shape, width, bevel, seg) {
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.01, width - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: Math.min(0.035, bevel * 0.4), // round the flanks without growing the outline much
      bevelSegments: seg || 4, curveSegments: 14, steps: 1,
    });
    g.translate(0, 0, -(width - bevel * 2) / 2);
    g.rotateY(-Math.PI / 2); // shape x (length) -> z, extrusion -> x (width)
    return g;
  }
  // Narrow the body toward the nose/tail and roll the shoulders inward (tumblehome)
  function taper(g, L, yFrom, yTo, ends, top) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i), y = p.getY(i);
      const e = Math.pow(Math.min(1, Math.abs(z) / (L / 2)), 3);
      const t = Math.max(0, Math.min(1, (y - yFrom) / (yTo - yFrom)));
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
    const [a, b, c, e] = d.cab, H = d.H + lift, y0 = d.belt - 0.03;
    const s = new THREE.Shape();
    s.moveTo(a, y0);
    s.quadraticCurveTo(a + (b - a) * 0.55, y0 + (H - y0) * 0.72, b, H);
    s.quadraticCurveTo((b + c) / 2, H + 0.05, c, H - 0.02);
    s.quadraticCurveTo(c + (e - c) * 0.45, H - (H - y0) * 0.2, e, y0);
    s.lineTo(a, y0);
    return s;
  }

  // ---------- Shared materials ----------
  let M = null;
  function mats() {
    if (M) return M;
    const std = (o) => new THREE.MeshStandardMaterial(o);
    M = {
      glass: new THREE.MeshPhysicalMaterial({ color: 0x0b1118, roughness: 0.05, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6 }),
      trim: std({ color: 0x0c0d10, roughness: 0.5, metalness: 0.2 }),
      chrome: std({ color: 0xdfe3e8, roughness: 0.12, metalness: 1 }),
      rubber: std({ color: 0x161616, roughness: 0.92, metalness: 0, side: THREE.DoubleSide }),
      well: std({ color: 0x050505, roughness: 1, side: THREE.DoubleSide }),
      disc: std({ color: 0x8a8d92, roughness: 0.35, metalness: 0.9 }),
      plate: std({ color: 0xf2f2f0, roughness: 0.6 }),
      head: std({ color: 0xffffff, emissive: 0xfff1d6, emissiveIntensity: 1.4, roughness: 0.1 }),
      headHousing: std({ color: 0x1a1c20, roughness: 0.15, metalness: 0.9 }),
      carbon: std({ color: 0x1b1d21, roughness: 0.35, metalness: 0.6 }),
      rims: {
        steel: std({ color: 0x9aa0a8, roughness: 0.45, metalness: 0.85, side: THREE.DoubleSide }),
        silver: std({ color: 0xd4d8de, roughness: 0.2, metalness: 1, side: THREE.DoubleSide }),
        dark: std({ color: 0x2a2c31, roughness: 0.3, metalness: 0.9, side: THREE.DoubleSide }),
        aero: std({ color: 0xc8ccd2, roughness: 0.15, metalness: 1, side: THREE.DoubleSide }),
        carbon: std({ color: 0x15171b, roughness: 0.25, metalness: 0.7, side: THREE.DoubleSide }),
      },
    };
    return M;
  }
  function paint(color) {
    return new THREE.MeshPhysicalMaterial({ color, metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.2 });
  }

  // ---------- Wheels ----------
  const wheelCache = {};
  function wheelGeos(R, tw) {
    const key = R + ":" + tw;
    if (wheelCache[key]) return wheelCache[key];
    const rr = R * 0.66, h = tw / 2;
    const tyre = new THREE.LatheGeometry([
      new THREE.Vector2(rr, -h * 0.92), new THREE.Vector2(R - 0.07, -h), new THREE.Vector2(R - 0.02, -h * 0.85),
      new THREE.Vector2(R, -h * 0.5), new THREE.Vector2(R, h * 0.5), new THREE.Vector2(R - 0.02, h * 0.85),
      new THREE.Vector2(R - 0.07, h), new THREE.Vector2(rr, h * 0.92),
    ], 32);
    tyre.rotateZ(Math.PI / 2);
    const dish = new THREE.LatheGeometry([
      new THREE.Vector2(0.0, h * 0.55), new THREE.Vector2(rr * 0.25, h * 0.62), new THREE.Vector2(rr * 0.3, h * 0.4),
      new THREE.Vector2(rr * 0.92, h * 0.55), new THREE.Vector2(rr * 1.02, h * 0.85), new THREE.Vector2(rr * 1.02, -h * 0.8),
    ], 28);
    dish.rotateZ(-Math.PI / 2);
    const spoke = new THREE.BoxGeometry(0.035, rr * 0.72, rr * 0.16);
    spoke.translate(0, rr * 0.6, 0);
    const disc = new THREE.CylinderGeometry(rr * 0.82, rr * 0.82, 0.03, 24); disc.rotateZ(Math.PI / 2);
    const caliper = new THREE.BoxGeometry(0.08, rr * 0.5, rr * 0.28);
    const simple = new THREE.CylinderGeometry(R, R, tw, 18); simple.rotateZ(Math.PI / 2);
    const simpleRim = new THREE.CylinderGeometry(rr, rr, tw + 0.01, 14); simpleRim.rotateZ(Math.PI / 2);
    return (wheelCache[key] = { tyre, dish, spoke, disc, caliper, simple, simpleRim, rr, h });
  }

  function makeWheel(car, side, low) {
    const m = mats(), d = car.d, R = d.WR, tw = 0.2 + R * 0.25, G = wheelGeos(R, tw);
    const steer = new THREE.Group(), spin = new THREE.Group();
    steer.add(spin);
    const rimMat = m.rims[car.s.rim] || m.rims.silver;
    if (low) {
      spin.add(new THREE.Mesh(G.simple, m.rubber), new THREE.Mesh(G.simpleRim, rimMat));
      return { steer, spin };
    }
    const tyre = new THREE.Mesh(G.tyre, m.rubber); tyre.castShadow = true;
    const dish = new THREE.Mesh(G.dish, rimMat); dish.scale.x = side; // face outward
    spin.add(tyre, dish);
    const n = car.s.spokes || 5;
    for (let i = 0; i < n; i++) {
      const sp = new THREE.Mesh(G.spoke, rimMat);
      sp.position.x = side * G.h * 0.45;
      sp.rotation.x = (i / n) * Math.PI * 2;
      spin.add(sp);
    }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(G.rr * 0.18, G.rr * 0.18, 0.02, 12), m.chrome);
    cap.rotation.z = Math.PI / 2; cap.position.x = side * G.h * 0.62; spin.add(cap);
    const disc = new THREE.Mesh(G.disc, m.disc); disc.position.x = -side * 0.02; spin.add(disc);
    const cal = new THREE.Mesh(G.caliper, new THREE.MeshStandardMaterial({ color: car.s.caliper || 0x3a3c40, roughness: 0.4, metalness: 0.3 }));
    cal.position.set(side * 0.02, G.rr * 0.45, -G.rr * 0.35); cal.rotation.x = 0.6;
    steer.add(cal);
    return { steer, spin };
  }

  // ---------- Car ----------
  const geoCache = {};
  function bodyGeos(car) {
    if (geoCache[car.id]) return geoCache[car.id];
    const d = car.d;
    const body = extrudeSide(bodyShape(d), d.W, 0.14, 5);
    taper(body, d.L, d.belt - 0.25, d.belt + 0.02, 0.1, 0.05);
    const cabW = d.W * 0.86;
    const cabin = extrudeSide(cabinShape(d, 0), cabW, 0.08, 3);
    taper(cabin, d.L, d.belt, d.H, 0.08, 0.2);
    const roof = extrudeSide(cabinShape(d, 0.012), cabW * 0.97, 0.06, 3);
    taper(roof, d.L, d.belt, d.H, 0.08, 0.2);
    // keep only the roof panel: drop triangles below the roofline
    const rp = roof.attributes.position, cut = d.H - 0.07;
    for (let i = 0; i < rp.count; i += 3) {
      if (Math.min(rp.getY(i), rp.getY(i + 1), rp.getY(i + 2)) < cut) for (let k = 0; k < 3; k++) rp.setXYZ(i + k, 0, cut, 0);
    }
    return (geoCache[car.id] = { body: crease(body, 38), cabin: crease(cabin, 38), roof: crease(roof, 38) });
  }

  function build(car, color, low) {
    const m = mats(), d = car.d, s = car.s, G = bodyGeos(car);
    const root = new THREE.Group(), shell = new THREE.Group(); // shell leans with body roll/pitch
    root.add(shell);
    const pm = paint(color);
    const add = (geo, mat, x, y, z, parent) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); (parent || shell).add(o); return o; };
    const body = add(G.body, pm, 0, 0, 0); body.castShadow = true; body.receiveShadow = true;
    const cab = add(G.cabin, m.glass, 0, 0, 0); cab.castShadow = true;
    add(G.roof, pm, 0, 0, 0);
    const f = -d.L / 2, r = d.L / 2;

    // Wheel wells (dark liners so you can't see through the arches)
    [-d.WB / 2, d.WB / 2].forEach((z) => {
      const w = add(new THREE.CylinderGeometry(d.WR + 0.07, d.WR + 0.07, d.W - 0.32, 18, 1, true, 0, Math.PI), m.well, 0, d.WR, z);
      w.rotation.z = Math.PI / 2;
    });
    // Underbody
    add(new THREE.BoxGeometry(d.W - 0.3, 0.06, d.L - 0.6), m.trim, 0, d.ride + 0.02, 0);

    // Headlights, grille, intakes
    const fw = widthAt(d, f + 0.3), hy = d.nose + (d.hoodF - d.nose) * 0.55;
    const slope = Math.atan2(d.hoodF - d.nose, 0.38);
    for (const sx of [-1, 1]) {
      const hh = add(new THREE.BoxGeometry(0.48, 0.13, 0.34), m.headHousing, sx * (fw - 0.42), hy, f + 0.2);
      hh.rotation.x = -slope * 0.6; hh.rotation.y = sx * 0.12;
      const lens = add(new THREE.BoxGeometry(0.4, 0.05, 0.36), m.head, sx * (fw - 0.42), hy + 0.01, f + 0.19);
      lens.rotation.copy(hh.rotation);
    }
    const gy = d.ride + (d.nose - d.ride) * 0.45;
    add(new THREE.BoxGeometry(d.W * (s.intakes ? 0.75 : 0.5), (d.nose - d.ride) * 0.45, 0.2), m.trim, 0, gy, f + 0.06);
    if (s.chrome) add(new THREE.BoxGeometry(d.W * 0.5, 0.03, 0.22), m.chrome, 0, gy + (d.nose - d.ride) * 0.24, f + 0.06);
    if (s.lip) add(new THREE.BoxGeometry(d.W * 0.86, 0.04, 0.3), m.carbon, 0, d.ride + 0.02, f + 0.18);
    add(new THREE.BoxGeometry(0.52, 0.12, 0.04), m.plate, 0, d.ride + 0.12, f - 0.03);

    // Tail lights + rear plate + diffuser + exhaust
    const tail = new THREE.MeshStandardMaterial({ color: 0x5a0000, emissive: 0xff1010, emissiveIntensity: 0.9, roughness: 0.2 });
    const rw = widthAt(d, r - 0.2), ty = d.tail - 0.1;
    if (s.lightbar) add(new THREE.BoxGeometry(d.W * 0.86, 0.06, 0.2), tail, 0, ty, r - 0.03);
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.42, 0.1, 0.22), tail, sx * (rw - 0.36), ty, r - 0.04).rotation.y = -sx * 0.15;
    add(new THREE.BoxGeometry(0.52, 0.12, 0.04), m.plate, 0, (d.ride + d.tail) / 2, r + 0.04);
    add(new THREE.BoxGeometry(d.W * 0.7, 0.08, 0.3), m.trim, 0, d.ride + 0.04, r - 0.2);
    const ex = s.exhaust || (s.ev ? 0 : 1), exGeo = new THREE.CylinderGeometry(0.045, 0.05, 0.2, 12);
    for (let i = 0; i < ex; i++) {
      const x = ex === 1 ? 0.45 : ex === 2 ? (i ? 0.45 : -0.45) : (i < 2 ? -1 : 1) * (0.38 + (i % 2) * 0.12);
      add(exGeo, m.chrome, x, d.ride + 0.06, r - 0.05).rotation.x = Math.PI / 2;
    }

    // Mirrors, beltline chrome, stripes, scoop, wings, roof rails, cladding
    for (const sx of [-1, 1]) {
      const mx = sx * (widthAt(d, d.cab[0]) * 0.86 + 0.1);
      add(new THREE.BoxGeometry(0.16, 0.03, 0.06), m.trim, mx - sx * 0.05, d.belt + 0.05, d.cab[0] + 0.28);
      add(new THREE.BoxGeometry(0.1, 0.11, 0.17), pm, mx, d.belt + 0.08, d.cab[0] + 0.3);
      if (s.chrome) add(new THREE.BoxGeometry(0.02, 0.02, d.cab[3] - d.cab[0]), m.chrome, sx * (d.W / 2 - 0.12), d.belt + 0.005, (d.cab[0] + d.cab[3]) / 2);
      if (s.cladding) add(new THREE.BoxGeometry(0.05, 0.14, d.WB - 2 * d.WR - 0.25), m.trim, sx * (d.W / 2 - 0.02), d.ride + 0.08, 0);
      if (s.rails) add(new THREE.BoxGeometry(0.05, 0.05, d.cab[2] - d.cab[1] - 0.1), m.chrome, sx * (d.W * 0.3), d.H + 0.06, (d.cab[1] + d.cab[2]) / 2);
    }
    if (s.stripes) {
      const st = new THREE.MeshPhysicalMaterial({ color: 0xf4f4f4, roughness: 0.3, clearcoat: 1 });
      for (const sx of [-1, 1]) {
        add(new THREE.BoxGeometry(0.16, 0.012, -f + d.cab[0] - 0.4), st, sx * 0.17, (d.hoodF + d.belt) / 2 + 0.06, (f + 0.4 + d.cab[0]) / 2).rotation.x = -Math.atan2(d.belt - d.hoodF, d.cab[0] - f - 0.4);
      }
    }
    if (s.scoop) add(new THREE.BoxGeometry(0.55, 0.1, 0.7), pm, 0, d.belt + 0.0, d.cab[0] - 0.6);
    if (s.wing) {
      const wy = d.tail + s.wing, wz = r - 0.3;
      add(new THREE.BoxGeometry(d.W * 0.92, 0.04, 0.38), m.carbon, 0, wy, wz).rotation.x = 0.12;
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.04, s.wing, 0.18), m.carbon, sx * 0.55, d.tail + s.wing / 2, wz);
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.03, 0.16, 0.42), m.carbon, sx * d.W * 0.46, wy, wz);
    } else if (s.lip || car.cls === "Sport") {
      add(new THREE.BoxGeometry(d.W * 0.7, 0.03, 0.14), m.carbon, 0, d.tail + 0.03, r - 0.18).rotation.x = -0.25;
    }

    // Wheels
    const wheels = [];
    for (const sx of [-1, 1]) for (const z of [-d.WB / 2, d.WB / 2]) {
      const w = makeWheel(car, sx, low);
      w.steer.position.set(sx * (widthAt(d, z) - 0.06 - (0.2 + d.WR * 0.25) / 2), d.WR, z);
      root.add(w.steer);
      wheels.push({ steer: w.steer, spin: w.spin, front: z < 0 });
    }
    if (low) shell.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    return { root, shell, wheels, paint: pm, tail, car };
  }

  window.CareerCars = { CATALOG, PAINTS, build, paint };
})();
