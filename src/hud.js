import * as THREE from 'three';
import { AIRPORTS_DATA, RUNWAY_HALF_LEN, WORLD_HALF_SIZE } from './config.js';
import { getTerrainHeight } from './terrain.js';

/**
 * Studio Glass-Cockpit Primary Flight Display (PFD) Canvas Renderer
 * Renders live Artificial Horizon, Pitch Ladder, Bank Arc, Scrolling Speed/Altitude Tapes,
 * Heading Ribbon, Vertical Speed Indicator, and ILS Localizer / Glideslope Diamonds!
 */
export class GlassCockpitHUD {
  constructor(pfdCanvas, radarCanvas, miniRadarCanvas) {
    this.pfdCanvas = pfdCanvas;
    this.pfdCtx = pfdCanvas.getContext('2d');
    this.radarCanvas = radarCanvas;
    this.radarCtx = radarCanvas.getContext('2d');
    this.miniRadarCanvas = miniRadarCanvas;
    this.miniRadarCtx = miniRadarCanvas ? miniRadarCanvas.getContext('2d') : null;

    // Pre-bake topographic terrain color map for crisp 60-FPS tactical radar!
    this.topoCanvas = this._bakeTopographicMap(360);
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
          // Deep alpine lake blue
          r = 14; g = 65; b = 112;
        } else if (h < 60) {
          r = 24; g = 68; b = 52;
        } else if (h < 160) {
          r = 38; g = 82; b = 56;
        } else if (h < 320) {
          r = 72; g = 86; b = 74;
        } else if (h < 470) {
          r = 104; g = 108; b = 118;
        } else {
          r = 195; g = 205; b = 220;
        }

        // Subtle contour bands every 80 m
        const band = Math.floor(h / 80);
        if (h > 8 && Math.abs(h - band * 80) < 3.5) {
          r = Math.min(255, r + 18);
          g = Math.min(255, g + 22);
          b = Math.min(255, b + 18);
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
   * Draw the live Primary Flight Display (Artificial Horizon + Tapes + ILS)
   */
  drawPFD(physics, autopilot) {
    const ctx = this.pfdCtx;
    const w = this.pfdCanvas.width;
    const h = this.pfdCanvas.height;
    const cx = w / 2;
    const cy = h / 2;

    ctx.clearRect(0, 0, w, h);

    // Clip central attitude sphere region
    const attR = Math.min(w, h) * 0.42;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cx - attR - 2, cy - attR + 6, (attR + 2) * 2, (attR - 6) * 2, 16);
    ctx.clip();

    // Rotate & translate artificial horizon for Roll & Pitch
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(THREE.MathUtils.degToRad(-physics.rollDeg));
    const pxPerDeg = 3.2;
    const pitchShift = THREE.MathUtils.clamp(physics.pitchDeg, -45, 45) * pxPerDeg;
    ctx.translate(0, pitchShift);

    // Vivid Sky Gradient
    const skyGrad = ctx.createLinearGradient(0, -240, 0, 0);
    skyGrad.addColorStop(0, '#0369a1');
    skyGrad.addColorStop(1, '#38bdf8');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(-260, -280, 520, 280);

    // Warm Earth Gradient
    const gndGrad = ctx.createLinearGradient(0, 0, 0, 240);
    gndGrad.addColorStop(0, '#92400e');
    gndGrad.addColorStop(1, '#451a03');
    ctx.fillStyle = gndGrad;
    ctx.fillRect(-260, 0, 520, 280);

    // Horizon line
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-220, 0);
    ctx.lineTo(220, 0);
    ctx.stroke();

    // Pitch ladder lines every 5° / 10°
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    for (let deg = -30; deg <= 30; deg += 5) {
      if (deg === 0) continue;
      const y = -deg * pxPerDeg;
      const isMajor = deg % 10 === 0;
      const halfLen = isMajor ? 28 : 14;
      ctx.strokeStyle = 'rgba(255,255,255,0.88)';
      ctx.lineWidth = isMajor ? 1.6 : 1.1;
      if (deg < 0) ctx.setLineDash([4, 3]);
      else ctx.setLineDash([]);

      ctx.beginPath();
      ctx.moveTo(-halfLen, y);
      ctx.lineTo(halfLen, y);
      ctx.stroke();

      if (isMajor) {
        ctx.fillText(Math.abs(deg).toString(), -halfLen - 14, y + 3.5);
        ctx.fillText(Math.abs(deg).toString(), halfLen + 14, y + 3.5);
      }
    }
    ctx.setLineDash([]);
    ctx.restore();

    // Fixed Aircraft Watermark Wings (Center Reference)
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 34, cy);
    ctx.lineTo(cx - 12, cy);
    ctx.lineTo(cx - 12, cy + 7);
    ctx.moveTo(cx + 34, cy);
    ctx.lineTo(cx + 12, cy);
    ctx.lineTo(cx + 12, cy + 7);
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fill();

    // Top Bank Roll Arc
    const arcR = attR - 14;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, arcR, -Math.PI * 0.78, -Math.PI * 0.22);
    ctx.stroke();

    // Roll pointer triangle
    const rollRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(physics.rollDeg, -60, 60));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-rollRad);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(0, -arcR + 2);
    ctx.lineTo(-5, -arcR + 10);
    ctx.lineTo(5, -arcR + 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // ILS Localizer & Glideslope Diamonds (when destination is locked!)
    if (autopilot.destination) {
      // Bottom Localizer bar
      const locY = cy + attR - 18;
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - 46, locY);
      ctx.lineTo(cx + 46, locY);
      ctx.stroke();

      const locX = cx + autopilot.ilsLocDeviation * 42;
      ctx.fillStyle = '#e879f9';
      ctx.beginPath();
      ctx.moveTo(locX, locY - 5);
      ctx.lineTo(locX + 5, locY);
      ctx.lineTo(locX, locY + 5);
      ctx.lineTo(locX - 5, locY);
      ctx.closePath();
      ctx.fill();

      // Right Glideslope bar
      const gsX = cx + attR - 14;
      ctx.beginPath();
      ctx.moveTo(gsX, cy - 42);
      ctx.lineTo(gsX, cy + 42);
      ctx.stroke();
      const gsY = cy - autopilot.ilsGsDeviation * 38;
      ctx.beginPath();
      ctx.moveTo(gsX - 5, gsY);
      ctx.lineTo(gsX, gsY - 5);
      ctx.lineTo(gsX + 5, gsY);
      ctx.lineTo(gsX, gsY + 5);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore(); // end attitude clip

    // Attitude bezel border
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cx - attR - 2, cy - attR + 6, (attR + 2) * 2, (attR - 6) * 2, 16);
    ctx.stroke();

    // --- LEFT AIRSPEED TAPE (KTS) ---
    const tapeW = 52;
    const tapeH = h - 34;
    const spdX = 8;
    const tapeY = 10;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.beginPath();
    ctx.roundRect(spdX, tapeY, tapeW, tapeH, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(spdX, tapeY, tapeW, tapeH, 8);
    ctx.clip();

    const kts = physics.iasKts;
    const pxPerKt = 1.35;
    const baseKt = Math.floor(kts / 20) * 20;
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    for (let k = baseKt - 80; k <= baseKt + 80; k += 20) {
      if (k < 0) continue;
      const ty = cy - (k - kts) * pxPerKt;
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.beginPath();
      ctx.moveTo(spdX + tapeW - 8, ty);
      ctx.lineTo(spdX + tapeW, ty);
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(k.toString(), spdX + tapeW - 11, ty + 3.5);
    }

    // Stall red barber strip on speed tape
    const stallKt = physics.spec.vStallCleanKts * (1 - 0.18 * physics.flapsPos);
    const stallY = cy - (stallKt - kts) * pxPerKt;
    if (stallY < tapeY + tapeH) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.55)';
      ctx.fillRect(spdX + tapeW - 5, stallY, 5, tapeY + tapeH - stallY);
    }
    ctx.restore();

    // Center Speed Readout Box
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(spdX - 2, cy - 13, tapeW + 6, 26, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(Math.round(kts).toString(), spdX + tapeW / 2, cy + 4.5);

    // Mach readout below speed tape
    ctx.fillStyle = '#38bdf8';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillText(`M ${physics.mach.toFixed(2)}`, spdX + tapeW / 2, h - 6);

    // --- RIGHT ALTITUDE TAPE (FT) ---
    const altX = w - tapeW - 8;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.beginPath();
    ctx.roundRect(altX, tapeY, tapeW, tapeH, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(altX, tapeY, tapeW, tapeH, 8);
    ctx.clip();

    const altFt = physics.altFt;
    const pxPerFt = 0.14;
    const baseFt = Math.floor(altFt / 200) * 200;
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    for (let f = baseFt - 800; f <= baseFt + 800; f += 200) {
      if (f < 0) continue;
      const ty = cy - (f - altFt) * pxPerFt;
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.beginPath();
      ctx.moveTo(altX, ty);
      ctx.lineTo(altX + 8, ty);
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(f.toString(), altX + 10, ty + 3.5);
    }
    ctx.restore();

    // Center Altitude Readout Box
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(altX - 4, cy - 13, tapeW + 6, 26, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(Math.round(altFt).toString(), altX + tapeW / 2, cy + 4.5);

    // VSI readout below altitude tape
    const vsi = Math.round(physics.vsiFpm / 50) * 50;
    ctx.fillStyle = vsi >= 0 ? '#34d399' : '#fb923c';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillText(`${vsi >= 0 ? '+' : ''}${vsi}`, altX + tapeW / 2, h - 6);

    // --- BOTTOM HEADING READOUT PILL ---
    const hdgStr = Math.round(physics.headingDeg).toString().padStart(3, '0') + '°';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(cx - 32, h - 22, 64, 19, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`HDG ${hdgStr}`, cx, h - 8.5);
  }

  /**
   * Draw Colorful Topographic Tactical Radar (works for both Fullscreen Radar Modal & Corner Mini-Map!)
   */
  drawRadar(ctx, canvas, physics, autopilot, isMini = false) {
    if (!ctx || !canvas) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const mapSize = Math.min(w, h);
    const ox = (w - mapSize) / 2;
    const oy = (h - mapSize) / 2;
    const scale = mapSize / (WORLD_HALF_SIZE * 2);

    // Draw pre-baked colorful topographic valley map
    ctx.fillStyle = '#07131f';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.globalAlpha = isMini ? 0.88 : 0.94;
    ctx.drawImage(this.topoCanvas, ox, oy, mapSize, mapSize);
    ctx.restore();

    // Subtle navigation range rings
    const cx = ox + mapSize / 2;
    const cy = oy + mapSize / 2;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 1;
    [0.2, 0.4, 0.6, 0.8].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, (mapSize / 2) * r, 0, Math.PI * 2);
      ctx.stroke();
    });

    const toMap = (wx, wz) => ({
      mx: cx + wx * scale,
      my: cy + wz * scale
    });

    // Draw planned autopilot route line + approach corridor
    if (autopilot.destination) {
      const dest = autopilot.destination;
      const pPos = toMap(physics.position.x, physics.position.z);
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = isMini ? 1.5 : 2.2;
      ctx.setLineDash([6, 4]);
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

    // Draw all 6 airports with runway bars & color-coded tags
    for (const ap of AIRPORTS_DATA) {
      const { mx, my } = toMap(ap.x, ap.z);
      const isActive = autopilot.destination && autopilot.destination.id === ap.id;

      // Runway orientation bar
      const halfPix = Math.max(isMini ? 7 : 12, RUNWAY_HALF_LEN * scale * 1.3);
      const dx = Math.sin(ap.angle) * halfPix;
      const dy = Math.cos(ap.angle) * halfPix;

      ctx.strokeStyle = isActive ? '#ffffff' : ap.accent;
      ctx.lineWidth = isActive ? (isMini ? 4 : 6) : (isMini ? 2.5 : 4);
      ctx.beginPath();
      ctx.moveTo(mx - dx, my - dy);
      ctx.lineTo(mx + dx, my + dy);
      ctx.stroke();

      // Active target pulse halo
      if (isActive) {
        ctx.strokeStyle = ap.accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(mx, my, isMini ? 11 : 18, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Labels
      ctx.font = isMini ? '700 9px "Inter", sans-serif' : '700 12px "Inter", sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 4;
      ctx.fillText(isMini ? ap.shortLabel : `${ap.icao} · ${ap.title}`, mx + (isMini ? 8 : 14), my + 4);
      ctx.shadowBlur = 0;
    }

    // Draw Player Aircraft Chevron Icon
    const pl = toMap(physics.position.x, physics.position.z);
    const hdgRad = THREE.MathUtils.degToRad(physics.headingDeg);
    ctx.save();
    ctx.translate(pl.mx, pl.my);
    ctx.rotate(hdgRad);

    // Heading leader line
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, isMini ? -24 : -42);
    ctx.stroke();

    // Aircraft icon
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    const s = isMini ? 6 : 9;
    ctx.beginPath();
    ctx.moveTo(0, -s * 1.4);
    ctx.lineTo(s, s);
    ctx.lineTo(0, s * 0.45);
    ctx.lineTo(-s, s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Convert a click on the Fullscreen Radar canvas into the closest clicked airport (if within 38 px)
   */
  pickAirportOnRadar(clientX, clientY) {
    const rect = this.radarCanvas.getBoundingClientRect();
    const clickX = (clientX - rect.left) * (this.radarCanvas.width / rect.width);
    const clickY = (clientY - rect.top) * (this.radarCanvas.height / rect.height);
    const mapSize = Math.min(this.radarCanvas.width, this.radarCanvas.height);
    const cx = this.radarCanvas.width / 2;
    const cy = this.radarCanvas.height / 2;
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
