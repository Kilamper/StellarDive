import * as THREE from 'three';

// Modelo de satélite artificial: bus con aislante dorado, paneles solares articulados con celdas,
// antena parabólica con alimentador, látigo, propulsores, radiador y óptica.
// Geometrías, materiales y texturas se comparten entre todas las instancias.

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function foilTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#c9a23c';
    ctx.fillRect(0, 0, w, h);
    // Aislante térmico arrugado: facetas claras y oscuras
    for (let i = 0; i < 240; i++) {
      ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,238,170,0.22)' : 'rgba(90,60,10,0.22)';
      ctx.beginPath();
      const x = Math.random() * w;
      const y = Math.random() * h;
      ctx.moveTo(x, y);
      ctx.lineTo(x + (Math.random() - 0.5) * 34, y + (Math.random() - 0.5) * 34);
      ctx.lineTo(x + (Math.random() - 0.5) * 34, y + (Math.random() - 0.5) * 34);
      ctx.fill();
    }
  });
}

function cellTexture() {
  return canvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#9fb0d0';
    ctx.fillRect(0, 0, w, h);
    const cols = 8;
    const rows = 4;
    const cw = w / cols;
    const ch = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const g = ctx.createLinearGradient(c * cw, r * ch, (c + 1) * cw, (r + 1) * ch);
        g.addColorStop(0, '#2347b0');
        g.addColorStop(1, '#10286f');
        ctx.fillStyle = g;
        ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
        // dedos de conexión de cada celda
        ctx.strokeStyle = 'rgba(190,205,235,0.45)';
        ctx.lineWidth = 1;
        for (let k = 1; k < 4; k++) {
          ctx.beginPath();
          ctx.moveTo(c * cw + 2, r * ch + (k * ch) / 4);
          ctx.lineTo((c + 1) * cw - 2, r * ch + (k * ch) / 4);
          ctx.stroke();
        }
      }
    }
  });
}

export function createSatelliteKit() {
  const foil = foilTexture();
  const cells = cellTexture();

  const mats = {
    gold: new THREE.MeshPhongMaterial({ map: foil, color: 0xffffff, specular: 0xffeebb, shininess: 90 }),
    silver: new THREE.MeshPhongMaterial({ color: 0xcfd3d8, specular: 0xffffff, shininess: 85 }),
    white: new THREE.MeshPhongMaterial({ color: 0xf1f3f6, shininess: 30 }),
    dark: new THREE.MeshPhongMaterial({ color: 0x23262c, shininess: 20 }),
    cell: new THREE.MeshPhongMaterial({ map: cells, specular: 0x6f8fe0, shininess: 120, emissive: 0x050d2a }),
    dish: new THREE.MeshPhongMaterial({ color: 0xe6e9ee, specular: 0xffffff, shininess: 100, side: THREE.DoubleSide }),
    lens: new THREE.MeshPhongMaterial({ color: 0x0a0f1f, emissive: 0x1d4fd8, shininess: 120 }),
    light: new THREE.MeshBasicMaterial({ color: 0xff3b30 }),
    hit: new THREE.MeshBasicMaterial({ visible: false }),
  };
  mats.panel = [mats.silver, mats.silver, mats.cell, mats.cell, mats.silver, mats.silver]; // caras ±y con celdas

  // Antena parabólica (superficie de revolución)
  const dishPts = [];
  for (let i = 0; i <= 12; i++) {
    const r = (i / 12) * 0.32;
    dishPts.push(new THREE.Vector2(r, 1.9 * r * r));
  }

  const geos = {
    bus: new THREE.BoxGeometry(0.62, 0.5, 0.5),
    deck: new THREE.BoxGeometry(0.42, 0.1, 0.36),
    radiator: new THREE.BoxGeometry(0.4, 0.3, 0.012),
    lens: new THREE.CylinderGeometry(0.07, 0.07, 0.07, 16),
    boom: new THREE.CylinderGeometry(0.022, 0.022, 0.3, 8),
    panel: new THREE.BoxGeometry(0.42, 0.025, 0.54),
    hinge: new THREE.BoxGeometry(0.03, 0.03, 0.54),
    mast: new THREE.CylinderGeometry(0.03, 0.04, 0.28, 8),
    dish: new THREE.LatheGeometry(dishPts, 28),
    horn: new THREE.CylinderGeometry(0.012, 0.025, 0.3, 8),
    whip: new THREE.CylinderGeometry(0.006, 0.01, 0.75, 6),
    nozzle: new THREE.ConeGeometry(0.06, 0.12, 12, 1, true),
    light: new THREE.SphereGeometry(0.025, 8, 6),
    hit: new THREE.SphereGeometry(1.7, 8, 6),
  };

  function create() {
    const g = new THREE.Group();
    const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      g.add(m);
      return m;
    };

    // Bus y cubierta de instrumentos
    add(geos.bus, mats.gold);
    add(geos.deck, mats.white, 0, 0.3, 0);
    add(geos.radiator, mats.white, 0, 0, 0.256);
    add(geos.lens, mats.lens, -0.12, 0.08, 0.28, Math.PI / 2, 0, 0);
    add(geos.lens, mats.dark, 0.1, -0.06, 0.27, Math.PI / 2, 0, 0).scale.setScalar(0.65);
    add(geos.light, mats.light, 0.25, 0.2, 0.26);

    // Propulsores (cono abierto apuntando hacia abajo)
    for (const sx of [-0.18, 0.18]) add(geos.nozzle, mats.dark, sx, -0.33, -0.12, Math.PI, 0, 0);

    // Alas solares: pluma + 3 paneles articulados por lado
    for (const side of [-1, 1]) {
      add(geos.boom, mats.silver, side * 0.46, 0, 0, 0, 0, Math.PI / 2);
      for (let i = 0; i < 3; i++) {
        const x = side * (0.62 + 0.45 * i + 0.21);
        add(geos.panel, mats.panel, x, 0, 0);
        if (i < 2) add(geos.hinge, mats.silver, side * (0.62 + 0.45 * i + 0.435), 0, 0);
      }
    }

    // Antena parabólica en mástil, inclinada hacia fuera
    const dishGroup = new THREE.Group();
    dishGroup.position.set(0.12, 0.36, -0.05);
    dishGroup.rotation.set(0.25, 0, -0.55);
    g.add(dishGroup);
    const mast = new THREE.Mesh(geos.mast, mats.silver);
    mast.position.y = -0.1;
    dishGroup.add(mast);
    const dish = new THREE.Mesh(geos.dish, mats.dish);
    dish.position.y = 0.04;
    dishGroup.add(dish);
    const horn = new THREE.Mesh(geos.horn, mats.silver);
    horn.position.y = 0.2;
    dishGroup.add(horn);

    // Antena látigo
    add(geos.whip, mats.silver, -0.24, 0.45, -0.16);

    add(geos.hit, mats.hit);
    return g;
  }

  function dispose() {
    Object.values(geos).forEach((x) => x.dispose());
    Object.entries(mats).forEach(([k, m]) => {
      if (k !== 'panel') m.dispose();
    });
    foil.dispose();
    cells.dispose();
  }

  return { create, dispose };
}
