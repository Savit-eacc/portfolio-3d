/**
 * Savit Sharma — Verified Aerospace Engineering Portfolio Content
 * Exports:
 *  1. `buildStandardPortfolioHTML()` — Swiss Editorial Asymmetric 2-Column Executive Portfolio
 *     (refined typographic scale, generous vertical rhythm, zero card-ception clutter, Tufte-style SVG benchmarks)
 *  2. `portfolioContent` — Section-level Dossiers rendered inside the in-flight 3D simulator arrival modal
 *
 * Strict content invariants:
 *  - Aerodynamics, Gas Turbine Installation & 3-D CFD focus
 *  - STARSAILOR: ONLY point 2 (MATLAB/Python load-cell calibration, sensor DAQ, multi-axis thrust misalignment)
 *  - CAPSTONE Wildfire Detection & Monitoring UAS (AERO 490): verified benchmarks & 3 publication-grade SVG charts; zero invented role titles
 */

const CAPSTONE_BENCHMARK_CHARTS = `
  <div class="ed-kpi-row">
    <div class="ed-kpi">
      <div class="ed-kpi-val">0.80 <small>ms</small></div>
      <div class="ed-kpi-lbl">ONNX / TensorRT Latency</div>
    </div>
    <div class="ed-kpi">
      <div class="ed-kpi-val">72.82<small>%</small></div>
      <div class="ed-kpi-lbl">Mask mAP@50 (Model Soup)</div>
    </div>
    <div class="ed-kpi">
      <div class="ed-kpi-val">94.1<small>%</small></div>
      <div class="ed-kpi-lbl">Guidance Precision</div>
    </div>
    <div class="ed-kpi">
      <div class="ed-kpi-val">3.20<small>:1</small></div>
      <div class="ed-kpi-lbl">Static Thrust-to-Weight</div>
    </div>
    <div class="ed-kpi">
      <div class="ed-kpi-val">36–38 <small>min</small></div>
      <div class="ed-kpi-lbl">Endurance (+48% Margin)</div>
    </div>
  </div>

  <div class="ed-charts-grid">
    <!-- FIGURE 1: Edge Inference Latency (Tufte / Aerospace Technical Publication Style) -->
    <figure class="ed-figure ed-figure-zoomable" tabindex="0" title="Click to magnify figure">
      <figcaption class="ed-fig-cap">
        <span class="ed-fig-num">FIG. 01</span>
        <span class="ed-fig-title">Edge AI Inference Latency on Jetson Orin Nano (Lower is Better)</span>
        <span class="ed-fig-zoom-cue" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6"/><path d="M8 11h6"/></svg>
          <span>Magnify</span>
        </span>
      </figcaption>
      <svg viewBox="0 0 460 184" class="ed-svg-chart" role="img" aria-label="Edge AI Inference Latency Benchmark">
        <line x1="146" y1="26" x2="146" y2="148" stroke="#334155" stroke-width="1"/>
        <line x1="216" y1="26" x2="216" y2="148" stroke="#1e293b" stroke-dasharray="2,3"/>
        <line x1="286" y1="26" x2="286" y2="148" stroke="#1e293b" stroke-dasharray="2,3"/>
        <line x1="356" y1="26" x2="356" y2="148" stroke="#1e293b" stroke-dasharray="2,3"/>
        <!-- 100 ms Spec Requirement -->
        <line x1="396" y1="22" x2="396" y2="152" stroke="#f59e0b" stroke-width="1.2" stroke-dasharray="4,3"/>
        <text x="392" y="16" fill="#f59e0b" font-size="8.5" text-anchor="end" font-family="JetBrains Mono, monospace">100 ms SPEC LIMIT</text>

        <!-- YOLO11n-seg Soup (Selected Architecture) -->
        <text x="136" y="47" fill="#f8fafc" font-size="11" font-weight="600" text-anchor="end">YOLO11n-seg Soup</text>
        <text x="136" y="60" fill="#64748b" font-size="8.5" text-anchor="end" font-family="JetBrains Mono, monospace">2.85M params · 5W</text>
        <rect x="146" y="36" width="9" height="20" rx="2" fill="#38bdf8"/>
        <text x="163" y="50" fill="#38bdf8" font-size="10.5" font-weight="700" font-family="JetBrains Mono, monospace">0.80 ms (130× faster · &gt;120 FPS)</text>

        <!-- FastSAM-s -->
        <text x="136" y="92" fill="#94a3b8" font-size="10.5" text-anchor="end">FastSAM-s</text>
        <text x="136" y="105" fill="#64748b" font-size="8.5" text-anchor="end" font-family="JetBrains Mono, monospace">Memory throttled</text>
        <rect x="146" y="81" width="171" height="20" rx="2" fill="#475569"/>
        <text x="325" y="95" fill="#cbd5e1" font-size="10" font-family="JetBrains Mono, monospace">68.5 ms</text>

        <!-- SAM 2.1 Tiny -->
        <text x="136" y="136" fill="#94a3b8" font-size="10.5" text-anchor="end">SAM 2.1 Tiny</text>
        <text x="136" y="149" fill="#64748b" font-size="8.5" text-anchor="end" font-family="JetBrains Mono, monospace">~40M params</text>
        <rect x="146" y="125" width="260" height="20" rx="2" fill="#334155"/>
        <text x="414" y="139" fill="#94a3b8" font-size="10" font-family="JetBrains Mono, monospace">104.0 ms</text>

        <text x="146" y="168" fill="#64748b" font-size="8.5" text-anchor="middle" font-family="JetBrains Mono, monospace">0 ms</text>
        <text x="216" y="168" fill="#64748b" font-size="8.5" text-anchor="middle" font-family="JetBrains Mono, monospace">28 ms</text>
        <text x="286" y="168" fill="#64748b" font-size="8.5" text-anchor="middle" font-family="JetBrains Mono, monospace">56 ms</text>
        <text x="356" y="168" fill="#64748b" font-size="8.5" text-anchor="middle" font-family="JetBrains Mono, monospace">84 ms</text>
        <text x="424" y="168" fill="#64748b" font-size="8.5" text-anchor="end" font-family="JetBrains Mono, monospace">110 ms</text>
      </svg>
    </figure>

    <!-- FIGURE 2: Multi-Scenario Detection & Lock Rates -->
    <figure class="ed-figure ed-figure-zoomable" tabindex="0" title="Click to magnify figure">
      <figcaption class="ed-fig-cap">
        <span class="ed-fig-num">FIG. 02</span>
        <span class="ed-fig-title">Perception Accuracy Across 3,695 Real-World Frames (%)</span>
        <span class="ed-fig-zoom-cue" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6"/><path d="M8 11h6"/></svg>
          <span>Magnify</span>
        </span>
      </figcaption>
      <svg viewBox="0 0 460 184" class="ed-svg-chart" role="img" aria-label="Wildfire Vision Benchmark Scores">
        <line x1="158" y1="18" x2="158" y2="154" stroke="#334155" stroke-width="1"/>
        <line x1="278" y1="18" x2="278" y2="154" stroke="#1e293b" stroke-dasharray="2,3"/>
        <line x1="398" y1="18" x2="398" y2="154" stroke="#1e293b" stroke-dasharray="2,3"/>

        <text x="148" y="34" fill="#e2e8f0" font-size="10.5" text-anchor="end">LWIR Thermal Lock</text>
        <rect x="158" y="23" width="229" height="14" rx="2" fill="#38bdf8"/>
        <text x="395" y="34" fill="#f8fafc" font-size="10" font-weight="600" font-family="JetBrains Mono, monospace">95.6%</text>

        <text x="148" y="63" fill="#e2e8f0" font-size="10.5" text-anchor="end">Guidance Precision</text>
        <rect x="158" y="52" width="226" height="14" rx="2" fill="#38bdf8" opacity="0.86"/>
        <text x="392" y="63" fill="#f8fafc" font-size="10" font-weight="600" font-family="JetBrains Mono, monospace">94.1%</text>

        <text x="148" y="92" fill="#cbd5e1" font-size="10.5" text-anchor="end">Lake Glare-Reject Lock</text>
        <rect x="158" y="81" width="215" height="14" rx="2" fill="#64748b"/>
        <text x="381" y="92" fill="#cbd5e1" font-size="10" font-family="JetBrains Mono, monospace">89.4%</text>

        <text x="148" y="121" fill="#cbd5e1" font-size="10.5" text-anchor="end">Mask mAP@50 (Soup)</text>
        <rect x="158" y="110" width="175" height="14" rx="2" fill="#10b981"/>
        <text x="341" y="121" fill="#34d399" font-size="10" font-weight="600" font-family="JetBrains Mono, monospace">72.82%</text>

        <text x="148" y="149" fill="#94a3b8" font-size="10.5" text-anchor="end">Patrol Mode F1 Score</text>
        <rect x="158" y="138" width="162" height="14" rx="2" fill="#475569"/>
        <text x="328" y="149" fill="#94a3b8" font-size="10" font-family="JetBrains Mono, monospace">67.4%</text>

        <text x="158" y="172" fill="#64748b" font-size="8.5" text-anchor="middle" font-family="JetBrains Mono, monospace">0%</text>
        <text x="278" y="172" fill="#64748b" font-size="8.5" text-anchor="middle" font-family="JetBrains Mono, monospace">50%</text>
        <text x="398" y="172" fill="#64748b" font-size="8.5" text-anchor="middle" font-family="JetBrains Mono, monospace">100%</text>
      </svg>
    </figure>

    <!-- FIGURE 3: Propulsion & Mission Margins vs Spec -->
    <figure class="ed-figure ed-figure-wide ed-figure-zoomable" tabindex="0" title="Click to magnify figure">
      <figcaption class="ed-fig-cap">
        <span class="ed-fig-num">FIG. 03</span>
        <span class="ed-fig-title">UAS Propulsion Sizing &amp; Airworthiness Compliance Margin vs. Baseline Spec</span>
        <span class="ed-fig-zoom-cue" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6"/><path d="M8 11h6"/></svg>
          <span>Magnify</span>
        </span>
      </figcaption>
      <svg viewBox="0 0 720 112" class="ed-svg-chart" role="img" aria-label="UAS Propulsion and Mission Sizing Margins">
        <g transform="translate(8, 10)">
          <text x="0" y="12" fill="#64748b" font-size="9" font-family="JetBrains Mono, monospace">ENDURANCE (TO 20% SoC)</text>
          <rect x="0" y="22" width="210" height="8" rx="1.5" fill="#1e293b"/>
          <rect x="0" y="22" width="131" height="8" rx="1.5" fill="#475569"/>
          <text x="137" y="29" fill="#94a3b8" font-size="8.5" font-family="JetBrains Mono, monospace">REQ 25 MIN</text>
          <rect x="0" y="38" width="210" height="14" rx="2" fill="#1e293b"/>
          <rect x="0" y="38" width="194" height="14" rx="2" fill="#38bdf8"/>
          <text x="8" y="48.5" fill="#04070c" font-size="9.5" font-weight="700" font-family="JetBrains Mono, monospace">36–38 MIN (+48%)</text>
          <text x="0" y="72" fill="#94a3b8" font-size="9">6S2P Li-ion · 222 Wh · 2.84 kg AUW</text>
        </g>

        <g transform="translate(254, 10)">
          <text x="0" y="12" fill="#64748b" font-size="9" font-family="JetBrains Mono, monospace">STATIC THRUST / WEIGHT</text>
          <rect x="0" y="22" width="210" height="8" rx="1.5" fill="#1e293b"/>
          <rect x="0" y="22" width="118" height="8" rx="1.5" fill="#475569"/>
          <text x="124" y="29" fill="#94a3b8" font-size="8.5" font-family="JetBrains Mono, monospace">REQ 2.0:1</text>
          <rect x="0" y="38" width="210" height="14" rx="2" fill="#1e293b"/>
          <rect x="0" y="38" width="190" height="14" rx="2" fill="#10b981"/>
          <text x="8" y="48.5" fill="#04070c" font-size="9.5" font-weight="700" font-family="JetBrains Mono, monospace">3.20 : 1 (+60%)</text>
          <text x="0" y="72" fill="#94a3b8" font-size="9">89.2 N Thrust · 4× MN4006 + P15×5</text>
        </g>

        <g transform="translate(500, 10)">
          <text x="0" y="12" fill="#64748b" font-size="9" font-family="JetBrains Mono, monospace">CERTIFICATION &amp; STANDOFF</text>
          <line x1="0" y1="26" x2="205" y2="26" stroke="#1e293b" stroke-width="1"/>
          <text x="0" y="41" fill="#e2e8f0" font-size="10" font-family="JetBrains Mono, monospace">GEOLOCATION ERR   &le; 5.0 m</text>
          <text x="0" y="58" fill="#e2e8f0" font-size="10" font-family="JetBrains Mono, monospace">THERMAL STANDOFF   30 m</text>
          <text x="0" y="75" fill="#94a3b8" font-size="9">ARP4761 · MIL-STD-882E · FS &ge; 1.50</text>
        </g>
      </svg>
    </figure>
  </div>
`;

/**
 * Executive Swiss-Grid Standard Portfolio HTML (zero duplicated headers, zero nested card clutter,
 * intentional 2-column asymmetric editorial hierarchy with crisp optical measure!)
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
          Aerospace Engineering student specializing in <strong>Aerodynamics &amp; Propulsion</strong>, with core technical focus in gas turbine installation aerodynamics, 1-D thermodynamic cycle modeling, and 3-D Computational Fluid Dynamics (CFD).
        </p>
        <p class="ed-prose">
          Hands-on technical background evaluating engine inlet and exhaust aerodynamics, total pressure recovery, circumferential and radial flow distortion (DC<sub>60</sub>), backpressure, and propulsion installation effects on engine operability and surge margin.
        </p>
        <p class="ed-prose">
          Industry and flight-test experience spanning <strong>Airbus Canada</strong>, <strong>Concordia AERO 490 Capstone</strong>, and <strong>Space Concordia</strong> across static engine test rig operations, load-cell calibration, sensor DAQ, bleed-air &amp; thermal fluid circuits (ATA 21/36), edge-AI wildfire UAS integration, and Transport Canada certification compliance.
        </p>

        <dl class="ed-facts">
          <div><dt>Location</dt><dd>Montreal, QC, Canada</dd></div>
          <div><dt>Email</dt><dd><a href="mailto:savitsharma19@gmail.com">savitsharma19@gmail.com</a></dd></div>
          <div><dt>Phone</dt><dd>+1 438-855-8644</dd></div>
          <div><dt>Credentials</dt><dd>Bilingual (EN / FR) · CGP Eligible</dd></div>
        </dl>
      </div>
    </section>

    <!-- 02 / WORK EXPERIENCE -->
    <section class="ed-section" id="sec-experience">
      <div class="ed-rail">
        <span class="ed-index">02</span>
        <h2 class="ed-rail-title">Experience</h2>
      </div>
      <div class="ed-body">
        <article class="ed-entry">
          <div class="ed-entry-head">
            <div>
              <h3>A220 Reliability, Maintainability &amp; Safety (RM&amp;S) Intern</h3>
              <div class="ed-org">Airbus Canada · Mirabel, QC</div>
            </div>
            <time class="ed-time">May 2025 – May 2026 (2 Terms)</time>
          </div>
          <ul class="ed-list">
            <li>Supported development compliance and <strong>Transport Canada Continuing Airworthiness</strong> programs through physics- and reliability-informed aerodynamic, thermal, and fluid systems analyses across complex aircraft-engine interfaces.</li>
            <li>Executed comprehensive <strong>Failure Modes and Effects Analyses (FMEA)</strong> and System Safety Assessments (ASA/SSA, AFHA/SFHA, FDAL/IDAL, Zonal, Particular Risk, Common Mode) to evaluate system-level failure behaviors for propulsion-adjacent subsystems.</li>
            <li>Performed Maintenance Error Analysis per <strong>ARP4761</strong> and internal engineering standards; reverse-engineered and validated large-scale safety and operational databases to resolve data discrepancies affecting performance models.</li>
            <li>Designed, programmed, and deployed the <strong>A220 RM&amp;S DCPIA Form</strong> in Google AppSheet, automating impact-analysis workflows across propulsion, airframe, and systems engineering groups.</li>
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
            <li>Architected the foundational <strong>Health Monitoring Unit (HMU) Data Dictionary</strong>, establishing sensor-to-parameter correlations for 4,000+ signals across <strong>ATA 21 (Environmental Control / Thermal Systems)</strong> and <strong>ATA 36 (Pneumatic / Engine Bleed Air Fluid Circuits)</strong>.</li>
            <li>Reviewed System Specifications, Schematics, Electrical Wiring Diagrams, and Fault Isolation Manuals to map bleed-air extraction, pressure regulation, and engine-airframe interface behavior.</li>
            <li>Collaborated daily in a bilingual French/English multidisciplinary aerospace environment to streamline data validation pipelines for propulsion and aircraft systems health monitoring.</li>
          </ul>
        </article>
      </div>
    </section>

    <!-- 03 / SELECTED PROJECTS & UAS BENCHMARKS -->
    <section class="ed-section" id="sec-projects">
      <div class="ed-rail">
        <span class="ed-index">03</span>
        <h2 class="ed-rail-title">Projects &amp; Research</h2>
      </div>
      <div class="ed-body">
        <article class="ed-entry ed-entry-featured">
          <div class="ed-badge-line">FEATURED CAPSTONE · AERO 490</div>
          <div class="ed-entry-head">
            <div>
              <h3>Autonomous Wildfire Detection &amp; Monitoring UAS</h3>
              <div class="ed-org">Wide-X PAHT-CF Quadrotor · Dual-Band Optical + Radiometric LWIR Thermal · Edge AI</div>
            </div>
            <time class="ed-time">2026 – 2027</time>
          </div>
          <p class="ed-prose">
            Senior aerospace capstone platform engineered to detect smoldering sub-canopy wildfire hotspots within the critical 30-minute initial-attack window. Integrates a custom <strong>2.84 kg AUW</strong> carbon-reinforced Wide-X quadrotor (610 mm wheelbase, 4&times; T-Motor MN4006 KV380 + 15&times;5 carbon propellers) with a <strong>FLIR Lepton 3.5</strong> radiometric LWIR sensor, 4K optical camera, and a quantized <strong>YOLO11n-seg Model Soup</strong> stack coupled to closed-loop True Proportional Navigation (TPN) guidance with a deterministic <strong>30 m thermal standoff</strong>.
          </p>
          <ul class="ed-list">
            <li><strong>Aerodynamics, Propulsion &amp; Systems Sizing:</strong> Sized propulsion to <strong>89.2 N static thrust (3.20:1 T/W)</strong> and <strong>36–38 min analytical endurance</strong> (vs. 25 min requirement) under Transport Canada CAR Part IX, SAE ARP4754B / ARP4761, MIL-STD-882E, and ASTM F3298 (FS &ge; 1.50).</li>
            <li><strong>Edge Vision Model Soup &amp; Validation:</strong> Merged Tri-Track domain checkpoints (Generalist, Nadir Canopy, Heavy Smoke) via weight-space averaging for <strong>72.82% Mask mAP@50</strong>, <strong>94.1% guidance precision</strong>, and <strong>0.80 ms</strong> ONNX/TensorRT inference latency across 3,695 real-world test frames (39,991 detections).</li>
          </ul>
          ${CAPSTONE_BENCHMARK_CHARTS}
        </article>

        <article class="ed-entry">
          <div class="ed-entry-head">
            <div>
              <h3>Gas Turbine Aerodynamic Integration &amp; 3-D CFD Modeling</h3>
              <div class="ed-org">Concordia University · Ansys Fluent, OpenFOAM, Python, MATLAB</div>
            </div>
            <time class="ed-time">2025 – 2026</time>
          </div>
          <ul class="ed-list">
            <li>Executed <strong>1-D thermodynamic cycle modeling</strong> and <strong>3-D CFD simulations</strong> of gas turbine inlet diffusers, nacelle cowls, and exhaust nozzles to evaluate total pressure recovery, swirl, and backpressure across angle-of-attack and cruise envelopes.</li>
            <li>Quantified inlet total pressure distortion (<strong>DC<sub>60</sub></strong>) impact on compressor face flow stability and surge margin degradation; prepared technical installation compliance summaries.</li>
            <li>Built automated 1-D gas turbine performance and installation loss solvers in Python and MATLAB, benchmarked against published propulsion test datasets.</li>
          </ul>
        </article>

        <article class="ed-entry">
          <div class="ed-entry-head">
            <div>
              <h3>STARSAILOR — Flight Performance &amp; Propulsion Team Member</h3>
              <div class="ed-org">Space Concordia Rocketry Division · Montreal, QC</div>
            </div>
            <time class="ed-time">Feb 2023 – Dec 2025</time>
          </div>
          <ul class="ed-list">
            <li>Independently engineered physics-based analytical models in <strong>MATLAB and Python</strong> for load-cell calibration, sensor DAQ, and multi-axis thrust misalignment during static-fire test bench operations, validating aerodynamic and propulsion performance.</li>
          </ul>
        </article>

        <article class="ed-entry">
          <div class="ed-entry-head">
            <div>
              <h3>Compressible Gas Dynamics &amp; Propulsion Solvers</h3>
              <div class="ed-org">Fortran &amp; Python Numerical Engineering</div>
            </div>
            <time class="ed-time">2024 – 2026</time>
          </div>
          <ul class="ed-list">
            <li>Developed numerical aerodynamics and compressible gas dynamics codes in <strong>Fortran and Python</strong> simulating 1-D normal and oblique shock waves, Fanno/Rayleigh flows with friction and heat addition, and choked/over-expanded nozzle exit regimes.</li>
          </ul>
        </article>

        <article class="ed-entry">
          <div class="ed-entry-head">
            <div>
              <h3>McGill AeroHacks 2026 — Best Use of MongoDB</h3>
              <div class="ed-org">Team of Three · Autonomous Underground Mine-Detection Drone</div>
            </div>
            <time class="ed-time">Mar 2026</time>
          </div>
          <ul class="ed-list">
            <li>Award-winning functional autonomous underground mine-detection drone prototype combining inertial navigation guidance with real-time vision inference.</li>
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
              <h3>BEng in Aerospace Engineering — Aerodynamics &amp; Propulsion (Co-op)</h3>
              <div class="ed-org">Concordia University · Gina Cody School of Engineering, Montreal, QC</div>
            </div>
            <time class="ed-time">Jan 2023 – Apr 2027</time>
          </div>
          <p class="ed-prose">Option A Specialization: Aerodynamics &amp; Propulsion. Selected core technical coursework:</p>
          <div class="ed-tag-list">
            <span>Gas Turbine &amp; Rocket Propulsion</span>
            <span>Compressible Gas Dynamics</span>
            <span>Computational Fluid Dynamics (CFD)</span>
            <span>Thermodynamics &amp; Heat Transfer</span>
            <span>Aircraft Design &amp; Sizing</span>
            <span>Aerospace Structures &amp; FEA</span>
            <span>Control Systems</span>
          </div>
        </article>
      </div>
    </section>

    <!-- 05 / TECHNICAL COMPETENCIES -->
    <section class="ed-section ed-section-last" id="sec-skills">
      <div class="ed-rail">
        <span class="ed-index">05</span>
        <h2 class="ed-rail-title">Capabilities</h2>
      </div>
      <div class="ed-body">
        <div class="ed-matrix">
          <div class="ed-matrix-row">
            <div class="ed-matrix-cat">Installation Aerodynamics &amp; Propulsion</div>
            <div class="ed-tag-list">
              <span>Gas Turbine Integration</span><span>Inlet &amp; Exhaust Aero</span><span>1-D Cycle Modeling</span>
              <span>3-D CFD (Ansys Fluent · OpenFOAM)</span><span>Total Pressure Recovery</span><span>Inlet Distortion (DC60)</span>
              <span>Surge Margin &amp; Operability</span><span>Nozzle Backpressure</span><span>Boundary Layer Ingestion</span><span>Compressible Flow</span>
            </div>
          </div>
          <div class="ed-matrix-row">
            <div class="ed-matrix-cat">Experimental Testing &amp; DAQ</div>
            <div class="ed-tag-list">
              <span>Static Engine Test Rigs</span><span>Pressure Rakes &amp; Transducers</span><span>Thermocouple Arrays</span>
              <span>Load-Cell Calibration</span><span>Thrust Misalignment Modeling</span><span>High-Frequency DAQ</span>
              <span>Test-to-CFD Correlation</span><span>Radiometric LWIR Calibration</span>
            </div>
          </div>
          <div class="ed-matrix-row">
            <div class="ed-matrix-cat">Airworthiness &amp; Safety</div>
            <div class="ed-tag-list">
              <span>Transport Canada / FAA Compliance</span><span>CAR Part IX</span><span>SAE ARP4754B &amp; ARP4761</span>
              <span>MIL-STD-882E</span><span>ASTM F3298</span><span>FMEA · ASA / SSA · AFHA / SFHA</span>
              <span>ATA 21 &amp; ATA 36 Fluid Circuits</span><span>Capella MBSE</span>
            </div>
          </div>
          <div class="ed-matrix-row">
            <div class="ed-matrix-cat">Computation &amp; CAD / CAE</div>
            <div class="ed-tag-list">
              <span>Python (NumPy · SciPy · PyTorch · TensorRT)</span><span>MATLAB / Simulink</span><span>Fortran</span>
              <span>C / C++</span><span>Linux / Git</span><span>ArduPilot / Gazebo SITL</span>
              <span>CATIA V5</span><span>SolidWorks</span><span>ANSYS Mechanical FEA</span>
            </div>
          </div>
          <div class="ed-matrix-row">
            <div class="ed-matrix-cat">Languages &amp; Clearance</div>
            <div class="ed-tag-list">
              <span>English (Fluent · Technical Documentation)</span>
              <span>French (Working Proficiency · Quebec Aerospace)</span>
              <span>Controlled Goods Program (CGP) Eligible</span>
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
      <p class="pf-subtitle">Aerospace Engineering · Gas Turbine Installation Aerodynamics, 3-D CFD &amp; Autonomous UAS</p>
    </div>
    <p class="ed-lead">Aerospace Engineering student specializing in <strong>Aerodynamics &amp; Propulsion</strong> with core expertise in gas turbine aerodynamic integration, 1-D thermodynamic cycle modeling, and 3-D Computational Fluid Dynamics (CFD).</p>
    <p class="ed-prose">Proven background evaluating engine inlet and exhaust aerodynamics, total pressure recovery, circumferential and radial flow distortion (DC<sub>60</sub>), backpressure, and propulsion installation effects on engine operability and surge margin.</p>
    <p class="ed-prose">Industry and flight-test experience across <strong>Airbus Canada</strong>, <strong>Concordia AERO 490 Capstone</strong>, and <strong>Space Concordia</strong> spanning static engine test rigs, sensor calibration, DAQ, fluid circuits (ATA 21/36), edge-AI wildfire UAS integration, and Transport Canada compliance.</p>
    <dl class="ed-facts">
      <div><dt>Location</dt><dd>Montreal, QC, Canada</dd></div>
      <div><dt>Email</dt><dd><a href="mailto:savitsharma19@gmail.com">savitsharma19@gmail.com</a></dd></div>
      <div><dt>Phone</dt><dd>+1 438-855-8644</dd></div>
      <div><dt>Credentials</dt><dd>Bilingual (EN / FR) · CGP Eligible</dd></div>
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
          <h3>BEng in Aerospace Engineering — Aerodynamics &amp; Propulsion (Co-op)</h3>
          <div class="ed-org">Concordia University · Gina Cody School of Engineering, Montreal, QC</div>
        </div>
        <time class="ed-time">Jan 2023 – Apr 2027</time>
      </div>
      <p class="ed-prose">Option A — Aerodynamics &amp; Propulsion Specialization.</p>
      <div class="ed-tag-list">
        <span>Gas Turbine &amp; Rocket Propulsion</span><span>Compressible Gas Dynamics</span>
        <span>Computational Fluid Dynamics (CFD)</span><span>Thermodynamics &amp; Heat Transfer</span>
        <span>Aircraft Design &amp; Sizing</span><span>Aerospace Structures &amp; FEA</span><span>Control Systems</span>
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
        <time class="ed-time">May 2025 – May 2026</time>
      </div>
      <ul class="ed-list">
        <li>Supported development compliance and <strong>Transport Canada Continuing Airworthiness</strong> programs through physics- and reliability-informed aerodynamic, thermal, and fluid systems analyses across aircraft-engine interfaces.</li>
        <li>Executed <strong>FMEA</strong> and System Safety Assessments (ASA/SSA, AFHA/SFHA, FDAL/IDAL, Zonal, Particular Risk, Common Mode) for propulsion-adjacent subsystems.</li>
        <li>Performed Maintenance Error Analysis per <strong>ARP4761</strong>; validated large-scale safety databases to resolve discrepancies affecting performance models.</li>
        <li>Designed and deployed the <strong>A220 RM&amp;S DCPIA Form</strong> in Google AppSheet to automate cross-functional engineering impact analysis.</li>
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
        <li>Architected the foundational <strong>Health Monitoring Unit (HMU) Data Dictionary</strong> mapping 4,000+ signals across <strong>ATA 21 (Thermal / ECS)</strong> and <strong>ATA 36 (Pneumatic / Engine Bleed Air Fluid Circuits)</strong>.</li>
        <li>Reviewed System Specifications, Schematics, Wiring Diagrams, and Fault Isolation Manuals to map bleed-air extraction and engine-airframe interfaces.</li>
        <li>Collaborated in a bilingual French/English aerospace environment to streamline propulsion health monitoring data validation.</li>
      </ul>
    </article>
  `,

  projects: `
    <div class="pf-section-header">
      <span class="pf-kicker">AIRFIELD DOSSIER · CYPR</span>
      <h2>Projects &amp; Wildfire UAS Benchmarks</h2>
    </div>
    <article class="ed-entry ed-entry-featured">
      <div class="ed-badge-line">FEATURED CAPSTONE · AERO 490</div>
      <div class="ed-entry-head">
        <div>
          <h3>Autonomous Wildfire Detection &amp; Monitoring UAS</h3>
          <div class="ed-org">Wide-X PAHT-CF Quadrotor · Dual-Band Optical + LWIR Thermal · Edge AI</div>
        </div>
        <time class="ed-time">2026 – 2027</time>
      </div>
      <p class="ed-prose">Custom <strong>2.84 kg AUW</strong> carbon-reinforced Wide-X quadrotor (4&times; T-Motor MN4006 KV380 + 15&times;5 carbon propellers) with a <strong>FLIR Lepton 3.5</strong> radiometric LWIR sensor, 4K optical camera, and quantized <strong>YOLO11n-seg Model Soup</strong> coupled to TPN guidance with a deterministic <strong>30 m thermal standoff</strong>.</p>
      <ul class="ed-list">
        <li><strong>Propulsion &amp; Sizing:</strong> 89.2 N static thrust (<strong>3.20:1 T/W</strong>) and <strong>36–38 min endurance</strong> under CAR Part IX, ARP4754B / ARP4761, MIL-STD-882E, and ASTM F3298 (FS &ge; 1.50).</li>
        <li><strong>Edge Vision Validation:</strong> <strong>72.82% Mask mAP@50</strong>, <strong>94.1% guidance precision</strong>, and <strong>0.80 ms</strong> TensorRT latency across 3,695 real-world test frames.</li>
      </ul>
      ${CAPSTONE_BENCHMARK_CHARTS}
    </article>
    <article class="ed-entry">
      <div class="ed-entry-head">
        <div><h3>Gas Turbine Aerodynamic Integration &amp; CFD Modeling</h3><div class="ed-org">Concordia University · Ansys Fluent, OpenFOAM, Python, MATLAB</div></div>
        <time class="ed-time">2025 – 2026</time>
      </div>
      <ul class="ed-list">
        <li>1-D thermodynamic cycle modeling &amp; 3-D CFD of engine inlet diffusers, nacelle cowls, and exhaust nozzles evaluating total pressure recovery, swirl, DC<sub>60</sub> distortion, and surge margin.</li>
      </ul>
    </article>
    <article class="ed-entry">
      <div class="ed-entry-head">
        <div><h3>STARSAILOR — Flight Performance &amp; Propulsion Team Member</h3><div class="ed-org">Space Concordia Rocketry Division</div></div>
        <time class="ed-time">Feb 2023 – Dec 2025</time>
      </div>
      <ul class="ed-list">
        <li>Independently engineered physics-based analytical models in <strong>MATLAB and Python</strong> for load-cell calibration, sensor DAQ, and multi-axis thrust misalignment during static-fire test bench operations, validating aerodynamic and propulsion performance.</li>
      </ul>
    </article>
    <article class="ed-entry">
      <div class="ed-entry-head">
        <div><h3>Compressible Gas Dynamics Solvers (Fortran &amp; Python)</h3><div class="ed-org">Computational Engineering</div></div>
        <time class="ed-time">2024 – 2026</time>
      </div>
      <ul class="ed-list">
        <li>Numerical solvers for 1-D normal/oblique shock waves, Fanno/Rayleigh flows, and nozzle exit regimes.</li>
      </ul>
    </article>
    <article class="ed-entry">
      <div class="ed-entry-head">
        <div><h3>McGill AeroHacks 2026 — Best Use of MongoDB</h3><div class="ed-org">Team of Three · Autonomous Underground Mine-Detection Drone</div></div>
        <time class="ed-time">Mar 2026</time>
      </div>
      <ul class="ed-list">
        <li>Award-winning underground mine-detection drone prototype combining inertial navigation with vision inference.</li>
      </ul>
    </article>
  `,

  skills: `
    <div class="pf-section-header">
      <span class="pf-kicker">AIRFIELD DOSSIER · CYSK</span>
      <h2>Technical Capabilities</h2>
    </div>
    <div class="ed-matrix">
      <div class="ed-matrix-row">
        <div class="ed-matrix-cat">Aerodynamics &amp; Propulsion</div>
        <div class="ed-tag-list"><span>Gas Turbine Integration</span><span>Inlet &amp; Exhaust Aero</span><span>1-D Cycle Modeling</span><span>Ansys Fluent · OpenFOAM</span><span>DC60 Distortion</span><span>Surge Margin</span></div>
      </div>
      <div class="ed-matrix-row">
        <div class="ed-matrix-cat">Testing &amp; DAQ</div>
        <div class="ed-tag-list"><span>Static Test Rigs</span><span>Pressure Rakes</span><span>Load-Cell Calibration</span><span>Thrust Misalignment</span><span>High-Frequency DAQ</span><span>LWIR Calibration</span></div>
      </div>
      <div class="ed-matrix-row">
        <div class="ed-matrix-cat">Airworthiness &amp; Safety</div>
        <div class="ed-tag-list"><span>Transport Canada / FAA</span><span>CAR Part IX</span><span>ARP4754B · ARP4761</span><span>MIL-STD-882E</span><span>FMEA · SSA</span><span>ATA 21 / 36</span></div>
      </div>
      <div class="ed-matrix-row">
        <div class="ed-matrix-cat">Computation &amp; CAD</div>
        <div class="ed-tag-list"><span>Python · PyTorch · TensorRT</span><span>MATLAB / Simulink</span><span>Fortran</span><span>C / C++</span><span>CATIA V5</span><span>SolidWorks</span><span>ANSYS FEA</span></div>
      </div>
      <div class="ed-matrix-row">
        <div class="ed-matrix-cat">Languages &amp; Clearance</div>
        <div class="ed-tag-list"><span>English (Fluent)</span><span>French (Working Proficiency)</span><span>CGP Eligible</span></div>
      </div>
    </div>
  `
};
