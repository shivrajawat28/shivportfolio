import type {
  AboutContentDTO,
  PublicGitHubRepoDTO,
  PublicProjectDTO,
  PublicRoadmapChapterDTO,
} from '../types/portfolio.ts';
import { DEFAULT_PROFILE } from './portfolioDefaults.ts';

export interface ProjectSeoEnrichment {
  problemSolved: string;
  implementedSolution: string;
  architectureOverview: string;
  keyFeatures: string[];
  realWorldApplications: string[];
  verifiedGithubFallbackUrl?: string;
  seoKeywords: string[];
}

export interface PortfolioFaqItem {
  question: string;
  answer: string;
}

const KNOWN_PROJECT_SEO: Record<string, ProjectSeoEnrichment> = {
  saathi: {
    problemSolved:
      'High-pressure operational environments make early identification of personnel stress and mental fatigue difficult when support teams rely on manual, delayed reporting.',
    implementedSolution:
      'SAATHI combines predictive machine learning stress-indicator analytics with structured welfare triage workflows so support teams can surface early signals and coordinate timely assistance.',
    architectureOverview:
      'Three-tier web architecture with a React frontend, a Python FastAPI REST inference and workflow service, and a SQLAlchemy relational data persistence layer.',
    keyFeatures: [
      'Predictive stress-indicator scoring backed by Python machine learning pipelines',
      'Structured welfare triage queues for personnel support coordination',
      'FastAPI backend endpoints for low-latency risk scoring and record tracking',
      'Relational persistence via SQLAlchemy with a responsive React dashboard',
    ],
    realWorldApplications: [
      'Uniformed forces personnel wellness and proactive support monitoring',
      'High-stress field operations triage and welfare team prioritization',
      'Organizational occupational health signal analysis',
    ],
    verifiedGithubFallbackUrl:
      'https://github.com/shivrajawat28/saathi_SIH_prototype',
    seoKeywords: [
      'SAATHI AI project',
      'Predictive Stress Monitoring AI',
      'FastAPI Machine Learning Platform',
      'Python SQLAlchemy React AI Project',
      'Shiv Rajawat SAATHI',
    ],
  },
  uresphere: {
    problemSolved:
      'University students often struggle with fragmented campus communication split across separate chats, notice boards, club announcements, and informal marketplace listings.',
    implementedSolution:
      'URESPHERE unifies student communities, campus clubs, academic updates, and peer listings inside a single full-stack digital hub built for speed and clean discovery.',
    architectureOverview:
      'Modular full-stack TypeScript architecture pairing a React and Tailwind CSS client with a NestJS API backend, Prisma ORM, and PostgreSQL relational database.',
    keyFeatures: [
      'Centralized hub for student clubs, campus communities, and event updates',
      'Structured peer marketplace listings and campus resource discovery',
      'Type-safe NestJS backend APIs backed by Prisma and PostgreSQL',
      'Responsive React and Tailwind CSS interface designed for mobile and desktop use',
    ],
    realWorldApplications: [
      'University campus community and student organization portals',
      'Academic notice aggregation and peer-to-peer student marketplaces',
      'Multi-role campus activity coordination platforms',
    ],
    seoKeywords: [
      'URESPHERE campus platform',
      'NestJS Prisma PostgreSQL React project',
      'Full-Stack Student Ecosystem',
      'Shiv Rajawat Full-Stack Development',
    ],
  },
  curagennie: {
    problemSolved:
      'Patients trying to understand initial symptoms or identify appropriate healthcare options often face confusing medical jargon and fragmented directory searches.',
    implementedSolution:
      'CURAGENNIE explores a voice-first conversational generative and agentic AI prototype that guides users through symptom questions, preventive clarity, and healthcare service navigation.',
    architectureOverview:
      'Agentic conversational backend orchestrating LLM reasoning, tool-calling flows, voice interaction interfaces, and structured healthcare guidance APIs.',
    keyFeatures: [
      'Voice-first conversational interface for natural symptom exploration',
      'LLM reasoning and tool-calling agentic workflows for care-pathway navigation',
      'Clear non-diagnostic guidance, prevention tips, and specialist direction',
      'Modular backend API architecture supporting conversational context',
    ],
    realWorldApplications: [
      'Patient intake triage and accessible healthcare navigation concepts',
      'Voice-assisted health literacy and symptom explanation prototypes',
      'Applied Generative AI and Agentic AI healthcare assistant research',
    ],
    verifiedGithubFallbackUrl: 'https://github.com/shivrajawat28/CuraGennie',
    seoKeywords: [
      'CURAGENNIE AI health assistant',
      'Voice AI Generative AI Prototype',
      'Agentic AI Healthcare Navigation',
      'LLM Tool Calling Application',
      'Shiv Rajawat CURAGENNIE',
    ],
  },
  'fertobot-voice-agent': {
    problemSolved:
      'Indian smallholder and commercial farmers often face language barriers and technical friction when interpreting multi-parameter IoT soil sensor telemetry, crop nutrient deficits, weather forecasts, and hardware health checks—risking delayed irrigation, misapplied fertilizer, or dry-run pump damage.',
    implementedSolution:
      'FertoBot Voice Agent (कृषि मित्र) is an autonomous agricultural voice and agentic AI agronomist delivering real-time spoken and text guidance in Hindi, Hinglish, Marathi, Punjabi, and Indian English—grounded in 7-parameter soil telemetry, meteorological rain forecasts, and farmer-confirmed irrigation and fertigation controls.',
    architectureOverview:
      'Modular async Python FastAPI service (integration-package/ai_agronomist) orchestrating stateful LangGraph multi-agent reasoning and Groq LLM inference alongside SQLAlchemy telemetry persistence, 7-parameter soil sensor health and battery auditing, MQTT/HTTP relay actuation, and tank load-sensor auto-cutoff safety.',
    keyFeatures: [
      'High-fidelity 7-parameter multi-zone IoT soil monitoring (Moisture, Temperature, Nitrogen, Phosphorus, Potassium, pH, and Electrical Conductivity) plus animal intrusion alerts',
      'Multilingual Indian voice and text agronomist supporting Hindi, Hinglish, Marathi, Punjabi, and Indian English with spoken audio guidance',
      'Scientific crop phenology diagnostics, nutrient deficit detection, and weather-aware rain-probability irrigation advisory',
      'Human-in-the-loop 2-step farmer-confirmed timed spray and pump actuation via MQTT (with HTTP webhook fallback) and immutable audit logs',
      'Sensor hardware calibration and battery auditing paired with tank load-sensor auto-cutoff protection to prevent dry-run pump damage',
    ],
    realWorldApplications: [
      'Voice-first multilingual agricultural advisory for Indian smallholder and commercial farmers',
      'Smart fertigation, weather-aware drip irrigation, and crop deficit intervention',
      'Multi-zone IoT farm telemetry monitoring, hardware diagnostics, and safe relay automation',
    ],
    verifiedGithubFallbackUrl:
      'https://github.com/shivrajawat28/fertobot-voice-agent',
    seoKeywords: [
      'FertoBot Voice Agent',
      'FertoBot AI Agronomist',
      'Krishi Mitra Agricultural Voice AI',
      'Agricultural Voice AI Assistant India',
      'Agentic AI Agriculture Precision Farming',
      '7-Parameter Soil Sensor IoT AI',
      'FastAPI LangGraph Groq MQTT Agriculture',
      'Shiv Rajawat FertoBot',
    ],
  },
  'heart-disease-predictor': {
    problemSolved:
      'Exploring how structured clinical risk indicators contribute to cardiovascular risk classification often lacks accessible, interactive model interfaces for quick evaluation.',
    implementedSolution:
      'An interactive machine learning web application built with Python, Scikit-learn, Pandas, and Streamlit that preprocesses user-supplied clinical features and returns model-backed risk estimations.',
    architectureOverview:
      'Single-service ML inference app using Pandas feature preprocessing, a trained Scikit-learn classification pipeline, and a Streamlit interactive web UI.',
    keyFeatures: [
      'Interactive clinical feature input form in Streamlit',
      'Automated feature preprocessing and scaling with Pandas and Scikit-learn',
      'Real-time binary risk classification feedback',
      'Clean separation of preprocessing pipeline and model inference',
    ],
    realWorldApplications: [
      'Educational cardiovascular risk feature exploration',
      'Rapid prototyping of tabular healthcare classification models',
      'Interactive ML model demonstration with Streamlit',
    ],
    verifiedGithubFallbackUrl:
      'https://github.com/shivrajawat28/Heart_Disease_Predictor',
    seoKeywords: [
      'Heart Disease Predictor Scikit-learn',
      'Machine Learning Clinical Risk App',
      'Python Streamlit ML Project',
      'Shiv Rajawat Machine Learning',
    ],
  },
  'house-price-prediction': {
    problemSolved:
      'Tabular real-estate datasets frequently suffer from missing values, collinear features, and overfitting when evaluated with unregularized linear models.',
    implementedSolution:
      'A structured machine learning regression study implementing systematic data cleaning, exploratory analysis, feature engineering, and L1/L2 regularization with Lasso and Ridge Regression.',
    architectureOverview:
      'End-to-end Python data science and regression evaluation pipeline built on Pandas and Scikit-learn comparing Ridge and Lasso generalization performance.',
    keyFeatures: [
      'Comprehensive data cleaning and missing-value handling in Pandas',
      'Domain-driven feature engineering for housing attributes',
      'Comparative evaluation of Ridge (L2) and Lasso (L1) regularization',
      'Cross-validated regression metrics to measure generalization accuracy',
    ],
    realWorldApplications: [
      'Real-estate valuation modeling and feature sensitivity analysis',
      'Applied tabular regression benchmarking with L1/L2 regularization',
      'Reproducible supervised machine learning study',
    ],
    seoKeywords: [
      'House Price Prediction Ridge Lasso',
      'Scikit-learn Regression Case Study',
      'Feature Engineering Python Pandas',
      'Machine Learning Regression Portfolio',
    ],
  },
};

export function getProjectSeoProfile(
  project: PublicProjectDTO,
  curatedRepos: PublicGitHubRepoDTO[] = []
): ProjectSeoEnrichment {
  const slugKey = project.slug.toLowerCase();
  const baseKey = slugKey.replace(/-[a-f0-9]{6}$/, '');
  const matched = KNOWN_PROJECT_SEO[slugKey] || KNOWN_PROJECT_SEO[baseKey];

  if (matched) {
    return matched;
  }

  const techList =
    project.technologies.length > 0
      ? project.technologies.join(', ')
      : project.categoryLabel || project.category;

  const matchingRepo = curatedRepos.find((r) => {
    const repoNorm = r.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const titleNorm = project.title.toLowerCase().replace(/[^a-z0-9]/g, '');
    return repoNorm && titleNorm && (repoNorm.includes(titleNorm) || titleNorm.includes(repoNorm));
  });

  return {
    problemSolved: project.shortDescription,
    implementedSolution:
      project.fullDescription ||
      `${project.title} delivers an applied ${project.category.toLowerCase()} solution engineered with ${techList}.`,
    architectureOverview: `Built around ${techList} within the ${project.categoryLabel || project.category} domain to deliver structured, maintainable execution.`,
    keyFeatures: [
      `${project.categoryLabel || project.category} implementation tailored to real-world workflows`,
      `Core stack powered by ${techList}`,
      project.statusLabel
        ? `Project stage: ${project.statusLabel}`
        : 'End-to-end engineered implementation',
    ],
    realWorldApplications: [
      `Applied ${project.category} product and system prototyping`,
      `Reusable engineering foundation using ${techList}`,
    ],
    verifiedGithubFallbackUrl: matchingRepo?.html_url,
    seoKeywords: [
      project.title,
      project.category,
      ...project.technologies.slice(0, 5),
      'Shiv Rajawat AI Engineer',
    ],
  };
}

export function buildPortfolioFaqItems(params: {
  about: AboutContentDTO | null;
  projects: PublicProjectDTO[];
  roadmap: PublicRoadmapChapterDTO[];
}): PortfolioFaqItem[] {
  const name = params.about?.name || DEFAULT_PROFILE.name;
  const education = params.about?.education || DEFAULT_PROFILE.education;
  const college = params.about?.college || DEFAULT_PROFILE.college;
  const location = params.about?.location || DEFAULT_PROFILE.location;
  const email = params.about?.email || DEFAULT_PROFILE.email;

  const allTechs = Array.from(
    new Set([
      ...params.projects.flatMap((p) => p.technologies),
      ...params.roadmap.flatMap((ch) => ch.milestones.map((m) => m.title)),
    ])
  ).filter(Boolean);

  const coreTechPreview =
    allTechs.length > 0
      ? allTechs.slice(0, 14).join(', ')
      : 'Python, FastAPI, Scikit-learn, Pandas, NumPy, React, TypeScript, NestJS, PostgreSQL, LLMs, RAG, LangChain, LangGraph, and AI Agents';

  const projectNames =
    params.projects.length > 0
      ? params.projects.map((p) => p.title).join(', ')
      : 'SAATHI, URESPHERE, CURAGENNIE, FERTOBOT VOICE AGENT, Heart Disease Predictor, and House Price Prediction';

  return [
    {
      question: `Who is ${name}?`,
      answer: `${name} is an Applied AI Engineer and AI/ML Developer based in ${location.replace(/\.$/, '')}. He is pursuing ${education.replace(/\.$/, '')} at ${college.replace(/\.$/, '')}, focusing on Machine Learning, Generative AI, Agentic AI workflows, and full-stack AI products.`,
    },
    {
      question: `What technologies does ${name} work with?`,
      answer: `${name} works across applied AI, machine learning, and full-stack product engineering using ${coreTechPreview}.`,
    },
    {
      question: `What AI projects has ${name} built?`,
      answer: `Published portfolio projects include ${projectNames}—spanning predictive stress monitoring (SAATHI), voice-first generative AI healthcare guidance (CURAGENNIE), multilingual IoT agricultural voice and fertigation assistance (FERTOBOT VOICE AGENT), full-stack campus software (URESPHERE), and clinical/regression ML models.`,
    },
    {
      question: `Does ${name} work with Agentic AI and RAG?`,
      answer: `Yes. ${name} actively builds Generative AI, LLM applications, Retrieval-Augmented Generation (RAG), LangChain, LangGraph, and multi-agent tool-calling systems—demonstrated in prototypes like CURAGENNIE, FERTOBOT VOICE AGENT, and his Intelligent Systems engineering roadmap.`,
    },
    {
      question: `How can recruiters or clients contact ${name}?`,
      answer: `Recruiters, internship coordinators, and freelance clients can reach ${name} directly via email at ${email}, submit an inquiry through the portfolio Contact form, connect on LinkedIn, inspect open-source repositories on GitHub, or view role-specific resumes on the site.`,
    },
  ];
}
