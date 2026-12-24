/**
 * Savit Sharma — Verified Aerospace Engineering Portfolio Content
 * Fully aligned word-for-word with the latest Aerospace Engineering Co-op Resume (May 2027):
 *  1. `buildStandardPortfolioHTML()` — Swiss Editorial Asymmetric 2-Column Executive Portfolio
 *  2. `portfolioContent` — Section-level Dossiers rendered inside the in-flight 3D simulator arrival modal
 */

const CAPSTONE_BENCHMARK_CHARTS = `
  <div class="ed-kpi-row">
    <div class="ed-kpi">
      <div class="ed-kpi-val">89.2 <small>N</small></div>
      <div class="ed-kpi-lbl">&gt;3.1:1 T/W · 2.9 kg PAHT-CF</div>
    </div>
    <div class="ed-kpi">
      <div class="ed-kpi-val">31.7 <small>min</small></div>
      <div class="ed-kpi-lbl">Mission (36.5 min Hover)</div>
    </div>
    <div class="ed-kpi">
      <div class="ed-kpi-val">&ge;5.3<small>&times;</small></div>
      <div class="ed-kpi-lbl">Arm SF · Nastran SOL 103/111</div>
    </div>
    <div class="ed-kpi">
      <div class="ed-kpi-val">75.0<small>%</small></div>
      <div class="ed-kpi-lbl">Box / 72.2% Mask mAP@50</div>
    </div>
    <div class="ed-kpi">
      <div class="ed-kpi-val">16.8 <small>ms</small></div>
      <div class="ed-kpi-lbl">100% LWIR · &le;5 m Geoloc.</div>
    </div>
  </div>

  <div class="ed-charts-grid">
    <!-- FIGURE 1: Studio Dual-Spectrum FLIR LWIR Thermal Heatmap + YOLO11n-seg Radial Accuracy & Latency Plate -->
    <figure class="ed-figure ed-figure-zoomable" role="button" tabindex="0" title="Click to magnify figure">
      <figcaption class="ed-fig-cap">
        <span class="ed-fig-num">FIG. 01</span>
        <span class="ed-fig-title">FLIR Lepton 3.5 LWIR + YOLO11n-seg Pipeline</span>
        <span class="ed-fig-zoom-cue" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6"/><path d="M8 11h6"/></svg>
          <span>Magnify</span>
        </span>
      </figcaption>
      <svg viewBox="0 0 560 322" class="ed-svg-chart" role="img" aria-label="Thermal RGB Edge-AI Wildfire Detection Architecture and Benchmarks">
        <defs>
          <pattern id="f1-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(148,163,184,0.06)" stroke-width="0.75"/>
          </pattern>
          <radialGradient id="f1-fire-core" cx="50%" cy="52%" r="54%">
            <stop offset="0%" stop-color="#fef9c3" stop-opacity="1"/>
            <stop offset="22%" stop-color="#facc15" stop-opacity="0.95"/>
            <stop offset="48%" stop-color="#f97316" stop-opacity="0.88"/>
            <stop offset="74%" stop-color="#9d174d" stop-opacity="0.62"/>
            <stop offset="100%" stop-color="#1e1136" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="f1-fire-sec" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#fde047" stop-opacity="0.9"/>
            <stop offset="45%" stop-color="#ea580c" stop-opacity="0.72"/>
            <stop offset="80%" stop-color="#701a75" stop-opacity="0.45"/>
            <stop offset="100%" stop-color="#170d2e" stop-opacity="0"/>
          </radialGradient>
          <linearGradient id="f1-ironbow" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stop-color="#130829"/>
            <stop offset="28%" stop-color="#6b1d6c"/>
            <stop offset="56%" stop-color="#dc2626"/>
            <stop offset="80%" stop-color="#f59e0b"/>
            <stop offset="100%" stop-color="#fef9c3"/>
          </linearGradient>
          <linearGradient id="f1-lat-bar" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#10b981"/>
            <stop offset="100%" stop-color="#38bdf8"/>
          </linearGradient>
          <pattern id="f1-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(52,211,153,0.16)" stroke-width="2"/>
          </pattern>
        </defs>

        <!-- Blueprint Canvas Base -->
        <rect x="0" y="0" width="560" height="322" rx="6" fill="#050a12"/>
        <rect x="0" y="0" width="560" height="322" rx="6" fill="url(#f1-grid)"/>

        <!-- LEFT MODULE: Stylized FLIR Lepton 3.5 LWIR Thermal Heatmap + YOLO11n-seg Mask -->
        <g transform="translate(14, 14)">
          <rect x="0" y="0" width="222" height="190" rx="6" fill="#0c071b" stroke="#243247" stroke-width="1"/>
          <!-- Ambient thermal terrain contours -->
          <path d="M0 142 Q 55 124, 118 138 T 206 126 L 206 190 L 0 190 Z" fill="#1b1038" opacity="0.85"/>
          <path d="M0 162 Q 68 148, 134 158 T 206 149 L 206 190 L 0 190 Z" fill="#2c154d" opacity="0.65"/>
          <!-- Thermal wildfire hotspot plumes -->
          <ellipse cx="98" cy="96" rx="58" ry="44" fill="url(#f1-fire-core)"/>
          <ellipse cx="134" cy="112" rx="34" ry="26" fill="url(#f1-fire-sec)"/>
          <!-- YOLO11n-seg instance segmentation polygon contour -->
          <path d="M62 114 C 58 88, 76 64, 102 62 C 122 60, 132 76, 142 88 C 155 100, 154 124, 136 130 C 118 136, 98 134, 80 132 C 68 130, 64 122, 62 114 Z"
                fill="rgba(56,189,248,0.14)" stroke="#38bdf8" stroke-width="1.35" stroke-dasharray="3.5,2"/>
          <!-- YOLO11n bounding box + tactical corner brackets -->
          <rect x="52" y="54" width="108" height="84" fill="none" stroke="rgba(56,189,248,0.42)" stroke-width="0.9"/>
          <path d="M52 64 L52 54 L62 54 M150 54 L160 54 L160 64 M52 128 L52 138 L62 138 M150 138 L160 138 L160 128"
                fill="none" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="square"/>
          <!-- Centroid geolocation crosshair -->
          <circle cx="101" cy="96" r="5" fill="none" stroke="#ffffff" stroke-width="1"/>
          <line x1="92" y1="96" x2="110" y2="96" stroke="#ffffff" stroke-width="0.9"/>
          <line x1="101" y1="87" x2="101" y2="105" stroke="#ffffff" stroke-width="0.9"/>
          <!-- Ironbow thermal scale bar -->
          <rect x="206" y="34" width="7" height="122" rx="2" fill="url(#f1-ironbow)" stroke="#334155" stroke-width="0.6"/>
          <text x="209.5" y="28" fill="#fef08a" font-size="6.8" text-anchor="middle" font-family="JetBrains Mono, monospace">HI</text>
          <text x="209.5" y="165" fill="#94a3b8" font-size="6.8" text-anchor="middle" font-family="JetBrains Mono, monospace">LO</text>
          <!-- HUD metadata overlays -->
          <rect x="7" y="7" width="116" height="15" rx="3" fill="rgba(5,10,18,0.82)" stroke="rgba(56,189,248,0.30)" stroke-width="0.7"/>
          <text x="12" y="17.2" fill="#e2e8f0" font-size="7.4" font-weight="700" font-family="JetBrains Mono, monospace">FLIR LEPTON 3.5 LWIR</text>
          <rect x="130" y="7" width="66" height="15" rx="3" fill="rgba(16,185,129,0.20)" stroke="rgba(52,211,153,0.48)" stroke-width="0.7"/>
          <text x="163" y="17.2" fill="#6ee7b7" font-size="7.4" font-weight="700" text-anchor="middle" font-family="JetBrains Mono, monospace">100% DET</text>
          <rect x="7" y="168" width="190" height="15" rx="3" fill="rgba(5,10,18,0.86)" stroke="rgba(255,255,255,0.12)" stroke-width="0.7"/>
          <text x="13" y="178.2" fill="#38bdf8" font-size="7.3" font-weight="600" font-family="JetBrains Mono, monospace">MASK SEG · GEOLOC &le;5 m · 16.8 ms</text>
        </g>

        <!-- RIGHT MODULE: 3 Precision Radial Accuracy Gauges + Fusion Pipeline -->
        <g transform="translate(248, 14)">
          <rect x="0" y="0" width="298" height="190" rx="6" fill="#08101c" stroke="#1e2d42" stroke-width="1"/>
          <text x="12" y="19" fill="#94a3b8" font-size="8" font-weight="700" letter-spacing="0.09em" font-family="JetBrains Mono, monospace">EDGE-AI DETECTION BENCHMARKS (3,829 FRAMES)</text>
          <line x1="12" y1="26" x2="286" y2="26" stroke="#182436" stroke-width="1"/>

          <!-- Gauge 1: LWIR Thermal Accuracy 100% (r=33, C=207.35) -->
          <g transform="translate(54, 84)">
            <circle cx="0" cy="0" r="33" fill="none" stroke="#162234" stroke-width="6.5"/>
            <circle cx="0" cy="0" r="33" fill="none" stroke="#38bdf8" stroke-width="6.5" stroke-linecap="round"
                    stroke-dasharray="207.4 207.4" transform="rotate(-90)"/>
            <circle cx="0" cy="0" r="25" fill="none" stroke="rgba(56,189,248,0.18)" stroke-width="0.8" stroke-dasharray="2,3"/>
            <text x="0" y="2" fill="#ffffff" font-size="13.5" font-weight="700" text-anchor="middle" font-family="JetBrains Mono, monospace">100%</text>
            <text x="0" y="14" fill="#38bdf8" font-size="6.8" font-weight="700" text-anchor="middle" font-family="JetBrains Mono, monospace">LWIR</text>
            <text x="0" y="49" fill="#cbd5e1" font-size="7.8" font-weight="600" text-anchor="middle" font-family="JetBrains Mono, monospace">THERMAL</text>
            <text x="0" y="59" fill="#64748b" font-size="6.8" text-anchor="middle" font-family="JetBrains Mono, monospace">ACCURACY</text>
          </g>

          <!-- Gauge 2: YOLO11n Box mAP@50 75.0% (0.75 * 207.35 = 155.5) -->
          <g transform="translate(149, 84)">
            <circle cx="0" cy="0" r="33" fill="none" stroke="#162234" stroke-width="6.5"/>
            <circle cx="0" cy="0" r="33" fill="none" stroke="#34d399" stroke-width="6.5" stroke-linecap="round"
                    stroke-dasharray="155.5 207.4" transform="rotate(-90)"/>
            <circle cx="0" cy="0" r="25" fill="none" stroke="rgba(52,211,153,0.18)" stroke-width="0.8" stroke-dasharray="2,3"/>
            <text x="0" y="2" fill="#ffffff" font-size="13.5" font-weight="700" text-anchor="middle" font-family="JetBrains Mono, monospace">75.0%</text>
            <text x="0" y="14" fill="#34d399" font-size="6.8" font-weight="700" text-anchor="middle" font-family="JetBrains Mono, monospace">BOX</text>
            <text x="0" y="49" fill="#cbd5e1" font-size="7.8" font-weight="600" text-anchor="middle" font-family="JetBrains Mono, monospace">mAP@50</text>
            <text x="0" y="59" fill="#64748b" font-size="6.8" text-anchor="middle" font-family="JetBrains Mono, monospace">YOLO11n</text>
          </g>

          <!-- Gauge 3: YOLO11n Mask mAP@50 72.2% (0.722 * 207.35 = 149.7) -->
          <g transform="translate(244, 84)">
            <circle cx="0" cy="0" r="33" fill="none" stroke="#162234" stroke-width="6.5"/>
            <circle cx="0" cy="0" r="33" fill="none" stroke="#60a5fa" stroke-width="6.5" stroke-linecap="round"
                    stroke-dasharray="149.7 207.4" transform="rotate(-90)"/>
            <circle cx="0" cy="0" r="25" fill="none" stroke="rgba(96,165,250,0.18)" stroke-width="0.8" stroke-dasharray="2,3"/>
            <text x="0" y="2" fill="#ffffff" font-size="13.5" font-weight="700" text-anchor="middle" font-family="JetBrains Mono, monospace">72.2%</text>
            <text x="0" y="14" fill="#93c5fd" font-size="6.8" font-weight="700" text-anchor="middle" font-family="JetBrains Mono, monospace">MASK</text>
            <text x="0" y="49" fill="#cbd5e1" font-size="7.8" font-weight="600" text-anchor="middle" font-family="JetBrains Mono, monospace">mAP@50</text>
            <text x="0" y="59" fill="#64748b" font-size="6.8" text-anchor="middle" font-family="JetBrains Mono, monospace">INSTANCE SEG</text>
          </g>

          <!-- Micro Sensor-Fusion Architecture Flow Strip -->
          <g transform="translate(12, 156)">
            <rect x="0" y="0" width="84" height="22" rx="4" fill="#0d1726" stroke="#283952" stroke-width="0.8"/>
            <text x="42" y="13.8" fill="#cbd5e1" font-size="7.2" font-weight="600" text-anchor="middle" font-family="JetBrains Mono, monospace">LWIR + RGB</text>
            <path d="M87 11 L97 11" stroke="#38bdf8" stroke-width="1.2"/>
            <polygon points="97,8.5 102,11 97,13.5" fill="#38bdf8"/>
            <rect x="104" y="0" width="90" height="22" rx="4" fill="#0f2035" stroke="rgba(56,189,248,0.45)" stroke-width="0.8"/>
            <text x="149" y="13.8" fill="#e0f2fe" font-size="7.2" font-weight="700" text-anchor="middle" font-family="JetBrains Mono, monospace">YOLO11n (2.85M)</text>
            <path d="M197 11 L207 11" stroke="#34d399" stroke-width="1.2"/>
            <polygon points="207,8.5 212,11 207,13.5" fill="#34d399"/>
            <rect x="214" y="0" width="60" height="22" rx="4" fill="#0c241d" stroke="rgba(52,211,153,0.45)" stroke-width="0.8"/>
            <text x="244" y="13.8" fill="#a7f3d0" font-size="7.2" font-weight="700" text-anchor="middle" font-family="JetBrains Mono, monospace">&le;5 m GEO</text>
          </g>
        </g>

        <!-- BOTTOM CALIBRATED TELEMETRY SCALE: Real-Time Inference Latency vs 100 ms Limit -->
        <g transform="translate(14, 214)">
          <rect x="0" y="0" width="532" height="94" rx="6" fill="#08101c" stroke="#1e2d42" stroke-width="1"/>
          <text x="14" y="20" fill="#e2e8f0" font-size="8.5" font-weight="700" letter-spacing="0.08em" font-family="JetBrains Mono, monospace">EDGE LWIR INFERENCE LATENCY MARGIN</text>
          <rect x="356" y="8" width="162" height="17" rx="3.5" fill="rgba(16,185,129,0.16)" stroke="rgba(52,211,153,0.42)" stroke-width="0.8"/>
          <text x="437" y="19.3" fill="#6ee7b7" font-size="7.8" font-weight="700" text-anchor="middle" font-family="JetBrains Mono, monospace">5.95&times; FASTER · 83.2% MARGIN</text>

          <!-- Calibrated Track (x=14..490 => width 476px = 100 ms) -->
          <rect x="14" y="38" width="476" height="22" rx="4" fill="#0d1624" stroke="#1f2f45" stroke-width="1"/>
          <!-- Hatched Real-Time Headroom Zone (16.8 ms -> 100 ms) -->
          <rect x="94" y="39" width="395" height="20" rx="2" fill="url(#f1-hatch)"/>
          <!-- Actual 16.8 ms Bar (16.8% of 476 = 80px) -->
          <rect x="14" y="38" width="80" height="22" rx="4" fill="url(#f1-lat-bar)"/>
          <text x="54" y="52.5" fill="#04101a" font-size="9.5" font-weight="800" text-anchor="middle" font-family="JetBrains Mono, monospace">16.8 ms</text>
          <text x="292" y="52.5" fill="#6ee7b7" font-size="8.2" font-weight="600" text-anchor="middle" font-family="JetBrains Mono, monospace">REAL-TIME HEADROOM (83.2 ms SPARE)</text>

          <!-- Amber 100 ms Spec Limit Hairline -->
          <line x1="490" y1="31" x2="490" y2="68" stroke="#f59e0b" stroke-width="1.6" stroke-dasharray="3,2"/>
          <!-- Scale Ticks -->
          <g fill="#64748b" font-size="7.6" font-family="JetBrains Mono, monospace" text-anchor="middle">
            <line x1="14" y1="62" x2="14" y2="67" stroke="#475569"/>
            <text x="14" y="79">0 ms</text>
            <line x1="133" y1="62" x2="133" y2="67" stroke="#334155"/>
            <text x="133" y="79">25 ms</text>
            <line x1="252" y1="62" x2="252" y2="67" stroke="#334155"/>
            <text x="252" y="79">50 ms</text>
            <line x1="371" y1="62" x2="371" y2="67" stroke="#334155"/>
            <text x="371" y="79">75 ms</text>
            <text x="490" y="79" fill="#fbbf24" font-weight="700">100 ms LIMIT</text>
          </g>
        </g>
      </svg>
    </figure>

    <!-- FIGURE 2: Studio Ansys Fluent 1.6M-Element Cruise CFD Streamlines + PAHT-CF FEA Deflection/Stress Plate -->
    <figure class="ed-figure ed-figure-zoomable" role="button" tabindex="0" title="Click to magnify figure">
      <figcaption class="ed-fig-cap">
        <span class="ed-fig-num">FIG. 02</span>
        <span class="ed-fig-title">Ansys Fluent 1.6M CFD &amp; Nastran FEA (SOL 103/111)</span>
        <span class="ed-fig-zoom-cue" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6"/><path d="M8 11h6"/></svg>
          <span>Magnify</span>
        </span>
      </figcaption>
      <svg viewBox="0 0 560 322" class="ed-svg-chart" role="img" aria-label="1.6M-Element Ansys Fluent CFD Streamlines and MSC Nastran Structural FEA Validation">
        <defs>
          <pattern id="f2-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(148,163,184,0.06)" stroke-width="0.75"/>
          </pattern>
          <linearGradient id="f2-stream-a" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.28"/>
            <stop offset="46%" stop-color="#38bdf8" stop-opacity="0.92"/>
            <stop offset="72%" stop-color="#34d399" stop-opacity="0.92"/>
            <stop offset="100%" stop-color="#f59e0b" stop-opacity="0.45"/>
          </linearGradient>
          <linearGradient id="f2-stream-b" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#0ea5e9" stop-opacity="0.20"/>
            <stop offset="50%" stop-color="#22d3ee" stop-opacity="0.85"/>
            <stop offset="78%" stop-color="#fb923c" stop-opacity="0.88"/>
            <stop offset="100%" stop-color="#ef4444" stop-opacity="0.25"/>
          </linearGradient>
          <linearGradient id="f2-fea-beam" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#ef4444"/>
            <stop offset="18%" stop-color="#f59e0b"/>
            <stop offset="44%" stop-color="#22c55e"/>
            <stop offset="74%" stop-color="#06b6d4"/>
            <stop offset="100%" stop-color="#2563eb"/>
          </linearGradient>
          <linearGradient id="f2-bar-cyan" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#0284c7"/>
            <stop offset="100%" stop-color="#38bdf8"/>
          </linearGradient>
          <linearGradient id="f2-bar-green" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#059669"/>
            <stop offset="100%" stop-color="#34d399"/>
          </linearGradient>
          <linearGradient id="f2-bar-sf" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#0284c7"/>
            <stop offset="55%" stop-color="#38bdf8"/>
            <stop offset="100%" stop-color="#34d399"/>
          </linearGradient>
        </defs>

        <rect x="0" y="0" width="560" height="322" rx="6" fill="#050a12"/>
        <rect x="0" y="0" width="560" height="322" rx="6" fill="url(#f2-grid)"/>

        <!-- TOP-LEFT MODULE: Cruise CFD Flowfield Schematic (17.5 m/s, 20 deg Pitch) -->
        <g transform="translate(14, 14)">
          <rect x="0" y="0" width="260" height="172" rx="6" fill="#08101c" stroke="#1e2d42" stroke-width="1"/>
          <text x="10" y="17" fill="#94a3b8" font-size="7.6" font-weight="700" letter-spacing="0.08em" font-family="JetBrains Mono, monospace">FLUENT CRUISE CFD · 1.6M ELEM</text>

          <!-- Velocity streamlines curving smoothly through tilted rotors -->
          <path d="M 8 52 C 62 52, 92 50, 128 60 C 166 72, 204 92, 250 112" fill="none" stroke="url(#f2-stream-a)" stroke-width="1.5"/>
          <path d="M 8 68 C 58 68, 86 68, 122 80 C 164 94, 202 114, 250 132" fill="none" stroke="url(#f2-stream-b)" stroke-width="1.8"/>
          <path d="M 8 84 C 54 84, 82 86, 118 100 C 158 115, 198 134, 250 150" fill="none" stroke="url(#f2-stream-a)" stroke-width="1.6"/>
          <path d="M 8 100 C 56 100, 88 106, 124 118 C 162 130, 202 146, 250 160" fill="none" stroke="url(#f2-stream-b)" stroke-width="1.3" opacity="0.85"/>
          <path d="M 8 38 C 66 38, 108 38, 152 48 C 188 56, 220 70, 250 84" fill="none" stroke="#38bdf8" stroke-width="1.1" opacity="0.52"/>
          <!-- Freestream inflow vector arrows -->
          <path d="M 14 68 L 30 68 M 26 65 L 31 68 L 26 71" fill="none" stroke="#38bdf8" stroke-width="1.1"/>
          <path d="M 14 84 L 30 84 M 26 81 L 31 84 L 26 87" fill="none" stroke="#38bdf8" stroke-width="1.1"/>

          <!-- Quadrotor Side Elevation Pitched Nose-Down 20 deg -->
          <g transform="translate(124, 92) rotate(-20)">
            <!-- Carbon arms -->
            <rect x="-56" y="-2.5" width="112" height="5" rx="2" fill="#334155" stroke="#94a3b8" stroke-width="0.9"/>
            <!-- Aerodynamic PAHT-CF central pod + LWIR gimbal nose -->
            <path d="M -26 -8 L 18 -8 L 28 -1 L 24 8 L -22 8 L -28 2 Z" fill="#1e293b" stroke="#cbd5e1" stroke-width="1.1"/>
            <circle cx="-24" cy="7" r="4.5" fill="#0f172a" stroke="#38bdf8" stroke-width="1"/>
            <!-- Front & Aft Motor Stators + Rotor Discs -->
            <rect x="-56" y="-10" width="9" height="8" rx="1.5" fill="#475569"/>
            <rect x="47" y="-10" width="9" height="8" rx="1.5" fill="#475569"/>
            <line x1="-80" y1="-11" x2="-24" y2="-11" stroke="#e2e8f0" stroke-width="2" stroke-linecap="round"/>
            <line x1="24" y1="-11" x2="80" y2="-11" stroke="#e2e8f0" stroke-width="2" stroke-linecap="round"/>
            <ellipse cx="-52" cy="-11" rx="28" ry="3.2" fill="rgba(56,189,248,0.22)" stroke="rgba(56,189,248,0.65)" stroke-width="0.7"/>
            <ellipse cx="52" cy="-11" rx="28" ry="3.2" fill="rgba(56,189,248,0.22)" stroke="rgba(56,189,248,0.65)" stroke-width="0.7"/>
          </g>

          <!-- Pitch angle reference datum -->
          <line x1="58" y1="126" x2="188" y2="126" stroke="#475569" stroke-width="0.8" stroke-dasharray="3,2"/>
          <text x="10" y="159" fill="#38bdf8" font-size="7.6" font-weight="700" font-family="JetBrains Mono, monospace">U&infin; = 17.5 m/s · &theta; = 20&deg; PITCH</text>
          <text x="250" y="159" fill="#fbbf24" font-size="7.2" font-weight="600" text-anchor="end" font-family="JetBrains Mono, monospace">WAKE VEL.</text>
        </g>

        <!-- TOP-RIGHT MODULE: PAHT-CF Arm FEA von Mises Contour & Tip Deflection (SOL 103/111) -->
        <g transform="translate(286, 14)">
          <rect x="0" y="0" width="260" height="172" rx="6" fill="#08101c" stroke="#1e2d42" stroke-width="1"/>
          <text x="10" y="17" fill="#94a3b8" font-size="7.6" font-weight="700" letter-spacing="0.08em" font-family="JetBrains Mono, monospace">MSC NASTRAN FEA · PAHT-CF ARM</text>

          <!-- Clamped Hub Root Wall -->
          <rect x="18" y="48" width="12" height="72" rx="2" fill="#1e293b" stroke="#64748b" stroke-width="1"/>
          <path d="M12 54 L18 48 M12 66 L18 60 M12 78 L18 72 M12 90 L18 84 M12 102 L18 96 M12 114 L18 108" stroke="#475569" stroke-width="1"/>

          <!-- Undeformed reference centerline -->
          <line x1="30" y1="84" x2="226" y2="84" stroke="#475569" stroke-width="0.9" stroke-dasharray="4,3"/>

          <!-- Flexed PAHT-CF Cantilever Arm with von Mises Stress Gradient Contour -->
          <path d="M 30 74 Q 124 72, 214 60 L 216 74 Q 124 88, 30 94 Z" fill="url(#f2-fea-beam)" stroke="#e2e8f0" stroke-width="0.9"/>
          <!-- Internal FEA mesh triangulation overlay lines -->
          <path d="M58 74 L58 92 M88 73 L88 89 M118 71 L118 86 M148 68 L148 82 M178 65 L178 78 M204 61 L204 75" stroke="rgba(5,10,18,0.34)" stroke-width="0.7"/>
          <path d="M30 84 L58 74 L88 89 L118 71 L148 82 L178 65 L204 75" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="0.6"/>

          <!-- Upward Thrust Force Vector at Motor Tip -->
          <line x1="214" y1="54" x2="214" y2="28" stroke="#38bdf8" stroke-width="1.8"/>
          <polygon points="210,33 214,24 218,33" fill="#38bdf8"/>
          <text x="206" y="34" fill="#38bdf8" font-size="7.4" font-weight="700" text-anchor="end" font-family="JetBrains Mono, monospace">F = 22.3 N</text>

          <!-- Tip Deflection Dimension Callout -->
          <line x1="226" y1="67" x2="226" y2="84" stroke="#facc15" stroke-width="1.3"/>
          <line x1="221" y1="67" x2="231" y2="67" stroke="#facc15" stroke-width="1.1"/>
          <line x1="221" y1="84" x2="231" y2="84" stroke="#facc15" stroke-width="1.1"/>
          <text x="252" y="101" fill="#fde047" font-size="7.8" font-weight="700" text-anchor="end" font-family="JetBrains Mono, monospace">&delta; &le; 1.50 mm</text>

          <!-- Highlighted Safety Factor Badge & Stress Legend -->
          <rect x="18" y="136" width="110" height="24" rx="4" fill="rgba(16,185,129,0.16)" stroke="rgba(52,211,153,0.48)" stroke-width="0.9"/>
          <text x="73" y="151.5" fill="#6ee7b7" font-size="8.6" font-weight="800" text-anchor="middle" font-family="JetBrains Mono, monospace">ARM SF &ge; 5.3&times;</text>

          <rect x="140" y="142" width="108" height="7" rx="2" fill="url(#f2-fea-beam)"/>
          <text x="140" y="160" fill="#fca5a5" font-size="6.8" font-family="JetBrains Mono, monospace">ROOT MAX &sigma;</text>
          <text x="248" y="160" fill="#93c5fd" font-size="6.8" text-anchor="end" font-family="JetBrains Mono, monospace">LOW &sigma;</text>
        </g>

        <!-- BOTTOM CALIBRATED COMPLIANCE MATRIX (0% -> 100% Design Spec Limit) -->
        <g transform="translate(14, 196)">
          <rect x="0" y="0" width="532" height="112" rx="6" fill="#08101c" stroke="#1e2d42" stroke-width="1"/>
          <!-- Spec Limit Reference Hairline (x=422 = 100% Limit, track start x=156, span 266px) -->
          <line x1="422" y1="12" x2="422" y2="96" stroke="#f59e0b" stroke-width="1.3" stroke-dasharray="3.5,2.5"/>
          <text x="418" y="11" fill="#fbbf24" font-size="7.1" font-weight="700" text-anchor="end" font-family="JetBrains Mono, monospace">100% DESIGN LIMIT</text>

          <!-- Row 1: Tip Deflection <= 1.50 mm / 2.00 mm (75%) -->
          <text x="146" y="32" fill="#e2e8f0" font-size="8.4" font-weight="600" text-anchor="end" font-family="JetBrains Mono, monospace">TIP DEFLECTION</text>
          <rect x="156" y="21" width="266" height="14" rx="3" fill="#0f1827" stroke="#1d2c42" stroke-width="0.8"/>
          <rect x="156" y="21" width="199" height="14" rx="3" fill="url(#f2-bar-cyan)"/>
          <text x="430" y="31.5" fill="#38bdf8" font-size="8.6" font-weight="700" font-family="JetBrains Mono, monospace">&le;1.50 / 2.0 mm</text>

          <!-- Row 2: Modal Vibration <= 13.9 / 30 m/s^2 (46.3%) -->
          <text x="146" y="58" fill="#e2e8f0" font-size="8.4" font-weight="600" text-anchor="end" font-family="JetBrains Mono, monospace">SOL 111 VIBRATION</text>
          <rect x="156" y="47" width="266" height="14" rx="3" fill="#0f1827" stroke="#1d2c42" stroke-width="0.8"/>
          <rect x="156" y="47" width="123" height="14" rx="3" fill="url(#f2-bar-green)"/>
          <text x="430" y="57.5" fill="#34d399" font-size="8.6" font-weight="700" font-family="JetBrains Mono, monospace">&le;13.9 / 30 m/s&sup2;</text>

          <!-- Row 3: Safety Factor >= 5.3x -->
          <text x="146" y="84" fill="#e2e8f0" font-size="8.4" font-weight="600" text-anchor="end" font-family="JetBrains Mono, monospace">ARM SAFETY FACTOR</text>
          <rect x="156" y="73" width="266" height="14" rx="3" fill="url(#f2-bar-sf)"/>
          <text x="289" y="83.2" fill="#04101a" font-size="8.2" font-weight="800" text-anchor="middle" font-family="JetBrains Mono, monospace">&ge;5.3&times; VALIDATED STRUCTURAL MARGIN</text>
          <text x="430" y="83.5" fill="#6ee7b7" font-size="8.6" font-weight="700" font-family="JetBrains Mono, monospace">PASS (+253%)</text>

          <g fill="#64748b" font-size="7.2" font-family="JetBrains Mono, monospace" text-anchor="middle">
            <text x="156" y="105">0%</text>
            <text x="289" y="105">50% LIMIT</text>
            <text x="422" y="105" fill="#fbbf24">100% LIMIT</text>
          </g>
        </g>
      </svg>
    </figure>

    <!-- FIGURE 3: Studio 3-Panel Propulsion Dial, Endurance Discharge Envelope & Capella MBSE / ARP4761 Safety Console -->
    <figure class="ed-figure ed-figure-wide ed-figure-zoomable" role="button" tabindex="0" title="Click to magnify figure">
      <figcaption class="ed-fig-cap">
        <span class="ed-fig-num">FIG. 03</span>
        <span class="ed-fig-title">UAS Propulsion Sizing, Endurance Margin &amp; Capella MBSE / ARP4761 Safety Audit</span>
        <span class="ed-fig-zoom-cue" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6"/><path d="M8 11h6"/></svg>
          <span>Magnify</span>
        </span>
      </figcaption>
      <svg viewBox="0 0 920 238" class="ed-svg-chart" role="img" aria-label="UAS Propulsion Thrust-to-Weight Gauge, Endurance Envelope and Capella MBSE Safety Architecture">
        <defs>
          <pattern id="f3-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(148,163,184,0.055)" stroke-width="0.75"/>
          </pattern>
          <linearGradient id="f3-area-cyan" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.02"/>
          </linearGradient>
          <linearGradient id="f3-dial-grad" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stop-color="#0284c7"/>
            <stop offset="50%" stop-color="#38bdf8"/>
            <stop offset="100%" stop-color="#34d399"/>
          </linearGradient>
        </defs>

        <rect x="0" y="0" width="920" height="238" rx="6" fill="#050a12"/>
        <rect x="0" y="0" width="920" height="238" rx="6" fill="url(#f3-grid)"/>

        <!-- PANEL 1: Flight Endurance Envelope Plot (0..40 min vs 25 min Spec) -->
        <g transform="translate(14, 14)">
          <rect x="0" y="0" width="294" height="210" rx="6" fill="#08101c" stroke="#1e2d42" stroke-width="1"/>
          <text x="12" y="19" fill="#94a3b8" font-size="8.2" font-weight="700" letter-spacing="0.09em" font-family="JetBrains Mono, monospace">FLIGHT ENDURANCE ENVELOPE</text>
          <line x1="12" y1="27" x2="282" y2="27" stroke="#182436" stroke-width="1"/>

          <!-- Plot axes: x=36..276 (span 240 => 6 px/min, 0..40 min), y=44..160 -->
          <line x1="36" y1="44" x2="36" y2="160" stroke="#334155" stroke-width="1"/>
          <line x1="36" y1="160" x2="276" y2="160" stroke="#334155" stroke-width="1"/>
          <line x1="36" y1="142" x2="276" y2="142" stroke="rgba(248,113,113,0.35)" stroke-width="0.9" stroke-dasharray="3,2"/>
          <text x="39" y="154" fill="#fca5a5" font-size="6.6" font-family="JetBrains Mono, monospace">20% RESERVE FLOOR</text>

          <!-- Vertical 25 MIN SPEC threshold (36 + 25*6 = 186) -->
          <line x1="186" y1="42" x2="186" y2="162" stroke="#f59e0b" stroke-width="1.3" stroke-dasharray="4,2.5"/>
          <text x="182" y="52" fill="#fbbf24" font-size="7.2" font-weight="700" text-anchor="end" font-family="JetBrains Mono, monospace">25m SPEC</text>

          <!-- Hover Endurance Curve (36.5 min => x = 36 + 36.5*6 = 255) -->
          <path d="M 36 48 C 110 56, 185 88, 255 142" fill="none" stroke="#34d399" stroke-width="1.6" stroke-dasharray="4,2.5"/>
          <!-- Mission Endurance Curve (31.7 min => x = 36 + 31.7*6 = 226.2) -->
          <path d="M 36 48 C 102 60, 166 96, 226 142 L 226 160 L 36 160 Z" fill="url(#f3-area-cyan)"/>
          <path d="M 36 48 C 102 60, 166 96, 226 142" fill="none" stroke="#38bdf8" stroke-width="2.2"/>

          <!-- Milestone Dots + Crisp Callout Tags -->
          <circle cx="226" cy="142" r="4.2" fill="#38bdf8" stroke="#050a12" stroke-width="1.4"/>
          <circle cx="255" cy="142" r="4.2" fill="#34d399" stroke="#050a12" stroke-width="1.4"/>

          <rect x="192" y="72" width="84" height="24" rx="4" fill="rgba(56,189,248,0.14)" stroke="rgba(56,189,248,0.45)" stroke-width="0.8"/>
          <text x="234" y="82.5" fill="#38bdf8" font-size="8.2" font-weight="800" text-anchor="middle" font-family="JetBrains Mono, monospace">31.7 MIN</text>
          <text x="234" y="92" fill="#cbd5e1" font-size="6.6" text-anchor="middle" font-family="JetBrains Mono, monospace">MISSION (+27%)</text>

          <rect x="192" y="101" width="84" height="24" rx="4" fill="rgba(52,211,153,0.14)" stroke="rgba(52,211,153,0.45)" stroke-width="0.8"/>
          <text x="234" y="111.5" fill="#34d399" font-size="8.2" font-weight="800" text-anchor="middle" font-family="JetBrains Mono, monospace">36.5 MIN</text>
          <text x="234" y="121" fill="#cbd5e1" font-size="6.6" text-anchor="middle" font-family="JetBrains Mono, monospace">HOVER (+46%)</text>

          <!-- Axis Labels -->
          <g fill="#64748b" font-size="7.2" font-family="JetBrains Mono, monospace">
            <text x="31" y="51" text-anchor="end">100%</text>
            <text x="31" y="106" text-anchor="end">50%</text>
            <text x="31" y="162" text-anchor="end">0%</text>
            <text x="36" y="173" text-anchor="middle">0m</text>
            <text x="96" y="173" text-anchor="middle">10m</text>
            <text x="156" y="173" text-anchor="middle">20m</text>
            <text x="216" y="173" text-anchor="middle">30m</text>
            <text x="274" y="173" text-anchor="middle">40m</text>
          </g>
          <text x="147" y="196" fill="#94a3b8" font-size="7.6" text-anchor="middle" font-family="JetBrains Mono, monospace">2.9 kg PAHT-CF · 17.5 m/s Cruise · Industry Sponsored</text>
        </g>

        <!-- PANEL 2: Propulsion Thrust-to-Weight Aerospace Radial Dial (89.2 N, >3.1:1 T/W) -->
        <g transform="translate(320, 14)">
          <rect x="0" y="0" width="280" height="210" rx="6" fill="#08101c" stroke="#1e2d42" stroke-width="1"/>
          <text x="12" y="19" fill="#94a3b8" font-size="8.2" font-weight="700" letter-spacing="0.09em" font-family="JetBrains Mono, monospace">PROPULSION THRUST / WEIGHT</text>
          <line x1="12" y1="27" x2="268" y2="27" stroke="#182436" stroke-width="1"/>

          <!-- 240-deg Avionics Radial Dial centered at (140, 122), r=62 (240 deg arc len = 259.7px) -->
          <g transform="translate(140, 122)">
            <!-- Background track arc (150 deg to 390 deg = 240 deg sweep) -->
            <circle cx="0" cy="0" r="62" fill="none" stroke="#132033" stroke-width="10" stroke-linecap="round"
                    stroke-dasharray="259.7 389.6" transform="rotate(150)"/>
            <!-- Active T/W >3.1:1 out of 4.0:1 (78.5% of 259.7 = 203.9px) -->
            <circle cx="0" cy="0" r="62" fill="none" stroke="url(#f3-dial-grad)" stroke-width="10" stroke-linecap="round"
                    stroke-dasharray="203.9 389.6" transform="rotate(150)"/>
            <!-- Subtle inner instrument hairline ring -->
            <circle cx="0" cy="0" r="49" fill="none" stroke="rgba(148,163,184,0.16)" stroke-width="1" stroke-dasharray="2,4"/>
            <!-- Scale tick marks: 0:1 (150°), 1:1 (210°), 2:1 REQ (270°), 3:1 (330°), 4:1 (390°) -->
            <line x1="-54" y1="31" x2="-46" y2="26.5" stroke="#64748b" stroke-width="1.3"/>
            <line x1="-54" y1="-31" x2="-46" y2="-26.5" stroke="#64748b" stroke-width="1.3"/>
            <!-- Amber 2.0:1 REQ detent notch at top (270°) -->
            <line x1="0" y1="-70" x2="0" y2="-52" stroke="#f59e0b" stroke-width="2.2"/>
            <text x="0" y="-75" fill="#fbbf24" font-size="7.3" font-weight="700" text-anchor="middle" font-family="JetBrains Mono, monospace">2.0:1 REQ</text>
            <line x1="54" y1="-31" x2="46" y2="-26.5" stroke="#34d399" stroke-width="1.5"/>
            <line x1="54" y1="31" x2="46" y2="26.5" stroke="#64748b" stroke-width="1.3"/>

            <!-- Scale numbers -->
            <text x="-64" y="42" fill="#64748b" font-size="7.2" text-anchor="middle" font-family="JetBrains Mono, monospace">0:1</text>
            <text x="-65" y="-33" fill="#64748b" font-size="7.2" text-anchor="middle" font-family="JetBrains Mono, monospace">1:1</text>
            <text x="66" y="-33" fill="#6ee7b7" font-size="7.2" font-weight="700" text-anchor="middle" font-family="JetBrains Mono, monospace">3:1</text>
            <text x="65" y="42" fill="#64748b" font-size="7.2" text-anchor="middle" font-family="JetBrains Mono, monospace">4:1</text>

            <!-- Precision Dial Readout -->
            <text x="0" y="-4" fill="#ffffff" font-size="20" font-weight="800" text-anchor="middle" font-family="JetBrains Mono, monospace">&gt;3.1:1</text>
            <text x="0" y="13" fill="#34d399" font-size="9.5" font-weight="700" text-anchor="middle" font-family="JetBrains Mono, monospace">89.2 N THRUST</text>
            <rect x="-36" y="23" width="72" height="15" rx="3" fill="rgba(52,211,153,0.14)" stroke="rgba(52,211,153,0.40)" stroke-width="0.7"/>
            <text x="0" y="33.5" fill="#a7f3d0" font-size="7.2" font-weight="700" text-anchor="middle" font-family="JetBrains Mono, monospace">+55% MARGIN</text>
          </g>
          <text x="140" y="196" fill="#94a3b8" font-size="7.6" text-anchor="middle" font-family="JetBrains Mono, monospace">Stanex / Vortex Sponsored Quadrotor</text>
        </g>

        <!-- PANEL 3: End-to-End Capella MBSE Architecture & ARP4761 Safety Assurance -->
        <g transform="translate(612, 14)">
          <rect x="0" y="0" width="294" height="210" rx="6" fill="#08101c" stroke="#1e2d42" stroke-width="1"/>
          <text x="12" y="19" fill="#94a3b8" font-size="8.2" font-weight="700" letter-spacing="0.09em" font-family="JetBrains Mono, monospace">CAPELLA MBSE &amp; ARP4761 SAFETY</text>
          <line x1="12" y1="27" x2="282" y2="27" stroke="#182436" stroke-width="1"/>

          <!-- Capella Requirements Management Plugin Traceability Bus -->
          <rect x="12" y="36" width="270" height="22" rx="4" fill="rgba(56,189,248,0.13)" stroke="rgba(56,189,248,0.48)" stroke-width="0.9"/>
          <text x="147" y="50" fill="#e0f2fe" font-size="7.6" font-weight="700" text-anchor="middle" font-family="JetBrains Mono, monospace">CAPELLA REQUIREMENTS MANAGEMENT PLUGIN</text>

          <!-- Traceability drop lines into Arcadia 4-Layer Architecture -->
          <line x1="42" y1="58" x2="42" y2="69" stroke="rgba(56,189,248,0.55)" stroke-width="1"/>
          <line x1="112" y1="58" x2="112" y2="69" stroke="rgba(56,189,248,0.55)" stroke-width="1"/>
          <line x1="182" y1="58" x2="182" y2="69" stroke="rgba(56,189,248,0.55)" stroke-width="1"/>
          <line x1="252" y1="58" x2="252" y2="69" stroke="rgba(56,189,248,0.55)" stroke-width="1"/>

          <!-- 4-Layer Arcadia MBSE Flow: OA -> SA -> LA -> PA -->
          <g transform="translate(12, 69)" font-family="JetBrains Mono, monospace" text-anchor="middle">
            <rect x="0" y="0" width="58" height="32" rx="4" fill="#131e30" stroke="#38bdf8" stroke-width="0.9"/>
            <text x="29" y="14" fill="#38bdf8" font-size="8.6" font-weight="800">OA</text>
            <text x="29" y="25" fill="#94a3b8" font-size="6.4">OPERATIONAL</text>
            <path d="M60 16 L68 16" stroke="#64748b" stroke-width="1.2"/>

            <rect x="70" y="0" width="58" height="32" rx="4" fill="#131e30" stroke="#60a5fa" stroke-width="0.9"/>
            <text x="99" y="14" fill="#60a5fa" font-size="8.6" font-weight="800">SA</text>
            <text x="99" y="25" fill="#94a3b8" font-size="6.4">SYSTEM</text>
            <path d="M130 16 L138 16" stroke="#64748b" stroke-width="1.2"/>

            <rect x="140" y="0" width="58" height="32" rx="4" fill="#131e30" stroke="#a78bfa" stroke-width="0.9"/>
            <text x="169" y="14" fill="#c4b5fd" font-size="8.6" font-weight="800">LA</text>
            <text x="169" y="25" fill="#94a3b8" font-size="6.4">LOGICAL</text>
            <path d="M200 16 L208 16" stroke="#64748b" stroke-width="1.2"/>

            <rect x="210" y="0" width="60" height="32" rx="4" fill="#102520" stroke="#34d399" stroke-width="0.9"/>
            <text x="240" y="14" fill="#34d399" font-size="8.6" font-weight="800">PA</text>
            <text x="240" y="25" fill="#a7f3d0" font-size="6.4">PHYSICAL</text>
          </g>

          <!-- 2x2 ARP4761 / MIL-STD-882E Safety Verification Tiles -->
          <g transform="translate(12, 112)" font-family="JetBrains Mono, monospace">
            <rect x="0" y="0" width="131" height="36" rx="4" fill="#0d1624" stroke="#233248" stroke-width="0.85"/>
            <text x="10" y="16" fill="#ffffff" font-size="10" font-weight="800">64 HAZARDS</text>
            <text x="10" y="28" fill="#94a3b8" font-size="6.8">AFHA / SFHA / PSSA</text>

            <rect x="139" y="0" width="131" height="36" rx="4" fill="#0c2019" stroke="rgba(52,211,153,0.42)" stroke-width="0.85"/>
            <text x="149" y="16" fill="#34d399" font-size="10" font-weight="800">0 CATASTROPHIC</text>
            <text x="149" y="28" fill="#a7f3d0" font-size="6.8">Single-Point Failures</text>

            <rect x="0" y="42" width="131" height="36" rx="4" fill="#0d1624" stroke="rgba(56,189,248,0.36)" stroke-width="0.85"/>
            <text x="10" y="58" fill="#38bdf8" font-size="10" font-weight="800">&lt;50 ms OVERRIDE</text>
            <text x="10" y="70" fill="#94a3b8" font-size="6.8">Hardware Fail-Safe</text>

            <rect x="139" y="42" width="131" height="36" rx="4" fill="#0d1624" stroke="#233248" stroke-width="0.85"/>
            <text x="149" y="58" fill="#e2e8f0" font-size="10" font-weight="800">END-TO-END</text>
            <text x="149" y="70" fill="#94a3b8" font-size="6.8">Validated Capella Model</text>
          </g>
        </g>
      </svg>
    </figure>
  </div>
`;

/**
 * Executive Swiss-Grid Standard Portfolio HTML — word-for-word consistent with latest Resume
 */
export function buildStandardPortfolioHTML() {
  return `
    <!-- 01 / OVERVIEW -->
    <section class="ed-section" id="sec-about">
      <div class="ed-rail">
        <span class="ed-index">01</span>
        <h2 class="ed-rail-title">Overview</h2>
      </div>
      <div class="ed-body">
        <p class="ed-lead">
          Aerospace Engineering Co-op candidate (<strong>Aerodynamics &amp; Propulsion, May 2027</strong>) specializing in propulsion, CFD, structural/modal FEA, flight performance, and continuing airworthiness across <strong>Airbus Canada</strong>, <strong>Space Concordia</strong>, and autonomous UAS design.
        </p>
        <p class="ed-prose">
          Hands-on industry and engineering team experience spanning <strong>A220 RM&amp;S</strong> and <strong>Aircraft Data Management</strong> at Airbus Canada, full-scale liquid rocketry flight performance and static-fire instrumentation on <strong>STARSAILOR</strong>, and end-to-end aerodynamics, structural/modal FEA, MBSE/ARP4761 safety, and thermal/RGB Edge-AI development on Concordia's <strong>AERO 490 Capstone</strong>.
        </p>

        <dl class="ed-facts">
          <div><dt>Location</dt><dd>Montreal, QC, Canada</dd></div>
          <div><dt>Email</dt><dd><a href="mailto:savitsharma19@gmail.com">savitsharma19@gmail.com</a></dd></div>
          <div><dt>X (Twitter)</dt><dd><a href="https://x.com/_sav_it_" target="_blank" rel="noopener noreferrer">@_sav_it_</a></dd></div>
          <div><dt>Phone · Languages</dt><dd>+1 438-855-8644 · EN / HI / FR</dd></div>
        </dl>
      </div>
    </section>

    <!-- 02 / WORK EXPERIENCE -->
    <section class="ed-section" id="sec-experience">
      <div class="ed-rail">
        <span class="ed-index">02</span>
        <h2 class="ed-rail-title">Work Experience</h2>
      </div>
      <div class="ed-body">
        <article class="ed-entry">
          <div class="ed-entry-head">
            <div>
              <h3>A220 Reliability, Maintainability &amp; Safety (RM&amp;S) Intern</h3>
              <div class="ed-org">Airbus Canada · Mirabel, QC</div>
            </div>
            <time class="ed-time">May – Aug 2025 &amp; Jan – May 2026</time>
          </div>
          <ul class="ed-list">
            <li>Performed <strong>Maintenance Error Analysis (MEA)</strong> on <strong>ATA 27 (Flight Controls)</strong>, <strong>ATA 28 (Fuel)</strong>, and <strong>ATA 29 (Hydraulic Power)</strong> and supported <strong>Transport Canada Continuing Airworthiness</strong> and system survivability workflows.</li>
            <li>Designed, built, and deployed the <strong>A220 RM&amp;S DCPIA Form</strong> in <strong>Google AppSheet</strong>, replacing a legacy Excel VBA tool as the primary engineering entry point for impact-analysis workflows.</li>
            <li>Reverse-engineered and audited large-scale safety databases to identify and resolve critical data inconsistencies affecting system reliability and safety models.</li>
          </ul>
        </article>

        <article class="ed-entry">
          <div class="ed-entry-head">
            <div>
              <h3>A220 Aircraft Data Management Intern</h3>
              <div class="ed-org">Airbus Canada · Mirabel, QC</div>
            </div>
            <time class="ed-time">Sep – Dec 2024</time>
          </div>
          <ul class="ed-list">
            <li>Built the inaugural <strong>Health Monitoring Unit (HMU) Data Dictionary</strong>, mapping sensor-to-parameter correlations across <strong>4,000+ ATA 21 (Environmental Control/Thermal)</strong> and <strong>ATA 36 (Pneumatic/Bleed Air)</strong> signals (<strong>ARINC 429/664</strong>).</li>
            <li>Analyzed System Specifications, Schematics, Wiring Diagrams, and <strong>Fault Isolation Manuals (FIM)</strong> to trace bleed-air/thermal interfaces and authored a <strong>22-page</strong> technical workflow manual standardizing team onboarding.</li>
          </ul>
        </article>
      </div>
    </section>

    <!-- 03 / ENGINEERING PROJECTS -->
    <section class="ed-section" id="sec-projects">
      <div class="ed-rail">
        <span class="ed-index">03</span>
        <h2 class="ed-rail-title">Engineering Projects</h2>
      </div>
      <div class="ed-body">
        <article class="ed-entry ed-entry-featured">
          <div class="ed-badge-line">FEATURED CAPSTONE · AERO 490 · TEAM 4</div>
          <div class="ed-entry-head">
            <div>
              <h3>Autonomous Wildfire Detection &amp; Monitoring UAS (AERO 490 Capstone)</h3>
              <div class="ed-org">Aerodynamics, Propulsion, Safety &amp; Edge-AI — Team 4, Concordia University · Montreal, QC</div>
            </div>
            <time class="ed-time">Sep 2026 – Present</time>
          </div>
          <ul class="ed-list">
            <li><strong>Sizing, Propulsion &amp; Funding:</strong> Co-engineered a <strong>2.9 kg PAHT-CF quadrotor</strong> backed by <strong>a few thousand dollars in sponsorship</strong> (Stanex/Vortex), delivering <strong>89.2 N thrust (&gt;3.1:1 T/W)</strong>, <strong>17.5 m/s cruise</strong>, and <strong>31.7 min mission endurance</strong> (<strong>36.5 min hover</strong> vs. 25 min spec).</li>
            <li><strong>CFD &amp; Structural/Modal FEA:</strong> Ran <strong>1.6M-element Ansys Fluent</strong> cruise CFD (<strong>17.5 m/s, 20&deg; pitch</strong>) and <strong>MSC Apex/Nastran FEA (SOL 103/111)</strong>, validating <strong>&ge;5.3&times; arm safety factor</strong>, <strong>&le;1.50 mm tip deflection</strong> (2.0 mm limit), and <strong>&le;13.9 m/s&sup2; vibration</strong> (30 m/s&sup2; limit).</li>
            <li><strong>MBSE &amp; ARP4761 Safety:</strong> Built an end-to-end validated <strong>Eclipse Capella</strong> model using the <strong>Capella Requirements Management plugin</strong>, alongside <strong>ARP4761/MIL-STD-882E AFHA/SFHA/PSSA</strong> analyses (<strong>64 hazards</strong>) eliminating Catastrophic single-point failures (<strong>&lt;50 ms override</strong>).</li>
            <li><strong>Thermal/RGB Edge-AI &amp; Geolocation:</strong> Developed a <strong>FLIR Lepton 3.5 LWIR + YOLO11n-seg</strong> (<strong>2.85M params, 3,829 frames</strong>) wildfire pipeline achieving <strong>72.2% Mask / 75.0% Box mAP@50</strong>, <strong>100% LWIR accuracy (16.8 ms)</strong>, and <strong>&le;5 m geolocation error</strong>.</li>
          </ul>
          ${CAPSTONE_BENCHMARK_CHARTS}
        </article>

        <article class="ed-entry">
          <div class="ed-entry-head">
            <div>
              <h3>STARSAILOR — Space Concordia Rocketry Division</h3>
              <div class="ed-org">Flight Performance &amp; Propulsion Team Member · Montreal, QC</div>
            </div>
            <time class="ed-time">Feb 2023 – Dec 2025</time>
          </div>
          <ul class="ed-list">
            <li>Contributed to Space Concordia's <strong>13 m liquid rocket</strong> powered by the <strong>35–40 kN LOX/Jet-A Stewart engine</strong> (<strong>1 MN&middot;s</strong> student impulse record; <strong>Mach 5+, 100 km K&aacute;rm&aacute;n-line</strong> target) for Canada's first space launch in 25+ years (Aug 2025).</li>
            <li>Modeled full-scale trajectories, compressible aerodynamics, aerodynamic heating, and spin-rate stability (<strong>0.1&deg;–0.5&deg; fin cant; 0.9–4.7 Hz roll rates</strong>) using <strong>Ansys Fluent, OpenFOAM, RASAero, and ASTOS</strong>.</li>
            <li>Built <strong>MATLAB/Python</strong> models for static-fire test-rig load-cell calibration, DAQ, and thrust-misalignment analysis on the <strong>35–40 kN engine</strong>, alongside coupled thermal-structural <strong>CATIA/ANSYS FEA</strong> of fluid-circuit and airframe hardware.</li>
          </ul>
        </article>

        <article class="ed-entry">
          <div class="ed-entry-head">
            <div>
              <h3>McGill AeroHacks 2026 — GPS-Denied Reconnaissance UAV</h3>
              <div class="ed-org">Winner: Best Use of MongoDB (Team of 3)</div>
            </div>
            <time class="ed-time">Mar 2026</time>
          </div>
          <ul class="ed-list">
            <li>Built a <strong>3-phase GPS-denied mine-detection UAV prototype</strong> (<strong>500 &times; 500 m grid, 12,000+ 10 Hz telemetry rows, 75 hazards</strong>) combining <strong>INS dead reckoning</strong>, <strong>5 m KDTree clustering</strong>, <strong>LLM vision verification</strong>, and <strong>3D A* pathfinding</strong> (<strong>15 m blast exclusion</strong>).</li>
          </ul>
        </article>
      </div>
    </section>

    <!-- 04 / EDUCATION -->
    <section class="ed-section" id="sec-education">
      <div class="ed-rail">
        <span class="ed-index">04</span>
        <h2 class="ed-rail-title">Education</h2>
      </div>
      <div class="ed-body">
        <article class="ed-entry">
          <div class="ed-entry-head">
            <div>
              <h3>Bachelor of Engineering (BEng), Aerospace Engineering</h3>
              <div class="ed-org">Concordia University, Montreal, QC · Co-op Specialization: Aerodynamics &amp; Propulsion</div>
            </div>
            <time class="ed-time">Jan 2023 – May 2027 (Expected)</time>
          </div>
        </article>
      </div>
    </section>

    <!-- 05 / TECHNICAL SKILLS -->
    <section class="ed-section ed-section-last" id="sec-skills">
      <div class="ed-rail">
        <span class="ed-index">05</span>
        <h2 class="ed-rail-title">Technical Skills</h2>
      </div>
      <div class="ed-body">
        <div class="ed-matrix">
          <div class="ed-matrix-row">
            <div class="ed-matrix-cat">Aerodynamics &amp; Propulsion</div>
            <div class="ed-tag-list">
              <span>Cycle Analysis</span><span>CFD (Ansys Fluent, OpenFOAM)</span><span>RASAero</span>
              <span>ASTOS</span><span>Heat Transfer</span><span>Fluid Circuits</span>
            </div>
          </div>
          <div class="ed-matrix-row">
            <div class="ed-matrix-cat">CAD &amp; FEA</div>
            <div class="ed-tag-list">
              <span>CATIA V5</span><span>SolidWorks</span><span>ANSYS (Structural, Thermal, Modal)</span>
              <span>Abaqus</span><span>MSC Apex/Nastran</span><span>AutoCAD</span><span>GD&amp;T</span>
            </div>
          </div>
          <div class="ed-matrix-row">
            <div class="ed-matrix-cat">Safety &amp; Systems</div>
            <div class="ed-tag-list">
              <span>ARP4761 (MEA, FMEA, AFHA/SFHA, PSSA, CAFTA)</span><span>Continuing Airworthiness</span>
              <span>Capella MBSE</span><span>DAQ</span><span>PX4</span>
            </div>
          </div>
          <div class="ed-matrix-row">
            <div class="ed-matrix-cat">Code &amp; Languages</div>
            <div class="ed-tag-list">
              <span>Python</span><span>MATLAB/Simulink</span><span>C/C++</span><span>SQL</span>
              <span>AppSheet</span><span>Linux</span><span>Git</span>
              <span>English / Hindi (Fluent)</span><span>French (Working)</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  `;
}

/**
 * In-Flight Airport Arrival Dossier Sections (rendered inside the cockpit modal on runway touchdown!)
 */
export const portfolioContent = {
  about: `
    <div class="pf-section-header">
      <span class="pf-kicker">AIRFIELD DOSSIER · CYAB</span>
      <h2>Savit Sharma</h2>
      <p class="pf-subtitle">Aerospace Engineering Co-op Candidate (Aerodynamics &amp; Propulsion, May 2027)</p>
    </div>
    <p class="ed-lead">Aerospace Engineering Co-op candidate (<strong>Aerodynamics &amp; Propulsion, May 2027</strong>) specializing in propulsion, CFD, structural/modal FEA, flight performance, and continuing airworthiness across <strong>Airbus Canada</strong>, <strong>Space Concordia</strong>, and autonomous UAS design.</p>
    <dl class="ed-facts">
      <div><dt>Location</dt><dd>Montreal, QC, Canada</dd></div>
      <div><dt>Email</dt><dd><a href="mailto:savitsharma19@gmail.com">savitsharma19@gmail.com</a></dd></div>
      <div><dt>X (Twitter)</dt><dd><a href="https://x.com/_sav_it_" target="_blank" rel="noopener noreferrer">@_sav_it_</a></dd></div>
      <div><dt>Phone · Languages</dt><dd>+1 438-855-8644 · EN / HI / FR</dd></div>
    </dl>
  `,

  education: `
    <div class="pf-section-header">
      <span class="pf-kicker">AIRFIELD DOSSIER · CYED</span>
      <h2>Education</h2>
    </div>
    <article class="ed-entry">
      <div class="ed-entry-head">
        <div>
          <h3>Bachelor of Engineering (BEng), Aerospace Engineering</h3>
          <div class="ed-org">Concordia University, Montreal, QC · Co-op Specialization: Aerodynamics &amp; Propulsion</div>
        </div>
        <time class="ed-time">Jan 2023 – May 2027 (Expected)</time>
      </div>
    </article>
  `,

  experience: `
    <div class="pf-section-header">
      <span class="pf-kicker">AIRFIELD DOSSIER · CYEX</span>
      <h2>Work Experience</h2>
    </div>
    <article class="ed-entry">
      <div class="ed-entry-head">
        <div>
          <h3>A220 Reliability, Maintainability &amp; Safety (RM&amp;S) Intern</h3>
          <div class="ed-org">Airbus Canada · Mirabel, QC</div>
        </div>
        <time class="ed-time">May – Aug 2025 &amp; Jan – May 2026</time>
      </div>
      <ul class="ed-list">
        <li>Performed <strong>Maintenance Error Analysis (MEA)</strong> on <strong>ATA 27 (Flight Controls)</strong>, <strong>ATA 28 (Fuel)</strong>, and <strong>ATA 29 (Hydraulic Power)</strong> and supported <strong>Transport Canada Continuing Airworthiness</strong> and system survivability workflows.</li>
        <li>Designed, built, and deployed the <strong>A220 RM&amp;S DCPIA Form</strong> in <strong>Google AppSheet</strong>, replacing a legacy Excel VBA tool as the primary engineering entry point for impact-analysis workflows.</li>
        <li>Reverse-engineered and audited large-scale safety databases to identify and resolve critical data inconsistencies affecting system reliability and safety models.</li>
      </ul>
    </article>
    <article class="ed-entry">
      <div class="ed-entry-head">
        <div>
          <h3>A220 Aircraft Data Management Intern</h3>
          <div class="ed-org">Airbus Canada · Mirabel, QC</div>
        </div>
        <time class="ed-time">Sep – Dec 2024</time>
      </div>
      <ul class="ed-list">
        <li>Built the inaugural <strong>Health Monitoring Unit (HMU) Data Dictionary</strong>, mapping sensor-to-parameter correlations across <strong>4,000+ ATA 21 (Environmental Control/Thermal)</strong> and <strong>ATA 36 (Pneumatic/Bleed Air)</strong> signals (<strong>ARINC 429/664</strong>).</li>
        <li>Analyzed System Specifications, Schematics, Wiring Diagrams, and <strong>Fault Isolation Manuals (FIM)</strong> to trace bleed-air/thermal interfaces and authored a <strong>22-page</strong> technical workflow manual standardizing team onboarding.</li>
      </ul>
    </article>
  `,

  projects: `
    <div class="pf-section-header">
      <span class="pf-kicker">AIRFIELD DOSSIER · CYPR</span>
      <h2>Engineering Projects</h2>
    </div>
    <article class="ed-entry ed-entry-featured">
      <div class="ed-badge-line">FEATURED CAPSTONE · AERO 490 · TEAM 4</div>
      <div class="ed-entry-head">
        <div>
          <h3>Autonomous Wildfire Detection &amp; Monitoring UAS (AERO 490 Capstone)</h3>
          <div class="ed-org">Aerodynamics, Propulsion, Safety &amp; Edge-AI — Team 4, Concordia University</div>
        </div>
        <time class="ed-time">Sep 2026 – Present</time>
      </div>
      <ul class="ed-list">
        <li><strong>Sizing, Propulsion &amp; Funding:</strong> Co-engineered a <strong>2.9 kg PAHT-CF quadrotor</strong> backed by <strong>a few thousand dollars in sponsorship</strong> (Stanex/Vortex), delivering <strong>89.2 N thrust (&gt;3.1:1 T/W)</strong>, <strong>17.5 m/s cruise</strong>, and <strong>31.7 min mission endurance</strong> (<strong>36.5 min hover</strong> vs. 25 min spec).</li>
        <li><strong>CFD &amp; Structural/Modal FEA:</strong> Ran <strong>1.6M-element Ansys Fluent</strong> cruise CFD (<strong>17.5 m/s, 20&deg; pitch</strong>) and <strong>MSC Apex/Nastran FEA (SOL 103/111)</strong>, validating <strong>&ge;5.3&times; arm safety factor</strong>, <strong>&le;1.50 mm tip deflection</strong> (2.0 mm limit), and <strong>&le;13.9 m/s&sup2; vibration</strong> (30 m/s&sup2; limit).</li>
        <li><strong>MBSE &amp; ARP4761 Safety:</strong> Built an end-to-end validated <strong>Eclipse Capella</strong> model using the <strong>Capella Requirements Management plugin</strong>, alongside <strong>ARP4761/MIL-STD-882E AFHA/SFHA/PSSA</strong> analyses (<strong>64 hazards</strong>) eliminating Catastrophic single-point failures (<strong>&lt;50 ms override</strong>).</li>
        <li><strong>Thermal/RGB Edge-AI &amp; Geolocation:</strong> Developed a <strong>FLIR Lepton 3.5 LWIR + YOLO11n-seg</strong> (<strong>2.85M params, 3,829 frames</strong>) wildfire pipeline achieving <strong>72.2% Mask / 75.0% Box mAP@50</strong>, <strong>100% LWIR accuracy (16.8 ms)</strong>, and <strong>&le;5 m geolocation error</strong>.</li>
      </ul>
      ${CAPSTONE_BENCHMARK_CHARTS}
    </article>
    <article class="ed-entry">
      <div class="ed-entry-head">
        <div><h3>STARSAILOR — Space Concordia Rocketry Division</h3><div class="ed-org">Flight Performance &amp; Propulsion Team Member · Montreal, QC</div></div>
        <time class="ed-time">Feb 2023 – Dec 2025</time>
      </div>
      <ul class="ed-list">
        <li>Contributed to Space Concordia's <strong>13 m liquid rocket</strong> powered by the <strong>35–40 kN LOX/Jet-A Stewart engine</strong> (<strong>1 MN&middot;s</strong> student impulse record; <strong>Mach 5+, 100 km K&aacute;rm&aacute;n-line</strong> target) for Canada's first space launch in 25+ years (Aug 2025).</li>
        <li>Modeled full-scale trajectories, compressible aerodynamics, aerodynamic heating, and spin-rate stability (<strong>0.1&deg;–0.5&deg; fin cant; 0.9–4.7 Hz roll rates</strong>) using <strong>Ansys Fluent, OpenFOAM, RASAero, and ASTOS</strong>.</li>
        <li>Built <strong>MATLAB/Python</strong> models for static-fire test-rig load-cell calibration, DAQ, and thrust-misalignment analysis on the <strong>35–40 kN engine</strong>, alongside coupled thermal-structural <strong>CATIA/ANSYS FEA</strong> of fluid-circuit and airframe hardware.</li>
      </ul>
    </article>
    <article class="ed-entry">
      <div class="ed-entry-head">
        <div><h3>McGill AeroHacks 2026 — GPS-Denied Reconnaissance UAV</h3><div class="ed-org">Winner: Best Use of MongoDB (Team of 3)</div></div>
        <time class="ed-time">Mar 2026</time>
      </div>
      <ul class="ed-list">
        <li>Built a <strong>3-phase GPS-denied mine-detection UAV prototype</strong> (<strong>500 &times; 500 m grid, 12,000+ 10 Hz telemetry rows, 75 hazards</strong>) combining <strong>INS dead reckoning</strong>, <strong>5 m KDTree clustering</strong>, <strong>LLM vision verification</strong>, and <strong>3D A* pathfinding</strong> (<strong>15 m blast exclusion</strong>).</li>
      </ul>
    </article>
  `,

  skills: `
    <div class="pf-section-header">
      <span class="pf-kicker">AIRFIELD DOSSIER · CYSK</span>
      <h2>Technical Skills</h2>
    </div>
    <div class="ed-matrix">
      <div class="ed-matrix-row">
        <div class="ed-matrix-cat">Aerodynamics &amp; Propulsion</div>
        <div class="ed-tag-list"><span>Cycle Analysis</span><span>CFD (Ansys Fluent, OpenFOAM)</span><span>RASAero</span><span>ASTOS</span><span>Heat Transfer</span><span>Fluid Circuits</span></div>
      </div>
      <div class="ed-matrix-row">
        <div class="ed-matrix-cat">CAD &amp; FEA</div>
        <div class="ed-tag-list"><span>CATIA V5</span><span>SolidWorks</span><span>ANSYS (Structural, Thermal, Modal)</span><span>Abaqus</span><span>MSC Apex/Nastran</span><span>AutoCAD</span><span>GD&amp;T</span></div>
      </div>
      <div class="ed-matrix-row">
        <div class="ed-matrix-cat">Safety &amp; Systems</div>
        <div class="ed-tag-list"><span>ARP4761 (MEA, FMEA, AFHA/SFHA, PSSA, CAFTA)</span><span>Continuing Airworthiness</span><span>Capella MBSE</span><span>DAQ</span><span>PX4</span></div>
      </div>
      <div class="ed-matrix-row">
        <div class="ed-matrix-cat">Code &amp; Languages</div>
        <div class="ed-tag-list"><span>Python</span><span>MATLAB/Simulink</span><span>C/C++</span><span>SQL</span><span>AppSheet</span><span>Linux</span><span>Git</span><span>English / Hindi (Fluent)</span><span>French (Working)</span></div>
      </div>
    </div>
  `
};
