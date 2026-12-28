import * as THREE from 'three';
import { AIRPORTS_DATA, RUNWAY_HALF_LEN, WATER_LEVEL } from '../core/config.js';

function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Procedural 512x512 Corrugated-Metal Distribution Warehouse & Loading-Dock PBR Textures
 * (Albedo + Bump + Roughness, generated ONCE at startup!)
 * - Muted galvanized ribbed steel cladding, precast concrete lower kick-wall,
 * - Recessed dark overhead loading-dock doors with rubber dock seals & safety-yellow guides,
 * - Upper clerestory translucent strip & realistic weathered industrial gravel/tar roof.
 */
function createWarehousePbrTextures() {
  if (typeof document === 'undefined') return { map: null, bumpMap: null, roughnessMap: null };
  const S = 512;
  const mk = () => { const c = document.createElement('canvas'); c.width = S; c.height = S; return c; };
  const cAlb = mk(), ctx = cAlb.getContext('2d');
  const cBmp = mk(), bCtx = cBmp.getContext('2d');
  const cRgh = mk(), rCtx = cRgh.getContext('2d');

  // Base muted industrial off-white / weathered galvanized metal siding
  ctx.fillStyle = '#c4cbd2';
  ctx.fillRect(0, 0, S, S);
  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#b4b4b4';
  rCtx.fillRect(0, 0, S, S);

  // Dark slate structural roof parapet fascia band (top 14%)
  ctx.fillStyle = '#47515c';
  ctx.fillRect(0, 0, S, 64);
  ctx.fillStyle = '#2d353e';
  ctx.fillRect(0, 64, S, 10);
  rCtx.fillStyle = '#a0a0a0';
  rCtx.fillRect(0, 0, S, 74);

  // Upper industrial clerestory ribbon (muted cool grey-blue glass — NEVER neon!)
  ctx.fillStyle = '#26303a';
  ctx.fillRect(0, 96, S, 36);
  for (let x = 8; x < S; x += 32) {
    ctx.fillStyle = '#18212b';
    ctx.fillRect(x, 100, 24, 28);
    rCtx.fillStyle = '#383838';
    rCtx.fillRect(x, 100, 24, 28);
    bCtx.fillStyle = '#505050';
    bCtx.fillRect(x, 100, 24, 28);
  }

  // Vertical ribbed corrugated metal panels across upper/mid facade
  for (let x = 0; x < S; x += 8) {
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(x, 74, 3, 270);
    ctx.fillStyle = 'rgba(24,30,38,0.14)';
    ctx.fillRect(x + 4, 74, 3, 270);
    bCtx.fillStyle = '#b2b2b2';
    bCtx.fillRect(x, 74, 3, 270);
    bCtx.fillStyle = '#646464';
    bCtx.fillRect(x + 4, 74, 3, 270);
  }

  // Lower precast weathered concrete dock apron wall (bottom 33%)
  ctx.fillStyle = '#8b9096';
  ctx.fillRect(0, 344, S, S - 344);
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 344, S, S - 344);
  bCtx.fillStyle = '#9a9a9a';
  bCtx.fillRect(0, 344, S, S - 344);

  // Horizontal metal canopy overhang shadow above loading bays
  const cg = ctx.createLinearGradient(0, 336, 0, 368);
  cg.addColorStop(0.0, '#2a3038');
  cg.addColorStop(0.28, 'rgba(18,22,28,0.55)');
  cg.addColorStop(1.0, 'rgba(18,22,28,0.0)');
  ctx.fillStyle = cg;
  ctx.fillRect(0, 336, S, 32);

  // 8 Recessed Loading Dock Bays with black rubber dock bumpers, slatted roll-up doors & safety-yellow bollards!
  const bayW = S / 8;
  for (let b = 0; b < 8; b++) {
    const bx = b * bayW + 10;
    const bw = bayW - 20;
    const by = 368;
    const bh = 114;

    // Black rubber weather dock seal frame
    ctx.fillStyle = '#1b1f25';
    ctx.fillRect(bx - 3, by - 3, bw + 6, bh + 6);
    bCtx.fillStyle = '#3c3c3c';
    bCtx.fillRect(bx, by, bw, bh);

    // Corrugated steel roll-up loading bay door (some slightly darker/open shadow)
    const isDarkBay = b % 3 === 1;
    ctx.fillStyle = isDarkBay ? '#20262e' : '#58606a';
    ctx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
    if (!isDarkBay) {
      ctx.fillStyle = 'rgba(20,25,32,0.34)';
      for (let sy = by + 10; sy < by + bh - 4; sy += 10) {
        ctx.fillRect(bx + 2, sy, bw - 4, 2);
      }
    }
    // Dock bay number placard + subtle safety-yellow bumper posts
    ctx.fillStyle = '#cfd5dc';
    ctx.fillRect(bx + bw * 0.5 - 6, by - 14, 12, 8);
    ctx.fillStyle = '#b99335';
    ctx.fillRect(bx - 5, by + bh - 18, 4, 22);
    ctx.fillRect(bx + bw + 1, by + bh - 18, 4, 22);
  }

  // Subtle lower ground-splash dirt & rain weathering along bottom edge
  const grime = ctx.createLinearGradient(0, S - 46, 0, S);
  grime.addColorStop(0.0, 'rgba(34,32,28,0.0)');
  grime.addColorStop(1.0, 'rgba(34,32,28,0.42)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, S - 46, S, 46);

  const setup = (c, isColor) => {
    const t = new THREE.CanvasTexture(c);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 8;
    return t;
  };
  return { map: setup(cAlb, true), bumpMap: setup(cBmp, false), roughnessMap: setup(cRgh, false) };
}

/**
 * Procedural 512x256 Corrugated ISO Shipping Container & 53-ft Semi-Trailer PBR Texture
 * Tinted via InstancedMesh instanceColor for varied maritime/logistics container yards + white dock trailers!
 */
function createContainerPbrTextures() {
  if (typeof document === 'undefined') return { map: null, bumpMap: null };
  const W = 512, H = 256;
  const cAlb = document.createElement('canvas'); cAlb.width = W; cAlb.height = H;
  const ctx = cAlb.getContext('2d');
  const cBmp = document.createElement('canvas'); cBmp.width = W; cBmp.height = H;
  const bCtx = cBmp.getContext('2d');

  ctx.fillStyle = '#d4d8dd';
  ctx.fillRect(0, 0, W, H);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, W, H);

  // Heavy top & bottom steel rail frames
  ctx.fillStyle = '#a8afb8';
  ctx.fillRect(0, 0, W, 20);
  ctx.fillRect(0, H - 22, W, 22);

  // Vertical pressed-steel container corrugations
  for (let x = 22; x < W - 22; x += 12) {
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    ctx.fillRect(x, 20, 4, H - 42);
    ctx.fillStyle = 'rgba(18,22,28,0.22)';
    ctx.fillRect(x + 5, 20, 5, H - 42);
    bCtx.fillStyle = '#bababa';
    bCtx.fillRect(x, 20, 5, H - 42);
    bCtx.fillStyle = '#4e4e4e';
    bCtx.fillRect(x + 6, 20, 5, H - 42);
  }

  // Corner casting structural blocks & subtle industrial rust/dirt streaks
  ctx.fillStyle = '#707780';
  ctx.fillRect(0, 0, 22, H);
  ctx.fillRect(W - 22, 0, 22, H);
  // Subtle logistics stencil markings panel
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(46, 54, 72, 18);
  ctx.fillRect(46, 80, 48, 10);
  ctx.fillRect(W - 110, 50, 58, 14);

  const g = ctx.createLinearGradient(0, H - 56, 0, H);
  g.addColorStop(0.0, 'rgba(24,22,20,0.0)');
  g.addColorStop(1.0, 'rgba(24,22,20,0.34)');
  ctx.fillStyle = g;
  ctx.fillRect(0, H - 56, W, 56);

  const setup = (c, isColor) => {
    const t = new THREE.CanvasTexture(c);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 4;
    return t;
  };
  return { map: setup(cAlb, true), bumpMap: setup(cBmp, false) };
}

/**
 * Procedural 256x256 Welded-Steel Cylindrical Bulk Fuel Storage Tank PBR Texture
 */
function createFuelTankTexture() {
  if (typeof document === 'undefined') return null;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d');

  // Weathered white-grey industrial anti-solar coating
  ctx.fillStyle = '#cfd5dc';
  ctx.fillRect(0, 0, S, S);

  // Welded steel horizontal plate course seams & vertical weld seams
  for (let y = 0; y < S; y += 32) {
    ctx.fillStyle = 'rgba(30,36,44,0.22)';
    ctx.fillRect(0, y, S, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(0, y + 2, S, 2);
    for (let x = (y % 64 === 0 ? 0 : 32); x < S; x += 64) {
      ctx.fillStyle = 'rgba(30,36,44,0.14)';
      ctx.fillRect(x, y, 2, 32);
    }
  }

  // Aviation Jet-A1 subtle muted safety-band & dark diagonal stair stringer shadow
  ctx.fillStyle = '#7c3430';
  ctx.fillRect(0, 62, S, 10);
  ctx.fillStyle = '#47515c';
  ctx.fillRect(0, 0, S, 14);
  ctx.strokeStyle = 'rgba(28,34,42,0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(20, S); ctx.lineTo(145, 16);
  ctx.stroke();

  // Rain streaks from upper rim
  for (let i = 0; i < 24; i++) {
    const rx = hash2(i * 3.7, 1.9) * S;
    const g = ctx.createLinearGradient(0, 14, 0, 128);
    g.addColorStop(0.0, 'rgba(35,38,44,0.22)');
    g.addColorStop(1.0, 'rgba(35,38,44,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(rx, 14, 3 + (i % 3) * 2, 114);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Build Airport-Adjacent Industrial & Logistics Ecosystem (ONLY 3 InstancedMesh draw calls total!):
 *   1. Sprawling Corrugated-Metal Distribution Warehouses & Air Cargo Centers with Loading Docks
 *   2. Docked 53-ft Semi-Trailers & Stacked Intermodal ISO Cargo Container Yards (+ RTG Gantry Cranes in worldPropGeos)
 *   3. Cylindrical Bulk Jet-A1 Fuel Storage Depots (+ Concrete Containment Bunds, Piping & Obstruction Lights)
 * Every placement is strictly outside the ICAO ±290 m approach splay, off runways/roads, and on solid terrain!
 */
export function buildAirportLogistics({
  worldRoot,
  worldPropGeos,
  lampPos,
  lampCol,
  extraRedBeacons,
  bakeColoredWorldGeo,
  getTerrainHeight,
  sampleRoadGroundY,
  getMaxBuildingHeightAt,
  isClearOfAirports,
  isNearRoadSegment,
  buildingColliders,
  roofTex = null
}) {
  const sampleG = sampleRoadGroundY || getTerrainHeight;
  const boxUnit = new THREE.BoxGeometry(1, 1, 1);
  boxUnit.translate(0, 0.5, 0);

  const whInstances = [];     // { x, y, z, w, h, d, rotY, tint }
  const boxInstances = [];    // { x, y, z, w, h, d, rotY, tint } (semi-trailers + stacked ISO shipping containers)
  const tankInstances = [];   // { x, y, z, r, h, tint }

  const safeGround = (x, z, clearance = 90, reqH = 12) => {
    if (getMaxBuildingHeightAt) {
      if (getMaxBuildingHeightAt(x, z, clearance) < reqH) return null;
    } else if (!isClearOfAirports(x, z, clearance, true)) {
      return null;
    }
    if (isNearRoadSegment && isNearRoadSegment(x, z)) return null;
    const h = sampleG(x, z);
    if (h <= WATER_LEVEL + 4.0 || h > 160) return null;
    return h;
  };

  // Helper: Add a sprawling distribution warehouse + asphalt loading yard + rooftop HVAC units + docked 53-ft trailers!
  const addWarehouse = (x, z, w, h, d, rotY, tint = 0xd6dce2, dockSide = 1) => {
    const gh = safeGround(x, z, 95, h + 2);
    if (gh === null) return false;
    // Also check corners stay above water and clear of airports
    const rMax = Math.hypot(w, d) * 0.5;
    if (getMaxBuildingHeightAt) {
      if (getMaxBuildingHeightAt(x + rMax * 0.6, z, 65) < h || getMaxBuildingHeightAt(x - rMax * 0.6, z, 65) < h) return false;
    } else if (!isClearOfAirports(x + rMax * 0.6, z, 65, true) || !isClearOfAirports(x - rMax * 0.6, z, 65, true)) return false;

    whInstances.push({ x, y: gh - 2.2, z, w, h, d, rotY, tint });
    buildingColliders.push({ x, z, r: rMax * 0.85, topY: gh + h });

    // Paved industrial concrete/asphalt loading apron pad baked into worldPropGeos (0 extra draw calls!)
    worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x454b54, x, gh - 2.6, z, w + 32, 3.05, d + 34, 0, rotY, 0));

    // Rooftop HVAC chillers & exhaust penthouses
    const cos = Math.cos(rotY), sin = Math.sin(rotY);
    const toW = (lx, lz) => [x + lx * cos + lz * sin, z - lx * sin + lz * cos];
    for (let u = -1; u <= 1; u++) {
      const [hx, hz] = toW(u * w * 0.28, (u % 2 === 0 ? 1 : -1) * d * 0.14);
      worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x737b86, hx, gh - 2.2 + h, hz, 6.2, 2.2, 4.4, 0, rotY, 0));
    }

    // Docked 53-ft Semi-Trailers backed cleanly against the warehouse loading dock bays!
    const trailerColors = [0xd8dde4, 0xcad1da, 0xc2cbd4, 0xbec5ce, 0xd2d6dc];
    const numBays = Math.max(3, Math.floor(w / 18));
    for (let b = 0; b < numBays; b++) {
      if (hash2(x * 0.13 + b * 4.7, z * 0.11) < 0.34) continue; // Realistic 66% dock occupancy
      const lx = -w * 0.40 + (b / Math.max(1, numBays - 1)) * (w * 0.80);
      const lz = dockSide * (d * 0.5 + 8.4);
      const [tx, tz] = toW(lx, lz);
      const ty = getTerrainHeight(tx, tz);
      if (ty <= WATER_LEVEL + 3.0) continue;
      // 53-ft box trailer (16.1 m long x 2.6 m wide x 3.1 m tall on chassis)
      boxInstances.push({
        x: tx, y: Math.max(gh, ty) + 0.95, z: tz,
        w: 2.65, h: 3.15, d: 15.8,
        rotY,
        tint: trailerColors[(b + Math.abs(Math.round(x))) % trailerColors.length]
      });
      // Dark trailer chassis / rear tandem bogie underframe
      worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x262b33, tx, Math.max(gh, ty) + 0.1, tz, 2.4, 0.9, 14.5, 0, rotY, 0));
    }

    // Warm industrial yard floodlight glow points at corners
    const [lx1, lz1] = toW(-w * 0.48, dockSide * (d * 0.5 + 14));
    const [lx2, lz2] = toW( w * 0.48, dockSide * (d * 0.5 + 14));
    lampPos.push(lx1, gh + 12.5, lz1, lx2, gh + 12.5, lz2);
    lampCol.push(0.95, 0.90, 0.76, 0.95, 0.90, 0.76);
    return true;
  };

  // Helper: Add an Intermodal ISO Cargo Container Yard (stacked 2-3 high 40-ft containers + steel RTG Gantry Cranes!)
  const addContainerYard = (cx, cz, rows, cols, rotY = 0) => {
    const gh = safeGround(cx, cz, 105);
    if (gh === null) return;
    const yardW = cols * 16.5 + 26;
    const yardD = rows * 11.5 + 28;
    const cos = Math.cos(rotY), sin = Math.sin(rotY);
    const toW = (lx, lz) => [cx + lx * cos + lz * sin, cz - lx * sin + lz * cos];

    // Heavy reinforced concrete container-yard slab
    worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x525861, cx, gh - 2.6, cz, yardW, 3.05, yardD, 0, rotY, 0));

    // Muted, realistic maritime container colors (zero cartoon primary colors!)
    const containerPalette = [0x8c443c, 0x42566b, 0x4b6150, 0x7b7158, 0x5c6470, 0x6f4b42, 0x4f687a, 0x9aa3ad];

    for (let r = 0; r < rows; r++) {
      const lz = (r - (rows - 1) * 0.5) * 11.5;
      for (let c = 0; c < cols; c++) {
        const lx = (c - (cols - 1) * 0.5) * 16.5;
        // 2 parallel stacks per row lane (separated by tiny gap)
        for (let lane = -1; lane <= 1; lane += 2) {
          const stackH = Math.floor(1 + hash2(cx * 0.03 + c * 5.3 + lane, cz * 0.03 + r * 7.1) * 3.1);
          if (hash2(r * 11.3 + c, cx + lane * 3) < 0.14) continue;
          const [bx, bz] = toW(lx, lz + lane * 1.55);
          for (let lv = 0; lv < stackH; lv++) {
            const cIdx = Math.floor(hash2(c * 9.1 + lv * 3.7, r * 6.3 + lane * 2.1) * containerPalette.length);
            boxInstances.push({
              x: bx, y: gh + 0.25 + lv * 2.68, z: bz,
              w: 12.2, h: 2.64, d: 2.55,
              rotY,
              tint: containerPalette[cIdx]
            });
          }
        }
      }
      // Steel Rubber-Tired Gantry (RTG) Crane straddling every second container lane (baked in worldPropGeos!)
      if (r % 2 === 0) {
        const craneX = (hash2(r * 4.1, cx) - 0.5) * (yardW * 0.48);
        const [gx, gz] = toW(craneX, lz);
        const craneColor = 0xa8642d; // Muted industrial safety-ochre/rust-orange crane steel
        // 4 vertical steel portal legs
        [-3.4, 3.4].forEach((ox) => {
          [-4.6, 4.6].forEach((oz) => {
            const [px, pz] = toW(craneX + ox, lz + oz);
            worldPropGeos.push(bakeColoredWorldGeo(boxUnit, craneColor, px, gh + 0.2, pz, 0.85, 16.5, 0.85, 0, rotY, 0));
          });
        });
        // Top transverse bridge girders & trolley cab
        worldPropGeos.push(bakeColoredWorldGeo(boxUnit, craneColor, gx, gh + 16.2, gz, 8.2, 1.4, 10.6, 0, rotY, 0));
        worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x3b434d, gx, gh + 14.8, gz, 3.2, 1.6, 2.8, 0, rotY, 0));
        if (extraRedBeacons) extraRedBeacons.push([gx, gh + 18.0, gz, hash2(gx, gz)]);
      }
    }

    // High-mast sodium yard lights at yard corners
    [[-yardW * 0.46, -yardD * 0.46], [yardW * 0.46, -yardD * 0.46], [-yardW * 0.46, yardD * 0.46], [yardW * 0.46, yardD * 0.46]].forEach(([lx, lz]) => {
      const [px, pz] = toW(lx, lz);
      worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x6b7480, px, gh, pz, 0.65, 22.0, 0.65, 0, rotY, 0));
      lampPos.push(px, gh + 22.4, pz);
      lampCol.push(1.0, 0.90, 0.70);
    });
  };

  // Helper: Add a Cylindrical Bulk Jet-A1 Fuel Storage Tank Farm + Concrete Containment Bund + Piping Rack!
  const addFuelDepot = (cx, cz, tankSpecs, rotY = 0) => {
    const gh = safeGround(cx, cz, 95);
    if (gh === null) return;
    let maxSpanX = 36, maxSpanZ = 36;
    tankSpecs.forEach((t) => {
      maxSpanX = Math.max(maxSpanX, Math.abs(t.lx) + t.r + 12);
      maxSpanZ = Math.max(maxSpanZ, Math.abs(t.lz) + t.r + 12);
    });
    const padW = maxSpanX * 2;
    const padD = maxSpanZ * 2;
    const cos = Math.cos(rotY), sin = Math.sin(rotY);
    const toW = (lx, lz) => [cx + lx * cos + lz * sin, cz - lx * sin + lz * cos];

    // Gravel & concrete containment basin slab + perimeter concrete retention bund walls
    worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x5c6066, cx, gh - 2.0, cz, padW, 2.25, padD, 0, rotY, 0));
    const bundThick = 1.4, bundH = 2.6;
    const [nX, nZ] = toW(0, -padD * 0.5 + bundThick * 0.5);
    const [sX, sZ] = toW(0,  padD * 0.5 - bundThick * 0.5);
    const [wX, wZ] = toW(-padW * 0.5 + bundThick * 0.5, 0);
    const [eX, eZ] = toW( padW * 0.5 - bundThick * 0.5, 0);
    worldPropGeos.push(
      bakeColoredWorldGeo(boxUnit, 0x868c94, nX, gh + 0.2, nZ, padW, bundH, bundThick, 0, rotY, 0),
      bakeColoredWorldGeo(boxUnit, 0x868c94, sX, gh + 0.2, sZ, padW, bundH, bundThick, 0, rotY, 0),
      bakeColoredWorldGeo(boxUnit, 0x868c94, wX, gh + 0.2, wZ, bundThick, bundH, padD, 0, rotY, 0),
      bakeColoredWorldGeo(boxUnit, 0x868c94, eX, gh + 0.2, eZ, bundThick, bundH, padD, 0, rotY, 0)
    );

    // Central steel transfer pipe rack & pump house manifold
    worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x7a838e, cx, gh + 2.4, cz, padW * 0.72, 0.75, 1.8, 0, rotY, 0));
    const [phX, phZ] = toW(padW * 0.36, padD * 0.34);
    worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x545d68, phX, gh + 0.2, phZ, 12.0, 5.2, 8.5, 0, rotY, 0));

    const tankTints = [0xdce1e6, 0xd0d6dd, 0xc7ced6, 0xd7dce2];
    tankSpecs.forEach((t, idx) => {
      const [tx, tz] = toW(t.lx, t.lz);
      const tgh = getTerrainHeight(tx, tz);
      if (tgh <= WATER_LEVEL + 3.0) return;
      const baseY = Math.max(gh, tgh);
      tankInstances.push({
        x: tx, y: baseY + 0.15, z: tz,
        r: t.r, h: t.h,
        tint: tankTints[idx % tankTints.length]
      });
      buildingColliders.push({ x: tx, z: tz, r: t.r + 2, topY: baseY + t.h });
      // Rooftop center breather vent dome
      worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x565e68, tx, baseY + t.h + 0.1, tz, t.r * 0.36, 1.4, t.r * 0.36, 0, rotY, 0));
      if (idx % 2 === 0 && extraRedBeacons) {
        extraRedBeacons.push([tx, baseY + t.h + 1.8, tz, hash2(tx, tz)]);
      }
    });

    // Perimeter safety floodlights
    lampPos.push(nX, gh + 10.5, nZ, sX, gh + 10.5, sZ);
    lampCol.push(1.0, 0.88, 0.66, 1.0, 0.88, 0.66);
  };

  // =========================================================================
  // 1. MIRABEL (CYMX) EAST AIR CARGO & LOGISTICS PARK (Flanking East Perimeter & Approach Right Side!)
  //    CYMX runway 36R is at x = 0, z = 1580..4180; Airport Expressway runs along x = 860
  // =========================================================================
  const eastWarehouses = [
    // Flanking east of CYMX terminal / cargo apron (x = 500..760)
    [540, 2140, 118, 13.5, 58, 0, 0xd4dae0,  1],
    [545, 2410, 128, 14.5, 62, 0, 0xc9d0d8, -1],
    [540, 3260, 122, 13.0, 56, 0, 0xd2d8de,  1],
    [548, 3530, 112, 12.5, 54, 0, 0xc6cdd6, -1],
    // East of Airport Expressway (x = 1040..1360) — sprawling Amazon/FedEx-style distribution centers!
    [1060, 2720, 136, 15.0, 68, 0, 0xd0d6dc, -1],
    [1080, 3040, 128, 14.0, 64, 0, 0xc3cad2, -1],
    [1085, 3680, 134, 15.0, 66, 0, 0xd5dbe1, -1],
    [1120, 4040, 124, 13.5, 60, 0, 0xc8cfd8, -1],
    // Flanking South Approach Right Corridor (east of splay & north of A-50 at z = 5060!)
    [660, 4640, 126, 13.5, 58, 0, 0xd2d7dd,  1],
    [1120, 4680, 138, 14.5, 64, 0, 0xc7ced6, -1],
    [1480, 4660, 122, 13.0, 58, 0, 0xd6dce2,  1],
    // South of Autoroute 50 Logistics Park (visible from 2–4 NM final approach to RWY 36R!)
    [820, 5360, 132, 14.0, 62, 0, 0xcdd3da, -1],
    [1160, 5380, 128, 13.5, 60, 0, 0xd5dbe0, -1],
    [1520, 5340, 120, 13.0, 56, 0, 0xc5ccd5,  1]
  ];
  eastWarehouses.forEach(([x, z, w, h, d, ry, tint, side]) => addWarehouse(x, z, w, h, d, ry, tint, side));

  // Mirabel East Intermodal Air-Cargo Container Yard (between cargo warehouses & expressway)
  addContainerYard(1055, 3360, 5, 5, 0);

  // Mirabel South-East Bulk Jet-A1 Aviation Fuel Storage Depot (6 cylindrical tanks in concrete bund!)
  addFuelDepot(635, 3960, [
    { lx: -24, lz: -22, r: 9.5, h: 13.5 },
    { lx:   0, lz: -22, r: 9.5, h: 13.5 },
    { lx:  24, lz: -22, r: 8.5, h: 12.2 },
    { lx: -24, lz:  22, r: 9.5, h: 13.5 },
    { lx:   0, lz:  22, r: 9.5, h: 13.5 },
    { lx:  24, lz:  22, r: 8.5, h: 12.2 }
  ], 0);

  // =========================================================================
  // 2. MIRABEL (CYMX) WEST INDUSTRIAL CORRIDOR (Between RWY 36L & Autoroute 15!)
  //    Dual RWY 36L is at x = -190; A-15 runs around x = -1550..-1680
  // =========================================================================
  const westWarehouses = [
    [-820, 2120, 118, 13.5, 58, 0, 0xcbd2da,  1],
    [-830, 2440, 128, 14.0, 62, 0, 0xd4dae0, -1],
    [-1160, 2320, 132, 14.5, 64, 0, 0xc4cbd4, 1],
    [-840, 3260, 124, 13.5, 58, 0, 0xd0d6dc, -1],
    [-1180, 3380, 136, 15.0, 66, 0, 0xc7ced6, 1],
    [-920, 4560, 128, 13.5, 60, 0, 0xd2d8de,  1],
    [-1240, 4640, 120, 13.0, 58, 0, 0xc8cfd8, -1],
    [-980, 5360, 134, 14.5, 62, 0, 0xd0d5dc, -1]
  ];
  westWarehouses.forEach(([x, z, w, h, d, ry, tint, side]) => addWarehouse(x, z, w, h, d, ry, tint, side));

  // Mirabel West Intermodal Rail/Truck Container Yard
  addContainerYard(-1040, 2860, 5, 5, 0);

  // Mirabel West Bulk Aviation Fuel Farm (5 tanks in concrete bund!)
  addFuelDepot(-840, 3860, [
    { lx: -22, lz: -18, r: 9.0, h: 12.8 },
    { lx:   4, lz: -18, r: 9.0, h: 12.8 },
    { lx:  26, lz: -18, r: 7.5, h: 11.0 },
    { lx: -14, lz:  20, r: 10.5, h: 14.2 },
    { lx:  18, lz:  20, r: 9.0, h: 12.8 }
  ], 0);

  // =========================================================================
  // 3. CYEX (AIRBUS INDUSTRIAL PARK) & CYSK (EAST LOGISTICS ZONE) PERIMETER INFRASTRUCTURE
  // =========================================================================
  const cyex = AIRPORTS_DATA.find((a) => a.id === 'experience');
  if (cyex) {
    // Runway runs E-W at z = 2400; industrial logistics parks sit cleanly north (z ≈ 1780) & south (z ≈ 3040)
    addWarehouse(cyex.x - 420, cyex.z - 620, 128, 14.5, 60, 0, 0xd2d7dd, 1);
    addWarehouse(cyex.x + 280, cyex.z - 640, 122, 14.0, 58, 0, 0xc7ced6, 1);
    addWarehouse(cyex.x - 160, cyex.z + 640, 130, 14.0, 60, 0, 0xd0d6dc, -1);
    addContainerYard(cyex.x + 420, cyex.z + 650, 4, 4, 0);
    addFuelDepot(cyex.x - 680, cyex.z + 610, [
      { lx: -18, lz: -14, r: 8.5, h: 12.0 },
      { lx:  12, lz: -14, r: 8.5, h: 12.0 },
      { lx:  -3, lz:  16, r: 9.5, h: 13.0 }
    ], 0);
  }

  const cysk = AIRPORTS_DATA.find((a) => a.id === 'skills');
  if (cysk) {
    addWarehouse(cysk.x - 300, cysk.z + 640, 118, 13.0, 56, 0, 0xcdd3da, -1);
    addWarehouse(cysk.x + 240, cysk.z + 640, 124, 13.5, 58, 0, 0xd4dae0, -1);
    addFuelDepot(cysk.x - 280, cysk.z - 620, [
      { lx: -16, lz: 0, r: 8.5, h: 12.0 },
      { lx:  16, lz: 0, r: 8.5, h: 12.0 }
    ], 0);
  }

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // =========================================================================
  // COMMIT 1: CORRUGATED DISTRIBUTION WAREHOUSES (1 InstancedMesh Draw Call!)
  // =========================================================================
  if (whInstances.length > 0) {
    const whPbr = createWarehousePbrTextures();
    const whGeo = boxUnit.clone();
    // Scale wall horizontal UVs so loading docks tile proportionally across wide 120 m facades!
    const uvAttr = whGeo.attributes.uv;
    const normAttr = whGeo.attributes.normal;
    for (let i = 0; i < uvAttr.count; i++) {
      if (Math.abs(normAttr.getY(i)) < 0.5) {
        uvAttr.setX(i, uvAttr.getX(i) * 3.0);
      }
    }
    const whMat = new THREE.MeshStandardMaterial({
      map: whPbr.map,
      bumpMap: whPbr.bumpMap,
      bumpScale: 0.022,
      roughnessMap: whPbr.roughnessMap,
      roughness: 1.0,
      metalness: 0.24,
      envMapIntensity: 1.15
    });
    whMat.onBeforeCompile = (shader) => {
      shader.uniforms.uRoofMap = { value: roofTex };
      shader.uniforms.uHasRoofMap = { value: roofTex ? 1.0 : 0.0 };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vWhRoof;\nvarying float vWhWallH;\nvarying vec2 vWhRoofUv;')
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
          vWhRoof = step(0.5, normal.y);
          vWhWallH = uv.y;
          // Use Q1 (pale TPO commercial membrane + skylights + HVAC) for distribution warehouses!
          vWhRoofUv = vec2(0.515 + fract(uv.x / 3.0) * 0.47, 0.515 + uv.y * 0.47);`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uRoofMap;\nuniform float uHasRoofMap;\nvarying float vWhRoof;\nvarying float vWhWallH;\nvarying vec2 vWhRoofUv;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          if (vWhRoof > 0.5) {
            if (uHasRoofMap > 0.5) {
              diffuseColor.rgb = texture2D(uRoofMap, vWhRoofUv).rgb;
            } else {
              diffuseColor.rgb = vec3(0.32, 0.34, 0.37);
            }
          } else {
            float wStreetAo = mix(0.60, 1.0, smoothstep(0.0, 0.32, vWhWallH));
            diffuseColor.rgb *= wStreetAo;
          }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          if (vWhRoof > 0.5) roughnessFactor = 0.88;`
        );
    };

    const whMesh = new THREE.InstancedMesh(whGeo, whMat, whInstances.length);
    whMesh.frustumCulled = false;
    whMesh.castShadow = false;
    whMesh.receiveShadow = true;
    for (let i = 0; i < whInstances.length; i++) {
      const it = whInstances[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.rotY, 0);
      dummy.scale.set(it.w, it.h, it.d);
      dummy.updateMatrix();
      whMesh.setMatrixAt(i, dummy.matrix);
      whMesh.setColorAt(i, col.setHex(it.tint));
    }
    whMesh.instanceMatrix.needsUpdate = true;
    if (whMesh.instanceColor) whMesh.instanceColor.needsUpdate = true;
    whMesh.matrixAutoUpdate = false;
    whMesh.updateMatrix();
    worldRoot.add(whMesh);
  }

  // =========================================================================
  // COMMIT 2: ISO CARGO CONTAINERS & 53-FT SEMI-TRAILERS (1 InstancedMesh Draw Call!)
  // =========================================================================
  if (boxInstances.length > 0) {
    const contPbr = createContainerPbrTextures();
    const contMat = new THREE.MeshStandardMaterial({
      map: contPbr.map,
      bumpMap: contPbr.bumpMap,
      bumpScale: 0.018,
      roughness: 0.62,
      metalness: 0.34,
      envMapIntensity: 1.05
    });
    const contMesh = new THREE.InstancedMesh(boxUnit.clone(), contMat, boxInstances.length);
    contMesh.frustumCulled = false;
    contMesh.castShadow = false;
    contMesh.receiveShadow = false;
    for (let i = 0; i < boxInstances.length; i++) {
      const it = boxInstances[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.rotY, 0);
      dummy.scale.set(it.w, it.h, it.d);
      dummy.updateMatrix();
      contMesh.setMatrixAt(i, dummy.matrix);
      contMesh.setColorAt(i, col.setHex(it.tint));
    }
    contMesh.instanceMatrix.needsUpdate = true;
    if (contMesh.instanceColor) contMesh.instanceColor.needsUpdate = true;
    contMesh.matrixAutoUpdate = false;
    contMesh.updateMatrix();
    worldRoot.add(contMesh);
  }

  // =========================================================================
  // COMMIT 3: CYLINDRICAL BULK JET-A1 FUEL TANKS (1 InstancedMesh Draw Call!)
  // =========================================================================
  if (tankInstances.length > 0) {
    const tankTex = createFuelTankTexture();
    const tankGeo = new THREE.CylinderGeometry(1.0, 1.0, 1.0, 20);
    tankGeo.translate(0, 0.5, 0);
    const tankMat = new THREE.MeshStandardMaterial({
      map: tankTex,
      roughness: 0.44,
      metalness: 0.38,
      envMapIntensity: 1.25
    });
    const tankMesh = new THREE.InstancedMesh(tankGeo, tankMat, tankInstances.length);
    tankMesh.frustumCulled = false;
    tankMesh.castShadow = false;
    tankMesh.receiveShadow = true;
    for (let i = 0; i < tankInstances.length; i++) {
      const it = tankInstances[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, hash2(it.x, it.z) * Math.PI * 2, 0);
      dummy.scale.set(it.r, it.h, it.r);
      dummy.updateMatrix();
      tankMesh.setMatrixAt(i, dummy.matrix);
      tankMesh.setColorAt(i, col.setHex(it.tint));
    }
    tankMesh.instanceMatrix.needsUpdate = true;
    if (tankMesh.instanceColor) tankMesh.instanceColor.needsUpdate = true;
    tankMesh.matrixAutoUpdate = false;
    tankMesh.updateMatrix();
    worldRoot.add(tankMesh);
  }

  boxUnit.dispose();
  return {
    warehouseCount: whInstances.length,
    containerCount: boxInstances.length,
    fuelTankCount: tankInstances.length
  };
}
