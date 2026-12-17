export const profile = {
  name: "Tung Nguyen",
  role: "Forward Deployed Engineer",
  location: "Ho Chi Minh City, Vietnam",
  email: "nguyenthanhtung020405@gmail.com",
  github: "https://github.com/nttung245",
  linkedin: "https://www.linkedin.com/in/nttung245/",
};

export const objective = [
  "I study computer networks at VNU-HCM University of Information Technology. At work, I follow the data from a customer’s database or document to the answer an AI assistant gives them.",
  "I build retrieval tests, measure how quickly updates reach users and check model predictions against the underlying records.",
];

export const objectiveFocus = [
  "Design automation",
  "Vietnamese search",
  "Retrieval evaluation",
  "AI agents",
  "Data integration",
  "Predictive maintenance",
];

export const headlineStat = {
  value: 48,
  // On the Experience Card, under the ring.
  unit: "of daily orders",
  headline: "Automated by the AI design pipeline I built and deployed at Hilab.",
  caption:
    "Roughly this share of Hilab's daily business orders is now automated by the AI design-personalization pipeline I built and deployed.",
};

export type Experience = {
  id: string;
  company: string;
  role: string;
  period: string;
  projects: {
    title: string;
    overview: string;
    details: string[];
  }[];
};

export const experiences: Experience[] = [
  {
    id: "hilab",
    company: "Hilab Technology",
    role: profile.role,
    period: "July 2025 – Present",
    projects: [
      {
        title: "AI design automation",
        overview: "Each order starts with an existing design. My pipeline finds the right artwork, applies the customer’s edits and checks the result before upload. If a check is inconclusive, a person reviews the design.",
        details: [
          "I tested Qwen-Image-Layered, SAM2, LaMa and diffusion models with LoRA for memory use, latency, layer separation, mask quality and text preservation. The results led me to combine local processing with cloud models.",
          "I combined Gemini and OpenAI image editing with OCR, region detection and mask-based compositing. Code handles typography so the text stays predictable.",
          "I used FastAPI, Celery, Redis, PostgreSQL and Docker to schedule batches, retry jobs and recover from failures. Audit trails and error categories help operators decide what to fix.",
        ],
      },
      {
        title: "Enterprise knowledge platform",
        overview: "Three tenants use the platform in production to search documents, databases and a knowledge graph. I built the retrieval pipeline and cut median search time for repeated questions from 560 ms to 15 ms.",
        details: [
          "I built an OCR and retrieval pipeline that keeps table passages tied to their page or sheet. It combines vector search and BM25 and handles Vietnamese queries with or without accents.",
          "I cached query embeddings separately for each tenant to speed up repeat searches. On a test set of 24 Vietnamese questions, hybrid search raised recall@5 from 0.79 to 0.88 and nDCG@10 from 0.68 to 0.73.",
          "I synced PostgreSQL and MongoDB into ClickHouse with a separate partition per tenant. With one-minute polling, the p95 time from a database write to a correct answer was 63 seconds.",
          "I checked model-generated database descriptions against actual records and let the model abstain. On held-out synthetic databases, the system identified rows to exclude in about 160 of 180 tables, up from 63, with no confidently wrong answers in that test.",
          "I added personal-data masking, daily spending limits per tenant and cost tracking for cached prompt tokens. The platform uses Go, Python, Next.js, PostgreSQL with pgvector, ClickHouse, FalkorDB and Redis.",
        ],
      },
      {
        title: "HiAGI · REST API to MCP server generator",
        overview: "As the main developer on a two-person team, I built a tool that turns a REST API description into a TypeScript MCP server. We demonstrated it with Notion and Reddit, including OAuth and seven Reddit tools.",
        details: [
          "Gemini generates an OpenAPI specification from the description. The pipeline validates it with swagger-cli and retries generation up to five times before producing the server.",
          "I designed a manager that runs each server in a Docker container, records it in MongoDB and issues a JWT. A proxy routes clients to the right container over Streamable HTTP.",
          "I moved slow container operations onto RabbitMQ queues and built a React chat interface with Socket.IO that returns a ready-to-use Claude configuration.",
        ],
      },
    ],
  },
  {
    id: "research",
    company: "IEC Research Group",
    role: "AI Researcher",
    period: "2024 – 2026",
    projects: [
      {
        title: "Aircraft digital twin for predictive maintenance",
        overview: "In a supervised research project in 2026, I trained a model to estimate remaining engine life. On 100 test engines, the mean absolute error was 11.3 cycles.",
        details: [
          "On 100 test engines from NASA C-MAPSS FD001, my GRU model achieved an RMSE of 15.5 cycles, an MAE of 11.3 cycles and an R² of 0.86.",
          "I built a simulator with multi-leg routes, six alternate airports, weather and landing checks. With a training budget of three million steps each, PPO reached the destination in 28 of 30 evaluation episodes using a stochastic policy. DQN never completed the route.",
          "I provisioned a GCP VM with Terraform, ran four parallel environments and tracked experiments in MLflow with artifacts in Cloud Storage. I built a FastAPI and Next.js dashboard to replay trained policies.",
        ],
      },
      {
        title: "GCP security hardening",
        overview: "On a team of three, I implemented controls from the CIS GCP Foundation Benchmark v4.0.0 in Terraform and wrote a gcloud script to audit six network and VM controls.",
        details: [
          "I configured least-privilege service accounts, 90-day KMS key rotation, restricted API keys, VPC Flow Logs and remote Terraform state with locking in Cloud Storage.",
        ],
      },
      {
        title: "Multi-agent and LLM systems",
        overview: "I prototyped research workflows with AutoGen, CrewAI and Flowise and built a LangChain interface that switches between Google Gemini, Groq and the MetaClaw proxy.",
        details: [
          "I added checks to keep authentication data out of model context and reduce the risk of hallucinations.",
        ],
      },
    ],
  },
];

export const skillGroups = [
  { name: "Programming", items: ["Python", "TypeScript", "Go", "SQL", "Bash", "C++"] },
  { name: "AI & LLM", items: ["LLM agents", "MCP", "RAG and hybrid search", "retrieval evaluation", "LangChain", "PyTorch", "Stable-Baselines3"] },
  { name: "Backend & data", items: ["FastAPI", "Next.js", "Express", "PostgreSQL/pgvector", "ClickHouse", "Redis", "MongoDB", "Celery", "RabbitMQ"] },
  { name: "Infrastructure & MLOps", items: ["Docker", "Terraform", "GCP", "AWS", "GitHub Actions", "GitLab CI", "Airflow", "MLflow"] },
];

export const education = {
  school: "VNU-HCM University of Information Technology",
  short: "UIT",
  degree: "Computer Network and Data Communication",
  period: "2023 – 2027 (expected)",
  gpa: "8.4/10",
  english: "IELTS 6.5",
};

export const certifications = [
  { name: "IBM AI Engineering with Python, PyTorch & TensorFlow", year: "2024" },
];

function composeUrl(base: string, params: Record<string, string>) {
  const url = new URL(base);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  return url.toString();
}

const subject = "Portfolio inquiry";

export const composeLinks = [
  {
    label: "Gmail",
    href: composeUrl("https://mail.google.com/mail/", { view: "cm", fs: "1", to: profile.email, su: subject }),
  },
  {
    label: "Outlook",
    href: composeUrl("https://outlook.live.com/mail/0/deeplink/compose", { to: profile.email, subject }),
  },
];

export const contact = {
  title: "Let's talk.",
  note: "Get in touch about forward deployed engineering, applied AI or research collaborations.",
};

// The galaxy's own lines: the opening copy, the Profile chapter.
export const galaxy = {
  lede: "Design automation, Vietnamese search and AI agents.",
  profile:
    "Forward Deployed Engineer in Ho Chi Minh City. I build AI tools for product design and enterprise search.",
  skillsNote: "tools — the same ones drifting round the outer orbits.",
};

export const toolCount = skillGroups.reduce((n, g) => n + g.items.length, 0);

// The three numbers under the name.
export const heroStats = [
  { value: String(headlineStat.value), unit: "%", label: "of daily orders automated at Hilab" },
  { value: String(experiences.length), unit: "", label: "AI teams since 2024" },
  { value: String(toolCount), unit: "", label: "tools in orbit" },
];
