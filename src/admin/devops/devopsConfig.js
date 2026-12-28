import {
  LayoutDashboard,
  ScrollText,
  BellRing,
  AlertTriangle,
  HeartPulse,
  Rocket,
  FileCog,
  Gauge,
} from 'lucide-react';

export const DEVOPS_TABS = [
  { label: 'Overview', to: '/admin/devops', icon: LayoutDashboard, end: true },
  { label: 'System Logs', to: '/admin/devops/logs', icon: ScrollText, end: false },
  { label: 'Alerts & Messages', to: '/admin/devops/alerts', icon: BellRing, end: false },
  { label: 'Incidents', to: '/admin/devops/incidents', icon: AlertTriangle, end: false },
  { label: 'Service Health', to: '/admin/devops/health', icon: HeartPulse, end: false },
  { label: 'CI/CD & Deployments', to: '/admin/devops/deployments', icon: Rocket, end: false },
  { label: 'Resume Pipeline', to: '/admin/devops/resume-pipeline', icon: FileCog, end: false },
  { label: 'Performance', to: '/admin/devops/performance', icon: Gauge, end: false },
];

export const DEVOPS_SERVICES = [
  {
    key: 'frontend',
    name: 'Frontend Web App',
    category: 'Vercel Hosting',
    description: 'React + Vite client availability and asset delivery status.',
  },
  {
    key: 'backend',
    name: 'FastAPI Backend',
    category: 'Render Web Service',
    description: 'API server liveness, readiness, and HTTP response status.',
  },
  {
    key: 'mongodb',
    name: 'MongoDB Atlas',
    category: 'Primary Database',
    description: 'Database connectivity, ping latency, and replica availability.',
  },
  {
    key: 'ai_gateway',
    name: 'AI Gateway',
    category: 'Gemini / Groq / OpenRouter',
    description: 'Multi-provider inference availability and fallback readiness.',
  },
  {
    key: 'cloudinary',
    name: 'Cloudinary Storage',
    category: 'Media & Resume Storage',
    description: 'Document upload and signed asset delivery health.',
  },
  {
    key: 'ci_cd',
    name: 'GitHub Actions CI/CD',
    category: 'Automation Pipeline',
    description: 'Workflow status across frontend, backend, and security checks.',
  },
];

export const RESUME_PIPELINE_STAGES = [
  { key: 'upload', name: 'Upload & Validation', description: 'File format, size, and storage intake.' },
  { key: 'extract', name: 'Text Extraction', description: 'PDF/DOCX parsing and OCR fallback.' },
  { key: 'parse', name: 'AI Parsing', description: 'Structured skill and experience extraction.' },
  { key: 'ats', name: 'ATS Scoring', description: 'Keyword matching and section diagnostics.' },
  { key: 'generate', name: 'PDF Generation', description: 'Resume rendering and export output.' },
];

export const DEVOPS_ROUTE_TITLES = {
  '/admin/devops': 'DevOps Center',
  '/admin/devops/logs': 'System Logs',
  '/admin/devops/alerts': 'Alerts & Messages',
  '/admin/devops/incidents': 'Incidents',
  '/admin/devops/health': 'Service Health',
  '/admin/devops/deployments': 'CI/CD & Deployments',
  '/admin/devops/resume-pipeline': 'Resume Pipeline',
  '/admin/devops/performance': 'Performance',
};
