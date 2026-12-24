/**
 * Savit Sharma — Verified Aerospace Engineering Portfolio Content
 * Fully aligned word-for-word with the latest Aerospace Engineering Co-op Resume (May 2027):
 *  1. `buildStandardPortfolioHTML()` — Swiss Editorial Asymmetric 2-Column Executive Portfolio
 *  2. `portfolioContent` — Section-level Dossiers rendered inside the in-flight 3D simulator arrival modal
 */

const CAPSTONE_BENCHMARK_CHARTS = `
  <div class="ed-kpi-row">
    <div class="ed-kpi">
      <div class="ed-kpi-val">89.2<span class="ed-kpi-unit">N</span></div>
      <div class="ed-kpi-lbl">&gt;3.1:1 T/W · 2.9 kg PAHT-CF</div>
    </div>
    <div class="ed-kpi">
      <div class="ed-kpi-val">31.7<span class="ed-kpi-unit">min</span></div>
      <div class="ed-kpi-lbl">Mission · 36.5 min Hover</div>
    </div>
    <div class="ed-kpi">
      <div class="ed-kpi-val">&ge;5.3<span class="ed-kpi-unit ed-kpi-unit-tight">&times;</span></div>
      <div class="ed-kpi-lbl">Arm SF · Nastran SOL 103/111</div>
    </div>
    <div class="ed-kpi">
      <div class="ed-kpi-val">75.0<span class="ed-kpi-unit ed-kpi-unit-tight">%</span></div>
      <div class="ed-kpi-lbl">Box · 72.2% Mask mAP@50</div>
    </div>
    <div class="ed-kpi">
      <div class="ed-kpi-val">16.8<span class="ed-kpi-unit">ms</span></div>
      <div class="ed-kpi-lbl">100% LWIR · &le;5 m Geoloc.</div>
    </div>
  </div>

  <div class="ed-charts-grid">
    <!-- FIGURE 1: Editorial Publication Benchmark Plate — FLIR Lepton 3.5 LWIR + YOLO11n-seg -->
    <figure class="ed-figure ed-figure-zoomable" role="button" tabindex="0" title="Click to magnify figure">
      <figcaption class="ed-fig-cap">
        <span class="ed-fig-num">FIG. 01</span>
        <span class="ed-fig-title">FLIR Lepton 3.5 LWIR &amp; YOLO11n-seg Detection Benchmarks</span>
        <span class="ed-fig-zoom-cue" aria-hidden="true">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6"/><path d="M8 11h6"/></svg>
          <span>Magnify</span>
        </span>
      </figcaption>
      <svg viewBox="0 0 540 286" class="ed-svg-chart" role="img" aria-label="FLIR Lepton 3.5 LWIR and YOLO11n-seg wildfire detection accuracy and latency benchmarks">
        <defs>
          <linearGradient id="pub-bar-primary" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#0ea5e9" stop-opacity="0.85"/>
            <stop offset="100%" stop-color="#38bdf8" stop-opacity="1"/>
          </linearGradient>
          <linearGradient id="pub-bar-slate" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#64748b" stop-opacity="0.75"/>
            <stop offset="100%" stop-color="#cbd5e1" stop-opacity="0.95"/>
          </linearGradient>
        </defs>

        <!-- Clean Editorial Plot Surface -->
        <rect x="0" y="0" width="540" height="286" fill="#070b12"/>

        <!-- Section Header -->
        <text x="20" y="24" fill="#94a3b8" font-size="10.5" font-weight="500" font-family="Inter, sans-serif">Detection Accuracy Across 3,829 Evaluation Frames</text>
        <text x="520" y="24" fill="#64748b" font-size="9.5" text-anchor="end" font-family="JetBrains Mono, monospace">0 – 100%</text>
        <line x1="20" y1="33" x2="520" y2="33" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>

        <!-- Calibrated Vertical Hairline Grid (Plot x=166..454 => span 288px = 100%) -->
        <g stroke="rgba(255,255,255,0.055)" stroke-width="1">
          <line x1="166" y1="44" x2="166" y2="152"/>
          <line x1="238" y1="44" x2="238" y2="152" stroke-dasharray="2,4"/>
          <line x1="310" y1="44" x2="310" y2="152" stroke-dasharray="2,4"/>
          <line x1="382" y1="44" x2="382" y2="152" stroke-dasharray="2,4"/>
          <line x1="454" y1="44" x2="454" y2="152"/>
        </g>

        <!-- Row 1: LWIR Thermal Accuracy (100.0% => 288px) -->
        <g transform="translate(0, 56)">
          <text x="154" y="10" fill="#f1f5f9" font-size="11" font-weight="500" text-anchor="end" font-family="Inter, sans-serif">LWIR Thermal</text>
          <text x="154" y="22" fill="#64748b" font-size="9" text-anchor="end" font-family="Inter, sans-serif">FLIR Lepton 3.5</text>
          <rect x="166" y="7" width="288" height="7" rx="1.5" fill="rgba(255,255,255,0.06)"/>
          <rect x="166" y="7" width="288" height="7" rx="1.5" fill="url(#pub-bar-primary)"/>
          <circle cx="454" cy="10.5" r="3.2" fill="#f8fafc"/>
          <text x="520" y="14.5" fill="#f8fafc" font-size="13.5" font-weight="600" text-anchor="end" font-family="Instrument Sans, Inter, sans-serif">100.0%</text>
        </g>

        <!-- Row 2: YOLO11n-seg Box mAP@50 (75.0% => 216px) -->
        <g transform="translate(0, 92)">
          <text x="154" y="10" fill="#e2e8f0" font-size="11" font-weight="500" text-anchor="end" font-family="Inter, sans-serif">Box mAP@50</text>
          <text x="154" y="22" fill="#64748b" font-size="9" text-anchor="end" font-family="Inter, sans-serif">YOLO11n-seg</text>
          <rect x="166" y="7" width="288" height="7" rx="1.5" fill="rgba(255,255,255,0.06)"/>
          <rect x="166" y="7" width="216" height="7" rx="1.5" fill="url(#pub-bar-slate)"/>
          <circle cx="382" cy="10.5" r="3" fill="#e2e8f0"/>
          <text x="520" y="14.5" fill="#f1f5f9" font-size="13.5" font-weight="600" text-anchor="end" font-family="Instrument Sans, Inter, sans-serif">75.0%</text>
        </g>

        <!-- Row 3: YOLO11n-seg Mask mAP@50 (72.2% => 207.9px) -->
        <g transform="translate(0, 128)">
          <text x="154" y="10" fill="#e2e8f0" font-size="11" font-weight="500" text-anchor="end" font-family="Inter, sans-serif">Mask mAP@50</text>
          <text x="154" y="22" fill="#64748b" font-size="9" text-anchor="end" font-family="Inter, sans-serif">Instance segmentation</text>
          <rect x="166" y="7" width="288" height="7" rx="1.5" fill="rgba(255,255,255,0.06)"/>
          <rect x="166" y="7" width="208" height="7" rx="1.5" fill="url(#pub-bar-slate)" opacity="0.82"/>
          <circle cx="374" cy="10.5" r="3" fill="#cbd5e1"/>
          <text x="520" y="14.5" fill="#f1f5f9" font-size="13.5" font-weight="600" text-anchor="end" font-family="Instrument Sans, Inter, sans-serif">72.2%</text>
        </g>

        <!-- X-Axis Ticks -->
        <g fill="#64748b" font-size="9" font-family="JetBrains Mono, monospace" text-anchor="middle">
          <text x="166" y="166">0%</text>
          <text x="238" y="166">25%</text>
          <text x="310" y="166">50%</text>
          <text x="382" y="166">75%</text>
          <text x="454" y="166">100%</text>
        </g>

        <!-- Hairline Divider -> Measured Edge-AI Telemetry Strip -->
        <line x1="20" y1="184" x2="520" y2="184" stroke="rgba(255,255,255,0.10)" stroke-width="1"/>

        <g transform="translate(20, 200)">
          <!-- Col 1: Inference Latency -->
          <text x="0" y="11" fill="#64748b" font-size="9.5" font-weight="500" font-family="Inter, sans-serif">LWIR Inference Latency</text>
          <text x="0" y="34" fill="#f8fafc" font-size="21" font-weight="600" font-family="Instrument Sans, Inter, sans-serif">16.8 <tspan fill="#94a3b8" font-size="12" font-weight="500">ms</tspan></text>
          <text x="0" y="50" fill="#64748b" font-size="9" font-family="Inter, sans-serif">~59.5 FPS onboard throughput</text>

          <line x1="168" y1="2" x2="168" y2="54" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>

          <!-- Col 2: Model Size -->
          <text x="184" y="11" fill="#64748b" font-size="9.5" font-weight="500" font-family="Inter, sans-serif">Model Footprint</text>
          <text x="184" y="34" fill="#f8fafc" font-size="21" font-weight="600" font-family="Instrument Sans, Inter, sans-serif">2.85 <tspan fill="#94a3b8" font-size="12" font-weight="500">M</tspan></text>
          <text x="184" y="50" fill="#64748b" font-size="9" font-family="Inter, sans-serif">Parameters · dual-spectrum</text>

          <line x1="336" y1="2" x2="336" y2="54" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>

          <!-- Col 3: Geolocation Accuracy -->
          <text x="352" y="11" fill="#64748b" font-size="9.5" font-weight="500" font-family="Inter, sans-serif">Target Geolocation</text>
          <text x="352" y="34" fill="#38bdf8" font-size="21" font-weight="600" font-family="Instrument Sans, Inter, sans-serif">&le; 5.0 <tspan fill="#94a3b8" font-size="12" font-weight="500">m</tspan></text>
          <text x="352" y="50" fill="#64748b" font-size="9" font-family="Inter, sans-serif">Fused LWIR + RGB projection</text>
        </g>

        <!-- Clean Pipeline Footnote -->
        <line x1="20" y1="264" x2="520" y2="264" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
        <text x="20" y="278" fill="#64748b" font-size="9" font-family="JetBrains Mono, monospace">PIPELINE:  LWIR + RGB Capture  &#8594;  YOLO11n-seg  &#8594;  Mask Centroid Geolocation</text>
      </svg>
    </figure>

    <!-- FIGURE 2: Editorial Publication Plate — 1.6M-Element Fluent Cruise CFD & Nastran FEA (SOL 103/111) -->
    <figure class="ed-figure ed-figure-zoomable" role="button" tabindex="0" title="Click to magnify figure">
      <figcaption class="ed-fig-cap">
        <span class="ed-fig-num">FIG. 02</span>
        <span class="ed-fig-title">Ansys Fluent 1.6M CFD &amp; MSC Nastran FEA (SOL 103/111)</span>
        <span class="ed-fig-zoom-cue" aria-hidden="true">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6"/><path d="M8 11h6"/></svg>
          <span>Magnify</span>
        </span>
      </figcaption>
      <svg viewBox="0 0 540 286" class="ed-svg-chart" role="img" aria-label="1.6M-Element Ansys Fluent aerodynamic drag polar and MSC Nastran structural and modal FEA summary">
        <defs>
          <linearGradient id="pub-cfd-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.20"/>
            <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.00"/>
          </linearGradient>
        </defs>

        <rect x="0" y="0" width="540" height="286" fill="#070b12"/>

        <!-- Top Scientific Plot: Cruise Aerodynamic Drag Profile (Ansys Fluent 1.6M-element) -->
        <text x="20" y="24" fill="#94a3b8" font-size="10.5" font-weight="500" font-family="Inter, sans-serif">Cruise Aerodynamic Profile · Ansys Fluent (1.6M-element Mesh)</text>
        <text x="520" y="24" fill="#64748b" font-size="9.5" text-anchor="end" font-family="JetBrains Mono, monospace">&theta; = 20&deg; pitch</text>
        <line x1="20" y1="33" x2="520" y2="33" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>

        <!-- Axes: x=54..506 (0..25 m/s => 18.08 px per m/s), y=46..148 -->
        <g stroke="rgba(255,255,255,0.06)" stroke-width="1">
          <line x1="54" y1="46" x2="506" y2="46"/>
          <line x1="54" y1="80" x2="506" y2="80" stroke-dasharray="2,4"/>
          <line x1="54" y1="114" x2="506" y2="114" stroke-dasharray="2,4"/>
        </g>
        <line x1="54" y1="44" x2="54" y2="148" stroke="rgba(255,255,255,0.18)" stroke-width="1"/>
        <line x1="54" y1="148" x2="506" y2="148" stroke="rgba(255,255,255,0.18)" stroke-width="1"/>

        <!-- Parasitic Drag Curve D ~ V^2 across 0..25 m/s -->
        <path d="M 54 148 Q 225 144, 370.4 97 T 506 48 L 506 148 Z" fill="url(#pub-cfd-fill)"/>
        <path d="M 54 148 Q 225 144, 370.4 97 T 506 48" fill="none" stroke="#38bdf8" stroke-width="1.8"/>

        <!-- Cruise Operating Point Callout (17.5 m/s -> x=370.4, y=97) -->
        <line x1="370.4" y1="46" x2="370.4" y2="148" stroke="rgba(56,189,248,0.42)" stroke-width="1" stroke-dasharray="3,3"/>
        <line x1="54" y1="97" x2="370.4" y2="97" stroke="rgba(255,255,255,0.12)" stroke-width="1" stroke-dasharray="2,3"/>
        <circle cx="370.4" cy="97" r="4.2" fill="#38bdf8" stroke="#070b12" stroke-width="1.6"/>
        <text x="360" y="64" fill="#f8fafc" font-size="11.5" font-weight="600" text-anchor="end" font-family="Instrument Sans, Inter, sans-serif">17.5 m/s Cruise Point</text>
        <text x="360" y="77" fill="#94a3b8" font-size="9.2" text-anchor="end" font-family="Inter, sans-serif">20&deg; nose-down attitude · RANS k-&omega; SST</text>

        <!-- Axis Labels -->
        <g fill="#64748b" font-size="8.8" font-family="JetBrains Mono, monospace">
          <text x="46" y="50" text-anchor="end">Drag</text>
          <text x="46" y="100" text-anchor="end">D(V)</text>
          <text x="46" y="150" text-anchor="end">0</text>
          <text x="54" y="162" text-anchor="middle">0</text>
          <text x="144" y="162" text-anchor="middle">5</text>
          <text x="235" y="162" text-anchor="middle">10</text>
          <text x="325" y="162" text-anchor="middle">15</text>
          <text x="370.4" y="162" text-anchor="middle" fill="#38bdf8">17.5</text>
          <text x="416" y="162" text-anchor="middle">20</text>
          <text x="502" y="162" text-anchor="middle">25 m/s</text>
        </g>

        <!-- Hairline Divider -> Structural & Modal FEA Specification Table (MSC Apex / Nastran) -->
        <line x1="20" y1="178" x2="520" y2="178" stroke="rgba(255,255,255,0.10)" stroke-width="1"/>
        <text x="20" y="195" fill="#94a3b8" font-size="10.2" font-weight="500" font-family="Inter, sans-serif">MSC Apex / Nastran Structural &amp; Modal FEA (PAHT-CF Airframe)</text>

        <g transform="translate(20, 206)">
          <!-- Col 1: Arm Safety Factor -->
          <text x="0" y="11" fill="#64748b" font-size="9.5" font-weight="500" font-family="Inter, sans-serif">Arm Safety Factor</text>
          <text x="0" y="34" fill="#f8fafc" font-size="21" font-weight="600" font-family="Instrument Sans, Inter, sans-serif">&ge; 5.3<tspan fill="#38bdf8" font-size="14" font-weight="500">&times;</tspan></text>
          <text x="0" y="49" fill="#64748b" font-size="9" font-family="Inter, sans-serif">Static ultimate load</text>

          <line x1="166" y1="2" x2="166" y2="53" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>

          <!-- Col 2: Tip Deflection -->
          <text x="182" y="11" fill="#64748b" font-size="9.5" font-weight="500" font-family="Inter, sans-serif">Max Tip Deflection</text>
          <text x="182" y="34" fill="#f8fafc" font-size="21" font-weight="600" font-family="Instrument Sans, Inter, sans-serif">&le; 1.50 <tspan fill="#94a3b8" font-size="12" font-weight="500">mm</tspan></text>
          <text x="182" y="49" fill="#64748b" font-size="9" font-family="Inter, sans-serif">22.3 N peak arm thrust</text>

          <line x1="348" y1="2" x2="348" y2="53" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>

          <!-- Col 3: Modal Vibration -->
          <text x="364" y="11" fill="#64748b" font-size="9.5" font-weight="500" font-family="Inter, sans-serif">Modal Vibration</text>
          <text x="364" y="34" fill="#f8fafc" font-size="21" font-weight="600" font-family="Instrument Sans, Inter, sans-serif">&le; 13.9 <tspan fill="#94a3b8" font-size="11.5" font-weight="500">m/s&sup2;</tspan></text>
          <text x="364" y="49" fill="#64748b" font-size="9" font-family="Inter, sans-serif">SOL 103 / SOL 111</text>
        </g>

        <line x1="20" y1="264" x2="520" y2="264" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
        <text x="20" y="278" fill="#64748b" font-size="9" font-family="JetBrains Mono, monospace">SOLVERS:  Ansys Fluent (1.6M elem)  ·  MSC Nastran SOL 103 / SOL 111</text>
      </svg>
    </figure>

    <!-- FIGURE 3: Editorial 3-Column Publication Plate — Endurance Curves, Propulsion & Capella MBSE / ARP4761 -->
    <figure class="ed-figure ed-figure-wide ed-figure-zoomable" role="button" tabindex="0" title="Click to magnify figure">
      <figcaption class="ed-fig-cap">
        <span class="ed-fig-num">FIG. 03</span>
        <span class="ed-fig-title">Flight Endurance Envelope, Propulsion Sizing &amp; Capella MBSE / ARP4761 Safety</span>
        <span class="ed-fig-zoom-cue" aria-hidden="true">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6"/><path d="M8 11h6"/></svg>
          <span>Magnify</span>
        </span>
      </figcaption>
      <svg viewBox="0 0 920 226" class="ed-svg-chart" role="img" aria-label="UAS flight endurance discharge curves, propulsion sizing summary, and Eclipse Capella MBSE and ARP4761 safety verification">
        <defs>
          <linearGradient id="pub-soc-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.18"/>
            <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.00"/>
          </linearGradient>
          <linearGradient id="pub-f3-bar" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#0ea5e9" stop-opacity="0.85"/>
            <stop offset="100%" stop-color="#38bdf8" stop-opacity="1"/>
          </linearGradient>
        </defs>

        <rect x="0" y="0" width="920" height="226" fill="#070b12"/>

        <!-- COLUMN 1: Battery State-of-Charge Discharge Curves (0..40 min) -->
        <g transform="translate(20, 16)">
          <text x="0" y="10" fill="#94a3b8" font-size="10.5" font-weight="500" font-family="Inter, sans-serif">Endurance Discharge Profile</text>
          <text x="274" y="10" fill="#64748b" font-size="9" text-anchor="end" font-family="JetBrains Mono, monospace">SoC vs. Time</text>
          <line x1="0" y1="19" x2="274" y2="19" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>

          <!-- Plot x=34..266 (span 232 => 5.8 px/min for 0..40 min), y=34..152 -->
          <g stroke="rgba(255,255,255,0.055)" stroke-width="1">
            <line x1="34" y1="34" x2="266" y2="34"/>
            <line x1="34" y1="93" x2="266" y2="93" stroke-dasharray="2,4"/>
            <line x1="34" y1="128" x2="266" y2="128" stroke-dasharray="2,4"/>
          </g>
          <line x1="34" y1="32" x2="34" y2="152" stroke="rgba(255,255,255,0.18)" stroke-width="1"/>
          <line x1="34" y1="152" x2="266" y2="152" stroke="rgba(255,255,255,0.18)" stroke-width="1"/>

          <!-- Hover curve: 36.5 min => x = 34 + 36.5*5.8 = 245.7 -->
          <path d="M 34 36 C 106 44, 178 76, 245.7 128" fill="none" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4,3"/>
          <!-- Mission curve: 31.7 min => x = 34 + 31.7*5.8 = 217.9 -->
          <path d="M 34 36 C 98 48, 160 84, 217.9 128 L 217.9 152 L 34 152 Z" fill="url(#pub-soc-fill)"/>
          <path d="M 34 36 C 98 48, 160 84, 217.9 128" fill="none" stroke="#38bdf8" stroke-width="1.9"/>

          <!-- Drop lines to time axis -->
          <line x1="217.9" y1="128" x2="217.9" y2="152" stroke="rgba(56,189,248,0.45)" stroke-width="1" stroke-dasharray="2,2"/>
          <line x1="245.7" y1="128" x2="245.7" y2="152" stroke="rgba(148,163,184,0.35)" stroke-width="1" stroke-dasharray="2,2"/>
          <circle cx="217.9" cy="128" r="3.6" fill="#38bdf8" stroke="#070b12" stroke-width="1.4"/>
          <circle cx="245.7" cy="128" r="3.4" fill="#cbd5e1" stroke="#070b12" stroke-width="1.4"/>

          <!-- Direct Tufte Legend Callouts (Zero Cartoon Boxes) -->
          <line x1="152" y1="45" x2="168" y2="45" stroke="#38bdf8" stroke-width="1.9"/>
          <text x="174" y="48.5" fill="#f1f5f9" font-size="10.2" font-weight="500" font-family="Instrument Sans, Inter, sans-serif">31.7 min <tspan fill="#94a3b8" font-size="9" font-weight="400">Mission</tspan></text>
          <line x1="152" y1="62" x2="168" y2="62" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4,2"/>
          <text x="174" y="65.5" fill="#cbd5e1" font-size="10.2" font-weight="500" font-family="Instrument Sans, Inter, sans-serif">36.5 min <tspan fill="#64748b" font-size="9" font-weight="400">Hover</tspan></text>

          <!-- Axes Ticks -->
          <g fill="#64748b" font-size="8.6" font-family="JetBrains Mono, monospace">
            <text x="28" y="38" text-anchor="end">100%</text>
            <text x="28" y="96" text-anchor="end">50%</text>
            <text x="28" y="131" text-anchor="end">20%</text>
            <text x="34" y="165" text-anchor="middle">0</text>
            <text x="92" y="165" text-anchor="middle">10</text>
            <text x="150" y="165" text-anchor="middle">20</text>
            <text x="208" y="165" text-anchor="middle">30</text>
            <text x="264" y="165" text-anchor="middle">40 min</text>
          </g>
          <text x="0" y="186" fill="#64748b" font-size="9" font-family="Inter, sans-serif">20% battery reserve retained at landing</text>
        </g>

        <!-- Vertical Column Rule 1 -->
        <line x1="316" y1="16" x2="316" y2="208" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>

        <!-- COLUMN 2: Propulsion & Mass Architecture -->
        <g transform="translate(338, 16)">
          <text x="0" y="10" fill="#94a3b8" font-size="10.5" font-weight="500" font-family="Inter, sans-serif">Propulsion &amp; Sizing</text>
          <text x="242" y="10" fill="#64748b" font-size="9" text-anchor="end" font-family="JetBrains Mono, monospace">PAHT-CF</text>
          <line x1="0" y1="19" x2="242" y2="19" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>

          <!-- Hero Display Ratio -->
          <text x="0" y="54" fill="#f8fafc" font-size="30" font-weight="600" letter-spacing="-0.02em" font-family="Instrument Sans, Inter, sans-serif">&gt;3.1<tspan fill="#38bdf8" font-size="22" font-weight="500">:1</tspan></text>
          <text x="0" y="70" fill="#94a3b8" font-size="10" font-family="Inter, sans-serif">Thrust-to-Weight Ratio (Static)</text>

          <!-- Minimalist Proportional Scale Bar (Weight 28.4 N vs Max Thrust 89.2 N) -->
          <rect x="0" y="83" width="242" height="6" rx="1.5" fill="rgba(255,255,255,0.06)"/>
          <rect x="0" y="83" width="242" height="6" rx="1.5" fill="url(#pub-f3-bar)"/>
          <rect x="0" y="83" width="77" height="6" rx="1.5" fill="#e2e8f0"/>
          <text x="0" y="100" fill="#cbd5e1" font-size="8.6" font-family="JetBrains Mono, monospace">Hover: 28.4 N</text>
          <text x="242" y="100" fill="#38bdf8" font-size="8.6" text-anchor="end" font-family="JetBrains Mono, monospace">Max: 89.2 N</text>

          <!-- Clean Spec Rows -->
          <line x1="0" y1="114" x2="242" y2="114" stroke="rgba(255,255,255,0.07)" stroke-width="1"/>
          <text x="0" y="131" fill="#94a3b8" font-size="10" font-family="Inter, sans-serif">Max Static Thrust</text>
          <text x="242" y="131" fill="#f8fafc" font-size="11.5" font-weight="600" text-anchor="end" font-family="Instrument Sans, Inter, sans-serif">89.2 N</text>

          <line x1="0" y1="140" x2="242" y2="140" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
          <text x="0" y="157" fill="#94a3b8" font-size="10" font-family="Inter, sans-serif">Takeoff Mass</text>
          <text x="242" y="157" fill="#f8fafc" font-size="11.5" font-weight="600" text-anchor="end" font-family="Instrument Sans, Inter, sans-serif">2.9 kg</text>

          <line x1="0" y1="166" x2="242" y2="166" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
          <text x="0" y="183" fill="#94a3b8" font-size="10" font-family="Inter, sans-serif">Cruise Velocity</text>
          <text x="242" y="183" fill="#f8fafc" font-size="11.5" font-weight="600" text-anchor="end" font-family="Instrument Sans, Inter, sans-serif">17.5 m/s</text>
        </g>

        <!-- Vertical Column Rule 2 -->
        <line x1="602" y1="16" x2="602" y2="208" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>

        <!-- COLUMN 3: Eclipse Capella MBSE & ARP4761 Safety Assurance -->
        <g transform="translate(624, 16)">
          <text x="0" y="10" fill="#94a3b8" font-size="10.5" font-weight="500" font-family="Inter, sans-serif">Capella MBSE &amp; ARP4761 Safety</text>
          <text x="276" y="10" fill="#64748b" font-size="9" text-anchor="end" font-family="JetBrains Mono, monospace">MIL-STD-882E</text>
          <line x1="0" y1="19" x2="276" y2="19" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>

          <!-- Restrained Architectural MBSE Traceability Diagram -->
          <text x="138" y="36" fill="#cbd5e1" font-size="9.2" font-weight="500" text-anchor="middle" font-family="Inter, sans-serif">Capella Requirements Management Plugin</text>
          <line x1="30" y1="44" x2="246" y2="44" stroke="rgba(56,189,248,0.45)" stroke-width="1"/>
          <g stroke="rgba(255,255,255,0.20)" stroke-width="1">
            <line x1="30" y1="44" x2="30" y2="54"/>
            <line x1="102" y1="44" x2="102" y2="54"/>
            <line x1="174" y1="44" x2="174" y2="54"/>
            <line x1="246" y1="44" x2="246" y2="54"/>
          </g>

          <!-- 4 Arcadia Layers (Crisp Hairline Nodes) -->
          <g transform="translate(0, 54)" text-anchor="middle">
            <rect x="0" y="0" width="60" height="32" rx="3" fill="rgba(255,255,255,0.025)" stroke="rgba(255,255,255,0.16)" stroke-width="0.9"/>
            <text x="30" y="14" fill="#f8fafc" font-size="10" font-weight="600" font-family="Instrument Sans, Inter, sans-serif">OA</text>
            <text x="30" y="25" fill="#64748b" font-size="7.5" font-family="Inter, sans-serif">Operational</text>
            <line x1="60" y1="16" x2="72" y2="16" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>

            <rect x="72" y="0" width="60" height="32" rx="3" fill="rgba(255,255,255,0.025)" stroke="rgba(255,255,255,0.16)" stroke-width="0.9"/>
            <text x="102" y="14" fill="#f8fafc" font-size="10" font-weight="600" font-family="Instrument Sans, Inter, sans-serif">SA</text>
            <text x="102" y="25" fill="#64748b" font-size="7.5" font-family="Inter, sans-serif">System</text>
            <line x1="132" y1="16" x2="144" y2="16" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>

            <rect x="144" y="0" width="60" height="32" rx="3" fill="rgba(255,255,255,0.025)" stroke="rgba(255,255,255,0.16)" stroke-width="0.9"/>
            <text x="174" y="14" fill="#f8fafc" font-size="10" font-weight="600" font-family="Instrument Sans, Inter, sans-serif">LA</text>
            <text x="174" y="25" fill="#64748b" font-size="7.5" font-family="Inter, sans-serif">Logical</text>
            <line x1="204" y1="16" x2="216" y2="16" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>

            <rect x="216" y="0" width="60" height="32" rx="3" fill="rgba(56,189,248,0.07)" stroke="rgba(56,189,248,0.42)" stroke-width="0.9"/>
            <text x="246" y="14" fill="#38bdf8" font-size="10" font-weight="600" font-family="Instrument Sans, Inter, sans-serif">PA</text>
            <text x="246" y="25" fill="#94a3b8" font-size="7.5" font-family="Inter, sans-serif">Physical</text>
          </g>

          <!-- Clean 2x2 Editorial Safety Metrics -->
          <line x1="0" y1="102" x2="276" y2="102" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
          <g transform="translate(0, 118)">
            <text x="0" y="11" fill="#f8fafc" font-size="17" font-weight="600" font-family="Instrument Sans, Inter, sans-serif">64</text>
            <text x="0" y="24" fill="#94a3b8" font-size="9" font-family="Inter, sans-serif">Hazards (AFHA/SFHA/PSSA)</text>

            <text x="148" y="11" fill="#f8fafc" font-size="17" font-weight="600" font-family="Instrument Sans, Inter, sans-serif">0</text>
            <text x="148" y="24" fill="#94a3b8" font-size="9" font-family="Inter, sans-serif">Catastrophic SPFs</text>

            <line x1="0" y1="36" x2="276" y2="36" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>

            <text x="0" y="56" fill="#38bdf8" font-size="16" font-weight="600" font-family="Instrument Sans, Inter, sans-serif">&lt; 50 <tspan fill="#94a3b8" font-size="10.5" font-weight="500">ms</tspan></text>
            <text x="0" y="69" fill="#94a3b8" font-size="9" font-family="Inter, sans-serif">Hardware safety override</text>

            <text x="148" y="56" fill="#f8fafc" font-size="13.5" font-weight="600" font-family="Instrument Sans, Inter, sans-serif">End-to-End</text>
            <text x="148" y="69" fill="#94a3b8" font-size="9" font-family="Inter, sans-serif">Validated Capella model</text>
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
