import * as THREE from 'three';
import { AIRPORTS_DATA, RUNWAY_HALF_LEN, WORLD_HALF_SIZE } from '../core/config.js';
import { getTerrainHeight } from '../world/terrain.js';

/**
 * High-DPI Primary Flight Display (PFD), Multi-Function Display (MFD / ECAM),
 * Bottom Glass Cockpit Bezel, Mini-ND & Fullscreen Tactical Navigation Display!
 * Renders directly onto BOTH the 3D Virtual Cockpit CanvasTextures AND the 2D Glass HUD!
 */
export class AvionicsRenderer {
  constructor() {
    this._prevIas = 0;
    this._iasRateSmooth = 0;
    this._mfdFrameSkip = 0;
    this._terrainThumb = null;
  }

  /**
   * Pre-bake a crisp Collins Pro Line Fusion vector topographic elevation contour & cyan shoreline chart!
   * Replaces any crude solid green landmass blob with crisp avionics vector elevation isolines & shorelines!
   */
  _ensureTerrainThumb() {
    if (this._terrainThumb || typeof document === 'undefined') return this._terrainThumb;
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    const span = WORLD_HALF_SIZE * 2;
    const heights = new Float32Array(size * size);

    for (let py = 0; py < size; py++) {
      const wz = ((py / size) - 0.5) * span;
      for (let px = 0; px < size; px++) {
        const wx = ((px / size) - 0.5) * span;
        heights[py * size + px] = getTerrainHeight(wx, wz);
      }
    }

    const WATER_H = 6.2;
    const CONTOUR_STEP = 65;

    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const h = heights[py * size + px];
        const hR = heights[py * size + Math.min(size - 1, px + 1)];
        const hD = heights[Math.min(size - 1, py + 1) * size + px];
        const idx = (py * size + px) * 4;

        // Crisp dark avionics backdrop (subtle dark ocean vs deep charcoal landmass)
        let r = 6, g = 11, b = 17;
        if (h <= WATER_H) {
          r = 6; g = 16; b = 28; // Deep tactical ocean/lake water
        } else if (h < 140) {
          r = 10; g = 18; b = 20; // Low valley dark slate
        } else if (h < 280) {
          r = 15; g = 24; b = 24; // Foothill elevation tier
        } else if (h < 410) {
          r = 28; g = 28; b = 22; // Elevated alpine ridge tier
        } else {
          r = 44; g = 40; b = 34; // High mountain summit tier
        }

        // Exact pixel-crisp vector coastal & lake shoreline detection!
        const isShore =
          (h <= WATER_H && (hR > WATER_H || hD > WATER_H)) ||
          (h > WATER_H && (hR <= WATER_H || hD <= WATER_H));
        if (isShore) {
          r = 38; g = 168; b = 212; // Crisp Collins cyan vector shoreline
        } else if (h > WATER_H + 6) {
          // Exact vector topographic elevation contour isolines (every 65 m, single-pixel crisp!)
          const band = Math.floor(h / CONTOUR_STEP);
          const bandR = Math.floor(hR / CONTOUR_STEP);
          const bandD = Math.floor(hD / CONTOUR_STEP);
          if (band !== bandR || band !== bandD) {
            if (h > 360) {
              r = 152; g = 132; b = 84; // High alpine ridge amber-gold contour
            } else if (h > 190) {
              r = 76; g = 116; b = 96;  // Mid-elevation sage contour
            } else {
              r = 34; g = 86; b = 74;   // Subtle lowland contour isoline
            }
          }
        }

        // Subtle lat/lon vector navigation graticule grid
        if ((px % 64 === 0 || py % 64 === 0) && !isShore) {
          r += 8; g += 12; b += 15;
        }

        img.data[idx] = Math.min(255, r);
        img.data[idx + 1] = Math.min(255, g);
        img.data[idx + 2] = Math.min(255, b);
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    this._terrainThumb = c;
    return c;
  }

  /**
   * Render Authentic Airbus / Garmin G3000 Primary Flight Display (PFD) onto any target canvas
   * (Used for BOTH the 3D Virtual Cockpit screen AND the bottom HUD glass bezel!)
   */
  renderPFD(canvas, fdm, autopilot, dt = 0.016) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const scale = Math.min(w / 512, h / 384);
    ctx.save();
    ctx.clearRect(0, 0, w, h);

    // Track smooth 6-second IAS trend vector (kts/sec * 6)
    const rawRate = (fdm.iasKts - this._prevIas) / Math.max(0.008, dt);
    this._prevIas = fdm.iasKts;
    this._iasRateSmooth += (rawRate - this._iasRateSmooth) * Math.min(1, dt * 3.5);
    const trend6s = THREE.MathUtils.clamp(this._iasRateSmooth * 6.0, -45, 45);

    // Base dark avionics screen backdrop
    ctx.fillStyle = '#070b11';
    ctx.fillRect(0, 0, w, h);

    const fmaH = Math.round(32 * scale);
    const tapeW = Math.round(92 * scale);
    const altTapeW = Math.round(98 * scale);
    const vsiW = Math.round(30 * scale);
    const hsiH = Math.round(50 * scale);

    const ahX = tapeW + 7 * scale;
    const ahY = fmaH + 5 * scale;
    const ahW = w - tapeW - altTapeW - vsiW - 18 * scale;
    const ahH = h - fmaH - hsiH - 10 * scale;
    const cx = ahX + ahW * 0.5;
    const cy = ahY + ahH * 0.5;

    // -------------------------------------------------------------------------
    // 1. TOP FMA (FLIGHT MODE ANNUNCIATOR) STRIP
    // -------------------------------------------------------------------------
    ctx.fillStyle = '#0c131d';
    ctx.fillRect(0, 0, w, fmaH);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = Math.max(1, scale);
    ctx.beginPath();
    ctx.moveTo(0, fmaH);
    ctx.lineTo(w, fmaH);
    ctx.stroke();

    const fma = autopilot ? autopilot.fmaText : { thr: 'MAN', vert: '---', lat: '---', ap: 'OFF' };
    const fmaCols = [
      { txt: fma.thr, col: fma.thr === 'TOGA' ? '#f59e0b' : fma.thr === 'SPEED' ? '#22c55e' : '#f8fafc' },
      { txt: fma.vert, col: fma.vert === 'G/S' || fma.vert === 'FLARE' ? '#e879f9' : '#22c55e' },
      { txt: fma.lat, col: fma.lat === 'LOC' || fma.lat === 'ALIGN' ? '#e879f9' : '#22c55e' },
      { txt: fma.ap, col: autopilot?.enabled ? '#38bdf8' : '#94a3b8' }
    ];
    const colW = w / 4;
    ctx.font = `800 ${Math.round(14.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fmaCols.forEach((fc, idx) => {
      if (idx > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.beginPath();
        ctx.moveTo(idx * colW, 4 * scale);
        ctx.lineTo(idx * colW, fmaH - 4 * scale);
        ctx.stroke();
      }
      ctx.fillStyle = fc.col;
      ctx.fillText(fc.txt, idx * colW + colW * 0.5, fmaH * 0.52);
    });

    // -------------------------------------------------------------------------
    // 2. ARTIFICIAL HORIZON, PITCH LADDER, BANK SCALE, SLIP BALL & FLIGHT DIRECTOR
    // -------------------------------------------------------------------------
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(ahX, ahY, ahW, ahH, 8 * scale);
    ctx.clip();

    const pxPerDeg = ahH / 38;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(THREE.MathUtils.degToRad(-fdm.rollDeg));
    ctx.translate(0, fdm.pitchDeg * pxPerDeg);

    // Sky gradient
    const skyGrad = ctx.createLinearGradient(0, -ahH * 1.4, 0, 0);
    skyGrad.addColorStop(0, '#0a3a72');
    skyGrad.addColorStop(1, '#2280c8');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(-ahW * 1.5, -ahH * 1.6, ahW * 3, ahH * 1.6);

    // Ground gradient
    const gndGrad = ctx.createLinearGradient(0, 0, 0, ahH * 1.4);
    gndGrad.addColorStop(0, '#784e27');
    gndGrad.addColorStop(1, '#3d2410');
    ctx.fillStyle = gndGrad;
    ctx.fillRect(-ahW * 1.5, 0, ahW * 3, ahH * 1.6);

    // Horizon line
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.6 * scale;
    ctx.beginPath();
    ctx.moveTo(-ahW * 1.4, 0);
    ctx.lineTo(ahW * 1.4, 0);
    ctx.stroke();

    // Pitch Ladder (-30° to +30° every 5°) — Bold high-legibility numerals!
    ctx.strokeStyle = 'rgba(255,255,255,0.94)';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(13.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.lineWidth = 1.9 * scale;
    for (let deg = -30; deg <= 30; deg += 5) {
      if (deg === 0) continue;
      const py = -deg * pxPerDeg;
      const half = (deg % 10 === 0 ? 38 : 18) * scale;
      ctx.beginPath();
      ctx.moveTo(-half, py);
      ctx.lineTo(half, py);
      ctx.stroke();
      if (deg % 10 === 0) {
        ctx.textAlign = 'right';
        ctx.fillText(`${Math.abs(deg)}`, -half - 6 * scale, py + 1);
        ctx.textAlign = 'left';
        ctx.fillText(`${Math.abs(deg)}`, half + 6 * scale, py + 1);
      }
    }
    ctx.restore();

    // Bank Scale Arc (Top of Horizon) + Bank Pointer + Live Slip/Skid Trapezoid Ball!
    const arcR = Math.min(ahW, ahH) * 0.44;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.7 * scale;
    const bankTicks = [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60];
    bankTicks.forEach((ang) => {
      const r = THREE.MathUtils.degToRad(ang - 90);
      const len = ang % 30 === 0 ? 11 * scale : 6 * scale;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(r) * arcR, cy + Math.sin(r) * arcR);
      ctx.lineTo(cx + Math.cos(r) * (arcR + len), cy + Math.sin(r) * (arcR + len));
      ctx.stroke();
    });

    // Rotating Bank Triangle + Slip/Skid Indicator
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(THREE.MathUtils.degToRad(-fdm.rollDeg));
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(0, -arcR + 1 * scale);
    ctx.lineTo(-6.5 * scale, -arcR + 11 * scale);
    ctx.lineTo(6.5 * scale, -arcR + 11 * scale);
    ctx.closePath();
    ctx.fill();

    // Live Slip/Skid Ball under bank pointer!
    const slipShift = THREE.MathUtils.clamp(fdm.slipBall || 0, -1, 1) * 14 * scale;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(slipShift - 6 * scale, -arcR + 13 * scale, 12 * scale, 4.5 * scale);
    ctx.restore();

    // Flight Director (FD) Crossbars (Vibrant Green/Magenta Airbus Crosshairs!)
    if (autopilot && autopilot.flightDirector) {
      const fdDy = THREE.MathUtils.clamp((fdm.pitchDeg - autopilot.fdPitchDeg) * pxPerDeg, -ahH * 0.35, ahH * 0.35);
      const fdDx = THREE.MathUtils.clamp((autopilot.fdRollDeg - fdm.rollDeg) * 1.9 * scale, -ahW * 0.32, ahW * 0.32);
      ctx.strokeStyle = autopilot.enabled ? '#22c55e' : '#e879f9';
      ctx.lineWidth = 2.8 * scale;
      ctx.beginPath();
      ctx.moveTo(cx - 36 * scale, cy + fdDy);
      ctx.lineTo(cx + 36 * scale, cy + fdDy);
      ctx.moveTo(cx + fdDx, cy - 36 * scale);
      ctx.lineTo(cx + fdDx, cy + 36 * scale);
      ctx.stroke();
    }

    // Fixed Center Aircraft Reticle (Bold High-Contrast Yellow/Black Bars)
    ctx.strokeStyle = '#facc15';
    ctx.fillStyle = '#070b11';
    ctx.lineWidth = 3.0 * scale;
    ctx.fillRect(cx - 4.5 * scale, cy - 4.5 * scale, 9 * scale, 9 * scale);
    ctx.strokeRect(cx - 4.5 * scale, cy - 4.5 * scale, 9 * scale, 9 * scale);
    ctx.beginPath();
    ctx.moveTo(cx - 48 * scale, cy);
    ctx.lineTo(cx - 18 * scale, cy);
    ctx.lineTo(cx - 18 * scale, cy + 9 * scale);
    ctx.moveTo(cx + 48 * scale, cy);
    ctx.lineTo(cx + 18 * scale, cy);
    ctx.lineTo(cx + 18 * scale, cy + 9 * scale);
    ctx.stroke();

    // ILS Localizer (bottom) & Glideslope (right) Scales + Magenta Diamonds!
    if (autopilot && autopilot.ilsValid) {
      const locY = ahY + ahH - 14 * scale;
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1.4 * scale;
      [-2, -1, 1, 2].forEach((dot) => {
        ctx.beginPath();
        ctx.arc(cx + dot * 19 * scale, locY, 3.0 * scale, 0, Math.PI * 2);
        ctx.stroke();
      });
      const locX = cx + THREE.MathUtils.clamp(autopilot.locDeviation, -1, 1) * 38 * scale;
      ctx.fillStyle = '#e879f9';
      ctx.beginPath();
      ctx.moveTo(locX, locY - 6 * scale);
      ctx.lineTo(locX + 6 * scale, locY);
      ctx.lineTo(locX, locY + 6 * scale);
      ctx.lineTo(locX - 6 * scale, locY);
      ctx.closePath();
      ctx.fill();

      const gsX = ahX + ahW - 14 * scale;
      [-2, -1, 1, 2].forEach((dot) => {
        ctx.beginPath();
        ctx.arc(gsX, cy + dot * 19 * scale, 3.0 * scale, 0, Math.PI * 2);
        ctx.stroke();
      });
      const gsY = cy - THREE.MathUtils.clamp(autopilot.gsDeviation, -1, 1) * 38 * scale;
      ctx.fillStyle = '#e879f9';
      ctx.beginPath();
      ctx.moveTo(gsX, gsY - 6 * scale);
      ctx.lineTo(gsX + 6 * scale, gsY);
      ctx.lineTo(gsX, gsY + 6 * scale);
      ctx.lineTo(gsX - 6 * scale, gsY);
      ctx.closePath();
      ctx.fill();
    }

    // Radar Altimeter Digital Readout (< 2,500 ft AGL!)
    if (fdm.aglFt < 2500) {
      const ra = Math.round(fdm.aglFt / 5) * 5;
      ctx.fillStyle = 'rgba(7,11,17,0.88)';
      ctx.fillRect(cx - 34 * scale, ahY + ahH - 40 * scale, 68 * scale, 22 * scale);
      ctx.fillStyle = fdm.aglFt < 400 ? '#f59e0b' : '#22c55e';
      ctx.font = `800 ${Math.round(16 * scale)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(`${ra}`, cx, ahY + ahH - 28 * scale);
    }
    ctx.restore();

    // -------------------------------------------------------------------------
    // 3. LEFT IAS / MACH TAPE WITH V-SPEED ARCS & BOLD HIGH-LEGIBILITY READOUT
    // -------------------------------------------------------------------------
    ctx.save();
    ctx.fillStyle = 'rgba(13, 19, 28, 0.96)';
    ctx.fillRect(3 * scale, ahY, tapeW, ahH);
    ctx.beginPath();
    ctx.rect(3 * scale, ahY, tapeW, ahH);
    ctx.clip();

    const ktsPerPx = 2.85 * scale;
    const vs = fdm.spec.vSpeeds;
    const ias = fdm.iasKts;
    const speedToY = (s) => cy - (s - ias) * ktsPerPx;

    const stallLim = fdm.flapsIndex > 0 ? vs.vs0Flaps : vs.vs1Clean;
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(tapeW - 4 * scale, speedToY(stallLim), 7 * scale, ahH);
    ctx.fillRect(tapeW - 4 * scale, 0, 7 * scale, Math.max(0, speedToY(vs.vmo)));
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(tapeW - 2.5 * scale, speedToY(vs.vno), 4.5 * scale, Math.max(0, speedToY(stallLim) - speedToY(vs.vno)));
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(tapeW - 7 * scale, speedToY(vs.vfe1), 3.5 * scale, Math.max(0, speedToY(vs.vs0Flaps) - speedToY(vs.vfe1)));

    const minS = Math.max(0, Math.floor((ias - 80) / 10) * 10);
    const maxS = Math.ceil((ias + 80) / 10) * 10;
    ctx.strokeStyle = '#cbd5e1';
    ctx.fillStyle = '#f1f5f9';
    ctx.font = `700 ${Math.round(15 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.lineWidth = 1.6 * scale;
    for (let s = minS; s <= maxS; s += 10) {
      const yy = speedToY(s);
      ctx.beginPath();
      ctx.moveTo(tapeW - 12 * scale, yy);
      ctx.lineTo(tapeW - 2 * scale, yy);
      ctx.stroke();
      if (s % 20 === 0) ctx.fillText(`${s}`, tapeW - 16 * scale, yy + 1);
    }

    // 6-Second Speed Trend Vector (Yellow arrow!)
    if (Math.abs(trend6s) > 1.5) {
      const ty = speedToY(ias + trend6s);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3.0 * scale;
      ctx.beginPath();
      ctx.moveTo(tapeW - 4 * scale, cy);
      ctx.lineTo(tapeW - 4 * scale, ty);
      ctx.stroke();
    }
    ctx.restore();

    // Oversized High-Contrast IAS Center Readout Window with Pointer Chevron!
    const boxH = 34 * scale;
    ctx.fillStyle = '#03060b';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.2 * scale;
    ctx.beginPath();
    ctx.moveTo(4 * scale, cy - boxH * 0.5);
    ctx.lineTo(tapeW - 11 * scale, cy - boxH * 0.5);
    ctx.lineTo(tapeW + 2 * scale, cy);
    ctx.lineTo(tapeW - 11 * scale, cy + boxH * 0.5);
    ctx.lineTo(4 * scale, cy + boxH * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(21 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(ias)}`, 4 * scale + (tapeW - 14 * scale) * 0.5, cy + 1);

    ctx.fillStyle = '#22c55e';
    ctx.font = `700 ${Math.round(13.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(`M.${Math.min(99, Math.round(fdm.mach * 100)).toString().padStart(2, '0')}`, tapeW * 0.5 + 2 * scale, ahY + ahH + 16 * scale);

    // -------------------------------------------------------------------------
    // 4. RIGHT BAROMETRIC ALTITUDE TAPE + QNH + BOLD ALTITUDE WINDOW + VSI
    // -------------------------------------------------------------------------
    const altX = w - altTapeW - vsiW - 4 * scale;
    ctx.save();
    ctx.fillStyle = 'rgba(13, 19, 28, 0.96)';
    ctx.fillRect(altX, ahY, altTapeW, ahH);
    ctx.beginPath();
    ctx.rect(altX, ahY, altTapeW, ahH);
    ctx.clip();

    const altFt = fdm.baroAltFt;
    const pxPer100Ft = 25 * scale;
    const altToY = (ft) => cy - ((ft - altFt) / 100) * pxPer100Ft;
    const minA = Math.floor((altFt - 800) / 100) * 100;
    const maxA = Math.ceil((altFt + 800) / 100) * 100;

    ctx.strokeStyle = '#cbd5e1';
    ctx.fillStyle = '#f1f5f9';
    ctx.font = `700 ${Math.round(14.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.lineWidth = 1.6 * scale;
    for (let a = minA; a <= maxA; a += 100) {
      if (a < 0) continue;
      const yy = altToY(a);
      ctx.beginPath();
      ctx.moveTo(altX + 2 * scale, yy);
      ctx.lineTo(altX + 12 * scale, yy);
      ctx.stroke();
      if (a % 200 === 0) ctx.fillText(`${a}`, altX + 16 * scale, yy + 1);
    }

    if (autopilot) {
      const selY = THREE.MathUtils.clamp(altToY(autopilot.selectedAltFt), ahY + 4, ahY + ahH - 4);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.6 * scale;
      ctx.strokeRect(altX + 2 * scale, selY - 6 * scale, 10 * scale, 12 * scale);
    }
    ctx.restore();

    // Oversized High-Contrast Altitude Center Readout Window with Left Pointer Chevron!
    ctx.fillStyle = '#03060b';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.2 * scale;
    ctx.beginPath();
    ctx.moveTo(altX + altTapeW - 2 * scale, cy - boxH * 0.5);
    ctx.lineTo(altX + 11 * scale, cy - boxH * 0.5);
    ctx.lineTo(altX - 2 * scale, cy);
    ctx.lineTo(altX + 11 * scale, cy + boxH * 0.5);
    ctx.lineTo(altX + altTapeW - 2 * scale, cy + boxH * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#4ade80';
    ctx.font = `800 ${Math.round(19.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(altFt)}`, altX + 10 * scale + (altTapeW - 12 * scale) * 0.5, cy + 1);

    ctx.fillStyle = '#38bdf8';
    ctx.font = `700 ${Math.round(12.5 * scale)}px "JetBrains Mono", monospace`;
    const qnhInHg = fdm.atmosphere.getAltimeterInHg ? fdm.atmosphere.getAltimeterInHg() : '29.92';
    ctx.fillText(`QNH ${qnhInHg}`, altX + altTapeW * 0.5, ahY + ahH + 16 * scale);

    // VSI Vertical Speed Scale (far right)
    const vsiX = w - vsiW - 2 * scale;
    ctx.fillStyle = 'rgba(13, 19, 28, 0.96)';
    ctx.fillRect(vsiX, ahY + 12 * scale, vsiW, ahH - 24 * scale);
    const vsiClamped = THREE.MathUtils.clamp(fdm.vsiFpm / 3000, -1, 1);
    const vsiEndY = cy - vsiClamped * (ahH * 0.38);
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 2.6 * scale;
    ctx.beginPath();
    ctx.moveTo(vsiX + vsiW - 3 * scale, cy);
    ctx.lineTo(vsiX + 5 * scale, vsiEndY);
    ctx.stroke();

    // -------------------------------------------------------------------------
    // 5. BOTTOM HSI HEADING TAPE + REQUIRED HEADING BUG + OFF-SCALE TURN ARROWS + WIND
    // -------------------------------------------------------------------------
    const fmtHdg3 = (deg) => {
      const d = ((Math.round(deg) % 360) + 360) % 360;
      return String(d === 0 ? 360 : d).padStart(3, '0');
    };
    const wrap180 = (deg) => {
      let r = (deg + 180) % 360;
      if (r < 0) r += 360;
      return r - 180;
    };

    const hsiY = h - hsiH + 6 * scale;
    const hsiBoxH = hsiH - 8 * scale;
    ctx.save();
    ctx.fillStyle = 'rgba(13, 19, 28, 0.96)';
    ctx.fillRect(ahX, hsiY, ahW, hsiBoxH);
    ctx.beginPath();
    ctx.rect(ahX, hsiY, ahW, hsiBoxH);
    ctx.clip();

    const hdg = fdm.headingDeg;
    const pxPerHdgDeg = 3.2 * scale;
    const halfSpanDeg = Math.ceil((ahW * 0.5) / pxPerHdgDeg) + 5;
    ctx.strokeStyle = '#cbd5e1';
    ctx.fillStyle = '#f1f5f9';
    ctx.font = `700 ${Math.round(13 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    const startH = Math.floor((hdg - halfSpanDeg) / 5) * 5;
    for (let deg = startH; deg <= hdg + halfSpanDeg; deg += 5) {
      const xx = cx + (deg - hdg) * pxPerHdgDeg;
      const major = deg % 10 === 0;
      ctx.beginPath();
      ctx.moveTo(xx, hsiY);
      ctx.lineTo(xx, hsiY + (major ? 9 : 5) * scale);
      ctx.stroke();
      if (major) {
        let disp = ((deg % 360) + 360) % 360;
        const lbl = disp === 0 ? 'N' : disp === 90 ? 'E' : disp === 180 ? 'S' : disp === 270 ? 'W' : `${Math.round(disp / 10)}`;
        ctx.fillText(lbl, xx, hsiY + 24 * scale);
      }
    }

    // Secondary Runway Inbound Course Diamond on bottom rail (when destination locked!)
    if (autopilot && autopilot.rwyCourseDeg !== null) {
      const crsDiff = wrap180(autopilot.rwyCourseDeg - hdg);
      const crsX = cx + crsDiff * pxPerHdgDeg;
      if (crsX >= ahX + 8 * scale && crsX <= ahX + ahW - 8 * scale) {
        const cyBot = hsiY + hsiBoxH - 6 * scale;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.8 * scale;
        ctx.beginPath();
        ctx.moveTo(crsX, cyBot - 5 * scale);
        ctx.lineTo(crsX + 5 * scale, cyBot);
        ctx.lineTo(crsX, cyBot + 5 * scale);
        ctx.lineTo(crsX - 5 * scale, cyBot);
        ctx.closePath();
        ctx.stroke();
      }
    }

    // Primary Required Heading / Selected Heading Bug + Clamped Off-Scale Turn Indicator!
    const hasReqHdg = Boolean(autopilot && autopilot.requiredHdgDeg !== null);
    const activeTargetHdg = hasReqHdg
      ? autopilot.requiredHdgDeg
      : autopilot
      ? autopilot.selectedHdgDeg
      : null;
    const isHdgSelMode = !hasReqHdg || autopilot.requiredHdgMode === 'HDG';
    const bugColor = isHdgSelMode ? '#38bdf8' : '#e879f9';

    let offScaleDir = 0; // -1 left, +1 right
    if (activeTargetHdg !== null) {
      const diff = wrap180(activeTargetHdg - hdg);
      const bx = cx + diff * pxPerHdgDeg;
      const edgePad = 10 * scale;
      if (bx >= ahX + edgePad && bx <= ahX + ahW - edgePad) {
        // Vertical alignment line through heading tape
        ctx.strokeStyle = isHdgSelMode ? 'rgba(56, 189, 248, 0.45)' : 'rgba(232, 121, 249, 0.55)';
        ctx.lineWidth = 1.6 * scale;
        ctx.beginPath();
        ctx.moveTo(bx, hsiY + 9 * scale);
        ctx.lineTo(bx, hsiY + hsiBoxH - 2 * scale);
        ctx.stroke();

        // Authentic Airbus/Garmin Notched Heading Bug on top edge of tape
        ctx.fillStyle = bugColor;
        ctx.beginPath();
        ctx.moveTo(bx - 10 * scale, hsiY);
        ctx.lineTo(bx + 10 * scale, hsiY);
        ctx.lineTo(bx + 10 * scale, hsiY + 9 * scale);
        ctx.lineTo(bx + 4.5 * scale, hsiY + 9 * scale);
        ctx.lineTo(bx, hsiY + 4 * scale);
        ctx.lineTo(bx - 4.5 * scale, hsiY + 9 * scale);
        ctx.lineTo(bx - 10 * scale, hsiY + 9 * scale);
        ctx.closePath();
        ctx.fill();
      } else {
        offScaleDir = diff < 0 ? -1 : 1;
      }
    }

    // Off-Scale Clamped Directional Pill + Chevron at Left or Right Edge of HSI Tape!
    if (offScaleDir !== 0 && activeTargetHdg !== null) {
      const pillW = 54 * scale;
      const pillH = 22 * scale;
      const pillX = offScaleDir < 0 ? ahX + 4 * scale : ahX + ahW - pillW - 4 * scale;
      const pillY = hsiY + (hsiBoxH - pillH) * 0.5;
      ctx.fillStyle = 'rgba(5, 9, 16, 0.94)';
      ctx.strokeStyle = bugColor;
      ctx.lineWidth = 1.7 * scale;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 4 * scale);
      ctx.fill();
      ctx.stroke();

      // Vector Turn Chevron + 3-Digit Target Heading
      ctx.fillStyle = bugColor;
      const midY = pillY + pillH * 0.5;
      ctx.beginPath();
      if (offScaleDir < 0) {
        const ax = pillX + 6 * scale;
        ctx.moveTo(ax, midY);
        ctx.lineTo(ax + 6 * scale, midY - 4.5 * scale);
        ctx.lineTo(ax + 6 * scale, midY + 4.5 * scale);
      } else {
        const ax = pillX + pillW - 6 * scale;
        ctx.moveTo(ax, midY);
        ctx.lineTo(ax - 6 * scale, midY - 4.5 * scale);
        ctx.lineTo(ax - 6 * scale, midY + 4.5 * scale);
      }
      ctx.closePath();
      ctx.fill();

      ctx.font = `800 ${Math.round(12.5 * scale)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const txtX = offScaleDir < 0 ? pillX + 31 * scale : pillX + 23 * scale;
      ctx.fillText(fmtHdg3(activeTargetHdg), txtX, midY + 0.5 * scale);
    }
    ctx.restore();

    // Yellow Center Heading Lubber Box
    ctx.fillStyle = '#03060b';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.9 * scale;
    ctx.fillRect(cx - 26 * scale, hsiY - 5 * scale, 52 * scale, 22 * scale);
    ctx.strokeRect(cx - 26 * scale, hsiY - 5 * scale, 52 * scale, 22 * scale);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(14.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(fmtHdg3(hdg), cx, hsiY + 7 * scale);

    // Live Wind Vector Readout (Bottom Left Corner below IAS!)
    const windY = h - 14 * scale;
    ctx.fillStyle = '#38bdf8';
    ctx.font = `700 ${Math.round(11.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(`${String(Math.round(fdm.windDirDeg)).padStart(3, '0')}°/${Math.round(fdm.windSpeedKts)}KT`, 6 * scale, windY);

    ctx.save();
    ctx.translate(tapeW - 8 * scale, windY - 1 * scale);
    const relWindRad = THREE.MathUtils.degToRad(fdm.windDirDeg - fdm.headingDeg + 180);
    ctx.rotate(relWindRad);
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 1.8 * scale;
    ctx.beginPath();
    ctx.moveTo(0, 7 * scale);
    ctx.lineTo(0, -7 * scale);
    ctx.moveTo(-3.5 * scale, -3 * scale);
    ctx.lineTo(0, -7 * scale);
    ctx.lineTo(3.5 * scale, -3 * scale);
    ctx.stroke();
    ctx.restore();

    // Dedicated Digital Required-Heading Readout (Bottom Right Corner below QNH!)
    if (activeTargetHdg !== null) {
      const diff = wrap180(activeTargetHdg - hdg);
      const turnCue = Math.abs(diff) < 3 ? '' : diff < 0 ? ' L' : ' R';
      const lbl = hasReqHdg ? (autopilot.requiredHdgMode === 'LOC' ? 'LOC' : autopilot.requiredHdgMode === 'HDG' ? 'HDG' : 'REQ') : 'HDG';
      ctx.fillStyle = bugColor;
      ctx.font = `800 ${Math.round(12 * scale)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'right';
      ctx.fillText(`${lbl} ${fmtHdg3(activeTargetHdg)}°${turnCue}`, w - 6 * scale, windY);
    }

    ctx.restore();
  }

  /**
   * Render Authentic 3D Virtual Cockpit MFD / ECAM Screen:
   * - Left half: Top-Down Topographic Moving Map with airports, runways & active ILS flight plan
   * - Right half: Live Engine & Systems ECAM (N1/N2/EGT/FF/Fuel + Flaps/Gear/Spoilers/Trim!)
   */
  renderMFD(canvas, fdm, autopilot) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;

    ctx.save();
    ctx.fillStyle = '#060a10';
    ctx.fillRect(0, 0, w, h);

    const mapW = Math.round(w * 0.56);
    const ecamX = mapW + 8;
    const ecamW = w - ecamX - 6;

    // 1. LEFT HALF: TOPOGRAPHIC MOVING MAP (ND)
    this.renderRadarMap(ctx, 6, 6, mapW - 10, h - 12, fdm, autopilot, true);

    // Divider line
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(mapW + 2, 8);
    ctx.lineTo(mapW + 2, h - 8);
    ctx.stroke();

    // 2. RIGHT HALF: LIVE ENGINE & SYSTEMS ECAM
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`ECAM · ${fdm.spec.shortName.toUpperCase()}`, ecamX + 4, 22);

    // Dual N1 Circular Arc Dials
    const drawGauge = (gx, gy, r, valPct, label, unit) => {
      const start = Math.PI * 0.78;
      const sweep = Math.PI * 1.44;
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(gx, gy, r, start, start + sweep);
      ctx.stroke();

      const frac = THREE.MathUtils.clamp(valPct / 100, 0, 1);
      ctx.strokeStyle = valPct > 92 ? '#f59e0b' : '#22c55e';
      ctx.beginPath();
      ctx.arc(gx, gy, r, start, start + sweep * frac);
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 14px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${valPct.toFixed(0)}${unit}`, gx, gy + 5);
      ctx.fillStyle = '#8b9bb0';
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      ctx.fillText(label, gx, gy + r + 11);
    };

    const g1x = ecamX + ecamW * 0.27;
    const g2x = ecamX + ecamW * 0.73;
    drawGauge(g1x, 76, 30, fdm.n1Pct, 'ENG 1 N1', '%');
    drawGauge(g2x, 76, 30, fdm.n1Pct, 'ENG 2 N1', '%');

    // Engine Telemetry Rows (N2, EGT, Fuel Flow, Fuel Rem)
    const rows = [
      ['N2 CORE', `${fdm.n2Pct.toFixed(1)} %`, '#e2e8f0'],
      ['EGT TEMP', `${Math.round(fdm.egtC)} °C`, fdm.egtC > 840 ? '#f59e0b' : '#22c55e'],
      ['FUEL FLOW', `${Math.round(fdm.fuelFlowKgHr)} KG/H`, '#38bdf8'],
      ['FOB FUEL', `${Math.round(fdm.propulsion.fuelRemainingKg)} KG`, '#e2e8f0'],
      ['ELEV TRIM', `${(fdm.elevatorTrim * 10).toFixed(1)} UP`, '#cbd5e1']
    ];
    let ry = 148;
    rows.forEach(([k, v, col]) => {
      ctx.fillStyle = '#64748b';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(k, ecamX + 6, ry);
      ctx.fillStyle = col;
      ctx.textAlign = 'right';
      ctx.fillText(v, ecamX + ecamW - 6, ry);
      ry += 22;
    });

    // Systems Status Matrix (GEAR 3-GREEN, FLAPS, SPOILERS, PARK BRK, REV)
    const sysY = 266;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(ecamX + 4, sysY - 12);
    ctx.lineTo(ecamX + ecamW - 4, sysY - 12);
    ctx.stroke();

    const badges = [
      { lbl: 'GEAR', val: fdm.gearDeploy > 0.9 ? '3-GRN' : fdm.gearDeploy < 0.1 ? 'UP' : 'TRNS', col: fdm.gearDeploy > 0.9 ? '#22c55e' : '#f59e0b' },
      { lbl: 'FLAPS', val: `POS ${fdm.flapsIndex}`, col: fdm.flapsIndex > 0 ? '#38bdf8' : '#94a3b8' },
      { lbl: 'SPD BRK', val: fdm.spoilersDeploy > 0.1 ? 'EXT' : fdm.spoilersArmed ? 'ARM' : 'RET', col: fdm.spoilersDeploy > 0.1 ? '#f59e0b' : '#22c55e' },
      { lbl: 'BRAKE', val: fdm.parkingBrake ? 'PARK' : fdm.propulsion.reverseActive ? 'REV' : 'NORM', col: fdm.parkingBrake || fdm.propulsion.reverseActive ? '#f59e0b' : '#94a3b8' }
    ];
    const bw = (ecamW - 14) / 2;
    badges.forEach((b, idx) => {
      const bx = ecamX + 4 + (idx % 2) * (bw + 6);
      const by = sysY + Math.floor(idx / 2) * 46;
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(bx, by, bw, 38);
      ctx.strokeRect(bx, by, bw, 38);
      ctx.fillStyle = '#64748b';
      ctx.font = '600 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(b.lbl, bx + bw / 2, by + 13);
      ctx.fillStyle = b.col;
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.fillText(b.val, bx + bw / 2, by + 29);
    });

    ctx.restore();
  }

  /**
   * Render Top-Down Topographic Navigation Display (used for 3D MFD, Bottom Mini-Radar, and Fullscreen Tactical Radar!)
   */
  renderRadarMap(ctx, x, y, w, h, fdm, autopilot, compact = false) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    const thumb = this._ensureTerrainThumb();
    if (thumb) {
      ctx.drawImage(thumb, x, y, w, h);
    } else {
      ctx.fillStyle = '#07111c';
      ctx.fillRect(x, y, w, h);
    }

    const span = WORLD_HALF_SIZE * 2;
    const toSx = (wx) => x + ((wx + WORLD_HALF_SIZE) / span) * w;
    const toSy = (wz) => y + ((wz + WORLD_HALF_SIZE) / span) * h;

    // Range rings centered on aircraft
    const px = toSx(fdm.position.x);
    const py = toSy(fdm.position.z);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 1;
    [0.15, 0.30, 0.45].forEach((r) => {
      ctx.beginPath();
      ctx.arc(px, py, Math.min(w, h) * r, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Active FMS Route & ILS Final Approach Extended Centerline
    const dest = autopilot?.destination;
    if (dest) {
      const dx = toSx(dest.x);
      const dy = toSy(dest.z);
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = compact ? 1.5 : 2.0;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(dx, dy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Extended ILS feather aligned to the active best-side approach runway end!
      const appAngle = autopilot?.approachAngle !== undefined ? autopilot.approachAngle : dest.angle;
      const vx = -Math.sin(appAngle);
      const vz = -Math.cos(appAngle);
      const fafX = toSx(dest.x - vx * 3400);
      const fafY = toSy(dest.z - vz * 3400);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(fafX, fafY);
      ctx.stroke();
    }

    // All 6 Airports + True Runway Orientation Bars
    AIRPORTS_DATA.forEach((ap) => {
      const ax = toSx(ap.x);
      const ay = toSy(ap.z);
      const isDest = dest && dest.id === ap.id;
      const vx = -Math.sin(ap.angle);
      const vz = -Math.cos(ap.angle);
      const halfPx = (RUNWAY_HALF_LEN / span) * Math.min(w, h) * 1.4;

      ctx.strokeStyle = isDest ? '#e879f9' : ap.accent;
      ctx.lineWidth = isDest ? 3.5 : 2.2;
      ctx.beginPath();
      ctx.moveTo(ax - vx * halfPx, ay - vz * halfPx);
      ctx.lineTo(ax + vx * halfPx, ay + vz * halfPx);
      ctx.stroke();

      ctx.fillStyle = isDest ? '#ffffff' : '#cbd5e1';
      ctx.font = compact ? '700 8.5px "JetBrains Mono", monospace' : '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(compact ? ap.icao : `${ap.icao} · ${ap.shortLabel}`, ax, ay - 9);
    });

    // Ownship Aircraft Triangle Symbol
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(THREE.MathUtils.degToRad(fdm.headingDeg));
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Top-Left Required Heading & Runway Course Overlay Badge on ND / Tactical Map!
    if (dest && autopilot && autopilot.requiredHdgDeg !== null) {
      const fmt3 = (d) => {
        const v = ((Math.round(d) % 360) + 360) % 360;
        return String(v === 0 ? 360 : v).padStart(3, '0');
      };
      const reqStr = fmt3(autopilot.requiredHdgDeg);
      const crsStr = autopilot.rwyCourseDeg !== null ? fmt3(autopilot.rwyCourseDeg) : '---';
      const distStr = `${autopilot.destDistKm.toFixed(1)} KM`;
      const badgeText = compact
        ? `REQ ${reqStr}° · ${autopilot.destDistKm.toFixed(1)}K`
        : `${dest.icao} RWY ${autopilot.activeRunwayNum} · REQ HDG ${reqStr}° · CRS ${crsStr}° · ${distStr}`;
      ctx.font = compact ? '700 10px "JetBrains Mono", monospace' : '700 12px "JetBrains Mono", monospace';
      const tw = ctx.measureText(badgeText).width;
      const padX = compact ? 6 : 10;
      const bh = compact ? 18 : 24;
      ctx.fillStyle = 'rgba(5, 9, 16, 0.88)';
      ctx.strokeStyle = 'rgba(232, 121, 249, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x + 6, y + 6, Math.min(w - 12, tw + padX * 2), bh, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f0abfc';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, x + 6 + padX, y + 6 + bh * 0.52);
    }

    ctx.restore();
  }

  /**
   * Render Authentic Boeing/Airbus EICAS Primary Engine Dial Display onto the bottom cockpit deck!
   * - Top Row: Twin circular N1% dials (ENG 1 / ENG 2) with swept sector fill, rotating needle,
   *   commanded throttle reference bug, redline ticks, and crisp digital boxed readout!
   * - Middle Row: Twin circular EGT °C dials with amber/red thermal limit bands & rotating needles!
   * - Bottom Strip: Live N2 Core %, Fuel Flow (KG/H), and Thrust Mode / Reverser annunciator!
   */
  renderEICAS(canvas, fdm) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const s = Math.min(w / 376, h / 368);

    ctx.save();
    ctx.fillStyle = '#060a10';
    ctx.fillRect(0, 0, w, h);

    // Top Header Bar (Thrust Rating + EICAS Title)
    const headH = 34 * s;
    ctx.fillStyle = '#0c131d';
    ctx.fillRect(0, 0, w, headH);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = Math.max(1, s);
    ctx.beginPath();
    ctx.moveTo(0, headH);
    ctx.lineTo(w, headH);
    ctx.stroke();

    const thrRating = fdm.propulsion.reverseActive
      ? { txt: 'REV', col: '#f59e0b' }
      : !fdm.propulsion.running && !fdm.propulsion.starting
      ? { txt: 'OFF', col: '#ef4444' }
      : fdm.propulsion.starting
      ? { txt: 'START', col: '#38bdf8' }
      : fdm.throttle > 0.92
      ? { txt: 'TOGA', col: '#f59e0b' }
      : fdm.throttle > 0.72
      ? { txt: 'CLB', col: '#38bdf8' }
      : fdm.throttle > 0.15
      ? { txt: 'CRZ', col: '#22c55e' }
      : { txt: 'IDLE', col: '#94a3b8' };

    ctx.font = `800 ${Math.round(15 * s)}px "JetBrains Mono", monospace`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('EICAS · ENG', 12 * s, headH * 0.52);
    ctx.textAlign = 'right';
    ctx.fillStyle = thrRating.col;
    ctx.fillText(thrRating.txt, w - 12 * s, headH * 0.52);

    // Helper: Authentic Boeing/Airbus Circular EICAS Radial Dial!
    const drawEicasDial = (cx, cy, r, val, minVal, maxVal, warnVal, redVal, cmdVal, decimals, suffix = '') => {
      const startAng = Math.PI * 0.75; // 135 deg (7:30 clock)
      const sweepAng = Math.PI * 1.38; // 248 deg clockwise sweep!
      const toAng = (v) => startAng + THREE.MathUtils.clamp((v - minVal) / (maxVal - minVal), 0, 1) * sweepAng;
      const curAng = toAng(val);

      // Subtle swept sector fill (authentic Boeing 787 / A220 dark-teal/green dial fill!)
      ctx.fillStyle = val >= redVal
        ? 'rgba(239, 68, 68, 0.24)'
        : val >= warnVal
        ? 'rgba(245, 158, 11, 0.22)'
        : 'rgba(56, 189, 248, 0.16)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r - 2 * s, startAng, curAng);
      ctx.closePath();
      ctx.fill();

      // Base circular scale arc
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.32)';
      ctx.lineWidth = 3.2 * s;
      ctx.beginPath();
      ctx.arc(cx, cy, r, startAng, startAng + sweepAng);
      ctx.stroke();

      // Amber caution & red exceedance arc segments
      if (warnVal < maxVal) {
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 4.2 * s;
        ctx.beginPath();
        ctx.arc(cx, cy, r, toAng(warnVal), toAng(redVal));
        ctx.stroke();
      }
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 5.0 * s;
      ctx.beginPath();
      ctx.arc(cx, cy, r, toAng(redVal), startAng + sweepAng);
      ctx.stroke();

      // Scale ticks around rim
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.72)';
      ctx.lineWidth = 1.6 * s;
      for (let t = 0; t <= 5; t++) {
        const a = startAng + (t / 5) * sweepAng;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (r - 6 * s), cy + Math.sin(a) * (r - 6 * s));
        ctx.lineTo(cx + Math.cos(a) * (r + 1 * s), cy + Math.sin(a) * (r + 1 * s));
        ctx.stroke();
      }

      // Active value arc highlight
      const activeCol = val >= redVal ? '#ef4444' : val >= warnVal ? '#f59e0b' : '#4ade80';
      ctx.strokeStyle = activeCol;
      ctx.lineWidth = 4.0 * s;
      ctx.beginPath();
      ctx.arc(cx, cy, r, startAng, curAng);
      ctx.stroke();

      // Green Commanded Thrust Reference Bug on outer rim (N1 throttle target!)
      if (cmdVal !== null) {
        const cAng = toAng(cmdVal);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3.2 * s;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(cAng) * (r + 2 * s), cy + Math.sin(cAng) * (r + 2 * s));
        ctx.lineTo(cx + Math.cos(cAng) * (r + 10 * s), cy + Math.sin(cAng) * (r + 10 * s));
        ctx.stroke();
      }

      // Crisp Rotating Analog Pointer Needle!
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.2 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(curAng) * (r - 3 * s), cy + Math.sin(curAng) * (r - 3 * s));
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(cx, cy, 4.2 * s, 0, Math.PI * 2);
      ctx.fill();

      // Digital Readout Box tucked cleanly in the open lower-right sector of the circular dial!
      const bx = cx + 4 * s;
      const by = cy + 8 * s;
      const bw = r * 1.18;
      const bh = 28 * s;
      ctx.fillStyle = '#03060b';
      ctx.strokeStyle = val >= redVal ? '#ef4444' : val >= warnVal ? '#f59e0b' : 'rgba(255,255,255,0.38)';
      ctx.lineWidth = 1.6 * s;
      ctx.fillRect(bx - bw * 0.2, by, bw, bh);
      ctx.strokeRect(bx - bw * 0.2, by, bw, bh);

      ctx.fillStyle = val >= redVal ? '#f87171' : val >= warnVal ? '#fbbf24' : '#ffffff';
      ctx.font = `800 ${Math.round(18 * s)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${val.toFixed(decimals)}${suffix}`, bx - bw * 0.2 + bw * 0.5, by + bh * 0.54);
    };

    // Slight realistic ±0.2% / ±3°C twin-engine instrumentation offset so ENG 1 & ENG 2 feel alive!
    const n1L = fdm.n1Pct;
    const n1R = fdm.n1Pct > 1 ? Math.max(0, fdm.n1Pct + Math.sin(fdm.altM * 0.05 + fdm.n1Pct) * 0.25) : 0;
    const n1Cmd = fdm.propulsion.running
      ? fdm.spec.propulsion.n1Idle + fdm.throttle * (100 - fdm.spec.propulsion.n1Idle)
      : null;

    const egtL = fdm.egtC;
    const egtR = fdm.egtC > 60 ? fdm.egtC + Math.cos(fdm.n1Pct * 0.1) * 4.0 : fdm.egtC;

    const leftX = w * 0.26;
    const rightX = w * 0.74;
    const n1Y = headH + 74 * s;
    const egtY = headH + 206 * s;
    const dialR = 54 * s;

    // Center Column Labels ("N1 %", "EGT °C") exactly like real Boeing/Airbus EICAS!
    ctx.fillStyle = '#38bdf8';
    ctx.font = `800 ${Math.round(14 * s)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText('N1', w * 0.5, n1Y - 12 * s);
    ctx.fillStyle = '#64748b';
    ctx.font = `700 ${Math.round(11 * s)}px "JetBrains Mono", monospace`;
    ctx.fillText('%', w * 0.5, n1Y + 5 * s);

    ctx.fillStyle = '#38bdf8';
    ctx.font = `800 ${Math.round(14 * s)}px "JetBrains Mono", monospace`;
    ctx.fillText('EGT', w * 0.5, egtY - 12 * s);
    ctx.fillStyle = '#64748b';
    ctx.font = `700 ${Math.round(11 * s)}px "JetBrains Mono", monospace`;
    ctx.fillText('°C', w * 0.5, egtY + 5 * s);

    drawEicasDial(leftX, n1Y, dialR, n1L, 0, 105, 95, 101, n1Cmd, 1);
    drawEicasDial(rightX, n1Y, dialR, n1R, 0, 105, 95, 101, n1Cmd, 1);

    drawEicasDial(leftX, egtY, dialR * 0.94, egtL, 0, 1000, 850, 940, null, 0);
    drawEicasDial(rightX, egtY, dialR * 0.94, egtR, 0, 1000, 850, 940, null, 0);

    // Bottom Compact Secondary Digital Engine Telemetry Strip (N2 · FF · FOB)
    const botY = h - 42 * s;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = Math.max(1, s);
    ctx.beginPath();
    ctx.moveTo(10 * s, botY - 8 * s);
    ctx.lineTo(w - 10 * s, botY - 8 * s);
    ctx.stroke();

    ctx.font = `700 ${Math.round(12.5 * s)}px "JetBrains Mono", monospace`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.fillText('N2', 12 * s, botY + 12 * s);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(`${fdm.n2Pct.toFixed(0)}%`, 38 * s, botY + 12 * s);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748b';
    ctx.fillText('FF', w * 0.44, botY + 12 * s);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`${Math.round(fdm.fuelFlowKgHr)}`, w * 0.59, botY + 12 * s);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(`${Math.round(fdm.propulsion.fuelRemainingKg / 100) / 10}T`, w - 12 * s, botY + 12 * s);

    ctx.restore();
  }

  /**
   * Render Authentic Airbus A220 DU2 Wide Navigation Display (Topographic Map + Heading Arc + Route Telemetry)
   */
  renderA220ND(canvas, fdm, autopilot) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;

    ctx.save();
    ctx.fillStyle = '#050911';
    ctx.fillRect(0, 0, w, h);

    // Top A220 Pro Line Fusion ND Status Header (GS / TAS / WIND / ACTIVE DEST)
    const topH = 54;
    ctx.fillStyle = '#0a111c';
    ctx.fillRect(0, 0, w, topH);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, topH); ctx.lineTo(w, topH); ctx.stroke();

    const gsKts = Math.round(fdm.groundSpeedKts || fdm.iasKts);
    const tasKts = Math.round(fdm.tasKts || fdm.iasKts);
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b'; ctx.fillText('GS', 16, 20);
    ctx.fillStyle = '#22c55e'; ctx.fillText(`${gsKts}`, 46, 20);
    ctx.fillStyle = '#64748b'; ctx.fillText('TAS', 102, 20);
    ctx.fillStyle = '#e2e8f0'; ctx.fillText(`${tasKts}`, 142, 20);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`${String(Math.round(fdm.windDirDeg)).padStart(3, '0')}°/${Math.round(fdm.windSpeedKts)}KT`, 16, 41);

    // Center Digital Magnetic Heading Box
    const hdgVal = ((Math.round(fdm.headingDeg) % 360) + 360) % 360;
    const hdgStr = String(hdgVal === 0 ? 360 : hdgVal).padStart(3, '0');
    ctx.fillStyle = '#03060b';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.fillRect(w * 0.5 - 46, 9, 92, 34);
    ctx.strokeRect(w * 0.5 - 46, 9, 92, 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${hdgStr}°`, w * 0.5, 27);

    // Right FMS Active Waypoint / Bearing / Distance
    const dest = autopilot?.destination;
    ctx.textAlign = 'right';
    ctx.font = '700 16px "JetBrains Mono", monospace';
    if (dest) {
      ctx.fillStyle = '#e879f9';
      ctx.fillText(`${dest.icao} · RWY ${autopilot.activeRunwayNum || dest.rwyNumA}`, w - 16, 20);
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(`${autopilot.destDistKm.toFixed(1)} KM · ${autopilot.phase || 'NAV'}`, w - 16, 41);
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('FMS STANDBY', w - 16, 28);
    }

    // Main Topographic Moving Map Field
    this.renderRadarMap(ctx, 8, topH + 6, w - 16, h - topH - 14, fdm, autopilot, false);
    ctx.restore();
  }

  /**
   * Render Authentic Airbus A220 DU3 Wide EICAS + CAS + Flight Control / Gear Synoptic!
   */
  renderA220EICAS(canvas, fdm, autopilot) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;

    ctx.save();
    ctx.fillStyle = '#060a10';
    ctx.fillRect(0, 0, w, h);

    // Left 54%: Full Circular Twin-Engine PW1524G EICAS Dials (reusing our high-precision dial renderer!)
    const leftW = Math.round(w * 0.54);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, leftW, h);
    ctx.clip();
    // Render EICAS cleanly into the left column via temporary scale/transform
    const tmpCanvas = this._du3Tmp || (typeof document !== 'undefined' ? document.createElement('canvas') : null);
    if (tmpCanvas) {
      this._du3Tmp = tmpCanvas;
      if (tmpCanvas.width !== leftW || tmpCanvas.height !== h) {
        tmpCanvas.width = leftW;
        tmpCanvas.height = h;
      }
      this.renderEICAS(tmpCanvas, fdm);
      ctx.drawImage(tmpCanvas, 0, 0);
    }
    ctx.restore();

    // Vertical Bezel Divider
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(leftW + 1, 10); ctx.lineTo(leftW + 1, h - 10); ctx.stroke();

    // Right 46%: Authentic Airbus A220 CAS Alerts + Gear 3-Green + Flaps/Slats + Spoilers + Trim!
    const rx = leftW + 14;
    const rw = w - rx - 12;

    // 1. CAS (Crew Alerting System) Box
    ctx.fillStyle = '#0c131e';
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(rx, 14, rw, 162);
    ctx.strokeRect(rx, 14, rw, 162);

    ctx.fillStyle = '#64748b';
    ctx.font = '800 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('CAS · CREW ALERTING', rx + 10, 32);

    const casMsgs = [];
    if (fdm.isStalling) casMsgs.push(['STALL · ALPHA PROT', '#ef4444']);
    if (fdm.isOverspeed) casMsgs.push(['OVERSPEED VMO/MMO', '#ef4444']);
    if (fdm.parkingBrake) casMsgs.push(['PARKING BRAKE ON', '#fbbf24']);
    if (fdm.propulsion?.reverseActive) casMsgs.push(['ENG 1+2 REV ACTIVE', '#fbbf24']);
    if (fdm.spoilersDeploy > 0.12) casMsgs.push(['SPEEDBRAKE EXTENDED', '#fbbf24']);
    if (fdm.spoilersArmed && fdm.spoilersDeploy <= 0.12) casMsgs.push(['GND SPOILERS ARMED', '#22c55e']);
    if (autopilot?.enabled) casMsgs.push([`AP ENGAGED · ${autopilot.phase}`, '#38bdf8']);
    casMsgs.push(['FBW NORMAL LAW', '#22c55e']);
    casMsgs.push(['PW1524G FADEC NORM', '#94a3b8']);

    casMsgs.slice(0, 5).forEach(([txt, col], idx) => {
      ctx.fillStyle = col;
      ctx.font = '800 15px "JetBrains Mono", monospace';
      ctx.fillText(txt, rx + 12, 62 + idx * 24);
    });

    // 2. Landing Gear 3-Green Indicator Triangles
    const gearY = 200;
    ctx.fillStyle = '#64748b';
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillText('LDG GEAR', rx + 4, gearY);
    const gearDown = fdm.gearDeploy > 0.92;
    const gearUp = fdm.gearDeploy < 0.08;
    const gCol = gearDown ? '#22c55e' : gearUp ? '#475569' : '#f59e0b';
    const gTxt = gearDown ? 'DN' : gearUp ? 'UP' : 'TR';
    [
      [rx + rw * 0.50, gearY + 26, 'N'],
      [rx + rw * 0.24, gearY + 58, 'L'],
      [rx + rw * 0.76, gearY + 58, 'R']
    ].forEach(([gx, gy, tag]) => {
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.strokeStyle = gCol;
      ctx.lineWidth = 2.2;
      ctx.fillRect(gx - 32, gy - 14, 64, 28);
      ctx.strokeRect(gx - 32, gy - 14, 64, 28);
      ctx.fillStyle = gCol;
      ctx.font = '800 14px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${tag} ${gTxt}`, gx, gy + 1);
    });

    // 3. Flaps / Slats Graphical Indicator Bar (A220 Detents 0..5)
    const flY = 304;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillText('FLAPS / SLATS', rx + 4, flY);
    ctx.textAlign = 'right';
    ctx.fillStyle = fdm.flapsIndex > 0 ? '#38bdf8' : '#22c55e';
    ctx.font = '800 16px "JetBrains Mono", monospace';
    const a220Det = Math.round((fdm.flapsPos || 0) * 5);
    ctx.fillText(`POS ${a220Det} (${Math.round((fdm.flapsPos || 0) * 40)}°)`, rx + rw - 4, flY);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(rx + 4, flY + 16, rw - 8, 18);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(rx + 4, flY + 16, (rw - 8) * THREE.MathUtils.clamp(fdm.flapsPos || 0, 0, 1), 18);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.strokeRect(rx + 4, flY + 16, rw - 8, 18);

    // 4. Speedbrake & Elevator Pitch Trim Bar
    const spY = 374;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillText('SPEEDBRAKE', rx + 4, spY);
    ctx.textAlign = 'right';
    ctx.fillStyle = fdm.spoilersDeploy > 0.1 ? '#fbbf24' : fdm.spoilersArmed ? '#22c55e' : '#94a3b8';
    ctx.font = '800 15px "JetBrains Mono", monospace';
    ctx.fillText(fdm.spoilersDeploy > 0.1 ? `EXT ${Math.round(fdm.spoilersDeploy * 100)}%` : fdm.spoilersArmed ? 'ARMED' : 'RETRACTED', rx + rw - 4, spY);

    const trY = 424;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillText('PITCH TRIM', rx + 4, trY);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#22c55e';
    ctx.font = '800 16px "JetBrains Mono", monospace';
    const trimUnits = (fdm.elevatorTrim * 10).toFixed(1);
    ctx.fillText(`${trimUnits >= 0 ? '+' : ''}${trimUnits} NU`, rx + rw - 4, trY);

    // Bottom Cabin Pressurization & Electrical Bus Health Line
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.fillText('CAB ALT 420 FT · ΔP 0.2 PSI · AC BUS 1+2 OK', rx + 4, h - 22);

    ctx.restore();
  }

  /**
   * Render Authentic Airbus A220 DU5 Lower Pedestal Multi-Function Window (MFW):
   * Live Radio Tuning Bar (VHF1/VHF2/XPDR/ILS) + Active FMS Flight Plan + Dynamic Electronic Checklist!
   */
  renderA220MFW(canvas, fdm, autopilot, atc = null) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;

    ctx.save();
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, w, h);

    // Top Radio Tuning Bar (VHF1 / VHF2 / XPDR / ILS)
    ctx.fillStyle = '#0d1524';
    ctx.fillRect(0, 0, w, 58);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, 58); ctx.lineTo(w, 58); ctx.stroke();

    const activeFreq = atc?.frequency || '118.40 TOUR';
    const radios = [
      ['VHF 1 ACT', activeFreq, '#22c55e'],
      ['VHF 2 ATIS', '125.70 ATIS', '#38bdf8'],
      ['ILS NAV1', '110.30 MHz', '#e879f9'],
      ['XPDR', `${atc?.squawkCode || '4215'} ALT`, '#facc15']
    ];
    const rw = w / 4;
    radios.forEach(([k, v, col], idx) => {
      const cx = idx * rw + rw * 0.5;
      if (idx > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.beginPath(); ctx.moveTo(idx * rw, 8); ctx.lineTo(idx * rw, 50); ctx.stroke();
      }
      ctx.textAlign = 'center';
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.fillStyle = '#64748b';
      ctx.fillText(k, cx, 19);
      ctx.font = '800 15px "JetBrains Mono", monospace';
      ctx.fillStyle = col;
      ctx.fillText(v, cx, 40);
    });

    // Left Half: FMS Active Flight Plan Progress
    const midX = Math.round(w * 0.50);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.moveTo(midX, 66); ctx.lineTo(midX, h - 10); ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 15px "JetBrains Mono", monospace';
    ctx.fillText('FMS · ACTIVE FLIGHT PLAN', 16, 86);

    const dest = autopilot?.destination;
    const fmsRows = [
      ['CALLSIGN', 'HARYANA 01', '#facc15'],
      ['AIRCRAFT', 'A220 · VT-HRY', '#f8fafc'],
      ['DEST ICAO', dest ? `${dest.icao} (${dest.shortLabel})` : 'NONE', '#e879f9'],
      ['ACTIVE RWY', dest ? `RWY ${autopilot.activeRunwayNum || dest.rwyNumA}` : '---', '#38bdf8'],
      ['DIST / CRS', dest ? `${autopilot.destDistKm.toFixed(1)} KM / ${String(Math.round(autopilot.rwyCourseDeg || 360)).padStart(3, '0')}°` : '---', '#e2e8f0'],
      ['TARGET ALT', `${Math.round((autopilot?.targetAltM || 650) * 3.28084)} FT`, '#22c55e'],
      ['TARGET SPD', `${Math.round(autopilot?.targetIasKts || 195)} KT`, '#22c55e']
    ];
    fmsRows.forEach(([k, v, col], idx) => {
      const y = 122 + idx * 42;
      ctx.fillStyle = '#64748b';
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(k, 16, y);
      ctx.fillStyle = col;
      ctx.font = '800 14px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(v, midX - 16, y);
    });

    // Right Half: Live Dynamic A220 Electronic Checklist (ECL)!
    const cx0 = midX + 16;
    const phaseTitle = fdm.onGround ? 'BEFORE TAKEOFF ECL' : (autopilot?.phase === 'ILS_APPROACH' || fdm.aglM < 350 ? 'LANDING ECL' : 'CRUISE NORMAL ECL');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#22c55e';
    ctx.font = '800 15px "JetBrains Mono", monospace';
    ctx.fillText(phaseTitle, cx0, 86);

    const items = fdm.onGround
      ? [
          ['ENG 1+2 PW1524G', fdm.propulsion?.running, 'RUNNING'],
          ['FLIGHT CONTROLS', true, 'CHECKED'],
          ['FLAPS TAKEOFF', fdm.flapsIndex >= 1, `POS ${Math.round((fdm.flapsPos || 0) * 5)}`],
          ['SPOILERS', fdm.spoilersArmed, fdm.spoilersArmed ? 'ARMED' : 'ARM'],
          ['PARKING BRAKE', !fdm.parkingBrake, fdm.parkingBrake ? 'ON' : 'OFF'],
          ['AUTOTHROTTLE', Boolean(autopilot?.autoThrottle), 'ARM'],
          ['ATC CLEARANCE', Boolean(atc?.clearedForTakeoff), atc?.clearedForTakeoff ? 'CLEARED' : 'REQ']
        ]
      : [
          ['LANDING GEAR', fdm.aglM < 320 ? fdm.gearDeploy > 0.9 : fdm.gearDeploy < 0.1, fdm.gearDeploy > 0.9 ? 'DOWN' : 'UP'],
          ['SPEEDBRAKES', fdm.spoilersArmed || fdm.spoilersDeploy > 0.1, fdm.spoilersArmed ? 'ARMED' : 'RET'],
          ['FLAPS CONFIG', fdm.aglM < 320 ? fdm.flapsIndex >= 2 : fdm.flapsIndex === 0, `POS ${Math.round((fdm.flapsPos || 0) * 5)}`],
          ['NORMAL LAW FBW', !fdm.isStalling && !fdm.isOverspeed, 'ACTIVE'],
          ['AUTOPILOT / FD', Boolean(autopilot?.flightDirector), autopilot?.enabled ? 'ON' : 'FD'],
          ['ILS APPROACH', autopilot?.phase === 'ILS_APPROACH', autopilot?.phase || 'NAV'],
          ['CABIN SIGNS', true, 'ON']
        ];

    items.forEach(([label, ok, status], idx) => {
      const y = 122 + idx * 42;
      ctx.fillStyle = ok ? '#22c55e' : '#38bdf8';
      ctx.font = '800 14px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(ok ? '■' : '□', cx0, y);
      ctx.fillStyle = ok ? '#86efac' : '#e2e8f0';
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.fillText(label, cx0 + 18, y);
      ctx.fillStyle = ok ? '#22c55e' : '#facc15';
      ctx.textAlign = 'right';
      ctx.fillText(status, w - 16, y);
    });

    ctx.restore();
  }

  /**
   * Render Live Transparent Amber 7-Segment LED Numbers aligned 1:1 into the 4 real recessed
   * black LCD windows (SPD · HDG · ALT · VS) of the real Airbus A220 FCP (`autopilot.001`)!
   */
  renderA220FCP(canvas, fdm, autopilot) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    const spdStr = String(Math.round(autopilot?.targetIasKts || 195)).padStart(3, '0');
    const hdgVal = autopilot?.requiredHdgDeg !== null && autopilot?.requiredHdgDeg !== undefined
      ? autopilot.requiredHdgDeg
      : (autopilot?.selectedHdgDeg ?? fdm.headingDeg);
    const hdgNum = ((Math.round(hdgVal) % 360) + 360) % 360;
    const hdgStr = String(hdgNum === 0 ? 360 : hdgNum).padStart(3, '0');
    const altStr = String(Math.round((autopilot?.targetAltM || 650) * 3.28084 / 100) * 100).padStart(5, '0');
    const vsVal = Math.round((fdm.vsiFpm || 0) / 100) * 100;
    const vsStr = `${vsVal >= 0 ? '+' : ''}${vsVal}`;

    // Exact X-centers matching real `autopilot.001` windows inside the 0.270 m LED strip!
    const slots = [
      { u: 0.066, txt: spdStr, col: '#fbbf24' },
      { u: 0.303, txt: hdgStr, col: '#fbbf24' },
      { u: 0.687, txt: altStr, col: '#fbbf24' },
      { u: 0.900, txt: vsStr,  col: '#fbbf24' }
    ];

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(251, 191, 36, 0.55)';
    ctx.shadowBlur = 6;
    ctx.font = `800 ${Math.round(h * 0.55)}px "JetBrains Mono", monospace`;
    slots.forEach(({ u, txt, col }) => {
      ctx.fillStyle = col;
      ctx.fillText(txt, u * w, h * 0.54);
    });
    ctx.restore();
  }

  /**
   * Render Compact Airbus A220 ISIS (Integrated Standby Instrument System)
   */
  renderA220ISIS(canvas, fdm) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;

    ctx.save();
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, w, h);

    // Standby Artificial Horizon
    ctx.save();
    ctx.beginPath(); ctx.rect(42, 26, w - 84, h - 58); ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(THREE.MathUtils.degToRad(-fdm.rollDeg));
    ctx.translate(0, fdm.pitchDeg * 3.6);
    ctx.fillStyle = '#1565a8'; ctx.fillRect(-w, -h, w * 2, h);
    ctx.fillStyle = '#6c4521'; ctx.fillRect(-w, 0, w * 2, h);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-w, 0); ctx.lineTo(w, 0); ctx.stroke();
    ctx.restore();

    // Yellow standby aircraft reference bars
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 28, cy); ctx.lineTo(cx - 8, cy);
    ctx.moveTo(cx + 8, cy); ctx.lineTo(cx + 28, cy);
    ctx.stroke();

    // Compact IAS (Left), ALT (Right), QNH (Bottom)
    ctx.fillStyle = '#05080d';
    ctx.fillRect(0, 0, 44, h);
    ctx.fillRect(w - 50, 0, 50, h);
    ctx.fillRect(0, h - 30, w, 30);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(fdm.iasKts)}`, 22, cy);
    ctx.font = '800 15px "JetBrains Mono", monospace';
    ctx.fillText(`${Math.round(fdm.altFt)}`, w - 25, cy);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 14px "JetBrains Mono", monospace';
    const isisQnh = fdm.atmosphere.getAltimeterInHg ? fdm.atmosphere.getAltimeterInHg() : '29.92';
    ctx.fillText(`ISIS · ${isisQnh} IN`, cx, h - 14);
    ctx.restore();
  }

  /**
   * Render Live Collimated Emerald-Green Collins HGS Transparent HUD Combiner Glass!
   * Crisp vector-sharp collimated FPV bird, pitch ladder, IAS/ALT boxes, heading tape & radar alt!
   */
  renderA220HUD(canvas, fdm, autopilot) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.52;

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    const hudCol = '#3aff8e';
    ctx.strokeStyle = hudCol;
    ctx.fillStyle = hudCol;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(42, 255, 142, 0.55)';
    ctx.shadowBlur = 4;

    // 1. Top Compact FMA + Heading Scale Tape
    const fma = autopilot?.fmaText || { thr: 'MAN', vert: '---', lat: '---', ap: 'OFF' };
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`${fma.thr}  ${fma.lat}  ${fma.vert}`, 24, 30);
    ctx.textAlign = 'right';
    ctx.fillText(autopilot?.enabled ? 'AP ON' : 'FD', w - 24, 30);

    // Top Center Magnetic Heading Readout & Caret
    const hdgVal = ((Math.round(fdm.headingDeg) % 360) + 360) % 360;
    const hdgStr = String(hdgVal === 0 ? 360 : hdgVal).padStart(3, '0');
    ctx.lineWidth = 2.4;
    ctx.strokeRect(cx - 42, 16, 84, 32);
    ctx.font = '800 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(hdgStr, cx, 33);

    // Heading tick tape beneath box
    ctx.beginPath();
    ctx.moveTo(cx - 140, 62); ctx.lineTo(cx + 140, 62);
    ctx.stroke();
    const pxPerDegH = 6.2;
    const baseHdg = Math.floor(fdm.headingDeg / 5) * 5;
    ctx.font = '700 14px "JetBrains Mono", monospace';
    for (let d = baseHdg - 20; d <= baseHdg + 20; d += 5) {
      const sx = cx + (d - fdm.headingDeg) * pxPerDegH;
      if (sx < cx - 135 || sx > cx + 135) continue;
      const major = ((d % 10) + 10) % 10 === 0;
      ctx.beginPath();
      ctx.moveTo(sx, 62);
      ctx.lineTo(sx, 62 + (major ? 10 : 5));
      ctx.stroke();
      if (major) {
        const lbl = (((d % 360) + 360) % 360) / 10;
        ctx.fillText(String(lbl === 0 ? 36 : lbl).padStart(2, '0'), sx, 82);
      }
    }

    // 2. Collimated Horizon Line & Pitch Ladder (clipped cleanly inside combiner center)
    ctx.save();
    ctx.beginPath();
    ctx.rect(128, 92, w - 256, h - 150);
    ctx.clip();

    const pxPerDeg = 12.0;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(THREE.MathUtils.degToRad(-fdm.rollDeg));
    ctx.translate(0, fdm.pitchDeg * pxPerDeg);

    // Split collimated artificial horizon line (open gap in center for runway!)
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-210, 0); ctx.lineTo(-42, 0);
    ctx.moveTo(42, 0); ctx.lineTo(210, 0);
    ctx.stroke();

    // Pitch ladder (-15° to +20° every 5°)
    ctx.lineWidth = 2.2;
    ctx.font = '700 15px "JetBrains Mono", monospace';
    for (let deg = -15; deg <= 20; deg += 5) {
      if (deg === 0) continue;
      const py = -deg * pxPerDeg;
      if (deg < 0) ctx.setLineDash([8, 6]);
      else ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(-78, py); ctx.lineTo(-34, py); ctx.lineTo(-34, py + (deg > 0 ? 8 : -8));
      ctx.moveTo(78, py); ctx.lineTo(34, py); ctx.lineTo(34, py + (deg > 0 ? 8 : -8));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.textAlign = 'right'; ctx.fillText(`${Math.abs(deg)}`, -86, py);
      ctx.textAlign = 'left'; ctx.fillText(`${Math.abs(deg)}`, 86, py);
    }
    ctx.restore();

    // Fixed Bore-Sight Watermark Wing & Live Flight Path Vector (FPV "Bird"!)
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx - 22, cy); ctx.lineTo(cx - 6, cy); ctx.lineTo(cx, cy + 7);
    ctx.lineTo(cx + 6, cy); ctx.lineTo(cx + 22, cy);
    ctx.stroke();

    // FPV shifts smoothly with AoA & sideslip (classic Collins HGS flight path vector!)
    const fpvDy = THREE.MathUtils.clamp((fdm.aoaDeg || 0) * pxPerDeg * 0.55, -75, 75);
    const fpvDx = THREE.MathUtils.clamp(-(fdm.betaDeg || 0) * 6.5, -60, 60);
    const fx = cx + fpvDx;
    const fy = cy + fpvDy;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(fx, fy, 11, 0, Math.PI * 2);
    ctx.moveTo(fx - 30, fy); ctx.lineTo(fx - 11, fy);
    ctx.moveTo(fx + 11, fy); ctx.lineTo(fx + 30, fy);
    ctx.moveTo(fx, fy - 11); ctx.lineTo(fx, fy - 24);
    ctx.stroke();
    ctx.restore();

    // 3. Left IAS Digital Readout Box & Right Barometric Altitude Box
    ctx.lineWidth = 2.6;
    ctx.strokeRect(20, cy - 22, 96, 44);
    ctx.font = '800 28px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(fdm.iasKts)}`, 68, cy + 1);
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.fillText(`M.${Math.round((fdm.mach || 0) * 100).toString().padStart(2, '0')}`, 68, cy + 40);

    ctx.strokeRect(w - 122, cy - 22, 102, 44);
    ctx.font = '800 24px "JetBrains Mono", monospace';
    ctx.fillText(`${Math.round(fdm.altFt)}`, w - 71, cy + 1);
    ctx.font = '700 14px "JetBrains Mono", monospace';
    const vsi = Math.round((fdm.vsiFpm || 0) / 50) * 50;
    ctx.fillText(`${vsi >= 0 ? '+' : ''}${vsi} FPM`, w - 71, cy + 40);

    // 4. Bottom Radar Altimeter & Required Heading Cue
    const aglFt = Math.max(0, Math.round((fdm.aglM || 0) * 3.28084));
    if (aglFt <= 2500) {
      ctx.font = '800 24px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`RA ${aglFt}`, cx, h - 30);
    }
    if (autopilot?.requiredHdgDeg !== null && autopilot?.requiredHdgDeg !== undefined) {
      const req = ((Math.round(autopilot.requiredHdgDeg) % 360) + 360) % 360;
      ctx.font = '700 16px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`REQ ${String(req === 0 ? 360 : req).padStart(3, '0')}°`, w - 24, h - 28);
    }
    ctx.textAlign = 'left';
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.fillText(`AOA ${(fdm.aoaDeg || 0).toFixed(1)}°  ${(fdm.gLoad || 1).toFixed(1)}G`, 24, h - 28);

    ctx.restore();
  }

  /**
   * Staggered background pre-paint of all 7 3D cockpit displays (1 display per animation frame)
   * so opening Cockpit view never stalls painting all 7 displays in a single frame!
   */
  async prewarmCockpit(fdm, autopilot, aircraftObj, atc = null) {
    if (this._cockpitPrewarmed || !aircraftObj?.cockpit) return;
    const cp = aircraftObj.cockpit;
    const steps = [
      () => { if (cp.hudCanvas && cp.hudTex) { this.renderA220HUD(cp.hudCanvas, fdm, autopilot); cp.hudTex.needsUpdate = true; } },
      () => { if (cp.du1Canvas && cp.du1Tex) { this.renderPFD(cp.du1Canvas, fdm, autopilot, 0.05); cp.du1Tex.needsUpdate = true; } },
      () => { if (cp.du2Canvas && cp.du2Tex) { this.renderA220ND(cp.du2Canvas, fdm, autopilot); cp.du2Tex.needsUpdate = true; } },
      () => { if (cp.du3Canvas && cp.du3Tex) { this.renderA220EICAS(cp.du3Canvas, fdm, autopilot); cp.du3Tex.needsUpdate = true; } },
      () => { if (cp.du5Canvas && cp.du5Tex) { this.renderA220MFW(cp.du5Canvas, fdm, autopilot, atc); cp.du5Tex.needsUpdate = true; } },
      () => { if (cp.fcpCanvas && cp.fcpTex) { this.renderA220FCP(cp.fcpCanvas, fdm, autopilot); cp.fcpTex.needsUpdate = true; } },
      () => { if (cp.isisCanvas && cp.isisTex) { this.renderA220ISIS(cp.isisCanvas, fdm); cp.isisTex.needsUpdate = true; } }
    ];
    for (const fn of steps) {
      fn();
      await new Promise((r) => requestAnimationFrame(r));
    }
    this._cockpitPrewarmed = true;
  }

  /**
   * Update ALL 7 Live 3D Airbus A220 Virtual Cockpit Displays (ONLY when inside Cockpit!)
   * AND 2D bottom HUD canvases efficiently on staggered frames with zero frame-time hitches!
   */
  updateAll(dt, fdm, autopilot, aircraftObj, hudPfdCanvas, miniRadarCanvas, fullRadarCanvas, fullRadarOpen, isInterior = false, hudEicasCanvas = null, atc = null) {
    this._mfdFrameSkip = (this._mfdFrameSkip + 1) % 24;

    // If not yet prewarmed, paint all 7 once on first entry; if already prewarmed, refresh HUD+PFD on entry
    // and let the staggered 1-display-per-frame cadence smoothly update the rest with 0 ms spike!
    const enteringCockpit = isInterior && !this._wasInterior;
    const forceAll = enteringCockpit && !this._cockpitPrewarmed;
    this._wasInterior = isInterior;

    // 1. Live 3D Airbus A220 Collins Pro Line Fusion 7-Display Virtual Cockpit Suite!
    if (isInterior && aircraftObj && aircraftObj.cockpit) {
      const cp = aircraftObj.cockpit;
      if ((enteringCockpit || this._mfdFrameSkip % 3 === 0) && cp.hudCanvas && cp.hudTex) {
        this.renderA220HUD(cp.hudCanvas, fdm, autopilot);
        cp.hudTex.needsUpdate = true;
      }
      if ((enteringCockpit || this._mfdFrameSkip % 3 === 1) && cp.du1Canvas && cp.du1Tex) {
        this.renderPFD(cp.du1Canvas, fdm, autopilot, dt * 3);
        cp.du1Tex.needsUpdate = true;
      }
      if ((forceAll || this._mfdFrameSkip % 8 === 2) && cp.du2Canvas && cp.du2Tex) {
        this.renderA220ND(cp.du2Canvas, fdm, autopilot);
        cp.du2Tex.needsUpdate = true;
      }
      if ((forceAll || this._mfdFrameSkip % 6 === 4) && cp.du3Canvas && cp.du3Tex) {
        this.renderA220EICAS(cp.du3Canvas, fdm, autopilot);
        cp.du3Tex.needsUpdate = true;
      }
      if ((forceAll || this._mfdFrameSkip % 12 === 5) && cp.du5Canvas && cp.du5Tex) {
        this.renderA220MFW(cp.du5Canvas, fdm, autopilot, atc);
        cp.du5Tex.needsUpdate = true;
      }
      if ((forceAll || this._mfdFrameSkip % 8 === 6) && cp.fcpCanvas && cp.fcpTex) {
        this.renderA220FCP(cp.fcpCanvas, fdm, autopilot);
        cp.fcpTex.needsUpdate = true;
      }
      if ((forceAll || this._mfdFrameSkip % 12 === 11) && cp.isisCanvas && cp.isisTex) {
        this.renderA220ISIS(cp.isisCanvas, fdm);
        cp.isisTex.needsUpdate = true;
      }
      if (forceAll) this._cockpitPrewarmed = true;
    }

    // 2. Bottom Glass Cockpit PFD Bezel (staggered 15 Hz — zero collision with EICAS or Mini-ND!)
    if (hudPfdCanvas && (this._mfdFrameSkip % 4 === 1)) {
      this.renderPFD(hudPfdCanvas, fdm, autopilot, dt * 4);
    }

    // 3. Bottom Glass Cockpit EICAS Circular Engine Dial Display (staggered 15 Hz!)
    if (hudEicasCanvas && (this._mfdFrameSkip % 4 === 3)) {
      this.renderEICAS(hudEicasCanvas, fdm);
    }

    // 4. Bottom Mini-ND Map (staggered 7.5 Hz on even frame — zero main-thread hitch!)
    if (miniRadarCanvas && (this._mfdFrameSkip % 8 === 2)) {
      const mCtx = miniRadarCanvas.getContext('2d');
      if (mCtx) {
        this.renderRadarMap(mCtx, 0, 0, miniRadarCanvas.width, miniRadarCanvas.height, fdm, autopilot, true);
      }
    }

    // 5. Fullscreen Tactical Radar Modal (when open, 10 Hz)
    if (fullRadarOpen && fullRadarCanvas && (this._mfdFrameSkip % 6 === 5)) {
      const rCtx = fullRadarCanvas.getContext('2d');
      if (rCtx) {
        this.renderRadarMap(rCtx, 0, 0, fullRadarCanvas.width, fullRadarCanvas.height, fdm, autopilot, false);
      }
    }
  }
}
