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
    <!-- FIGURE 1: Thermal/RGB Edge-AI Wildfire Perception & Latency Benchmarks -->
    <figure class="ed-figure ed-figure-zoomable" role="button" tabindex="0" title="Click to magnify figure">
      <figcaption class="ed-fig-cap">
        <span class="ed-fig-num">FIG. 01</span>
        <span class="ed-fig-title">FLIR Lepton 3.5 LWIR + YOLO11n-seg Wildfire Pipeline (2.85M Params, 3,829 Frames)</span>
        <span class="ed-fig-zoom-cue" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6"/><path d="M8 11h6"/></svg>
          <span>Magnify</span>
        </span>
      </figcaption>
      <svg viewBox="0 0 460 184" class="ed-svg-chart" role="img" aria-label="Thermal RGB Edge-AI Wildfire Detection Benchmarks">
        <line x1="158" y1="18" x2="158" y2="154" stroke="#334155" stroke-width="1"/>
        <line x1="278" y1="18" x2="278" y2="154" stroke="#1e293b" stroke-dasharray="2,3"/>
        <line x1="398" y1="18" x2="398" y2="154" stroke="#1e293b" stroke-dasharray="2,3"/>

        <text x="148" y="34" fill="#f8fafc" font-size="10.5" font-weight="600" text-anchor="end">LWIR Thermal Accuracy</text>
        <rect x="158" y="23" width="240" height="15" rx="2" fill="#38bdf8"/>
        <text x="404" y="34" fill="#38bdf8" font-size="10" font-weight="700" font-family="JetBrains Mono, monospace">100%</text>

        <text x="148" y="65" fill="#e2e8f0" font-size="10.5" text-anchor="end">YOLO11n Box mAP@50</text>
        <rect x="158" y="54" width="180" height="15" rx="2" fill="#10b981"/>
        <text x="346" y="65" fill="#34d399" font-size="10" font-weight="600" font-family="JetBrains Mono, monospace">75.0%</text>

        <text x="148" y="96" fill="#e2e8f0" font-size="10.5" text-anchor="end">YOLO11n Mask mAP@50</text>
        <rect x="158" y="85" width="173" height="15" rx="2" fill="#38bdf8" opacity="0.82"/>
        <text x="339" y="96" fill="#e0f2fe" font-size="10" font-weight="600" font-family="JetBrains Mono, monospace">72.2%</text>

        <text x="148" y="128" fill="#cbd5e1" font-size="10.5" text-anchor="end">LWIR Inference Time</text>
        <rect x="158" y="117" width="40" height="15" rx="2" fill="#f59e0b"/>
        <text x="206" y="128" fill="#fbbf24" font-size="10" font-weight="600" font-family="JetBrains Mono, monospace">16.8 ms (vs 100 ms limit)</text>

        <text x="158" y="170" fill="#64748b" font-size="8.5" text-anchor="middle" font-family="JetBrains Mono, monospace">0%</text>
        <text x="278" y="170" fill="#64748b" font-size="8.5" text-anchor="middle" font-family="JetBrains Mono, monospace">50%</text>
        <text x="398" y="170" fill="#64748b" font-size="8.5" text-anchor="middle" font-family="JetBrains Mono, monospace">100%</text>
      </svg>
    </figure>

    <!-- FIGURE 2: 1.6M-Element Ansys Fluent CFD & MSC Apex/Nastran Structural/Modal FEA Margins -->
    <figure class="ed-figure ed-figure-zoomable" role="button" tabindex="0" title="Click to magnify figure">
      <figcaption class="ed-fig-cap">
        <span class="ed-fig-num">FIG. 02</span>
        <span class="ed-fig-title">1.6M-Elem Ansys Fluent CFD &amp; MSC Nastran FEA (SOL 103/111) Validation</span>
        <span class="ed-fig-zoom-cue" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6"/><path d="M8 11h6"/></svg>
          <span>Magnify</span>
        </span>
      </figcaption>
      <svg viewBox="0 0 460 184" class="ed-svg-chart" role="img" aria-label="CFD and Structural Modal FEA Compliance Benchmarks">
        <line x1="158" y1="22" x2="158" y2="152" stroke="#334155" stroke-width="1"/>
        <line x1="390" y1="18" x2="390" y2="156" stroke="#f59e0b" stroke-width="1.2" stroke-dasharray="4,3"/>
        <text x="386" y="13" fill="#f59e0b" font-size="8.2" text-anchor="end" font-family="JetBrains Mono, monospace">DESIGN LIMIT / SPEC</text>

        <!-- Tip Deflection: <= 1.50 mm vs 2.00 mm limit (75% of limit) -->
        <text x="148" y="42" fill="#f8fafc" font-size="10.5" font-weight="600" text-anchor="end">Arm Tip Deflection</text>
        <text x="148" y="54" fill="#64748b" font-size="8.2" text-anchor="end" font-family="JetBrains Mono, monospace">2.0 mm limit</text>
        <rect x="158" y="32" width="174" height="18" rx="2" fill="#38bdf8"/>
        <text x="340" y="45" fill="#38bdf8" font-size="10" font-weight="700" font-family="JetBrains Mono, monospace">&le;1.50 mm</text>

        <!-- Vibration Response: <= 13.9 m/s^2 vs 30 m/s^2 limit (46.3% of limit) -->
        <text x="148" y="88" fill="#e2e8f0" font-size="10.5" font-weight="600" text-anchor="end">Modal Vibration</text>
        <text x="148" y="100" fill="#64748b" font-size="8.2" text-anchor="end" font-family="JetBrains Mono, monospace">30 m/s&sup2; limit</text>
        <rect x="158" y="78" width="107" height="18" rx="2" fill="#10b981"/>
        <text x="273" y="91" fill="#34d399" font-size="10" font-weight="700" font-family="JetBrains Mono, monospace">&le;13.9 m/s&sup2;</text>

        <!-- Arm Structural Safety Factor: >= 5.3x vs 1.5x spec -->
        <text x="148" y="134" fill="#e2e8f0" font-size="10.5" font-weight="600" text-anchor="end">Arm Safety Factor</text>
        <text x="148" y="146" fill="#64748b" font-size="8.2" text-anchor="end" font-family="JetBrains Mono, monospace">17.5 m/s, 20&deg; pitch</text>
        <rect x="158" y="124" width="232" height="18" rx="2" fill="#38bdf8" opacity="0.86"/>
        <text x="166" y="137" fill="#04070c" font-size="9.5" font-weight="700" font-family="JetBrains Mono, monospace">&ge;5.3&times; VALIDATED SAFETY FACTOR</text>

        <text x="158" y="170" fill="#64748b" font-size="8.5" text-anchor="middle" font-family="JetBrains Mono, monospace">0%</text>
        <text x="274" y="170" fill="#64748b" font-size="8.5" text-anchor="middle" font-family="JetBrains Mono, monospace">50% Limit</text>
        <text x="390" y="170" fill="#64748b" font-size="8.5" text-anchor="middle" font-family="JetBrains Mono, monospace">100% Limit</text>
      </svg>
    </figure>

    <!-- FIGURE 3: Propulsion Sizing, Endurance Margin & MBSE / ARP4761 Safety Compliance -->
    <figure class="ed-figure ed-figure-wide ed-figure-zoomable" role="button" tabindex="0" title="Click to magnify figure">
      <figcaption class="ed-fig-cap">
        <span class="ed-fig-num">FIG. 03</span>
        <span class="ed-fig-title">UAS Propulsion Sizing, Endurance Margin &amp; Capella MBSE / ARP4761 Safety Audit</span>
        <span class="ed-fig-zoom-cue" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6"/><path d="M8 11h6"/></svg>
          <span>Magnify</span>
        </span>
      </figcaption>
      <svg viewBox="0 0 720 116" class="ed-svg-chart" role="img" aria-label="UAS Propulsion Endurance and MBSE Safety Compliance">
        <g transform="translate(8, 10)">
          <text x="0" y="12" fill="#64748b" font-size="9" font-family="JetBrains Mono, monospace">ENDURANCE (VS 25 MIN SPEC)</text>
          <rect x="0" y="22" width="210" height="8" rx="1.5" fill="#1e293b"/>
          <rect x="0" y="22" width="131" height="8" rx="1.5" fill="#475569"/>
          <text x="137" y="29" fill="#94a3b8" font-size="8.5" font-family="JetBrains Mono, monospace">25 MIN SPEC</text>
          <rect x="0" y="38" width="210" height="14" rx="2" fill="#1e293b"/>
          <rect x="0" y="38" width="192" height="14" rx="2" fill="#38bdf8"/>
          <text x="8" y="48.5" fill="#04070c" font-size="9.5" font-weight="700" font-family="JetBrains Mono, monospace">31.7 MIN MISSION · 36.5 HOVER</text>
          <text x="0" y="72" fill="#94a3b8" font-size="9">2.9 kg PAHT-CF · 17.5 m/s Cruise · Industry Sponsored</text>
        </g>

        <g transform="translate(254, 10)">
          <text x="0" y="12" fill="#64748b" font-size="9" font-family="JetBrains Mono, monospace">PROPULSION THRUST / WEIGHT</text>
          <rect x="0" y="22" width="210" height="8" rx="1.5" fill="#1e293b"/>
          <rect x="0" y="22" width="118" height="8" rx="1.5" fill="#475569"/>
          <text x="124" y="29" fill="#94a3b8" font-size="8.5" font-family="JetBrains Mono, monospace">REQ 2.0:1</text>
          <rect x="0" y="38" width="210" height="14" rx="2" fill="#1e293b"/>
          <rect x="0" y="38" width="188" height="14" rx="2" fill="#10b981"/>
          <text x="8" y="48.5" fill="#04070c" font-size="9.5" font-weight="700" font-family="JetBrains Mono, monospace">&gt;3.1 : 1 T/W · 89.2 N THRUST</text>
          <text x="0" y="72" fill="#94a3b8" font-size="9">Stanex / Vortex Sponsored Quadrotor</text>
        </g>

        <g transform="translate(500, 10)">
          <text x="0" y="12" fill="#64748b" font-size="9" font-family="JetBrains Mono, monospace">MBSE &amp; ARP4761 SAFETY</text>
          <line x1="0" y1="24" x2="210" y2="24" stroke="#1e293b" stroke-width="1"/>
          <text x="0" y="39" fill="#e2e8f0" font-size="9.5" font-family="JetBrains Mono, monospace">CAPELLA  END-TO-END · REQS PLUGIN</text>
          <text x="0" y="56" fill="#e2e8f0" font-size="9.5" font-family="JetBrains Mono, monospace">SAFETY   64 HAZARDS · &lt;50 ms</text>
          <text x="0" y="73" fill="#94a3b8" font-size="9">Validated Model · 0 Catastrophic SPF · &le;5 m Geoloc.</text>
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
