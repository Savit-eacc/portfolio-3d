import * as THREE from 'three';
import { WATER_LEVEL } from '../core/config.js';

function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Shared 1024x1024 Procedural Commercial Architecture PBR Atlas (2x2 Grid, generated ONCE at boot!)
 *   Q0 (0,0): Corporate Glass & Travertine Office Park / Airport Hotel (ribbon glazing + lit ground lobby)
 *   Q1 (1,0): Retail Shopping Plaza & Big-Box Commercial Center (storefront glazing + muted architectural fascia)
 *   Q2 (0,1): Multi-Level Precast Concrete Parking Garage (open horizontal spandrel decks + lit stairwell glow)
 *   Q3 (1,1): Mixed-Use Commercial / Retail-Podium Mid-Rise (ground retail arcade + upper dark brick/glass offices)
 */
function createCommercialFacadeAtlas() {
  if (typeof document === 'undefined') {
    return { map: null, bumpMap: null, roughnessMap: null, emissiveMap: null };
  }
  const S = 1024;
  const Q = 512;
  const mk = () => { const c = document.createElement('canvas'); c.width = S; c.height = S; return c; };
  const cAlb = mk(), ctx = cAlb.getContext('2d');
  const cBmp = mk(), bCtx = cBmp.getContext('2d');
  const cRgh = mk(), rCtx = cRgh.getContext('2d');
  const cEmi = mk(), eCtx = cEmi.getContext('2d');

  ctx.fillStyle = '#3c434d'; ctx.fillRect(0, 0, S, S);
  bCtx.fillStyle = '#909090'; bCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#c4c4c4'; rCtx.fillRect(0, 0, S, S);
  eCtx.fillStyle = '#000000'; eCtx.fillRect(0, 0, S, S);

  const warmLits = ['#f2d9ad', '#e8c792', '#d7e3f2', '#eddcc0'];

  // =========================================================================
  // Q0 (0, 0): Corporate Glass & Architectural Precast Office Park / Hotel
  // =========================================================================
  {
    const ox = 0, oy = 0;
    ctx.fillStyle = '#a8aeb5'; ctx.fillRect(ox, oy, Q, Q);
    rCtx.fillStyle = '#c8c8c8'; rCtx.fillRect(ox, oy, Q, Q);
    bCtx.fillStyle = '#b4b4b4'; bCtx.fillRect(ox, oy, Q, Q);

    const floors = 8;
    const fH = Q / floors;
    for (let f = 0; f < floors; f++) {
      const y = oy + f * fH;
      const isLobby = f === floors - 1;
      // Precast concrete spandrel band
      ctx.fillStyle = f % 2 === 0 ? '#aeb4bc' : '#a4aab3';
      ctx.fillRect(ox, y, Q, Math.round(fH * (isLobby ? 0.16 : 0.34)));
      ctx.fillStyle = 'rgba(20, 24, 30, 0.25)';
      ctx.fillRect(ox, y + Math.round(fH * (isLobby ? 0.16 : 0.34)) - 2, Q, 2);

      const gY = y + Math.round(fH * (isLobby ? 0.16 : 0.34));
      const gH = Math.round(fH * (isLobby ? 0.84 : 0.66));
      const bays = 10;
      const bW = Q / bays;
      for (let b = 0; b < bays; b++) {
        const x = ox + b * bW;
        const g = ctx.createLinearGradient(0, gY, 0, gY + gH);
        g.addColorStop(0.0, '#1e2c3a');
        g.addColorStop(0.6, '#141e29');
        g.addColorStop(1.0, '#0f1720');
        ctx.fillStyle = g;
        ctx.fillRect(x + 2, gY, bW - 4, gH - 1);
        rCtx.fillStyle = '#202020';
        rCtx.fillRect(x + 2, gY, bW - 4, gH - 1);
        bCtx.fillStyle = '#484848';
        bCtx.fillRect(x + 2, gY, bW - 4, gH - 1);

        const rnd = hash2(b * 7.3 + 2.1, f * 11.1 + 4.9);
        if (isLobby || rnd > 0.64) {
          eCtx.save();
          eCtx.globalAlpha = isLobby ? 0.72 : (0.45 + rnd * 0.35);
          eCtx.fillStyle = warmLits[Math.floor(hash2(b, f * 3.1) * warmLits.length)];
          eCtx.fillRect(x + 4, gY + 2, bW - 8, gH - 4);
          eCtx.restore();
        }
      }
    }
    // Vertical architectural pilasters
    ctx.fillStyle = '#8b929c';
    bCtx.fillStyle = '#dcdcdc';
    for (let b = 0; b <= 10; b += 2) {
      ctx.fillRect(ox + Math.round((b * Q) / 10) - 3, oy, 6, Q);
      bCtx.fillRect(ox + Math.round((b * Q) / 10) - 3, oy, 6, Q);
    }
  }

  // =========================================================================
  // Q1 (512, 0): Retail Shopping Plaza & Big-Box Commercial Strip Center
  // =========================================================================
  {
    const ox = Q, oy = 0;
    // Weathered architectural stucco / precast commercial facade
    ctx.fillStyle = '#bfb9ae'; ctx.fillRect(ox, oy, Q, Q);
    rCtx.fillStyle = '#dcdcdc'; rCtx.fillRect(ox, oy, Q, Q);
    bCtx.fillStyle = '#a8a8a8'; bCtx.fillRect(ox, oy, Q, Q);

    // Upper parapet coping + architectural signage fascia band (muted retail unit headers)
    ctx.fillStyle = '#474f59'; ctx.fillRect(ox, oy, Q, 36);
    const tenantBanners = ['#283848', '#4f2c2b', '#274238', '#3a3642', '#4a3d2b'];
    const stores = 5;
    const sw = Q / stores;
    for (let s = 0; s < stores; s++) {
      const sx = ox + s * sw;
      // Individual stepped parapet accent & muted commercial brand sign board
      ctx.fillStyle = tenantBanners[s % tenantBanners.length];
      ctx.fillRect(sx + 6, oy + 46, sw - 12, 76);
      // Subtle illuminated architectural storefront sign strip (muted cream/amber text bars)
      ctx.fillStyle = '#d8dde2';
      ctx.fillRect(sx + 20, oy + 76, sw - 40, 14);
      eCtx.fillStyle = '#e8d7b8';
      eCtx.globalAlpha = 0.58;
      eCtx.fillRect(sx + 22, oy + 78, sw - 44, 10);
      eCtx.globalAlpha = 1.0;

      // Dark cantilevered walkway awning over retail glass
      ctx.fillStyle = '#242a32';
      ctx.fillRect(sx + 2, oy + 148, sw - 4, 28);
      bCtx.fillStyle = '#e0e0e0';
      bCtx.fillRect(sx + 2, oy + 148, sw - 4, 28);

      // Large illuminated commercial storefront glass display windows
      for (let p = 0; p < 3; p++) {
        const px = sx + 8 + p * ((sw - 16) / 3);
        const pw = (sw - 16) / 3 - 4;
        ctx.fillStyle = '#18232e';
        ctx.fillRect(px, oy + 186, pw, 250);
        rCtx.fillStyle = '#222222';
        rCtx.fillRect(px, oy + 186, pw, 250);
        bCtx.fillStyle = '#424242';
        bCtx.fillRect(px, oy + 186, pw, 250);

        // Warm lit retail interior merchandise glow
        if (hash2(s * 5.1 + p, 2.7) > 0.22) {
          const eg = eCtx.createLinearGradient(0, oy + 186, 0, oy + 436);
          eg.addColorStop(0.0, '#f0dbb4');
          eg.addColorStop(0.65, '#9e8868');
          eg.addColorStop(1.0, '#362e24');
          eCtx.fillStyle = eg;
          eCtx.fillRect(px + 2, oy + 190, pw - 4, 240);
        }
      }
      // Concrete masonry kneewall & brick piers between stores
      ctx.fillStyle = '#8b847a';
      ctx.fillRect(sx, oy + 436, sw, Q - 436);
      ctx.fillRect(sx, oy + 176, 6, Q - 176);
    }
  }

  // =========================================================================
  // Q2 (0, 512): Multi-Level Precast Concrete Parking Structure
  // =========================================================================
  {
    const ox = 0, oy = Q;
    ctx.fillStyle = '#9aa0a6'; ctx.fillRect(ox, oy, Q, Q);
    rCtx.fillStyle = '#e2e2e2'; rCtx.fillRect(ox, oy, Q, Q);
    bCtx.fillStyle = '#bcbcbc'; bCtx.fillRect(ox, oy, Q, Q);

    const decks = 6;
    const dH = Q / decks;
    for (let d = 0; d < decks; d++) {
      const y = oy + d * dH;
      // Precast concrete safety parapet wall (lower 48% of deck)
      ctx.fillStyle = d % 2 === 0 ? '#a2a8ae' : '#989ea5';
      ctx.fillRect(ox, y + Math.round(dH * 0.52), Q, Math.round(dH * 0.48));
      // Open shadowed parking deck void (upper 52% of deck)
      ctx.fillStyle = '#181c22';
      ctx.fillRect(ox, y, Q, Math.round(dH * 0.52));
      bCtx.fillStyle = '#242424';
      bCtx.fillRect(ox, y, Q, Math.round(dH * 0.52));
      // Subtle interior deck fluorescent strip fixtures along ceiling of each open tier
      for (let lx = 26; lx < Q - 20; lx += 64) {
        eCtx.fillStyle = '#dce6f2';
        eCtx.globalAlpha = 0.62;
        eCtx.fillRect(ox + lx, y + 6, 26, 6);
        eCtx.globalAlpha = 1.0;
      }
    }
    // Vertical structural precast concrete columns + glazed stair core at right edge
    ctx.fillStyle = '#8d939a';
    bCtx.fillStyle = '#e0e0e0';
    for (let c = 0; c <= 8; c++) {
      ctx.fillRect(ox + Math.round((c * Q) / 8) - 5, oy, 10, Q);
      bCtx.fillRect(ox + Math.round((c * Q) / 8) - 5, oy, 10, Q);
    }
    // Corner stair tower vertical glass strip
    ctx.fillStyle = '#22303e';
    ctx.fillRect(ox + Q - 52, oy + 16, 36, Q - 28);
    eCtx.fillStyle = '#edd8b0';
    eCtx.globalAlpha = 0.58;
    eCtx.fillRect(ox + Q - 48, oy + 20, 28, Q - 36);
    eCtx.globalAlpha = 1.0;
  }

  // =========================================================================
  // Q3 (512, 512): Mixed-Use Urban Commercial / Retail Podium Mid-Rise
  // =========================================================================
  {
    const ox = Q, oy = Q;
    ctx.fillStyle = '#5c5550'; ctx.fillRect(ox, oy, Q, Q);
    rCtx.fillStyle = '#d4d4d4'; rCtx.fillRect(ox, oy, Q, Q);
    bCtx.fillStyle = '#aeaeae'; bCtx.fillRect(ox, oy, Q, Q);

    // Upper 7 commercial/apartment floors (dark charcoal-brick & wide modern balconies/windows)
    const upperH = Math.round(Q * 0.78);
    const floors = 7, cols = 8;
    const fH = upperH / floors, cW = Q / cols;
    for (let f = 0; f < floors; f++) {
      const y = oy + f * fH;
      ctx.fillStyle = '#7c7670';
      ctx.fillRect(ox, y + fH - 5, Q, 5);
      for (let c = 0; c < cols; c++) {
        const x = ox + c * cW;
        ctx.fillStyle = '#18212b';
        ctx.fillRect(x + 8, y + 8, cW - 16, fH - 16);
        rCtx.fillStyle = '#242424';
        rCtx.fillRect(x + 8, y + 8, cW - 16, fH - 16);
        bCtx.fillStyle = '#404040';
        bCtx.fillRect(x + 8, y + 8, cW - 16, fH - 16);
        const rnd = hash2(c * 6.7 + 3.1, f * 9.3 + 5.7);
        if (rnd > 0.68) {
          eCtx.save();
          eCtx.globalAlpha = 0.52 + rnd * 0.35;
          eCtx.fillStyle = warmLits[Math.floor(rnd * warmLits.length)];
          eCtx.fillRect(x + 10, y + 10, cW - 20, fH - 20);
          eCtx.restore();
        }
      }
    }
    // Ground-floor double-height lit commercial arcade / cafés / offices (bottom 22%)
    const podY = oy + upperH;
    const podH = Q - upperH;
    ctx.fillStyle = '#2c323b';
    ctx.fillRect(ox, podY, Q, podH);
    for (let c = 0; c < 6; c++) {
      const px = ox + c * (Q / 6) + 7;
      const pw = (Q / 6) - 14;
      ctx.fillStyle = '#1c2630';
      ctx.fillRect(px, podY + 14, pw, podH - 20);
      rCtx.fillStyle = '#1e1e1e';
      rCtx.fillRect(px, podY + 14, pw, podH - 20);
      eCtx.fillStyle = '#f0d6a4';
      eCtx.globalAlpha = 0.68;
      eCtx.fillRect(px + 2, podY + 18, pw - 4, podH - 26);
      eCtx.globalAlpha = 1.0;
    }
  }

  const setup = (c, isColor) => {
    const t = new THREE.CanvasTexture(c);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 8;
    return t;
  };
  return {
    map: setup(cAlb, true),
    bumpMap: setup(cBmp, false),
    roughnessMap: setup(cRgh, false),
    emissiveMap: setup(cEmi, true)
  };
}

/**
 * Build Dense Commercial Plazas, Shopping Malls, Corporate Office Parks, Airport Hotels,
 * Multi-Level Parking Structures & High-Voltage Transmission Infrastructure (ONLY 1 extra draw call!)
 * All parking lots, concrete plinths, HVAC units, and steel lattice pylons merge into `worldPropGeos`!
 */
export function buildUrbanCommercialInfra({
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

  const commItems = []; // { x, y, z, w, h, d, rotY, style, vScale, tint }

  const safeCheck = (x, z, rPad = 24, apMargin = 95, minH = 8.0) => {
    let maxH = Infinity;
    if (getMaxBuildingHeightAt) {
      maxH = getMaxBuildingHeightAt(x, z, apMargin);
      if (maxH < minH) return null;
      if (rPad > 15) {
        maxH = Math.min(
          maxH,
          getMaxBuildingHeightAt(x + rPad, z, apMargin - 20),
          getMaxBuildingHeightAt(x - rPad, z, apMargin - 20),
          getMaxBuildingHeightAt(x, z + rPad, apMargin - 20),
          getMaxBuildingHeightAt(x, z - rPad, apMargin - 20)
        );
        if (maxH < minH) return null;
      }
    } else {
      if (!isClearOfAirports(x, z, apMargin, true)) return null;
      if (rPad > 15) {
        if (!isClearOfAirports(x + rPad, z, apMargin - 20, true)) return null;
        if (!isClearOfAirports(x - rPad, z, apMargin - 20, true)) return null;
        if (!isClearOfAirports(x, z + rPad, apMargin - 20, true)) return null;
        if (!isClearOfAirports(x, z - rPad, apMargin - 20, true)) return null;
      }
    }
    if (isNearRoadSegment && isNearRoadSegment(x, z)) return null;
    const h = sampleG(x, z);
    if (h <= WATER_LEVEL + 4.2 || h > 155) return null;
    return { gh: h, maxH };
  };

  // Helper: Add a commercial shopping center / retail mall with paved parking lot & yard lighting!
  const addRetailPlaza = (cx, cz, w, d, h, rotY = 0) => {
    const chk = safeCheck(cx, cz, Math.max(w, d) * 0.45, 95, 7.5);
    if (!chk) return false;
    const gh = chk.gh;
    const effH = Math.min(h, chk.maxH);
    const cos = Math.cos(rotY), sin = Math.sin(rotY);
    const toW = (lx, lz) => [cx + lx * cos + lz * sin, cz - lx * sin + lz * cos];

    // Asphalt customer parking lot & perimeter curbs baked into worldPropGeos (0 extra calls!)
    worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x3b414a, cx, gh - 2.6, cz, w + 48, 3.05, d + 54, 0, rotY, 0));

    // Main commercial shopping strip / big-box anchor building (Q1 = retail plaza)
    const [bx, bz] = toW(0, -14);
    commItems.push({ x: bx, y: gh - 2.0, z: bz, w, h: effH, d, rotY, style: 1.0, vScale: 1.0, tint: 0xd6d1c8 });
    buildingColliders.push({ x: bx, z: bz, r: Math.hypot(w, d) * 0.5, topY: gh + effH });

    // Rooftop HVAC chillers & stepped parapet sign tower
    worldPropGeos.push(
      bakeColoredWorldGeo(boxUnit, 0x48505a, bx, gh - 2.0 + effH, bz, w * 0.24, 2.8, d * 0.18, 0, rotY, 0),
      bakeColoredWorldGeo(boxUnit, 0x737b85, bx - w * 0.22 * cos, gh - 2.0 + effH, bz + w * 0.22 * sin, 5.5, 1.8, 4.2, 0, rotY, 0),
      bakeColoredWorldGeo(boxUnit, 0x737b85, bx + w * 0.22 * cos, gh - 2.0 + effH, bz - w * 0.22 * sin, 5.5, 1.8, 4.2, 0, rotY, 0)
    );

    // Outparcel commercial pad (café / bank / showroom) at front corner of parking lot
    if (w >= 64) {
      const [ox, oz] = toW(w * 0.34, d * 0.5 + 10);
      if (safeCheck(ox, oz, 12, 85, 7.5)) {
        commItems.push({ x: ox, y: gh - 2.0, z: oz, w: 22, h: 7.5, d: 16, rotY, style: 1.0, vScale: 1.0, tint: 0xcbc7bf });
      }
    }

    // Subtle parked car rows in parking lot (muted realistic colors baked into worldPropGeos!)
    const carPalette = [0x6e7680, 0x3b424c, 0xa8aeb6, 0x5c4743, 0x445260];
    const numRows = Math.min(3, Math.floor(w / 26));
    for (let r = 0; r < numRows; r++) {
      const rx = -w * 0.34 + r * 26;
      for (let c = 0; c < 4; c++) {
        if (hash2(cx + r * 7 + c, cz) < 0.32) continue;
        const [px, pz] = toW(rx + c * 4.4, d * 0.5 + 4 + (r % 2) * 9);
        worldPropGeos.push(bakeColoredWorldGeo(boxUnit, carPalette[(r * 4 + c) % carPalette.length], px, gh + 0.45, pz, 2.0, 1.45, 4.3, 0, rotY, 0));
      }
    }

    // Parking lot floodlight masts + warm sodium glow halos
    [[-w * 0.35, d * 0.5 + 14], [w * 0.35, d * 0.5 + 14]].forEach(([lx, lz]) => {
      const [px, pz] = toW(lx, lz);
      worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x697380, px, gh, pz, 0.42, 13.5, 0.42, 0, rotY, 0));
      lampPos.push(px, gh + 13.8, pz);
      lampCol.push(1.0, 0.90, 0.72);
    });
    return true;
  };

  // Helper: Add a Corporate Office Park / Airport Hotel Cluster + Multi-Level Parking Garage!
  const addOfficePark = (cx, cz, rotY = 0, tallScale = 1.0) => {
    const chk = safeCheck(cx, cz, 52, 100, 12.0);
    if (!chk) return false;
    const gh = chk.gh;
    const cos = Math.cos(rotY), sin = Math.sin(rotY);
    const toW = (lx, lz) => [cx + lx * cos + lz * sin, cz - lx * sin + lz * cos];

    // Large paved corporate campus plaza slab
    worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x444b54, cx, gh - 2.6, cz, 136, 3.05, 118, 0, rotY, 0));

    // Twin corporate glass & precast office buildings (Q0)
    const [b1x, b1z] = toW(-28, -16);
    const [b2x, b2z] = toW( 28, -20);
    const h1 = Math.min(chk.maxH, Math.round((24 + hash2(cx * 0.05, cz * 0.07) * 20) * tallScale));
    const h2 = Math.min(chk.maxH, Math.round((18 + hash2(cz * 0.05, cx * 0.07) * 18) * tallScale));
    commItems.push(
      { x: b1x, y: gh - 2.0, z: b1z, w: 42, h: h1, d: 28, rotY, style: 0.0, vScale: Math.min(1.0, h1 / 36), tint: 0xcfd6de },
      { x: b2x, y: gh - 2.0, z: b2z, w: 38, h: h2, d: 26, rotY, style: 0.0, vScale: Math.min(1.0, h2 / 36), tint: 0xc4ccd4 }
    );
    buildingColliders.push(
      { x: b1x, z: b1z, r: 28, topY: gh + h1 },
      { x: b2x, z: b2z, r: 26, topY: gh + h2 }
    );
    worldPropGeos.push(
      bakeColoredWorldGeo(boxUnit, 0x3b424c, b1x, gh - 2.0 + h1, b1z, 42.6, 1.3, 28.6, 0, rotY, 0),
      bakeColoredWorldGeo(boxUnit, 0x323943, b1x, gh - 2.0 + h1 + 1.2, b1z, 18, 3.8, 12, 0, rotY, 0),
      bakeColoredWorldGeo(boxUnit, 0x3b424c, b2x, gh - 2.0 + h2, b2z, 38.6, 1.3, 26.6, 0, rotY, 0)
    );

    // Multi-level precast concrete parking garage (Q2) flanking the office campus!
    const [pgX, pgZ] = toW(-6, 30);
    const pgChk = safeCheck(pgX, pgZ, 24, 90, 10.0);
    if (pgChk) {
      const pgH = Math.min(16.5, pgChk.maxH);
      commItems.push({ x: pgX, y: gh - 2.0, z: pgZ, w: 54, h: pgH, d: 26, rotY, style: 2.0, vScale: Math.min(0.92, pgH / 18), tint: 0xc2c7cc });
      buildingColliders.push({ x: pgX, z: pgZ, r: 30, topY: gh + pgH });
    }

    // Perimeter campus lighting
    [[-56, -46], [56, -46], [-56, 46], [56, 46]].forEach(([lx, lz]) => {
      const [px, pz] = toW(lx, lz);
      lampPos.push(px, gh + 11.5, pz);
      lampCol.push(1.0, 0.90, 0.72);
    });
    return true;
  };

  // =========================================================================
  // 1. COMMERCIAL RETAIL PLAZAS, SHOPPING CENTERS & CORPORATE OFFICE PARKS
  //    Distributed densely along Autoroute 50, A-15, A-132, A-40, A-13,
  //    Mirabel East/West Commercial Zones, Saint-Laurent, Laval & South Shore!
  // =========================================================================
  const officeParkCoords = [
    // Mirabel East Airport Business Park & Hotels (directly along CYMX Expressway & east commercial frontage!)
    [1040, 2120, 0, 0.95], [1040, 2680, 0, 1.05], [1040, 3260, 0, 1.00], [1040, 3840, 0, 1.05], [1040, 4420, 0, 0.95],
    [1380, 2380, 0, 1.05], [1640, 2640, 0, 1.15], [1420, 3180, 0, 1.0],
    [1720, 3520, 0, 1.20], [1460, 4220, 0, 0.95], [1860, 4440, 0, 1.10],
    [2240, 2940, 0, 1.15], [2280, 3680, 0, 1.05], [2180, 4260, 0, 0.95],
    // South of Autoroute 50 Commercial Tech Parks (flanking right outside RWY 36R ICAO approach splay!)
    [820,  5560, 0, 0.85], [1220, 5620, 0, 0.95], [1620, 5740, 0, 1.05], [2060, 5680, 0, 1.00],
    [-960, 5580, 0, 0.85], [-1180, 5640, 0, 0.95], [-1640, 5760, 0, 1.10], [-2120, 5680, 0, 1.00],
    // Laval / West Mirabel Commercial Corridor (directly west of CYMX & along A-15 / A-13!)
    [-1120, 2240, 0, 0.95], [-1120, 2920, 0, 1.00], [-1120, 3620, 0, 0.95], [-1120, 4340, 0, 0.90],
    [-1980, 2180, 0, 1.15], [-2340, 2560, 0, 1.25], [-1960, 3120, 0, 1.10],
    [-2420, 3480, 0, 1.20], [-2040, 4120, 0, 1.05], [-2680, 4240, 0, 1.00],
    [-2120, 1260, 0, 1.20], [-1860, 620, 0, 1.15], [-2320, 240, 0, 1.10],
    // Saint-Laurent / Midtown Corporate Park (south of Downtown Montreal along A-15 & A-40!)
    [-1860, -2140, 0, 1.35], [-2240, -2480, 0, 1.25], [-1420, -2520, 0, 1.40],
    [-1920, -2960, 0, 1.35], [-2560, -2880, 0, 1.15], [-860, -2920, 0, 1.25],
    // Longueuil / South Shore Commercial Hubs (Champlain Bridge East Landing & A-132!)
    [4420, -1120, 0, 1.25], [4680, -1740, 0, 1.30], [4360, -2180, 0, 1.20],
    [4520, -480, 0, 1.15], [4460, 380, 0, 1.10], [4520, 1240, 0, 1.05],
    [3540, 2940, 0, 1.05], [3220, 3620, 0, 1.00],
    // West Island / Airbus CYEX Adjacent Commercial Park
    [-4120, 1340, 0, 1.10], [-3680, 1620, 0, 1.05], [-4380, 2980, 0, 1.00]
  ];
  officeParkCoords.forEach(([x, z, ry, sc]) => addOfficePark(x, z, ry, sc));

  const retailPlazaCoords = [
    // Mirabel East & Brossard Commercial Shopping Plazas (extending right up to CYMX Expressway!)
    [1020, 2400, 82, 32, 9.2, 0], [1020, 3560, 86, 32, 9.5, 0], [1020, 4680, 84, 32, 9.2, 0],
    [1360, 2760, 86, 32, 9.5, 0], [1840, 2960, 96, 36, 10.0, 0], [1420, 3820, 88, 34, 9.5, 0],
    [1940, 3960, 92, 34, 10.0, 0], [2480, 3360, 84, 32, 9.2, 0], [2620, 4120, 90, 34, 9.5, 0],
    [820,  5320, 84, 30, 9.0, 0], [1420, 5380, 94, 32, 9.5, 0], [1880, 5360, 86, 32, 9.2, 0], [2340, 5260, 88, 34, 9.5, 0],
    // Laval / West Mirabel & A-15 Retail Strips
    [-1120, 2580, 86, 32, 9.2, 0], [-1120, 3960, 88, 32, 9.5, 0], [-960, 5320, 84, 30, 9.0, 0],
    [-1920, 2680, 92, 34, 9.5, 0], [-2380, 3040, 88, 32, 9.5, 0], [-1940, 3680, 94, 34, 10.0, 0],
    [-2540, 3880, 86, 32, 9.2, 0], [-1860, 4640, 90, 32, 9.5, 0], [-2340, 4720, 86, 32, 9.0, 0],
    [-1360, 5360, 88, 32, 9.2, 0], [-1880, 5420, 96, 34, 9.8, 0], [-2420, 5480, 86, 32, 9.2, 0],
    // Saint-Laurent / Midtown & A-40 Big-Box Commercial Strips
    [-2180, -1960, 94, 36, 10.5, 0], [-2640, -2380, 88, 34, 9.8, 0], [-1180, -3240, 90, 34, 10.0, 0],
    [-3120, -3640, 96, 36, 10.0, 0], [-2840, -4220, 92, 34, 10.0, 0], [1640, -3960, 88, 34, 9.8, 0],
    // East Montreal & South Shore Shopping Malls
    [3180, -3620, 92, 34, 10.0, 0], [3620, -3980, 88, 32, 9.5, 0],
    [4520, -1420, 96, 38, 10.5, 0], [4560, -820, 88, 34, 9.8, 0],
    [4480, 860, 92, 34, 9.5, 0], [4380, 1740, 88, 34, 9.5, 0],
    [3880, 2580, 90, 32, 9.5, 0], [3480, 4080, 86, 32, 9.2, 0],
    // West Island / CYEX & CYSK Commercial Corridors
    [-3640, 2420, 88, 34, 9.5, 0], [-3920, 3180, 92, 34, 9.5, 0],
    [4860, 3360, 88, 32, 9.5, 0], [5420, 3440, 90, 34, 9.5, 0]
  ];
  retailPlazaCoords.forEach(([x, z, w, d, h, ry]) => addRetailPlaza(x, z, w, d, h, ry));

  // =========================================================================
  // 2. PROCEDURAL COMMERCIAL BOULEVARD INFILL (Mixed-Use Q3 & Mid-Rise Office Q0
  //    lining Autoroute corridors & metropolitan outer rings!)
  // =========================================================================
  const commercialZones = [
    { cx:  1780, cz:  3280, rx: 1120, rz: 1320, count: 185, maxH: 38 }, // Mirabel East / Brossard + Airport Frontage
    { cx: -2280, cz:  3220, rx: 1120, rz: 1320, count: 185, maxH: 40 }, // Laval / West Mirabel
    { cx:  1660, cz:  5860, rx: 1020, rz:  580, count: 105, maxH: 26 }, // A-50 South-East Commercial
    { cx: -1860, cz:  5820, rx: 1020, rz:  580, count: 105, maxH: 26 }, // A-50 South-West Commercial
    { cx: -1960, cz: -2680, rx: 1020, rz:  960, count: 145, maxH: 48 }, // Saint-Laurent / Midtown
    { cx:  4320, cz:   120, rx:  680, rz: 2150, count: 175, maxH: 44 }, // Longueuil / Saint-Hubert South Shore Belt
    { cx: -2140, cz:   520, rx:  880, rz: 1080, count: 135, maxH: 36 }, // Chomedey / A-15 Central Connector
    { cx: -3960, cz:  1720, rx:  680, rz:  860, count:  85, maxH: 30 }  // West Island / Dorval
  ];

  const commTints = [0xe8ecf0, 0xe4dfd6, 0xdfe5ec, 0xece6dc, 0xd8dee6, 0xeae3d9];
  commercialZones.forEach((z, zIdx) => {
    let placed = 0;
    for (let att = 0; att < z.count * 8 && placed < z.count; att++) {
      const rx = (hash2(att * 4.3 + zIdx * 17, placed * 1.9) * 2 - 1) * z.rx;
      const rz = (hash2(placed * 3.1, att * 6.7 + zIdx * 11) * 2 - 1) * z.rz;
      if (Math.hypot(rx / z.rx, rz / z.rz) > 0.96) continue;
      // Snap cleanly to 80 m commercial block grid!
      const bx = z.cx + Math.round(rx / 72) * 72 + (hash2(att, zIdx) - 0.5) * 18;
      const bz = z.cz + Math.round(rz / 72) * 72 + (hash2(zIdx, att) - 0.5) * 18;
      const w = 22 + hash2(bx * 0.09, bz * 0.11) * 26;
      const d = 18 + hash2(bz * 0.08, bx * 0.13) * 22;
      const chk = safeCheck(bx, bz, Math.max(w, d) * 0.5, 95, 7.5);
      if (!chk) continue;
      const gh = chk.gh;

      const styleRoll = hash2(bx * 0.07, bz * 0.07);
      const style = styleRoll < 0.36 ? 3.0 : styleRoll < 0.68 ? 0.0 : styleRoll < 0.86 ? 1.0 : 2.0;
      const rawH = style === 1.0
        ? (8 + hash2(att, 1.3) * 5)
        : style === 2.0
        ? (12 + hash2(att, 2.7) * 7)
        : (13 + Math.pow(hash2(att * 2.9, zIdx + 1), 1.3) * (z.maxH - 13));
      const h = Math.min(rawH, chk.maxH);
      const rotY = Math.floor(hash2(bx, bz) * 4) * (Math.PI / 2);

      commItems.push({
        x: bx, y: gh - 2.0, z: bz, w, h, d, rotY,
        style,
        vScale: style === 1.0 ? 1.0 : Math.min(1.0, Math.max(0.32, h / 38.0)),
        tint: commTints[(placed + zIdx) % commTints.length]
      });
      // Grounded urban asphalt lot pad under every commercial building (0 extra draw calls!)
      worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x3e444d, bx, gh - 2.6, bz, w + 14, 3.05, d + 14, 0, rotY, 0));
      if (h > 22) {
        worldPropGeos.push(bakeColoredWorldGeo(boxUnit, 0x383f48, bx, gh - 2.0 + h, bz, w * 0.45, 2.6, d * 0.45, 0, rotY, 0));
      }
      if (placed % 4 === 0) {
        lampPos.push(bx + w * 0.52, gh + 9.5, bz + d * 0.52);
        lampCol.push(1.0, 0.89, 0.68);
      }
      placed++;
    }
  });

  // =========================================================================
  // 3. HYDRO-QUÉBEC HIGH-VOLTAGE STEEL TRANSMISSION LATTICE CORRIDOR
  //    Runs along the outer east & west power easements (0 extra draw calls, strictly outside approach funnels!)
  // =========================================================================
  const addPowerCorridor = (pts) => {
    for (let i = 0; i < pts.length; i++) {
      const [px, pz] = pts[i];
      const chk = safeCheck(px, pz, 10, 140, 34.0);
      if (!chk) continue;
      const gh = chk.gh;
      const yaw = i < pts.length - 1 ? Math.atan2(pts[i + 1][0] - px, pts[i + 1][1] - pz) : 0;
      const h = 32;
      // Tapered galvanized steel lattice pylon + 2 wide horizontal cross-arms
      worldPropGeos.push(
        bakeColoredWorldGeo(boxUnit, 0x7b8590, px, gh, pz, 4.2, h * 0.45, 4.2, 0, yaw, 0),
        bakeColoredWorldGeo(boxUnit, 0x86909b, px, gh + h * 0.45, pz, 2.4, h * 0.55, 2.4, 0, yaw, 0),
        bakeColoredWorldGeo(boxUnit, 0x929ca6, px, gh + h * 0.72, pz, 14.5, 1.1, 1.2, 0, yaw, 0),
        bakeColoredWorldGeo(boxUnit, 0x929ca6, px, gh + h * 0.90, pz, 11.2, 1.0, 1.1, 0, yaw, 0)
      );
      if (i % 2 === 0 && extraRedBeacons) {
        extraRedBeacons.push([px, gh + h + 0.8, pz, hash2(px, pz)]);
      }
    }
  };
  addPowerCorridor([[2850, 4800], [2950, 4000], [3050, 3200], [3150, 2400], [3250, 1600], [3350, 800]]);
  addPowerCorridor([[-2950, 4800], [-3050, 4000], [-3150, 3200], [-3250, 2400], [-3350, 1600]]);

  // =========================================================================
  // COMMIT ALL COMMERCIAL BUILDINGS IN ONE SINGLE InstancedMesh DRAW CALL!
  // =========================================================================
  let commercialMat = null;
  if (commItems.length > 0) {
    const atlas = createCommercialFacadeAtlas();
    const geo = boxUnit.clone();
    const styles = new Float32Array(commItems.length);
    const vScales = new Float32Array(commItems.length);
    geo.setAttribute('aCommStyle', new THREE.InstancedBufferAttribute(styles, 1));
    geo.setAttribute('aCommVScale', new THREE.InstancedBufferAttribute(vScales, 1));

    commercialMat = new THREE.MeshStandardMaterial({
      map: atlas.map,
      bumpMap: atlas.bumpMap,
      bumpScale: 0.020,
      roughnessMap: atlas.roughnessMap,
      emissive: 0xffffff,
      emissiveMap: atlas.emissiveMap,
      emissiveIntensity: 0.45,
      roughness: 1.0,
      metalness: 0.22,
      envMapIntensity: 1.38
    });
    commercialMat.onBeforeCompile = (shader) => {
      shader.uniforms.uRoofMap = { value: roofTex };
      shader.uniforms.uHasRoofMap = { value: roofTex ? 1.0 : 0.0 };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aCommStyle;\nattribute float aCommVScale;\nvarying float vCommRoof;\nvarying float vCommWallH;\nvarying vec2 vCommRoofUv;')
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
          vCommRoof = step(0.5, normal.y);
          vCommWallH = uv.y;
          float cCol = mod(aCommStyle, 2.0);
          float cRow = floor(aCommStyle * 0.5);
          float sV = clamp(uv.y * aCommVScale, 0.0, 1.0);
          vec2 cUv = vec2(cCol * 0.5 + 0.008 + uv.x * 0.484, (1.0 - cRow * 0.5 - 0.008) - (1.0 - sV) * 0.484);
          // TPO commercial roof (Q1) for retail/office, tar-gravel (Q0) or concrete deck (Q2/Q3) for garages/mixed
          float rIdx = mod(aCommStyle + 1.0, 4.0);
          float rCol = mod(rIdx, 2.0);
          float rRow = floor(rIdx * 0.5);
          vCommRoofUv = vec2(rCol * 0.5 + 0.015 + uv.x * 0.47, (1.0 - rRow * 0.5 - 0.015) - (1.0 - uv.y) * 0.47);
          #ifdef USE_MAP
            vMapUv = cUv;
          #endif
          #ifdef USE_BUMPMAP
            vBumpMapUv = cUv;
          #endif
          #ifdef USE_ROUGHNESSMAP
            vRoughnessMapUv = cUv;
          #endif
          #ifdef USE_EMISSIVEMAP
            vEmissiveMapUv = cUv;
          #endif`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uRoofMap;\nuniform float uHasRoofMap;\nvarying float vCommRoof;\nvarying float vCommWallH;\nvarying vec2 vCommRoofUv;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          if (vCommRoof > 0.5) {
            if (uHasRoofMap > 0.5) {
              diffuseColor.rgb = texture2D(uRoofMap, vCommRoofUv).rgb;
            } else {
              diffuseColor.rgb = vec3(0.32, 0.34, 0.37);
            }
          } else {
            float cStreetAo = mix(0.54, 1.0, smoothstep(0.0, 0.30, vCommWallH));
            diffuseColor.rgb *= cStreetAo;
          }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          if (vCommRoof > 0.5) roughnessFactor = 0.88;`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          if (vCommRoof > 0.5) totalEmissiveRadiance = vec3(0.0);`
        );
    };

    const inst = new THREE.InstancedMesh(geo, commercialMat, commItems.length);
    inst.frustumCulled = false;
    inst.castShadow = false;
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < commItems.length; i++) {
      const it = commItems[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.rotY, 0);
      dummy.scale.set(it.w, it.h, it.d);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, col.setHex(it.tint));
      styles[i] = it.style;
      vScales[i] = it.vScale;
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    geo.attributes.aCommStyle.needsUpdate = true;
    geo.attributes.aCommVScale.needsUpdate = true;
    inst.matrixAutoUpdate = false;
    inst.updateMatrix();
    worldRoot.add(inst);
  }

  boxUnit.dispose();
  return {
    commercialMat,
    commercialCount: commItems.length
  };
}
