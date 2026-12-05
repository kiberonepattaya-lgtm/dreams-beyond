// ===== Car Career — Skyport airport planes: catalogue and detailed procedural plane models (Three.js r128) =====
// Five aircraft, each faster and more expensive than the last. Nose points to -z, wheels touch y = 0.
(function () {
  const CATALOG = [
    { id: "skylark", name: "Skylark 100", cls: "Trainer", price: 60000, kind: "prop", top: 230, acc: 9, vr: 30, turn: 1.0, span: 10.4, len: 8.3,
      desc: "A light single-engine prop plane. Gentle, forgiving and perfect for your first flight." },
    { id: "kestrel", name: "Kestrel T4", cls: "Turboprop", price: 220000, kind: "twin", top: 430, acc: 14, vr: 42, turn: 0.9, span: 17, len: 12.4,
      desc: "A twin turboprop commuter. Plenty of power and range for longer hops." },
    { id: "cirrus", name: "Cirrus Executive", cls: "Business Jet", price: 800000, kind: "biz", top: 720, acc: 22, vr: 58, turn: 0.85, span: 15.4, len: 15.6,
      desc: "A sleek swept-wing jet for the rich and famous. Fast, smooth and quiet." },
    { id: "raptor", name: "Raptor F-9", cls: "Fighter", price: 2500000, kind: "fighter", top: 1250, acc: 38, vr: 70, turn: 1.1, span: 11, len: 14,
      desc: "A twin-engine fighter with afterburners. Razor sharp on the stick and breathtakingly quick." },
    { id: "stratos", name: "Stratos X1", cls: "Hypersonic", price: 8000000, kind: "hyper", top: 2200, acc: 60, vr: 85, turn: 0.8, span: 13, len: 17.4,
      desc: "An experimental rocket-plane. Nothing in the sky is faster." },
  ];

  const V2 = (x, y) => new THREE.Vector2(x, y);

  // Fuselage of revolution along z. keys = [[z, radius], ...] from nose (-z) to tail (+z)
  function lathe(keys, sx, sy) {
    const pts = new THREE.SplineCurve(keys.map(([z, r]) => V2(r, z))).getPoints(56);
    pts.forEach((p) => { p.x = Math.max(0.002, p.x); });
    const g = new THREE.LatheGeometry(pts, 32);
    g.rotateX(Math.PI / 2); g.scale(sx || 1, sy || 1, 1);
    return { geo: g, pts, sx: sx || 1 };
  }
  const radiusAt = (f, z) => { let best = f.pts[0], d = 1e9; for (const p of f.pts) { const e = Math.abs(p.y - z); if (e < d) { d = e; best = p; } } return best.x * f.sx; };

  // Flat swept wing (both halves in one piece). y0 = leading edge position (z) at the root; chord grows aft.
  function wing(b, y0, cr, sweep, ct, th) {
    const s = new THREE.Shape();
    s.moveTo(-b, y0 + sweep); s.lineTo(0, y0); s.lineTo(b, y0 + sweep); s.lineTo(b, y0 + sweep + ct); s.lineTo(0, y0 + cr); s.lineTo(-b, y0 + sweep + ct); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: true, bevelThickness: th * 0.3, bevelSize: th * 0.4, bevelSegments: 2, steps: 1 });
    g.rotateX(Math.PI / 2); g.translate(0, th / 2, 0);
    return g;
  }
  // Vertical fin from points [[z, y], ...]
  function fin(pts, th) {
    const s = new THREE.Shape();
    pts.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: true, bevelThickness: th * 0.25, bevelSize: th * 0.35, bevelSegments: 1, steps: 1 });
    g.rotateY(-Math.PI / 2); g.translate(th / 2, 0, 0);
    return g;
  }

  function build(def, paintColor) {
    const root = new THREE.Group(), body = new THREE.Group();
    root.add(body);
    const M = (o) => new THREE.MeshStandardMaterial(o);
    const paint = new THREE.MeshPhysicalMaterial({ color: paintColor, metalness: 0.35, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 });
    const white = M({ color: 0xeceff2, roughness: 0.38, metalness: 0.25 });
    const grey = M({ color: 0x7c828b, roughness: 0.45, metalness: 0.7 });
    const dark = M({ color: 0x15171b, roughness: 0.65, metalness: 0.2 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x1b2c3f, metalness: 0.2, roughness: 0.04, clearcoat: 1, transparent: true, opacity: 0.88 });
    const nav = (c) => new THREE.MeshBasicMaterial({ color: c });
    const props = [], burns = [];
    const add = (geo, mat, x, y, z, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; (parent || body).add(m); return m; };

    function propeller(x, y, z, R, blades) {
      const g = new THREE.Group(); g.position.set(x, y, z);
      for (let i = 0; i < blades; i++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, R, 0.035), dark);
        b.position.y = R / 2 + 0.1; const pivot = new THREE.Group(); pivot.rotation.z = (i / blades) * Math.PI * 2; pivot.add(b); g.add(pivot);
      }
      const disc = new THREE.Mesh(new THREE.CircleGeometry(R + 0.1, 36), new THREE.MeshBasicMaterial({ color: 0xdfe6ee, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }));
      disc.position.z = -0.02; g.add(disc);
      const spin = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.55, 20), white); spin.rotation.x = -Math.PI / 2; spin.position.z = -0.25; g.add(spin);
      body.add(g); props.push(g);
    }
    function afterburner(x, y, z, r, len, color) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(r, len, 18, 1, true),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.geometry.rotateX(Math.PI / 2); m.geometry.translate(0, 0, len / 2); m.position.set(x, y, z); body.add(m); burns.push(m);
      const core = new THREE.Mesh(new THREE.CircleGeometry(r * 0.9, 18), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      core.rotation.y = Math.PI; core.position.set(x, y, z + 0.02); body.add(core);
    }
    function gear(list, topY) {
      const g = new THREE.Group();
      list.forEach(([x, z, r]) => {
        const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, r * 0.55, 18), dark); tyre.rotation.z = Math.PI / 2; tyre.position.set(x, r, z); tyre.castShadow = true;
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.5, r * 0.6, 12), grey); hub.rotation.z = Math.PI / 2; hub.position.set(x, r, z);
        const h = topY - r, strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, h, 8), grey); strut.position.set(x, r + h / 2, z);
        g.add(tyre, hub, strut);
      });
      body.add(g); return g;
    }
    function navLights(span, z, y) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), nav(0xff2a2a)); l.position.set(-span / 2, y, z);
      const r = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), nav(0x35ff6a)); r.position.set(span / 2, y, z);
      body.add(l, r);
    }
    function windows(f, z0, z1, n, y, sy) {
      for (let i = 0; i < n; i++) {
        const z = z0 + ((z1 - z0) * i) / (n - 1), r = radiusAt(f, z) * 0.985;
        for (const s of [-1, 1]) { const w = add(new THREE.BoxGeometry(0.06, 0.26, 0.38), dark, s * r, y, z); w.castShadow = false; }
      }
    }

    let gearG;
    if (def.kind === "prop") {
      const f = lathe([[-4.1, 0.0], [-3.95, 0.3], [-3.5, 0.55], [-2.4, 0.7], [-0.8, 0.72], [1.0, 0.6], [2.6, 0.38], [4.1, 0.1]], 1, 1.05);
      add(f.geo, paint, 0, 1.45, 0);
      add(wing(5.2, -1.3, 1.9, 0.2, 1.15, 0.15), white, 0, 1.15, 0);
      add(wing(1.9, 2.55, 1.05, 0.25, 0.7, 0.1), white, 0, 1.5, 0);
      add(fin([[2.7, 1.4], [4.0, 1.4], [3.75, 2.9], [3.35, 2.95]], 0.1), paint, 0, 0, 0);
      const cn = add(new THREE.SphereGeometry(0.62, 20, 14), glass, 0, 2.0, -0.35); cn.scale.set(0.85, 0.7, 1.7);
      propeller(0, 1.4, -4.12, 1.1, 2);
      gearG = gear([[0, -2.5, 0.27], [-1.35, 0.1, 0.3], [1.35, 0.1, 0.3]], 1.1);
      navLights(10.4, 0.6, 1.2);
    } else if (def.kind === "twin") {
      const f = lathe([[-5.8, 0.0], [-5.6, 0.35], [-4.6, 0.8], [-3, 1.0], [0, 1.05], [3, 0.92], [5, 0.55], [6.5, 0.12]], 0.95, 1.0);
      add(f.geo, white, 0, 1.9, 0);
      add(wing(8.5, -1.2, 2.7, 0.35, 1.5, 0.22), paint, 0, 2.55, 0);
      [-3.7, 3.7].forEach((x) => {
        const n = lathe([[-1.7, 0.0], [-1.6, 0.3], [-1.0, 0.5], [0.4, 0.52], [2.0, 0.44], [3.2, 0.12]]);
        add(n.geo, paint, x, 2.2, -1.5);
        propeller(x, 2.2, -3.25, 1.4, 4);
      });
      add(wing(3.2, 5.0, 1.8, 0.6, 1.0, 0.14), white, 0, 4.85, 0);
      add(fin([[3.8, 2.4], [6.3, 2.4], [6.1, 4.85], [5.1, 5.0]], 0.14), paint, 0, 0, 0);
      const cn = add(new THREE.SphereGeometry(0.85, 22, 14), glass, 0, 2.55, -4.2); cn.scale.set(0.88, 0.55, 1.2);
      windows(f, -2.6, 2.4, 8, 2.2);
      gearG = gear([[0, -3.7, 0.3], [-3.7, -0.6, 0.42], [3.7, -0.6, 0.42]], 2.0);
      navLights(17, 0.6, 2.7);
    } else if (def.kind === "biz") {
      const f = lathe([[-7.2, 0.0], [-6.9, 0.32], [-5.7, 0.78], [-3.5, 1.0], [1, 1.05], [4, 0.85], [6.8, 0.32], [7.7, 0.08]], 0.92, 0.97);
      add(f.geo, white, 0, 1.75, 0);
      add(wing(7.7, -0.6, 3.3, 3.2, 1.1, 0.2), paint, 0, 1.2, 0);
      [-1, 1].forEach((s) => { const wl = add(fin([[0, 0], [1.3, 0], [0.95, 1.25], [0.55, 1.3]], 0.08), paint, s * 7.7, 1.2, 2.6); wl.rotation.z = -s * 0.2; });
      [-1.75, 1.75].forEach((x) => {
        const n = lathe([[-1.5, 0.0], [-1.3, 0.34], [-0.2, 0.52], [1.4, 0.48], [2.1, 0.32]]);
        add(n.geo, grey, x, 2.1, 4.1);
        add(new THREE.BoxGeometry(0.5, 0.14, 1.6), white, x * 0.62, 1.95, 4.1);
        afterburner(x, 2.1, 6.2, 0.26, 1.2, 0xff9a4a);
      });
      add(wing(3.1, 5.6, 1.9, 1.5, 0.8, 0.12), paint, 0, 4.75, 0);
      add(fin([[3.6, 1.9], [7.3, 1.9], [7.1, 4.7], [6.1, 4.85]], 0.14), white, 0, 0, 0);
      const cn = add(new THREE.SphereGeometry(0.8, 22, 14), glass, 0, 2.2, -5.2); cn.scale.set(0.7, 0.45, 1.2);
      windows(f, -3.8, 3.0, 10, 2.0);
      gearG = gear([[0, -5, 0.26], [-1.6, 0.2, 0.34], [1.6, 0.2, 0.34]], 1.4);
      navLights(15.4, 3.3, 1.3);
    } else if (def.kind === "fighter") {
      const f = lathe([[-7.2, 0.0], [-6.8, 0.16], [-5.2, 0.48], [-3, 0.82], [0, 0.88], [3.5, 0.78], [6, 0.62], [6.9, 0.55]], 1.1, 0.85);
      add(f.geo, paint, 0, 1.55, 0);
      add(wing(5.5, -0.2, 6.2, 3.4, 1.4, 0.14), paint, 0, 1.35, 0);
      add(wing(2.8, 4.7, 2.0, 1.7, 0.9, 0.1), paint, 0, 1.5, 0);
      [-1, 1].forEach((s) => {
        const t = add(fin([[3.2, 0], [6.6, 0], [6.1, 2.7], [5.2, 2.8]], 0.1), paint, s * 0.95, 1.9, 0); t.rotation.z = -s * 0.3;
        add(new THREE.BoxGeometry(0.95, 0.8, 2.8), grey, s * 1.0, 1.15, -2.3);
        add(new THREE.BoxGeometry(0.8, 0.62, 0.15), dark, s * 1.0, 1.15, -3.72);
        const noz = add(new THREE.CylinderGeometry(0.5, 0.42, 1.2, 20, 1, true), grey, s * 0.55, 1.5, 6.8); noz.rotation.x = Math.PI / 2;
        afterburner(s * 0.55, 1.5, 7.4, 0.4, 3.2, 0xff7a2a);
      });
      const cn = add(new THREE.SphereGeometry(0.5, 22, 14), new THREE.MeshPhysicalMaterial({ color: 0x3a2a10, metalness: 0.5, roughness: 0.04, clearcoat: 1, transparent: true, opacity: 0.85 }), 0, 2.2, -3.7); cn.scale.set(0.75, 0.75, 2.6);
      const nose = add(new THREE.ConeGeometry(0.2, 1.1, 14), dark, 0, 1.55, -7.7); nose.rotation.x = -Math.PI / 2;
      gearG = gear([[0, -4.2, 0.24], [-1.35, 1.2, 0.28], [1.35, 1.2, 0.28]], 1.3);
      navLights(11, 3.2, 1.4);
    } else { // hyper
      const f = lathe([[-9.4, 0.0], [-9.0, 0.12], [-6.5, 0.46], [-2, 0.7], [3, 0.76], [7, 0.64], [8.4, 0.5]], 1.0, 0.72);
      add(f.geo, white, 0, 1.3, 0);
      add(wing(6.5, -1.2, 9.5, 4.9, 1.3, 0.1), paint, 0, 1.15, 0);
      [-1, 1].forEach((s) => {
        const t = add(fin([[2.6, 0], [6.4, 0], [6.0, 2.3], [5.3, 2.4]], 0.09), paint, s * 1.4, 1.25, 0); t.rotation.z = -s * 0.55;
        add(new THREE.BoxGeometry(0.05, 0.05, 7.4), new THREE.MeshBasicMaterial({ color: 0x35e8ff }), s * 0.62, 1.42, 0.9).castShadow = false;
      });
      add(new THREE.BoxGeometry(0.06, 0.04, 3.0), new THREE.MeshBasicMaterial({ color: 0x35e8ff }), 0, 1.99, -1.6).castShadow = false;
      const cn = add(new THREE.SphereGeometry(0.5, 22, 14), glass, 0, 1.78, -4.6); cn.scale.set(0.55, 0.45, 2.3);
      const noz = add(new THREE.CylinderGeometry(0.55, 0.62, 1.0, 24, 1, true), grey, 0, 1.3, 8.4); noz.rotation.x = Math.PI / 2;
      afterburner(0, 1.3, 8.9, 0.5, 3.8, 0x58d8ff);
      gearG = gear([[0, -5.2, 0.24], [-1.2, 3.0, 0.28], [1.2, 3.0, 0.28]], 1.15);
      navLights(13, 3.0, 1.2);
    }
    root.traverse((o) => { if (o.isMesh && o.material !== undefined && o.material.transparent !== true) o.castShadow = true; });

    return {
      root, gear: gearG, props, burns,
      // thr 0..1 throttle, dt in seconds, up = airborne (gear folds away)
      update(thr, dt, up) {
        props.forEach((p) => { p.rotation.z += dt * (14 + thr * 52); });
        burns.forEach((b) => { b.visible = thr > 0.06; b.scale.z = 0.35 + thr * 1.1 + Math.random() * 0.08; });
        gearG.visible = !up;
      },
    };
  }

  window.CareerPlanes = { CATALOG, build };
})();
