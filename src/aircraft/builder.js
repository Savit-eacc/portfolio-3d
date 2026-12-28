import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  buildLeadingEdgeStrip,
  buildLoftedAirfoilSurface,
  buildLoftedFuselage,
  buildLoftedVerticalFin,
  buildSurfaceStrut,
  createConformingWingControlSurface,
  createTaperedHingedRudder,
  evalFuselagePoint,
  evalWingSurface,
  projectWorldYZToFuselageUV
} from './cadLofter.js';
import { buildVirtualCockpit3D } from './cockpit.js';
import { tryLoadExternalAircraftGLB } from './gltfLoader.js';
import { AIRCRAFT_SPECS } from './specs.js';

// =========================================================================
// HIGH-RESOLUTION PROCEDURAL PBR TEXTURES
// =========================================================================

/**
 * Helper to trace a smooth rounded-corner polygon in Canvas2D (used for real curved A220 cockpit panes!)
 */
function traceRoundedPoly(ctx, pts, radius = 10) {
  const n = pts.length;
  if (n < 3) return;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const vx1 = prev[0] - curr[0];
    const vy1 = prev[1] - curr[1];
    const vx2 = next[0] - curr[0];
    const vy2 = next[1] - curr[1];
    const len1 = Math.hypot(vx1, vy1) || 1;
    const len2 = Math.hypot(vx2, vy2) || 1;
    const r = Math.min(radius, len1 * 0.42, len2 * 0.42);
    const p1x = curr[0] + (vx1 / len1) * r;
    const p1y = curr[1] + (vy1 / len1) * r;
    const p2x = curr[0] + (vx2 / len2) * r;
    const p2y = curr[1] + (vy2 / len2) * r;
    if (i === 0) ctx.moveTo(p1x, p1y);
    else ctx.lineTo(p1x, p1y);
    ctx.quadraticCurveTo(curr[0], curr[1], p2x, p2y);
  }
  ctx.closePath();
}

/**
 * High-Resolution 2048x2048 Airbus A220-300 Aerospace PBR Skin Set (flipY = false!):
 * - Exact nose-to-tail orientation: v=0 (py=0) = Nose Tip (-19.00m) -> v=1 (py=2048) = Tail Cone (+19.50m)
 * - Analytically projected 4-pane Airbus A220-300 panoramic cockpit glazing cutout (`alphaMap`) + flush
 *   charcoal composite mask, silver bezel trim, micro-rivets, and zero-fringe dark edge matting
 * - Gleaming pearl-white polyurethane fuselage + cobalt/cyan Airbus belly & swept tail wave
 * - 32 oversized A220 cabin windows, passenger doors, overwing exits, upright `AIRBUS A220-300` & `C-SAVT`
 */
function createA220SkinTextures(fuselageStations) {
  const size = 2048;
  const makeCanvas = () => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  };

  const cCol = makeCanvas();
  const ctx = cCol.getContext('2d');

  const cBump = makeCanvas();
  const bCtx = cBump.getContext('2d');

  const cRough = makeCanvas();
  const rCtx = cRough.getContext('2d');

  const cAlpha = makeCanvas();
  const aCtx = cAlpha.getContext('2d');

  const cEmissive = makeCanvas();
  const eCtx = cEmissive.getContext('2d');

  // Base neutral bump, glossy polyurethane roughness (~0.18 -> RGB 46), opaque alpha, dark night emissive
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#2e2e2e';
  rCtx.fillRect(0, 0, size, size);
  aCtx.fillStyle = '#ffffff';
  aCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  // HARYANA AIRWAYS Flagship Livery:
  // Gleaming Pearl-Ivory upper fuselage & Deep Royal Heritage Emerald-Teal belly
  // separated by a sculpted Burnished Imperial Gold & Warm Marigold-Saffron dual cheatline!
  // u = 0 / 1 is belly bottom; u = 0.25 starboard; u = 0.50 dorsal crown; u = 0.75 port
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.000, '#041d19');
  grad.addColorStop(0.135, '#073029');
  grad.addColorStop(0.168, '#0c473d');
  grad.addColorStop(0.173, '#ea6d15');
  grad.addColorStop(0.178, '#c28114');
  grad.addColorStop(0.186, '#f7d572');
  grad.addColorStop(0.193, '#d9931c');
  grad.addColorStop(0.199, '#e2e8f0');
  grad.addColorStop(0.207, '#f7f9fc');
  grad.addColorStop(0.500, '#fcfdff');
  grad.addColorStop(0.793, '#f7f9fc');
  grad.addColorStop(0.801, '#e2e8f0');
  grad.addColorStop(0.807, '#d9931c');
  grad.addColorStop(0.814, '#f7d572');
  grad.addColorStop(0.822, '#c28114');
  grad.addColorStop(0.827, '#ea6d15');
  grad.addColorStop(0.832, '#0c473d');
  grad.addColorStop(0.865, '#073029');
  grad.addColorStop(1.000, '#041d19');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const zMin = fuselageStations[0].z;
  const zMax = fuselageStations[fuselageStations.length - 1].z;
  const zToPy = (z) => ((z - zMin) / (zMax - zMin)) * size;
  const uvToPx = (u, v) => [u * size, v * size];

  // Seamless Pearl-Ivory radome blending smoothly into the nose (ZERO vertical bulkhead chop!)
  // Taper the Royal Emerald belly & Imperial Gold / Saffron cheatline gracefully under the nose chin!
  const radomeEndPy = zToPy(-17.45);
  const chinFadeStartPy = zToPy(-14.60);
  const chinFadeEndPy = zToPy(-17.85);
  const drawNoseBellySweep = (dir) => {
    const xBase = dir > 0 ? 0 : size;
    const xBellyEdge = dir > 0 ? size * 0.207 : size * 0.793;
    ctx.fillStyle = '#f7f9fc';
    ctx.beginPath();
    ctx.moveTo(xBase, 0);
    ctx.lineTo(xBellyEdge, 0);
    ctx.lineTo(xBellyEdge, chinFadeStartPy);
    ctx.quadraticCurveTo(dir > 0 ? size * 0.165 : size * 0.835, zToPy(-16.65), xBase, chinFadeEndPy);
    ctx.closePath();
    ctx.fill();

    // Sculpted Warm Saffron + Burnished Imperial Gold dual ribbon hugging the curving nose belly taper!
    ctx.strokeStyle = '#ea6d15';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(dir > 0 ? size * 0.180 : size * 0.820, chinFadeStartPy);
    ctx.quadraticCurveTo(dir > 0 ? size * 0.146 : size * 0.854, zToPy(-16.65), xBase, chinFadeEndPy + 12);
    ctx.stroke();

    ctx.strokeStyle = '#d9931c';
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(dir > 0 ? size * 0.185 : size * 0.815, chinFadeStartPy);
    ctx.quadraticCurveTo(dir > 0 ? size * 0.151 : size * 0.849, zToPy(-16.65), xBase, chinFadeEndPy + 9);
    ctx.stroke();

    ctx.strokeStyle = '#fae08c';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(dir > 0 ? size * 0.186 : size * 0.814, chinFadeStartPy);
    ctx.quadraticCurveTo(dir > 0 ? size * 0.152 : size * 0.848, zToPy(-16.65), xBase, chinFadeEndPy + 9);
    ctx.stroke();
  };
  drawNoseBellySweep(1);
  drawNoseBellySweep(-1);

  // Subtle dielectric composite sheen on radome cone (no dull matte step!)
  rCtx.fillStyle = '#3a3a3a';
  rCtx.fillRect(0, 0, size, radomeEndPy);

  // Whisper-thin flush radome parting hairline seam
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.10)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, radomeEndPy);
  ctx.lineTo(size, radomeEndPy);
  ctx.stroke();
  bCtx.strokeStyle = '#727272';
  bCtx.lineWidth = 1.5;
  bCtx.beginPath();
  bCtx.moveTo(0, radomeEndPy);
  bCtx.lineTo(size, radomeEndPy);
  bCtx.stroke();

  // Delicate dielectric radome lightning diverter strips
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.30)';
  ctx.lineWidth = 1.2;
  [0.14, 0.32, 0.45, 0.55, 0.68, 0.86].forEach((uDiv) => {
    ctx.beginPath();
    ctx.moveTo(uDiv * size, 20);
    ctx.lineTo(uDiv * size, radomeEndPy - 8);
    ctx.stroke();
  });

  // Swept Royal Heritage Emerald-Teal, Warm Saffron & Burnished Imperial Gold Aft Tail Wave!
  const waveStartPy = zToPy(7.6);
  const waveCrownPy = zToPy(13.0);
  const drawTailWave = (dir) => {
    const xBase = dir > 0 ? 0 : size;
    const xEdge = dir > 0 ? size * 0.196 : size * 0.804;
    const xMid = dir > 0 ? size * 0.36 : size * 0.64;

    // Warm Marigold-Saffron leading sweep ribbon
    ctx.fillStyle = '#ea6d15';
    ctx.beginPath();
    ctx.moveTo(xEdge, waveStartPy - 48);
    ctx.quadraticCurveTo(xMid, waveStartPy + 44, size * 0.5, waveCrownPy - 46);
    ctx.lineTo(size * 0.5, size);
    ctx.lineTo(xBase, size);
    ctx.lineTo(xBase, waveStartPy - 48);
    ctx.closePath();
    ctx.fill();

    // Sculpted Burnished Imperial Gold aerodynamic wave ribbon
    const goldGrad = ctx.createLinearGradient(0, waveStartPy - 34, 0, waveCrownPy + 10);
    goldGrad.addColorStop(0.0, '#c28114');
    goldGrad.addColorStop(0.5, '#f9db7c');
    goldGrad.addColorStop(1.0, '#d9931c');
    ctx.fillStyle = goldGrad;
    ctx.beginPath();
    ctx.moveTo(xEdge, waveStartPy - 34);
    ctx.quadraticCurveTo(xMid, waveStartPy + 58, size * 0.5, waveCrownPy - 32);
    ctx.lineTo(size * 0.5, size);
    ctx.lineTo(xBase, size);
    ctx.lineTo(xBase, waveStartPy - 34);
    ctx.closePath();
    ctx.fill();

    // Fine pearl-white aerodynamic hairline accent
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(xEdge, waveStartPy - 6);
    ctx.quadraticCurveTo(xMid, waveStartPy + 86, size * 0.5, waveCrownPy - 4);
    ctx.lineTo(size * 0.5, size);
    ctx.lineTo(xBase, size);
    ctx.lineTo(xBase, waveStartPy - 6);
    ctx.closePath();
    ctx.fill();

    // Deep gleaming Royal Peacock Emerald-Teal tail body
    const tailGrad = ctx.createLinearGradient(0, waveStartPy, 0, size);
    tailGrad.addColorStop(0.0, '#105448');
    tailGrad.addColorStop(0.45, '#093830');
    tailGrad.addColorStop(1.0, '#041d18');
    ctx.fillStyle = tailGrad;
    ctx.beginPath();
    ctx.moveTo(xEdge, waveStartPy + 4);
    ctx.quadraticCurveTo(xMid, waveStartPy + 96, size * 0.5, waveCrownPy + 8);
    ctx.lineTo(size * 0.5, size);
    ctx.lineTo(xBase, size);
    ctx.lineTo(xBase, waveStartPy + 4);
    ctx.closePath();
    ctx.fill();

    // Sleek glossy clearcoat metallic tail roughness (~0.15)
    rCtx.fillStyle = '#262626';
    rCtx.beginPath();
    rCtx.moveTo(xEdge, waveStartPy);
    rCtx.quadraticCurveTo(xMid, waveStartPy + 92, size * 0.5, waveCrownPy + 6);
    rCtx.lineTo(size * 0.5, size);
    rCtx.lineTo(xBase, size);
    rCtx.closePath();
    rCtx.fill();
  };
  drawTailWave(1);
  drawTailWave(-1);

  // Fine Aerospace Aluminum-Lithium Skin Panel Frames, Longitudinal Stringer Seams & Micro-Rivet Lines!
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.068)';
  ctx.lineWidth = 1.4;
  bCtx.strokeStyle = '#686868';
  bCtx.lineWidth = 1.8;
  rCtx.strokeStyle = '#484848';
  rCtx.lineWidth = 1.4;
  for (let py = Math.round(radomeEndPy + 52); py < size - 60; py += 66) {
    ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(size, py); ctx.stroke();
    bCtx.beginPath(); bCtx.moveTo(0, py); bCtx.lineTo(size, py); bCtx.stroke();
    rCtx.beginPath(); rCtx.moveTo(0, py); rCtx.lineTo(size, py); rCtx.stroke();
    // Flush aerospace skin micro-rivet rows along circumferential frame joints
    bCtx.fillStyle = '#5c5c5c';
    for (let rx = 12; rx < size; rx += 18) {
      bCtx.fillRect(rx, py - 4, 2, 2);
      bCtx.fillRect(rx, py + 3, 2, 2);
    }
  }
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.048)';
  bCtx.strokeStyle = '#707070';
  for (let px = 96; px < size; px += 96) {
    ctx.beginPath(); ctx.moveTo(px, radomeEndPy); ctx.lineTo(px, size - 80); ctx.stroke();
    bCtx.beginPath(); bCtx.moveTo(px, radomeEndPy); bCtx.lineTo(px, size - 80); bCtx.stroke();
    bCtx.fillStyle = '#646464';
    for (let ry = Math.round(radomeEndPy + 24); ry < size - 90; ry += 22) {
      bCtx.fillRect(px - 4, ry, 2, 2);
      bCtx.fillRect(px + 3, ry, 2, 2);
    }
  }

  // =========================================================================
  // AUTHENTIC 4-PANE AIRBUS A220-300 PANORAMIC COCKPIT WINDSHIELD DESIGN!
  // Analytically projected from exact real-world (z, y) elevations onto nose loft!
  //   - 2 sweeping curved front windscreens separated by narrow raked center V-post
  //   - 2 huge curved trapezoidal-teardrop side windows behind sleek raked A-pillars
  //   - Flush charcoal composite surround mask, silver anodized retainer & micro-rivets
  //   - Zero-stairstep cubic/quadratic curved `alphaMap` cutout showing real 3D cockpit!
  // =========================================================================
  const projPt = (z, y, sideSign) => {
    const { u, v } = projectWorldYZToFuselageUV(fuselageStations, z, y, sideSign);
    return uvToPx(u, v);
  };
  const centerEdgePt = (z, sideSign, duHalf = 0.0065) => {
    const u = 0.50 - sideSign * duHalf;
    const v = (z - zMin) / (zMax - zMin);
    return uvToPx(u, v);
  };

  // Sample exact smooth polygon curves for both Front Windscreens & both Side Panoramic Windows
  // Fitted cleanly onto the sleek C²-continuous swept Airbus A220-300 nose loft!
  const buildA220FrontPane = (sideSign, expandM = 0, duPad = 0) => {
    const duCenter = Math.max(0.0012, 0.0052 - duPad);
    const pts = [];
    // Lower sill sweeping cleanly from center V-post (z=-16.72, y=1.06) out to A-pillar bottom (z=-15.65, y=1.06)
    const botSteps = 10;
    for (let i = 0; i <= botSteps; i++) {
      const t = i / botSteps;
      const z = THREE.MathUtils.lerp(-16.72 - expandM * 0.85, -15.65 + expandM * 0.35, t);
      const y = THREE.MathUtils.lerp(1.06 - expandM * 0.55, 1.08 - expandM * 0.55, t);
      if (i === 0) pts.push(centerEdgePt(z, sideSign, duCenter));
      else pts.push(projPt(z, y, sideSign));
    }
    // Swept raked A-pillar edge climbing from (z=-15.65, y=1.08) aft-and-up to (z=-14.84, y=1.74)
    const apSteps = 6;
    for (let i = 1; i <= apSteps; i++) {
      const t = i / apSteps;
      const z = THREE.MathUtils.lerp(-15.65 + expandM * 0.35, -14.84 + expandM * 0.35, t);
      const y = THREE.MathUtils.lerp(1.08 - expandM * 0.55, 1.74 + expandM * 0.55, t);
      pts.push(projPt(z, y, sideSign));
    }
    // Upper brow sweeping gracefully forward-and-inward from A-pillar top to center V-post top (z=-15.46)
    const topSteps = 8;
    for (let i = 1; i <= topSteps; i++) {
      const t = i / topSteps;
      const z = THREE.MathUtils.lerp(-14.84 + expandM * 0.35, -15.46 + expandM * 0.65, t);
      const y = THREE.MathUtils.lerp(1.74 + expandM * 0.55, 1.74 + expandM * 0.55, t);
      if (i === topSteps) pts.push(centerEdgePt(z, sideSign, duCenter));
      else pts.push(projPt(z, y, sideSign));
    }
    return pts;
  };

  const buildA220SidePane = (sideSign, expandM = 0) => {
    const pts = [];
    const botFrontZ = -15.50 - expandM * 0.35;
    const botMidZ = -14.52;
    const botAftZ = -13.78 + expandM * 0.55;
    const topAftZ = -13.98 + expandM * 0.55;
    const topFrontZ = -14.70 - expandM * 0.35;

    // Lower sill (sleek A220 rear sill upsweep!)
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const z = THREE.MathUtils.lerp(botFrontZ, botMidZ, t);
      const y = THREE.MathUtils.lerp(1.08, 1.12, t) - expandM * 0.55;
      pts.push(projPt(z, y, sideSign));
    }
    for (let i = 1; i <= 6; i++) {
      const t = i / 6;
      const z = THREE.MathUtils.lerp(botMidZ, botAftZ, t);
      const y = THREE.MathUtils.lerp(1.12, 1.24, t * t) - expandM * 0.55;
      pts.push(projPt(z, y, sideSign));
    }
    // Signature A220 sleek rounded-trapezoid rear sweep!
    for (let i = 1; i <= 5; i++) {
      const t = i / 5;
      const z = THREE.MathUtils.lerp(botAftZ, topAftZ, t);
      const y = THREE.MathUtils.lerp(1.24 - expandM * 0.55, 1.68 + expandM * 0.55, t);
      pts.push(projPt(z, y, sideSign));
    }
    // Upper brow sweeping forward to A-pillar top
    for (let i = 1; i <= 8; i++) {
      const t = i / 8;
      const z = THREE.MathUtils.lerp(topAftZ, topFrontZ, t);
      const y = THREE.MathUtils.lerp(1.68, 1.74, Math.sqrt(t)) + expandM * 0.55;
      pts.push(projPt(z, y, sideSign));
    }
    // Front A-pillar edge returning down to bottom-front
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      const z = THREE.MathUtils.lerp(topFrontZ, botFrontZ, t);
      const y = THREE.MathUtils.lerp(1.74 + expandM * 0.55, 1.08 - expandM * 0.55, t);
      pts.push(projPt(z, y, sideSign));
    }
    return pts;
  };

  // Step 1: Paint Airbus A220 unified flush charcoal-graphite composite surround mask across all 4 windows!
  const maskOuterFrontR = buildA220FrontPane(1, 0.085, 0.0064);
  const maskOuterFrontL = buildA220FrontPane(-1, 0.085, 0.0064);
  const maskOuterSideR = buildA220SidePane(1, 0.085);
  const maskOuterSideL = buildA220SidePane(-1, 0.085);

  // Unified sleek dark bandit-style flush frame surround connecting the 4 panes cleanly!
  const drawMaskShape = (targetCtx, fillColor, strokeColor = null, strokeW = 0) => {
    [maskOuterFrontR, maskOuterFrontL, maskOuterSideR, maskOuterSideL].forEach((poly) => {
      traceRoundedPoly(targetCtx, poly, 12);
      targetCtx.fillStyle = fillColor;
      targetCtx.fill();
      if (strokeColor && strokeW > 0) {
        targetCtx.strokeStyle = strokeColor;
        targetCtx.lineWidth = strokeW;
        targetCtx.stroke();
      }
    });
  };

  // Soft outer anodized aluminum trim ring + flush charcoal mask on albedo, bump, and satin-matte roughness!
  drawMaskShape(ctx, '#131924', '#64748b', 3.5);
  drawMaskShape(bCtx, '#6c6c6c', '#3c3c3c', 4.0);
  drawMaskShape(rCtx, '#8c8c8c'); // satin-matte composite window mask (~0.55 roughness)

  // Connect center V-post bridge & A-pillar bridges smoothly in charcoal so the mask reads as one aerospace assembly
  [1, -1].forEach((sideSign) => {
    const fPane = buildA220FrontPane(sideSign, 0.045, 0.0064);
    const sPane = buildA220SidePane(sideSign, 0.045);
    // Bridge across A-pillar
    ctx.fillStyle = '#131924';
    ctx.beginPath();
    ctx.moveTo(fPane[10][0], fPane[10][1]);
    ctx.lineTo(sPane[0][0], sPane[0][1]);
    ctx.lineTo(sPane[27][0], sPane[27][1]);
    ctx.lineTo(fPane[16][0], fPane[16][1]);
    ctx.closePath();
    ctx.fill();
    rCtx.fillStyle = '#8c8c8c';
    rCtx.beginPath();
    rCtx.moveTo(fPane[10][0], fPane[10][1]);
    rCtx.lineTo(sPane[0][0], sPane[0][1]);
    rCtx.lineTo(sPane[27][0], sPane[27][1]);
    rCtx.lineTo(fPane[16][0], fPane[16][1]);
    rCtx.closePath();
    rCtx.fill();
  });

  // Step 2: Paint inner chamfered titanium-silver retainer gasket, micro-rivets, and RAZOR-SHARP Alpha Cutout!
  [1, -1].forEach((sideSign) => {
    const frontGlass = buildA220FrontPane(sideSign, 0, 0);
    const sideGlass = buildA220SidePane(sideSign, 0);

    [frontGlass, sideGlass].forEach((poly, pIdx) => {
      const rCorner = pIdx === 0 ? 11 : 13;

      // Subtle brushed titanium perimeter fastener ring & pressure seal around each glass pane
      traceRoundedPoly(ctx, poly, rCorner);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 7.0;
      ctx.stroke();

      traceRoundedPoly(ctx, poly, rCorner);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Recessed inner bezel step on bumpMap
      traceRoundedPoly(bCtx, poly, rCorner);
      bCtx.strokeStyle = '#282828';
      bCtx.lineWidth = 5.5;
      bCtx.stroke();

      // Anti-fringe dark fill inside the pane area on albedo BEFORE alpha cutting!
      traceRoundedPoly(ctx, poly, rCorner);
      ctx.fillStyle = '#070e18';
      ctx.fill();

      // Cut physical smooth curved pane opening cleanly in alphaMap (#000000 = open glass!)
      traceRoundedPoly(aCtx, poly, rCorner);
      aCtx.fillStyle = '#000000';
      aCtx.fill();
    });
  });

  // =========================================================================
  // OVERSIZED A220 CABIN WINDOWS, PASSENGER DOORS, CARGO HATCHES & TYPOGRAPHY
  // Exact 3.30:1 UV-aspect compensation (circumference 175.8 px/m vs length 53.2 px/m)
  // so cabin windows are true tall A220 portrait ovals, doors are full-height & text is 1:1!
  // =========================================================================
  const UV_ASPECT = 3.30;
  const withTrueAspect = (targetCtx, cx, cy, drawFn) => {
    targetCtx.save();
    targetCtx.translate(cx, cy);
    targetCtx.scale(UV_ASPECT, 1.0);
    drawFn();
    targetCtx.restore();
  };

  const drawUprightText = (text, px, py, sideSign, font, fillStyle) => {
    ctx.save();
    // Starboard (+1, u<0.5): +lx -> -py (Nose=Right), +ly -> -px (Down) => transform(0, -1, -1, 0, px, py)
    // Port (-1, u>0.5):      +lx -> +py (Tail=Right), +ly -> +px (Down) => transform(0,  1,  1, 0, px, py)
    if (sideSign > 0) ctx.transform(0, -1, -1, 0, px, py);
    else ctx.transform(0, 1, 1, 0, px, py);
    // Compensate circumferential px/m vs longitudinal py/m so text is true 1:1 un-stretched proportions!
    ctx.scale(1.0, UV_ASPECT);
    ctx.fillStyle = fillStyle;
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };

  const drawFlankDetails = (sideSign) => {
    // Cabin window beltline at exact y = 0.80 m (u = 0.290 starboard, 0.710 port)
    const uWin = 0.50 - sideSign * 0.210;
    const xWin = uWin * size;

    // 32 Oversized Signature Airbus A220-300 Portrait Cabin Windows (0.41m tall x 0.28m wide, z = -10.50 .. +9.50 m)
    for (let i = 0; i < 32; i++) {
      if (i === 14 || i === 15) continue; // Overwing emergency exit bay
      const wz = -10.50 + i * 0.645;
      const wy = zToPy(wz);

      withTrueAspect(ctx, xWin, wy, () => {
        // Recessed brushed aluminum & dark composite surround bezel
        ctx.fillStyle = '#9aa6b5';
        ctx.beginPath(); ctx.roundRect(-11.6, -8.3, 23.2, 16.6, 5.2); ctx.fill();
        ctx.fillStyle = '#1b232e';
        ctx.beginPath(); ctx.roundRect(-10.8, -7.5, 21.6, 15.0, 4.7); ctx.fill();
        // Deep dark-tinted reflective laminated cabin glass (#060a10, zero flat tan/grey sticker look!)
        const wg = ctx.createLinearGradient(sideSign > 0 ? 10 : -10, 0, sideSign > 0 ? -10 : 10, 0);
        wg.addColorStop(0.00, '#142030');
        wg.addColorStop(0.28, '#080d14');
        wg.addColorStop(1.00, '#04070b');
        ctx.fillStyle = wg;
        ctx.beginPath(); ctx.roundRect(-9.8, -6.6, 19.6, 13.2, 4.2); ctx.fill();
        // Razor-subtle Fresnel sky glint rim along upper crown edge only
        const rx = sideSign > 0 ? 4.4 : -8.6;
        ctx.fillStyle = 'rgba(198, 224, 248, 0.22)';
        ctx.beginPath(); ctx.roundRect(rx, -4.8, 4.2, 9.6, 2.0); ctx.fill();
      });

      withTrueAspect(rCtx, xWin, wy, () => {
        rCtx.fillStyle = '#080808'; // Mirror-glossy glass roughness (~0.03)
        rCtx.beginPath(); rCtx.roundRect(-10.2, -6.9, 20.4, 13.8, 4.4); rCtx.fill();
      });
      withTrueAspect(bCtx, xWin, wy, () => {
        bCtx.fillStyle = '#242424'; // Deep recessed window pocket in bump map
        bCtx.beginPath(); bCtx.roundRect(-10.2, -6.9, 20.4, 13.8, 4.4); bCtx.fill();
      });

      // Subtle per-window warm/cool cabin interior lighting variation at sunset & night
      const litRoll = ((i * 37 + (sideSign > 0 ? 11 : 23)) % 10);
      if (litRoll > 1) {
        withTrueAspect(eCtx, xWin, wy, () => {
          eCtx.fillStyle = litRoll > 4 ? '#ffe2ad' : '#cfe8ff';
          eCtx.beginPath(); eCtx.roundRect(-9.0, -5.8, 18.0, 11.6, 3.8); eCtx.fill();
        });
      }
    }

    // Authentic Full-Height L1/R1 (z = -12.35) & L2/R2 (z = +11.40) Passenger Boarding Doors (1.68m tall x 0.84m wide)!
    [-12.35, 11.40].forEach((dz) => {
      const dy = zToPy(dz);
      const dStart = sideSign > 0 ? -66 : -22;
      const dH = 88;
      const dW = 44;

      withTrueAspect(ctx, xWin, dy, () => {
        // Flush perimeter gasket & aluminum edge trim
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.roundRect(dStart, -dW / 2, dH, dW, 7); ctx.stroke();
        // Door viewing porthole aligned at cabin window height
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath(); ctx.roundRect(-7.5, -6.5, 15, 13, 3.8); ctx.fill();
        ctx.fillStyle = '#07111e';
        ctx.beginPath(); ctx.roundRect(-6.2, -5.2, 12.4, 10.4, 3.2); ctx.fill();
        // Recessed aluminum door handle & red armed-slide safety marker
        ctx.fillStyle = '#64748b';
        ctx.fillRect(sideSign > 0 ? -24 : 14, -7, 10, 14);
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(sideSign > 0 ? 10 : -13, -12, 3, 24);
      });

      withTrueAspect(bCtx, xWin, dy, () => {
        bCtx.strokeStyle = '#303030';
        bCtx.lineWidth = 2.0;
        bCtx.beginPath(); bCtx.roundRect(dStart, -dW / 2, dH, dW, 7); bCtx.stroke();
      });

      withTrueAspect(eCtx, xWin, dy, () => {
        eCtx.fillStyle = '#ffdfa4';
        eCtx.beginPath(); eCtx.roundRect(-5.2, -4.2, 10.4, 8.4, 2.8); eCtx.fill();
      });
    });

    // Authentic Overwing Type-III Emergency Exit Hatch (1.12m tall x 0.54m wide, z = -1.15 m)
    const owPy = zToPy(-1.15);
    withTrueAspect(ctx, xWin, owPy, () => {
      const owStart = sideSign > 0 ? -42 : -18;
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.roundRect(owStart, -15, 60, 30, 5); ctx.stroke();
      ctx.fillStyle = '#07111e';
      ctx.beginPath(); ctx.roundRect(-9.5, -6.5, 19, 13, 4); ctx.fill();
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(sideSign > 0 ? 12 : -15, -5, 3, 10);
    });

    // Starboard Lower Belly Forward & Aft Cargo Bay Doors (real airliner right-side baggage holds!)
    if (sideSign > 0) {
      const xCargo = 0.145 * size;
      [-7.2, 6.4].forEach((cz) => {
        const cy = zToPy(cz);
        withTrueAspect(ctx, xCargo, cy, () => {
          ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
          ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.roundRect(-24, -34, 48, 68, 5); ctx.stroke();
          // Recessed latch handles & yellow safety alignment marks
          ctx.fillStyle = '#94a3b8';
          ctx.fillRect(-10, -22, 6, 12);
          ctx.fillRect(-10, 10, 6, 12);
          ctx.fillStyle = '#facc15';
          ctx.fillRect(16, -24, 3, 48);
        });
        withTrueAspect(bCtx, xCargo, cy, () => {
          bCtx.strokeStyle = '#383838';
          bCtx.lineWidth = 1.8;
          bCtx.beginPath(); bCtx.roundRect(-24, -34, 48, 68, 5); bCtx.stroke();
        });
      });
    }

    // Static ports & forward pitot inspection markings below cockpit side windows
    const pitotPy = zToPy(-14.60);
    const pitotPx = (0.50 - sideSign * 0.235) * size;
    withTrueAspect(ctx, pitotPx, pitotPy, () => {
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-5, -10, 10, 20);
    });

    // Crisp 1:1 Un-Stretched Flagship "HARYANA AIRWAYS" Forward Fuselage Billboard Wordmark!
    // Paired with a heritage saffron/gold/emerald wing-speed crest and burnished gold accent rule!
    const titlePx = (0.50 - sideSign * 0.148) * size;
    const titlePy = zToPy(-6.25);
    drawUprightText('HARYANA  AIRWAYS', titlePx, titlePy, sideSign, '800 25px "Instrument Sans", "Inter", "Helvetica Neue", sans-serif', '#062c25');

    // Miniature heritage wing-chevron badge right beside L1/R1 ahead of wordmark
    const crestPy = zToPy(-10.85);
    const crestPx = (0.50 - sideSign * 0.152) * size;
    withTrueAspect(ctx, crestPx, crestPy, () => {
      // Three sleek tapering saffron / imperial gold / emerald speed bars
      ctx.fillStyle = '#ea6d15';
      ctx.fillRect(sideSign > 0 ? 5.2 : -8.6, -15, 3.4, 30);
      ctx.fillStyle = '#e5a424';
      ctx.fillRect(-1.8, -17, 3.6, 34);
      ctx.fillStyle = '#0c4a3e';
      ctx.fillRect(sideSign > 0 ? -8.6 : 5.2, -13, 3.4, 26);
    });

    // Dual brushed Imperial Gold + Warm Saffron underline speed rule beneath wordmark
    const rulePx = (0.50 - sideSign * 0.175) * size;
    ctx.save();
    ctx.fillStyle = '#d9931c';
    ctx.fillRect(rulePx - 3.8, zToPy(-10.15), 6.0, zToPy(-2.35) - zToPy(-10.15));
    ctx.fillStyle = '#ea6d15';
    ctx.fillRect(rulePx + (sideSign > 0 ? -6.8 : 2.8), zToPy(-10.15), 2.6, zToPy(-2.35) - zToPy(-10.15));
    ctx.restore();

    // Crisp 1:1 Flagship Indian/Haryana Registration "VT-HRY" above aft cabin windows!
    const regPx = (0.50 - sideSign * 0.156) * size;
    const regPy = zToPy(6.95);
    drawUprightText('VT-HRY', regPx, regPy, sideSign, '700 16.5px "Inter", "Helvetica Neue", sans-serif', '#062c25');
  };
  drawFlankDetails(1);
  drawFlankDetails(-1);

  // =========================================================================
  // AUTHENTIC REAL AIRBUS A220-300 OPEN CIRCULAR MAIN WHEEL WELL CUTOUTS
  // Real A220-300 (BD-500-1A11) has NO inboard belly doors for the main gear:
  // two circular aerodynamic wheel-well openings in the Karman belly fairing
  // leave the outer main tires & hubcaps flush-exposed in flight!
  // =========================================================================
  const projectBellyXZToUV = (xVal, zVal) => {
    let idx = 0;
    while (idx < fuselageStations.length - 2 && zVal > fuselageStations[idx + 1].z) idx++;
    const sa = fuselageStations[idx];
    const sb = fuselageStations[Math.min(fuselageStations.length - 1, idx + 1)];
    const tt = Math.abs(sb.z - sa.z) > 1e-6 ? THREE.MathUtils.clamp((zVal - sa.z) / (sb.z - sa.z), 0, 1) : 0;
    const w = THREE.MathUtils.lerp(sa.w, sb.w, tt);
    const expB = THREE.MathUtils.lerp(sa.expBot || 2.0, sb.expBot || 2.0, tt);
    const normX = THREE.MathUtils.clamp(Math.abs(xVal) / Math.max(1e-4, w), 0, 0.995);
    const sinAbs = Math.pow(normX, expB * 0.5);
    const dTheta = Math.asin(THREE.MathUtils.clamp(sinAbs, 0, 1));
    const du = dTheta / (Math.PI * 2);
    const u = xVal >= 0 ? du : 1.0 - du;
    const v = THREE.MathUtils.clamp((zVal - zMin) / Math.max(1e-4, zMax - zMin), 0, 1);
    return uvToPx(u, v);
  };

  const cutBellyWheelWell = (sideSign) => {
    const cx = sideSign * 0.82;
    const cz = 1.00;
    const rHole = 0.60;
    const pts = [];
    const segs = 36;
    for (let i = 0; i < segs; i++) {
      const ang = (i / segs) * Math.PI * 2;
      pts.push(projectBellyXZToUV(cx + Math.cos(ang) * rHole, cz + Math.sin(ang) * rHole));
    }
    const traceLoop = (c) => {
      c.beginPath();
      c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
      c.closePath();
    };
    // Dark rubber seal perimeter bezel on albedo & bump
    traceLoop(ctx);
    ctx.strokeStyle = '#141920';
    ctx.lineWidth = 6.0;
    ctx.stroke();
    ctx.fillStyle = '#070a10';
    ctx.fill();

    traceLoop(bCtx);
    bCtx.strokeStyle = '#303030';
    bCtx.lineWidth = 5.0;
    bCtx.stroke();

    // True circular opening in alphaMap (#000000 = open wheel bay revealing recessed 3D bay & exposed main tires!)
    traceLoop(aCtx);
    aCtx.fillStyle = '#000000';
    aCtx.fill();
  };
  cutBellyWheelWell(-1);
  cutBellyWheelWell(1);

  const map = new THREE.CanvasTexture(cCol);
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.flipY = false;
  bumpMap.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(cRough);
  roughnessMap.flipY = false;
  roughnessMap.anisotropy = 8;

  const alphaMap = new THREE.CanvasTexture(cAlpha);
  alphaMap.flipY = false;
  alphaMap.anisotropy = 16;

  const emissiveMap = new THREE.CanvasTexture(cEmissive);
  emissiveMap.flipY = false;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 8;

  return { map, bumpMap, roughnessMap, alphaMap, emissiveMap };
}

/**
 * Procedural Dual-Zone PW1500G Fan + Spiral Spinner Atlas (left half u=0..0.5 = dark cone + white spiral;
 * right half u=0.5..1.0 = brushed dark swept titanium blades -> merges spinner + 18 fan blades into 1 draw call!)
 */
function createSpinnerSpiralTexture() {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  // Left half: dark charcoal spinner cone + crisp white Airbus safety spiral
  ctx.fillStyle = '#0c121b';
  ctx.fillRect(0, 0, 256, h);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 24;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.14);
  ctx.quadraticCurveTo(256 * 0.48, h * 0.45, 256, h * 0.88);
  ctx.stroke();
  // Right half: brushed dark titanium fan blade metal with subtle silver-titanium leading edge highlight
  const bg = ctx.createLinearGradient(256, 0, 512, h);
  bg.addColorStop(0.0, '#4d5868');
  bg.addColorStop(0.5, '#3b4452');
  bg.addColorStop(1.0, '#2a323e');
  ctx.fillStyle = bg;
  ctx.fillRect(256, 0, 256, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural 1024x512 Collins Aerospace PW1500G Forward Fan Cowl PBR Texture Set (Haryana Airways Livery!)
 * - Deep Royal Heritage Emerald-Teal composite fan cowl with Imperial Gold & Warm Saffron cheek speed bands
 * - Crisp C-duct fan cowl door seams, flush metallic latches, and authentic red ICAO intake warning chevrons
 */
function createPW1500GCowlTextures() {
  const w = 1024;
  const h = 512;
  const make = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const cCol = make();
  const ctx = cCol.getContext('2d');
  const cBump = make();
  const bCtx = cBump.getContext('2d');

  // LatheGeometry UV (flipY = false): u = circumference (0..1), v = 0 (inlet shoulder) -> 1 (reverser seam)
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.00, '#12564a'); // flush shoulder behind polished bare-aluminum inlet lip
  g.addColorStop(0.14, '#0a3a32'); // gleaming Royal Heritage Emerald-Teal composite fan cowl
  g.addColorStop(0.92, '#072d26');
  g.addColorStop(1.00, '#05211c'); // C-duct translating reverser parting lip
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  // Subtle inlet-lip parting seam (v = 0.14) & acoustic inspection ring (v = 0.54)
  [0.14, 0.54].forEach((vf, idx) => {
    const py = vf * h;
    ctx.strokeStyle = idx === 0 ? 'rgba(226, 232, 240, 0.24)' : 'rgba(226, 232, 240, 0.10)';
    ctx.lineWidth = idx === 0 ? 2.0 : 1.4;
    ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(w, py); ctx.stroke();
    bCtx.strokeStyle = idx === 0 ? '#505050' : '#6c6c6c';
    bCtx.lineWidth = idx === 0 ? 2.6 : 1.6;
    bCtx.beginPath(); bCtx.moveTo(0, py); bCtx.lineTo(w, py); bCtx.stroke();
  });

  // Top & bottom C-duct clamshell door hinge seams + flush latch recesses
  [0.0, 0.50].forEach((uf) => {
    const px = uf * w;
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.18)';
    ctx.lineWidth = 2.0;
    ctx.beginPath(); ctx.moveTo(px, h * 0.14); ctx.lineTo(px, h); ctx.stroke();
    bCtx.strokeStyle = '#4e4e4e';
    bCtx.lineWidth = 2.4;
    bCtx.beginPath(); bCtx.moveTo(px, h * 0.14); bCtx.lineTo(px, h); bCtx.stroke();
  });

  // Side cheek details (u = 0.25 outboard, u = 0.75 inboard):
  //   - Razor-slim longitudinal Burnished Imperial Gold + Warm Saffron + Pearl-Ivory accent stripes
  //   - Compact authentic red ICAO "JET INTAKE" warning triangle & arrow
  [0.25, 0.75].forEach((uf) => {
    const cx = uf * w;
    const stripeU = uf === 0.25 ? cx - 64 : cx + 50;
    ctx.fillStyle = '#f2c752';
    ctx.fillRect(stripeU, h * 0.16, 12, h * 0.82);
    ctx.fillStyle = '#ea6d15';
    ctx.fillRect(stripeU + (uf === 0.25 ? -7 : 13), h * 0.16, 5.5, h * 0.82);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(stripeU + (uf === 0.25 ? 14 : -5), h * 0.16, 3.0, h * 0.82);

    // Compact authentic red ICAO Jet Intake Warning Triangle (pointing forward toward v=0 inlet!)
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(cx, h * 0.21);
    ctx.lineTo(cx - 10, h * 0.265);
    ctx.lineTo(cx + 10, h * 0.265);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(cx - 2, h * 0.275, 4, 18);

    // Flush anodized cowling latches
    ctx.fillStyle = '#94a3b8';
    [0.36, 0.68, 0.88].forEach((vf) => {
      ctx.fillRect(cx - 38, vf * h - 3, 12, 6);
      ctx.fillRect(cx + 26, vf * h - 3, 12, 6);
    });
  });

  const map = new THREE.CanvasTexture(cCol);
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.flipY = false;
  bumpMap.anisotropy = 8;
  return { map, bumpMap };
}

/**
 * High-Resolution 1024x1024 HARYANA AIRWAYS Vertical Tail Fin Livery Texture
 * - Deep Royal Heritage Emerald-Teal vertical stabilizer
 * - Symmetrical rising Burnished Imperial Gold, Warm Saffron & Pearl-Ivory aerodynamic wing ribbons
 *   sweeping upward from the leading edge (u=0.5) toward both trailing edges (u=0 & u=1)
 * - Authentic cartographic Haryana state silhouette crest in brushed Imperial Gold inside a delicate
 *   heritage compass ring, rendered upright & un-mirrored on BOTH Port & Starboard sides!
 */
function createA220TailTexture() {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
  const bCtx = cBump.getContext('2d');
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Gleaming Deep Royal Heritage Emerald-Teal vertical stabilizer base
  const g = ctx.createLinearGradient(0, size, 0, 0);
  g.addColorStop(0.0, '#041d18');
  g.addColorStop(0.50, '#0a3d34');
  g.addColorStop(1.0, '#125a4d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Authentic simplified cartographic Haryana state outline (normalized around center 224,224 in 420x440)
  const haryanaPts = [
    [285, 40], [299, 53], [318, 67], [323, 90], [342, 96], [360, 102],
    [343, 130], [315, 168], [312, 194], [318, 215], [324, 252], [317, 270],
    [298, 272], [292, 306], [319, 317], [336, 306], [351, 323], [355, 342],
    [355, 368], [326, 386], [307, 382], [301, 400], [292, 393], [296, 362],
    [300, 346], [285, 338], [270, 360], [251, 357], [235, 342], [240, 359],
    [224, 356], [229, 380], [216, 377], [200, 370], [205, 356], [216, 345],
    [200, 322], [172, 302], [156, 260], [148, 244], [149, 223], [133, 226],
    [115, 221], [96, 208], [72, 216], [66, 203], [73, 170], [60, 166],
    [65, 148], [92, 143], [110, 158], [128, 160], [133, 192], [154, 163],
    [178, 169], [211, 170], [231, 157], [226, 140], [232, 128], [251, 131],
    [269, 120], [259, 113], [280, 94], [295, 76], [286, 55]
  ];

  // Exact vertical stabilizer stations matching `vFin` in createCadA220Model!
  // Used to analytically invert sweep, taper & cosine NACA UV spacing so the Haryana map
  // and circular heritage compass ring stand 100% plumb-vertical & un-sheared in 3D world space!
  const vFinStations = [
    { y: 1.58, z: 10.60, chord: 6.20 },
    { y: 2.25, z: 12.10, chord: 4.65 },
    { y: 5.15, z: 14.30, chord: 2.95 },
    { y: 8.05, z: 16.45, chord: 1.30 }
  ];
  const projectTailZY = (zWorld, yWorld, sideDir) => {
    let k = 0;
    while (k < vFinStations.length - 2 && yWorld > vFinStations[k + 1].y) k++;
    const a = vFinStations[k];
    const b = vFinStations[k + 1];
    const t = THREE.MathUtils.clamp((yWorld - a.y) / Math.max(1e-5, b.y - a.y), 0, 1);
    const v = (k + t) / (vFinStations.length - 1);
    const zLE = THREE.MathUtils.lerp(a.z, b.z, t);
    const chord = THREE.MathUtils.lerp(a.chord, b.chord, t);
    const cf = THREE.MathUtils.clamp((zWorld - zLE) / Math.max(0.05, chord), 0.002, 0.998);
    // Exact inverse of cosine-spaced sampleNacaAirfoil: cf = 0.5 * (1 - cos(beta))
    const frac = Math.acos(1 - 2 * cf) / Math.PI;
    const u = 0.5 + sideDir * 0.5 * frac;
    return [u * size, (1 - v) * size];
  };

  // Draw IDENTICAL aerodynamic sweeping gold/saffron ribbons & plumb-vertical Haryana crest on BOTH fin flanks!
  // Leading edge is u = 0.5 (px = 512); Port TE is u = 0 (px = 0); Starboard TE is u = 1 (px = 1024).
  [-1, 1].forEach((sideDir) => {
    const xLE = size * 0.5;
    const xTE = sideDir < 0 ? 0 : size;
    const xMid = xLE + sideDir * size * 0.25;

    // 1. Swept lower Warm Marigold-Saffron rising wing ribbon (cradles below Haryana emblem!)
    ctx.fillStyle = '#ea6d15';
    ctx.beginPath();
    ctx.moveTo(xLE, size * 0.91);
    ctx.quadraticCurveTo(xMid, size * 0.82, xTE, size * 0.65);
    ctx.lineTo(xTE, size * 0.72);
    ctx.quadraticCurveTo(xMid, size * 0.88, xLE, size * 0.97);
    ctx.closePath();
    ctx.fill();

    // 2. Primary sweeping Burnished Imperial Gold wing ribbon
    const goldWave = ctx.createLinearGradient(xLE, size * 0.86, xTE, size * 0.50);
    goldWave.addColorStop(0.0, '#c28114');
    goldWave.addColorStop(0.5, '#fae08c');
    goldWave.addColorStop(1.0, '#e09c20');
    ctx.fillStyle = goldWave;
    ctx.beginPath();
    ctx.moveTo(xLE, size * 0.80);
    ctx.quadraticCurveTo(xMid, size * 0.71, xTE, size * 0.53);
    ctx.lineTo(xTE, size * 0.625);
    ctx.quadraticCurveTo(xMid, size * 0.80, xLE, size * 0.89);
    ctx.closePath();
    ctx.fill();

    // 3. Crisp Pearl-Ivory fine speed highlight blade
    ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
    ctx.beginPath();
    ctx.moveTo(xLE, size * 0.772);
    ctx.quadraticCurveTo(xMid, size * 0.682, xTE, size * 0.502);
    ctx.lineTo(xTE, size * 0.520);
    ctx.quadraticCurveTo(xMid, size * 0.700, xLE, size * 0.790);
    ctx.closePath();
    ctx.fill();

    // 4. Plumb-Straight Vertical Flagship Imperial Gold Haryana Map Crest + True-Circle Compass Ring!
    // World-space center (yCenter=5.32 m, zCenter=15.96 m): sits cleanly inside fin with generous LE/TE margin!
    const yCenter = 5.32;
    const zCenter = 15.96;
    const drawProjectedCircle = (radiusM, strokeStyle, lineWidth) => {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      const segs = 64;
      for (let i = 0; i <= segs; i++) {
        const ang = (i / segs) * Math.PI * 2;
        const zW = zCenter - sideDir * Math.cos(ang) * radiusM;
        const yW = yCenter + Math.sin(ang) * radiusM;
        const [px, py] = projectTailZY(zW, yW, sideDir);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    };

    // Subtle concentric brushed-gold true-circle compass ring & cardinal ticks framing Haryana
    drawProjectedCircle(1.06, 'rgba(249, 219, 124, 0.44)', 3.2);
    drawProjectedCircle(0.95, 'rgba(249, 219, 124, 0.22)', 1.8);
    ctx.strokeStyle = 'rgba(249, 219, 124, 0.60)';
    ctx.lineWidth = 2.6;
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2;
      const [x0, y0] = projectTailZY(zCenter - sideDir * Math.cos(ang) * 0.95, yCenter + Math.sin(ang) * 0.95, sideDir);
      const [x1, y1] = projectTailZY(zCenter - sideDir * Math.cos(ang) * 1.13, yCenter + Math.sin(ang) * 1.13, sideDir);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }

    // Radiant golden Haryana silhouette projected in exact plumb-vertical world meters (0.0° tilt!)
    // Cartographic orientation: +dxEast -> Viewer's Right (-sideDir * Z), +dyNorth -> Straight Up (+Y)!
    const mPerUnit = 0.0052;
    const [gx0, gy0] = projectTailZY(zCenter + sideDir * 0.8, yCenter + 0.9, sideDir);
    const [gx1, gy1] = projectTailZY(zCenter - sideDir * 0.8, yCenter - 0.9, sideDir);
    const mapGrad = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
    mapGrad.addColorStop(0.0, '#fff3bf');
    mapGrad.addColorStop(0.45, '#f5c84c');
    mapGrad.addColorStop(1.0, '#cc8414');
    ctx.fillStyle = mapGrad;
    ctx.strokeStyle = '#fff9df';
    ctx.lineWidth = 3.2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    haryanaPts.forEach(([hx, hy], idx) => {
      const dxEast = (hx - 210) * mPerUnit;
      const dyNorth = -(hy - 220) * mPerUnit;
      const zW = zCenter - sideDir * dxEast;
      const yW = yCenter + dyNorth;
      const [px, py] = projectTailZY(zW, yW, sideDir);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  });

  // Subtle aerospace composite rib & spar seams
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.lineWidth = 2;
  bCtx.strokeStyle = '#6c6c6c';
  bCtx.lineWidth = 2;
  for (let y = 96; y < size; y += 128) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
    bCtx.beginPath(); bCtx.moveTo(0, y); bCtx.lineTo(size, y); bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;
  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.anisotropy = 8;
  return { map, bumpMap };
}

function createWingSkinTexture() {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
  const bCtx = cBump.getContext('2d');
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Clean factory-fresh Airbus composite light-grey polyurethane wing finish + crisp metallic leading-edge strip!
  const wg = ctx.createLinearGradient(0, 0, size, 0);
  wg.addColorStop(0.0, '#e2e8f0');
  wg.addColorStop(0.5, '#edf2f7');
  wg.addColorStop(1.0, '#e2e8f0');
  ctx.fillStyle = wg;
  ctx.fillRect(0, 0, size, size);
  // Subtle bare-aluminum thermal anti-ice leading-edge glint baked into skin (0 extra draw calls on THS!)
  ctx.fillStyle = '#cfd8e3';
  ctx.fillRect(0, 0, size * 0.06, size);
  ctx.fillRect(size * 0.94, 0, size * 0.06, size);

  // Wing box center coroguard grey protective metallic walk area
  ctx.fillStyle = '#d3dce6';
  ctx.fillRect(size * 0.38, 0, size * 0.24, size);

  // Crisp composite rib & spar panel seams
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.11)';
  ctx.lineWidth = 1.8;
  bCtx.strokeStyle = '#6a6a6a';
  bCtx.lineWidth = 2.0;
  for (let y = 0; y < size; y += 72) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
    bCtx.beginPath(); bCtx.moveTo(0, y); bCtx.lineTo(size, y); bCtx.stroke();
  }
  for (let x = 0; x < size; x += 108) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, size); ctx.stroke();
    bCtx.beginPath(); bCtx.moveTo(x, 0); bCtx.lineTo(x, size); bCtx.stroke();
  }

  // Fuel-tank inspection oval access hatches
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.24)';
  ctx.lineWidth = 1.6;
  for (let y = 110; y < size - 160; y += 144) {
    ctx.beginPath(); ctx.roundRect(size * 0.46, y, 36, 22, 8); ctx.stroke();
    bCtx.beginPath(); bCtx.roundRect(size * 0.46, y, 36, 22, 8); bCtx.stroke();
  }

  // Authentic yellow-amber overwing "NO STEP" boundary outline
  ctx.strokeStyle = 'rgba(217, 119, 6, 0.65)';
  ctx.lineWidth = 3.2;
  ctx.strokeRect(size * 0.20, size * 0.08, size * 0.15, size * 0.44);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;
  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.anisotropy = 8;
  return { map, bumpMap };
}

/**
 * Merge static untextured MeshStandardMaterial sub-meshes in an aircraft sub-group into 1 vertex-colored PBR draw call!
 * Preserves exact 3D coordinates, silhouette, and animations while cutting exterior draw calls dramatically!
 */
function mergeStaticAircraftSubgroup(rootGroup, skipSet = new Set(), roughness = 0.34, metalness = 0.44) {
  rootGroup.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(rootGroup.matrixWorld).invert();
  const vcGeos = [];
  const toRemove = [];

  const isSkipped = (obj) => {
    let cur = obj;
    while (cur && cur !== rootGroup) {
      if (skipSet.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  rootGroup.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh) return;
    if (isSkipped(obj)) return;
    const mat = obj.material;
    if (!mat || Array.isArray(mat) || !mat.isMeshStandardMaterial) return;
    if (mat.map || mat.bumpMap || mat.roughnessMap || mat.emissiveMap || mat.alphaMap || mat.transparent || mat.side === THREE.DoubleSide) return;

    const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    const relMat = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
    g.applyMatrix4(relMat);
    if (!g.attributes.normal) g.computeVertexNormals();
    const posCount = g.attributes.position.count;
    const clean = new THREE.BufferGeometry();
    clean.setAttribute('position', g.attributes.position);
    clean.setAttribute('normal', g.attributes.normal);
    const cols = new Float32Array(posCount * 3);
    const cr = mat.color.r, cg = mat.color.g, cb = mat.color.b;
    for (let i = 0; i < posCount; i++) {
      cols[i * 3] = cr;
      cols[i * 3 + 1] = cg;
      cols[i * 3 + 2] = cb;
    }
    clean.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.dispose();
    vcGeos.push(clean);
    toRemove.push(obj);
  });

  if (vcGeos.length <= 1) {
    vcGeos.forEach((g) => g.dispose());
    return;
  }
  toRemove.forEach((m) => { if (m.parent) m.parent.remove(m); });
  const merged = mergeGeometries(vcGeos, false);
  vcGeos.forEach((g) => g.dispose());
  if (merged) {
    const vcMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness,
      metalness,
      envMapIntensity: 0.90
    });
    const m = new THREE.Mesh(merged, vcMat);
    m.castShadow = false;
    m.receiveShadow = true;
    rootGroup.add(m);
  }
}

// =========================================================================
// RETRACTABLE OLEO-STRUT LANDING GEAR ASSEMBLY (EXACT HEIGHT TO GROUND!)
// =========================================================================

function createGearAssembly(restLength, numWheels = 2, wheelRadius = 0.54, isSteerable = false, doorSpec = null) {
  const unit = new THREE.Group();
  const strutMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.68, roughness: 0.28 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.96, roughness: 0.08 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.92, metalness: 0.04 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.82, roughness: 0.26 });

  const barrelLen = restLength * 0.56;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, barrelLen, 14), strutMat);
  barrel.position.y = -barrelLen / 2;
  unit.add(barrel);

  // Sculpted Landing Gear Strut Fairing Doors (authentic Airbus A220: strut-attached leg door ONLY — NO belly wheel doors!)
  if (doorSpec) {
    const doorMat = new THREE.MeshStandardMaterial({
      color: doorSpec.color || 0xe6ebf2,
      roughness: doorSpec.roughness !== undefined ? doorSpec.roughness : 0.24,
      metalness: doorSpec.metalness !== undefined ? doorSpec.metalness : 0.16
    });
    const innerRibMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.58,
      metalness: 0.35
    });
    if (doorSpec.type === 'main') {
      // Strut-mounted leg fairing door covers ONLY the upper strut leg channel (leaves the twin tires 100% exposed when retracted, just like the real Airbus A220!)
      const legDoorLen = barrelLen * 0.92; // Covers strut barrel cleanly without blocking the exposed main wheels
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.052, legDoorLen, 0.62), doorMat);
      door.position.set(doorSpec.side * 0.21, -legDoorLen * 0.50 - 0.04, 0.02);
      unit.add(door);
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.024, legDoorLen * 0.86, 0.48), innerRibMat);
      rib.position.set(doorSpec.side * 0.175, -legDoorLen * 0.50 - 0.04, 0.02);
      unit.add(rib);
    } else if (doorSpec.type === 'nose') {
      [-0.22, 0.22].forEach((dx) => {
        const nd = new THREE.Mesh(new THREE.BoxGeometry(0.036, barrelLen * 0.42, 0.46), doorMat);
        nd.position.set(dx, -barrelLen * 0.24, -0.04);
        nd.rotation.z = dx > 0 ? -0.14 : 0.14;
        unit.add(nd);
      });
    }
  }

  const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, restLength * 0.52, 8), strutMat);
  brace.position.set(0, -restLength * 0.25, -0.18);
  brace.rotation.x = 0.28;
  unit.add(brace);

  // Lower steerable / compressing bogie group
  const steerPivot = new THREE.Group();
  unit.add(steerPivot);

  const bogie = new THREE.Group();
  steerPivot.add(bogie);

  const pistonLen = restLength * 0.46;
  const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, pistonLen, 14), chromeMat);
  piston.position.y = -barrelLen - pistonLen * 0.32;
  bogie.add(piston);

  // Torque scissor links
  const lTop = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.38, 0.075), strutMat);
  lTop.position.set(0, -barrelLen + 0.04, 0.20);
  lTop.rotation.x = 0.55;
  const lBot = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.38, 0.075), strutMat);
  lBot.position.set(0, -barrelLen - 0.24, 0.20);
  lBot.rotation.x = -0.55;
  bogie.add(lTop, lBot);

  const wheelY = -restLength + wheelRadius;
  const wheelCoords =
    numWheels === 4
      ? [[-0.42, -0.58], [0.42, -0.58], [-0.42, 0.58], [0.42, 0.58]]
      : [[-0.34, 0], [0.34, 0]];

  if (numWheels === 4) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.20, 1.48), strutMat);
    beam.position.y = wheelY;
    bogie.add(beam);
  }

  const zSet = [...new Set(wheelCoords.map((w) => w[1]))];
  zSet.forEach((wz) => {
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 1.08, 10), chromeMat);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, wheelY, wz);
    bogie.add(axle);
  });

  // Merge each twin-wheel axle into 1 single spinning mesh (tire + rim + dish + hub cap -> 1 draw call per bogie!)
  const tireMeshes = [];
  const brakeHubMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.44 });
  const lugMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.90, roughness: 0.18 });
  zSet.forEach((wz) => {
    const axleWheelGrp = new THREE.Group();
    axleWheelGrp.position.set(0, wheelY, wz);
    wheelCoords.filter((w) => w[1] === wz).forEach(([wx]) => {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.30, 20), tireMat);
      tire.rotation.z = Math.PI / 2;
      tire.position.set(wx, 0, 0);
      axleWheelGrp.add(tire);

      const rim = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * 0.54, wheelRadius * 0.54, 0.315, 14), hubMat);
      rim.rotation.z = Math.PI / 2;
      rim.position.set(wx, 0, 0);
      axleWheelGrp.add(rim);

      const dish = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * 0.38, wheelRadius * 0.38, 0.328, 12), brakeHubMat);
      dish.rotation.z = Math.PI / 2;
      dish.position.set(wx, 0, 0);
      axleWheelGrp.add(dish);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * 0.17, wheelRadius * 0.17, 0.342, 10), lugMat);
      cap.rotation.z = Math.PI / 2;
      cap.position.set(wx, 0, 0);
      axleWheelGrp.add(cap);
    });
    mergeStaticAircraftSubgroup(axleWheelGrp, new Set(), 0.78, 0.14);
    bogie.add(axleWheelGrp);
    tireMeshes.push(axleWheelGrp);
  });

  if (isSteerable) {
    // Fold nose LED taxi lamps into bogie static VC merge (0 extra draw calls!)
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xfffef0, roughness: 0.15, metalness: 0.2 });
    [-0.13, 0.13].forEach((lx) => {
      const lm = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.09, 8), lampMat);
      lm.rotation.x = Math.PI / 2;
      lm.position.set(lx, -barrelLen * 0.72, -0.18);
      bogie.add(lm);
    });
  }

  // Merge static oleo strut/doors/brace in unit (skipping steerPivot) & static piston/links/axle/lamps in bogie (skipping wheels)!
  mergeStaticAircraftSubgroup(unit, new Set([steerPivot]), 0.32, 0.52);
  mergeStaticAircraftSubgroup(bogie, new Set(tireMeshes), 0.22, 0.76);

  // Forward marker for nosewheel steering direction verification
  const steerMarker = new THREE.Object3D();
  steerMarker.position.set(0, wheelY, -1.0);
  steerPivot.add(steerMarker);

  return { unit, steerPivot, bogie, tireMeshes, steerMarker };
}

let _aircraftHaloTex = null;
function getAircraftHaloTexture() {
  if (_aircraftHaloTex) return _aircraftHaloTex;
  if (typeof document === 'undefined') return null;
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0.00, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.16, 'rgba(255, 255, 255, 0.88)');
  g.addColorStop(0.40, 'rgba(255, 255, 255, 0.30)');
  g.addColorStop(0.72, 'rgba(255, 255, 255, 0.06)');
  g.addColorStop(1.00, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  _aircraftHaloTex = new THREE.CanvasTexture(c);
  _aircraftHaloTex.colorSpace = THREE.SRGBColorSpace;
  return _aircraftHaloTex;
}

function createHaloSprite(colorHex, scale = 2.6, opacity = 0.92) {
  const tex = getAircraftHaloTexture();
  if (!tex) return new THREE.Object3D();
  const mat = new THREE.SpriteMaterial({
    map: tex,
    color: colorHex,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const sp = new THREE.Sprite(mat);
  sp.scale.setScalar(scale);
  return sp;
}

let _beamFadeTex = null;
function getBeamFadeTexture() {
  if (_beamFadeTex) return _beamFadeTex;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const ctx = c.getContext('2d');
  // Cone UV: v=1 is apex (lamp origin), v=0 is far end; fade smoothly along length so beam dissolves into night air!
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0.00, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.65, 'rgba(255,255,255,0.14)');
  g.addColorStop(1.00, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 128);
  _beamFadeTex = new THREE.CanvasTexture(c);
  return _beamFadeTex;
}

function createVolumetricBeam(length = 42, tipRadius = 6.2, colorHex = 0xfff4d6) {
  const geo = new THREE.ConeGeometry(tipRadius, length, 16, 1, true);
  // Apex at local (0,0,0), base at y = -length -> rotateX(+PI/2) aims cone strictly FORWARD along -Z!
  geo.translate(0, -length * 0.5, 0);
  geo.rotateX(Math.PI / 2);
  const fadeTex = getBeamFadeTexture();
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    alphaMap: fadeTex,
    transparent: true,
    opacity: 0.08,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  return new THREE.Mesh(geo, mat);
}

function createNavLight(colorHex, radius = 0.18) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 10, 10),
    new THREE.MeshBasicMaterial({ color: colorHex })
  );
}

// =========================================================================
// 1. AIRBUS A220-300 CAD-LOFTED BUILDER
//    Exact Target Dimensions: Span 35.10 m, Length 38.71 m, Height 11.50 m
// =========================================================================
function createCadA220Model() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // 1A. 27-Station C²-Continuous Aerodynamic Airbus A220-300 Fuselage Loft
  //     Pure convex streamlined ogive nose (monotonically tapering upper contour — ZERO concave bulkhead step
  //     and ZERO bulbous radome!), cosine-clustered tangent-rounded parabolic radome tip at z = -19.00 m!
  const fuselageStations = [
    { z: -19.000, w: 0.004, hTop: 0.004, hBot: 0.004, cy: -0.490, expTop: 2.00, expBot: 2.00 }, // Smooth closed radome apex
    { z: -18.985, w: 0.105, hTop: 0.100, hBot: 0.100, cy: -0.490, expTop: 2.00, expBot: 2.00 }, // Tangent spherical tip start
    { z: -18.935, w: 0.225, hTop: 0.212, hBot: 0.213, cy: -0.482, expTop: 2.00, expBot: 2.00 },
    { z: -18.820, w: 0.375, hTop: 0.350, hBot: 0.350, cy: -0.470, expTop: 2.00, expBot: 2.00 },
    { z: -18.600, w: 0.555, hTop: 0.510, hBot: 0.510, cy: -0.450, expTop: 2.00, expBot: 2.00 },
    { z: -18.250, w: 0.765, hTop: 0.695, hBot: 0.695, cy: -0.410, expTop: 2.00, expBot: 2.02 },
    { z: -17.800, w: 0.985, hTop: 0.890, hBot: 0.880, cy: -0.350, expTop: 2.00, expBot: 2.05 },
    { z: -17.250, w: 1.205, hTop: 1.095, hBot: 1.070, cy: -0.265, expTop: 2.02, expBot: 2.10 }, // Sleek radome junction
    { z: -16.700, w: 1.385, hTop: 1.280, hBot: 1.240, cy: -0.165, expTop: 2.06, expBot: 2.16 }, // Lower windshield sill
    { z: -16.100, w: 1.535, hTop: 1.470, hBot: 1.403, cy: -0.045, expTop: 2.12, expBot: 2.22 }, // Mid raked 4-pane glass
    { z: -15.450, w: 1.645, hTop: 1.665, hBot: 1.550, cy:  0.080, expTop: 2.18, expBot: 2.28 }, // Upper windshield brow
    { z: -14.750, w: 1.715, hTop: 1.820, hBot: 1.653, cy:  0.175, expTop: 2.20, expBot: 2.32 }, // Smooth flight-deck crown
    { z: -13.950, w: 1.746, hTop: 1.900, hBot: 1.715, cy:  0.235, expTop: 2.20, expBot: 2.34 }, // Aft side-window blend
    { z: -13.100, w: 1.755, hTop: 1.925, hBot: 1.775, cy:  0.255, expTop: 2.20, expBot: 2.35 }, // 3.51 m x 3.70 m exact oval!
    { z: -12.200, w: 1.755, hTop: 1.925, hBot: 1.775, cy:  0.260, expTop: 2.20, expBot: 2.35 },
    { z:  -8.500, w: 1.755, hTop: 1.925, hBot: 1.775, cy:  0.260, expTop: 2.20, expBot: 2.35 },
    { z:  -4.200, w: 1.820, hTop: 1.925, hBot: 1.960, cy:  0.260, expTop: 2.20, expBot: 2.55 },
    { z:   0.500, w: 1.900, hTop: 1.925, hBot: 2.080, cy:  0.260, expTop: 2.20, expBot: 2.65 },
    { z:   4.600, w: 1.820, hTop: 1.925, hBot: 1.920, cy:  0.260, expTop: 2.20, expBot: 2.50 },
    { z:   7.800, w: 1.755, hTop: 1.925, hBot: 1.775, cy:  0.260, expTop: 2.20, expBot: 2.35 },
    { z:  10.800, w: 1.640, hTop: 1.800, hBot: 1.480, cy:  0.420, expTop: 2.15, expBot: 2.20 },
    { z:  13.600, w: 1.360, hTop: 1.480, hBot: 1.100, cy:  0.680, expTop: 2.10, expBot: 2.10 },
    { z:  16.300, w: 0.920, hTop: 1.000, hBot: 0.700, cy:  0.960, expTop: 2.00, expBot: 2.00 },
    { z:  18.400, w: 0.440, hTop: 0.480, hBot: 0.360, cy:  1.160, expTop: 2.00, expBot: 2.00 },
    { z:  19.500, w: 0.190, hTop: 0.200, hBot: 0.190, cy:  1.240, expTop: 2.00, expBot: 2.00 }
  ];

  const { map: skinMap, bumpMap: skinBump, roughnessMap: skinRough, alphaMap: skinAlpha, emissiveMap: skinEmissive } =
    createA220SkinTextures(fuselageStations);
  const { map: wingMap, bumpMap: wingBump } = createWingSkinTexture();
  const { map: tailMap, bumpMap: tailBump } = createA220TailTexture();

  // Studio-Grade Gleaming Aerospace Polyurethane Clearcoat PBR Materials + Micro-Rivet Relief!
  // Preserves Haryana Airways (VT-HRY) livery 100% untouched while gleaming like real painted aluminum!
  const fuselageMat = new THREE.MeshPhysicalMaterial({
    map: skinMap,
    bumpMap: skinBump,
    bumpScale: 0.017,
    roughnessMap: skinRough,
    roughness: 1.0,
    metalness: 0.10,
    clearcoat: 0.92,
    clearcoatRoughness: 0.11,
    envMapIntensity: 0.92,
    alphaMap: skinAlpha,
    alphaTest: 0.5,
    emissive: new THREE.Color(0xffdfa6),
    emissiveMap: skinEmissive,
    emissiveIntensity: 0.0
  });
  const cabinLinerMat = new THREE.MeshStandardMaterial({
    color: 0x0e141e,
    roughness: 0.92,
    metalness: 0.05,
    alphaMap: skinAlpha,
    alphaTest: 0.5,
    side: THREE.BackSide
  });
  const wingMat = new THREE.MeshStandardMaterial({
    map: wingMap,
    bumpMap: wingBump,
    bumpScale: 0.011,
    roughness: 0.28,
    metalness: 0.18,
    envMapIntensity: 0.78
  });
  // Authentic seamless Airbus A220 composite polyurethane finish on flaps & spoilers (same tone as wing skin,
  // with crisp hairline panel seams — NEVER dark contrasting bolted-on slabs!)
  const createIntegratedPanelTex = () => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#e5ebf2';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(30, 41, 59, 0.28)';
    g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, 253, 253);
    // Subtle composite stiffener rib lines matching wing skin
    g.strokeStyle = 'rgba(30, 41, 59, 0.07)';
    g.lineWidth = 1.5;
    for (let x = 64; x < 256; x += 64) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const integratedPanelMap = createIntegratedPanelTex();
  const flapMat = new THREE.MeshStandardMaterial({
    map: integratedPanelMap,
    color: 0xf4f7fb,
    roughness: 0.28,
    metalness: 0.18,
    envMapIntensity: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  const spoilerMat = new THREE.MeshStandardMaterial({
    map: integratedPanelMap,
    color: 0xf1f5f9,
    roughness: 0.28,
    metalness: 0.19,
    envMapIntensity: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  const spoilerBayMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.85,
    metalness: 0.35,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  const tailMat = new THREE.MeshStandardMaterial({
    map: tailMap,
    bumpMap: tailBump,
    bumpScale: 0.009,
    roughness: 0.18,
    metalness: 0.28,
    envMapIntensity: 0.92,
    emissive: new THREE.Color(0xdcc796),
    emissiveMap: tailMap,
    emissiveIntensity: 0.08
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xe6ebf2,
    roughness: 0.22,
    metalness: 0.10,
    envMapIntensity: 0.78
  });
  // HARYANA AIRWAYS Royal Emerald-Teal + Imperial Gold + Saffron Winglet & Rudder Livery Accent
  const createWingletLiveryTex = () => {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 512, 0, 0);
    bg.addColorStop(0.0, '#041d18');
    bg.addColorStop(0.55, '#0a3d34');
    bg.addColorStop(1.0, '#12594c');
    g.fillStyle = bg;
    g.fillRect(0, 0, 512, 512);
    // Bold Burnished Imperial Gold + Warm Saffron + Pearl-Ivory speed ribbons along curved winglet
    g.fillStyle = '#ea6d15';
    g.fillRect(0, 198, 512, 24);
    g.fillStyle = '#f2c752';
    g.fillRect(0, 226, 512, 54);
    g.fillStyle = '#f8fafc';
    g.fillRect(0, 286, 512, 14);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const wingletLiveryMat = new THREE.MeshStandardMaterial({
    map: createWingletLiveryTex(),
    roughness: 0.18,
    metalness: 0.28,
    envMapIntensity: 0.92
  });
  const cobaltMat = new THREE.MeshStandardMaterial({
    color: 0x093a32,
    roughness: 0.18,
    metalness: 0.28,
    envMapIntensity: 0.92
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdce4ee,
    roughness: 0.14,
    metalness: 0.92,
    envMapIntensity: 0.95
  });
  const titaniumMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.28, metalness: 0.86 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x141a24, roughness: 0.38, metalness: 0.72 });
  const windowFrameMat = new THREE.MeshStandardMaterial({ color: 0x111722, roughness: 0.42, metalness: 0.48 });

  // Authentic ITO Electrically-Heated Laminated Airbus A220 Dark Reflective Aviation Glazing
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x05090f,
    emissive: 0x02050a,
    emissiveIntensity: 0.12,
    roughness: 0.025,
    metalness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    iridescence: 0.28,
    iridescenceIOR: 1.44,
    envMapIntensity: 2.30,
    transparent: true,
    opacity: 0.44,
    side: THREE.DoubleSide,
    depthWrite: false
  });

  // Outer fuselage skin with smooth 2048px curved 4-pane Airbus A220 windshield alpha cutout!
  const fuselage = new THREE.Mesh(buildLoftedFuselage(fuselageStations, 72, null, false, 0), fuselageMat);
  fuselage.castShadow = true;
  fuselage.receiveShadow = true;
  body.add(fuselage);

  // Airtight Forward Nose & Flight-Deck Interior Liner (-42 mm recessed, BackSide, exact same 4-pane window opening!)
  // Seals the entire interior roof, side cheeks & nose cavity from outside so looking into the cockpit from ANY
  // 360° exterior angle NEVER sees through the aircraft hull!
  const noseLinerMask = (zMid) => zMid <= -12.20;
  const noseCabinLiner = new THREE.Mesh(buildLoftedFuselage(fuselageStations, 72, noseLinerMask, true, -0.042), cabinLinerMat);
  body.add(noseCabinLiner);

  // Aft Exterior Fuselage & Liner (z >= -13.96 m -> Tail) shown in COCKPIT view so the ENTIRE plane stays attached behind the flight deck!
  const aftMask = (zMid) => zMid >= -13.96;
  const aftFuselage = new THREE.Mesh(buildLoftedFuselage(fuselageStations, 72, aftMask, true, 0), fuselageMat);
  aftFuselage.castShadow = true;
  aftFuselage.receiveShadow = true;
  aftFuselage.visible = false;
  body.add(aftFuselage);
  const aftCabinLiner = new THREE.Mesh(buildLoftedFuselage(fuselageStations, 72, aftMask, true, -0.048), cabinLinerMat);
  aftCabinLiner.visible = false;
  body.add(aftCabinLiner);

  // Seamless compound-curved ITO aviation glass shell (-16 mm flush-recessed behind the 4 curved nose panes!)
  const a220GlassPatch = (zMid, uMid) => zMid > -17.05 && zMid < -13.55 && uMid > 0.275 && uMid < 0.725;
  const cockpitGlass = new THREE.Mesh(buildLoftedFuselage(fuselageStations, 72, a220GlassPatch, true, -0.016), glassMat);
  cockpitGlass.renderOrder = 3;
  body.add(cockpitGlass);

  // 1B. Slim Recessed Interior Window Depth Pillars (strictly recessed behind outer skin — zero bulky pipes!)
  //     + Authentic Articulated A220 Dual Windshield Wipers + Nose Pitot Probes!
  const frameGroup = new THREE.Group();
  const sampleRecessedMeridian = (u, zStart, zEnd, steps = 8, off = -0.024) => {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      pts.push(evalFuselagePoint(fuselageStations, THREE.MathUtils.lerp(zStart, zEnd, i / steps), u, off));
    }
    return pts;
  };

  // Recessed center V-post structural thickness rib (slim 16 mm profile for crisp panoramic cockpit view!)
  frameGroup.add(buildSurfaceStrut(sampleRecessedMeridian(0.500, -16.75, -15.42, 8, -0.024), 0.016, windowFrameMat));

  // Recessed swept A-pillar structural thickness ribs (Port & Starboard)
  [1, -1].forEach((sideSign) => {
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const z = THREE.MathUtils.lerp(-15.58, -14.77, t);
      const y = THREE.MathUtils.lerp(1.08, 1.74, t);
      const { u } = projectWorldYZToFuselageUV(fuselageStations, z, y, sideSign);
      pts.push(evalFuselagePoint(fuselageStations, z, u, -0.024));
    }
    frameGroup.add(buildSurfaceStrut(pts, 0.017, windowFrameMat));

    // Articulated matte-black windshield wiper parked flush along each front lower sill!
    const pMidUV = projectWorldYZToFuselageUV(fuselageStations, -16.38, 1.07, sideSign);
    const pTipUV = projectWorldYZToFuselageUV(fuselageStations, -15.98, 1.09, sideSign);
    const wPivot = evalFuselagePoint(fuselageStations, -16.72, 0.50 - sideSign * 0.020, 0.012);
    const wMid = evalFuselagePoint(fuselageStations, -16.38, pMidUV.u, 0.012);
    const wTip = evalFuselagePoint(fuselageStations, -15.98, pTipUV.u, 0.012);
    frameGroup.add(buildSurfaceStrut([wPivot, wMid, wTip], 0.0075, darkMetalMat));
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.022, 8), darkMetalMat);
    hub.position.copy(wPivot);
    frameGroup.add(hub);

    // Chrome L-shaped pitot probe & AoA vane mounted on forward nose cheek below cockpit side window!
    const pitotBase = evalFuselagePoint(fuselageStations, -14.60, 0.50 - sideSign * 0.235, 0.004);
    const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.010, 0.24, 8), chromeMat);
    pitot.rotation.x = Math.PI / 2;
    pitot.position.set(pitotBase.x + sideSign * 0.045, pitotBase.y, pitotBase.z - 0.06);
    frameGroup.add(pitot);

    const aoaBase = evalFuselagePoint(fuselageStations, -15.05, 0.50 - sideSign * 0.245, 0.004);
    const aoaVane = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.016, 0.075), chromeMat);
    aoaVane.position.set(aoaBase.x + sideSign * 0.036, aoaBase.y - 0.08, aoaBase.z);
    frameGroup.add(aoaVane);
  });
  // APU Exhaust Pipe, Dorsal Satcom & VHF Blade Antennas
  const trimGroup = new THREE.Group();
  const apuPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.21, 0.42, 16), titaniumMat);
  apuPipe.rotation.x = Math.PI / 2;
  apuPipe.position.set(0, 1.24, 19.50);
  trimGroup.add(apuPipe);

  const satcom = new THREE.Mesh(new THREE.SphereGeometry(0.50, 14, 10), whiteMat);
  satcom.scale.set(0.75, 0.40, 2.2);
  satcom.position.set(0, 2.22, 2.8);
  trimGroup.add(satcom);

  [-8.5, 6.2].forEach((az) => {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.38, 0.32), whiteMat);
    blade.position.set(0, 2.30, az);
    blade.rotation.x = -0.35;
    trimGroup.add(blade);
  });

  // Full-cross-section opaque aft cockpit pressure bulkhead seal (z = -13.55 m) inside exterior hull
  // Guarantees zero light-leak or see-through past the cockpit seats from any low/oblique front exterior angle!
  const extSealBulkMat = new THREE.MeshStandardMaterial({ color: 0x0f141d, roughness: 0.92, metalness: 0.06 });
  const extSealDisk = new THREE.Mesh(new THREE.CylinderGeometry(1.68, 1.68, 0.14, 24), extSealBulkMat);
  extSealDisk.rotation.x = Math.PI / 2;
  extSealDisk.scale.set(1.00, 1.08, 1.0);
  extSealDisk.position.set(0, 0.24, -13.55);
  trimGroup.add(extSealDisk);

  const cockpit = buildVirtualCockpit3D('a220');
  body.add(cockpit.group);

  // Merge frameGroup + trimGroup + extCockpitGroup (all exterior-only static VC details!) into ONE single draw call (-2 calls!)
  const bodyTrimGroup = new THREE.Group();
  bodyTrimGroup.add(frameGroup, trimGroup);
  body.add(bodyTrimGroup);
  body.updateMatrixWorld(true);
  const invBodyMat = new THREE.Matrix4().copy(body.matrixWorld).invert();
  const relExtMat = new THREE.Matrix4();
  // Move static untextured exterior cockpit meshes (including nested Exterior_Captain_Hasbulla) into bodyTrimGroup preserving exact transforms!
  const extStaticToMove = [];
  cockpit.extCockpitGroup.traverse((o) => {
    if (o.isMesh && o.material && o.material.isMeshStandardMaterial && !o.material.map) {
      extStaticToMove.push(o);
    }
  });
  extStaticToMove.forEach((o) => {
    relExtMat.multiplyMatrices(invBodyMat, o.matrixWorld);
    if (o.parent) o.parent.remove(o);
    relExtMat.decompose(o.position, o.quaternion, o.scale);
    bodyTrimGroup.add(o);
  });
  mergeStaticAircraftSubgroup(bodyTrimGroup, new Set(), 0.38, 0.42);

  // 1C. CAD-Lofted Supercritical NACA Wing + Curved Blended Winglets (exact tip x = ±17.55 m -> 35.10 m span!)
  //     Wrapped in Root Aeroelastic Flex Pivots (`wingFlexL` / `wingFlexR`) for authentic G-load & touchdown wing bend!
  const a220WingStations = [
    { x:  1.45, y: -0.90, z: -3.75, chord: 5.70, thickness: 0.135, camber: 0.022, twistDeg:  1.2, rollRad: 0.00 },
    { x:  5.45, y: -0.50, z: -2.05, chord: 4.15, thickness: 0.118, camber: 0.020, twistDeg:  0.4, rollRad: 0.00 },
    { x: 10.50, y:  0.02, z:  0.45, chord: 2.72, thickness: 0.102, camber: 0.018, twistDeg: -0.8, rollRad: 0.00 },
    { x: 15.70, y:  0.56, z:  3.00, chord: 1.54, thickness: 0.088, camber: 0.015, twistDeg: -2.2, rollRad: 0.00 },
    { x: 16.55, y:  0.74, z:  3.48, chord: 1.34, thickness: 0.082, camber: 0.010, twistDeg: -1.5, rollRad: 0.45 },
    { x: 17.05, y:  1.26, z:  3.90, chord: 1.10, thickness: 0.075, camber: 0.005, twistDeg:  0.0, rollRad: 1.05 },
    { x: 17.36, y:  2.02, z:  4.46, chord: 0.80, thickness: 0.070, camber: 0.000, twistDeg:  0.0, rollRad: 1.36 },
    { x: 17.50, y:  2.64, z:  4.90, chord: 0.54, thickness: 0.062, camber: 0.000, twistDeg:  0.0, rollRad: 1.44 }
  ];

  // Root-hinged aeroelastic flex groups (exact 0° at static 1G neutral; bends smoothly upward with G-load!)
  const wingFlexL = new THREE.Group();
  wingFlexL.position.set(-1.45, -0.90, 0);
  const wingInnerL = new THREE.Group();
  wingInnerL.position.set(1.45, 0.90, 0);
  wingFlexL.add(wingInnerL);

  const wingFlexR = new THREE.Group();
  wingFlexR.position.set(1.45, -0.90, 0);
  const wingInnerR = new THREE.Group();
  wingInnerR.position.set(-1.45, 0.90, 0);
  wingFlexR.add(wingInnerR);
  body.add(wingFlexL, wingFlexR);

  const wingHost = (side) => (side < 0 ? wingInnerL : wingInnerR);

  const buildA220WingSide = (side) => {
    const stations = a220WingStations.map((st) => ({ ...st, x: st.x * side, rollRad: st.rollRad * side }));
    const ordered = side > 0 ? stations : stations.slice().reverse();
    const mesh = new THREE.Mesh(buildLoftedAirfoilSurface(ordered, 18, true), wingMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  wingInnerR.add(buildA220WingSide(1));
  wingInnerL.add(buildA220WingSide(-1));

  // 8 Articulated Leading-Edge Slats + Full-Span Polished Leading-Edge Strip (slat meshes draw dynamically when fl > 0!)
  const slats = [];
  const slatSpans = [
    [1.90,  4.58], // Slat 1 (inboard of engine pylon)
    [6.55,  9.55], // Slat 2 (outboard inner)
    [9.65, 12.60], // Slat 3 (outboard mid)
    [12.70, 15.55] // Slat 4 (outboard tip)
  ];
  [-1, 1].forEach((side) => {
    const host = wingHost(side);
    // Continuous polished bare-aluminum leading-edge strip along entire wing (merged into static wing trim = 0 extra calls!)
    host.add(buildLeadingEdgeStrip(a220WingStations, side, 1.50, 15.58, 0.085, chromeMat));

    slatSpans.forEach(([xIn, xOut]) => {
      const slat = createConformingWingControlSurface(a220WingStations, side, xIn, xOut, 0.0, 0.115, 'slat', chromeMat);
      slat.holder.visible = false;
      host.add(slat.holder);
      slats.push(slat);
    });

    const wlStations = a220WingStations.slice(4).map((st) => ({
      ...st,
      x: st.x * side,
      rollRad: st.rollRad * side,
      thickness: st.thickness * 1.05
    }));
    const wlOrdered = side > 0 ? wlStations : wlStations.slice().reverse();
    const wlWrap = new THREE.Mesh(buildLoftedAirfoilSurface(wlOrdered, 12, true), wingletLiveryMat);
    wlWrap.castShadow = true;
    host.add(wlWrap);
  });

  // Exact 3 Sleek Teardrop Flap-Track Fairings (Canoes) per Wing (authentic Airbus A220-300 underwing arrangement!)
  [-1, 1].forEach((side) => {
    const host = wingHost(side);
    [
      { x:  3.95, len: 2.38 },
      { x:  7.65, len: 2.02 },
      { x: 11.15, len: 1.58 }
    ].forEach((ftf) => {
      const pt = evalWingSurface(a220WingStations, ftf.x, 0.85, -1);
      const canoe = new THREE.Mesh(new THREE.SphereGeometry(0.185, 12, 8), whiteMat);
      canoe.scale.set(0.84, 0.88, ftf.len / 0.37);
      canoe.position.set(side * pt.x, pt.y - 0.13, pt.z + 0.14);
      canoe.rotation.x = -pt.twistRad;
      canoe.castShadow = true;
      host.add(canoe);
    });
  });

  // 1D. EXACT 0.000 m WING-CONFORMING CONTROL SURFACES (TRUE 3D SWEPT + DIHEDRAL HINGE AXES!)
  // Fowler Flaps (2 single-slotted panels per wing: inboard + outboard, detents 0/1/2/3/4/5!)
  const flapInL = createConformingWingControlSurface(a220WingStations, -1, 1.95, 5.32, 0.76, 1.00, 'trailing', flapMat);
  const flapOutL = createConformingWingControlSurface(a220WingStations, -1, 5.58, 11.65, 0.74, 1.00, 'trailing', flapMat);
  const flapInR = createConformingWingControlSurface(a220WingStations,  1, 1.95, 5.32, 0.76, 1.00, 'trailing', flapMat);
  const flapOutR = createConformingWingControlSurface(a220WingStations,  1, 5.58, 11.65, 0.74, 1.00, 'trailing', flapMat);
  wingInnerL.add(flapInL.holder, flapOutL.holder);
  wingInnerR.add(flapInR.holder, flapOutR.holder);

  // 10 Authentic Airbus A220 Upper-Wing Spoilers (5 per wing: 2 inboard Ground Spoilers + 3 outboard Multifunction Spoilers!)
  // Ground Spoilers (#0,#1): deploy on ground/RTO lift dump only. MFS (#2,#3,#4): roll assist + speedbrakes + lift dump!
  const spoilers = [];
  const spoilerBays = [];
  const spoilerSpans = [
    [2.20,  5.26, 0.56, 0.74, 'ground'],
    [5.58,  7.10, 0.56, 0.73, 'ground'],
    [7.16,  8.68, 0.56, 0.73, 'mfs'],
    [8.74, 10.24, 0.56, 0.73, 'mfs'],
    [10.30, 11.68, 0.55, 0.73, 'mfs']
  ];
  [-1, 1].forEach((side) => {
    const host = wingHost(side);
    spoilerSpans.forEach(([xIn, xOut, cfLE, cfTE, role]) => {
      const sp = createConformingWingControlSurface(a220WingStations, side, xIn, xOut, cfLE, cfTE, 'spoiler', spoilerMat);
      sp.role = role;
      host.add(sp.holder);
      spoilers.push(sp);

      const bay = createConformingWingControlSurface(a220WingStations, side, xIn + 0.03, xOut - 0.03, cfLE + 0.01, cfTE - 0.01, 'spoiler', spoilerBayMat);
      bay.pivot.position.y = -0.0012;
      bay.holder.visible = false;
      host.add(bay.holder);
      spoilerBays.push(bay.holder);
    });
  });

  // Outboard Ailerons (100% flush tapered wing trailing edge; Bank RIGHT -> R TE UP [rx<0], L TE DOWN [rx>0]!)
  const aileronL = createConformingWingControlSurface(a220WingStations, -1, 11.88, 15.48, 0.70, 1.00, 'trailing', wingMat);
  const aileronR = createConformingWingControlSurface(a220WingStations,  1, 11.88, 15.48, 0.70, 1.00, 'trailing', wingMat);
  wingInnerL.add(aileronL.holder);
  wingInnerR.add(aileronR.holder);

  // 1E. Authentic Pratt & Whitney PW1500G (PW1524G) Geared Turbofans (12:1 Ultra-High Bypass Collins Nacelle!)
  //     - True 1.85 m (73 in) 18-blade wide-chord swept titanium fan clearly visible inside open acoustic intake
  //     - Smoothly lofted 2.32 m Collins composite cowl + polished bare-aluminum inlet lip + inboard strake
  //     - Concentric cold bypass duct cavity + brushed Inconel core nozzle + signature long pointed exhaust plug
  //     - Sculpted close-coupled over-cowl underwing pylon with bare-titanium aft thermal boat-tail fairing!
  const fanRotors = [];
  const reverserSleeves = [];
  const exhaustGlows = [];
  const spinnerSwirlMat = new THREE.MeshStandardMaterial({
    map: createSpinnerSpiralTexture(),
    roughness: 0.28,
    metalness: 0.40
  });
  const { map: cowlMap, bumpMap: cowlBump } = createPW1500GCowlTextures();
  const cowlMat = new THREE.MeshStandardMaterial({
    map: cowlMap,
    bumpMap: cowlBump,
    bumpScale: 0.008,
    roughness: 0.20,
    metalness: 0.10,
    envMapIntensity: 0.82
  });
  const revCowlMat = new THREE.MeshStandardMaterial({
    color: 0x093830,
    roughness: 0.21,
    metalness: 0.26,
    envMapIntensity: 0.88
  });
  const lipAlumMat = new THREE.MeshStandardMaterial({
    color: 0xe8eff7,
    roughness: 0.20,
    metalness: 0.92,
    envMapIntensity: 1.15
  });
  const intakeLinerMat = new THREE.MeshStandardMaterial({
    color: 0x222832,
    roughness: 0.78,
    metalness: 0.22
  });
  const fanRotorMat = new THREE.MeshStandardMaterial({
    map: createSpinnerSpiralTexture(),
    roughness: 0.28,
    metalness: 0.72,
    envMapIntensity: 1.02
  });
  const inconelMat = new THREE.MeshStandardMaterial({
    color: 0x8a909b,
    roughness: 0.32,
    metalness: 0.72,
    envMapIntensity: 0.88
  });

  // Custom twisted wide-chord swept PW1500G fan blade geometry (exact 0.925 m tip radius = 1.85 m / 73" fan!)
  const buildSweptFanBladeGeo = () => {
    const stations = [
      { r: 0.24, chord: 0.24, thick: 0.022, twist: 0.72, sweepZ:  0.02, leanY:  0.00 },
      { r: 0.44, chord: 0.31, thick: 0.019, twist: 0.56, sweepZ: -0.02, leanY:  0.03 },
      { r: 0.68, chord: 0.35, thick: 0.015, twist: 0.40, sweepZ: -0.05, leanY:  0.05 },
      { r: 0.915, chord: 0.32, thick: 0.010, twist: 0.28, sweepZ: -0.01, leanY: 0.03 }
    ];
    const pos = [];
    const idx = [];
    const pCount = 5; // closed diamond-airfoil blade cross-section
    stations.forEach((st) => {
      const c = Math.cos(st.twist);
      const s = Math.sin(st.twist);
      const hc = st.chord * 0.5;
      const ht = st.thick * 0.5;
      // Local blade profile in (tangential Y, axial Z)
      const prof = [
        [0, -hc],       // LE
        [ht, 0],        // suction side
        [0,  hc],       // TE
        [-ht, 0],       // pressure side
        [0, -hc]
      ];
      prof.forEach(([py, pz]) => {
        const ry = py * c - pz * s + st.leanY;
        const rz = py * s + pz * c + st.sweepZ;
        pos.push(st.r, ry, rz);
      });
    });
    for (let i = 0; i < stations.length - 1; i++) {
      const a0 = i * pCount;
      const b0 = (i + 1) * pCount;
      for (let p = 0; p < pCount - 1; p++) {
        idx.push(a0 + p, b0 + p, a0 + p + 1);
        idx.push(b0 + p, b0 + p + 1, a0 + p + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  // Pre-merge spinner cone + all 18 swept PW1500G fan blades into ONE single textured rotor geometry (1 draw call per engine!)
  const sweptBladeGeo = buildSweptFanBladeGeo();
  const mergedFanRotorGeo = (() => {
    const parts = [];
    const spGeo = new THREE.ConeGeometry(0.27, 0.62, 20);
    spGeo.rotateX(-Math.PI / 2);
    spGeo.translate(0, 0, -0.24);
    const spNon = spGeo.index ? spGeo.toNonIndexed() : spGeo;
    const spUv = spNon.attributes.uv;
    for (let i = 0; i < spUv.count; i++) spUv.setX(i, spUv.getX(i) * 0.48);
    parts.push(spNon);
    if (spNon !== spGeo) spGeo.dispose();

    for (let b = 0; b < 18; b++) {
      const g = sweptBladeGeo.clone();
      g.rotateZ((b / 18) * Math.PI * 2);
      const gn = g.index ? g.toNonIndexed() : g;
      if (gn !== g) g.dispose();
      const cnt = gn.attributes.position.count;
      const uvs = new Float32Array(cnt * 2);
      for (let i = 0; i < cnt; i++) { uvs[i * 2] = 0.75; uvs[i * 2 + 1] = 0.5; }
      gn.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      parts.push(gn);
    }
    const merged = mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    sweptBladeGeo.dispose();
    return merged;
  })();

  // Shared PW1500G Lathe Geometries (exact 1:1 true meters: 1.85 m fan, 2.33 m outer cowl, 0.71 m ground clearance!)
  // 1. Sleek Collins Forward Fan Cowl Shell (z = -2.02 inlet shoulder -> z = +0.24 C-duct reverser seam — ZERO overlap!)
  const pwOuterCowlGeo = new THREE.LatheGeometry([
    new THREE.Vector2(1.00, -2.02), // blends cleanly behind brushed-aluminum intake lip
    new THREE.Vector2(1.10, -1.78),
    new THREE.Vector2(1.155, -1.25),
    new THREE.Vector2(1.165, -0.50), // iconic plump GTF gear-housing swell (2.33 m max OD!)
    new THREE.Vector2(1.142,  0.24), // crisp C-duct translating reverser parting seam!
    new THREE.Vector2(1.060,  0.24)
  ], 36);
  pwOuterCowlGeo.rotateX(Math.PI / 2);

  // Dark internal thrust-reverser cascade grid (hidden cleanly under sleeve when stowed; exposed on reverse thrust!)
  const pwCascadeGeo = new THREE.CylinderGeometry(1.06, 1.01, 0.62, 28, 1, true);
  pwCascadeGeo.rotateX(Math.PI / 2);

  // 2. Smooth Lofted Brushed Bare-Aluminum Thermal Anti-Ice Intake Lip (no bulbous donut torus!)
  const pwLipGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.935, -1.68), // inner acoustic throat
    new THREE.Vector2(0.925, -1.94), // throat minimum (1.85 m exact!)
    new THREE.Vector2(0.945, -2.09),
    new THREE.Vector2(0.985, -2.16), // sleek rounded aerodynamic highlight
    new THREE.Vector2(1.025, -2.13),
    new THREE.Vector2(1.055, -2.02), // flush overlap onto white composite cowl
    new THREE.Vector2(1.040, -1.98)
  ], 36);
  pwLipGeo.rotateX(Math.PI / 2);

  // 3. Open-Ended Acoustic-Lined Intake Duct (winding flipped inward so FrontSide merges straight into wing/eng trim!)
  const pwIntakeDuctGeo = new THREE.CylinderGeometry(0.935, 0.930, 1.05, 32, 1, true);
  pwIntakeDuctGeo.rotateX(Math.PI / 2);
  if (pwIntakeDuctGeo.index) {
    const arr = pwIntakeDuctGeo.index.array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1]; arr[i + 1] = arr[i + 2]; arr[i + 2] = tmp;
    }
    pwIntakeDuctGeo.index.needsUpdate = true;
    pwIntakeDuctGeo.computeVertexNormals();
  }

  // 4. Seamless Pearl-White Translating Thrust-Reverser Aft Fan Cowl & Cold-Bypass Nozzle (z = +0.25 -> +1.58!)
  const pwRevSleeveGeo = new THREE.LatheGeometry([
    new THREE.Vector2(1.138, 0.25),
    new THREE.Vector2(1.135, 0.32),
    new THREE.Vector2(1.078, 0.88),
    new THREE.Vector2(0.988, 1.38),
    new THREE.Vector2(0.922, 1.58), // crisp cold-bypass nozzle exit lip
    new THREE.Vector2(0.888, 1.58),
    new THREE.Vector2(0.918, 0.90)
  ], 36);
  pwRevSleeveGeo.rotateX(Math.PI / 2);

  // 5. Concentric Inner Core Cowl + Tapered Brushed-Inconel Hot Exhaust Nozzle
  const pwCoreNozzleGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.68, 0.40),
    new THREE.Vector2(0.65, 1.30),
    new THREE.Vector2(0.61, 1.75),
    new THREE.Vector2(0.54, 2.15),
    new THREE.Vector2(0.47, 2.36), // clean circular metallic core exhaust rim
    new THREE.Vector2(0.43, 2.36),
    new THREE.Vector2(0.44, 1.90)
  ], 28);
  pwCoreNozzleGeo.rotateX(Math.PI / 2);

  // 6. Signature PW1500G Long, Sleek, Smoothly Pointed Exhaust Centerbody Cone (Tail Plug!)
  const pwExhaustPlugGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.35, 1.92),
    new THREE.Vector2(0.32, 2.22),
    new THREE.Vector2(0.24, 2.55),
    new THREE.Vector2(0.13, 2.86),
    new THREE.Vector2(0.03, 3.08),
    new THREE.Vector2(0.004, 3.14)
  ], 24);
  pwExhaustPlugGeo.rotateX(Math.PI / 2);

  [-5.65, 5.65].forEach((ex) => {
    const eng = new THREE.Group();
    // Exact close-coupled forward underwing PW1500G placement (0.71 m tarmac clearance, zero wing LE clip!)
    eng.position.set(ex, -1.58, -2.85);
    eng.rotation.x = 0.025; // authentic slight nose-up installed thrust line (+1.4°)

    // Sculpted Aerodynamic Underwing Pylon (over-cowl scarf fairing + bare-titanium aft exhaust heat-shield!)
    const pylon = new THREE.Mesh(
      buildLoftedVerticalFin([
        { y: 0.72, z: -0.95, chord: 3.30, thickness: 0.125 }, // wraps smoothly over upper cowl spine
        { y: 1.15, z:  0.25, chord: 3.95, thickness: 0.135 }, // climbs cleanly into wing LE & belly
        { y: 1.48, z:  1.05, chord: 3.55, thickness: 0.120 }  // blends into lower wing box
      ], 12),
      whiteMat
    );
    pylon.castShadow = true;
    eng.add(pylon);

    // Metallic Inconel Pylon Boat-Tail Thermal Exhaust Fairing tapering cleanly above the hot core nozzle!
    const heatShield = new THREE.Mesh(
      buildLoftedVerticalFin([
        { y: 0.56, z: 1.40, chord: 1.35, thickness: 0.14 },
        { y: 0.88, z: 1.55, chord: 1.65, thickness: 0.14 }
      ], 10),
      inconelMat
    );
    eng.add(heatShield);

    // Iconic PW1500G Inboard Nacelle Aerodynamic Vortex-Generator Chine / Strake!
    const inboardSign = ex > 0 ? -1 : 1;
    const strake = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.032, 0.92), whiteMat);
    strake.position.set(inboardSign * 1.24, 0.16, -0.82);
    strake.rotation.z = inboardSign * 0.12;
    strake.rotation.y = inboardSign * 0.07;
    eng.add(strake);

    // Outer Composite Collins Forward Cowl + Brushed Bare-Aluminum Inlet Lip + Open Acoustic Duct!
    const cowl = new THREE.Mesh(pwOuterCowlGeo, cowlMat);
    cowl.castShadow = true;
    cowl.receiveShadow = true;
    eng.add(cowl);

    const cascade = new THREE.Mesh(pwCascadeGeo, darkMetalMat);
    cascade.position.z = 0.54;
    eng.add(cascade);

    const lip = new THREE.Mesh(pwLipGeo, lipAlumMat);
    eng.add(lip);

    const intakeDuct = new THREE.Mesh(pwIntakeDuctGeo, intakeLinerMat);
    intakeDuct.position.z = -1.25;
    eng.add(intakeDuct);

    // Clean Pearl-White Translating Reverser Aft Fan Cowl (slides +0.48 m aft exposing cascade grid!)
    const revSleeve = new THREE.Mesh(pwRevSleeveGeo, revCowlMat);
    revSleeve.castShadow = true;
    revSleeve.receiveShadow = true;
    revSleeve.position.z = 0;
    eng.add(revSleeve);
    reverserSleeves.push(revSleeve);

    // Dark Bypass Guide-Vane Backing Ring strictly BEHIND the fan (z = -0.82) — gives real 3D fan depth!
    const fanBackplate = new THREE.Mesh(new THREE.CircleGeometry(0.92, 24), darkMetalMat);
    fanBackplate.rotation.y = Math.PI; // faces forward toward -Z intake!
    fanBackplate.position.z = -0.78;
    eng.add(fanBackplate);

    // 18-Blade Wide-Chord Swept Titanium PW1500G Geared Fan + White Airbus Spiral Spinner (1 single draw call!)
    const fan = new THREE.Mesh(mergedFanRotorGeo, fanRotorMat);
    fan.position.z = -1.26;
    eng.add(fan);
    fanRotors.push(fan);

    // Inner Concentric Metallic Core Exhaust Nozzle + Signature Pointed PW1500G Exhaust Centerbody Plug!
    const coreNozzle = new THREE.Mesh(pwCoreNozzleGeo, inconelMat);
    coreNozzle.castShadow = true;
    eng.add(coreNozzle);

    const plug = new THREE.Mesh(pwExhaustPlugGeo, inconelMat);
    eng.add(plug);

    // Subtle heat-plume glow strictly aft of exhaust cone
    const glow = new THREE.Mesh(
      new THREE.ConeGeometry(0.38, 1.75, 14),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.08 })
    );
    glow.rotation.x = Math.PI / 2;
    glow.position.z = 3.65;
    eng.add(glow);
    exhaustGlows.push(glow);

    wingHost(ex < 0 ? -1 : 1).add(eng);
  });

  // Collapse ALL static wing & engine trim (canoes, LE strip, pylon, lip, acoustic duct, strake, cascade, coreNozzle, plug)
  // into ONE single draw call per wing (skipping animated surfaces, fan rotors, cowls, reversers & exhaust plumes)!
  const engAnimSkip = new Set([...fanRotors, ...reverserSleeves, ...exhaustGlows]);
  const skipL = new Set([...slats.map((s) => s.holder), flapInL.holder, flapOutL.holder, aileronL.holder, ...spoilers.map((s) => s.holder), ...spoilerBays, ...engAnimSkip]);
  const skipR = new Set([...slats.map((s) => s.holder), flapInR.holder, flapOutR.holder, aileronR.holder, ...spoilers.map((s) => s.holder), ...spoilerBays, ...engAnimSkip]);
  mergeStaticAircraftSubgroup(wingInnerL, skipL, 0.24, 0.62);
  mergeStaticAircraftSubgroup(wingInnerR, skipR, 0.24, 0.62);

  // 1F. Seamless NACA Vertical Stabilizer + Exact Flush-Swept Tapered NACA Hinged Rudder!
  // Fixed fin ends cleanly along the exact swept rudder hinge line: (y=2.25, z=16.75) -> (y=8.05, z=17.75)!
  // Peak strictly at y = +8.05 m (Height = 8.05 - (-3.45) = 11.50 m exact!)
  const vFin = new THREE.Mesh(
    buildLoftedVerticalFin([
      { y: 1.58, z: 10.60, chord: 6.20, thickness: 0.088 }, // Dorsal fuselage fillet
      { y: 2.25, z: 12.10, chord: 4.65, thickness: 0.095 }, // Fin root (hinge z = 16.75)
      { y: 5.15, z: 14.30, chord: 2.95, thickness: 0.092 }, // Mid fin  (hinge z = 17.25)
      { y: 8.05, z: 16.45, chord: 1.30, thickness: 0.084 }  // Fin tip  (hinge z = 17.75)
    ], 14),
    tailMat
  );
  vFin.castShadow = true;
  vFin.receiveShadow = true;
  body.add(vFin);

  // Flush-Fitted Tapered Airfoil Hinged Rudder aligned strictly along the exact +9.73° aft hinge line!
  // Δy = 5.77 m (2.25 -> 8.02), Δz = +0.99 m (16.75 -> 17.74) => sweep angle = +atan2(0.99, 5.77) = +0.1699 rad!
  const rudderHolder = new THREE.Group();
  rudderHolder.position.set(0, 5.135, 17.245);
  rudderHolder.rotation.x = Math.atan2(0.99, 5.77); // +0.1699 rad aft sweep matches fin TE to 0.000 m!
  const rudderSpan = Math.hypot(5.77, 0.99);
  const rudder = createTaperedHingedRudder(rudderSpan, 1.48, 0.78, 0.145, 0.055, cobaltMat);
  rudderHolder.add(rudder.pivot);
  body.add(rudderHolder);

  // NACA Trimmable Horizontal Stabilizer (THS — Exact 12.30 m Span = ±6.15 m!) + Flush Conforming Elevators!
  const a220HStabStations = [
    { x: 0.52, y: 1.36, z: 14.95, chord: 2.95, thickness: 0.092, camber: -0.008, twistDeg: 0, rollRad: 0 },
    { x: 6.15, y: 2.02, z: 17.50, chord: 1.20, thickness: 0.082, camber: -0.006, twistDeg: 0, rollRad: 0 }
  ];
  const thsPivot = new THREE.Group();
  thsPivot.position.set(0, 1.48, 16.05);
  const thsInner = new THREE.Group();
  thsInner.position.set(0, -1.48, -16.05);
  thsPivot.add(thsInner);
  body.add(thsPivot);

  // Merge left & right Horizontal Stabilizer airfoils into 1 single draw call inside thsInner!
  const hStabGeoR = buildLoftedAirfoilSurface(a220HStabStations.map((st) => ({ ...st, x: st.x })), 14, true);
  const hStabGeoL = buildLoftedAirfoilSurface(a220HStabStations.map((st) => ({ ...st, x: -st.x })).reverse(), 14, true);
  const mergedHStab = mergeGeometries([hStabGeoR, hStabGeoL], false);
  hStabGeoR.dispose(); hStabGeoL.dispose();
  const hStabMesh = new THREE.Mesh(mergedHStab, wingMat);
  hStabMesh.receiveShadow = true;
  thsInner.add(hStabMesh);

  // Elevators flush-conformed along true swept+dihedral THS hinge axis (pitchCmd > 0 -> rx < 0 -> TE UP!)
  const elevatorL = createConformingWingControlSurface(a220HStabStations, -1, 0.85, 5.98, 0.66, 1.00, 'trailing', wingMat);
  const elevatorR = createConformingWingControlSurface(a220HStabStations,  1, 0.85, 5.98, 0.66, 1.00, 'trailing', wingMat);
  thsInner.add(elevatorL.holder, elevatorR.holder);

  // 1G. Retractable Tricycle Twin-Wheel Gear (BD-500-1A11: 8.00 m Track, 14.60 m Wheelbase, ±70° Nose Steer!)
  //     AUTHENTIC REAL AIRBUS A220-300 DESIGN:
  //     - Main Landing Gear has NO inboard belly wheel-well doors! Just like the real A220 (and 737/E-Jet),
  //       the main tires retract flush into circular open belly wheel wells with black aerodynamic brush-seal
  //       collars so the outer tires & brushed-aluminum hubcaps remain authentically EXPOSED in flight!
  //     - Only the Nose Landing Gear has twin hinged flush bay doors (plus small fixed strut-attached fairing on MLG leg).
  const createGearDoorSeamTex = () => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(10, 15, 24, 0.72)';
    g.lineWidth = 8;
    g.strokeRect(4, 4, 248, 248);
    g.strokeStyle = 'rgba(15, 23, 42, 0.18)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(8, 86); g.lineTo(248, 86);
    g.moveTo(8, 170); g.lineTo(248, 170);
    g.stroke();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const gearDoorsMat = new THREE.MeshStandardMaterial({
    map: createGearDoorSeamTex(),
    color: 0xffffff,
    roughness: 0.22,
    metalness: 0.16,
    envMapIntensity: 0.85,
    side: THREE.DoubleSide
  });
  // 4 small fairing panels in ONE InstancedMesh (1 draw call):
  //   0,1: Twin Flush Nose Gear Bay Doors (L/R)
  //   2,3: Outboard Under-Wing Strut Channel Covers (L/R, |x|=2.68..3.94 m — seals the wing strut slot flush in flight
  //        so ONLY the two circular belly main tires remain authentically exposed, just like the real Airbus A220!)
  const gearDoorsInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), gearDoorsMat, 4);
  gearDoorsInst.frustumCulled = false;
  body.add(gearDoorsInst);

  // Authentic Open Circular Main Wheel-Well Bays + Aerodynamic Black Rubber Brush-Seal Collars on Belly Fairing
  // True recessed 3D cylindrical bay interior behind the alphaMap cutout (ALWAYS open — NO belly main gear doors!)
  const wheelWellGroup = new THREE.Group();
  const wellWallMat = new THREE.MeshStandardMaterial({
    color: 0x0b1018,
    roughness: 0.94,
    metalness: 0.16,
    side: THREE.BackSide
  });
  const wellCapMat = new THREE.MeshStandardMaterial({
    color: 0x111824,
    roughness: 0.90,
    metalness: 0.22
  });
  const sealRingMat = new THREE.MeshStandardMaterial({
    color: 0x161a21,
    roughness: 0.88,
    metalness: 0.08
  });
  const wellStrutMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.58,
    metalness: 0.50
  });
  const mainWellCavities = new THREE.Group();
  const mainWellWalls = new THREE.Group();
  const mainStrutSlots = new THREE.Group();
  const _wallGeos = [];
  [-1, 1].forEach((side) => {
    // Deep recessed 3D circular wheel-well tub aligned flush with the alphaMap belly opening (|x|=0.82 m, tilt ±0.19 rad!)
    const wellHolder = new THREE.Group();
    wellHolder.position.set(side * 0.82, -1.725, 1.00);
    wellHolder.rotation.z = side * 0.19;

    // Open-bottom interior cylindrical wall (recessed +0.86 m UP into Karman belly fairing; merged across L/R into 1 draw call!)
    const wallGeo = new THREE.CylinderGeometry(0.61, 0.63, 0.86, 28, 1, true);
    wallGeo.translate(0, 0.43, 0);
    wallGeo.rotateZ(side * 0.19);
    wallGeo.translate(side * 0.82, -1.725, 1.00);
    _wallGeos.push(wallGeo);

    // Upper wheel-bay pressure ceiling bulkhead (visible deep inside bay when gear is extended!)
    const tubCeiling = new THREE.Mesh(new THREE.CylinderGeometry(0.63, 0.63, 0.04, 24), wellCapMat);
    tubCeiling.position.y = 0.85;
    wellHolder.add(tubCeiling);

    // Internal hydraulic lines & structural cross-ribs inside recessed bay (visible when gear is extended!)
    [-0.22, 0.0, 0.22].forEach((rz) => {
      const bayRib = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.045, 0.055), wellStrutMat);
      bayRib.position.set(0, 0.78, rz);
      wellHolder.add(bayRib);
    });

    // Aerodynamic black rubber brush-seal lip ring around the open circular belly wheel well (signature A220 detail!)
    const brushSeal = new THREE.Mesh(new THREE.TorusGeometry(0.605, 0.036, 10, 32), sealRingMat);
    brushSeal.rotation.x = Math.PI / 2;
    brushSeal.position.y = -0.012;
    wellHolder.add(brushSeal);

    mainWellCavities.add(wellHolder);

    // Narrow recessed under-wing strut channel slot (|x| = 1.48 -> 3.92 m, hidden when strut leg & trunnion covers seal flush!)
    const strutSlot = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.032, 0.54), wellCapMat);
    strutSlot.position.set(side * 2.70, -0.955, 1.00);
    strutSlot.rotation.z = side * 0.115;
    mainStrutSlots.add(strutSlot);
  });
  const mergedWallGeo = mergeGeometries(_wallGeos, false);
  _wallGeos.forEach((g) => g.dispose());
  if (mergedWallGeo) mainWellWalls.add(new THREE.Mesh(mergedWallGeo, wellWallMat));
  // Merge ALL front-side circular well ceilings, hydraulic ribs & brush seals into 1 draw call (-10 draw calls!)
  mergeStaticAircraftSubgroup(mainWellCavities, new Set(), 0.84, 0.22);
  mergeStaticAircraftSubgroup(mainStrutSlots, new Set(), 0.90, 0.20);
  wheelWellGroup.add(mainWellWalls, mainWellCavities, mainStrutSlots);

  const noseWellCavity = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.04, 2.04), wellCapMat);
  noseWellCavity.position.set(0, -1.482, -14.32);
  wheelWellGroup.add(noseWellCavity);
  body.add(wheelWellGroup);

  const _doorDummy = new THREE.Object3D();
  const _doorFinalM = new THREE.Matrix4();

  // 0,1: Twin Flush Nose Gear Bay Doors (hinged at x = ±0.35 m, y = -1.488 m -> sits flush & visible on nose belly!)
  const noseDoors = [];
  [-1, 1].forEach((side, idx) => {
    const np = new THREE.Group();
    np.position.set(side * 0.35, -1.488, -14.32);
    body.add(np);
    noseDoors.push({ pivot: np, side, instIdx: idx, offsetX: -side * 0.175, offsetY: 0, sx: 0.35, sy: 0.032, sz: 2.12 });
    gearDoorsInst.setColorAt(idx, new THREE.Color(0xe6ebf2));
  });

  // 2,3: Outboard Wing-Root Strut Channel Covers (hinged at outboard trunnion x = ±3.96 m, y = -0.82 m,
  //      matches +6.5° wing dihedral and seamlessly meets the retracted strut-attached leg door at |x|=2.68 m!)
  const wingStrutCovers = [];
  [-1, 1].forEach((side, idx) => {
    const wp = new THREE.Group();
    wp.position.set(side * 3.96, -0.82, 1.00);
    body.add(wp);
    wingStrutCovers.push({
      pivot: wp,
      side,
      instIdx: 2 + idx,
      baseTiltZ: side * 0.115,
      offsetX: -side * 0.65,
      offsetY: 0,
      sx: 1.32,
      sy: 0.034,
      sz: 0.62
    });
    gearDoorsInst.setColorAt(2 + idx, new THREE.Color(0xe6ebf2));
  });
  if (gearDoorsInst.instanceColor) gearDoorsInst.instanceColor.needsUpdate = true;

  const gearSpec = AIRCRAFT_SPECS.a220.gear.wheels;
  const gearGroup = new THREE.Group();
  const noseGear = createGearAssembly(gearSpec[0].restLength, 2, gearSpec[0].wheelRadius, true, { type: 'nose', color: 0xe6ebf2 });
  noseGear.unit.position.set(...gearSpec[0].attachPos);
  const leftGear = createGearAssembly(gearSpec[1].restLength, 2, gearSpec[1].wheelRadius, false, { type: 'main', side: -1, color: 0xe6ebf2 });
  leftGear.unit.position.set(...gearSpec[1].attachPos);
  const rightGear = createGearAssembly(gearSpec[2].restLength, 2, gearSpec[2].wheelRadius, false, { type: 'main', side: 1, color: 0xe6ebf2 });
  rightGear.unit.position.set(...gearSpec[2].attachPos);
  gearGroup.add(noseGear.unit, leftGear.unit, rightGear.unit);
  body.add(gearGroup);

  // Flush Aerodynamic Wingtip LED Nav/Strobe Housings & Anti-Collision Beacons batched into 1 single InstancedMesh (-6 draw calls!)
  const navBulbSpecs = [
    { pos: [-16.46,  0.72,  3.44], r: 0.052, hex: 0xff2233 }, // 0: Port Red Nav
    { pos: [ 16.46,  0.72,  3.44], r: 0.052, hex: 0x22ff66 }, // 1: Stbd Green Nav
    { pos: [-17.44,  2.58,  5.12], r: 0.048, hex: 0xffffff }, // 2: Port Strobe
    { pos: [ 17.44,  2.58,  5.12], r: 0.048, hex: 0xffffff }, // 3: Stbd Strobe
    { pos: [  0.00,  2.20, -1.80], r: 0.085, hex: 0xff1122 }, // 4: Top Beacon
    { pos: [  0.00, -1.82,  0.50], r: 0.085, hex: 0xff1122 }, // 5: Bottom Beacon
    { pos: [  0.00,  1.32, 19.48], r: 0.072, hex: 0xffffff }  // 6: Tail White Nav
  ];
  const navBulbInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1.0, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
    navBulbSpecs.length
  );
  navBulbInst.frustumCulled = false;
  const _navDummy = new THREE.Object3D();
  navBulbSpecs.forEach((sp, i) => {
    _navDummy.position.set(...sp.pos);
    _navDummy.rotation.set(0, 0, 0);
    _navDummy.scale.setScalar(sp.r);
    _navDummy.updateMatrix();
    navBulbInst.setMatrixAt(i, _navDummy.matrix);
    navBulbInst.setColorAt(i, new THREE.Color(sp.hex));
  });
  navBulbInst.instanceMatrix.needsUpdate = true;
  if (navBulbInst.instanceColor) navBulbInst.instanceColor.needsUpdate = true;
  body.add(navBulbInst);

  // =========================================================================
  // OPTIMIZED AIRLINER NIGHT ILLUMINATION RIG (Consolidated 6 -> 2 PointLights
  // + 1 LED Landing SpotLight for ~65% fewer per-fragment light evaluations!)
  // =========================================================================
  // 1. Centered Dorsal Tail-Logo Floodlight (illuminates vertical fin & rear fuselage smoothly!)
  const tailWashLight = new THREE.PointLight(0xfff1d6, 0, 34, 1.15);
  tailWashLight.position.set(0, 5.0, 15.6);

  // 2. Pulsing Crimson Anti-Collision Beacon Splash Light
  const beaconFlashLight = new THREE.PointLight(0xff182c, 0, 26, 1.35);
  beaconFlashLight.position.set(0, 2.95, -1.8);

  // 3. Real High-Intensity LED Landing / Taxi SpotLight illuminating runway asphalt ahead at night!
  const landingSpot = new THREE.SpotLight(0xfff6e0, 0, 240, Math.PI * 0.24, 0.62, 1.25);
  landingSpot.position.set(0, -1.75, -15.2);
  const landingTarget = new THREE.Object3D();
  landingTarget.position.set(0, -9.5, -82.0);
  body.add(tailWashLight, beaconFlashLight, landingSpot, landingTarget);
  landingSpot.target = landingTarget;

  // 6. Optical Bloom Halo Sprites, Grounded AO Contact Shadows & Volumetric Beams on sibling `effectsRoot`
  //    (keeps `model.root` CAD bounding box 100.00% pure to 0.00% dimensional error!)
  const effectsRoot = new THREE.Group();

  // Single Baked Ambient-Occlusion Ground Contact Shadow Decal (1 draw call for belly + engines + all 3 bogies!)
  // Plants the A220 firmly onto the runway tarmac with real weight at both Sunset & Midday!
  const aoShadowGroup = new THREE.Group();
  let aoShadowMat = null;
  if (typeof document !== 'undefined') {
    const cw = 256, ch = 512;
    const aoCanvas = document.createElement('canvas');
    aoCanvas.width = cw;
    aoCanvas.height = ch;
    const aCtx = aoCanvas.getContext('2d');
    aCtx.clearRect(0, 0, cw, ch);

    // Map world footprint X=[-10..+10 m] (20 m wide), Z=[-18..+18 m] (36 m long) -> (cw, ch)
    const drawAoBlob = (wx, wz, rxM, rzM, alpha) => {
      const cx = ((wx + 10) / 20) * cw;
      const cy = ((wz + 18) / 36) * ch;
      const rx = (rxM / 20) * cw;
      const ry = (rzM / 36) * ch;
      aCtx.save();
      aCtx.translate(cx, cy);
      aCtx.scale(rx, ry);
      const g = aCtx.createRadialGradient(0, 0, 0.08, 0, 0, 1.0);
      g.addColorStop(0.00, `rgba(0, 0, 0, ${alpha})`);
      g.addColorStop(0.45, `rgba(0, 0, 0, ${alpha * 0.65})`);
      g.addColorStop(0.78, `rgba(0, 0, 0, ${alpha * 0.18})`);
      g.addColorStop(1.00, 'rgba(0, 0, 0, 0.00)');
      aCtx.fillStyle = g;
      aCtx.beginPath();
      aCtx.arc(0, 0, 1.0, 0, Math.PI * 2);
      aCtx.fill();
      aCtx.restore();
    };

    drawAoBlob( 0.0,  -0.4, 4.8, 16.8, 0.36); // Fuselage belly & inner-wing shadow
    drawAoBlob(-5.65, -2.5, 2.2,  3.5, 0.34); // Port PW1500G shadow
    drawAoBlob( 5.65, -2.5, 2.2,  3.5, 0.34); // Starboard PW1500G shadow
    drawAoBlob( 0.0, -13.6, 0.95, 1.25, 0.78); // Nose twin-wheel bogie contact pocket
    drawAoBlob(-4.0,   1.0, 1.25, 1.55, 0.84); // Port main twin-wheel bogie contact pocket
    drawAoBlob( 4.0,   1.0, 1.25, 1.55, 0.84); // Starboard main twin-wheel bogie contact pocket

    const aoTex = new THREE.CanvasTexture(aoCanvas);
    aoShadowMat = new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      opacity: 1.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2
    });
    const aoGeo = new THREE.PlaneGeometry(20, 36);
    aoGeo.rotateX(-Math.PI / 2);
    const aoMesh = new THREE.Mesh(aoGeo, aoShadowMat);
    aoMesh.position.set(0, -3.368, 0);
    aoMesh.renderOrder = 3;
    aoShadowGroup.add(aoMesh);
    aoShadowGroup.userData.aoMesh = aoMesh;
  }
  effectsRoot.add(aoShadowGroup);

  // Restrict shadow-map casting strictly to primary A220 silhouette meshes (5 shadow draw calls!)
  body.traverse((obj) => {
    if (obj.isMesh) obj.castShadow = false;
  });
  fuselage.castShadow = true;
  vFin.castShadow = true;
  wingInnerL.children.forEach((c) => { if (c.isMesh && c.material === wingMat) c.castShadow = true; });
  wingInnerR.children.forEach((c) => { if (c.isMesh && c.material === wingMat) c.castShadow = true; });
  hStabMesh.castShadow = true;

  // Batched ONE-DRAW-CALL GPU Points Cloud for ALL 10 Optical Aircraft Light Halos (-9 sprite draw calls!)
  const haloSpecs = [
    { pos: [-16.46,  0.72,  3.44], col: new THREE.Color(0xff2233) }, // 0: Nav Red
    { pos: [ 16.46,  0.72,  3.44], col: new THREE.Color(0x22ff66) }, // 1: Nav Green
    { pos: [-17.44,  2.58,  5.12], col: new THREE.Color(0xffffff) }, // 2: Strobe L
    { pos: [ 17.44,  2.58,  5.12], col: new THREE.Color(0xffffff) }, // 3: Strobe R
    { pos: [  0.00,  2.20, -1.80], col: new THREE.Color(0xff1e2d) }, // 4: Beacon Top
    { pos: [  0.00, -1.82,  0.50], col: new THREE.Color(0xff1e2d) }, // 5: Beacon Bot
    { pos: [  0.00,  1.32, 19.48], col: new THREE.Color(0xfff8e8) }, // 6: Tail White
    { pos: [ -2.15, -0.78, -3.55], col: new THREE.Color(0xfff6dc) }, // 7: Land L
    { pos: [  2.15, -0.78, -3.55], col: new THREE.Color(0xfff6dc) }, // 8: Land R
    { pos: [  0.00, -2.25, -14.85], col: new THREE.Color(0xfff6dc) } // 9: Nose Taxi
  ];
  let aircraftHaloPts = null;
  let aircraftHaloColAttr = null;
  const haloTex = getAircraftHaloTexture();
  if (haloTex) {
    const hPos = new Float32Array(haloSpecs.length * 3);
    const hCol = new Float32Array(haloSpecs.length * 3);
    haloSpecs.forEach((sp, i) => {
      hPos[i * 3] = sp.pos[0]; hPos[i * 3 + 1] = sp.pos[1]; hPos[i * 3 + 2] = sp.pos[2];
    });
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.BufferAttribute(hPos, 3));
    aircraftHaloColAttr = new THREE.BufferAttribute(hCol, 3);
    hg.setAttribute('color', aircraftHaloColAttr);
    const hm = new THREE.PointsMaterial({
      size: 1.85,
      sizeAttenuation: true,
      map: haloTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    aircraftHaloPts = new THREE.Points(hg, hm);
    effectsRoot.add(aircraftHaloPts);
  }

  const beamLandL = createVolumetricBeam(36, 4.4, 0xfff3d4);
  beamLandL.position.set(-2.15, -0.78, -3.55);
  beamLandL.rotation.x = -0.05;
  const beamLandR = createVolumetricBeam(36, 4.4, 0xfff3d4);
  beamLandR.position.set(2.15, -0.78, -3.55);
  beamLandR.rotation.x = -0.05;
  effectsRoot.add(beamLandL, beamLandR);

  const rig = {
    aileronL,
    aileronR,
    slats,
    flaps: [flapInL, flapOutL, flapInR, flapOutR],
    spoilers,
    elevators: [elevatorL, elevatorR],
    thsPivot,
    rudder,
    noseGear,
    leftGear,
    rightGear,
    mainDoors: [],
    noseDoors,
    wingFlexL,
    wingFlexR,
    reverserSleeves,
    fanRotors
  };

  let _lastVisTime = 0;
  let _smoothWingFlex = 0;
  let _tdFlexVel = 0;
  let _tdFlexPos = 0;

  return {
    root,
    effectsRoot,
    rig,
    cockpit,
    updateVisuals(state, time = 0, skyState = null) {
      const dtVis = _lastVisTime > 0 ? Math.min(0.05, Math.max(0.001, time - _lastVisTime)) : 0.016;
      _lastVisTime = time;

      const n1Norm = Math.max(0, (state.n1 - 20) / 80);
      const spinStep = 0.07 + n1Norm * 0.48;
      fanRotors.forEach((f) => { f.rotation.z += spinStep; });

      // Translating thrust reverser sleeves (base position.z = 0 -> slides +0.48 m aft exposing cascade vanes!)
      const revOpen = state.reverseActive ? 0.48 : 0;
      reverserSleeves.forEach((s) => { s.position.z += (revOpen - s.position.z) * 0.18; });

    // Only draw exhaust heat-plume when thrust is above idle
    exhaustGlows.forEach((g) => {
      g.visible = n1Norm > 0.06;
      if (g.visible) {
        g.scale.set(0.75 + n1Norm * 0.4, 0.35 + n1Norm * 1.1, 0.75 + n1Norm * 0.4);
        g.material.opacity = 0.03 + n1Norm * 0.16;
      }
    });

      // Exact verified aerodynamic deflection signs!
      const p = state.ctrlPitch || 0;
      const r = state.ctrlRoll || 0;
      const y = state.ctrlYaw || 0;
      const fl = state.flapsPos || 0;
      const sp = state.spoilersDeploy || 0;
      const gd = state.gearDeploy !== undefined ? state.gearDeploy : 1;

      // Seamless Exterior Fuselage <-> Real 1:1 Sculpted Airbus A220 GLB Flight Deck Swap!
      // Keeps aftFuselage (z >= -13.96 m -> tail) 100% visible inside cockpit while hiding dark aftCabinLiner
      // whenever the armored cockpit door opens so the sculpted A220 passenger cabin ceiling is never occluded!
      const isInt = Boolean(state.isInterior);
      fuselage.visible = !isInt;
      noseCabinLiner.visible = !isInt; // Airtight BackSide nose/cockpit liner prevents exterior see-through at all 360° angles!
      cockpitGlass.visible = !isInt;
      bodyTrimGroup.visible = !isInt;
      thsPivot.visible = !isInt;
      vFin.visible = !isInt;
      rudderHolder.visible = !isInt;
      gearDoorsInst.visible = !isInt;
      wheelWellGroup.visible = !isInt;
      navBulbInst.visible = !isInt;
      aftFuselage.visible = isInt;
      if (cockpit.updateControls) {
        cockpit.updateControls(state, state.autopilot || null, skyState);
      }
      aftCabinLiner.visible = isInt && !(cockpit.isCabinVisible && cockpit.isCabinVisible());

      // Dynamic Aeroelastic Wing Flex (smooth G-load upward bend + damped touchdown flex, exact 0.000° at static 1G!)
      const gLoad = state.gLoad !== undefined ? state.gLoad : 1.0;
      if (state.justTouchedDown) {
        _tdFlexVel -= Math.min(0.14, 0.04 + (state.touchdownSinkMps || 1.0) * 0.03);
      }
      _tdFlexVel += (-38.0 * _tdFlexPos - 7.5 * _tdFlexVel) * dtVis;
      _tdFlexPos += _tdFlexVel * dtVis;
      const targetFlex = state.onGround && (state.speedMps || 0) < 5 ? 0 : THREE.MathUtils.clamp((gLoad - 1.0) * 0.024, -0.020, 0.055);
      _smoothWingFlex += (targetFlex - _smoothWingFlex) * Math.min(1, dtVis * 8.0);
      const totalFlexRad = _smoothWingFlex + _tdFlexPos;
      wingFlexR.rotation.z = totalFlexRad;
      wingFlexL.rotation.z = -totalFlexRad;

      // Trimmable Horizontal Stabilizer (THS) pitch trim + Flush Elevators (Pitch UP p > 0 -> TE UP rx < 0!)
      // Neutral elevators sit 0.000m flush on full-chord THS -> cull until deflected (-2 draw calls in idle/cruise!)
      const totalTrim = (state.elevatorTrim || 0) + (state.fbwPitchTrim || 0) * 0.45;
      thsPivot.rotation.x = THREE.MathUtils.clamp(-totalTrim * 0.075, -0.10, 0.12);
      const elevVis = Math.abs(p) > 0.002;
      elevatorL.holder.visible = elevVis;
      elevatorR.holder.visible = elevVis;
      elevatorL.pivot.rotation.x = -p * 0.42;
      elevatorR.pivot.rotation.x = -p * 0.42;

      // Bank RIGHT (r > 0) -> Right Aileron TE UP (rx < 0), Left Aileron TE DOWN (rx > 0)
      const ailVis = Math.abs(r) > 0.002;
      aileronL.holder.visible = ailVis;
      aileronR.holder.visible = ailVis;
      aileronR.pivot.rotation.x = -r * 0.44;
      aileronL.pivot.rotation.x = r * 0.44;

      // Yaw RIGHT (y > 0) -> Rudder TE RIGHT (ry > 0)
      rudder.pivot.rotation.y = y * 0.45;

      // 8 Articulated Leading-Edge Slats (4 per wing): translate forward (-eZ) & downward (-eY) on curved tracks!
      // Deploy early (full slat travel reached by Flaps 2..3); stowed slats hide cleanly into polished LE strip (saves 8 draw calls!)
      const slatExt = Math.min(1.0, fl * 2.2);
      slats.forEach((sl) => {
        sl.holder.visible = slatExt > 0.005;
        sl.pivot.position.z = -slatExt * 0.24;
        sl.pivot.position.y = -slatExt * 0.10;
        sl.pivot.rotation.x = -slatExt * 0.24; // Droops leading edge nose downward!
      });

      // Flaps Extended (fl > 0, detents 0..5) -> Fowler aft slide along local +eZ + TE DOWN (rx > 0)!
      // Stowed flaps sit seamlessly flush with wing skin (hide at fl === 0 to save 4 draw calls in clean cruise/idle!)
      const fDrop = fl * 0.54;
      const flapsVis = fl > 0.005;
      flapInL.holder.visible = flapsVis;
      flapInR.holder.visible = flapsVis;
      flapOutL.holder.visible = flapsVis;
      flapOutR.holder.visible = flapsVis;
      flapInL.pivot.position.z = fl * 0.48;
      flapInR.pivot.position.z = fl * 0.48;
      flapOutL.pivot.position.z = fl * 0.40;
      flapOutR.pivot.position.z = fl * 0.40;
      flapInL.pivot.rotation.x = fDrop;
      flapInR.pivot.rotation.x = fDrop;
      flapOutL.pivot.rotation.x = fDrop;
      flapOutR.pivot.rotation.x = fDrop;

      // Exact Airbus A220-300 (BD-500-1A11) Spoiler Logic — 10 Panels Total (5 per wing):
      //   - 2 Inboard Ground Spoilers (GS) per wing: ground lift dump / RTO only (50° max = 0.87 rad)
      //   - 3 Outboard Multifunction Spoilers (MFS) per wing: roll assist + in-flight speedbrake (31° = 0.54 rad) + ground lift dump (50° = 0.87 rad)
      //   - Stowed panels (deploy < 0.004) hide flush beneath wing skin seam map (saves 10 draw calls in cruise/idle!)
      const maxSpoilerRad = state.onGround ? 0.87 : 0.54;
      spoilers.forEach((s, idx) => {
        let deploy = 0;
        if (s.role === 'ground') {
          deploy = state.onGround ? sp : 0;
        } else {
          const rollAssist = !state.onGround && s.side * r > 0.08 ? Math.min(0.68, (s.side * r - 0.08) * 0.78) : 0;
          deploy = Math.max(sp, rollAssist);
        }
        s.pivot.rotation.x = -deploy * maxSpoilerRad;
        s.holder.visible = deploy > 0.004;
        if (spoilerBays[idx]) spoilerBays[idx].visible = deploy > 0.025;
      });

      // Authentic Real Airbus A220-300 (BD-500-1A11) Landing Gear Kinematics:
      //   - Main Landing Gear has NO inboard belly doors! When retracted (gd = 0), left & right main gear fold
      //     inward (~79°) into the open circular belly wheel wells with black rubber brush seals so the outer
      //     tire sidewalls & brushed-aluminum hubcaps remain authentically EXPOSED & FLUSH with the belly in flight!
      //   - Nose Landing Gear retracts forward behind twin sequenced flush nose bay doors (closed at gd = 0).
      const noseSwing = THREE.MathUtils.clamp((gd - 0.18) / 0.72, 0, 1);
      const noseRetract = 1 - noseSwing;
      const mainRetract = 1 - gd;
      const noseDoorOpen = gd <= 0.01 ? 0 : Math.min(1, (gd - 0.01) / 0.22);

      // Keep main gear ALWAYS visible (even at gd = 0 in cruise!) so exposed flush main tires sit inside the open circular wells!
      gearGroup.visible = !isInt;
      noseGear.unit.visible = gd > 0.06;
      noseGear.unit.position.set(
        gearSpec[0].attachPos[0],
        gearSpec[0].attachPos[1] + noseRetract * 0.20,
        gearSpec[0].attachPos[2]
      );
      noseGear.unit.rotation.x = noseRetract * 1.56;

      // Retracted main gear seats outer tire sidewall center strictly flush at (|x|=0.82 m, y=-1.73 m, z=1.00 m)
      // inside the open circular belly wheel well, while strut leg door closes flush across the under-wing slot!
      leftGear.unit.visible = true;
      leftGear.unit.position.set(
        gearSpec[1].attachPos[0] + mainRetract * 1.27,
        gearSpec[1].attachPos[1] - mainRetract * 0.01,
        gearSpec[1].attachPos[2]
      );
      leftGear.unit.rotation.z = mainRetract * 1.38;

      rightGear.unit.visible = true;
      rightGear.unit.position.set(
        gearSpec[2].attachPos[0] - mainRetract * 1.27,
        gearSpec[2].attachPos[1] - mainRetract * 0.01,
        gearSpec[2].attachPos[2]
      );
      rightGear.unit.rotation.z = -mainRetract * 1.38;

      // Open circular main wheel wells are ALWAYS visible on the real A220 belly;
      // under-wing strut slot only shows while gear is swinging/extended (sealed cleanly in cruise by leg door + trunnion cover!)
      mainWellCavities.visible = true;
      mainWellWalls.visible = true;
      mainStrutSlots.visible = gd > 0.05;
      noseWellCavity.visible = noseDoorOpen > 0.02;

      const syncDoorInst = (d) => {
        d.pivot.updateMatrix();
        _doorDummy.position.set(d.offsetX || 0, d.offsetY || 0, d.offsetZ || 0);
        _doorDummy.rotation.set(0, 0, d.tiltZ || 0);
        _doorDummy.scale.set(d.sx, d.sy, d.sz);
        _doorDummy.updateMatrix();
        _doorFinalM.multiplyMatrices(d.pivot.matrix, _doorDummy.matrix);
        gearDoorsInst.setMatrixAt(d.instIdx, _doorFinalM);
      };

      noseDoors.forEach((d) => {
        d.pivot.rotation.z = d.side * noseDoorOpen * 1.50;
        syncDoorInst(d);
      });
      const wingCoverOpen = gd <= 0.01 ? 0 : Math.min(1, (gd - 0.01) / 0.30);
      wingStrutCovers.forEach((d) => {
        // Closes 100% flush with wing underside at gd=0; swings cleanly open alongside strut trunnion when gear extends!
        d.pivot.rotation.z = d.baseTiltZ + d.side * wingCoverOpen * 1.32;
        syncDoorInst(d);
      });
      gearDoorsInst.instanceMatrix.needsUpdate = true;

      // Exact 1:1 physical oleo compression + exact tarmac surface crown (+0.080 m runway markings,
      // +0.052 m taxiway, +0.038 m apron) so nose & main rubber tires sit strictly FLUSH ON TOP
      // of asphalt & painted centerlines at intro/spawn, idle, takeoff roll, and max braking (0.000 m submersion!)
      const strutTravel = AIRCRAFT_SPECS.a220.gear.strutTravel;
      const comp = state.wheelCompressions || [0.18, 0.22, 0.22];
      const pensM = state.wheelPenetrationsM || [comp[0] * strutTravel, comp[1] * strutTravel, comp[2] * strutTravel];
      const surfKind = state.surfaceKind || 'RUNWAY';
      const surfaceCrown =
        surfKind === 'RUNWAY' ? 0.082
          : surfKind === 'TAXIWAY' ? 0.054
          : surfKind === 'APRON' ? 0.040
          : 0.008;
      const targetBogieY = (penM) => {
        if (penM <= 0.0004) return 0;
        const contactBlend = Math.min(1, penM / 0.025);
        return penM + contactBlend * surfaceCrown;
      };
      const applyBogieY = (gearObj, penM) => {
        const tgt = targetBogieY(penM);
        const diff = tgt - gearObj.bogie.position.y;
        // Snap instantaneously on spawn/reset/large impulse; silky damped tracking on continuous tarmac!
        gearObj.bogie.position.y += Math.abs(diff) > 0.06 ? diff : diff * 0.45;
      };
      applyBogieY(noseGear, pensM[0]);
      applyBogieY(leftGear, pensM[1]);
      applyBogieY(rightGear, pensM[2]);

      // Nosewheel Steer RIGHT (steerRad > 0) -> ry < 0!
      noseGear.steerPivot.rotation.y = -(state.noseSteerRad || 0);

      // Exact physical wheel rotation proportional to ground speed: Δθ = (v * dt) / r_wheel!
      if (state.onGround && state.speedMps > 0.15) {
        const dThetaNose = (state.speedMps * dtVis) / gearSpec[0].wheelRadius;
        const dThetaMain = (state.speedMps * dtVis) / gearSpec[1].wheelRadius;
        noseGear.tireMeshes.forEach((t) => { t.rotation.x -= dThetaNose; });
        leftGear.tireMeshes.forEach((t) => { t.rotation.x -= dThetaMain; });
        rightGear.tireMeshes.forEach((t) => { t.rotation.x -= dThetaMain; });
      }

      // Grounded Ambient-Occlusion Tire & Belly Contact Shadows
      // Tilts & seats strictly 4 mm UNDERNEATH both nose (z=-13.6) and main (z=+1.0) tire bottoms
      // so the AO decal NEVER slices vertically through the nose wheel at any resting or braking pitch!
      const agl = state.aglM !== undefined ? state.aglM : (state.onGround ? 0 : 20);
      const aoVisFactor = isInt ? 0 : Math.max(0, 1 - agl / 9.5) * Math.min(1, gd * 1.4);
      aoShadowGroup.visible = aoVisFactor > 0.015;
      if (aoShadowMat && aoShadowGroup.visible) {
        aoShadowMat.opacity = aoVisFactor;
        const aoMeshRef = aoShadowGroup.userData.aoMesh;
        if (aoMeshRef) {
          const yNose = -3.450 + noseGear.bogie.position.y;
          const yMain = -3.450 + 0.5 * (leftGear.bogie.position.y + rightGear.bogie.position.y);
          const slope = THREE.MathUtils.clamp((yNose - yMain) / 14.6, -0.25, 0.25);
          aoMeshRef.rotation.x = Math.asin(slope);
          aoMeshRef.position.y = yMain + slope * 1.0 - 0.004;
        }
      }

      // Dynamic Dusk / Night Aircraft Lighting Modulation (guarantees crystal-clear visibility at night, ZERO tan daylight windows!)
      const night = skyState ? skyState.nightFactor : 0;
      const dusk = skyState ? Math.max(night, skyState.goldenFactor * 0.55) : 0.25;

      // Keep cabin windows deep dark reflective glass in Daylight & bright Sunset; softly illuminate warm cabin glow at twilight/night!
      const cabinGlow = Math.max(0, (night - 0.08) / 0.92);
      fuselageMat.emissiveIntensity = cabinGlow * 1.35;
      tailMat.emissiveIntensity = 0.02 + night * 0.56 + (skyState ? skyState.goldenFactor * 0.10 : 0);

      tailWashLight.intensity = night * 8.5 + (skyState ? skyState.goldenFactor * 2.2 : 0);

      // Landing / Taxi LED SpotLight & Volumetric Cones active whenever gear is extended or on ground!
      const landOn = gd > 0.5 || state.onGround;
      landingSpot.intensity = landOn ? (night * 68 + (skyState ? skyState.goldenFactor * 18 : 0)) : 0;
      // Show subtle volumetric landing-light beams specifically in deep twilight & night!
      beamLandL.visible = !isInt && landOn && night > 0.30;
      beamLandR.visible = !isInt && landOn && night > 0.30;
      if (beamLandL.material) beamLandL.material.opacity = night * 0.045;
      if (beamLandR.material) beamLandR.material.opacity = night * 0.045;

      const cyc = time % 1.3;
      const strobeOn = cyc < 0.07 || (cyc > 0.14 && cyc < 0.21);
      const bOn = (time % 1.05) < 0.14;
      beaconFlashLight.intensity = bOn ? (1.2 + night * 5.5) : 0;

      // Update unified 1-draw-call nav/strobe/beacon emitter InstancedMesh
      const bulbVis = [true, true, strobeOn, strobeOn, bOn, bOn, true];
      for (let i = 0; i < navBulbSpecs.length; i++) {
        const sp = navBulbSpecs[i];
        _navDummy.position.set(sp.pos[0], sp.pos[1], sp.pos[2]);
        _navDummy.rotation.set(0, 0, 0);
        _navDummy.scale.setScalar(bulbVis[i] ? sp.r : 0.0001);
        _navDummy.updateMatrix();
        navBulbInst.setMatrixAt(i, _navDummy.matrix);
      }
      navBulbInst.instanceMatrix.needsUpdate = true;

      // Update unified 1-draw-call optical halo Points cloud (0 calls when all halos off in bright daylight!)
      if (aircraftHaloPts && aircraftHaloColAttr) {
        const haloMults = [
          night > 0.12 ? 0.72 : 0, // 0: Nav R
          night > 0.12 ? 0.72 : 0, // 1: Nav G
          strobeOn ? 0.92 : 0,     // 2: Strobe L
          strobeOn ? 0.92 : 0,     // 3: Strobe R
          bOn ? 0.86 : 0,          // 4: Beacon Top
          bOn ? 0.80 : 0,          // 5: Beacon Bot
          night > 0.12 ? 0.65 : 0, // 6: Tail White
          (landOn && night > 0.15) ? 0.75 : 0, // 7: Land L
          (landOn && night > 0.15) ? 0.75 : 0, // 8: Land R
          (landOn && dusk > 0.25) ? 0.75 : 0   // 9: Nose Taxi
        ];
        let anyHalo = false;
        for (let i = 0; i < haloSpecs.length; i++) {
          const m = haloMults[i];
          if (m > 0.01) anyHalo = true;
          const c = haloSpecs[i].col;
          aircraftHaloColAttr.setXYZ(i, c.r * m, c.g * m, c.b * m);
        }
        aircraftHaloColAttr.needsUpdate = true;
        aircraftHaloPts.visible = !isInt && anyHalo;
      }
    }
  };
}

export function createAircraftModel() {
  return createCadA220Model();
}

export async function loadHybridAircraftModel(aircraftId = 'a220', onLoadedExternal) {
  const spec = AIRCRAFT_SPECS.a220;
  const external = await tryLoadExternalAircraftGLB('a220', spec);
  if (external && onLoadedExternal) onLoadedExternal(external);
}
