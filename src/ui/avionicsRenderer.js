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
   * Pre-bake a crisp dark topographic elevation/lake contour map once for the MFD & Radar!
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

    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const wx = ((px / size) - 0.5) * span;
        const wz = ((py / size) - 0.5) * span;
        const h = getTerrainHeight(wx, wz);
        const idx = (py * size + px) * 4;
        let r = 10, g = 18, b = 26;
        if (h <= 6.2) {
          r = 10; g = 34; b = 56; // Lakes & water
        } else if (h < 85) {
          r = 14; g = 34; b = 28; // Valley floor
        } else if (h < 220) {
          r = 22; g = 46; b = 34; // Foothills
        } else if (h < 390) {
          r = 56; g = 52; b = 38; // Alpine ridges
        } else {
          r = 92; g = 98; b = 108; // Snow peaks
        }
        // Subtle 75m topographic elevation contour bands!
        if (h > 10 && Math.abs((h % 75)) < 4.5) {
          r += 16; g += 18; b += 16;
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

    const fmaH = Math.round(30 * scale);
    const tapeW = Math.round(74 * scale);
    const vsiW = Math.round(28 * scale);
    const hsiH = Math.round(52 * scale);

    const ahX = tapeW + 6 * scale;
    const ahY = fmaH + 6 * scale;
    const ahW = w - tapeW * 2 - vsiW - 16 * scale;
    const ahH = h - fmaH - hsiH - 12 * scale;
    const cx = ahX + ahW * 0.5;
    const cy = ahY + ahH * 0.5;

    // -------------------------------------------------------------------------
    // 1. TOP FMA (FLIGHT MODE ANNUNCIATOR) STRIP
    // -------------------------------------------------------------------------
    ctx.fillStyle = '#0c131d';
    ctx.fillRect(0, 0, w, fmaH);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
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
    ctx.font = `700 ${Math.round(12 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fmaCols.forEach((fc, idx) => {
      if (idx > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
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

    const pxPerDeg = ahH / 44;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(THREE.MathUtils.degToRad(-fdm.rollDeg));
    ctx.translate(0, fdm.pitchDeg * pxPerDeg);

    // Sky gradient
    const skyGrad = ctx.createLinearGradient(0, -ahH * 1.4, 0, 0);
    skyGrad.addColorStop(0, '#0c3a6e');
    skyGrad.addColorStop(1, '#2576b8');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(-ahW * 1.5, -ahH * 1.6, ahW * 3, ahH * 1.6);

    // Ground gradient
    const gndGrad = ctx.createLinearGradient(0, 0, 0, ahH * 1.4);
    gndGrad.addColorStop(0, '#6e4926');
    gndGrad.addColorStop(1, '#3b2412');
    ctx.fillStyle = gndGrad;
    ctx.fillRect(-ahW * 1.5, 0, ahW * 3, ahH * 1.6);

    // Horizon line
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(-ahW * 1.4, 0);
    ctx.lineTo(ahW * 1.4, 0);
    ctx.stroke();

    // Pitch Ladder (-30° to +30° every 5°)
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.fillStyle = '#ffffff';
    ctx.font = `600 ${Math.round(10 * scale)}px "JetBrains Mono", monospace`;
    ctx.lineWidth = 1.4 * scale;
    for (let deg = -30; deg <= 30; deg += 5) {
      if (deg === 0) continue;
      const py = -deg * pxPerDeg;
      const half = (deg % 10 === 0 ? 34 : 16) * scale;
      ctx.beginPath();
      ctx.moveTo(-half, py);
      ctx.lineTo(half, py);
      ctx.stroke();
      if (deg % 10 === 0) {
        ctx.textAlign = 'right';
        ctx.fillText(`${Math.abs(deg)}`, -half - 5 * scale, py + 1);
        ctx.textAlign = 'left';
        ctx.fillText(`${Math.abs(deg)}`, half + 5 * scale, py + 1);
      }
    }
    ctx.restore();

    // Bank Scale Arc (Top of Horizon) + Bank Pointer + Live Slip/Skid Trapezoid Ball!
    const arcR = Math.min(ahW, ahH) * 0.43;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.3 * scale;
    const bankTicks = [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60];
    bankTicks.forEach((ang) => {
      const r = THREE.MathUtils.degToRad(ang - 90);
      const len = ang % 30 === 0 ? 9 * scale : 5 * scale;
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
    ctx.lineTo(-5.5 * scale, -arcR + 10 * scale);
    ctx.lineTo(5.5 * scale, -arcR + 10 * scale);
    ctx.closePath();
    ctx.fill();

    // Live Slip/Skid Ball under bank pointer!
    const slipShift = THREE.MathUtils.clamp(fdm.slipBall || 0, -1, 1) * 14 * scale;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(slipShift - 5 * scale, -arcR + 12 * scale, 10 * scale, 4 * scale);
    ctx.restore();

    // Flight Director (FD) Crossbars (Vibrant Green/Magenta Airbus Crosshairs!)
    if (autopilot && autopilot.flightDirector) {
      const fdDy = THREE.MathUtils.clamp((fdm.pitchDeg - autopilot.fdPitchDeg) * pxPerDeg, -ahH * 0.35, ahH * 0.35);
      const fdDx = THREE.MathUtils.clamp((autopilot.fdRollDeg - fdm.rollDeg) * 1.9 * scale, -ahW * 0.32, ahW * 0.32);
      ctx.strokeStyle = autopilot.enabled ? '#22c55e' : '#e879f9';
      ctx.lineWidth = 2.4 * scale;
      ctx.beginPath();
      // Horizontal pitch FD bar
      ctx.moveTo(cx - 32 * scale, cy + fdDy);
      ctx.lineTo(cx + 32 * scale, cy + fdDy);
      // Vertical roll FD bar
      ctx.moveTo(cx + fdDx, cy - 32 * scale);
      ctx.lineTo(cx + fdDx, cy + 32 * scale);
      ctx.stroke();
    }

    // Fixed Center Aircraft Reticle (Airbus Black/Yellow Bars)
    ctx.strokeStyle = '#facc15';
    ctx.fillStyle = '#070b11';
    ctx.lineWidth = 2.4 * scale;
    ctx.fillRect(cx - 4 * scale, cy - 4 * scale, 8 * scale, 8 * scale);
    ctx.strokeRect(cx - 4 * scale, cy - 4 * scale, 8 * scale, 8 * scale);
    ctx.beginPath();
    ctx.moveTo(cx - 42 * scale, cy);
    ctx.lineTo(cx - 16 * scale, cy);
    ctx.lineTo(cx - 16 * scale, cy + 8 * scale);
    ctx.moveTo(cx + 42 * scale, cy);
    ctx.lineTo(cx + 16 * scale, cy);
    ctx.lineTo(cx + 16 * scale, cy + 8 * scale);
    ctx.stroke();

    // ILS Localizer (bottom) & Glideslope (right) Scales + Magenta Diamonds!
    if (autopilot && autopilot.ilsValid) {
      // Localizer dots (bottom inside AH)
      const locY = ahY + ahH - 14 * scale;
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 1.2 * scale;
      [-2, -1, 1, 2].forEach((dot) => {
        ctx.beginPath();
        ctx.arc(cx + dot * 18 * scale, locY, 2.5 * scale, 0, Math.PI * 2);
        ctx.stroke();
      });
      const locX = cx + THREE.MathUtils.clamp(autopilot.locDeviation, -1, 1) * 36 * scale;
      ctx.fillStyle = '#e879f9';
      ctx.beginPath();
      ctx.moveTo(locX, locY - 5 * scale);
      ctx.lineTo(locX + 5 * scale, locY);
      ctx.lineTo(locX, locY + 5 * scale);
      ctx.lineTo(locX - 5 * scale, locY);
      ctx.closePath();
      ctx.fill();

      // Glideslope dots (right inside AH)
      const gsX = ahX + ahW - 14 * scale;
      [-2, -1, 1, 2].forEach((dot) => {
        ctx.beginPath();
        ctx.arc(gsX, cy + dot * 18 * scale, 2.5 * scale, 0, Math.PI * 2);
        ctx.stroke();
      });
      const gsY = cy - THREE.MathUtils.clamp(autopilot.gsDeviation, -1, 1) * 36 * scale;
      ctx.fillStyle = '#e879f9';
      ctx.beginPath();
      ctx.moveTo(gsX, gsY - 5 * scale);
      ctx.lineTo(gsX + 5 * scale, gsY);
      ctx.lineTo(gsX, gsY + 5 * scale);
      ctx.lineTo(gsX - 5 * scale, gsY);
      ctx.closePath();
      ctx.fill();
    }

    // Radar Altimeter Digital Readout (< 2,500 ft AGL!)
    if (fdm.aglFt < 2500) {
      const ra = Math.round(fdm.aglFt / 5) * 5;
      ctx.fillStyle = 'rgba(7,11,17,0.82)';
      ctx.fillRect(cx - 28 * scale, ahY + ahH - 36 * scale, 56 * scale, 18 * scale);
      ctx.fillStyle = fdm.aglFt < 400 ? '#f59e0b' : '#22c55e';
      ctx.font = `700 ${Math.round(13 * scale)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(`${ra}`, cx, ahY + ahH - 26 * scale);
    }
    ctx.restore();

    // -------------------------------------------------------------------------
    // 3. LEFT IAS / MACH TAPE WITH V-SPEED ARCS & 6-SEC TREND VECTOR
    // -------------------------------------------------------------------------
    ctx.save();
    ctx.fillStyle = 'rgba(13, 19, 28, 0.94)';
    ctx.fillRect(4 * scale, ahY, tapeW, ahH);
    ctx.beginPath();
    ctx.rect(4 * scale, ahY, tapeW, ahH);
    ctx.clip();

    const ktsPerPx = 2.6 * scale;
    const vs = fdm.spec.vSpeeds;
    const ias = fdm.iasKts;
    const speedToY = (s) => cy - (s - ias) * ktsPerPx;

    // Color Speed Bands: V_s0/V_s1 Red Stall Band, V_fe White Flap Arc, V_no Green Arc, V_mo Red Overspeed!
    const stallLim = fdm.flapsIndex > 0 ? vs.vs0Flaps : vs.vs1Clean;
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(tapeW - 3 * scale, speedToY(stallLim), 6 * scale, ahH); // Below stall
    ctx.fillRect(tapeW - 3 * scale, 0, 6 * scale, Math.max(0, speedToY(vs.vmo))); // Above Vmo
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(tapeW - 2 * scale, speedToY(vs.vno), 4 * scale, Math.max(0, speedToY(stallLim) - speedToY(vs.vno)));
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(tapeW - 6 * scale, speedToY(vs.vfe1), 3 * scale, Math.max(0, speedToY(vs.vs0Flaps) - speedToY(vs.vfe1)));

    // Speed ticks every 10 kts
    const minS = Math.max(0, Math.floor((ias - 90) / 10) * 10);
    const maxS = Math.ceil((ias + 90) / 10) * 10;
    ctx.strokeStyle = '#cbd5e1';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `600 ${Math.round(11 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.lineWidth = 1.2 * scale;
    for (let s = minS; s <= maxS; s += 10) {
      const yy = speedToY(s);
      ctx.beginPath();
      ctx.moveTo(tapeW - 10 * scale, yy);
      ctx.lineTo(tapeW - 2 * scale, yy);
      ctx.stroke();
      if (s % 20 === 0) ctx.fillText(`${s}`, tapeW - 14 * scale, yy + 1);
    }

    // 6-Second Speed Trend Vector (Yellow arrow!)
    if (Math.abs(trend6s) > 1.5) {
      const ty = speedToY(ias + trend6s);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.4 * scale;
      ctx.beginPath();
      ctx.moveTo(tapeW - 4 * scale, cy);
      ctx.lineTo(tapeW - 4 * scale, ty);
      ctx.stroke();
    }
    ctx.restore();

    // IAS Center Readout Box + Mach bottom tag
    ctx.fillStyle = '#04070c';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.6 * scale;
    ctx.fillRect(6 * scale, cy - 13 * scale, tapeW - 10 * scale, 26 * scale);
    ctx.strokeRect(6 * scale, cy - 13 * scale, tapeW - 10 * scale, 26 * scale);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(14 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(ias)}`, 6 * scale + (tapeW - 10 * scale) * 0.5, cy + 1);

    ctx.fillStyle = '#22c55e';
    ctx.font = `600 ${Math.round(10.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(`M.${Math.min(99, Math.round(fdm.mach * 100)).toString().padStart(2, '0')}`, tapeW * 0.5 + 2 * scale, ahY + ahH + 14 * scale);

    // -------------------------------------------------------------------------
    // 4. RIGHT BAROMETRIC ALTITUDE TAPE + QNH + VSI TAPE
    // -------------------------------------------------------------------------
    const altX = w - tapeW - vsiW - 4 * scale;
    ctx.save();
    ctx.fillStyle = 'rgba(13, 19, 28, 0.94)';
    ctx.fillRect(altX, ahY, tapeW, ahH);
    ctx.beginPath();
    ctx.rect(altX, ahY, tapeW, ahH);
    ctx.clip();

    const altFt = fdm.baroAltFt;
    const pxPer100Ft = 22 * scale;
    const altToY = (ft) => cy - ((ft - altFt) / 100) * pxPer100Ft;
    const minA = Math.floor((altFt - 900) / 100) * 100;
    const maxA = Math.ceil((altFt + 900) / 100) * 100;

    ctx.strokeStyle = '#cbd5e1';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `600 ${Math.round(10.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    for (let a = minA; a <= maxA; a += 100) {
      if (a < 0) continue;
      const yy = altToY(a);
      ctx.beginPath();
      ctx.moveTo(altX + 2 * scale, yy);
      ctx.lineTo(altX + 10 * scale, yy);
      ctx.stroke();
      if (a % 200 === 0) ctx.fillText(`${a}`, altX + 13 * scale, yy + 1);
    }

    // Selected Altitude Bug (Cyan)
    if (autopilot) {
      const selY = THREE.MathUtils.clamp(altToY(autopilot.selectedAltFt), ahY + 4, ahY + ahH - 4);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2 * scale;
      ctx.strokeRect(altX + 2 * scale, selY - 5 * scale, 8 * scale, 10 * scale);
    }
    ctx.restore();

    // Altitude Center Readout Box + QNH below
    ctx.fillStyle = '#04070c';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.6 * scale;
    ctx.fillRect(altX + 2 * scale, cy - 13 * scale, tapeW - 4 * scale, 26 * scale);
    ctx.strokeRect(altX + 2 * scale, cy - 13 * scale, tapeW - 4 * scale, 26 * scale);
    ctx.fillStyle = '#22c55e';
    ctx.font = `700 ${Math.round(13 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(altFt)}`, altX + tapeW * 0.5, cy + 1);

    ctx.fillStyle = '#38bdf8';
    ctx.font = `600 ${Math.round(10 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(`QNH ${Math.round(fdm.atmosphere.qnhHpa)}`, altX + tapeW * 0.5, ahY + ahH + 14 * scale);

    // VSI Vertical Speed Scale (far right)
    const vsiX = w - vsiW - 2 * scale;
    ctx.fillStyle = 'rgba(13, 19, 28, 0.94)';
    ctx.fillRect(vsiX, ahY + 14 * scale, vsiW, ahH - 28 * scale);
    const vsiClamped = THREE.MathUtils.clamp(fdm.vsiFpm / 3000, -1, 1);
    const vsiEndY = cy - vsiClamped * (ahH * 0.38);
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 2.2 * scale;
    ctx.beginPath();
    ctx.moveTo(vsiX + vsiW - 3 * scale, cy);
    ctx.lineTo(vsiX + 5 * scale, vsiEndY);
    ctx.stroke();

    // -------------------------------------------------------------------------
    // 5. BOTTOM HSI HEADING TAPE + HEADING BUG + LIVE WIND VECTOR ARROW
    // -------------------------------------------------------------------------
    const hsiY = h - hsiH + 6 * scale;
    ctx.save();
    ctx.fillStyle = 'rgba(13, 19, 28, 0.94)';
    ctx.fillRect(ahX, hsiY, ahW, hsiH - 10 * scale);
    ctx.beginPath();
    ctx.rect(ahX, hsiY, ahW, hsiH - 10 * scale);
    ctx.clip();

    const hdg = fdm.headingDeg;
    const pxPerHdgDeg = 3.2 * scale;
    ctx.strokeStyle = '#cbd5e1';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `600 ${Math.round(10.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    const startH = Math.floor((hdg - 45) / 5) * 5;
    for (let deg = startH; deg <= hdg + 45; deg += 5) {
      const xx = cx + (deg - hdg) * pxPerHdgDeg;
      const major = deg % 10 === 0;
      ctx.beginPath();
      ctx.moveTo(xx, hsiY);
      ctx.lineTo(xx, hsiY + (major ? 9 : 5) * scale);
      ctx.stroke();
      if (major) {
        let disp = ((deg % 360) + 360) % 360;
        const lbl = disp === 0 ? 'N' : disp === 90 ? 'E' : disp === 180 ? 'S' : disp === 270 ? 'W' : `${Math.round(disp / 10)}`;
        ctx.fillText(lbl, xx, hsiY + 21 * scale);
      }
    }

    // Selected Heading Bug (Cyan/Magenta triangle on HSI)
    if (autopilot) {
      let diff = ((autopilot.selectedHdgDeg - hdg + 540) % 360) - 180;
      const bx = cx + diff * pxPerHdgDeg;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(bx, hsiY);
      ctx.lineTo(bx - 5 * scale, hsiY + 8 * scale);
      ctx.lineTo(bx + 5 * scale, hsiY + 8 * scale);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Yellow Center Heading Lubber Box
    ctx.fillStyle = '#04070c';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.5 * scale;
    ctx.fillRect(cx - 22 * scale, hsiY - 4 * scale, 44 * scale, 18 * scale);
    ctx.strokeRect(cx - 22 * scale, hsiY - 4 * scale, 44 * scale, 18 * scale);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(11.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(`${String(Math.round(hdg) % 360).padStart(3, '0')}`, cx, hsiY + 6 * scale);

    // Live Wind Vector Arrow + Speed (Bottom Left Corner below IAS!)
    const windX = 28 * scale;
    const windY = h - 18 * scale;
    ctx.fillStyle = '#38bdf8';
    ctx.font = `600 ${Math.round(9.5 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(`${String(Math.round(fdm.windDirDeg)).padStart(3, '0')}°/${Math.round(fdm.windSpeedKts)}KT`, 8 * scale, windY);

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
      { lbl: 'FLAPS', val: `${fdm.flapsIndex * 15}°`, col: fdm.flapsIndex > 0 ? '#38bdf8' : '#94a3b8' },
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

    ctx.restore();
  }

  /**
   * Update BOTH 3D Virtual Cockpit CanvasTextures (PFD + MFD) AND 2D HUD canvases efficiently!
   * Throttles off-screen 3D texture uploads when in external chase camera to eliminate 60Hz texImage2D stalls!
   */
  updateAll(dt, fdm, autopilot, aircraftObj, hudPfdCanvas, miniRadarCanvas, fullRadarCanvas, fullRadarOpen, isInterior = false) {
    this._mfdFrameSkip = (this._mfdFrameSkip + 1) % 30;

    // 1. Live 3D Virtual Cockpit PFD & MFD Screens (30Hz inside cockpit, 2Hz when viewing externally!)
    if (aircraftObj && aircraftObj.cockpit) {
      const cp = aircraftObj.cockpit;
      const update3dPfd = isInterior ? (this._mfdFrameSkip % 2 === 0) : (this._mfdFrameSkip === 0);
      const update3dMfd = isInterior ? (this._mfdFrameSkip % 4 === 0) : (this._mfdFrameSkip === 15);
      if (update3dPfd && cp.pfdCanvas && cp.pfdTex) {
        this.renderPFD(cp.pfdCanvas, fdm, autopilot, dt);
        cp.pfdTex.needsUpdate = true;
      }
      if (update3dMfd && cp.mfdCanvas && cp.mfdTex) {
        this.renderMFD(cp.mfdCanvas, fdm, autopilot);
        cp.mfdTex.needsUpdate = true;
      }
    }

    // 2. Bottom Glass Cockpit PFD Bezel (30Hz silky smooth, cuts Canvas2D CPU time in half!)
    if (hudPfdCanvas && (this._mfdFrameSkip % 2 === 0)) {
      this.renderPFD(hudPfdCanvas, fdm, autopilot, dt * 2);
    }

    // 3. Bottom Mini-ND Map (20Hz — zero visual difference, 3x faster!)
    if (miniRadarCanvas && (this._mfdFrameSkip % 3 === 0)) {
      const mCtx = miniRadarCanvas.getContext('2d');
      if (mCtx) {
        this.renderRadarMap(mCtx, 0, 0, miniRadarCanvas.width, miniRadarCanvas.height, fdm, autopilot, true);
      }
    }

    // 4. Fullscreen Tactical Radar Modal (when open, 20Hz)
    if (fullRadarOpen && fullRadarCanvas && (this._mfdFrameSkip % 3 === 0)) {
      const rCtx = fullRadarCanvas.getContext('2d');
      if (rCtx) {
        this.renderRadarMap(rCtx, 0, 0, fullRadarCanvas.width, fullRadarCanvas.height, fdm, autopilot, false);
      }
    }
  }
}
