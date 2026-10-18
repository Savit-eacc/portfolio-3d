export const portfolioContent = {
  about: `
    <h2>// ABOUT_ME.TXT</h2>
    <p>> INITIALIZING USER PROFILE...</p>
    <p>> <strong>NAME:</strong> SAVIT SHARMA</p>
    <p>> <strong>ROLE:</strong> Aerospace Engineer | Gas Turbine Installation Aerodynamics & Propulsion Systems</p>
    <p>> <strong>LOCATION:</strong> Montreal, QC</p>
    <p>> <strong>EMAIL:</strong> savitsharma19@gmail.com</p>
    <p>> <strong>PHONE:</strong> +1 438-855-8644</p>
    <p>> <strong>STATUS:</strong> Bilingual (EN / FR) | Eligible for CGP Clearance</p>
    <br>
    <p>Aerospace Engineering student specializing in <strong>Aerodynamics & Propulsion</strong> with core technical expertise in <strong>gas turbine aerodynamic integration</strong>, <strong>1-D thermodynamic cycle modeling</strong>, and <strong>3-D Computational Fluid Dynamics (CFD)</strong>.</p>
    <p>Proven background evaluating engine inlet and exhaust aerodynamics, total pressure recovery, circumferential and radial flow distortion (DC<sub>60</sub>), backpressure, and propulsion installation effects on engine operability and surge margin.</p>
    <p>Aerospace industry experience across <strong>Airbus Canada</strong> and <strong>Space Concordia</strong> in static engine test rig operations, sensor calibration, data acquisition (DAQ), fluid circuits (ATA 21/36), and Transport Canada certification and airworthiness compliance.</p>
  `,
  education: `
    <h2>// EDUCATION.DAT</h2>
    <h3>Bachelor of Engineering (BEng) in Aerospace Engineering</h3>
    <p><em>Concordia University, Montreal, QC | Jan 2023 – Present (Expected Graduation: April 2027)</em></p>
    <p><strong>Co-op Specialization:</strong> Aerodynamics & Propulsion</p>
    <p><strong>Core Focus:</strong> Gas Turbine & Rocket Propulsion, Aerodynamics & Gas Dynamics, Computational Fluid Dynamics (CFD), Thermodynamics & Heat Transfer, Aircraft Design & Sizing, Aerospace Structures & FEA, Control Systems.</p>
  `,
  experience: `
    <h2>// WORK_EXPERIENCE.EXE</h2>
    <h3>A220 Reliability, Maintainability & Safety (RM&S) Intern</h3>
    <p><em>Airbus Canada, Mirabel, QC | May 2025 – Aug 2025 & Jan 2026 – May 2026</em></p>
    <ul>
      <li>Supported development compliance and <strong>Transport Canada Continuing Airworthiness</strong> programs through physics- and reliability-informed aerodynamic, thermal, and fluid systems analyses across complex aircraft-engine interfaces.</li>
      <li>Executed comprehensive <strong>Failure Modes and Effects Analyses (FMEA)</strong> and System Safety Assessments (<strong>ASA/SSA, AFHA/SFHA, FDAL/IDAL</strong>, Zonal, Particular Risk, Common Mode) to evaluate system-level failure behaviors and optimize design safety for propulsion-adjacent subsystems.</li>
      <li>Performed Maintenance Error Analysis per <strong>ARP4761</strong> and internal engineering standards; reverse-engineered and validated large-scale safety and operational databases to resolve critical data discrepancies affecting system safety and performance models.</li>
      <li>Designed, programmed, and deployed the <strong>"A220 RM&S DCPIA Form"</strong> in Google AppSheet, automating impact-analysis workflows for cross-functional engineering teams across propulsion, airframe, and systems groups.</li>
    </ul>

    <h3>A220 Aircraft Data Management Intern</h3>
    <p><em>Airbus Canada, Mirabel, QC | Sep 2024 – Dec 2024</em></p>
    <ul>
      <li>Architected foundational <strong>Health Monitoring Unit (HMU) Data Dictionary</strong>, establishing sensor-to-parameter correlations for 4,000+ signals across <strong>ATA 21 (Environmental Control / Thermal Systems)</strong> and <strong>ATA 36 (Pneumatic / Engine Bleed Air Fluid Circuits)</strong>.</li>
      <li>Systematically reviewed international technical documentation, System Specifications, Schematics, Electrical Wiring Diagrams, and Fault Isolation Manuals in English to map bleed air extraction, pressure regulation, and engine-airframe interface behavior.</li>
      <li>Collaborated daily in a bilingual French/English multidisciplinary aerospace environment to streamline data validation pipelines for propulsion and aircraft systems health monitoring.</li>
    </ul>
  `,
  projects: `
    <h2>// PROJECTS.BIN</h2>
    <h3>Gas Turbine Aerodynamic Integration & CFD Modeling</h3>
    <p><em>Concordia University, Montreal, QC | 2025 – 2026</em></p>
    <ul>
      <li>Executed <strong>1-D thermodynamic cycle modeling</strong> and <strong>3-D CFD simulations</strong> (Ansys Fluent, OpenFOAM) of gas turbine engine inlet diffusers, nacelle cowls, and exhaust nozzles to evaluate total pressure recovery, swirl, and backpressure under diverse angle-of-attack and cruise conditions.</li>
      <li>Analyzed installation effects on <strong>engine operability</strong>, quantifying the impact of inlet total pressure distortion (DC<sub>60</sub>) on compressor face flow stability and surge margin degradation; formulated technical certification and compliance summaries.</li>
      <li>Scripted automated <strong>1-D gas turbine performance and installation loss calculation algorithms</strong> in Python and MATLAB, benchmarking numerical predictions against published propulsion test benchmarks.</li>
    </ul>

    <h3>STARSAILOR — Flight Performance & Propulsion Team Member</h3>
    <p><em>Space Concordia Rocketry Division, Montreal, QC | Feb 2023 – Dec 2025</em></p>
    <ul>
      <li>Independently engineered physics-based analytical models in <strong>MATLAB and Python</strong> for load-cell calibration, sensor DAQ, and multi-axis thrust misalignment during static-fire test bench operations, validating aerodynamic and propulsion performance.</li>
    </ul>

    <h3>Propulsion & Aerodynamic Code Development (Fortran & Python)</h3>
    <p><em>Computational Engineering Projects | 2024 – 2026</em></p>
    <ul>
      <li>Developed and maintained numerical aerodynamics and compressible gas dynamics routines in <strong>Fortran and Python</strong>, simulating 1-D normal/oblique shock waves, isentropic flow with friction (Fanno/Rayleigh flows), and nozzle exit flow regimes.</li>
    </ul>

    <h3>McGill AeroHacks 2026 – Best Use of MongoDB</h3>
    <p><em>Mar 2026</em></p>
    <ul>
      <li>Won award with team of three for underground mine detection drone functional prototype; developed novel navigation algorithm combining inertial guidance with LLM-based vision inference.</li>
    </ul>
  `,
  skills: `
    <h2>// SKILLS_MATRIX.SYS</h2>
    <h3>Installation Aerodynamics & Propulsion</h3>
    <p>Gas Turbine Aerodynamic Integration, Engine Inlet & Exhaust Aerodynamics, Nacelle Integration, 1-D Thermodynamic Cycle Analysis, 3-D CFD (Ansys Fluent, OpenFOAM), Total Pressure Recovery, Inlet Distortion (DC<sub>60</sub>), Engine Operability & Stall Margin, Exhaust Nozzle Backpressure, Boundary Layer Ingestion, Compressible Aerodynamics, Heat Transfer & Thermal Management.</p>

    <h3>Testing, Sensing & Experimental DAQ</h3>
    <p>Engine & Static Test Rig Operations, Pressure Rakes & Transducers, Thermocouple Arrays, Load-Cell Calibration & Thrust Misalignment Modeling, Sensor Data Acquisition (DAQ) Systems, High-Frequency Telemetry Processing, Test Data-to-CFD Correlation.</p>

    <h3>Certification, Airworthiness & Systems</h3>
    <p>Engine Installation Certification Reports, Transport Canada / FAA Airworthiness Compliance, ARP4761 Safety Assessments, FMEA, System Safety (ASA/SSA, AFHA/SFHA, FDAL/IDAL), Bleed Air & Pneumatic System-Level Integration (ATA 21 / ATA 36).</p>

    <h3>Computational Tools & Programming</h3>
    <p>Python (NumPy, SciPy, Matplotlib), MATLAB / Simulink, Fortran (performance & gas dynamics codes), C/C++, Linux/Unix, Git, CATIA V5, SolidWorks, ANSYS Mechanical (Thermal & Coupled Aero-Structural FEA).</p>

    <h3>Languages & Professional Assets</h3>
    <p>English (Fluent / Technical Documentation), French (Working Proficiency / Quebec Aerospace Environment), Controlled Goods Program (CGP) Clearance Eligible.</p>
  `
};
