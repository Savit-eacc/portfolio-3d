import * as THREE from 'three';
import {
  buildLeadingEdgeStrip,
  buildLoftedAirfoilSurface,
  buildLoftedFuselage,
  buildLoftedVerticalFin,
  buildSurfaceStrut,
  createConformingWingControlSurface,
  createHingedSurface,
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

  // Gleaming Glacier Pearl-Ivory upper fuselage & Deep Obsidian Carbon-Graphite belly
  // separated by a sculpted Brushed Champagne-Gold & Satin Platinum dual cheatline!
  // u = 0 / 1 is belly bottom; u = 0.25 starboard; u = 0.50 dorsal crown; u = 0.75 port
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.000, '#090c12');
  grad.addColorStop(0.140, '#121824');
  grad.addColorStop(0.170, '#1c2434');
  grad.addColorStop(0.175, '#b88c1e');
  grad.addColorStop(0.184, '#f0d788');
  grad.addColorStop(0.191, '#c99c28');
  grad.addColorStop(0.197, '#cbd5e1');
  grad.addColorStop(0.206, '#f6f8fb');
  grad.addColorStop(0.500, '#fcfdff');
  grad.addColorStop(0.794, '#f6f8fb');
  grad.addColorStop(0.803, '#cbd5e1');
  grad.addColorStop(0.809, '#c99c28');
  grad.addColorStop(0.816, '#f0d788');
  grad.addColorStop(0.825, '#b88c1e');
  grad.addColorStop(0.830, '#1c2434');
  grad.addColorStop(0.860, '#121824');
  grad.addColorStop(1.000, '#090c12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const zMin = fuselageStations[0].z;
  const zMax = fuselageStations[fuselageStations.length - 1].z;
  const zToPy = (z) => ((z - zMin) / (zMax - zMin)) * size;
  const uvToPx = (u, v) => [u * size, v * size];

  // Seamless Glacier Pearl-Ivory radome blending smoothly into the nose (ZERO vertical bulkhead chop!)
  // Taper the obsidian belly & brushed champagne-gold cheatline gracefully downward under the lower nose chin!
  const radomeEndPy = zToPy(-17.45);
  const chinFadeStartPy = zToPy(-14.60);
  const chinFadeEndPy = zToPy(-17.85);
  const drawNoseBellySweep = (dir) => {
    const xBase = dir > 0 ? 0 : size;
    const xBellyEdge = dir > 0 ? size * 0.207 : size * 0.793;
    ctx.fillStyle = '#f6f8fb';
    ctx.beginPath();
    ctx.moveTo(xBase, 0);
    ctx.lineTo(xBellyEdge, 0);
    ctx.lineTo(xBellyEdge, chinFadeStartPy);
    ctx.quadraticCurveTo(dir > 0 ? size * 0.165 : size * 0.835, zToPy(-16.65), xBase, chinFadeEndPy);
    ctx.closePath();
    ctx.fill();

    // Sleek brushed champagne-gold + satin-platinum dual ribbon hugging the curving nose belly taper!
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 17;
    ctx.beginPath();
    ctx.moveTo(dir > 0 ? size * 0.183 : size * 0.817, chinFadeStartPy);
    ctx.quadraticCurveTo(dir > 0 ? size * 0.148 : size * 0.852, zToPy(-16.65), xBase, chinFadeEndPy + 10);
    ctx.stroke();

    ctx.strokeStyle = '#f5df94';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(dir > 0 ? size * 0.184 : size * 0.816, chinFadeStartPy);
    ctx.quadraticCurveTo(dir > 0 ? size * 0.149 : size * 0.851, zToPy(-16.65), xBase, chinFadeEndPy + 10);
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

  // Swept Obsidian Carbon-Graphite & Brushed Champagne-Gold Aft Tail Wave rising smoothly into vertical fin!
  const waveStartPy = zToPy(7.6);
  const waveCrownPy = zToPy(13.0);
  const drawTailWave = (dir) => {
    const xBase = dir > 0 ? 0 : size;
    const xEdge = dir > 0 ? size * 0.196 : size * 0.804;
    const xMid = dir > 0 ? size * 0.36 : size * 0.64;

    // Fine satin-platinum leading shadow accent ribbon
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(xEdge, waveStartPy - 40);
    ctx.quadraticCurveTo(xMid, waveStartPy + 52, size * 0.5, waveCrownPy - 38);
    ctx.lineTo(size * 0.5, size);
    ctx.lineTo(xBase, size);
    ctx.lineTo(xBase, waveStartPy - 40);
    ctx.closePath();
    ctx.fill();

    // Sculpted Brushed Champagne-Gold aerodynamic wave ribbon
    const goldGrad = ctx.createLinearGradient(0, waveStartPy - 32, 0, waveCrownPy + 10);
    goldGrad.addColorStop(0.0, '#b88c1e');
    goldGrad.addColorStop(0.5, '#f2da8a');
    goldGrad.addColorStop(1.0, '#d4af37');
    ctx.fillStyle = goldGrad;
    ctx.beginPath();
    ctx.moveTo(xEdge, waveStartPy - 30);
    ctx.quadraticCurveTo(xMid, waveStartPy + 62, size * 0.5, waveCrownPy - 28);
    ctx.lineTo(size * 0.5, size);
    ctx.lineTo(xBase, size);
    ctx.lineTo(xBase, waveStartPy - 30);
    ctx.closePath();
    ctx.fill();

    // Deep gleaming Obsidian Carbon-Graphite tail body
    const tailGrad = ctx.createLinearGradient(0, waveStartPy, 0, size);
    tailGrad.addColorStop(0.0, '#1c2434');
    tailGrad.addColorStop(0.45, '#111722');
    tailGrad.addColorStop(1.0, '#080b11');
    ctx.fillStyle = tailGrad;
    ctx.beginPath();
    ctx.moveTo(xEdge, waveStartPy + 2);
    ctx.quadraticCurveTo(xMid, waveStartPy + 94, size * 0.5, waveCrownPy + 8);
    ctx.lineTo(size * 0.5, size);
    ctx.lineTo(xBase, size);
    ctx.lineTo(xBase, waveStartPy + 2);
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

  // Fine Aerospace Aluminum-Lithium Skin Panel Frames & Longitudinal Stringer Seams (subtle, crisp!)
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.065)';
  ctx.lineWidth = 1.4;
  bCtx.strokeStyle = '#6c6c6c';
  bCtx.lineWidth = 1.8;
  for (let py = Math.round(radomeEndPy + 52); py < size - 60; py += 66) {
    ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(size, py); ctx.stroke();
    bCtx.beginPath(); bCtx.moveTo(0, py); bCtx.lineTo(size, py); bCtx.stroke();
  }
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.045)';
  bCtx.strokeStyle = '#737373';
  for (let px = 96; px < size; px += 96) {
    ctx.beginPath(); ctx.moveTo(px, radomeEndPy); ctx.lineTo(px, size - 80); ctx.stroke();
    bCtx.beginPath(); bCtx.moveTo(px, radomeEndPy); bCtx.lineTo(px, size - 80); bCtx.stroke();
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
        // Outer brushed silver anodized frame bezel
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath(); ctx.roundRect(-11.8, -8.4, 23.6, 16.8, 5.2); ctx.fill();
        // Deep dark-sapphire glossy cabin glass pane
        ctx.fillStyle = '#07111e';
        ctx.beginPath(); ctx.roundRect(-10.2, -6.9, 20.4, 13.8, 4.4); ctx.fill();
        // Subtle horizon sky reflection streak along upper half (toward crown +sideSign!)
        const rx = sideSign > 0 ? 1.4 : -8.4;
        ctx.fillStyle = 'rgba(186, 230, 253, 0.34)';
        ctx.beginPath(); ctx.roundRect(rx, -5.2, 7.0, 10.4, 2.4); ctx.fill();
      });

      withTrueAspect(rCtx, xWin, wy, () => {
        rCtx.fillStyle = '#0f0f0f';
        rCtx.beginPath(); rCtx.roundRect(-10.2, -6.9, 20.4, 13.8, 4.4); rCtx.fill();
      });
      withTrueAspect(bCtx, xWin, wy, () => {
        bCtx.fillStyle = '#383838';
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

    // Crisp 1:1 Un-Stretched Bespoke "SAVIT AEROSPACE" Forward Livery Wordmark + Champagne-Gold Accent Rule!
    // (Zero manufacturer model-name markings painted on the fuselage!)
    const titlePx = (0.50 - sideSign * 0.153) * size;
    const titlePy = zToPy(-6.8);
    drawUprightText('SAVIT   AEROSPACE', titlePx, titlePy, sideSign, '800 18px "Inter", "Helvetica Neue", sans-serif', '#0f172a');

    // Fine brushed champagne-gold underline accent + geometric delta crest right beneath wordmark
    const rulePx = (0.50 - sideSign * 0.175) * size;
    ctx.save();
    ctx.fillStyle = '#c99c28';
    ctx.fillRect(rulePx - 3.5, zToPy(-9.4), 7.0, zToPy(-4.2) - zToPy(-9.4));
    ctx.restore();

    // Crisp 1:1 Aft Registration "C-SAVT" above aft cabin windows (ahead of the sweeping gold/obsidian tail wave!)
    const regPx = (0.50 - sideSign * 0.160) * size;
    const regPy = zToPy(7.0);
    drawUprightText('C-SAVT', regPx, regPy, sideSign, '700 14px "Inter", "Helvetica Neue", sans-serif', '#0f172a');
  };
  drawFlankDetails(1);
  drawFlankDetails(-1);

  // =========================================================================
  // AUTHENTIC AIRBUS A220-300 OPEN UN-DOORED BELLY WHEEL BINS (NO MAIN DOORS!)
  // Real A220 main landing gear wheels retract inward into open circular belly
  // wheel wells framed by dark rubber brush seals — the outer tire & metallic
  // hubcap remain flush and visibly seated in the belly during flight!
  // =========================================================================
  const drawOpenWheelBinCutout = (sideSign) => {
    const cx = sideSign * 0.92;
    const cz = 1.00;
    const rOuter = 0.62;
    const rSeal = 0.69;
    const projectBellyXZ = (wx, wz) => {
      // Exact superellipse belly inverse at z around +1.0 m (w=1.89, expBot=2.63)
      const wLoc = 1.89;
      const expB = 2.63;
      const ratio = Math.min(0.98, Math.abs(wx) / wLoc);
      const sinT = Math.pow(ratio, expB * 0.5);
      const uOffset = Math.asin(Math.min(0.999, sinT)) / (Math.PI * 2);
      const u = wx >= 0 ? uOffset : 1.0 - uOffset;
      const v = (wz - zMin) / (zMax - zMin);
      return uvToPx(u, v);
    };
    const traceCircle = (targetCtx, radius) => {
      targetCtx.beginPath();
      for (let i = 0; i <= 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const [px, py] = projectBellyXZ(cx + Math.cos(a) * radius, cz + Math.sin(a) * radius);
        if (i === 0) targetCtx.moveTo(px, py);
        else targetCtx.lineTo(px, py);
      }
      targetCtx.closePath();
    };
    // Matte-black aerodynamic rubber brush-seal collar surrounding the open circular bin
    traceCircle(ctx, rSeal);
    ctx.fillStyle = '#181e28';
    ctx.fill();
    traceCircle(rCtx, rSeal);
    rCtx.fillStyle = '#d4d4d4';
    rCtx.fill();
    traceCircle(bCtx, rSeal);
    bCtx.strokeStyle = '#383838';
    bCtx.lineWidth = 4;
    bCtx.stroke();

    // Physical circular aperture cutout in alphaMap (#000000 = open un-doored wheel bin!)
    traceCircle(aCtx, rOuter);
    aCtx.fillStyle = '#000000';
    aCtx.fill();
  };
  drawOpenWheelBinCutout(-1);
  drawOpenWheelBinCutout(1);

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

function createB2RamTextures() {
  const size = 1024;
  const cCol = document.createElement('canvas');
  cCol.width = size;
  cCol.height = size;
  const ctx = cCol.getContext('2d');

  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
  const bCtx = cBump.getContext('2d');

  ctx.fillStyle = '#4a4f59';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 42; i++) {
    const px = (i * 193) % 900;
    const py = (i * 271) % 900;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(104, 112, 124, 0.12)' : 'rgba(28, 32, 40, 0.14)';
    ctx.fillRect(px, py, 60 + (i % 5) * 28, 40 + (i % 4) * 22);
  }

  ctx.strokeStyle = 'rgba(30, 34, 42, 0.34)';
  ctx.lineWidth = 1.5;
  bCtx.strokeStyle = '#525252';
  bCtx.lineWidth = 3;
  for (let y = 48; y < size; y += 72) {
    ctx.beginPath();
    bCtx.beginPath();
    for (let x = 0; x <= size; x += 32) {
      const yy = y + ((x / 32) % 2 === 0 ? 0 : 14);
      if (x === 0) { ctx.moveTo(x, yy); bCtx.moveTo(x, yy); }
      else { ctx.lineTo(x, yy); bCtx.lineTo(x, yy); }
    }
    ctx.stroke();
    bCtx.stroke();
  }

  ctx.fillStyle = 'rgba(100, 116, 139, 0.24)';
  ctx.fillRect(480, 0, 64, size);

  // Subtle Low-Visibility Tactical USAF Star-and-Bar & "82-1066" RAM Stencils
  ctx.save();
  ctx.fillStyle = 'rgba(148, 163, 184, 0.26)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
  ctx.lineWidth = 2.0;
  // Low-vis roundel bars + center star on mid-wing skin
  const sx = 248, sy = 520;
  ctx.fillRect(sx - 56, sy - 9, 36, 18);
  ctx.fillRect(sx + 20, sy - 9, 36, 18);
  ctx.beginPath();
  for (let p = 0; p < 10; p++) {
    const a = -Math.PI / 2 + (p * Math.PI) / 5;
    const rr = p % 2 === 0 ? 18 : 7.5;
    const px = sx + Math.cos(a) * rr;
    const py = sy + Math.sin(a) * rr;
    if (p === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.font = '700 18px "Inter", "Arial", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('USAF  82-1066', 768, 520);
  ctx.restore();

  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 16;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}

/**
 * High-Resolution 2048x2048 Northrop Grumman B-2 Spirit Stealth Canopy PBR Texture Set (flipY = false!):
 * - Matches the exact RAM stealth-grey skin tone (`#4a4f59`) with radar-absorbent sawtooth seam accents
 * - Analytically projects the authentic 4-pane curved wrap-around B-2 Spirit stealth windscreen directly onto
 *   `b2CanopyStations` via `projectWorldYZToFuselageUV`:
 *     * 2 wide, low-slung swept front windscreens meeting at a sharply-raked center V-post
 *     * 2 swept-back trapezoidal side-quarter windows with signature forward-raked stealth rear edge
 *     * Flush dark-graphite RAM sealant border + conductive bronze-gold perimeter retainer + razor-sharp alphaMap cutout
 *     * Dual flush overhead ACES II ejection escape hatch seams behind the windscreen
 */
function createB2CanopyTextures(canopyStations) {
  const size = 2048;
  const make = () => { const c = document.createElement('canvas'); c.width = size; c.height = size; return c; };
  const cCol = make(), cBump = make(), cRough = make(), cAlpha = make();
  const ctx = cCol.getContext('2d');
  const bCtx = cBump.getContext('2d');
  const rCtx = cRough.getContext('2d');
  const aCtx = cAlpha.getContext('2d');

  // Base Northrop Grumman B-2 Spirit RAM matte charcoal-grey coating matching `ramMap`
  ctx.fillStyle = '#4a4f59';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#868686'; // satin-matte RAM stealth finish (~0.52 roughness)
  rCtx.fillRect(0, 0, size, size);
  aCtx.fillStyle = '#ffffff'; // opaque everywhere except curved 4-pane glass cutouts!
  aCtx.fillRect(0, 0, size, size);

  const zMin = canopyStations[0].z;
  const zMax = canopyStations[canopyStations.length - 1].z;
  const uvToPx = (u, v) => [u * size, v * size];
  const projPt = (z, y, sideSign) => {
    const { u, v } = projectWorldYZToFuselageUV(canopyStations, z, y, sideSign);
    return uvToPx(u, v);
  };
  const centerEdgePt = (z, sideSign, duHalf = 0.0085) => {
    const u = 0.50 - sideSign * duHalf;
    const v = (z - zMin) / (zMax - zMin);
    return uvToPx(u, v);
  };

  // Subtle RAM stealth coating panel variation & radar-absorbent sawtooth access seams
  for (let i = 0; i < 32; i++) {
    const px = (i * 257) % 1800;
    const py = (i * 389) % 1800;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(104, 114, 128, 0.08)' : 'rgba(22, 26, 34, 0.10)';
    ctx.fillRect(px, py, 95 + (i % 5) * 44, 70 + (i % 4) * 34);
  }
  ctx.strokeStyle = 'rgba(22, 26, 34, 0.36)';
  ctx.lineWidth = 2.0;
  bCtx.strokeStyle = '#626262';
  bCtx.lineWidth = 2.4;
  [-8.75, -3.65, -1.35, 1.85].forEach((zSeam) => {
    const py = ((zSeam - zMin) / (zMax - zMin)) * size;
    ctx.beginPath();
    bCtx.beginPath();
    for (let x = 0; x <= size; x += 48) {
      const yy = py + ((x / 48) % 2 === 0 ? 0 : 18);
      if (x === 0) { ctx.moveTo(x, yy); bCtx.moveTo(x, yy); }
      else { ctx.lineTo(x, yy); bCtx.lineTo(x, yy); }
    }
    ctx.stroke();
    bCtx.stroke();
  });

  // Authentic Dual Overhead ACES II Ejection Escape Hatch Outlines on Dorsal Crown (z = -5.72 .. -4.32 m)
  [1, -1].forEach((sideSign) => {
    const uIn = 0.50 - sideSign * 0.015;
    const uOut = 0.50 - sideSign * 0.118;
    const xA = Math.min(uIn, uOut) * size;
    const wH = Math.abs(uOut - uIn) * size;
    const yA = ((-5.72 - zMin) / (zMax - zMin)) * size;
    const yB = ((-4.32 - zMin) / (zMax - zMin)) * size;
    ctx.strokeStyle = 'rgba(18, 22, 30, 0.62)';
    ctx.lineWidth = 3.0;
    ctx.strokeRect(xA, yA, wH, yB - yA);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(xA + 5, yA + 5, wH - 10, yB - yA - 10);
    bCtx.strokeStyle = '#4e4e4e';
    bCtx.lineWidth = 3.2;
    bCtx.strokeRect(xA, yA, wH, yB - yA);
  });

  // =========================================================================
  // AUTHENTIC 4-PANE NORTHROP GRUMMAN B-2 SPIRIT ANGULAR STEALTH VISOR WINDSCREEN
  //   - 2 wide, low-slung angular V-swept front windscreens meeting at a razor-raked center V-post
  //   - 2 angular swept-back stealth side-quarter windows with iconic forward-raked stealth rear edge
  //   - Flush matte-obsidian RAM surround bezel + signature conductive gold-bronze ITO perimeter gasket
  // =========================================================================
  const buildB2FrontPane = (sideSign, expandM = 0, duPad = 0) => {
    const duCenter = Math.max(0.0010, 0.0056 - duPad);
    const pts = [];
    // Razor-straight V-swept lower stealth sill: nose prow (z=-8.22, y=1.68) -> sharp lower A-pillar corner (z=-7.12, y=1.52)
    const botSteps = 10;
    for (let i = 0; i <= botSteps; i++) {
      const t = i / botSteps;
      const z = THREE.MathUtils.lerp(-8.22 - expandM * 0.90, -7.12 + expandM * 0.25, t);
      const y = THREE.MathUtils.lerp(1.68 - expandM * 0.42, 1.52 - expandM * 0.48, t);
      if (i === 0) pts.push(centerEdgePt(z, sideSign, duCenter));
      else pts.push(projPt(z, y, sideSign));
    }
    // Sharply raked stealth A-pillar climbing from (z=-7.12, y=1.52) to (z=-6.38, y=2.03)
    const apSteps = 6;
    for (let i = 1; i <= apSteps; i++) {
      const t = i / apSteps;
      const z = THREE.MathUtils.lerp(-7.12 + expandM * 0.25, -6.38 + expandM * 0.25, t);
      const y = THREE.MathUtils.lerp(1.52 - expandM * 0.48, 2.03 + expandM * 0.42, t);
      pts.push(projPt(z, y, sideSign));
    }
    // Crisp angular upper V-brow sweeping forward from A-pillar top to center V-post top (z=-6.96, y=2.14)
    const topSteps = 8;
    for (let i = 1; i <= topSteps; i++) {
      const t = i / topSteps;
      const z = THREE.MathUtils.lerp(-6.38 + expandM * 0.25, -6.96 + expandM * 0.60, t);
      const y = THREE.MathUtils.lerp(2.03 + expandM * 0.42, 2.14 + expandM * 0.36, t);
      if (i === topSteps) pts.push(centerEdgePt(z, sideSign, duCenter));
      else pts.push(projPt(z, y, sideSign));
    }
    return pts;
  };

  const buildB2SidePane = (sideSign, expandM = 0) => {
    const pts = [];
    const botFrontZ = -6.96 - expandM * 0.22;
    const botAftZ = -5.04 + expandM * 0.48;
    const topAftZ = -5.50 + expandM * 0.40; // Iconic Northrop Grumman forward-raked stealth rear edge!
    const topFrontZ = -6.22 - expandM * 0.22;

    // Straight sleek lower stealth sill sweeping cleanly aft
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const z = THREE.MathUtils.lerp(botFrontZ, botAftZ, t);
      const y = THREE.MathUtils.lerp(1.52, 1.59, t) - expandM * 0.46;
      pts.push(projPt(z, y, sideSign));
    }
    // Iconic forward-raked stealth trailing edge climbing cleanly to upper aft corner
    for (let i = 1; i <= 5; i++) {
      const t = i / 5;
      const z = THREE.MathUtils.lerp(botAftZ, topAftZ, t);
      const y = THREE.MathUtils.lerp(1.59 - expandM * 0.46, 2.00 + expandM * 0.38, t);
      pts.push(projPt(z, y, sideSign));
    }
    // Straight sleek upper stealth brow returning forward to A-pillar top
    for (let i = 1; i <= 7; i++) {
      const t = i / 7;
      const z = THREE.MathUtils.lerp(topAftZ, topFrontZ, t);
      const y = THREE.MathUtils.lerp(2.00, 2.03, t) + expandM * 0.40;
      pts.push(projPt(z, y, sideSign));
    }
    // Front A-pillar edge returning straight down to front sill
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      const z = THREE.MathUtils.lerp(topFrontZ, botFrontZ, t);
      const y = THREE.MathUtils.lerp(2.03 + expandM * 0.40, 1.52 - expandM * 0.46, t);
      pts.push(projPt(z, y, sideSign));
    }
    return pts;
  };

  // Step 1: Flush matte-obsidian RAM radar-absorbent surround bezel wrapping all 4 stealth panes
  const maskOuterFrontR = buildB2FrontPane(1, 0.068, 0.0070);
  const maskOuterFrontL = buildB2FrontPane(-1, 0.068, 0.0070);
  const maskOuterSideR = buildB2SidePane(1, 0.068);
  const maskOuterSideL = buildB2SidePane(-1, 0.068);

  const drawMask = (targetCtx, fillColor, strokeColor = null, strokeW = 0) => {
    [maskOuterFrontR, maskOuterFrontL, maskOuterSideR, maskOuterSideL].forEach((poly) => {
      traceRoundedPoly(targetCtx, poly, 4.5);
      targetCtx.fillStyle = fillColor;
      targetCtx.fill();
      if (strokeColor && strokeW > 0) {
        targetCtx.strokeStyle = strokeColor;
        targetCtx.lineWidth = strokeW;
        targetCtx.stroke();
      }
    });
  };

  drawMask(ctx, '#161b23', '#2b323e', 3.5);
  drawMask(bCtx, '#6a6a6a', '#3e3e3e', 3.5);
  drawMask(rCtx, '#989898'); // matte stealth RAM bezel surround

  // Bridge A-pillar RAM fascia smoothly between front & side panes on both sides
  [1, -1].forEach((sideSign) => {
    const fPane = buildB2FrontPane(sideSign, 0.042, 0.0070);
    const sPane = buildB2SidePane(sideSign, 0.042);
    ctx.fillStyle = '#161b23';
    ctx.beginPath();
    ctx.moveTo(fPane[10][0], fPane[10][1]);
    ctx.lineTo(sPane[0][0], sPane[0][1]);
    ctx.lineTo(sPane[22][0], sPane[22][1]);
    ctx.lineTo(fPane[16][0], fPane[16][1]);
    ctx.closePath();
    ctx.fill();
  });

  // Step 2: Conductive metallic gold-bronze ITO perimeter radar gasket + razor-crisp angular 4-pane cutout!
  [1, -1].forEach((sideSign) => {
    const frontGlass = buildB2FrontPane(sideSign, 0, 0);
    const sideGlass = buildB2SidePane(sideSign, 0);
    [frontGlass, sideGlass].forEach((poly, pIdx) => {
      const rCorner = pIdx === 0 ? 3.5 : 4.2;

      // Flush stealth RAM retainer seal
      traceRoundedPoly(ctx, poly, rCorner);
      ctx.strokeStyle = '#1d232d';
      ctx.lineWidth = 7.0;
      ctx.stroke();

      // Signature Northrop Grumman B-2 Spirit conductive gold-bronze ITO edge seal
      traceRoundedPoly(ctx, poly, rCorner);
      ctx.strokeStyle = '#b8944f';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      traceRoundedPoly(bCtx, poly, rCorner);
      bCtx.strokeStyle = '#282828';
      bCtx.lineWidth = 5.0;
      bCtx.stroke();

      // Anti-fringe obsidian fill inside pane before alpha cutout
      traceRoundedPoly(ctx, poly, rCorner);
      ctx.fillStyle = '#06080c';
      ctx.fill();

      // Cut physical angular stealth pane opening cleanly in alphaMap (#000000 = open glass!)
      traceRoundedPoly(aCtx, poly, rCorner);
      aCtx.fillStyle = '#000000';
      aCtx.fill();
    });
  });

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

  return { map, bumpMap, roughnessMap, alphaMap };
}

/**
 * Procedural White Airbus Safety Spiral Swirl Texture for PW1500G Turbofan Spinners
 */
function createSpinnerSpiralTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0e131b';
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = '#f2da8a';
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.moveTo(0, s * 0.14);
  ctx.quadraticCurveTo(s * 0.48, s * 0.45, s, s * 0.88);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural 1024x512 Collins Aerospace PW1500G Forward Fan Cowl PBR Texture Set (Albedo + Bump)
 * - Clean factory-fresh Airbus pearl-white composite nacelle (ZERO tin-can stripes, ZERO duplicated graphics!)
 * - Crisp C-duct fan cowl door seams, flush metallic latches, subtle longitudinal Airbus cobalt/cyan accent line,
 *   and authentic small red ICAO "DANGER — JET INTAKE" chevron markers on both cheeks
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
  // Bespoke Obsidian Carbon-Graphite metallic fan cowl with gleaming Champagne-Gold longitudinal speed band!
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.00, '#1f2837'); // flush shoulder behind polished bare-aluminum inlet lip
  g.addColorStop(0.14, '#141b26'); // gleaming obsidian-graphite composite fan cowl
  g.addColorStop(0.92, '#101620');
  g.addColorStop(1.00, '#0c1119'); // C-duct translating reverser parting lip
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
  //   - Razor-slim longitudinal Brushed Champagne-Gold & Satin-Platinum accent band
  //   - Compact authentic red ICAO "JET INTAKE" warning triangle & arrow
  //   - Flush anodized inspection latches
  [0.25, 0.75].forEach((uf) => {
    const cx = uf * w;
    const stripeU = uf === 0.25 ? cx - 64 : cx + 52;
    ctx.fillStyle = '#dfbe5c';
    ctx.fillRect(stripeU, h * 0.16, 12, h * 0.82);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(stripeU + (uf === 0.25 ? 14 : -6), h * 0.16, 3.5, h * 0.82);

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

  // Gleaming Deep Obsidian Carbon-Graphite vertical stabilizer base
  const g = ctx.createLinearGradient(0, size, 0, 0);
  g.addColorStop(0.0, '#080b11');
  g.addColorStop(0.55, '#131924');
  g.addColorStop(1.0, '#1f2838');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Swept Brushed Champagne-Gold & Pearl-Ivory geometric flagship wing-chevron livery emblem!
  const goldSwoosh = ctx.createLinearGradient(0, size * 0.82, size, size * 0.14);
  goldSwoosh.addColorStop(0.0, '#b88c1e');
  goldSwoosh.addColorStop(0.45, '#f2da8a');
  goldSwoosh.addColorStop(1.0, '#d4af37');
  ctx.fillStyle = goldSwoosh;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.56);
  ctx.quadraticCurveTo(size * 0.44, size * 0.39, size, size * 0.16);
  ctx.lineTo(size, size * 0.33);
  ctx.quadraticCurveTo(size * 0.48, size * 0.55, 0, size * 0.74);
  ctx.closePath();
  ctx.fill();

  // Crisp parallel glacier-white secondary aerodynamic blade
  ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
  ctx.beginPath();
  ctx.moveTo(0, size * 0.77);
  ctx.quadraticCurveTo(size * 0.48, size * 0.58, size, size * 0.36);
  ctx.lineTo(size, size * 0.415);
  ctx.quadraticCurveTo(size * 0.48, size * 0.635, 0, size * 0.825);
  ctx.closePath();
  ctx.fill();

  // Fine upper brushed-gold hairline speed blade
  ctx.fillStyle = 'rgba(240, 215, 136, 0.75)';
  ctx.beginPath();
  ctx.moveTo(0, size * 0.48);
  ctx.quadraticCurveTo(size * 0.42, size * 0.32, size, size * 0.09);
  ctx.lineTo(size, size * 0.12);
  ctx.quadraticCurveTo(size * 0.42, size * 0.35, 0, size * 0.51);
  ctx.closePath();
  ctx.fill();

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

  // Clean factory-fresh Airbus composite light-grey polyurethane wing finish
  const wg = ctx.createLinearGradient(0, 0, size, 0);
  wg.addColorStop(0.0, '#e2e8f0');
  wg.addColorStop(0.5, '#edf2f7');
  wg.addColorStop(1.0, '#e2e8f0');
  ctx.fillStyle = wg;
  ctx.fillRect(0, 0, size, size);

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
  barrel.castShadow = true;
  unit.add(barrel);

  // Sculpted Landing Gear Strut Fairing Doors (strictly inside barrel height — zero bounding-box impact!)
  if (doorSpec) {
    const doorMat = new THREE.MeshStandardMaterial({
      color: doorSpec.color || 0xe6ebf2,
      roughness: doorSpec.roughness !== undefined ? doorSpec.roughness : 0.30,
      metalness: doorSpec.metalness !== undefined ? doorSpec.metalness : 0.12
    });
    if (doorSpec.type === 'main') {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.052, barrelLen * 0.86, 0.56), doorMat);
      door.position.set(doorSpec.side * 0.22, -barrelLen * 0.48, 0.02);
      unit.add(door);
    } else if (doorSpec.type === 'nose') {
      // Compact, tucked nose-gear bay side doors hugging the upper nosewheel well (no boxy slab!)
      [-0.22, 0.22].forEach((dx) => {
        const nd = new THREE.Mesh(new THREE.BoxGeometry(0.036, barrelLen * 0.42, 0.46), doorMat);
        nd.position.set(dx, -barrelLen * 0.24, -0.04);
        nd.rotation.z = dx > 0 ? -0.14 : 0.14;
        unit.add(nd);
      });
    }
  }

  const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, restLength * 0.58, 8), strutMat);
  brace.position.set(0, -restLength * 0.28, -0.38);
  brace.rotation.x = 0.48;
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

  const tireMeshes = [];
  const brakeHubMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.44 });
  const lugMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.90, roughness: 0.18 });
  wheelCoords.forEach(([wx, wz]) => {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.30, 22), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(wx, wheelY, wz);
    tire.castShadow = true;
    bogie.add(tire);
    tireMeshes.push(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * 0.54, wheelRadius * 0.54, 0.315, 16), hubMat);
    rim.rotation.z = Math.PI / 2;
    rim.position.set(wx, wheelY, wz);
    bogie.add(rim);

    // Recessed brake-cooling wheel dish & central axle cap (clearly visible inside A220 open wheel bins!)
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * 0.38, wheelRadius * 0.38, 0.328, 12), brakeHubMat);
    dish.rotation.z = Math.PI / 2;
    dish.position.set(wx, wheelY, wz);
    bogie.add(dish);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * 0.17, wheelRadius * 0.17, 0.342, 10), lugMat);
    cap.rotation.z = Math.PI / 2;
    cap.position.set(wx, wheelY, wz);
    bogie.add(cap);
  });

  if (isSteerable) {
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfffef0 });
    [-0.13, 0.13].forEach((lx) => {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.09, 10), lampMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(lx, -barrelLen * 0.72, -0.18);
      steerPivot.add(lamp);
    });
  }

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
    { z: -13.950, w: 1.742, hTop: 1.900, hBot: 1.715, cy:  0.235, expTop: 2.20, expBot: 2.34 }, // Aft side-window blend
    { z: -13.100, w: 1.750, hTop: 1.920, hBot: 1.735, cy:  0.255, expTop: 2.20, expBot: 2.35 },
    { z: -12.200, w: 1.750, hTop: 1.920, hBot: 1.740, cy:  0.260, expTop: 2.20, expBot: 2.35 },
    { z:  -8.500, w: 1.750, hTop: 1.920, hBot: 1.740, cy:  0.260, expTop: 2.20, expBot: 2.35 },
    { z:  -4.200, w: 1.820, hTop: 1.920, hBot: 1.960, cy:  0.260, expTop: 2.20, expBot: 2.55 },
    { z:   0.500, w: 1.900, hTop: 1.920, hBot: 2.080, cy:  0.260, expTop: 2.20, expBot: 2.65 },
    { z:   4.600, w: 1.820, hTop: 1.920, hBot: 1.920, cy:  0.260, expTop: 2.20, expBot: 2.50 },
    { z:   7.800, w: 1.750, hTop: 1.920, hBot: 1.740, cy:  0.260, expTop: 2.20, expBot: 2.35 },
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

  // Studio-Grade Gleaming Aerospace Polyurethane Clearcoat PBR Materials + Illuminated Cabin Windows!
  // Balanced envMapIntensity (0.78) prevents whiteout under bright sun while preserving silky clearcoat reflections!
  const fuselageMat = new THREE.MeshPhysicalMaterial({
    map: skinMap,
    bumpMap: skinBump,
    bumpScale: 0.014,
    roughnessMap: skinRough,
    roughness: 1.0,
    metalness: 0.08,
    clearcoat: 0.90,
    clearcoatRoughness: 0.085,
    envMapIntensity: 0.78,
    alphaMap: skinAlpha,
    alphaTest: 0.5,
    emissive: new THREE.Color(0xffdfa6),
    emissiveMap: skinEmissive,
    emissiveIntensity: 0.20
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
  // Sleek Obsidian Carbon-Graphite + Champagne-Gold Winglet & Rudder Livery Accent
  const createWingletLiveryTex = () => {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 512, 0, 0);
    bg.addColorStop(0.0, '#0a0e16');
    bg.addColorStop(0.6, '#141b27');
    bg.addColorStop(1.0, '#1f2939');
    g.fillStyle = bg;
    g.fillRect(0, 0, 512, 512);
    // Bold brushed champagne-gold & white speed ribbon along curved winglet
    g.fillStyle = '#e4c158';
    g.fillRect(0, 224, 512, 58);
    g.fillStyle = '#f8fafc';
    g.fillRect(0, 290, 512, 16);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const wingletLiveryMat = new THREE.MeshStandardMaterial({
    map: createWingletLiveryTex(),
    roughness: 0.18,
    metalness: 0.30,
    envMapIntensity: 0.92
  });
  const cobaltMat = new THREE.MeshStandardMaterial({
    color: 0x111722,
    roughness: 0.18,
    metalness: 0.30,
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

  // Authentic ITO Electrically-Heated Laminated Airbus A220 Aviation Glazing (subtle green-sapphire sky sheen!)
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a2438,
    emissive: 0x03111c,
    emissiveIntensity: 0.22,
    roughness: 0.015,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.015,
    iridescence: 0.38,
    iridescenceIOR: 1.42,
    envMapIntensity: 1.85,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false
  });

  // Outer fuselage skin with smooth 2048px curved 4-pane Airbus A220 windshield alpha cutout!
  const fuselage = new THREE.Mesh(buildLoftedFuselage(fuselageStations, 72, null, false, 0), fuselageMat);
  fuselage.castShadow = true;
  fuselage.receiveShadow = true;
  body.add(fuselage);

  // Full matching-UV dark interior structural cabin liner (-48 mm recessed, exact same 4-pane opening!)
  const cabinLiner = new THREE.Mesh(buildLoftedFuselage(fuselageStations, 72, null, false, -0.048), cabinLinerMat);
  body.add(cabinLiner);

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

    // Chrome L-shaped pitot probe mounted on forward nose cheek below cockpit side window!
    const pitotBase = evalFuselagePoint(fuselageStations, -14.60, 0.50 - sideSign * 0.235, 0.004);
    const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.010, 0.24, 8), chromeMat);
    pitot.rotation.x = Math.PI / 2;
    pitot.position.set(pitotBase.x + sideSign * 0.045, pitotBase.y, pitotBase.z - 0.06);
    frameGroup.add(pitot);
  });
  body.add(frameGroup);

  // APU Exhaust Pipe ending strictly at z = +19.71 m (Length = 19.71 - (-19.00) = 38.71 m exact!)
  const apuPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.21, 0.42, 16), titaniumMat);
  apuPipe.rotation.x = Math.PI / 2;
  apuPipe.position.set(0, 1.24, 19.50);
  body.add(apuPipe);

  const cockpit = buildVirtualCockpit3D('a220');
  body.add(cockpit.group);

  // Dorsal Satcom Radome & VHF Blade Antennas
  const satcom = new THREE.Mesh(new THREE.SphereGeometry(0.50, 16, 10), whiteMat);
  satcom.scale.set(0.75, 0.40, 2.2);
  satcom.position.set(0, 2.22, 2.8);
  body.add(satcom);

  [-8.5, 6.2].forEach((az) => {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.38, 0.32), whiteMat);
    blade.position.set(0, 2.30, az);
    blade.rotation.x = -0.35;
    body.add(blade);
  });

  // 1C. CAD-Lofted Supercritical NACA Wing + Curved Blended Winglets (exact tip x = ±17.55 m -> 35.10 m span!)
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

  const buildA220WingSide = (side) => {
    const stations = a220WingStations.map((st) => ({ ...st, x: st.x * side, rollRad: st.rollRad * side }));
    const ordered = side > 0 ? stations : stations.slice().reverse();
    const mesh = new THREE.Mesh(buildLoftedAirfoilSurface(ordered, 18, true), wingMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  body.add(buildA220WingSide(1), buildA220WingSide(-1));

  // Gleaming Polished Bare-Aluminum Leading-Edge Thermal Anti-Ice Slats + Conformal Cobalt Blended Winglets!
  [-1, 1].forEach((side) => {
    body.add(buildLeadingEdgeStrip(a220WingStations, side, 1.65, 15.65, 0.082, chromeMat));

    const wlStations = a220WingStations.slice(4).map((st) => ({
      ...st,
      x: st.x * side,
      rollRad: st.rollRad * side,
      thickness: st.thickness * 1.05
    }));
    const wlOrdered = side > 0 ? wlStations : wlStations.slice().reverse();
    const wlWrap = new THREE.Mesh(buildLoftedAirfoilSurface(wlOrdered, 12, true), wingletLiveryMat);
    wlWrap.castShadow = true;
    body.add(wlWrap);
  });

  // 4 Underwing Teardrop Flap-Track Fairings per wing (aligned to exact lower airfoil surface via evalWingSurface!)
  [-1, 1].forEach((side) => {
    [
      { x:  3.85, len: 2.35 },
      { x:  6.95, len: 2.05 },
      { x:  9.55, len: 1.80 },
      { x: 11.55, len: 1.48 }
    ].forEach((ftf) => {
      const pt = evalWingSurface(a220WingStations, ftf.x, 0.85, -1);
      const canoe = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 8), whiteMat);
      canoe.scale.set(0.84, 0.88, ftf.len / 0.38);
      canoe.position.set(side * pt.x, pt.y - 0.13, pt.z + 0.14);
      canoe.rotation.x = -pt.twistRad;
      canoe.castShadow = true;
      body.add(canoe);
    });
  });

  // 1D. EXACT 0.000 m WING-CONFORMING CONTROL SURFACES (TRUE 3D SWEPT + DIHEDRAL HINGE AXES!)
  // Fowler Flaps (inboard Yehudi + outboard tapered span — crisp seam contrast, 100% flush at 0°, slide aft + drop cleanly!)
  const flapInL = createConformingWingControlSurface(a220WingStations, -1, 1.95, 5.32, 0.76, 1.00, 'trailing', flapMat);
  const flapOutL = createConformingWingControlSurface(a220WingStations, -1, 5.58, 11.65, 0.74, 1.00, 'trailing', flapMat);
  const flapInR = createConformingWingControlSurface(a220WingStations,  1, 1.95, 5.32, 0.76, 1.00, 'trailing', flapMat);
  const flapOutR = createConformingWingControlSurface(a220WingStations,  1, 5.58, 11.65, 0.74, 1.00, 'trailing', flapMat);
  body.add(flapInL.holder, flapOutL.holder, flapInR.holder, flapOutR.holder);

  // 10 Authentic Upper-Wing Flight/Ground Spoilers (5 tightly-integrated panels per wing matching real Airbus A220-300!)
  // Sit seamlessly flush inside the composite wing contour when stowed; pop +47° UP revealing recessed dark actuator bays!
  const spoilers = [];
  const spoilerBays = [];
  const spoilerSpans = [
    [2.20, 5.26, 0.56, 0.74],
    [5.58, 7.10, 0.56, 0.73],
    [7.16, 8.68, 0.56, 0.73],
    [8.74, 10.24, 0.56, 0.73],
    [10.30, 11.68, 0.55, 0.73]
  ];
  [-1, 1].forEach((side) => {
    spoilerSpans.forEach(([xIn, xOut, cfLE, cfTE]) => {
      const sp = createConformingWingControlSurface(a220WingStations, side, xIn, xOut, cfLE, cfTE, 'spoiler', spoilerMat);
      body.add(sp.holder);
      spoilers.push(sp);

      // Flush recessed dark composite bay liner (hidden at 0°, smoothly revealed when speedbrakes pop UP!)
      const bay = createConformingWingControlSurface(a220WingStations, side, xIn + 0.03, xOut - 0.03, cfLE + 0.01, cfTE - 0.01, 'spoiler', spoilerBayMat);
      bay.pivot.position.y = -0.0012;
      bay.holder.visible = false;
      body.add(bay.holder);
      spoilerBays.push(bay.holder);
    });
  });

  // Outboard Ailerons (100% flush tapered wing trailing edge; Bank RIGHT -> R TE UP [rx<0], L TE DOWN [rx>0]!)
  const aileronL = createConformingWingControlSurface(a220WingStations, -1, 11.88, 15.48, 0.70, 1.00, 'trailing', wingMat);
  const aileronR = createConformingWingControlSurface(a220WingStations,  1, 11.88, 15.48, 0.70, 1.00, 'trailing', wingMat);
  body.add(aileronL.holder, aileronR.holder);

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
    color: 0x151d2a,
    roughness: 0.21,
    metalness: 0.26,
    envMapIntensity: 0.88
  });
  const lipAlumMat = new THREE.MeshStandardMaterial({
    color: 0xe6edf5,
    roughness: 0.18,
    metalness: 0.78,
    envMapIntensity: 0.95
  });
  const intakeLinerMat = new THREE.MeshStandardMaterial({
    color: 0x5c6674,
    roughness: 0.68,
    metalness: 0.18,
    side: THREE.BackSide
  });
  const fanBladeMat = new THREE.MeshStandardMaterial({
    color: 0x7a8899,
    roughness: 0.26,
    metalness: 0.78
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
  const sweptBladeGeo = buildSweptFanBladeGeo();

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

  // 3. Open-Ended Acoustic-Lined Intake Duct (NEVER blocks the fan!!)
  const pwIntakeDuctGeo = new THREE.CylinderGeometry(0.935, 0.930, 1.05, 32, 1, true);
  pwIntakeDuctGeo.rotateX(Math.PI / 2);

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

    // 18-Blade Wide-Chord Swept Titanium PW1500G Geared Fan + White Airbus Spiral Spinner!
    const fan = new THREE.Group();
    fan.position.z = -1.26;
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.62, 20), spinnerSwirlMat);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.z = -0.24;
    fan.add(spinner);

    for (let b = 0; b < 18; b++) {
      const ang = (b / 18) * Math.PI * 2;
      const blade = new THREE.Mesh(sweptBladeGeo, fanBladeMat);
      blade.rotation.z = ang;
      fan.add(blade);
    }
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

    body.add(eng);
  });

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

  // NACA Horizontal Tailplanes + Leading-Edge Anti-Ice Trim + Exact 0.000 m Conforming Elevators!
  const a220HStabStations = [
    { x: 0.52, y: 1.36, z: 14.95, chord: 2.95, thickness: 0.092, camber: -0.008, twistDeg: 0, rollRad: 0 },
    { x: 6.40, y: 2.04, z: 17.60, chord: 1.20, thickness: 0.082, camber: -0.006, twistDeg: 0, rollRad: 0 }
  ];
  const buildHStabSide = (side) => {
    const pts = a220HStabStations.map((st) => ({ ...st, x: st.x * side }));
    const m = new THREE.Mesh(buildLoftedAirfoilSurface(side > 0 ? pts : pts.slice().reverse(), 14, true), wingMat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };
  body.add(buildHStabSide(1), buildHStabSide(-1));
  body.add(
    buildLeadingEdgeStrip(a220HStabStations, -1, 0.68, 6.32, 0.095, chromeMat),
    buildLeadingEdgeStrip(a220HStabStations,  1, 0.68, 6.32, 0.095, chromeMat)
  );

  // Elevators flush-conformed along true swept+dihedral horizontal stabilizer hinge axis (pitchCmd > 0 -> rx < 0 -> TE UP!)
  const elevatorL = createConformingWingControlSurface(a220HStabStations, -1, 0.85, 6.22, 0.66, 1.00, 'trailing', wingMat);
  const elevatorR = createConformingWingControlSurface(a220HStabStations,  1, 0.85, 6.22, 0.66, 1.00, 'trailing', wingMat);
  body.add(elevatorL.holder, elevatorR.holder);

  // 1G. Retractable Tricycle Gear matching exact specs (bottomY = -3.45 m exact!) + Open Un-Doored Belly Wheel Bins!
  // Real Airbus A220-300 belly has two open circular wheel wells (no closing main wheel doors) with dark interior
  // structural cavities and rubber aerodynamic brush-seal lips — the main tires & metallic hubs sit visibly flush inside!
  const wheelBinLinerMat = new THREE.MeshStandardMaterial({
    color: 0x0e141e,
    roughness: 0.88,
    metalness: 0.25,
    side: THREE.DoubleSide
  });
  const wheelBinSealMat = new THREE.MeshStandardMaterial({
    color: 0x161c26,
    roughness: 0.90,
    metalness: 0.08
  });
  [-0.92, 0.92].forEach((bx) => {
    const binGroup = new THREE.Group();
    binGroup.position.set(bx, -1.16, 1.00);
    // Open-bottom recessed cylindrical wheel well bay extending upward inside lower wing-body fairing
    const wellWall = new THREE.Mesh(new THREE.CylinderGeometry(0.625, 0.625, 1.04, 24, 1, true), wheelBinLinerMat);
    binGroup.add(wellWall);
    // Upper structural wheel-bay ceiling bulkhead
    const wellCeiling = new THREE.Mesh(new THREE.CircleGeometry(0.625, 24), wheelBinLinerMat);
    wellCeiling.rotation.x = Math.PI / 2;
    wellCeiling.position.y = 0.51;
    binGroup.add(wellCeiling);
    // Flush black aerodynamic rubber brush-seal lip hugging the belly contour
    const sealLip = new THREE.Mesh(new THREE.TorusGeometry(0.625, 0.036, 8, 28), wheelBinSealMat);
    sealLip.rotation.x = Math.PI / 2;
    sealLip.rotation.y = bx < 0 ? -0.22 : 0.22;
    sealLip.position.y = -0.49;
    binGroup.add(sealLip);
    body.add(binGroup);
  });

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

  // Aviation Nav, Strobe & Anti-Collision Beacons (within exact 35.10 m span!)
  const navRed = createNavLight(0xff2233, 0.14);
  navRed.position.set(-16.95, 0.82, 3.60);
  const navGreen = createNavLight(0x22ff66, 0.14);
  navGreen.position.set(16.95, 0.82, 3.60);
  const strobeL = createNavLight(0xffffff, 0.14);
  strobeL.position.set(-17.41, 2.62, 5.18);
  const strobeR = createNavLight(0xffffff, 0.14);
  strobeR.position.set(17.41, 2.62, 5.18);
  const beaconTop = createNavLight(0xff1122, 0.16);
  beaconTop.position.set(0, 2.22, -1.8);
  const beaconBot = createNavLight(0xff1122, 0.16);
  beaconBot.position.set(0, -1.84, 0.5);
  const tailNavWhite = createNavLight(0xffffff, 0.13);
  tailNavWhite.position.set(0, 1.38, 19.45);
  body.add(navRed, navGreen, strobeL, strobeR, beaconTop, beaconBot, tailNavWhite);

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

  // 6. Optical Bloom Halo Sprites & Volumetric Landing Beams on sibling `effectsRoot`
  //    (keeps `model.root` CAD bounding box 100.00% pure to 0.00% dimensional error!)
  const effectsRoot = new THREE.Group();
  const haloNavR = createHaloSprite(0xff2233, 1.35, 0.72);
  haloNavR.position.copy(navRed.position);
  const haloNavG = createHaloSprite(0x22ff66, 1.35, 0.72);
  haloNavG.position.copy(navGreen.position);
  const haloStrobeL = createHaloSprite(0xffffff, 2.2, 0.82);
  haloStrobeL.position.copy(strobeL.position);
  const haloStrobeR = createHaloSprite(0xffffff, 2.2, 0.82);
  haloStrobeR.position.copy(strobeR.position);
  const haloBeaconTop = createHaloSprite(0xff1e2d, 1.9, 0.82);
  haloBeaconTop.position.copy(beaconTop.position);
  const haloBeaconBot = createHaloSprite(0xff1e2d, 1.7, 0.78);
  haloBeaconBot.position.copy(beaconBot.position);
  const haloTailWhite = createHaloSprite(0xfff8e8, 1.25, 0.65);
  haloTailWhite.position.copy(tailNavWhite.position);

  const haloLandL = createHaloSprite(0xfff6dc, 1.45, 0.75);
  haloLandL.position.set(-2.15, -0.78, -3.55);
  const haloLandR = createHaloSprite(0xfff6dc, 1.45, 0.75);
  haloLandR.position.set(2.15, -0.78, -3.55);
  const haloNoseTaxi = createHaloSprite(0xfff6dc, 1.35, 0.75);
  haloNoseTaxi.position.set(0, -2.25, -14.85);

  const beamLandL = createVolumetricBeam(36, 4.4, 0xfff3d4);
  beamLandL.position.set(-2.15, -0.78, -3.55);
  beamLandL.rotation.x = -0.05;
  const beamLandR = createVolumetricBeam(36, 4.4, 0xfff3d4);
  beamLandR.position.set(2.15, -0.78, -3.55);
  beamLandR.rotation.x = -0.05;

  effectsRoot.add(
    haloNavR, haloNavG, haloStrobeL, haloStrobeR,
    haloBeaconTop, haloBeaconBot, haloTailWhite,
    haloLandL, haloLandR, haloNoseTaxi, beamLandL, beamLandR
  );

  const rig = {
    aileronL,
    aileronR,
    flaps: [flapInL, flapOutL, flapInR, flapOutR],
    spoilers,
    elevators: [elevatorL, elevatorR],
    rudder,
    noseGear,
    leftGear,
    rightGear,
    fanRotors
  };

  return {
    root,
    effectsRoot,
    rig,
    cockpit,
    updateVisuals(state, time = 0, skyState = null) {
      const n1Norm = Math.max(0, (state.n1 - 20) / 80);
      const spinStep = 0.07 + n1Norm * 0.48;
      fanRotors.forEach((f) => { f.rotation.z += spinStep; });

      // Translating thrust reverser sleeves (base position.z = 0 -> slides +0.48 m aft on reverse!)
      const revOpen = state.reverseActive ? 0.48 : 0;
      reverserSleeves.forEach((s) => { s.position.z += (revOpen - s.position.z) * 0.18; });

      exhaustGlows.forEach((g) => {
        g.scale.set(0.75 + n1Norm * 0.4, 0.35 + n1Norm * 1.1, 0.75 + n1Norm * 0.4);
        g.material.opacity = 0.03 + n1Norm * 0.16;
      });

      cockpit.throttlePivot.rotation.x = -0.35 - (state.throttle || 0) * 0.85;

      // Exact verified aerodynamic deflection signs!
      const p = state.ctrlPitch || 0;
      const r = state.ctrlRoll || 0;
      const y = state.ctrlYaw || 0;
      const fl = state.flapsPos || 0;
      const sp = state.spoilersDeploy || 0;

      // Pitch UP (p > 0) -> Elevator TE UP (rx < 0)
      elevatorL.pivot.rotation.x = -p * 0.42;
      elevatorR.pivot.rotation.x = -p * 0.42;

      // Bank RIGHT (r > 0) -> Right Aileron TE UP (rx < 0), Left Aileron TE DOWN (rx > 0)
      aileronR.pivot.rotation.x = -r * 0.44;
      aileronL.pivot.rotation.x = r * 0.44;

      // Yaw RIGHT (y > 0) -> Rudder TE RIGHT (ry > 0)
      rudder.pivot.rotation.y = y * 0.45;

      // Flaps Extended (fl > 0) -> Fowler aft slide along local +eZ inside wing-aligned holder + TE DOWN (rx > 0)!
      const fDrop = fl * 0.52;
      flapInL.pivot.position.z = fl * 0.48;
      flapInR.pivot.position.z = fl * 0.48;
      flapOutL.pivot.position.z = fl * 0.40;
      flapOutR.pivot.position.z = fl * 0.40;
      flapInL.pivot.rotation.x = fDrop;
      flapInR.pivot.rotation.x = fDrop;
      flapOutL.pivot.rotation.x = fDrop;
      flapOutR.pivot.rotation.x = fDrop;

      // Spoilers Deployed (sp > 0) -> Upper-wing TE pops cleanly UP (rx < 0) around exact 3D swept+dihedral hinge,
      // revealing the dark recessed wing spoiler bays underneath ONLY while deployed!
      spoilers.forEach((s) => { s.pivot.rotation.x = -sp * 0.82; });
      const bayVis = sp > 0.025;
      spoilerBays.forEach((b) => { b.visible = bayVis; });

      // Gear Retraction, Oleo Strut Compression & Nosewheel Steering!
      // Authentic Airbus A220-300 kinematics:
      //   - Nose gear retracts FORWARD & UPWARD into closed nosewheel bay (hidden once doors close)
      //   - Left & Right main gear fold INWARD directly into the open, un-doored circular belly wheel bins
      //     (x = ±0.92 m, z = +1.00 m) — the main wheels NEVER disappear; their outer tires & metallic hubcaps
      //     remain visibly recessed flush inside the exposed circular belly wheel bins in flight!
      const gd = state.gearDeploy !== undefined ? state.gearDeploy : 1;
      const retract = 1 - gd;
      gearGroup.visible = true;
      noseGear.unit.visible = gd > 0.04;
      noseGear.unit.rotation.x = retract * 1.52;

      leftGear.unit.visible = true;
      leftGear.unit.position.set(
        gearSpec[1].attachPos[0] + retract * 0.41,
        gearSpec[1].attachPos[1] - retract * 0.14,
        gearSpec[1].attachPos[2]
      );
      leftGear.unit.rotation.z = retract * 1.545;

      rightGear.unit.visible = true;
      rightGear.unit.position.set(
        gearSpec[2].attachPos[0] - retract * 0.41,
        gearSpec[2].attachPos[1] - retract * 0.14,
        gearSpec[2].attachPos[2]
      );
      rightGear.unit.rotation.z = -retract * 1.545;

      const comp = state.wheelCompressions || [0.18, 0.22, 0.22];
      noseGear.bogie.position.y = comp[0] * 0.42;
      leftGear.bogie.position.y = comp[1] * 0.42;
      rightGear.bogie.position.y = comp[2] * 0.42;

      // Nosewheel Steer RIGHT (steerRad > 0) -> ry < 0!
      noseGear.steerPivot.rotation.y = -(state.noseSteerRad || 0);

      // Rolling tire spin on ground
      if (state.onGround && state.speedMps > 0.2) {
        const spin = state.speedMps * 0.03;
        [noseGear, leftGear, rightGear].forEach((g) => {
          g.tireMeshes.forEach((t) => { t.rotation.x -= spin; });
        });
      }

      // Dynamic Dusk / Night Aircraft Lighting Modulation (guarantees crystal-clear visibility at night, ZERO hotspots!)
      const night = skyState ? skyState.nightFactor : 0;
      const dusk = skyState ? Math.max(night, skyState.goldenFactor * 0.55) : 0.25;

      // Cabin windows & tail logo wash glow warmly at sunset and crisply at night!
      fuselageMat.emissiveIntensity = 0.04 + night * 1.35 + (skyState ? skyState.goldenFactor * 0.45 : 0);
      tailMat.emissiveIntensity = 0.02 + night * 0.56 + (skyState ? skyState.goldenFactor * 0.14 : 0);

      tailWashLight.intensity = night * 8.5 + (skyState ? skyState.goldenFactor * 2.2 : 0);

      // Landing / Taxi LED SpotLight & Volumetric Cones active whenever gear is extended or on ground!
      const landOn = gd > 0.5 || state.onGround;
      landingSpot.intensity = landOn ? (night * 68 + (skyState ? skyState.goldenFactor * 18 : 0)) : 0;
      haloLandL.visible = landOn && night > 0.15;
      haloLandR.visible = landOn && night > 0.15;
      haloNoseTaxi.visible = landOn && dusk > 0.25;
      // Show subtle volumetric landing-light beams specifically in deep twilight & night!
      beamLandL.visible = landOn && night > 0.30;
      beamLandR.visible = landOn && night > 0.30;
      if (beamLandL.material) beamLandL.material.opacity = night * 0.045;
      if (beamLandR.material) beamLandR.material.opacity = night * 0.045;

      const cyc = time % 1.3;
      const strobeOn = cyc < 0.07 || (cyc > 0.14 && cyc < 0.21);
      strobeL.visible = strobeOn;
      strobeR.visible = strobeOn;
      haloStrobeL.visible = strobeOn;
      haloNavR.visible = night > 0.12;
      haloNavG.visible = night > 0.12;
      haloStrobeR.visible = strobeOn;

      const bOn = (time % 1.05) < 0.14;
      beaconTop.visible = bOn;
      beaconBot.visible = bOn;
      haloBeaconTop.visible = bOn;
      haloBeaconBot.visible = bOn;
      beaconFlashLight.intensity = bOn ? (1.2 + night * 5.5) : 0;
    }
  };
}

// =========================================================================
// 2. NORTHROP GRUMMAN B-2 SPIRIT CAD-LOFTED BUILDER
//    Exact Target Dimensions: Span 52.43 m, Length 21.03 m, Height 5.18 m
// =========================================================================
function createCadB2Model() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const { map: ramMap, bumpMap: ramBump } = createB2RamTextures();
  const ramMat = new THREE.MeshStandardMaterial({
    map: ramMap,
    bumpMap: ramBump,
    bumpScale: 0.018,
    roughness: 0.52,
    metalness: 0.14,
    envMapIntensity: 1.0,
    emissive: new THREE.Color(0x132033),
    emissiveIntensity: 0.04
  });
  const darkRamMat = new THREE.MeshStandardMaterial({ color: 0x141820, roughness: 0.54, metalness: 0.42 });
  const heatTileMat = new THREE.MeshStandardMaterial({ color: 0x2d2a2e, roughness: 0.72, metalness: 0.55 });
  // Authentic Northrop Grumman B-2 Spirit Smoked Gold-Indium-Tin-Oxide (ITO) Radar-Reflective Stealth Glazing
  const goldCanopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x161108,
    emissive: 0x181105,
    emissiveIntensity: 0.14,
    roughness: 0.025,
    metalness: 0.80,
    clearcoat: 1.0,
    clearcoatRoughness: 0.015,
    envMapIntensity: 2.55,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const b2LinerMat = new THREE.MeshStandardMaterial({
    color: 0x05070b,
    roughness: 0.96,
    side: THREE.BackSide
  });

  // 2A. Continuous 19-Station Reflexed-Airfoil Flying Wing
  // Exact Span = 2 * 26.215 = 52.43 m; Exact Length: z = -10.51 .. +10.52 = 21.03 m!
  // Centerline deck lowered cleanly below cockpit glareshield so the flying wing NEVER pokes gray behind the glass!
  const halfSpan = [
    { x:  0.000, y: 0.06, z: -10.51, chord: 21.03, thickness: 0.092, camber: 0.012, reflex: 0.018, twistDeg:  0.5 },
    { x:  1.800, y: 0.14, z:  -9.35, chord: 18.35, thickness: 0.114, camber: 0.014, reflex: 0.019, twistDeg:  0.4 },
    { x:  3.900, y: 0.20, z:  -7.95, chord: 15.35, thickness: 0.134, camber: 0.016, reflex: 0.021, twistDeg:  0.2 },
    { x:  6.500, y: 0.12, z:  -6.25, chord: 14.25, thickness: 0.119, camber: 0.016, reflex: 0.020, twistDeg:  0.0 },
    { x:  8.600, y: 0.08, z:  -4.88, chord: 13.48, thickness: 0.108, camber: 0.015, reflex: 0.018, twistDeg: -0.3 },
    { x: 11.400, y: 0.06, z:  -3.05, chord: 10.60, thickness: 0.102, camber: 0.014, reflex: 0.016, twistDeg: -0.6 },
    { x: 14.200, y: 0.05, z:  -1.22, chord:  6.40, thickness: 0.096, camber: 0.012, reflex: 0.015, twistDeg: -1.0 },
    { x: 18.800, y: 0.04, z:   1.78, chord:  5.12, thickness: 0.088, camber: 0.010, reflex: 0.012, twistDeg: -1.6 },
    { x: 23.400, y: 0.04, z:   4.78, chord:  3.52, thickness: 0.080, camber: 0.008, reflex: 0.010, twistDeg: -2.2 },
    { x: 26.215, y: 0.06, z:   6.62, chord:  1.10, thickness: 0.062, camber: 0.004, reflex: 0.006, twistDeg: -2.6 }
  ];

  const fullStations = [];
  for (let i = halfSpan.length - 1; i >= 1; i--) {
    fullStations.push({ ...halfSpan[i], x: -halfSpan[i].x, rollRad: 0 });
  }
  for (let i = 0; i < halfSpan.length; i++) {
    fullStations.push({ ...halfSpan[i], rollRad: 0 });
  }

  const b2Wing = new THREE.Mesh(buildLoftedAirfoilSurface(fullStations, 20, true), ramMat);
  b2Wing.castShadow = true;
  b2Wing.receiveShadow = true;
  body.add(b2Wing);

  // 2B. Authentic Northrop Grumman B-2 Spirit Blended Hawk-Beak Centerbody Spine & 4-Pane Stealth Canopy!
  //     Flows continuously from sharp prow (z = -10.35 m) all the way aft between S-duct nacelles (z = +7.40 m) -> ZERO detached egg seam!
  //     Peak strictly at y = 2.295 m -> Total Height = 2.295 - (-2.88) = 5.175 m (0.09% error vs 5.18 m exact spec!)
  const b2CanopyStations = [
    { z: -10.35, w: 0.24, hTop: 0.14, hBot: 0.08, cy: 0.42, expTop: 2.00, expBot: 2.0 }, // Hawk-beak nose tip blend
    { z:  -9.40, w: 1.12, hTop: 0.46, hBot: 0.14, cy: 0.78, expTop: 2.15, expBot: 2.0 }, // Sloped radar nose deck
    { z:  -8.40, w: 1.76, hTop: 0.74, hBot: 0.20, cy: 1.00, expTop: 2.32, expBot: 2.0 }, // Lower stealth windscreen prow (y=1.74 m)
    { z:  -7.45, w: 2.16, hTop: 1.00, hBot: 0.26, cy: 1.06, expTop: 2.48, expBot: 2.0 }, // Steep angular 4-pane windscreen mid-plane
    { z:  -6.45, w: 2.38, hTop: 1.15, hBot: 0.30, cy: 1.12, expTop: 2.42, expBot: 2.0 }, // Upper brow & A-pillar crown (y=2.27 m)
    { z:  -5.40, w: 2.46, hTop: 1.165, hBot: 0.32, cy: 1.13, expTop: 2.30, expBot: 2.0 }, // Crown peak (y=2.295 m exact!)
    { z:  -4.00, w: 2.50, hTop: 1.04, hBot: 0.34, cy: 1.06, expTop: 2.12, expBot: 2.0 }, // Dual ACES II ejection hatch deck
    { z:  -2.20, w: 2.46, hTop: 0.86, hBot: 0.32, cy: 0.96, expTop: 1.94, expBot: 2.0 }, // Blended spine between S-duct inlets
    { z:  -0.20, w: 2.28, hTop: 0.68, hBot: 0.28, cy: 0.86, expTop: 1.82, expBot: 2.0 }, // UARRSI refueling slipway ridge
    { z:   2.20, w: 1.98, hTop: 0.48, hBot: 0.22, cy: 0.76, expTop: 1.72, expBot: 2.0 }, // Long tapered dorsal centerbody spine
    { z:   4.80, w: 1.54, hTop: 0.26, hBot: 0.16, cy: 0.68, expTop: 1.65, expBot: 2.0 },
    { z:   7.40, w: 0.95, hTop: 0.10, hBot: 0.10, cy: 0.62, expTop: 1.60, expBot: 2.0 }  // Seamless aft centerbody feathering
  ];

  const { map: b2CanMap, bumpMap: b2CanBump, roughnessMap: b2CanRough, alphaMap: b2CanAlpha } =
    createB2CanopyTextures(b2CanopyStations);

  const b2CanopySkinMat = new THREE.MeshStandardMaterial({
    map: b2CanMap,
    bumpMap: b2CanBump,
    bumpScale: 0.016,
    roughnessMap: b2CanRough,
    roughness: 1.0,
    metalness: 0.15,
    envMapIntensity: 1.0,
    emissive: new THREE.Color(0x132033),
    emissiveIntensity: 0.04,
    alphaMap: b2CanAlpha,
    alphaTest: 0.5
  });
  const b2LinerCutMat = new THREE.MeshStandardMaterial({
    color: 0x05070b,
    roughness: 0.96,
    alphaMap: b2CanAlpha,
    alphaTest: 0.5,
    side: THREE.BackSide
  });

  // High-resolution 64-segment stealth canopy shell WITH razor-crisp angular 4-pane alphaMap cutout!
  const b2Fairing = new THREE.Mesh(buildLoftedFuselage(b2CanopyStations, 64, null, false, 0), b2CanopySkinMat);
  b2Fairing.castShadow = true;
  b2Fairing.receiveShadow = true;
  body.add(b2Fairing);

  const b2Liner = new THREE.Mesh(buildLoftedFuselage(b2CanopyStations, 64, null, false, -0.042), b2LinerCutMat);
  body.add(b2Liner);

  // Flush Recessed Smoked Gold-ITO Metallic Stealth Glass Patch directly beneath the 4 angular window apertures!
  const b2GlassPatch = (zMid, uMid) => zMid > -8.40 && zMid < -4.85 && uMid > 0.24 && uMid < 0.76;
  const b2Glass = new THREE.Mesh(buildLoftedFuselage(b2CanopyStations, 64, b2GlassPatch, true, -0.016), goldCanopyMat);
  b2Glass.renderOrder = 3;
  body.add(b2Glass);

  // Recessed INTERIOR Structural Center V-Post & A-Pillars ONLY (-0.026 m inside glass — outer stealth skin stays 100% flush!)
  const b2FrameGroup = new THREE.Group();
  const sampleB2RecessedMer = (u, zA, zB, n = 8, off = -0.026) => {
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(evalFuselagePoint(b2CanopyStations, THREE.MathUtils.lerp(zA, zB, i / n), u, off));
    return pts;
  };
  // Steeply raked recessed center V-post
  b2FrameGroup.add(buildSurfaceStrut(sampleB2RecessedMer(0.500, -8.28, -6.90, 8, -0.026), 0.022, darkRamMat));
  // Recessed swept A-pillars (Port & Starboard)
  [1, -1].forEach((sideSign) => {
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const z = THREE.MathUtils.lerp(-7.04, -6.30, t);
      const y = THREE.MathUtils.lerp(1.52, 2.03, t);
      const { u } = projectWorldYZToFuselageUV(b2CanopyStations, z, y, sideSign);
      pts.push(evalFuselagePoint(b2CanopyStations, z, u, -0.026));
    }
    b2FrameGroup.add(buildSurfaceStrut(pts, 0.020, darkRamMat));
  });
  body.add(b2FrameGroup);

  const cockpit = buildVirtualCockpit3D('b2');
  body.add(cockpit.group);

  // Dorsal Universal Aerial Refueling Receptacle Slipway (UARRSI) flush along the blended dorsal spine!
  const uarrsiFrame = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 1.95), heatTileMat);
  uarrsiFrame.position.set(0, 1.66, -0.95);
  uarrsiFrame.rotation.x = 0.14;
  const uarrsiTrough = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 1.42), darkRamMat);
  uarrsiTrough.position.set(0, 1.67, -0.98);
  uarrsiTrough.rotation.x = 0.14;
  body.add(uarrsiFrame, uarrsiTrough);

  // 2C. Blended Dorsal S-Duct Sawtooth Nacelles + Ceramic Exhaust Troughs
  const exhaustGlows = [];
  [-3.65, 3.65].forEach((ix) => {
    const nac = new THREE.Mesh(
      buildLoftedFuselage([
        { z: -4.2, w: 1.15, hTop: 0.52, hBot: 0.14, cy: 1.05, expTop: 2.3, expBot: 2.0 },
        { z: -1.8, w: 1.52, hTop: 0.86, hBot: 0.14, cy: 1.10, expTop: 2.3, expBot: 2.0 },
        { z:  1.4, w: 1.48, hTop: 0.78, hBot: 0.14, cy: 1.02, expTop: 2.2, expBot: 2.0 },
        { z:  4.2, w: 1.22, hTop: 0.32, hBot: 0.10, cy: 0.84, expTop: 2.1, expBot: 2.0 }
      ], 24),
      ramMat
    );
    nac.position.x = ix;
    nac.castShadow = true;
    body.add(nac);

    const mouth = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.66, 0.34), darkRamMat);
    mouth.position.set(ix, 1.26, -4.15);
    mouth.rotation.y = ix < 0 ? 0.35 : -0.35;
    body.add(mouth);

    const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.66, 1.15), ramMat);
    splitter.position.set(ix, 1.26, -4.25);
    body.add(splitter);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.20, 0.15, 3.1), heatTileMat);
    deck.position.set(ix, 0.96, 5.6);
    body.add(deck);

    const glow = new THREE.Mesh(
      new THREE.BoxGeometry(1.70, 0.10, 2.1),
      new THREE.MeshBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.16 })
    );
    glow.position.set(ix, 1.06, 6.05);
    body.add(glow);
    exhaustGlows.push(glow);
  });

  // 2D. Leading-Edge Hinged Elevons, Beaver-Tail & Clamshell Wingtip Split Drag-Rudders (seamlessly RAM-matched!)
  const b2ControlMat = new THREE.MeshStandardMaterial({
    map: ramMap,
    color: 0xd8dee6,
    roughness: 0.52,
    metalness: 0.16,
    envMapIntensity: 0.95
  });
  const elevonL = createHingedSurface(5.4, 0.13, 0.92, b2ControlMat);
  elevonL.pivot.position.set(-19.5, 0.06, 6.19);
  elevonL.pivot.rotation.y = 0.295;
  const elevonR = createHingedSurface(5.4, 0.13, 0.92, b2ControlMat);
  elevonR.pivot.position.set(19.5, 0.06, 6.19);
  elevonR.pivot.rotation.y = -0.295;

  const beaverTail = createHingedSurface(1.3, 0.12, 0.62, b2ControlMat);
  beaverTail.pivot.position.set(0, 0.62, 9.90);
  body.add(elevonL.pivot, elevonR.pivot, beaverTail.pivot);

  // Wingtip Clamshell Split Drag-Rudders (aligned cleanly along 27° trailing-edge sweep, exact 21.03 m length!)
  const dragLTop = createHingedSurface(2.6, 0.09, 0.78, b2ControlMat);
  dragLTop.pivot.position.set(-24.3, 0.08, 7.35);
  dragLTop.pivot.rotation.y = -0.20;
  const dragLBot = createHingedSurface(2.6, 0.09, 0.78, b2ControlMat);
  dragLBot.pivot.position.set(-24.3, -0.04, 7.35);
  dragLBot.pivot.rotation.y = -0.20;

  const dragRTop = createHingedSurface(2.6, 0.09, 0.78, b2ControlMat);
  dragRTop.pivot.position.set(24.3, 0.08, 7.35);
  dragRTop.pivot.rotation.y = 0.20;
  const dragRBot = createHingedSurface(2.6, 0.09, 0.78, b2ControlMat);
  dragRBot.pivot.position.set(24.3, -0.04, 7.35);
  dragRBot.pivot.rotation.y = 0.20;
  body.add(dragLTop.pivot, dragLBot.pivot, dragRTop.pivot, dragRBot.pivot);

  // 2E. Heavy 4-Wheel Main Bogie Gear + Twin Nose Gear (bottomY = -2.88 m exact -> Height = 5.18 m!) + Stealth Doors
  const gearSpec = AIRCRAFT_SPECS.b2.gear.wheels;
  const gearGroup = new THREE.Group();
  const noseGear = createGearAssembly(gearSpec[0].restLength, 2, gearSpec[0].wheelRadius, true, { type: 'nose', color: 0x3b404a, roughness: 0.54, metalness: 0.25 });
  noseGear.unit.position.set(...gearSpec[0].attachPos);
  const leftGear = createGearAssembly(gearSpec[1].restLength, 4, gearSpec[1].wheelRadius, false, { type: 'main', side: -1, color: 0x3b404a, roughness: 0.54, metalness: 0.25 });
  leftGear.unit.position.set(...gearSpec[1].attachPos);
  const rightGear = createGearAssembly(gearSpec[2].restLength, 4, gearSpec[2].wheelRadius, false, { type: 'main', side: 1, color: 0x3b404a, roughness: 0.54, metalness: 0.25 });
  rightGear.unit.position.set(...gearSpec[2].attachPos);
  gearGroup.add(noseGear.unit, leftGear.unit, rightGear.unit);
  body.add(gearGroup);

  // Flush stealth nav lights, dorsal beacon, low-vis green formation strips & optimized night rig!
  const navRed = createNavLight(0xff2233, 0.12);
  navRed.position.set(-26.08, 0.12, 7.6);
  const navGreen = createNavLight(0x22ff66, 0.12);
  navGreen.position.set(26.08, 0.12, 7.6);
  const beacon = createNavLight(0xf43f5e, 0.11);
  beacon.position.set(0, 1.54, 0.95);
  body.add(navRed, navGreen, beacon);

  // Subtle green-cyan USAF low-visibility stealth formation strips on dorsal wingtips (keeps B-2 legible at night!)
  const formMat = new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.65 });
  [-1, 1].forEach((s) => {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.03, 0.18), formMat);
    strip.position.set(s * 22.8, 0.38, 6.4);
    strip.rotation.y = -s * 0.54;
    body.add(strip);
  });

  const b2BeaconLight = new THREE.PointLight(0xf43f5e, 0, 16, 1.8);
  b2BeaconLight.position.set(0, 1.82, 0.95);
  const b2LandingSpot = new THREE.SpotLight(0xfff6e0, 140, 280, Math.PI * 0.24, 0.58, 1.2);
  b2LandingSpot.position.set(0, -1.25, -7.8);
  const b2LandingTarget = new THREE.Object3D();
  b2LandingTarget.position.set(0, -8.5, -78.0);
  body.add(b2BeaconLight, b2LandingSpot, b2LandingTarget);
  b2LandingSpot.target = b2LandingTarget;

  const effectsRoot = new THREE.Group();
  const haloB2R = createHaloSprite(0xff2233, 3.0, 0.9);
  haloB2R.position.copy(navRed.position);
  const haloB2G = createHaloSprite(0x22ff66, 3.0, 0.9);
  haloB2G.position.copy(navGreen.position);
  const haloB2Beacon = createHaloSprite(0xf43f5e, 2.4, 0.72);
  haloB2Beacon.position.copy(beacon.position);
  const b2Beam = createVolumetricBeam(44, 6.2, 0xfff3d4);
  b2Beam.position.set(0, -1.55, -7.5);
  b2Beam.rotation.x = -0.06;
  effectsRoot.add(haloB2R, haloB2G, haloB2Beacon, b2Beam);

  const rig = {
    aileronL: elevonL,
    aileronR: elevonR,
    elevators: [elevonL, elevonR, beaverTail],
    dragLTop,
    dragLBot,
    dragRTop,
    dragRBot,
    noseGear,
    leftGear,
    rightGear
  };

  return {
    root,
    effectsRoot,
    rig,
    cockpit,
    updateVisuals(state, time = 0, skyState = null) {
      const n1Norm = Math.max(0, (state.n1 - 20) / 80);
      exhaustGlows.forEach((g) => {
        g.material.opacity = 0.05 + n1Norm * 0.30;
        g.scale.z = 0.75 + n1Norm * 0.75;
      });
      cockpit.throttlePivot.rotation.x = -0.35 - (state.throttle || 0) * 0.85;

      const p = state.ctrlPitch || 0;
      const r = state.ctrlRoll || 0;
      const y = state.ctrlYaw || 0;
      const fl = state.flapsPos || 0;
      const sp = state.spoilersDeploy || 0;

      // Exact aerodynamic signs:
      // Pitch UP (p > 0) -> Elevons & Beaver-tail TE UP (rx < 0)
      // Bank RIGHT (r > 0) -> Right elevon TE UP (rx < 0), Left elevon TE DOWN (rx > 0)
      elevonR.pivot.rotation.x = -p * 0.34 - r * 0.34 + fl * 0.20;
      elevonL.pivot.rotation.x = -p * 0.34 + r * 0.34 + fl * 0.20;
      beaverTail.pivot.rotation.x = -p * 0.30;

      // Wingtip Split Drag-Rudders:
      // Yaw RIGHT (y > 0) -> RIGHT wingtip clamshell splits open (top UP [rx<0], bot DOWN [rx>0])!
      // Airbrake / Spoilers -> BOTH tips open symmetrically!
      const symDrag = sp * 0.72 + fl * 0.20;
      const openR = Math.min(0.92, Math.max(0, y) * 0.68 + symDrag);
      const openL = Math.min(0.92, Math.max(0, -y) * 0.68 + symDrag);
      dragRTop.pivot.rotation.x = -openR;
      dragRBot.pivot.rotation.x = openR;
      dragLTop.pivot.rotation.x = -openL;
      dragLBot.pivot.rotation.x = openL;

      // Real Northrop Grumman B-2 Spirit kinematics:
      //   - Main 4-wheel bogies retract UPWARD & FORWARD straight into the deep wing-root bays (+rx, zero sideways swing!)
      //   - Nose twin-wheel gear retracts UPWARD & AFT into the forward centerbody bay (-rx!)
      const gd = state.gearDeploy !== undefined ? state.gearDeploy : 1;
      const retract = 1 - gd;
      gearGroup.visible = gd > 0.04;
      noseGear.unit.rotation.x = -retract * 1.50;
      noseGear.unit.position.y = gearSpec[0].attachPos[1] + retract * 0.40;
      leftGear.unit.rotation.z = 0;
      rightGear.unit.rotation.z = 0;
      leftGear.unit.rotation.x = retract * 1.50;
      rightGear.unit.rotation.x = retract * 1.50;
      leftGear.unit.position.y = gearSpec[1].attachPos[1] + retract * 0.45;
      rightGear.unit.position.y = gearSpec[2].attachPos[1] + retract * 0.45;

      const comp = state.wheelCompressions || [0.18, 0.22, 0.22];
      noseGear.bogie.position.y = comp[0] * 0.38;
      leftGear.bogie.position.y = comp[1] * 0.38;
      rightGear.bogie.position.y = comp[2] * 0.38;
      noseGear.steerPivot.rotation.y = -(state.noseSteerRad || 0);

      if (state.onGround && state.speedMps > 0.2) {
        const spin = state.speedMps * 0.03;
        [noseGear, leftGear, rightGear].forEach((g) => {
          g.tireMeshes.forEach((t) => { t.rotation.x -= spin; });
        });
      }

      const night = skyState ? skyState.nightFactor : 0;
      const dusk = skyState ? Math.max(night, skyState.goldenFactor * 0.65) : 0.35;
      ramMat.emissiveIntensity = 0.04 + night * 0.30;
      formMat.opacity = 0.20 + dusk * 0.75;
      const landOn = gd > 0.5 || state.onGround;
      b2LandingSpot.intensity = landOn ? (18 + night * 240 + dusk * 55) : 0;
      b2Beam.visible = landOn && night > 0.25;
      haloB2R.visible = night > 0.12;
      haloB2G.visible = night > 0.12;
      if (b2Beam.material) b2Beam.material.opacity = night * 0.065;

      const bOn = (time % 1.2) < 0.14;
      beacon.visible = bOn;
      haloB2Beacon.visible = bOn;
      b2BeaconLight.intensity = bOn ? (10 + dusk * 32) : 0;
    }
  };
}

export function createAircraftModel(aircraftId) {
  if (aircraftId === 'b2') return createCadB2Model();
  return createCadA220Model();
}

export async function loadHybridAircraftModel(aircraftId, onLoadedExternal) {
  const spec = AIRCRAFT_SPECS[aircraftId] || AIRCRAFT_SPECS.a220;
  const external = await tryLoadExternalAircraftGLB(aircraftId, spec);
  if (external && onLoadedExternal) onLoadedExternal(external);
}
