export interface SeedChunk { kind: string; track?: string; tags: string[]; title: string; text: string }

const de = "data-engineering";

export const knowledge: SeedChunk[] = [
  // ---- Data Engineering roadmap (curated) ----
  { kind: "roadmap", track: de, tags: ["sql", "python", "git", "linux", "foundations"], title: "DE Phase 1: Foundations (weeks 1-8)",
    text: "Goal: rock-solid SQL and Python, where interviews start. Wk1-2 SQL basics to intermediate: joins, GROUP BY, subqueries (SQLBolt, LeetCode Easy). Wk3-4 SQL advanced: window functions, CTEs, query optimization. Wk5-6 Python for DE: data structures, file I/O, Pandas; build a CSV-cleaning script. Wk7-8 Git and Linux basics; push first project to GitHub. Milestone: 10+ LeetCode SQL Medium solved and 1 Python automation script on GitHub." },
  { kind: "roadmap", track: de, tags: ["modeling", "warehouse", "docker", "spark", "pyspark", "airflow", "cloud", "dbt", "etl"], title: "DE Phase 2: Core tools (weeks 9-20)",
    text: "Goal: a real ETL pipeline as portfolio centerpiece. Wk9-10 data modeling and warehousing: star schema, normalization, Data Warehouse Toolkit ch1-5. Wk11-12 Docker: Dockerfile, docker-compose. Wk13-14 Apache Spark/PySpark: DataFrame joins, window functions (non-negotiable for high packages). Wk15-16 Airflow: 3-task DAG, daily schedule. Wk17-18 cloud, pick ONE: AWS (S3, Glue, Redshift) or Azure (ADF, ADLS, Synapse). Wk19-20 dbt (optional). Milestone: public data (e.g. NYC taxi) processed with Spark, loaded to PostgreSQL/cloud, orchestrated by Airflow, containerized, on GitHub with README." },
  { kind: "roadmap", track: de, tags: ["interview", "system design", "pyspark", "sql", "behavioral", "skew"], title: "DE Phase 3: Interview skills (weeks 21-28)",
    text: "Wk21-22 PySpark scenarios: schema drift, data skew, joins across schemas, row_number windows. Wk23-24 SQL drills: 20+ Medium/Hard (revenue per customer, top spenders, date filtering). Wk25-26 system design: batch pipeline, bronze-silver-gold architecture. Wk27-28 behavioral: STAR method, be ready to explain a production issue you fixed." },
  { kind: "roadmap", track: de, tags: ["apply", "portfolio", "checklist"], title: "DE Phase 4 and readiness checklist",
    text: "Portfolio: 2-3 GitHub projects (batch pipeline, cloud pipeline, Spark project). Target MNCs that test this stack. After each interview note unanswered topics and study them next week. Checklist: SQL window functions and CTEs without googling; PySpark joins/aggregations/windows; end-to-end ETL project (Docker, Airflow, cloud); explain data skew, schema drift, Spark cost optimization; draw a pipeline architecture on a whiteboard." },

  // ---- Full stack (compact) ----
  { kind: "roadmap", track: "full-stack", tags: ["html", "css", "javascript", "react", "node", "express", "mongodb", "sql", "git", "foundations"], title: "Full Stack Phase 1: Web foundations",
    text: "HTML, CSS (flexbox, grid, responsive), modern JavaScript (ES6+, async/await, DOM, fetch), Git/GitHub. Build 3 static responsive sites. Milestone: deploy a portfolio site." },
  { kind: "roadmap", track: "full-stack", tags: ["react", "typescript", "node", "express", "rest", "auth", "jwt", "database", "mongodb", "postgres", "prisma"], title: "Full Stack Phase 2: Real apps",
    text: "React (hooks, state, routing), TypeScript, Node/Express REST APIs, JWT auth, a database (MongoDB or PostgreSQL) with an ORM such as Prisma, validation, error handling. Milestone: a CRUD app with login, deployed." },
  { kind: "roadmap", track: "full-stack", tags: ["testing", "docker", "ci", "cloud", "deployment", "system design", "interview", "dsa"], title: "Full Stack Phase 3: Production and interviews",
    text: "Testing (unit/integration), Docker, CI/CD, cloud deployment, caching, security basics (OWASP), system design basics, DSA practice (arrays, hashing, trees, DP basics). Behavioral prep with STAR. Milestone: 2 deployed projects and 100 DSA problems." },

  // ---- Data science ----
  { kind: "roadmap", track: "data-science", tags: ["python", "statistics", "pandas", "sql", "visualization", "ml", "scikit-learn", "foundations"], title: "Data Science path",
    text: "Phase 1: Python, SQL, statistics and probability, Pandas/NumPy, visualization. Phase 2: scikit-learn, feature engineering, regression/classification/clustering, evaluation metrics, cross-validation. Phase 3: end-to-end projects, model deployment basics, A/B testing, storytelling with data, interview case studies. Milestone: 3 portfolio projects with write-ups." },

  // ---- Gym guidance ----
  { kind: "gym", tags: ["beginner", "gain", "underweight", "full body", "progression"], title: "Beginner weight-gain gym template",
    text: "3 full-body days per week (A/B/C) with rest days between. A: squat 3x5-8, dumbbell bench or push-ups 3x6-10, bent-over row 3x6-8, plank 2x30-45s. B: deadlift (light, learn hip hinge) 3x3-5, overhead press 3x6-8, lat pulldown or assisted pull-ups 3x6-10, lunges 2x8-10 per leg. C: squat 3x5-8, incline push-up/press 3x6-10, single-arm row 3x8-10, farmer carry 2x30-40m. Rest 2-3 min on compounds, 60-90s on accessories." },
  { kind: "gym", tags: ["progression", "beginner", "rpe", "safety", "cardio"], title: "Progression and safety rules",
    text: "Start very light, form first. Add 2.5 kg only after completing all reps cleanly. Stay at RPE 7-8 with 2-3 reps in reserve, never to failure as a beginner. Cardio max 20 min 1-2x/week for weight gain. Warm up 5 minutes. Stop if there is sharp pain." },
  { kind: "gym", tags: ["lose", "fat loss", "cardio", "strength"], title: "Fat-loss training notes",
    text: "Keep 3 strength sessions per week to hold muscle, add 2-3 low-intensity cardio sessions of 20-30 min, daily steps 8-10k. Deficit comes mainly from diet; keep protein high." },
  { kind: "gym", tags: ["home", "bodyweight", "no equipment"], title: "Home / bodyweight options",
    text: "Swap barbell lifts for bodyweight squats, push-up variations, backpack rows or towel rows, glute bridges, planks, split squats. Progress by reps, tempo, then added weight in a backpack." },

  // ---- Diet guidance ----
  { kind: "diet", tags: ["non-veg", "gain", "protein", "eggs", "chicken", "fish", "underweight"], title: "Non-veg weight-gain diet pattern",
    text: "About 2500-2800 kcal for a small-frame beginner, high protein. Never skip breakfast (eggs, milk, banana, oats or parathas). Eat every 3-4 hours. Lunch: chicken/fish/egg with rice or roti, dal, vegetables. Pre-gym banana and milk or curd; post-gym eggs, chicken sandwich or milk. Dinner non-veg with carbs. Before bed warm milk with peanut butter. 2.5-3 L water." },
  { kind: "diet", tags: ["veg", "vegetarian", "gain", "paneer", "dal", "protein"], title: "Vegetarian protein pattern",
    text: "Build protein from paneer, curd, milk, dal, chana, rajma, soy chunks, tofu, sprouts, peanuts and nuts. Combine dal with rice or roti. Add peanut butter, banana shakes, ghee in measured amounts for calories. Consider a doctor-approved B12 check." },
  { kind: "diet", tags: ["egg", "eggetarian", "gain", "protein"], title: "Eggetarian pattern",
    text: "Use 3-4 eggs daily as the base protein with milk, curd, dal, paneer, chana. Same meal timing as other patterns; add carbs around training." },
  { kind: "diet", tags: ["lose", "deficit", "fat loss", "protein", "fiber"], title: "Fat-loss diet pattern",
    text: "Moderate deficit of 250-500 kcal, never below 1500. Protein 1.6-2 g/kg, plenty of vegetables and fiber, limit sugary drinks and fried snacks, keep meals regular. Aim for 0.25-0.5 kg loss per week." },

  // ---- Schedule / habits / mind ----
  { kind: "schedule", tags: ["rollout", "habits", "burnout", "phased"], title: "Gradual 6-week rollout",
    text: "Do not start everything at once. Weeks 1-2: wake time, never skip breakfast, sleep by 11:30, phone curfew. Weeks 3-4: add morning study 1 hr and gym. Weeks 5-6: add evening business block 2 hrs. Week 7+: full system, track weight and project progress weekly." },
  { kind: "schedule", tags: ["weekday", "study", "business", "gym", "job", "commute"], title: "Weekday structure for a working professional",
    text: "Wake 7:00 with water and sunlight; breakfast; study 1 hr while the brain is fresh; office hours with lunch full meal; gym 1 hr in the office gym; commute home; evening business work 2 hrs; dinner; 15 min journal, meditation or walk without phone; phone off 10:45-11:00; sleep by 11:30. Reels and chatting only in a 30-minute window or on the commute, never in bed." },
  { kind: "schedule", tags: ["weekend", "saturday", "sunday", "review"], title: "Weekend structure",
    text: "Saturday: deep study 2 hrs, deep business work 3 hrs, optional light gym, meal prep. Sunday: light 1 hr study and business, full rest from gym, weigh in Sunday morning, social time, full reset. Friday: weekly review of study, business and gym targets." },
  { kind: "schedule", tags: ["mental health", "journal", "meditation", "sleep", "phone", "stress"], title: "Mental health layer",
    text: "Daily 10-minute walk or meditation after dinner without phone. Journal 3x/week for 5 minutes: what went well, what to fix. Phone curfew from 10:45 PM, phone out of reach. Protect sleep over extra work hours. Sunday is a full reset. If low mood or high stress lasts more than two weeks, talk to a professional." },

  // ---- Interview style ----
  { kind: "interview", tags: ["sql", "window", "cte", "join"], title: "SQL interview themes",
    text: "Common: second highest salary, top N per group with ROW_NUMBER/DENSE_RANK, running totals, gaps and islands, duplicates removal, self joins, anti-joins, revenue per customer, date filtering, query optimization with indexes and explain plans." },
  { kind: "interview", tags: ["spark", "pyspark", "skew", "shuffle", "partition"], title: "Spark interview themes",
    text: "Common: lazy evaluation, narrow vs wide transformations, shuffle, partitioning, broadcast joins, data skew and salting, caching vs persist, schema drift and schema enforcement, small-files problem, window functions, cost optimization." },
  { kind: "interview", tags: ["system design", "pipeline", "bronze", "silver", "gold", "batch", "streaming"], title: "Pipeline design themes",
    text: "Common: batch vs streaming, medallion bronze-silver-gold layers, idempotency, backfills, data quality checks, late-arriving data, orchestration and retries, partitioning strategy, monitoring and alerting." },
];
