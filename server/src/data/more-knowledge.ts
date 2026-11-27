import type { SeedChunk } from "./knowledge";

/** Curated syllabi for the remaining tracks. Each chunk stays short so retrieval costs few tokens. */
export const moreKnowledge: SeedChunk[] = [
  // ---- DevOps & Cloud ----
  { kind: "roadmap", track: "devops-cloud", tags: ["linux", "git", "networking", "scripting", "foundations"], title: "DevOps Phase 1: Foundations",
    text: "Linux command line and permissions, shell scripting (bash), Git workflows (branching, pull requests), networking basics (DNS, HTTP, TCP, ports, load balancers), one programming language for automation (Python or Go). Milestone: automate a small server setup with a script and keep it in Git." },
  { kind: "roadmap", track: "devops-cloud", tags: ["docker", "kubernetes", "ci", "cd", "containers", "pipeline"], title: "DevOps Phase 2: Containers and CI/CD",
    text: "Docker (images, volumes, networks, compose), CI/CD pipelines (GitHub Actions or GitLab CI: build, test, scan, deploy), artifact registries, Kubernetes basics (pods, deployments, services, config maps, secrets, ingress). Milestone: a pipeline that builds a container and deploys it to a Kubernetes cluster." },
  { kind: "roadmap", track: "devops-cloud", tags: ["aws", "azure", "terraform", "iac", "monitoring", "cloud", "interview"], title: "DevOps Phase 3: Cloud, IaC and operations",
    text: "Pick one cloud (AWS or Azure): compute, storage, networking (VPC), IAM, managed databases. Infrastructure as code with Terraform. Observability: metrics, logs, traces (Prometheus, Grafana). Reliability: SLOs, incident response, backups. Security basics: least privilege, secrets management. Prepare scenario questions on outages and rollbacks." },

  // ---- QA & Test automation ----
  { kind: "roadmap", track: "qa-testing", tags: ["manual testing", "test cases", "sdlc", "bug reporting", "foundations"], title: "QA Phase 1: Testing fundamentals",
    text: "SDLC and STLC, test design techniques (equivalence partitioning, boundary values, decision tables), writing test cases and bug reports, severity versus priority, exploratory testing, API basics with Postman, SQL for data checks. Milestone: a full test plan and 30 test cases for a real web app." },
  { kind: "roadmap", track: "qa-testing", tags: ["automation", "selenium", "playwright", "cypress", "api testing", "ci"], title: "QA Phase 2: Test automation",
    text: "One language (JavaScript/TypeScript or Python), one UI framework (Playwright or Selenium), page object model, API automation (REST Assured or Playwright request), test data management, running tests in CI, reporting. Milestone: an automation suite with UI and API tests running in a pipeline." },
  { kind: "roadmap", track: "qa-testing", tags: ["performance", "security", "interview", "strategy", "bdd"], title: "QA Phase 3: Advanced and interviews",
    text: "Performance testing (k6 or JMeter), basic security testing (OWASP top 10), test strategy and risk-based testing, BDD with Gherkin, flaky test handling. Interview prep: explain a bug you found and how you reproduced it, test the login page, automation framework design." },

  // ---- AI / ML ----
  { kind: "roadmap", track: "ai-ml", tags: ["python", "math", "statistics", "numpy", "pandas", "foundations"], title: "AI/ML Phase 1: Foundations",
    text: "Python, NumPy and Pandas, probability and statistics, linear algebra and calculus intuition (vectors, matrices, gradients), data visualization. Milestone: clean and explore a real dataset and present three findings." },
  { kind: "roadmap", track: "ai-ml", tags: ["machine learning", "scikit-learn", "evaluation", "features", "regression", "classification"], title: "AI/ML Phase 2: Classical machine learning",
    text: "Regression, classification, tree models and ensembles, clustering, feature engineering, cross-validation, metrics (precision, recall, ROC-AUC, RMSE), overfitting and regularization. Milestone: an end-to-end model on a Kaggle-style problem with a clear evaluation write-up." },
  { kind: "roadmap", track: "ai-ml", tags: ["deep learning", "pytorch", "llm", "rag", "nlp", "deployment", "mlops"], title: "AI/ML Phase 3: Deep learning, LLMs and deployment",
    text: "Neural network basics in PyTorch, CNNs and transformers at a conceptual level, working with LLM APIs, prompt design, retrieval-augmented generation (embeddings, chunking, evaluation), model serving with FastAPI, experiment tracking, monitoring drift. Milestone: a deployed app using an LLM with retrieval." },

  // ---- Mobile ----
  { kind: "roadmap", track: "mobile", tags: ["react native", "flutter", "dart", "javascript", "ui", "foundations"], title: "Mobile Phase 1: Foundations",
    text: "Pick one path: React Native (JavaScript/TypeScript) or Flutter (Dart), or native Kotlin/Swift. Learn layout, navigation, state management, lists, forms, and platform differences between Android and iOS. Milestone: a multi-screen app with navigation and local state." },
  { kind: "roadmap", track: "mobile", tags: ["api", "storage", "auth", "offline", "notifications", "testing"], title: "Mobile Phase 2: Real app features",
    text: "REST/GraphQL integration, authentication and secure token storage, local persistence (SQLite or similar), offline-first patterns, push notifications, permissions (camera, location), error and loading states, unit and UI tests. Milestone: an app with login, API data and offline support." },
  { kind: "roadmap", track: "mobile", tags: ["release", "play store", "app store", "performance", "ci", "interview"], title: "Mobile Phase 3: Release and interviews",
    text: "Performance (list rendering, startup time, memory), app signing and release builds, Play Store and App Store submission, crash reporting and analytics, CI for mobile builds, accessibility. Interview prep: app architecture (MVVM), state management trade-offs, handling offline sync." },

  // ---- Cybersecurity ----
  { kind: "roadmap", track: "cybersecurity", tags: ["networking", "linux", "os", "cryptography", "foundations"], title: "Cybersecurity Phase 1: Foundations",
    text: "Networking (TCP/IP, DNS, HTTP, TLS), Linux and Windows internals, cryptography basics (hashing, symmetric and public-key, certificates), security principles (CIA triad, least privilege, defence in depth), basic scripting in Python or Bash. Milestone: set up a safe home lab with virtual machines." },
  { kind: "roadmap", track: "cybersecurity", tags: ["web security", "owasp", "pentest", "vulnerability", "burp", "tools"], title: "Cybersecurity Phase 2: Offensive and defensive skills",
    text: "OWASP Top 10 (injection, broken auth, XSS, access control), vulnerability scanning, intro to penetration testing methodology, Burp Suite, log analysis, SIEM basics, incident response steps. Practise only on legal targets: your own lab, DVWA, Hack The Box, TryHackMe. Milestone: three documented lab findings with remediation advice." },
  { kind: "roadmap", track: "cybersecurity", tags: ["cloud security", "compliance", "certification", "soc", "interview"], title: "Cybersecurity Phase 3: Specialise and interview",
    text: "Choose a path: SOC analyst, penetration tester, cloud security, or GRC. Study cloud IAM and misconfigurations, compliance frameworks (ISO 27001, SOC 2) at a high level, consider Security+ or a path-specific certification. Interview prep: explain an attack chain, how you would triage an alert, secure a web app." },

  // ---- UI/UX Design ----
  { kind: "roadmap", track: "ui-ux-design", tags: ["design principles", "typography", "color", "layout", "figma", "foundations"], title: "UI/UX Phase 1: Design foundations",
    text: "Visual design principles (hierarchy, contrast, spacing, alignment), typography and colour systems, layout grids, accessibility basics (contrast, touch targets), Figma fundamentals (frames, auto layout, components). Milestone: recreate three well-known screens pixel-accurately in Figma." },
  { kind: "roadmap", track: "ui-ux-design", tags: ["user research", "ux", "wireframes", "prototype", "usability", "process"], title: "UI/UX Phase 2: UX process",
    text: "User research (interviews, surveys), personas and journey maps, information architecture, wireframing, interactive prototypes, usability testing with five users, iterating from feedback, design systems and tokens. Milestone: one full case study from research to tested prototype." },
  { kind: "roadmap", track: "ui-ux-design", tags: ["portfolio", "case study", "handoff", "developer", "interview"], title: "UI/UX Phase 3: Portfolio and interviews",
    text: "Build a portfolio of 3 case studies that show the problem, your role, process, decisions and measurable outcome. Practise developer handoff (specs, states, responsive behaviour), design critiques, and whiteboard design challenges. Be ready to explain trade-offs and how you handle feedback." },

  // ---- Competitive exam prep ----
  { kind: "roadmap", track: "exam-prep", tags: ["syllabus", "planning", "strategy", "foundations", "exam"], title: "Exam prep Phase 1: Plan and foundations",
    text: "Pick the exam (for example GATE, UPSC, a bank or SSC exam, or a state exam) and download the official syllabus and last 5 years of papers. Break the syllabus into topics with weights, mark strong and weak areas, set a fixed daily study block, collect one main resource per subject. Milestone: a topic-wise tracker and a dated plan to the exam." },
  { kind: "roadmap", track: "exam-prep", tags: ["revision", "notes", "practice", "previous papers", "spaced repetition"], title: "Exam prep Phase 2: Learn and practise",
    text: "Cover each subject once with short notes, then practise topic-wise questions every week. Use spaced repetition: revise at 1 day, 1 week and 1 month. Solve previous-year papers by topic to learn the question pattern. Keep an error log of mistakes and review it weekly." },
  { kind: "roadmap", track: "exam-prep", tags: ["mock tests", "time management", "analysis", "final revision", "health"], title: "Exam prep Phase 3: Mocks and final revision",
    text: "Take a full timed mock every week in exam conditions, then spend as long analysing it as taking it: accuracy, time per section, careless errors. In the last 3-4 weeks do only revision and mocks. Protect sleep, meals and exercise; burnout costs more marks than one extra hour of study." },
];
