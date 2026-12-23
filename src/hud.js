import * as THREE from 'three';
import { AIRPORTS_DATA, RUNWAY_HALF_LEN, WORLD_HALF_SIZE } from './config.js';
import { getTerrainHeight } from './terrain.js';

/**
 * Retina HiDPI Garmin G3000-Inspired Primary Flight Display (PFD)
 * & Topographic Navigation Display (ND) Renderer
 */
export class GlassCockpitHUD {
  constructor(pfdCanvas, radarCanvas, miniRadarCanvas) {
    this.pfdCanvas = pfdCanvas;
    this.pfdCtx = pfdCanvas.getContext('2d');
    this.radarCanvas = radarCanvas;
    this.radarCtx = radarCanvas.getContext('2d');
    this.miniRadarCanvas = miniRadarCanvas;
    this.miniRadarCtx = miniRadarCanvas ? miniRadarCanvas.getContext('2d') : null;

    this.pfdW = 320;
    this.pfdH = 164;
    this.miniW = 144;
    this.miniH = 144;
    this.radarW = 760;
    this.radarH = 680;

    this.syncCanvasResolution();

    // Pre-bake topographic terrain color map for crisp 60-FPS tactical radar!
    this.topoCanvas = this._bakeTopographicMap(420);
  }

  /**
   * Ensure all avionics canvases render at native Retina 2x pixel density (zero blurry text!)
   */
  syncCanvasResolution() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const setup = (canvas, fallbackW, fallbackH) => {
      if (!canvas) return { w: fallbackW, h: fallbackH };
      const w = canvas.clientWidth || fallbackW;
      const h = canvas.clientHeight || fallbackH;
      const bw = Math.round(w * dpr);
      const bh = Math.round(h * dpr);
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w, h };
    };

    const p = setup(this.pfdCanvas, 320, 164);
    this.pfdW = p.w;
    this.pfdH = p.h;

    const m = setup(this.miniRadarCanvas, 144, 144);
    this.miniW = m.w;
    this.miniH = m.h;

    if (this.radarCanvas && this.radarCanvas.clientWidth > 0) {
      const r = setup(this.radarCanvas, 760, 680);
      this.radarW = r.w;
      this.radarH = r.h;
    }
  }

  _bakeTopographicMap(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    const data = img.data;

    for (let py = 0; py < size; py++) {
      const z = ((py / size) - 0.5) * (WORLD_HALF_SIZE * 2);
      for (let px = 0; px < size; px++) {
        const x = ((px / size) - 0.5) * (WORLD_HALF_SIZE * 2);
        const h = getTerrainHeight(x, z);
        const idx = (py * size + px) * 4;

        let r, g, b;
        if (h <= 6.2) {
          r = 12; g = 46; b = 78;
        } else if (h < 60) {
          r = 19; g = 46; b = 40;
        } else if (h < 160) {
          r = 28; g = 58; b = 46;
        } else if (h < 320) {
          r = 52; g = 64; b = 60;
        } else if (h < 470) {
          r = 78; g = 84; b = 94;
        } else {
          r = 152; g = 164; b = 178;
        }

        // Subtle elevation contour lines every 80 m
        const band = Math.floor(h / 80);
        if (h > 8 && Math.abs(h - band * 80) < 3.0) {
          r = Math.min(255, r + 15);
          g = Math.min(255, g + 18);
          b = Math.min(255, b + 16);
        }

        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  /**
   * Draw the Retina Primary Flight Display (Garmin G3000 / Airbus PFD Aesthetic)
   */
  drawPFD(physics, autopilot) {
    this.syncCanvasResolution();
    const ctx = this.pfdCtx;
    const w = this.pfdW;
    const h = this.pfdH;
    const cx = w / 2;
    const cy = h / 2 - 2;

    ctx.clearRect(0, 0, w, h);

    // Subtle dark instrument backdrop
    ctx.fillStyle = '#070c14';
    ctx.fillRect(0, 0, w, h);

    // Central Attitude Indicator Region
    const attW = w - 132;
    const attH = h - 30;
    const attX = (w - attW) / 2;
    const attY = 7;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(attX, attY, attW, attH, 9);
    ctx.clip();

    // Artificial Horizon (Refined muted aviation cerulean sky & umber earth)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(THREE.MathUtils.degToRad(-physics.rollDeg));
    const pxPerDeg = 3.0;
    const pitchShift = THREE.MathUtils.clamp(physics.pitchDeg, -45, 45) * pxPerDeg;
    ctx.translate(0, pitchShift);

    const skyGrad = ctx.createLinearGradient(0, -220, 0, 0);
    skyGrad.addColorStop(0, '#0c3559');
    skyGrad.addColorStop(1, '#1d6fa3');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(-240, -260, 480, 260);

    const gndGrad = ctx.createLinearGradient(0, 0, 0, 220);
    gndGrad.addColorStop(0, '#694123');
    gndGrad.addColorStop(1, '#2c190c');
    ctx.fillStyle = gndGrad;
    ctx.fillRect(-240, 0, 480, 260);

    // Crisp Artificial Horizon Line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-220, 0);
    ctx.lineTo(220, 0);
    ctx.stroke();

    // Precision Pitch Ladder
    ctx.font = '500 9px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(248, 250, 252, 0.86)';
    ctx.textAlign = 'center';
    for (let deg = -30; deg <= 30; deg += 5) {
      if (deg === 0) continue;
      const y = -deg * pxPerDeg;
      const isMajor = deg % 10 === 0;
      const halfLen = isMajor ? 24 : 11;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = isMajor ? 1.25 : 0.9;
      ctx.setLineDash(deg < 0 ? [3, 3] : []);

      ctx.beginPath();
      ctx.moveTo(-halfLen, y);
      ctx.lineTo(halfLen, y);
      ctx.stroke();

      if (isMajor) {
        ctx.fillText(Math.abs(deg).toString(), -halfLen - 12, y + 3);
        ctx.fillText(Math.abs(deg).toString(), halfLen + 12, y + 3);
      }
    }
    ctx.setLineDash([]);
    ctx.restore();

    // Fixed Center Aircraft Reference Wings (Precision Garmin Chevron)
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 30, cy);
    ctx.lineTo(cx - 10, cy);
    ctx.lineTo(cx - 10, cy + 5);
    ctx.moveTo(cx + 30, cy);
    ctx.lineTo(cx + 10, cy);
    ctx.lineTo(cx + 10, cy + 5);
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(cx - 2, cy - 2, 4, 4);

    // Top Bank Roll Scale Arc
    const arcR = Math.min(attW, attH) * 0.44;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, arcR, -Math.PI * 0.76, -Math.PI * 0.24);
    ctx.stroke();

    const rollRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(physics.rollDeg, -60, 60));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-rollRad);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -arcR + 1);
    ctx.lineTo(-4, -arcR + 8);
    ctx.lineTo(4, -arcR + 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // ILS Localizer & Glideslope Needles (when destination locked)
    if (autopilot.destination) {
      const locY = attY + attH - 11;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 42, locY);
      ctx.lineTo(cx + 42, locY);
      ctx.stroke();

      const locX = cx + autopilot.ilsLocDeviation * 38;
      ctx.fillStyle = '#e879f9';
      ctx.beginPath();
      ctx.moveTo(locX, locY - 4.5);
      ctx.lineTo(locX + 4.5, locY);
      ctx.lineTo(locX, locY + 4.5);
      ctx.lineTo(locX - 4.5, locY);
      ctx.closePath();
      ctx.fill();

      const gsX = attX + attW - 10;
      ctx.beginPath();
      ctx.moveTo(gsX, cy - 36);
      ctx.lineTo(gsX, cy + 36);
      ctx.stroke();
      const gsY = cy - autopilot.ilsGsDeviation * 32;
      ctx.beginPath();
      ctx.moveTo(gsX - 4.5, gsY);
      ctx.lineTo(gsX, gsY - 4.5);
      ctx.lineTo(gsX + 4.5, gsY);
      ctx.lineTo(gsX, gsY + 4.5);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();

    // Subtle hairline border around attitude sphere
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(attX, attY, attW, attH, 9);
    ctx.stroke();

    // --- LEFT AIRSPEED TAPE (IAS KTS) ---
    const tapeW = 54;
    const tapeH = h - 30;
    const spdX = 7;
    const tapeY = 7;

    ctx.fillStyle = 'rgba(13, 19, 29, 0.85)';
    ctx.beginPath();
    ctx.roundRect(spdX, tapeY, tapeW, tapeH, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(spdX, tapeY, tapeW, tapeH, 7);
    ctx.clip();

    const kts = physics.iasKts;
    const pxPerKt = 1.25;
    const baseKt = Math.floor(kts / 20) * 20;
    ctx.font = '500 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    for (let k = baseKt - 80; k <= baseKt + 80; k += 20) {
      if (k < 0) continue;
      const ty = cy - (k - kts) * pxPerKt;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.beginPath();
      ctx.moveTo(spdX + tapeW - 7, ty);
      ctx.lineTo(spdX + tapeW, ty);
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(k.toString(), spdX + tapeW - 10, ty + 3);
    }

    // Stall barber strip + V1 / VR / V2 takeoff speed bugs on speed tape!
    const stallKt = physics.spec.vStallCleanKts * (1 - 0.18 * physics.flapsPos);
    const stallY = cy - (stallKt - kts) * pxPerKt;
    if (stallY < tapeY + tapeH) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.65)';
      ctx.fillRect(spdX + tapeW - 4, stallY, 4, tapeY + tapeH - stallY);
    }
    if (physics.onGround || physics.aglFt < 400) {
      const bugs = [
        { k: physics.spec.v1Kts, label: '1', col: '#38bdf8' },
        { k: physics.spec.vRotateKts, label: 'R', col: '#22c55e' },
        { k: physics.spec.v2Kts, label: '2', col: '#e879f9' }
      ];
      ctx.font = '700 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      for (const b of bugs) {
        const by = cy - (b.k - kts) * pxPerKt;
        if (by > tapeY + 6 && by < tapeY + tapeH - 6) {
          ctx.fillStyle = b.col;
          ctx.fillRect(spdX + 2, by - 1, 7, 2);
          ctx.fillText(b.label, spdX + 11, by + 3);
        }
      }
    }
    ctx.restore();

    // Active Airspeed Box
    ctx.fillStyle = '#090e16';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(spdX + 2, cy - 12, tapeW - 2, 24, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(Math.round(kts).toString(), spdX + tapeW / 2 + 1, cy + 4);

    // Mach Readout
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '600 9.5px "JetBrains Mono", monospace';
    ctx.fillText(`M ${physics.mach.toFixed(2)}`, spdX + tapeW / 2, h - 6);

    // --- RIGHT ALTITUDE TAPE (FT) ---
    const altX = w - tapeW - 7;
    ctx.fillStyle = 'rgba(13, 19, 29, 0.85)';
    ctx.beginPath();
    ctx.roundRect(altX, tapeY, tapeW, tapeH, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(altX, tapeY, tapeW, tapeH, 7);
    ctx.clip();

    const altFt = physics.altFt;
    const pxPerFt = 0.13;
    const baseFt = Math.floor(altFt / 200) * 200;
    ctx.font = '500 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    for (let f = baseFt - 800; f <= baseFt + 800; f += 200) {
      if (f < 0) continue;
      const ty = cy - (f - altFt) * pxPerFt;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.beginPath();
      ctx.moveTo(altX, ty);
      ctx.lineTo(altX + 7, ty);
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(f.toString(), altX + 10, ty + 3);
    }
    ctx.restore();

    // Active Altitude Box
    ctx.fillStyle = '#090e16';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(altX, cy - 12, tapeW - 2, 24, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 11.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(Math.round(altFt).toString(), altX + tapeW / 2 - 1, cy + 4);

    // VSI Readout
    const vsi = Math.round(physics.vsiFpm / 50) * 50;
    ctx.fillStyle = vsi >= 0 ? '#4ade80' : '#fbbf24';
    ctx.font = '600 9.5px "JetBrains Mono", monospace';
    ctx.fillText(`${vsi >= 0 ? '+' : ''}${vsi}`, altX + tapeW / 2, h - 6);

    // Bottom Center Heading Tape Box
    const hdgStr = Math.round(physics.headingDeg).toString().padStart(3, '0') + '°';
    ctx.fillStyle = '#0d1420';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(cx - 32, h - 20, 64, 17, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`HDG ${hdgStr}`, cx, h - 8);
  }

  /**
   * Draw Retina Topographic Tactical Radar (ND)
   */
  drawRadar(ctx, canvas, physics, autopilot, isMini = false) {
    if (!ctx || !canvas) return;
    const w = isMini ? this.miniW : this.radarW;
    const h = isMini ? this.miniH : this.radarH;
    ctx.clearRect(0, 0, w, h);

    const mapSize = Math.min(w, h);
    const ox = (w - mapSize) / 2;
    const oy = (h - mapSize) / 2;
    const scale = mapSize / (WORLD_HALF_SIZE * 2);

    ctx.fillStyle = '#070e17';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.globalAlpha = isMini ? 0.9 : 0.95;
    ctx.drawImage(this.topoCanvas, ox, oy, mapSize, mapSize);
    ctx.restore();

    const cx = ox + mapSize / 2;
    const cy = oy + mapSize / 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.lineWidth = 0.85;
    [0.22, 0.44, 0.66, 0.88].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, (mapSize / 2) * r, 0, Math.PI * 2);
      ctx.stroke();
    });

    const toMap = (wx, wz) => ({
      mx: cx + wx * scale,
      my: cy + wz * scale
    });

    // Active FMS Route Leg Line
    if (autopilot.destination) {
      const dest = autopilot.destination;
      const pPos = toMap(physics.position.x, physics.position.z);
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = isMini ? 1.4 : 2.0;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(pPos.mx, pPos.my);
      for (let i = autopilot.waypointIdx; i < autopilot.waypoints.length; i++) {
        const wp = toMap(autopilot.waypoints[i].x, autopilot.waypoints[i].z);
        ctx.lineTo(wp.mx, wp.my);
      }
      const dPos = toMap(dest.x, dest.z);
      ctx.lineTo(dPos.mx, dPos.my);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Airfield Runways & ICAO Labels
    for (const ap of AIRPORTS_DATA) {
      const { mx, my } = toMap(ap.x, ap.z);
      const isActive = autopilot.destination && autopilot.destination.id === ap.id;

      const halfPix = Math.max(isMini ? 6 : 11, RUNWAY_HALF_LEN * scale * 1.3);
      const dx = Math.sin(ap.angle) * halfPix;
      const dy = Math.cos(ap.angle) * halfPix;

      ctx.strokeStyle = isActive ? '#ffffff' : ap.accent;
      ctx.lineWidth = isActive ? (isMini ? 3.5 : 5) : (isMini ? 2.2 : 3.5);
      ctx.beginPath();
      ctx.moveTo(mx - dx, my - dy);
      ctx.lineTo(mx + dx, my + dy);
      ctx.stroke();

      if (isActive) {
        ctx.strokeStyle = 'rgba(232, 121, 249, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(mx, my, isMini ? 9 : 15, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.font = isMini ? '600 8px "JetBrains Mono", monospace' : '600 11px "JetBrains Mono", monospace';
      ctx.fillStyle = isActive ? '#ffffff' : 'rgba(241, 245, 249, 0.88)';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 4;
      ctx.fillText(isMini ? ap.icao : `${ap.icao} · ${ap.title}`, mx + (isMini ? 7 : 13), my + 3.5);
      ctx.shadowBlur = 0;
    }

    // Ownship Aircraft Symbol
    const pl = toMap(physics.position.x, physics.position.z);
    const hdgRad = THREE.MathUtils.degToRad(physics.headingDeg);
    ctx.save();
    ctx.translate(pl.mx, pl.my);
    ctx.rotate(hdgRad);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, isMini ? -20 : -38);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 1.2;
    const s = isMini ? 5.5 : 8;
    ctx.beginPath();
    ctx.moveTo(0, -s * 1.45);
    ctx.lineTo(s * 0.95, s * 0.9);
    ctx.lineTo(0, s * 0.4);
    ctx.lineTo(-s * 0.95, s * 0.9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Pick clicked airfield on the Fullscreen Radar canvas
   */
  pickAirportOnRadar(clientX, clientY) {
    const rect = this.radarCanvas.getBoundingClientRect();
    const clickX = clientX - rect.left;
    const clickY = clientY - rect.top;
    const mapSize = Math.min(this.radarW, this.radarH);
    const cx = this.radarW / 2;
    const cy = this.radarH / 2;
    const scale = mapSize / (WORLD_HALF_SIZE * 2);

    let best = null;
    let bestD = 42;
    for (const ap of AIRPORTS_DATA) {
      if (ap.id === 'start') continue;
      const mx = cx + ap.x * scale;
      const my = cy + ap.z * scale;
      const d = Math.hypot(clickX - mx, clickY - my);
      if (d < bestD) {
        bestD = d;
        best = ap;
      }
    }
    return best;
  }
}
