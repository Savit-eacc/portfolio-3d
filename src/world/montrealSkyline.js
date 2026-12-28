import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WATER_LEVEL } from '../core/config.js';

function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Shared 1024x1024 Procedural Montreal Architectural Facade PBR Atlas (generated ONCE at startup!)
 * Packs 4 authentic Montreal facade styles into a 2x2 grid (Albedo + Roughness + Metalness + Emissive Window Mask):
 *   Q0 (0,0): Dark blue-grey / charcoal glass curtain wall (1000 DLG, 1250 RL, PVM, downtown modern towers)
 *   Q1 (1,0): Montreal warm grey / buff Saint-Marc limestone & precast concrete office towers
 *   Q2 (0,1): Dark bronze / anodized charcoal modernist towers (Tour de la Bourse, Miesian slabs)
 *   Q3 (1,1): Old Montreal / Quebec muted heritage brick & grey-stone mid-rise blocks
 * Zero bright cyan bands, zero neon-yellow rectangles — sparse irregular 20-32% dusk/night office lighting!
 */
export function createMontrealFacadeAtlas() {
  if (typeof document === 'undefined') {
    return { map: null, roughnessMap: null, metalnessMap: null, emissiveMap: null, bumpMap: null };
  }
  const S = 1024;
  const Q = 512;
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    return c;
  };
  const cAlb = mk(), ctx = cAlb.getContext('2d');
  const cRgh = mk(), rCtx = cRgh.getContext('2d');
  const cMet = mk(), mCtx = cMet.getContext('2d');
  const cEmi = mk(), eCtx = cEmi.getContext('2d');
  const cBmp = mk(), bCtx = cBmp.getContext('2d');

  ctx.fillStyle = '#384656'; ctx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#888888'; rCtx.fillRect(0, 0, S, S);
  mCtx.fillStyle = '#282828'; mCtx.fillRect(0, 0, S, S);
  eCtx.fillStyle = '#000000'; eCtx.fillRect(0, 0, S, S);
  bCtx.fillStyle = '#9c9c9c'; bCtx.fillRect(0, 0, S, S);

  const litPalette = ['#f2d9ad', '#e6c896', '#d2e0f0', '#ece0c6', '#c6d8ec'];

  // Helper to paint subtle stone/glass micro-variation
  const fillNoiseRect = (targetCtx, ox, oy, w, h, baseR, baseG, baseB, amp, seedOffset) => {
    targetCtx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
    targetCtx.fillRect(ox, oy, w, h);
    for (let i = 0; i < 620; i++) {
      const nx = ox + hash2(i * 1.7 + seedOffset, 3.1) * w;
      const ny = oy + hash2(7.3, i * 2.3 + seedOffset) * h;
      const d = Math.round((hash2(i, seedOffset) - 0.5) * amp);
      targetCtx.fillStyle = `rgb(${Math.max(0, Math.min(255, baseR + d))},${Math.max(0, Math.min(255, baseG + d))},${Math.max(0, Math.min(255, baseB + d))})`;
      targetCtx.fillRect(nx, ny, 4, 3);
    }
  };

  // =========================================================================
  // Q0 (0, 0): Crisp Cool Steel-Blue / Slate Modern Glass Curtain Wall
  // Calibrated diffuse albedo & metalness (~0.48 glass / ~0.22 spandrel) so
  // towers stay luminous in midday sunlight while reflecting PMREM sky & sunset!
  // =========================================================================
  {
    const ox = 0, oy = 0;
    ctx.fillStyle = '#4c5b6c'; ctx.fillRect(ox, oy, Q, Q);
    rCtx.fillStyle = '#9c9c9c'; rCtx.fillRect(ox, oy, Q, Q);
    mCtx.fillStyle = '#383838'; mCtx.fillRect(ox, oy, Q, Q);

    const floors = 24, cols = 12;
    const fH = Q / floors, cW = Q / cols;
    for (let f = 0; f < floors; f++) {
      const y = oy + f * fH;
      const isMech = f === 0 || f === 12;
      // Brushed aluminum horizontal floor-slab spandrel band
      ctx.fillStyle = isMech ? '#5c6978' : '#6b7888';
      ctx.fillRect(ox, y, Q, Math.round(fH * 0.30));
      ctx.fillStyle = 'rgba(220, 232, 245, 0.20)';
      ctx.fillRect(ox, y, Q, 1);
      rCtx.fillStyle = '#9c9c9c';
      rCtx.fillRect(ox, y, Q, Math.round(fH * 0.30));
      mCtx.fillStyle = '#383838';
      mCtx.fillRect(ox, y, Q, Math.round(fH * 0.30));

      const floorActive = hash2(f * 3.7, 1.9);
      for (let c = 0; c < cols; c++) {
        const x = ox + c * cW;
        const paneY = y + Math.round(fH * 0.30);
        const paneH = Math.max(4, Math.round(fH * 0.70) - 1);
        const rnd = hash2(c * 7.1 + 1.3, f * 11.7 + 2.9);

        // Crisp cool steel-blue/slate reflective glass pane with vertical sky-reflection gradient
        const shade = Math.round((rnd - 0.5) * 20);
        const g = ctx.createLinearGradient(x, paneY, x, paneY + paneH);
        g.addColorStop(0.0, `rgb(${Math.min(255, 62 + shade)},${Math.min(255, 85 + shade)},${Math.min(255, 108 + shade)})`);
        g.addColorStop(0.55, `rgb(${Math.min(255, 50 + shade)},${Math.min(255, 71 + shade)},${Math.min(255, 92 + shade)})`);
        g.addColorStop(1.0, `rgb(${Math.max(0, 40 + shade)},${Math.max(0, 59 + shade)},${Math.max(0, 78 + shade)})`);
        ctx.fillStyle = g;
        ctx.fillRect(x + 2, paneY, cW - 4, paneH);

        // Smooth glass roughness (~0.13) & calibrated metalness (~0.48) + recessed bump reveal
        rCtx.fillStyle = isMech ? '#707070' : '#222222';
        rCtx.fillRect(x + 2, paneY, cW - 4, paneH);
        mCtx.fillStyle = isMech ? '#484848' : '#7a7a7a';
        mCtx.fillRect(x + 2, paneY, cW - 4, paneH);
        bCtx.fillStyle = '#484848';
        bCtx.fillRect(x + 2, paneY, cW - 4, paneH);

        // Realistic sparse irregular dusk/night office bay illumination (~25% lit, muted warm/cool tones!)
        const bayRun = hash2(Math.floor(c / 2) * 5.3 + f * 2.1, f * 9.7);
        const isLit = !isMech && floorActive > 0.30 && (rnd > 0.72 || (bayRun > 0.75 && rnd > 0.46));
        if (isLit) {
          const colIdx = Math.floor(hash2(c * 4.7, f * 6.1) * litPalette.length);
          const dim = 0.52 + hash2(f, c) * 0.38;
          eCtx.save();
          eCtx.globalAlpha = dim;
          eCtx.fillStyle = litPalette[colIdx];
          eCtx.fillRect(x + 3, paneY + 1, cW - 6, paneH - 2);
          if (hash2(c * 2.1, f * 3.9) > 0.48) {
            eCtx.fillStyle = '#000000';
            eCtx.globalAlpha = 0.45;
            eCtx.fillRect(x + 3, paneY + 1, cW - 6, Math.round(paneH * 0.42));
          }
          eCtx.restore();
        }
      }
    }
    // Distinct recessed dark vertical mullions + subtle architectural rain-streak weathering
    ctx.fillStyle = '#1f2833';
    bCtx.fillStyle = '#d4d4d4';
    for (let c = 0; c <= cols; c++) {
      ctx.fillRect(ox + Math.round(c * cW) - 1, oy, 2, Q);
      bCtx.fillRect(ox + Math.round(c * cW) - 1, oy, 2, Q);
    }
    for (let s = 0; s < 16; s++) {
      const sx = ox + hash2(s * 5.7, 1.3) * Q;
      const wg = ctx.createLinearGradient(0, oy, 0, oy + Q);
      wg.addColorStop(0.0, 'rgba(18, 24, 32, 0.12)');
      wg.addColorStop(0.45, 'rgba(18, 24, 32, 0.03)');
      wg.addColorStop(1.0, 'rgba(18, 24, 32, 0.13)');
      ctx.fillStyle = wg;
      ctx.fillRect(sx, oy, 6 + (s % 4) * 3, Q);
    }
  }

  // =========================================================================
  // Q1 (512, 0): Montreal Pale Saint-Marc Limestone & Concrete Office Tower
  // =========================================================================
  {
    const ox = Q, oy = 0;
    fillNoiseRect(ctx, ox, oy, Q, Q, 198, 193, 184, 22, 11.4);
    rCtx.fillStyle = '#d0d0d0'; rCtx.fillRect(ox, oy, Q, Q); // Matte natural limestone ~0.82
    mCtx.fillStyle = '#141414'; mCtx.fillRect(ox, oy, Q, Q); // Non-metallic stone
    bCtx.fillStyle = '#b4b4b4'; bCtx.fillRect(ox, oy, Q, Q);

    const floors = 20, cols = 10;
    const fH = Q / floors, cW = Q / cols;
    for (let f = 0; f < floors; f++) {
      const y = oy + f * fH;
      // Crisp stone cornice shadow & sunlit highlight lines
      ctx.fillStyle = 'rgba(42, 38, 34, 0.28)';
      ctx.fillRect(ox, y + fH - 3, Q, 2);
      ctx.fillStyle = 'rgba(245, 240, 232, 0.36)';
      ctx.fillRect(ox, y, Q, 2);

      const floorActive = hash2(f * 5.1, 4.3);
      for (let c = 0; c < cols; c++) {
        const x = ox + c * cW;
        const winX = x + Math.round(cW * 0.16);
        const winW = Math.round(cW * 0.68);
        const winY = y + Math.round(fH * 0.22);
        const winH = Math.round(fH * 0.56);

        // Recessed dark blue-slate ribbon window reveal
        ctx.fillStyle = '#1f2c3a';
        ctx.fillRect(winX, winY, winW, winH);
        ctx.fillStyle = 'rgba(130, 165, 196, 0.16)';
        ctx.fillRect(winX + 1, winY + 1, winW - 2, Math.round(winH * 0.38));
        ctx.fillStyle = '#d8d3c9';
        ctx.fillRect(winX - 1, winY + winH, winW + 2, 2); // Pale stone sill

        rCtx.fillStyle = '#242424';
        rCtx.fillRect(winX, winY, winW, winH);
        mCtx.fillStyle = '#686868';
        mCtx.fillRect(winX, winY, winW, winH);
        bCtx.fillStyle = '#383838';
        bCtx.fillRect(winX, winY, winW, winH);

        const rnd = hash2(c * 8.3 + 5.1, f * 13.1 + 1.7);
        if (floorActive > 0.34 && rnd > 0.74) {
          const colIdx = Math.floor(hash2(c * 3.1, f * 7.9) * litPalette.length);
          eCtx.save();
          eCtx.globalAlpha = 0.48 + hash2(c, f) * 0.36;
          eCtx.fillStyle = litPalette[colIdx];
          eCtx.fillRect(winX + 2, winY + 2, winW - 4, winH - 3);
          eCtx.restore();
        }
      }
    }
    // Crisp stone vertical pilasters + subtle weathering streaks
    ctx.fillStyle = '#d8d3c9';
    bCtx.fillStyle = '#dcdcdc';
    for (let c = 0; c <= cols; c += 2) {
      ctx.fillRect(ox + Math.round(c * cW) - 2, oy, 4, Q);
      bCtx.fillRect(ox + Math.round(c * cW) - 2, oy, 4, Q);
    }
    for (let s = 0; s < 20; s++) {
      const sx = ox + hash2(s * 9.1, 3.7) * Q;
      const sy = oy + hash2(2.3, s * 4.9) * Q * 0.6;
      const sg = ctx.createLinearGradient(0, sy, 0, sy + 85);
      sg.addColorStop(0.0, 'rgba(56, 52, 46, 0.14)');
      sg.addColorStop(1.0, 'rgba(56, 52, 46, 0.0)');
      ctx.fillStyle = sg;
      ctx.fillRect(sx, sy, 8 + (s % 5) * 3, 85);
    }
  }

  // =========================================================================
  // Q2 (0, 512): Anodized Pewter / Bronze Modernist Steel Tower (PVM / Tour de la Bourse)
  // =========================================================================
  {
    const ox = 0, oy = Q;
    ctx.fillStyle = '#6a645d'; ctx.fillRect(ox, oy, Q, Q);
    rCtx.fillStyle = '#686868'; rCtx.fillRect(ox, oy, Q, Q);
    mCtx.fillStyle = '#4c4c4c'; mCtx.fillRect(ox, oy, Q, Q);

    const floors = 24, cols = 12;
    const fH = Q / floors, cW = Q / cols;
    for (let f = 0; f < floors; f++) {
      const y = oy + f * fH;
      const isMech = f === 11 || f === 23;
      ctx.fillStyle = isMech ? '#5b5650' : '#6a645d';
      ctx.fillRect(ox, y, Q, Math.round(fH * 0.30));
      ctx.fillStyle = 'rgba(228, 220, 208, 0.22)';
      ctx.fillRect(ox, y, Q, 1);

      const floorActive = hash2(f * 4.3, 8.2);
      for (let c = 0; c < cols; c++) {
        const x = ox + c * cW;
        const paneY = y + Math.round(fH * 0.30);
        const paneH = Math.max(4, Math.round(fH * 0.70) - 1);
        const rnd = hash2(c * 6.7 + 9.1, f * 10.3 + 4.4);
        const sh = Math.round((rnd - 0.5) * 18);

        // Smoked reflective steel-glass bay framed by sunlit pewter-bronze piers
        ctx.fillStyle = `rgb(${58 + sh},${68 + sh},${80 + sh})`;
        ctx.fillRect(x + 3, paneY, cW - 6, paneH);
        rCtx.fillStyle = isMech ? '#727272' : '#202020';
        rCtx.fillRect(x + 3, paneY, cW - 6, paneH);
        mCtx.fillStyle = isMech ? '#505050' : '#787878';
        mCtx.fillRect(x + 3, paneY, cW - 6, paneH);
        bCtx.fillStyle = '#404040';
        bCtx.fillRect(x + 3, paneY, cW - 6, paneH);

        if (!isMech && floorActive > 0.30 && rnd > 0.72) {
          const colIdx = Math.floor(hash2(c * 5.9, f * 2.7) * litPalette.length);
          eCtx.save();
          eCtx.globalAlpha = 0.50 + hash2(f * 1.9, c * 3.1) * 0.36;
          eCtx.fillStyle = litPalette[colIdx];
          eCtx.fillRect(x + 4, paneY + 1, cW - 8, paneH - 2);
          eCtx.restore();
        }
      }
    }
    // Crisp sunlit bronze-pewter vertical structural I-beam mullions
    ctx.fillStyle = '#807970';
    bCtx.fillStyle = '#e0e0e0';
    for (let c = 0; c <= cols; c++) {
      ctx.fillRect(ox + Math.round(c * cW) - 2, oy, 4, Q);
      bCtx.fillRect(ox + Math.round(c * cW) - 2, oy, 4, Q);
    }
  }

  // =========================================================================
  // Q3 (512, 512): Montreal Heritage Brick & Greystone Mid-Rise
  // =========================================================================
  {
    const ox = Q, oy = Q;
    fillNoiseRect(ctx, ox, oy, Q, Q, 154, 104, 88, 24, 27.9);
    // Subtle horizontal masonry brick courses
    ctx.fillStyle = 'rgba(72, 42, 34, 0.14)';
    for (let by = oy; by < oy + Q; by += 6) {
      ctx.fillRect(ox, by, Q, 1);
    }
    rCtx.fillStyle = '#dcdcdc'; rCtx.fillRect(ox, oy, Q, Q); // Matte weathered brick ~0.86
    mCtx.fillStyle = '#0c0c0c'; mCtx.fillRect(ox, oy, Q, Q);
    bCtx.fillStyle = '#b0b0b0'; bCtx.fillRect(ox, oy, Q, Q);

    const floors = 12, cols = 8;
    const fH = Q / floors, cW = Q / cols;
    for (let f = 0; f < floors; f++) {
      const y = oy + f * fH;
      // Pale limestone horizontal belt course every 3 floors
      if (f % 3 === 0) {
        ctx.fillStyle = '#b9b4aa';
        ctx.fillRect(ox, y, Q, 6);
        ctx.fillStyle = 'rgba(42, 34, 30, 0.24)';
        ctx.fillRect(ox, y + 6, Q, 2);
      }
      for (let c = 0; c < cols; c++) {
        const x = ox + c * cW;
        const winX = x + 13;
        const winW = cW - 26;
        const winY = y + 10;
        const winH = fH - 18;

        // Crisp pale limestone lintel & sill framing recessed dark heritage window
        ctx.fillStyle = '#c8c3b8';
        ctx.fillRect(winX - 3, winY - 4, winW + 6, 4);
        ctx.fillRect(winX - 3, winY + winH, winW + 6, 3);
        ctx.fillStyle = '#1c2632';
        ctx.fillRect(winX, winY, winW, winH);
        // Subtle center window sash bar
        ctx.fillStyle = '#c4c0b6';
        ctx.fillRect(winX + Math.round(winW * 0.5) - 1, winY, 2, winH);

        rCtx.fillStyle = '#262626';
        rCtx.fillRect(winX, winY, winW, winH);
        mCtx.fillStyle = '#606060';
        mCtx.fillRect(winX, winY, winW, winH);
        bCtx.fillStyle = '#363636';
        bCtx.fillRect(winX, winY, winW, winH);

        const rnd = hash2(c * 9.3 + 2.7, f * 14.7 + 6.1);
        if (rnd > 0.76) {
          eCtx.save();
          eCtx.globalAlpha = 0.50 + hash2(c, f * 3.1) * 0.35;
          eCtx.fillStyle = rnd > 0.89 ? '#f2d49e' : '#e6c082';
          eCtx.fillRect(winX + 2, winY + 2, winW - 4, winH - 4);
          eCtx.restore();
        }
      }
    }
  }

  const setupTex = (canvas, isColor) => {
    const tex = new THREE.CanvasTexture(canvas);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = 16;
    return tex;
  };

  return {
    map: setupTex(cAlb, true),
    roughnessMap: setupTex(cRgh, false),
    metalnessMap: setupTex(cMet, false),
    emissiveMap: setupTex(cEmi, true),
    bumpMap: setupTex(cBmp, false)
  };
}

/**
 * Shared 512x512 Procedural Rooftop PBR Texture Atlas (2x2 Grid, generated ONCE at boot!)
 * Replaces flat uniform grey plastic roofs with authentic satellite-grade roof details:
 *   Q0 (0,0): Weathered tar-and-gravel ballast flat roof + HVAC units + bulkhead
 *   Q1 (256,0): Pale cool-grey/off-white TPO commercial membrane roof + skylights + ductwork
 *   Q2 (0,256): Dark slate-bitumen urban apartment roof + elevator penthouse + vents
 *   Q3 (256,256): Concrete-paver mechanical high-rise deck + chiller array + cornice shadow
 */
export function createBuildingRoofTexture() {
  if (typeof document === 'undefined') return null;
  const S = 512;
  const Q = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');

  const drawGravelNoise = (ox, oy, baseR, baseG, baseB, amp, count, seed) => {
    ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
    ctx.fillRect(ox, oy, Q, Q);
    for (let i = 0; i < count; i++) {
      const rx = ox + hash2(i * 1.9 + seed, 5.3) * Q;
      const ry = oy + hash2(3.7, i * 2.9 + seed) * Q;
      const d = Math.round((hash2(i, seed + 1.1) - 0.5) * amp);
      ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, baseR + d))},${Math.max(0, Math.min(255, baseG + d))},${Math.max(0, Math.min(255, baseB + d))})`;
      ctx.fillRect(rx, ry, 2 + (i % 3), 2 + (i % 2));
    }
  };

  const drawParapet = (ox, oy, rimHex = '#383d44', innerShade = 'rgba(18, 22, 28, 0.34)') => {
    ctx.strokeStyle = rimHex;
    ctx.lineWidth = 10;
    ctx.strokeRect(ox + 5, oy + 5, Q - 10, Q - 10);
    ctx.strokeStyle = innerShade;
    ctx.lineWidth = 6;
    ctx.strokeRect(ox + 13, oy + 13, Q - 26, Q - 26);
  };

  const drawHvac = (x, y, w, h, hasFans = true) => {
    ctx.fillStyle = 'rgba(14, 18, 24, 0.42)';
    ctx.fillRect(x + 4, y + 5, w, h); // Cast rooftop shadow
    ctx.fillStyle = '#aeb6be';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#68707a';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    if (hasFans) {
      const rad = Math.min(w, h) * 0.28;
      const nFans = w > h * 1.4 ? 2 : 1;
      for (let f = 0; f < nFans; f++) {
        const fx = nFans === 2 ? x + w * (f === 0 ? 0.30 : 0.70) : x + w * 0.5;
        const fy = y + h * 0.5;
        ctx.fillStyle = '#252c34';
        ctx.beginPath();
        ctx.arc(fx, fy, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#7e8690';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  };

  // Q0 (0, 0): Weathered tar-and-gravel ballast roof
  {
    const ox = 0, oy = 0;
    drawGravelNoise(ox, oy, 118, 116, 112, 34, 2400, 1.3);
    // Subtle tar repair seams & drain stains
    ctx.fillStyle = 'rgba(38, 36, 34, 0.20)';
    ctx.fillRect(ox + 18, oy + 124, Q - 36, 6);
    const dg = ctx.createRadialGradient(ox + 160, oy + 178, 2, ox + 160, oy + 178, 34);
    dg.addColorStop(0, 'rgba(38, 35, 30, 0.42)');
    dg.addColorStop(1, 'rgba(38, 35, 30, 0.0)');
    ctx.fillStyle = dg;
    ctx.fillRect(ox + 126, oy + 144, 68, 68);
    drawParapet(ox, oy, '#4b5058');
    // Access bulkhead & 2 metallic HVAC boxes
    ctx.fillStyle = 'rgba(14,18,24,0.40)';
    ctx.fillRect(ox + 42, oy + 46, 56, 46);
    ctx.fillStyle = '#7d828a';
    ctx.fillRect(ox + 38, oy + 42, 56, 46);
    drawHvac(ox + 132, oy + 46, 62, 34, true);
    drawHvac(ox + 56, oy + 148, 42, 34, true);
  }

  // Q1 (256, 0): Pale cool-grey / off-white TPO commercial membrane roof + skylights + ductwork
  {
    const ox = Q, oy = 0;
    drawGravelNoise(ox, oy, 178, 180, 176, 16, 1400, 7.9);
    // Membrane heat-weld seam lines
    ctx.fillStyle = 'rgba(92, 96, 102, 0.22)';
    for (let y = oy + 24; y < oy + Q - 20; y += 28) {
      ctx.fillRect(ox + 12, y, Q - 24, 2);
    }
    // Weathered rainwater drain staining
    const sg = ctx.createRadialGradient(ox + 84, oy + 168, 4, ox + 84, oy + 168, 48);
    sg.addColorStop(0, 'rgba(84, 78, 68, 0.34)');
    sg.addColorStop(1, 'rgba(84, 78, 68, 0.0)');
    ctx.fillStyle = sg;
    ctx.fillRect(ox + 36, oy + 120, 96, 96);
    drawParapet(ox, oy, '#596068', 'rgba(30, 35, 42, 0.28)');
    // Parallel skylight strips
    for (let k = 0; k < 3; k++) {
      const sx = ox + 42 + k * 64;
      ctx.fillStyle = '#334659';
      ctx.fillRect(sx, oy + 42, 36, 18);
      ctx.strokeStyle = '#d4dae0';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx, oy + 42, 36, 18);
    }
    // Galvanized rooftop ductwork & HVAC chillers
    ctx.fillStyle = '#bfc6ce';
    ctx.fillRect(ox + 48, oy + 128, 140, 9);
    ctx.fillRect(ox + 114, oy + 96, 9, 98);
    drawHvac(ox + 148, oy + 150, 58, 42, true);
    drawHvac(ox + 48, oy + 162, 38, 30, true);
  }

  // Q2 (0, 256): Dark weathered slate-bitumen urban apartment roof
  {
    const ox = 0, oy = Q;
    drawGravelNoise(ox, oy, 86, 84, 82, 26, 2000, 14.2);
    ctx.fillStyle = 'rgba(26, 24, 22, 0.28)';
    for (let x = ox + 36; x < ox + Q - 28; x += 48) {
      ctx.fillRect(x, oy + 14, 3, Q - 28);
    }
    drawParapet(ox, oy, '#3c4046');
    // Elevator penthouse + small vents
    ctx.fillStyle = 'rgba(10,12,16,0.48)';
    ctx.fillRect(ox + 94, oy + 92, 68, 60);
    ctx.fillStyle = '#6f747c';
    ctx.fillRect(ox + 88, oy + 86, 68, 60);
    ctx.strokeStyle = '#9aa0a8';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox + 88, oy + 86, 68, 60);
    // Small roof plumbing vents
    [[48, 52], [202, 58], [52, 196], [198, 192], [184, 118]].forEach(([vx, vy]) => {
      ctx.fillStyle = '#25282c';
      ctx.beginPath();
      ctx.arc(ox + vx, oy + vy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8b9098';
      ctx.beginPath();
      ctx.arc(ox + vx, oy + vy, 3, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Q3 (256, 256): Warm concrete-paver / terracotta-trimmed high-rise mechanical roof deck
  {
    const ox = Q, oy = Q;
    drawGravelNoise(ox, oy, 144, 134, 124, 20, 1400, 23.7);
    // Concrete roof paver grid
    ctx.strokeStyle = 'rgba(58, 52, 46, 0.25)';
    ctx.lineWidth = 1.5;
    for (let g = 16; g < Q; g += 24) {
      ctx.beginPath();
      ctx.moveTo(ox + g, oy + 10); ctx.lineTo(ox + g, oy + Q - 10);
      ctx.moveTo(ox + 10, oy + g); ctx.lineTo(ox + Q - 10, oy + g);
      ctx.stroke();
    }
    drawParapet(ox, oy, '#6b5c52', 'rgba(26, 22, 18, 0.34)');
    // Central recessed mechanical chiller courtyard
    ctx.fillStyle = '#4e5258';
    ctx.fillRect(ox + 58, oy + 58, 140, 140);
    drawHvac(ox + 72, oy + 72, 52, 40, true);
    drawHvac(ox + 134, oy + 72, 52, 40, true);
    drawHvac(ox + 72, oy + 134, 52, 44, true);
    drawHvac(ox + 134, oy + 134, 52, 44, true);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Shared 512x512 Procedural Residential House & Triplex PBR Atlas (generated ONCE at boot!)
 *   Top half    (canvas y = 0..255,   UV v = 0.5..1.0): Textured asphalt shingle / standing-seam slate roofing
 *   Bottom half (canvas y = 256..511, UV v = 0.0..0.5): Pale clapboard/stucco walls, Quebec brick wainscoting,
 *                                                       multi-pane windows, front porch door & eaves shadow!
 */
export function createResidentialHouseAtlas() {
  if (typeof document === 'undefined') return { map: null, emissiveMap: null };
  const S = 512;
  const cAlb = document.createElement('canvas'); cAlb.width = S; cAlb.height = S;
  const ctx = cAlb.getContext('2d');
  const cEmi = document.createElement('canvas'); cEmi.width = S; cEmi.height = S;
  const eCtx = cEmi.getContext('2d');

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, S, S);

  // TOP HALF (y = 0..255, UV v = 0.5..1.0): Asphalt Roof Shingles / Slate Roofing
  ctx.fillStyle = '#7c7a78';
  ctx.fillRect(0, 0, S, 256);
  const rows = 20;
  const rH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const ry = Math.round(r * rH);
    const stagger = (r % 2) * 16;
    for (let x = -16; x < S + 16; x += 32) {
      const rnd = hash2(x * 0.13 + r * 3.1, r * 7.7);
      const v = Math.round(108 + (rnd - 0.5) * 28);
      ctx.fillStyle = `rgb(${v},${v - 2},${v - 4})`;
      ctx.fillRect(x + stagger, ry, 31, Math.ceil(rH) - 1);
    }
    // Horizontal shingle course overlap shadow line
    ctx.fillStyle = 'rgba(22, 20, 18, 0.34)';
    ctx.fillRect(0, ry + Math.ceil(rH) - 2, S, 2);
  }
  // Fine mineral granule texture across roof
  for (let i = 0; i < 2200; i++) {
    const gx = hash2(i * 3.7, 9.1) * S;
    const gy = hash2(2.1, i * 4.3) * 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(18,16,14,0.12)';
    ctx.fillRect(gx, gy, 2, 2);
  }
  // Subtle roof ridge-cap highlight at top edge (v = 1.0 -> y = 0)
  ctx.fillStyle = 'rgba(225, 222, 216, 0.28)';
  ctx.fillRect(0, 0, S, 8);
  // Subtle eave gutter shadow at lower roof edge (v = 0.5 -> y = 250)
  ctx.fillStyle = 'rgba(20, 18, 16, 0.36)';
  ctx.fillRect(0, 246, S, 10);

  // BOTTOM HALF (y = 256..511, UV v = 0.0..0.5): Montreal Residential Walls & Windows
  // Pale neutral clapboard/stucco base so instanceColor tints cleanly across brick, cream, slate & sage houses!
  ctx.fillStyle = '#ddd8ce';
  ctx.fillRect(0, 256, S, 256);
  // Subtle horizontal siding shadow lines
  for (let y = 256; y < 448; y += 8) {
    ctx.fillStyle = 'rgba(42, 38, 34, 0.09)';
    ctx.fillRect(0, y, S, 2);
  }
  // Lower foundation / brick wainscoting band
  ctx.fillStyle = '#b4a99d';
  ctx.fillRect(0, 448, S, 44);
  ctx.fillStyle = '#7c766e';
  ctx.fillRect(0, 492, S, 20);
  // Soft overhanging eaves shadow right along top wall edge (y = 256..278)
  const eavesG = ctx.createLinearGradient(0, 256, 0, 282);
  eavesG.addColorStop(0.0, 'rgba(20, 22, 26, 0.42)');
  eavesG.addColorStop(1.0, 'rgba(20, 22, 26, 0.0)');
  ctx.fillStyle = eavesG;
  ctx.fillRect(0, 256, S, 26);

  // 2 Stories of crisp multi-pane residential windows with pale trim frames + centered front porch door
  const winCols = [64, 176, 336, 448];
  const winRows = [302, 398];
  winRows.forEach((wy, rIdx) => {
    winCols.forEach((wx, cIdx) => {
      const wW = 46, wH = 52;
      const x0 = wx - wW / 2;
      ctx.fillStyle = '#f0ede6'; // Window trim frame
      ctx.fillRect(x0 - 4, wy - 4, wW + 8, wH + 8);
      ctx.fillStyle = '#1e2c3a'; // Dark reflective glass
      ctx.fillRect(x0, wy, wW, wH);
      // Window mullions (cross muntins)
      ctx.fillStyle = '#dcd8d0';
      ctx.fillRect(x0 + wW / 2 - 1, wy, 2, wH);
      ctx.fillRect(x0, wy + wH / 2 - 1, wW, 2);
      // Sparse warm interior residential window glow at dusk/night
      const rnd = hash2(cIdx * 5.3 + rIdx * 3.1, 2.7);
      if (rnd > 0.42) {
        eCtx.save();
        eCtx.globalAlpha = 0.48 + rnd * 0.35;
        eCtx.fillStyle = rnd > 0.72 ? '#f4d398' : '#e6be7c';
        eCtx.fillRect(x0 + 2, wy + 2, wW - 4, wH - 4);
        eCtx.restore();
      }
    });
  });

  // Ground-floor center front door + small stoop
  ctx.fillStyle = '#ece8e0';
  ctx.fillRect(230, 404, 52, 88);
  ctx.fillStyle = '#4f3a32';
  ctx.fillRect(236, 410, 40, 82);
  ctx.fillStyle = '#243444';
  ctx.fillRect(244, 420, 24, 24);
  eCtx.fillStyle = '#ebd0a0';
  eCtx.globalAlpha = 0.50;
  eCtx.fillRect(246, 422, 20, 20);
  eCtx.globalAlpha = 1.0;

  const setup = (canvas, isColor) => {
    const tex = new THREE.CanvasTexture(canvas);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = 8;
    return tex;
  };
  return {
    map: setup(cAlb, true),
    emissiveMap: setup(cEmi, true)
  };
}

/**
 * Helper: Build a clean non-indexed BoxGeometry or CylinderGeometry whose UVs map into ONE quadrant
 * (styleIdx 0..3) of the shared 2x2 Montreal Facade PBR Atlas with zero bleed across quadrants!
 */
function bakeAtlasFacadeGeo(srcGeo, styleIdx, px, py, pz, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, tintHex = 0xffffff) {
  const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(px, py, pz),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz)
  );
  g.applyMatrix4(m);
  if (!g.attributes.normal) g.computeVertexNormals();

  const col = styleIdx % 2;
  const row = Math.floor(styleIdx / 2);
  const pad = 0.008;
  const u0 = col * 0.5 + pad, u1 = (col + 1) * 0.5 - pad;
  const v1 = 1.0 - row * 0.5 - pad, v0 = 1.0 - (row + 1) * 0.5 + pad;

  const uv = g.attributes.uv;
  const count = g.attributes.position.count;
  const uvArr = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const u = uv ? (((uv.getX(i) % 1) + 1) % 1) : 0.5;
    const v = uv ? (((uv.getY(i) % 1) + 1) % 1) : 0.5;
    uvArr[i * 2] = u0 + u * (u1 - u0);
    uvArr[i * 2 + 1] = v0 + v * (v1 - v0);
  }

  const c = new THREE.Color(tintHex);
  const colArr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colArr[i * 3] = c.r;
    colArr[i * 3 + 1] = c.g;
    colArr[i * 3 + 2] = c.b;
  }

  const clean = new THREE.BufferGeometry();
  clean.setAttribute('position', g.attributes.position);
  clean.setAttribute('normal', g.attributes.normal);
  clean.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  clean.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  g.dispose();
  return clean;
}

/**
 * Helper: Build a non-indexed vertex-colored cylinder strut between two arbitrary 3D points (stay cables, truss chords, lattice!)
 */
function bakeStrutBetween(p0, p1, radius, hex, radialSegs = 5) {
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.05) return null;
  const geo = new THREE.CylinderGeometry(radius, radius, len, radialSegs, 1, false);
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (geo.index) geo.dispose();

  const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const mid = new THREE.Vector3((p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5, (p0[2] + p1[2]) * 0.5);
  const mat = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(mat);
  if (!g.attributes.normal) g.computeVertexNormals();

  const clean = new THREE.BufferGeometry();
  clean.setAttribute('position', g.attributes.position);
  clean.setAttribute('normal', g.attributes.normal);
  const count = g.attributes.position.count;
  const c = new THREE.Color(hex);
  const colArr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colArr[i * 3] = c.r;
    colArr[i * 3 + 1] = c.g;
    colArr[i * 3 + 2] = c.b;
  }
  clean.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  g.dispose();
  return clean;
}

/**
 * Shared 512x256 Authentic Quebec MTQ Dark-Green Overhead Autoroute Gantry Sign Atlas (4 signs in 1 draw call!)
 */
export function createQuebecHighwaySignAtlas() {
  if (typeof document === 'undefined') return null;
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  const signs = [
    { shield: '15', dir: 'NORD', line1: 'MIRABEL', line2: 'AÉROPORT YMX', arrow: '↓  ↓' },
    { shield: '10', dir: 'OUEST', line1: 'MONTRÉAL', line2: 'PONT CHAMPLAIN', arrow: '↓  ↓' },
    { shield: '40', dir: 'EST', line1: 'STADE OLYMPIQUE', line2: 'QUÉBEC · SORTIE', arrow: '↓  ↘' },
    { shield: '134', dir: 'NORD', line1: 'CENTRE-VILLE', line2: 'PONT JACQUES-CARTIER', arrow: '↓  ↓' }
  ];

  const cw = W / 2, ch = H / 2;
  signs.forEach((sg, idx) => {
    const ox = (idx % 2) * cw;
    const oy = Math.floor(idx / 2) * ch;
    ctx.save();
    ctx.translate(ox, oy);

    // Authentic Quebec MTQ deep highway green (#0c5232) + white reflectorized border
    ctx.fillStyle = '#0c5232';
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = '#e8eef2';
    ctx.lineWidth = 4;
    ctx.strokeRect(5, 5, cw - 10, ch - 10);

    // Authentic Quebec Autoroute red-top / blue-body highway shield
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(14, 15, 42, 13);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(14, 28, 42, 32);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 15, 42, 45);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 20px "Inter", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sg.shield, 35, 45);

    ctx.font = '700 11px "Inter", Arial, sans-serif';
    ctx.fillStyle = '#d1fae5';
    ctx.fillText(sg.dir, 35, 72);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 18px "Inter", Arial, sans-serif';
    ctx.fillText(sg.line1, 68, 34);
    ctx.font = '700 14px "Inter", Arial, sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(sg.line2, 68, 58);

    // Downward lane arrows along bottom edge
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 22px "Inter", Arial, sans-serif';
    ctx.fillText(sg.arrow, cw * 0.54, 102);

    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Build ALL 6 Authentic Iconic Montreal Skyline Landmarks + 2 Montreal Bridges + PVM Rotating 4-Beam Beacon
 * + Blinking Transport Canada Aviation Obstruction Lights + Quebec Autoroute Gantry Signs & Overpasses!
 *
 * Returns {
 *   heroFacadeGeos, heroPositions, pvmBeaconGroup, obstructionBeaconsMesh,
 *   gantrySignMesh, trafficMesh, update(dt, time, skyState, fog)
 * }
 */
export function buildMontrealSkylineAndInfra({
  worldRoot,
  worldPropGeos,
  roadPos,
  roadNorm,
  roadUv,
  roadIdx,
  lampPos,
  lampCol,
  bakeColoredWorldGeo,
  getTerrainHeight,
  sampleRoadGroundY,
  buildingColliders
}) {
  const heroFacadeGeos = [];
  const heroExclusions = []; // Keep random downtown instanced boxes clear of hero landmark footprints!
  const redBeacons = [];     // [x, y, z, phase] -> Blinking Transport Canada red obstruction lights!
  const steadyGlows = [];    // [x, y, z, r, g, b, sizeScale] -> Mont-Royal Cross & Jacques-Cartier LED arch accents!

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  unitBox.translate(0, 0.5, 0);
  const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 12);
  unitCyl.translate(0, 0.5, 0);
  const unitPyr = new THREE.ConeGeometry(0.7071, 1, 4);
  unitPyr.rotateY(Math.PI / 4);
  unitPyr.translate(0, 0.5, 0);

  const pushProp = (geo, hex, px, py, pz, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => {
    worldPropGeos.push(bakeColoredWorldGeo(geo, hex, px, py, pz, sx, sy, sz, rx, ry, rz));
  };

  // =========================================================================
  // 1. ICONIC MONTREAL HERO LANDMARKS (Positioned visibly along St. Lawrence North Shore!)
  // =========================================================================

  // 1A. 1000 DE LA GAUCHETIÈRE (205 m — stepped modern tower + signature patinated green-copper pyramid + 4 corner gables!)
  {
    const x = -1460, z = -4520;
    const baseY = getTerrainHeight(x, z) - 3.0;
    // Limestone/granite podium + main stepped glass shaft + recessed upper shoulder
    heroFacadeGeos.push(bakeAtlasFacadeGeo(unitBox, 1, x, baseY, z, 62, 36, 62, 0, 0, 0, 0xe8e4dc));
    heroFacadeGeos.push(bakeAtlasFacadeGeo(unitBox, 0, x, baseY + 34, z, 48, 102, 48, 0, 0, 0, 0xe2eaf2));
    heroFacadeGeos.push(bakeAtlasFacadeGeo(unitBox, 0, x, baseY + 134, z, 38, 29, 38, 0, 0, 0, 0xe6edf4));
    // 4 Corner limestone structural setbacks & chamfered triangular gable piers
    const cOff = 19.5;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => {
      pushProp(unitBox, 0xcac4b8, x + sx * cOff, baseY + 34, z + sz * cOff, 11, 118, 11, 0, Math.PI / 4, 0);
      // Signature corner triangular gable cutaway cheeks rising into the pyramid base
      pushProp(unitPyr, 0xd4cec2, x + sx * 15.5, baseY + 150, z + sz * 15.5, 16, 26, 16, 0, Math.PI / 4, 0);
    });
    // Signature Patinated Green-Copper Pyramidal Roof (162 m -> 205 m!) + sleek finial
    pushProp(unitPyr, 0x548f7e, x, baseY + 162, z, 41, 43, 41, 0, 0, 0);
    pushProp(unitBox, 0x417265, x, baseY + 160, z, 42.5, 2.8, 42.5);
    pushProp(unitCyl, 0x8fb5a8, x, baseY + 203, z, 0.55, 7.5, 0.55);
    redBeacons.push([x, baseY + 211.5, z, 0.1]);
    heroExclusions.push({ x, z, r: 58 });
    buildingColliders.push({ x, z, r: 36, topY: baseY + 208 });
  }

  // 1B. 1250 RENÉ-LÉVESQUE (226 m w/ spire — curved south glass facade + stepped granite rear + tall slender white spire!)
  {
    const x = -1680, z = -4660;
    const baseY = getTerrainHeight(x, z) - 3.0;
    // Stepped granite north backing block
    heroFacadeGeos.push(bakeAtlasFacadeGeo(unitBox, 1, x, baseY, z - 6, 46, 146, 30, 0, 0, 0, 0xe6e1d8));
    heroFacadeGeos.push(bakeAtlasFacadeGeo(unitBox, 0, x, baseY + 144, z - 3, 36, 34, 24, 0, 0, 0, 0xe2eaf2));
    // Signature sweeping curved glass south curtain wall facing the St. Lawrence!
    heroFacadeGeos.push(bakeAtlasFacadeGeo(unitCyl, 0, x, baseY, z + 6, 22, 174, 18, 0, 0, 0, 0xe4ebf2));
    // Asymmetric stepped mechanical penthouse crown + vertical steel spine
    pushProp(unitBox, 0xc8d2dc, x, baseY + 176, z - 1, 24, 14, 18);
    pushProp(unitBox, 0xe4eaf0, x + 5, baseY + 172, z + 8, 9, 20, 11);
    pushProp(unitBox, 0xa8b2be, x, baseY + 188, z - 1, 14, 7, 12);
    // Iconic Tall Slender White Architectural Spire rising cleanly to 226 m!
    pushProp(unitCyl, 0xf0f4f8, x, baseY + 194, z + 2, 1.35, 14, 1.35);
    pushProp(unitCyl, 0xf5f8fb, x, baseY + 208, z + 2, 0.65, 19, 0.65);
    redBeacons.push([x, baseY + 228.0, z + 2, 0.45]);
    heroExclusions.push({ x, z, r: 56 });
    buildingColliders.push({ x, z, r: 34, topY: baseY + 226 });
  }

  // 1C. PLACE VILLE MARIE (188 m — Iconic Cruciform Cross-Shaped Tower + Rotating 4-Beam White Rooftop Beacon!)
  let pvmBeaconGroup = null;
  {
    const x = -1310, z = -4840;
    const baseY = getTerrainHeight(x, z) - 3.0;
    // Broad stone/glass plaza podium
    heroFacadeGeos.push(bakeAtlasFacadeGeo(unitBox, 1, x, baseY, z, 68, 16, 68, 0, 0, 0, 0xe6e1d8));
    // Iconic Equal-Arm Cruciform (Cross-Shaped) Brushed-Aluminum & Dark-Glass Tower!
    heroFacadeGeos.push(bakeAtlasFacadeGeo(unitBox, 0, x, baseY + 14, z, 64, 168, 19, 0, 0, 0, 0xe4ebf2));
    heroFacadeGeos.push(bakeAtlasFacadeGeo(unitBox, 0, x, baseY + 14, z, 19, 168, 64, 0, 0, 0, 0xe4ebf2));
    // Signature crisp brushed-aluminum vertical structural piers & horizontal crown collar
    [[-32.2, 0, 1.4, 19.6], [32.2, 0, 1.4, 19.6], [0, -32.2, 19.6, 1.4], [0, 32.2, 19.6, 1.4]].forEach(([ox, oz, w, d]) => {
      pushProp(unitBox, 0xd8dfe6, x + ox, baseY + 14, z + oz, w, 169, d);
    });
    // Recessed dark mechanical penthouse + rooftop beacon mast (182 m -> 188 m)
    pushProp(unitBox, 0x2a313a, x, baseY + 181, z, 28, 7.5, 28);
    pushProp(unitBox, 0xd2d8df, x, baseY + 188.2, z, 29.5, 1.4, 29.5);
    pushProp(unitCyl, 0xe2e8f0, x, baseY + 189, z, 1.8, 3.2, 1.8);
    redBeacons.push([x, baseY + 193.2, z, 0.78]);

    // Iconic Place Ville Marie Rotating 4-Beam White Searchlight Beacon (1 lightweight additive mesh!)
    const beamGeos = [];
    const coneLen = 420;
    for (let b = 0; b < 4; b++) {
      const ang = (b * Math.PI) / 2;
      const g = new THREE.CylinderGeometry(14.0, 1.2, coneLen, 8, 1, true);
      g.rotateZ(-Math.PI / 2); // Extend along +X
      g.translate(coneLen * 0.5 + 1.5, 0, 0);
      g.rotateY(ang);
      const ng = g.index ? g.toNonIndexed() : g;
      if (g.index) g.dispose();
      // Vertex alpha fade along beam length (bright at hub -> zero at outer tip!)
      const pAttr = ng.attributes.position;
      const cArr = new Float32Array(pAttr.count * 3);
      for (let i = 0; i < pAttr.count; i++) {
        const distR = Math.hypot(pAttr.getX(i), pAttr.getZ(i));
        const fade = Math.pow(Math.max(0, 1.0 - distR / (coneLen + 2)), 2.2);
        cArr[i * 3] = 0.92 * fade;
        cArr[i * 3 + 1] = 0.96 * fade;
        cArr[i * 3 + 2] = 1.00 * fade;
      }
      ng.setAttribute('color', new THREE.BufferAttribute(cArr, 3));
      const cleanB = new THREE.BufferGeometry();
      cleanB.setAttribute('position', ng.attributes.position);
      cleanB.setAttribute('color', ng.attributes.color);
      ng.dispose();
      beamGeos.push(cleanB);
    }
    const mergedBeams = mergeGeometries(beamGeos, false);
    beamGeos.forEach((g) => g.dispose());
    const pvmMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    pvmBeaconGroup = new THREE.Mesh(mergedBeams, pvmMat);
    pvmBeaconGroup.position.set(x, baseY + 191.2, z);
    worldRoot.add(pvmBeaconGroup);

    heroExclusions.push({ x, z, r: 58 });
    buildingColliders.push({ x, z, r: 38, topY: baseY + 190 });
  }

  // 1D. TOUR DE LA BOURSE (190 m — Dark charcoal/bronze tower with bold chamfered exterior corner piers & recessed crown!)
  {
    const x = -1170, z = -4540;
    const baseY = getTerrainHeight(x, z) - 3.0;
    // Main bronze/charcoal curtain wall core
    heroFacadeGeos.push(bakeAtlasFacadeGeo(unitBox, 2, x, baseY, z, 42, 178, 42, 0, 0, 0, 0xe2ddd4));
    // 4 Bold Chamfered Structural Corner Piers (Nervi & Moretti iconic silhouette!)
    const pOff = 20.8;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => {
      pushProp(unitBox, 0x7a746c, x + sx * pOff, baseY, z + sz * pOff, 8.8, 186, 8.8, 0, Math.PI / 4, 0);
    });
    // Mid-height recessed dark mechanical band + top mechanical crown & parapet
    pushProp(unitBox, 0x1e2126, x, baseY + 86, z, 43.2, 6.5, 43.2);
    pushProp(unitBox, 0x25282e, x, baseY + 178, z, 36, 12, 36);
    pushProp(unitBox, 0x45423e, x, baseY + 188.5, z, 43.5, 2.2, 43.5);
    redBeacons.push([x, baseY + 192.0, z, 0.22]);
    heroExclusions.push({ x, z, r: 52 });
    buildingColliders.push({ x, z, r: 30, topY: baseY + 190 });
  }

  // 1E. OLYMPIC STADIUM ("THE BIG O", East Skyline — 165 m curved inclined 45° concrete tower over ribbed elliptical bowl!)
  {
    const x = 2440, z = -4080;
    const baseY = getTerrainHeight(x, z) - 3.0;
    const bowlRx = 78, bowlRz = 60, bowlH = 32;

    // Sculpted white-concrete elliptical outer shell + dark interior stadium concourse ring
    pushProp(unitCyl, 0xd4d9de, x, baseY, z, bowlRx, bowlH * 0.72, bowlRz);
    pushProp(unitCyl, 0x2a313a, x, baseY + bowlH * 0.68, z, bowlRx * 0.88, bowlH * 0.34, bowlRz * 0.88);
    // Scalloped tension-fabric central stadium roof dome + crown ring
    pushProp(unitCyl, 0xc3cbd4, x, baseY + bowlH * 0.94, z, bowlRx * 0.74, 6.5, bowlRz * 0.74);
    pushProp(unitCyl, 0xe2e6eb, x, baseY + bowlH * 1.06, z, bowlRx * 0.56, 3.8, bowlRz * 0.56);

    // 28 Iconic Radial Concrete Structural Console Ribs ringing the elliptical bowl!
    const numRibs = 28;
    for (let i = 0; i < numRibs; i++) {
      const a = (i / numRibs) * Math.PI * 2;
      const rx = Math.cos(a), rz = Math.sin(a);
      const px = x + rx * bowlRx * 0.96;
      const pz = z + rz * bowlRz * 0.96;
      const topX = x + rx * bowlRx * 0.68;
      const topZ = z + rz * bowlRz * 0.68;
      const rib = bakeStrutBetween([px, baseY + 2, pz], [topX, baseY + bowlH + 4.5, topZ], 2.2, 0xdce1e6, 5);
      if (rib) worldPropGeos.push(rib);
    }

    // Iconic 165 m Inclined Curved Concrete Montreal Tower leaning dramatically at ~45° over the stadium roof!
    // Sweeps inward from the eastern concrete buttress base (x + 96) up and over the stadium center!
    const towerPts = [
      [x + 104, baseY + 0,   z],
      [x + 95,  baseY + 26,  z],
      [x + 81,  baseY + 56,  z],
      [x + 63,  baseY + 88,  z],
      [x + 41,  baseY + 120, z],
      [x + 17,  baseY + 148, z],
      [x - 4,   baseY + 165, z]
    ];
    for (let s = 0; s < towerPts.length - 1; s++) {
      const p0 = towerPts[s], p1 = towerPts[s + 1];
      const frac = s / (towerPts.length - 1);
      const radMain = 10.5 - frac * 4.4;
      const spine = bakeStrutBetween(p0, p1, radMain, 0xdde2e8, 8);
      if (spine) worldPropGeos.push(spine);
      // Flanking fluted concrete tower ribs giving authentic twin-fin Big-O cross section!
      const ribL = bakeStrutBetween([p0[0], p0[1], p0[2] - radMain * 0.85], [p1[0], p1[1], p1[2] - radMain * 0.72], radMain * 0.48, 0xcad1d9, 6);
      const ribR = bakeStrutBetween([p0[0], p0[1], p0[2] + radMain * 0.85], [p1[0], p1[1], p1[2] + radMain * 0.72], radMain * 0.48, 0xcad1d9, 6);
      if (ribL) worldPropGeos.push(ribL);
      if (ribR) worldPropGeos.push(ribR);
    }
    // Wide concrete foundation buttress & dark observation deck glazing near top of inclined tower
    pushProp(unitBox, 0xcbd2da, x + 102, baseY, z, 28, 30, 32);
    pushProp(unitBox, 0x16202a, x + 6, baseY + 150, z, 11, 8, 18, 0, 0, 0.62);

    // 14 Taut Steel Roof Suspension Cables fanning from the leaning tower apex down to the stadium roof ring!
    const apex = [x - 2, baseY + 159, z];
    for (let k = 0; k < 14; k++) {
      const ang = -Math.PI * 0.75 + (k / 13) * Math.PI * 1.5;
      const tx = x + Math.cos(ang) * bowlRx * 0.66;
      const tz = z + Math.sin(ang) * bowlRz * 0.66;
      const cab = bakeStrutBetween(apex, [tx, baseY + bowlH + 3.5, tz], 0.36, 0x8d97a3, 4);
      if (cab) worldPropGeos.push(cab);
    }
    redBeacons.push([x - 4, baseY + 168.5, z, 0.60]);
    heroExclusions.push({ x, z, r: 128 });
    heroExclusions.push({ x: x + 92, z, r: 46 });
    buildingColliders.push({ x, z, r: 85, topY: baseY + 166 });
  }

  // 1F. MONT-ROYAL CROSS (Perched cleanly on the existing ~230 m ASL summit ridge behind Downtown Montreal!)
  {
    const x = -1980, z = -9200;
    const baseY = getTerrainHeight(x, z) - 1.5;
    const crossH = 44;
    const armY = baseY + 31;
    const armHalf = 11.5;
    // Concrete plinth + crisp open-lattice steel cross frame facing downtown (+Z / southeast)
    pushProp(unitBox, 0x9aa2ab, x, baseY, z, 6.5, 3.0, 6.5);
    const mastL = bakeStrutBetween([x - 1.3, baseY + 2, z], [x - 0.7, baseY + crossH, z], 0.42, 0xcad2dc, 5);
    const mastR = bakeStrutBetween([x + 1.3, baseY + 2, z], [x + 0.7, baseY + crossH, z], 0.42, 0xcad2dc, 5);
    const armT  = bakeStrutBetween([x - armHalf, armY + 1.0, z], [x + armHalf, armY + 1.0, z], 0.38, 0xcad2dc, 5);
    const armB  = bakeStrutBetween([x - armHalf, armY - 1.0, z], [x + armHalf, armY - 1.0, z], 0.38, 0xcad2dc, 5);
    [mastL, mastR, armT, armB].forEach((g) => { if (g) worldPropGeos.push(g); });
    // Subtle white evening/night LED illumination along the Mont-Royal Cross!
    for (let h = 6; h <= crossH; h += 6.5) steadyGlows.push([x, baseY + h, z + 0.8, 0.96, 0.98, 1.0, 1.35]);
    for (let ax = -armHalf; ax <= armHalf; ax += 4.6) {
      if (Math.abs(ax) > 1.5) steadyGlows.push([x + ax, armY, z + 0.8, 0.96, 0.98, 1.0, 1.25]);
    }
  }

  // =========================================================================
  // 2. ICONIC MONTREAL BRIDGES (Samuel De Champlain Bridge + Jacques-Cartier Bridge!)
  // =========================================================================

  // Helper to append a paved multi-lane bridge roadway directly into shared `roadPos/Norm/Uv/Idx`
  const pushBridgeDeck = (xStart, xEnd, zCenter, deckY, deckW) => {
    const len = xEnd - xStart;
    const halfW = deckW * 0.5;
    const vSpan = len / 38.0;
    const base = roadPos.length / 3;
    roadPos.push(
      xStart, deckY, zCenter - halfW,
      xStart, deckY, zCenter + halfW,
      xEnd,   deckY, zCenter - halfW,
      xEnd,   deckY, zCenter + halfW
    );
    roadNorm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    roadUv.push(0.06, 0, 0.94, 0, 0.06, vSpan, 0.94, vSpan);
    roadIdx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  };

  // 2A. SAMUEL DE CHAMPLAIN BRIDGE (z = -1520, x = -220..3940 — Signature White 170 m Tuning-Fork Pylon + Stay Cables!)
  {
    const x0 = -220, x1 = 3940, bz = -1520;
    const deckY = WATER_LEVEL + 20.0; // 26.0 m ASL
    const len = x1 - x0;
    const cx = (x0 + x1) * 0.5;
    const pylonX = 1480;

    // Aerodynamic twin-box concrete/steel bridge superstructure + Jersey median + outer white concrete barriers
    pushProp(unitBox, 0x8e98a4, cx, deckY - 3.6, bz, len, 3.5, 28.0);
    pushProp(unitBox, 0xcad2da, cx, deckY, bz - 13.6, len, 1.3, 0.9);
    pushProp(unitBox, 0xcad2da, cx, deckY, bz + 13.6, len, 1.3, 0.9);
    pushProp(unitBox, 0xbec7d0, cx, deckY, bz, len, 1.15, 0.85); // Center Jersey median barrier
    pushBridgeDeck(x0, x1, bz, deckY + 0.06, 25.6);

    // Sculpted V-shaped twin-column concrete approach piers rooted deeply underwater (y = -16 m!)
    for (let px = x0 + 90; px <= x1 - 90; px += 165) {
      if (Math.abs(px - pylonX) < 175) continue;
      pushProp(unitBox, 0x9aa4ae, px, deckY - 6.2, bz, 5.2, 3.2, 26.0);
      const legA = bakeStrutBetween([px, -16, bz - 5.5], [px, deckY - 4.5, bz - 10.5], 2.1, 0x8c96a1, 6);
      const legB = bakeStrutBetween([px, -16, bz + 5.5], [px, deckY - 4.5, bz + 10.5], 2.1, 0x8c96a1, 6);
      if (legA) worldPropGeos.push(legA);
      if (legB) worldPropGeos.push(legB);
    }

    // SIGNATURE WHITE TUNING-FORK MAIN PYLON (170 m above water -> y = 176 m!)
    // Twin massive submerged caissons + curved lower A-legs straddling deck -> slender vertical tuning-fork upper mast!
    pushProp(unitBox, 0xb8c2cc, pylonX, -16, bz - 16.5, 16, deckY + 16, 9);
    pushProp(unitBox, 0xb8c2cc, pylonX, -16, bz + 16.5, 16, deckY + 16, 9);
    const pylonCurves = [
      // [y, halfSpreadZ, radius]
      [deckY - 2,   16.5, 3.6],
      [deckY + 34,  15.0, 3.3],
      [deckY + 72,   9.6, 2.9],
      [deckY + 106,  6.2, 2.6],
      [deckY + 148,  5.6, 2.3],
      [deckY + 162,  5.6, 2.0]
    ];
    for (let s = 0; s < pylonCurves.length - 1; s++) {
      const [yA, zA, rA] = pylonCurves[s];
      const [yB, zB] = pylonCurves[s + 1];
      for (const side of [-1, 1]) {
        const seg = bakeStrutBetween([pylonX, yA, bz + side * zA], [pylonX, yB, bz + side * zB], rA, 0xedf2f7, 7);
        if (seg) worldPropGeos.push(seg);
      }
    }
    // Clean white structural horizontal cross-ties inside the tuning-fork mast
    [deckY + 26, deckY + 72, deckY + 114, deckY + 150].forEach((ty, idx) => {
      const span = idx === 0 ? 31 : idx === 1 ? 19.5 : 12.2;
      pushProp(unitBox, 0xe2e8f0, pylonX, ty, bz, 4.2, 3.4, span);
    });

    // Asymmetric Fan of 28 Taut White Steel Stay Cables (Main West Span 310 m + Back East Span 210 m!)
    for (let c = 1; c <= 14; c++) {
      const t = c / 14;
      const anchorY = deckY + 62 + t * 88;
      const anchorZ = t < 0.35 ? 10.5 - t * 11 : 5.8;
      const westX = pylonX - 38 - c * 22;
      const eastX = pylonX + 34 + c * 15;
      for (const side of [-1, 1]) {
        const cw = bakeStrutBetween([pylonX, anchorY, bz + side * anchorZ], [westX, deckY + 0.5, bz + side * 13.0], 0.30, 0xe6edf5, 4);
        const ce = bakeStrutBetween([pylonX, anchorY, bz + side * anchorZ], [eastX, deckY + 0.5, bz + side * 13.0], 0.30, 0xe6edf5, 4);
        if (cw) worldPropGeos.push(cw);
        if (ce) worldPropGeos.push(ce);
      }
    }
    redBeacons.push([pylonX, deckY + 164.0, bz - 5.6, 0.33]);
    redBeacons.push([pylonX, deckY + 164.0, bz + 5.6, 0.33]);

    // Bridge deck sodium/LED streetlights
    for (let lx = x0 + 60; lx <= x1 - 60; lx += 95) {
      lampPos.push(lx, deckY + 8.0, bz);
      lampCol.push(1.0, 0.90, 0.68);
    }
  }

  // 2B. JACQUES-CARTIER BRIDGE (z = -2950, x = 1040..2760 — Classic Arched Steel Cantilever Truss Silhouette!)
  {
    const x0 = 1040, x1 = 2760, bz = -2950;
    const deckY = WATER_LEVEL + 21.0; // 27.0 m ASL
    const len = x1 - x0;
    const cx = (x0 + x1) * 0.5; // 1900
    const trussHalfZ = 11.4;
    const steelHex = 0x5c6d70; // Weathered historic steel blue-green grey!
    const steelLight = 0x708285;

    // Steel deck girder + roadway + stone/concrete river piers
    pushProp(unitBox, 0x4a5560, cx, deckY - 3.0, bz, len, 2.9, 22.8);
    pushProp(unitBox, 0x8e99a4, cx, deckY, bz - 11.0, len, 1.1, 0.7);
    pushProp(unitBox, 0x8e99a4, cx, deckY, bz + 11.0, len, 1.1, 0.7);
    pushBridgeDeck(x0, x1, bz, deckY + 0.06, 20.6);

    // Massive weathered limestone/concrete river piers (2 main cantilever tower piers + approach piers)
    const pierXs = [1040, 1260, 1460, 1660, 2140, 2340, 2540, 2760];
    pierXs.forEach((px) => {
      const isMain = px === 1660 || px === 2140;
      pushProp(unitBox, 0x8c8a83, px, -16, bz, isMain ? 14 : 8, deckY + 14.5, isMain ? 29 : 24);
    });

    // Iconic Sweeping Cantilever Upper Chord Profile (peaks cleanly at x = 1660 & x = 2140, graceful suspended arch between!)
    const jcProfileY = (x) => {
      const dC = Math.abs(x - cx);
      if (dC <= 240) {
        // Main center cantilever span: towers at dC=240 (y=+58 m), dipping to suspended center arch (+34 m)
        const u = dC / 240;
        return deckY + 33 + 26 * u * u;
      }
      if (dC <= 580) {
        // Tapered outer anchor cantilever spans curving smoothly back down toward approach decks!
        const u = (dC - 240) / 340;
        return deckY + 59 * Math.pow(1 - u, 1.35) + 9 * u;
      }
      return deckY + 9.0;
    };

    const trussXs = [];
    for (let tx = 1320; tx <= 2480; tx += 48.333) trussXs.push(tx);

    for (let i = 0; i < trussXs.length - 1; i++) {
      const xa = trussXs[i], xb = trussXs[i + 1];
      const ya = jcProfileY(xa), yb = jcProfileY(xb);
      for (const side of [-1, 1]) {
        const zs = bz + side * trussHalfZ;
        // Top sweeping chord, vertical steel web post, and diagonal Warren truss bracing
        const topC = bakeStrutBetween([xa, ya, zs], [xb, yb, zs], 0.92, steelHex, 5);
        const vert = bakeStrutBetween([xa, deckY, zs], [xa, ya, zs], 0.72, steelHex, 5);
        const diag = bakeStrutBetween(
          i % 2 === 0 ? [xa, deckY, zs] : [xa, ya, zs],
          i % 2 === 0 ? [xb, yb, zs] : [xb, deckY, zs],
          0.52, steelLight, 4
        );
        if (topC) worldPropGeos.push(topC);
        if (vert) worldPropGeos.push(vert);
        if (diag) worldPropGeos.push(diag);
      }
      // Overhead lateral steel wind-bracing tie beam linking north & south trusses
      const crossTop = bakeStrutBetween([xa, ya, bz - trussHalfZ], [xa, ya, bz + trussHalfZ], 0.58, steelHex, 4);
      if (crossTop) worldPropGeos.push(crossTop);

      // Subtle dusk/night signature Jacques-Cartier architectural LED lights along main steel truss!
      if (i % 2 === 0 && ya > deckY + 14) {
        steadyGlows.push([xa, ya + 1.2, bz - trussHalfZ, 0.74, 0.90, 1.0, 0.95]);
        steadyGlows.push([xa, ya + 1.2, bz + trussHalfZ, 0.74, 0.90, 1.0, 0.95]);
      }
    }
    // Red aviation obstruction beacons atop the two main cantilever steel towers
    redBeacons.push([1660, jcProfileY(1660) + 3.5, bz, 0.15]);
    redBeacons.push([2140, jcProfileY(2140) + 3.5, bz, 0.65]);

    for (let lx = x0 + 70; lx <= x1 - 70; lx += 105) {
      lampPos.push(lx, deckY + 7.5, bz);
      lampCol.push(1.0, 0.88, 0.62);
    }
  }

  // =========================================================================
  // 3. QUEBEC AUTOROUTE OVERHEAD GREEN GANTRY SIGNS & 3D OVERPASS ENGINEERING
  // Aligned strictly onto the smooth Quebec Autoroutes (A-15, A-10, A-40, A-50, A-134) — ZERO orphan signs!
  // =========================================================================
  const gantrySpecs = [
    // Autoroute 15 Mirabel Airport Expressway heading north/south
    { x: 860,   z: 4200,  yaw:  0.00, span: 26, signIdx: 0 },
    // Autoroute 15 West Valley Corridor & Décarie approach
    { x: -1450, z: 450,   yaw:  0.04, span: 30, signIdx: 0 },
    { x: -1460, z: -2650, yaw: -0.22, span: 30, signIdx: 1 },
    // Autoroute 13 Chomedey / Laval & Saint-Laurent Expressway
    { x: -2680, z: 2450,  yaw:  0.06, span: 28, signIdx: 0 },
    { x: -2640, z: -2950, yaw: -0.10, span: 28, signIdx: 1 },
    // Autoroute 40 Metropolitan Westbound
    { x: -2150, z: -3720, yaw:  1.57, span: 28, signIdx: 2 },
    // Autoroute 10 / Samuel De Champlain Bridge West Approach
    { x: -680,  z: -1680, yaw:  1.05, span: 28, signIdx: 1 },
    // Autoroute 132 East Shore toward Olympic Park & CYSK
    { x: 3680,  z: -2680, yaw: -0.62, span: 28, signIdx: 2 },
    { x: 4135,  z: 950,   yaw:  0.02, span: 28, signIdx: 2 },
    // Autoroute 440 / Taschereau East Corridor
    { x: 2480,  z: 3920,  yaw:  0.00, span: 26, signIdx: 2 },
    // Autoroute 50 Eastbound & Westbound approaching Mirabel Airport (clear of runway approach splay!)
    { x: -860,  z: 5060,  yaw:  1.57, span: 30, signIdx: 0 },
    { x: 1640,  z: 5060,  yaw:  1.57, span: 30, signIdx: 0 },
    // Boulevard des Laurentides Southern Ring Expressway
    { x: 1680,  z: 6250,  yaw:  1.57, span: 26, signIdx: 2 },
    // Autoroute 134 / Jacques-Cartier North Approach
    { x: 1032,  z: -3350, yaw:  0.02, span: 25, signIdx: 3 }
  ];

  const signGeos = [];
  const signTex = createQuebecHighwaySignAtlas();
  gantrySpecs.forEach((gt) => {
    const gy = sampleRoadGroundY(gt.x, gt.z);
    if (gy <= WATER_LEVEL + 1.5) return;
    const hPost = 9.2;
    const halfSpan = gt.span * 0.5;
    const cos = Math.cos(gt.yaw), sin = Math.sin(gt.yaw);
    const toW = (lx, ly, lz) => [gt.x + lx * cos + lz * sin, gy + ly, gt.z - lx * sin + lz * cos];

    // Galvanized steel dual-leg overhead truss gantry spanning autoroute (merges into worldPropGeos = 0 extra calls!)
    const pL = bakeStrutBetween(toW(-halfSpan, -0.5, 0), toW(-halfSpan, hPost, 0), 0.36, 0x9aa4b0, 6);
    const pR = bakeStrutBetween(toW( halfSpan, -0.5, 0), toW( halfSpan, hPost, 0), 0.36, 0x9aa4b0, 6);
    const bTop = bakeStrutBetween(toW(-halfSpan, hPost, 0), toW(halfSpan, hPost, 0), 0.30, 0xa8b2be, 6);
    const bBot = bakeStrutBetween(toW(-halfSpan, hPost - 1.4, 0), toW(halfSpan, hPost - 1.4, 0), 0.26, 0xa8b2be, 6);
    [pL, pR, bTop, bBot].forEach((g) => { if (g) worldPropGeos.push(g); });

    // Double-sided dark-green Quebec MTQ sign panel centered over the travel lanes!
    const col = gt.signIdx % 2;
    const row = Math.floor(gt.signIdx / 2);
    const u0 = col * 0.5 + 0.004, u1 = (col + 1) * 0.5 - 0.004;
    const v1 = 1.0 - row * 0.5 - 0.004, v0 = 1.0 - (row + 1) * 0.5 + 0.004;

    const panel = new THREE.BoxGeometry(11.6, 3.8, 0.32);
    const pg = panel.index ? panel.toNonIndexed() : panel;
    if (panel.index) panel.dispose();
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(gt.x, gy + hPost - 0.6, gt.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, gt.yaw, 0)),
      new THREE.Vector3(1, 1, 1)
    );
    pg.applyMatrix4(m);
    const uv = pg.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    }
    const cleanSign = new THREE.BufferGeometry();
    cleanSign.setAttribute('position', pg.attributes.position);
    cleanSign.setAttribute('normal', pg.attributes.normal);
    cleanSign.setAttribute('uv', pg.attributes.uv);
    pg.dispose();
    signGeos.push(cleanSign);
  });

  let gantrySignMesh = null;
  if (signGeos.length > 0 && signTex) {
    const mergedSigns = mergeGeometries(signGeos, false);
    signGeos.forEach((g) => g.dispose());
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      roughness: 0.42,
      metalness: 0.14,
      emissive: 0x0b3b24,
      emissiveMap: signTex,
      emissiveIntensity: 0.25
    });
    gantrySignMesh = new THREE.Mesh(mergedSigns, signMat);
    gantrySignMesh.frustumCulled = false;
    gantrySignMesh.matrixAutoUpdate = false;
    gantrySignMesh.updateMatrix();
    worldRoot.add(gantrySignMesh);
  }

  // 3D Concrete Highway Overpasses, Piers & High-Mast Interchange Luminaires at Major Greater Montreal Interchanges (0 extra draw calls!)
  const overpassSpecs = [
    // Autoroute 15 / Champlain West Approach Interchange
    { x: -950,  z: -1880, yaw: 0.42, len: 135, width: 24, clearH: 7.5 },
    // Autoroute 15 / Autoroute 40 Metropolitan Décarie Stack Interchange
    { x: -1580, z: -3720, yaw: 1.57, len: 148, width: 26, clearH: 7.8 },
    // Autoroute 40 / Autoroute 134 Jacques-Cartier North / CYAB Interchange
    { x: 1024,  z: -3720, yaw: 1.57, len: 145, width: 24, clearH: 7.6 },
    // Autoroute 132 / Jacques-Cartier East / CYPR Interchange
    { x: 3420,  z: -2950, yaw: 0.35, len: 130, width: 23, clearH: 7.4 },
    // Autoroute 50 / Mirabel CYMX Airport South Trumpet Interchange
    { x: 860,   z: 5060,  yaw: 1.57, len: 145, width: 26, clearH: 7.6 },
    // Autoroute 50 / Autoroute 15 Laval-Mirabel Interchange
    { x: -1420, z: 5060,  yaw: 1.57, len: 145, width: 26, clearH: 7.6 },
    // Autoroute 50 / Autoroute 13 West Mirabel Interchange
    { x: -2680, z: 5060,  yaw: 1.57, len: 140, width: 25, clearH: 7.5 },
    // Autoroute 50 / Autoroute 440 Brossard East Interchange
    { x: 2480,  z: 4680,  yaw: 0.04, len: 138, width: 24, clearH: 7.5 },
    // Autoroute 13 / Boulevard Saint-Martin Laval Interchange
    { x: -2680, z: 1280,  yaw: 0.04, len: 132, width: 24, clearH: 7.4 },
    // Boulevard des Laurentides / Autoroute 440 South Ring Interchange
    { x: 2460,  z: 6250,  yaw: 1.57, len: 136, width: 24, clearH: 7.4 }
  ];
  overpassSpecs.forEach((ov) => {
    const gy = sampleRoadGroundY(ov.x, ov.z);
    if (gy <= WATER_LEVEL + 2.0) return;
    const deckY = gy + ov.clearH;
    const cos = Math.cos(ov.yaw), sin = Math.sin(ov.yaw);
    // Concrete box-girder overpass span + tapered ramps + cylindrical piers!
    pushProp(unitBox, 0x9aa3ad, ov.x, deckY - 1.8, ov.z, ov.width, 1.9, ov.len * 0.56, 0, ov.yaw, 0);
    pushProp(unitBox, 0x454d57, ov.x, deckY + 0.12, ov.z, ov.width - 1.6, 0.18, ov.len * 0.56, 0, ov.yaw, 0);
    pushProp(unitBox, 0xcbd2da, ov.x, deckY + 0.2, ov.z, 0.75, 1.05, ov.len * 0.56, 0, ov.yaw, 0);
    // Concrete abutments & dual piers supporting the central overpass span
    [-ov.len * 0.24, ov.len * 0.24].forEach((oz) => {
      const px = ov.x + oz * sin;
      const pz = ov.z + oz * cos;
      pushProp(unitBox, 0x8f98a2, px, gy - 1.5, pz, ov.width * 0.92, ov.clearH + 0.4, 3.2, 0, ov.yaw, 0);
    });
    [-ov.len * 0.46, ov.len * 0.46].forEach((oz) => {
      const dir = Math.sign(oz);
      const px = ov.x + oz * sin;
      const pz = ov.z + oz * cos;
      const slopePitch = dir * 0.115;
      pushProp(unitBox, 0x89929c, px, gy + ov.clearH * 0.42, pz, ov.width, 1.9, ov.len * 0.46, slopePitch, ov.yaw, 0);
    });
    // Dual 28 m high-mast interchange luminaire towers + warm sodium lighting
    pushProp(unitBox, 0x76808c, ov.x + 32, gy, ov.z - 28, 0.76, 28, 0.76);
    pushProp(unitBox, 0x76808c, ov.x - 32, gy, ov.z + 28, 0.76, 28, 0.76);
    lampPos.push(ov.x + 32, gy + 28.6, ov.z - 28, ov.x - 32, gy + 28.6, ov.z + 28);
    lampCol.push(1.0, 0.88, 0.64, 1.0, 0.88, 0.64);
  });

  // =========================================================================
  // 4. GPU-ANIMATED BLINKING RED OBSTRUCTION BEACONS & DUSK ACCENTS (1 Draw Call!)
  // =========================================================================
  const createObstructionLayer = (extraRedBeacons = []) => {
    const allReds = [...redBeacons, ...extraRedBeacons];
    const total = allReds.length + steadyGlows.length;
    if (total === 0) return null;

    const posArr = new Float32Array(total * 3);
    const colArr = new Float32Array(total * 3);
    const phaseArr = new Float32Array(total);
    const sizeArr = new Float32Array(total);

    let k = 0;
    for (let i = 0; i < allReds.length; i++) {
      const [bx, by, bz, ph] = allReds[i];
      posArr[k * 3] = bx; posArr[k * 3 + 1] = by; posArr[k * 3 + 2] = bz;
      colArr[k * 3] = 1.0; colArr[k * 3 + 1] = 0.12; colArr[k * 3 + 2] = 0.14;
      phaseArr[k] = ph;
      sizeArr[k] = 15.0;
      k++;
    }
    for (let i = 0; i < steadyGlows.length; i++) {
      const [gx, gy, gz, cr, cg, cb, sc] = steadyGlows[i];
      posArr[k * 3] = gx; posArr[k * 3 + 1] = gy; posArr[k * 3 + 2] = gz;
      colArr[k * 3] = cr; colArr[k * 3 + 1] = cg; colArr[k * 3 + 2] = cb;
      phaseArr[k] = -1.0; // Negative phase = steady dusk architectural accent!
      sizeArr[k] = 13.0 * sc;
      k++;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colArr, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phaseArr, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizeArr, 1));

    const uniforms = {
      uTime: { value: 0 },
      uDusk: { value: 0.85 },
      uFogColor: { value: new THREE.Color(0xe68454) },
      uFogDensity: { value: 0.000075 }
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec3 aColor;
        attribute float aPhase;
        attribute float aSize;
        uniform float uTime;
        uniform float uDusk;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vDist;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vDist = length(mv.xyz);
          gl_Position = projectionMatrix * mv;
          #include <logdepthbuf_vertex>
          float pulse = 1.0;
          if (aPhase >= 0.0) {
            // Transport Canada aviation obstruction red beacon (~0.85 Hz smooth pulse!)
            float cyc = fract(uTime * 0.82 + aPhase);
            pulse = 0.22 + 0.78 * smoothstep(0.0, 0.14, cyc) * (1.0 - smoothstep(0.42, 0.64, cyc));
            vAlpha = (0.48 + 0.52 * uDusk) * pulse;
          } else {
            // Steady Mont-Royal Cross & Jacques-Cartier architectural LEDs at sunset/night
            vAlpha = smoothstep(0.14, 0.58, uDusk) * 0.92;
          }
          vColor = aColor;
          gl_PointSize = clamp((aSize * (0.75 + 0.45 * pulse) * 320.0) / max(vDist, 45.0), 2.2, 22.0);
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        varying vec3 vColor;
        varying float vAlpha;
        varying float vDist;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r2 = dot(p, p);
          if (r2 > 1.0) discard;
          float core = exp(-r2 * 5.2);
          float halo = exp(-r2 * 1.9) * 0.42;
          float fogAtten = exp(-pow(vDist * uFogDensity * 0.75, 2.0));
          gl_FragColor = vec4(vColor * (core + halo) * 1.35, (core + halo) * vAlpha * fogAtten);
          #include <logdepthbuf_fragment>
        }
      `
    });

    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.matrixAutoUpdate = false;
    pts.updateMatrix();
    worldRoot.add(pts);
    return { mesh: pts, uniforms };
  };

  // =========================================================================
  // 5. ZERO-LAG GPU VERTEX-ANIMATED FLOWING HIGHWAY TRAFFIC (1 Draw Call!)
  // Streams twin warm-white headlights & ruby-red taillights along Quebec autoroutes & BOTH bridges!
  // =========================================================================
  const createTrafficLayer = (highwayPaths) => {
    const starts = [];
    const ends = [];
    const phases = [];
    const speeds = [];
    const isTail = [];

    const pushLanePair = (p0, p1, laneOffset, forward, baseSpeedMps, spacingM) => {
      const dx = p1[0] - p0[0], dz = p1[2] - p0[2];
      const len = Math.hypot(dx, dz);
      if (len < 65) return;
      const nx = -dz / len, nz = dx / len;
      const count = Math.max(1, Math.min(28, Math.round(len / spacingM)));
      const sPt = forward ? p0 : p1;
      const ePt = forward ? p1 : p0;
      const sideSign = forward ? 1 : -1;

      for (let i = 0; i < count; i++) {
        const ph = (i / count + hash2(i * 3.7, len * 0.01) * (0.55 / count)) % 1.0;
        const spd = (baseSpeedMps * (0.86 + hash2(len, i * 5.1) * 0.28)) / len; // cycles/sec
        // Emit crisp twin headlight/taillight pair (±0.85 m lateral car width!)
        for (const lampOff of [-0.85, 0.85]) {
          const lat = sideSign * laneOffset + lampOff;
          starts.push(sPt[0] + nx * lat, sPt[1] + 0.85, sPt[2] + nz * lat);
          ends.push(ePt[0] + nx * lat, ePt[1] + 0.85, ePt[2] + nz * lat);
          phases.push(ph);
          speeds.push(spd);
          isTail.push(forward ? 0.0 : 1.0); // Outbound = white headlights, Inbound = red taillights (both visible from air!)
        }
      }
    };

    // Bridges: dense iconic twin-stream traffic across Champlain & Jacques-Cartier!
    pushLanePair([-220, WATER_LEVEL + 20.1, -1520], [3940, WATER_LEVEL + 20.1, -1520], 5.6, true,  28.5, 165);
    pushLanePair([-220, WATER_LEVEL + 20.1, -1520], [3940, WATER_LEVEL + 20.1, -1520], 5.6, false, 27.0, 175);
    pushLanePair([1040, WATER_LEVEL + 21.1, -2950], [2760, WATER_LEVEL + 21.1, -2950], 4.8, true,  24.0, 165);
    pushLanePair([1040, WATER_LEVEL + 21.1, -2950], [2760, WATER_LEVEL + 21.1, -2950], 4.8, false, 23.0, 175);

    // Arterial Quebec Autoroutes & Major Metropolitan Expressways (dense flowing headlights & taillights across all corridors!)
    highwayPaths.forEach((hw) => {
      if (hw.allowOverWater || hw.width < 18) return;
      const isMain = hw.width >= 25;
      const spacingA = isMain ? 125 : 185;
      const spacingB = isMain ? 135 : 195;
      for (let s = 0; s < hw.pts.length - 1; s++) {
        const [ax, az] = hw.pts[s];
        const [bx, bz] = hw.pts[s + 1];
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 65) continue;
        // Subdivide long highway segments into ~350 m chords so car lights hug rolling terrain smoothly!
        const pieces = Math.max(1, Math.ceil(segLen / 350));
        for (let p = 0; p < pieces; p++) {
          const t0 = p / pieces, t1 = (p + 1) / pieces;
          const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0;
          const x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
          const y0 = sampleRoadGroundY(x0, z0) + 1.35;
          const y1 = sampleRoadGroundY(x1, z1) + 1.35;
          if (Math.min(y0, y1) <= WATER_LEVEL + 2.0) continue;
          const laneOff = isMain ? 5.6 : 4.2;
          pushLanePair([x0, y0, z0], [x1, y1, z1], laneOff, true,  isMain ? 29.5 : 22.5, spacingA);
          pushLanePair([x0, y0, z0], [x1, y1, z1], laneOff, false, isMain ? 28.0 : 21.5, spacingB);
        }
      }
    });

    const count = phases.length;
    if (count === 0) return null;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(starts, 3));
    geo.setAttribute('aEndPos', new THREE.Float32BufferAttribute(ends, 3));
    geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
    geo.setAttribute('aSpeed', new THREE.Float32BufferAttribute(speeds, 1));
    geo.setAttribute('aIsTail', new THREE.Float32BufferAttribute(isTail, 1));

    const uniforms = {
      uTime: { value: 0 },
      uDusk: { value: 0.85 },
      uFogDensity: { value: 0.000075 }
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec3 aEndPos;
        attribute float aPhase;
        attribute float aSpeed;
        attribute float aIsTail;
        uniform float uTime;
        uniform float uDusk;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vDist;
        void main() {
          float t = fract(aPhase + uTime * aSpeed);
          vec3 wPos = mix(position, aEndPos, t);
          vec4 mv = modelViewMatrix * vec4(wPos, 1.0);
          vDist = length(mv.xyz);
          gl_Position = projectionMatrix * mv;
          #include <logdepthbuf_vertex>
          // Warm-white headlights vs crisp ruby-red taillights (subtle in bright midday, radiant at sunset & night!)
          vec3 headCol = vec3(1.0, 0.94, 0.78);
          vec3 tailCol = vec3(1.0, 0.16, 0.12);
          vColor = mix(headCol, tailCol, aIsTail);
          float edgeFade = smoothstep(0.0, 0.04, t) * smoothstep(1.0, 0.96, t);
          vAlpha = edgeFade * (0.34 + 0.66 * smoothstep(0.06, 0.58, uDusk));
          float baseSz = mix(6.8, 5.8, aIsTail);
          gl_PointSize = clamp((baseSz * 360.0) / max(vDist, 30.0), 2.2, 11.5);
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        varying vec3 vColor;
        varying float vAlpha;
        varying float vDist;
        uniform float uFogDensity;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r2 = dot(p, p);
          if (r2 > 1.0) discard;
          float g = exp(-r2 * 4.5);
          float fogAtten = exp(-pow(vDist * uFogDensity * 0.85, 2.0));
          gl_FragColor = vec4(vColor * g * 1.45, g * vAlpha * fogAtten);
          #include <logdepthbuf_fragment>
        }
      `
    });

    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.matrixAutoUpdate = false;
    pts.updateMatrix();
    worldRoot.add(pts);
    return { mesh: pts, uniforms };
  };

  unitBox.dispose();
  unitCyl.dispose();
  unitPyr.dispose();

  return {
    heroFacadeGeos,
    heroExclusions,
    pvmBeaconGroup,
    gantrySignMesh,
    createObstructionLayer,
    createTrafficLayer
  };
}
