export const portfolioContent = {
  about: `
    <div class="pf-section-header">
      <span class="pf-kicker">AEROSPACE PROFILE · CYAB HQ</span>
      <h2>Savit Sharma</h2>
      <p class="pf-subtitle">Aerospace Engineer · Gas Turbine Installation Aerodynamics, CFD &amp; Autonomous UAS</p>
    </div>

    <div class="pf-meta-grid">
      <div class="pf-meta-card"><span>LOCATION</span><strong>Montreal, QC, Canada</strong></div>
      <div class="pf-meta-card"><span>EMAIL</span><strong>savitsharma19@gmail.com</strong></div>
      <div class="pf-meta-card"><span>PHONE</span><strong>+1 438-855-8644</strong></div>
      <div class="pf-meta-card"><span>CLEARANCE &amp; LANG</span><strong>Bilingual (EN/FR) · CGP Eligible</strong></div>
    </div>

    <p>Aerospace Engineering student specializing in <strong>Aerodynamics &amp; Propulsion</strong> with core technical expertise in <strong>gas turbine aerodynamic integration</strong>, <strong>1-D thermodynamic cycle modeling</strong>, and <strong>3-D Computational Fluid Dynamics (CFD)</strong>.</p>
    <p>Proven background evaluating engine inlet and exhaust aerodynamics, total pressure recovery, circumferential and radial flow distortion (DC<sub>60</sub>), backpressure, and propulsion installation effects on engine operability and surge margin.</p>
    <p>Aerospace industry and flight-test experience across <strong>Airbus Canada</strong>, <strong>Concordia AERO 490 Capstone</strong>, and <strong>Space Concordia</strong> spanning static engine test rig operations, sensor calibration, data acquisition (DAQ), fluid circuits (ATA 21/36), edge-AI wildfire UAS integration, and Transport Canada certification and airworthiness compliance.</p>
  `,

  education: `
    <div class="pf-section-header">
      <span class="pf-kicker">ACADEMIC CREDENTIALS · CYED RIDGE</span>
      <h2>Education</h2>
    </div>

    <div class="pf-card">
      <div class="pf-card-top">
        <h3>Bachelor of Engineering (BEng) in Aerospace Engineering</h3>
        <span class="pf-date">Jan 2023 – Apr 2027 (Expected)</span>
      </div>
      <p class="pf-org">Concordia University · Gina Cody School of Engineering, Montreal, QC</p>
      <p><strong>Co-op Specialization:</strong> Option A — Aerodynamics &amp; Propulsion</p>
      <div class="pf-pill-row">
        <span class="pf-pill">Gas Turbine &amp; Rocket Propulsion</span>
        <span class="pf-pill">Aerodynamics &amp; Compressible Gas Dynamics</span>
        <span class="pf-pill">Computational Fluid Dynamics (CFD)</span>
        <span class="pf-pill">Thermodynamics &amp; Heat Transfer</span>
        <span class="pf-pill">Aircraft Design &amp; Sizing</span>
        <span class="pf-pill">Aerospace Structures &amp; FEA</span>
        <span class="pf-pill">Control Systems</span>
      </div>
    </div>
  `,

  experience: `
    <div class="pf-section-header">
      <span class="pf-kicker">INDUSTRY FLIGHT RECORD · CYEX MIRABEL</span>
      <h2>Work Experience</h2>
    </div>

    <div class="pf-card">
      <div class="pf-card-top">
        <h3>A220 Reliability, Maintainability &amp; Safety (RM&amp;S) Intern</h3>
        <span class="pf-date">May – Aug 2025 &amp; Jan – May 2026</span>
      </div>
      <p class="pf-org">Airbus Canada · Mirabel, QC</p>
      <ul>
        <li>Supported development compliance and <strong>Transport Canada Continuing Airworthiness</strong> programs through physics- and reliability-informed aerodynamic, thermal, and fluid systems analyses across complex aircraft-engine interfaces.</li>
        <li>Executed comprehensive <strong>Failure Modes and Effects Analyses (FMEA)</strong> and System Safety Assessments (<strong>ASA/SSA, AFHA/SFHA, FDAL/IDAL</strong>, Zonal, Particular Risk, Common Mode) to evaluate system-level failure behaviors and optimize design safety for propulsion-adjacent subsystems.</li>
        <li>Performed Maintenance Error Analysis per <strong>ARP4761</strong> and internal engineering standards; reverse-engineered and validated large-scale safety and operational databases to resolve critical data discrepancies affecting system safety and performance models.</li>
        <li>Designed, programmed, and deployed the <strong>"A220 RM&amp;S DCPIA Form"</strong> in Google AppSheet, automating impact-analysis workflows for cross-functional engineering teams across propulsion, airframe, and systems groups.</li>
      </ul>
    </div>

    <div class="pf-card">
      <div class="pf-card-top">
        <h3>A220 Aircraft Data Management Intern</h3>
        <span class="pf-date">Sep – Dec 2024</span>
      </div>
      <p class="pf-org">Airbus Canada · Mirabel, QC</p>
      <ul>
        <li>Architected foundational <strong>Health Monitoring Unit (HMU) Data Dictionary</strong>, establishing sensor-to-parameter correlations for 4,000+ signals across <strong>ATA 21 (Environmental Control / Thermal Systems)</strong> and <strong>ATA 36 (Pneumatic / Engine Bleed Air Fluid Circuits)</strong>.</li>
        <li>Systematically reviewed international technical documentation, System Specifications, Schematics, Electrical Wiring Diagrams, and Fault Isolation Manuals in English to map bleed air extraction, pressure regulation, and engine-airframe interface behavior.</li>
        <li>Collaborated daily in a bilingual French/English multidisciplinary aerospace environment to streamline data validation pipelines for propulsion and aircraft systems health monitoring.</li>
      </ul>
    </div>
  `,

  projects: `
    <div class="pf-section-header">
      <span class="pf-kicker">AERODYNAMICS, CFD &amp; AUTONOMOUS UAS · CYPR LAB</span>
      <h2>Featured Projects</h2>
    </div>

    <div class="pf-card pf-card-featured">
      <div class="pf-card-top">
        <h3>Autonomous Wildfire Detection &amp; Monitoring UAS (AERO 490 Capstone)</h3>
        <span class="pf-date">2026 – 2027 · Concordia MIAE</span>
      </div>
      <p class="pf-org">Wide-X PAHT-CF Quadrotor · Dual-Band Optical + Radiometric LWIR Thermal · Edge AI (Jetson Orin Nano &amp; Pixhawk 6C)</p>
      <p>Senior aerospace capstone platform engineered to detect smoldering sub-canopy wildfire hotspots within the critical 30-minute initial-attack window. Combines a custom <strong>2.84 kg AUW</strong> carbon-reinforced Wide-X quadrotor (610 mm wheelbase, 4&times; T-Motor MN4006 KV380 + 15&times;5 carbon propellers) with a <strong>FLIR Lepton 3.5</strong> radiometric LWIR core, 4K optical camera, and a quantized <strong>YOLO11n-seg Model Soup</strong> perception stack coupled to closed-loop True Proportional Navigation (TPN) guidance with a deterministic <strong>30 m thermal standoff</strong>.</p>
      <ul>
        <li><strong>Aerodynamics, Propulsion &amp; Systems Sizing:</strong> Sized propulsion to <strong>89.2 N static thrust (3.20:1 T/W)</strong> and <strong>36–38 min analytical endurance</strong> (vs. 25 min requirement) under Transport Canada CAR Part IX, SAE ARP4754B / ARP4761, MIL-STD-882E, and ASTM F3298 (FS &ge; 1.50).</li>
        <li><strong>Edge Vision Model Soup &amp; Validation:</strong> Merged Tri-Track domain checkpoints (Generalist, Nadir Canopy, Heavy Smoke) via weight-space averaging for <strong>72.82% Mask mAP@50</strong>, <strong>94.1% guidance precision</strong>, and <strong>0.80 ms</strong> ONNX/TensorRT inference latency across 3,695 real-world test frames (39,991 detections).</li>
      </ul>

      <div class="pf-kpi-strip">
        <div class="pf-kpi"><span>0.80 ms</span><small>Edge Inference (&gt;120 FPS)</small></div>
        <div class="pf-kpi"><span>72.82%</span><small>Mask mAP@50 Record</small></div>
        <div class="pf-kpi"><span>94.1%</span><small>Guidance Precision</small></div>
        <div class="pf-kpi"><span>3.20 : 1</span><small>Thrust-to-Weight Ratio</small></div>
        <div class="pf-kpi"><span>37 min</span><small>Endurance (+48% Margin)</small></div>
      </div>

      <div class="pf-charts-grid">
        <!-- CHART 1: Edge Silicon Latency Benchmark -->
        <div class="pf-chart-card">
          <div class="pf-chart-title">Edge AI Inference Latency Benchmark (Lower is Better)</div>
          <svg viewBox="0 0 420 190" class="pf-svg-chart" role="img" aria-label="Edge AI Inference Latency Comparison">
            <defs>
              <linearGradient id="barFast" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stop-color="#10b981"/>
                <stop offset="100%" stop-color="#38bdf8"/>
              </linearGradient>
              <linearGradient id="barMed" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stop-color="#f59e0b"/>
                <stop offset="100%" stop-color="#fb923c"/>
              </linearGradient>
              <linearGradient id="barSlow" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stop-color="#ef4444"/>
                <stop offset="100%" stop-color="#f43f5e"/>
              </linearGradient>
            </defs>
            <!-- Grid lines -->
            <line x1="138" y1="22" x2="138" y2="152" stroke="#334155" stroke-width="1"/>
            <line x1="205" y1="22" x2="205" y2="152" stroke="#1e293b" stroke-dasharray="3,3"/>
            <line x1="272" y1="22" x2="272" y2="152" stroke="#1e293b" stroke-dasharray="3,3"/>
            <line x1="339" y1="22" x2="339" y2="152" stroke="#1e293b" stroke-dasharray="3,3"/>
            <!-- 100 ms Requirement Line -->
            <line x1="378" y1="18" x2="378" y2="156" stroke="#facc15" stroke-width="1.5" stroke-dasharray="4,3"/>
            <text x="374" y="14" fill="#facc15" font-size="9" text-anchor="end" font-family="monospace">100 ms Spec Limit</text>

            <!-- YOLO11n-seg -->
            <text x="130" y="48" fill="#f8fafc" font-size="11" font-weight="600" text-anchor="end">YOLO11n-seg Soup</text>
            <text x="130" y="61" fill="#94a3b8" font-size="9" text-anchor="end">2.85M params · 5W</text>
            <rect x="138" y="36" width="12" height="22" rx="4" fill="url(#barFast)"/>
            <text x="158" y="51" fill="#34d399" font-size="11" font-weight="700" font-family="monospace">0.80 ms (130× faster · &gt;120 FPS)</text>

            <!-- FastSAM-s -->
            <text x="130" y="96" fill="#cbd5e1" font-size="11" text-anchor="end">FastSAM-s</text>
            <text x="130" y="109" fill="#94a3b8" font-size="9" text-anchor="end">Memory throttled</text>
            <rect x="138" y="84" width="164" height="22" rx="4" fill="url(#barMed)"/>
            <text x="310" y="99" fill="#fdba74" font-size="11" font-weight="600" font-family="monospace">68.5 ms</text>

            <!-- Meta SAM 2.1 Tiny -->
            <text x="130" y="142" fill="#cbd5e1" font-size="11" text-anchor="end">SAM 2.1 Tiny</text>
            <text x="130" y="154" fill="#94a3b8" font-size="9" text-anchor="end">~40M params</text>
            <rect x="138" y="130" width="249" height="22" rx="4" fill="url(#barSlow)"/>
            <text x="380" y="145" fill="#ffffff" font-size="10.5" font-weight="700" font-family="monospace" text-anchor="end">104.0 ms</text>

            <!-- X Axis labels -->
            <text x="138" y="172" fill="#64748b" font-size="9" text-anchor="middle">0 ms</text>
            <text x="205" y="172" fill="#64748b" font-size="9" text-anchor="middle">28 ms</text>
            <text x="272" y="172" fill="#64748b" font-size="9" text-anchor="middle">56 ms</text>
            <text x="339" y="172" fill="#64748b" font-size="9" text-anchor="middle">84 ms</text>
            <text x="404" y="172" fill="#64748b" font-size="9" text-anchor="end">110 ms</text>
          </svg>
        </div>

        <!-- CHART 2: Perception & Operational Lock Benchmarks -->
        <div class="pf-chart-card">
          <div class="pf-chart-title">Perception Accuracy &amp; Multi-Scenario Lock Rates (%)</div>
          <svg viewBox="0 0 440 190" class="pf-svg-chart" role="img" aria-label="Wildfire Vision Benchmark Scores">
            <defs>
              <linearGradient id="barBlue" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stop-color="#0284c7"/>
                <stop offset="100%" stop-color="#38bdf8"/>
              </linearGradient>
              <linearGradient id="barViolet" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stop-color="#7c3aed"/>
                <stop offset="100%" stop-color="#c084fc"/>
              </linearGradient>
              <linearGradient id="barOrange" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stop-color="#ea580c"/>
                <stop offset="100%" stop-color="#fb923c"/>
              </linearGradient>
            </defs>
            <line x1="152" y1="18" x2="152" y2="162" stroke="#334155" stroke-width="1"/>
            <line x1="264" y1="18" x2="264" y2="162" stroke="#1e293b" stroke-dasharray="3,3"/>
            <line x1="376" y1="18" x2="376" y2="162" stroke="#1e293b" stroke-dasharray="3,3"/>

            <!-- LWIR Thermal Lock 95.6% -->
            <text x="144" y="37" fill="#f8fafc" font-size="10.5" text-anchor="end">LWIR Thermal Lock</text>
            <rect x="152" y="24" width="214" height="17" rx="4" fill="url(#barOrange)"/>
            <text x="373" y="36" fill="#fdba74" font-size="10.5" font-weight="700" font-family="monospace">95.6%</text>

            <!-- Guidance Precision 94.1% -->
            <text x="144" y="69" fill="#f8fafc" font-size="10.5" text-anchor="end">Guidance Precision</text>
            <rect x="152" y="56" width="211" height="17" rx="4" fill="url(#barFast)"/>
            <text x="370" y="68" fill="#6ee7b7" font-size="10.5" font-weight="700" font-family="monospace">94.1%</text>

            <!-- Lakefront Glare Reject 89.4% -->
            <text x="144" y="101" fill="#f8fafc" font-size="10.5" text-anchor="end">Lake Glare-Reject Lock</text>
            <rect x="152" y="88" width="200" height="17" rx="4" fill="url(#barBlue)"/>
            <text x="359" y="100" fill="#7dd3fc" font-size="10.5" font-weight="700" font-family="monospace">89.4%</text>

            <!-- Mask mAP@50 72.82% -->
            <text x="144" y="133" fill="#f8fafc" font-size="10.5" text-anchor="end">Mask mAP@50 (Soup)</text>
            <rect x="152" y="120" width="163" height="17" rx="4" fill="url(#barViolet)"/>
            <line x1="309" y1="117" x2="309" y2="140" stroke="#facc15" stroke-width="1.5"/>
            <text x="322" y="132" fill="#d8b4fe" font-size="10.5" font-weight="700" font-family="monospace">72.82%</text>

            <!-- Balanced Patrol F1 67.4% -->
            <text x="144" y="160" fill="#cbd5e1" font-size="10.5" text-anchor="end">Patrol Mode F1 Score</text>
            <rect x="152" y="147" width="151" height="15" rx="4" fill="#38bdf8" opacity="0.72"/>
            <text x="310" y="159" fill="#bae6fd" font-size="10" font-weight="600" font-family="monospace">67.4%</text>

            <text x="152" y="179" fill="#64748b" font-size="9" text-anchor="middle">0%</text>
            <text x="264" y="179" fill="#64748b" font-size="9" text-anchor="middle">50%</text>
            <text x="376" y="179" fill="#64748b" font-size="9" text-anchor="middle">100%</text>
          </svg>
        </div>

        <!-- CHART 3: Propulsion & Flight Envelope Margin vs Engineering Spec -->
        <div class="pf-chart-card pf-chart-wide">
          <div class="pf-chart-title">UAS Propulsion &amp; Mission Sizing vs. Requirement Targets</div>
          <svg viewBox="0 0 680 135" class="pf-svg-chart" role="img" aria-label="UAS Propulsion and Mission Sizing Margins">
            <!-- Metric 1: Endurance -->
            <g transform="translate(12, 12)">
              <text x="0" y="14" fill="#94a3b8" font-size="10" font-family="monospace">ENDURANCE (TO 20% SoC)</text>
              <rect x="0" y="24" width="195" height="12" rx="4" fill="#1e293b"/>
              <rect x="0" y="24" width="122" height="12" rx="4" fill="#475569"/>
              <text x="128" y="34" fill="#94a3b8" font-size="9.5" font-family="monospace">Req: 25 min</text>
              <rect x="0" y="42" width="195" height="16" rx="4" fill="#1e293b"/>
              <rect x="0" y="42" width="181" height="16" rx="4" fill="url(#barFast)"/>
              <text x="8" y="54" fill="#0f172a" font-size="10" font-weight="700" font-family="monospace">36–38 min (+48%)</text>
              <text x="0" y="76" fill="#cbd5e1" font-size="9.5">6S2P Li-ion · 222 Wh · 2.84 kg AUW</text>
            </g>

            <!-- Metric 2: Thrust-to-Weight -->
            <g transform="translate(240, 12)">
              <text x="0" y="14" fill="#94a3b8" font-size="10" font-family="monospace">STATIC THRUST / WEIGHT</text>
              <rect x="0" y="24" width="195" height="12" rx="4" fill="#1e293b"/>
              <rect x="0" y="24" width="110" height="12" rx="4" fill="#475569"/>
              <text x="116" y="34" fill="#94a3b8" font-size="9.5" font-family="monospace">Req: 2.0:1</text>
              <rect x="0" y="42" width="195" height="16" rx="4" fill="#1e293b"/>
              <rect x="0" y="42" width="176" height="16" rx="4" fill="url(#barOrange)"/>
              <text x="8" y="54" fill="#0f172a" font-size="10" font-weight="700" font-family="monospace">3.20 : 1 (+60%)</text>
              <text x="0" y="76" fill="#cbd5e1" font-size="9.5">89.2 N Thrust · 4× MN4006 + P15×5</text>
            </g>

            <!-- Metric 3: Safety & Geolocation -->
            <g transform="translate(468, 12)">
              <text x="0" y="14" fill="#94a3b8" font-size="10" font-family="monospace">SAFETY &amp; GEOLOCATION</text>
              <rect x="0" y="24" width="198" height="22" rx="6" fill="rgba(56,189,248,0.14)" stroke="#38bdf8" stroke-width="1"/>
              <text x="10" y="39" fill="#e0f2fe" font-size="10" font-family="monospace">Geolocation Err: &le; 5.0 m</text>
              <rect x="0" y="54" width="198" height="22" rx="6" fill="rgba(251,146,60,0.14)" stroke="#fb923c" stroke-width="1"/>
              <text x="10" y="69" fill="#ffedd5" font-size="10" font-family="monospace">Standoff: 30 m · FS &ge; 1.50</text>
              <text x="0" y="94" fill="#cbd5e1" font-size="9.5">ARP4761 / MIL-STD-882E · 0 Cat-I SPF</text>
            </g>
          </svg>
        </div>
      </div>
    </div>

    <div class="pf-card">
      <div class="pf-card-top">
        <h3>Gas Turbine Aerodynamic Integration &amp; CFD Modeling</h3>
        <span class="pf-date">2025 – 2026</span>
      </div>
      <p class="pf-org">Concordia University · Montreal, QC</p>
      <ul>
        <li>Executed <strong>1-D thermodynamic cycle modeling</strong> and <strong>3-D CFD simulations</strong> (Ansys Fluent, OpenFOAM) of gas turbine engine inlet diffusers, nacelle cowls, and exhaust nozzles to evaluate total pressure recovery, swirl, and backpressure under diverse angle-of-attack and cruise conditions.</li>
        <li>Analyzed installation effects on <strong>engine operability</strong>, quantifying the impact of inlet total pressure distortion (DC<sub>60</sub>) on compressor face flow stability and surge margin degradation; formulated technical certification and compliance summaries.</li>
        <li>Scripted automated <strong>1-D gas turbine performance and installation loss calculation algorithms</strong> in Python and MATLAB, benchmarking numerical predictions against published propulsion test benchmarks.</li>
      </ul>
    </div>

    <div class="pf-card">
      <div class="pf-card-top">
        <h3>STARSAILOR — Flight Performance &amp; Propulsion Team Member</h3>
        <span class="pf-date">Feb 2023 – Dec 2025</span>
      </div>
      <p class="pf-org">Space Concordia Rocketry Division · Montreal, QC</p>
      <ul>
        <li>Independently engineered physics-based analytical models in <strong>MATLAB and Python</strong> for load-cell calibration, sensor DAQ, and multi-axis thrust misalignment during static-fire test bench operations, validating aerodynamic and propulsion performance.</li>
      </ul>
    </div>

    <div class="pf-card">
      <div class="pf-card-top">
        <h3>Propulsion &amp; Aerodynamic Code Development (Fortran &amp; Python)</h3>
        <span class="pf-date">2024 – 2026</span>
      </div>
      <p class="pf-org">Computational Engineering Projects</p>
      <ul>
        <li>Developed and maintained numerical aerodynamics and compressible gas dynamics routines in <strong>Fortran and Python</strong>, simulating 1-D normal/oblique shock waves, isentropic flow with friction (Fanno/Rayleigh flows), and nozzle exit flow regimes.</li>
      </ul>
    </div>

    <div class="pf-card">
      <div class="pf-card-top">
        <h3>McGill AeroHacks 2026 — Best Use of MongoDB</h3>
        <span class="pf-date">Mar 2026</span>
      </div>
      <p class="pf-org">Team of Three · Autonomous Underground Mine-Detection Drone</p>
      <ul>
        <li>Won award for underground mine detection drone functional prototype; developed novel navigation algorithm combining inertial guidance with LLM-based vision inference.</li>
      </ul>
    </div>
  `,

  skills: `
    <div class="pf-section-header">
      <span class="pf-kicker">ENGINEERING COMPETENCIES · CYSK HUB</span>
      <h2>Technical Skills Matrix</h2>
    </div>

    <div class="pf-skills-grid">
      <div class="pf-skill-group">
        <h3>Installation Aerodynamics &amp; Propulsion</h3>
        <p>Gas Turbine Aerodynamic Integration, Engine Inlet &amp; Exhaust Aerodynamics, Nacelle Integration, 1-D Thermodynamic Cycle Analysis, 3-D CFD (Ansys Fluent, OpenFOAM), Total Pressure Recovery, Inlet Distortion (DC<sub>60</sub>), Engine Operability &amp; Stall Margin, Exhaust Nozzle Backpressure, Boundary Layer Ingestion, Compressible Aerodynamics, Heat Transfer &amp; Thermal Management.</p>
      </div>

      <div class="pf-skill-group">
        <h3>Testing, Sensing &amp; Experimental DAQ</h3>
        <p>Engine &amp; Static Test Rig Operations, Pressure Rakes &amp; Transducers, Thermocouple Arrays, Load-Cell Calibration &amp; Thrust Misalignment Modeling, Sensor Data Acquisition (DAQ) Systems, High-Frequency Telemetry Processing, Test Data-to-CFD Correlation, Radiometric LWIR Thermal Calibration.</p>
      </div>

      <div class="pf-skill-group">
        <h3>Certification, Airworthiness &amp; Systems</h3>
        <p>Engine Installation Certification Reports, Transport Canada / FAA Airworthiness Compliance (CAR Part IX), SAE ARP4754B &amp; ARP4761 Safety Assessments, MIL-STD-882E, ASTM F3298, FMEA, System Safety (ASA/SSA, AFHA/SFHA, FDAL/IDAL), Bleed Air &amp; Pneumatic Integration (ATA 21 / ATA 36), Capella MBSE.</p>
      </div>

      <div class="pf-skill-group">
        <h3>Computational Tools &amp; Programming</h3>
        <p>Python (NumPy, SciPy, Matplotlib, PyTorch, TensorRT/ONNX), MATLAB / Simulink, Fortran (performance &amp; gas dynamics codes), C/C++, Linux/Unix, Git, ArduPilot / Gazebo SITL, CATIA V5, SolidWorks, ANSYS Mechanical (Thermal &amp; Coupled Aero-Structural FEA).</p>
      </div>

      <div class="pf-skill-group">
        <h3>Languages &amp; Professional Assets</h3>
        <p>English (Fluent / Technical Documentation), French (Working Proficiency / Quebec Aerospace Environment), Controlled Goods Program (CGP) Clearance Eligible.</p>
      </div>
    </div>
  `
};
