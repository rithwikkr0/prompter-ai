import { z } from 'zod';

// ─── Prompt Categories ────────────────────────────────────────────────────────
export const PROMPT_CATEGORIES = [
  'coding', 'debugging', 'ai-agents', 'image-generation', 'video-generation',
  'academic-writing', 'resume', 'linkedin', 'email', 'marketing', 'seo',
  'social-media', 'business', 'startup-pitch', 'research', 'translation',
  'cybersecurity', 'mathematics', 'data-science', 'writing', 'general',
] as const;

export type PromptCategory = typeof PROMPT_CATEGORIES[number];

// ─── Improvement ──────────────────────────────────────────────────────────────
export const ImprovementSchema = z.object({
  type: z.string(),
  description: z.string(),
  icon: z.string().optional(),
});
export type Improvement = z.infer<typeof ImprovementSchema>;

// ─── Score Breakdown ──────────────────────────────────────────────────────────
export const ScoreBreakdownSchema = z.object({
  clarity: z.number().min(0).max(100).default(80),
  context: z.number().min(0).max(100).default(70),
  constraints: z.number().min(0).max(100).default(75),
  examples: z.number().min(0).max(100).default(60),
  outputFormat: z.number().min(0).max(100).default(85),
});
export type ScoreBreakdown = z.infer<typeof ScoreBreakdownSchema>;

export const InterviewQuestionSchema = z.object({
  id: z.string(),
  question: z.string(),
  options: z.array(z.string()),
  category: z.string().optional(),
  aiRecommended: z.string().optional(),
});
export type InterviewQuestion = z.infer<typeof InterviewQuestionSchema>;

// ─── Enhancement Result ───────────────────────────────────────────────────────
export const EnhancementResultSchema = z.object({
  qualityScore: z.number().min(0).max(100),
  confidenceScore: z.number().min(0).max(100).optional(),
  scoreBreakdown: ScoreBreakdownSchema.optional(),
  intent: z.object({
    category: z.string(),
    confidence: z.number().min(0).max(100),
    label: z.string(),
  }),
  missingContext: z.array(z.string()),
  improvements: z.array(ImprovementSchema),
  enhancedPrompt: z.string(),
  explanation: z.string(),
  targetModel: z.string().optional(),
  interviewQuestions: z.array(InterviewQuestionSchema).optional(),
  whyBetter: z.array(z.string()).optional(),
  aiProfileUsed: z.string().optional(),
  assumptions: z.array(z.string()).optional(),
  entitiesDetected: z.array(z.string()).optional(),
  engine: z.enum(['chrome', 'rules', 'cloud']).optional(),
  engineNotice: z.string().optional(),
});
export type EnhancementResult = z.infer<typeof EnhancementResultSchema>;

// ─── AI Memory ────────────────────────────────────────────────────────────────
export const UserMemorySchema = z.object({
  preferredProvider: z.string().default('gemini'),
  preferredModel: z.string().default('gemini-2.5-flash'),
  preferredLanguage: z.string().default('English'),
  preferredFramework: z.string().default('React / TypeScript'),
  preferredLength: z.string().default('Medium (300-800 words)'),
  preferredFormat: z.string().default('Markdown'),
  preferredStyle: z.string().default('Professional & Structured'),
  preferredTone: z.string().default('Technical & Precise'),
  favoriteCategories: z.array(z.string()).default(['coding', 'research']),
  customRules: z.array(z.string()).default([
    'Always include clear code comments',
    'Prefer modular, reusable design patterns',
  ]),
});
export type UserMemory = z.infer<typeof UserMemorySchema>;

// ─── AI Profile ───────────────────────────────────────────────────────────────
export type AIProfile = 'gemini' | 'claude' | 'chatgpt' | 'deepseek' | 'grok' | 'custom';

// ─── Context Mode ─────────────────────────────────────────────────────────────
export type ContextMode = 'prompt_only' | 'current_chat' | 'full_conversation' | 'manual';

// ─── Benchmark Result ─────────────────────────────────────────────────────────
export const BenchmarkResultSchema = z.object({
  originalPrompt: z.string(),
  geminiPrompt: z.string(),
  claudePrompt: z.string(),
  chatgptPrompt: z.string(),
  recommendation: z.string(),
  strengths: z.record(z.string(), z.string()),
});
export type BenchmarkResult = z.infer<typeof BenchmarkResultSchema>;

// ─── Prompt History Entry ─────────────────────────────────────────────────────
export const HistoryEntrySchema = z.object({
  id: z.string(),
  originalPrompt: z.string(),
  enhancedPrompt: z.string(),
  result: EnhancementResultSchema,
  timestamp: z.number(),
  platform: z.string().optional(),
  tags: z.array(z.string()).default([]),
  isFavorite: z.boolean().default(false),
});
export type HistoryEntry = z.infer<typeof HistoryEntrySchema>;

// ─── Template ─────────────────────────────────────────────────────────────────
export const TemplateSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  category: z.enum(PROMPT_CATEGORIES),
  prompt: z.string(),
  isCustom: z.boolean().default(false),
  tags: z.array(z.string()).default([]),
});
export type Template = z.infer<typeof TemplateSchema>;

// ─── User Settings ────────────────────────────────────────────────────────────
export const UserSettingsSchema = z.object({
  apiKey: z.string().default(''),
  theme: z.enum(['light', 'dark', 'system']).default('system'),
  preferredModel: z.string().default('gemini-3.5-flash-lite'),
  autoEnhance: z.boolean().default(false),
  language: z.string().default('en'),
  keyboardShortcut: z.string().default('Ctrl+Shift+E'),
  provider: z.string().default('gemini'),
  inferenceMode: z.enum(['auto', 'rules', 'cloud']).default('auto'),
  enhancementStyle: z.enum(['concise', 'balanced', 'detailed']).default('balanced'),
  useMemory: z.boolean().default(false),
  enhancementChats: z.record(z.string(), z.string()).default({}),
  onboardingDone: z.boolean().default(false),
  targetProfile: z.string().default('gemini'),
  developerMode: z.boolean().default(false),
  safetyChecksEnabled: z.boolean().default(true),
  contextMode: z.string().default('prompt_only'),
  quickEnhanceMode: z.enum(['replace', 'preview']).default('replace'),
  providerKeys: z.record(z.string(), z.string()).default({
    gemini: '',
    openrouter: '',
    groq: '',
    openai: '',
    anthropic: '',
  }),
  providerModels: z.record(z.string(), z.string()).default({
    gemini: 'gemini-3.5-flash-lite',
    openrouter: 'google/gemini-3.5-flash-lite',
    groq: 'llama-3.3-70b-versatile',
    openai: 'gpt-4o-mini',
    anthropic: 'claude-haiku-4-5-20251001',
  }),
});
export type UserSettings = z.infer<typeof UserSettingsSchema>;

// ─── App State ────────────────────────────────────────────────────────────────
export type EnhancementStatus = 'idle' | 'loading' | 'success' | 'error';

export interface AppState {
  status: EnhancementStatus;
  currentPrompt: string;
  result: EnhancementResult | null;
  error: string | null;
}

// ─── Category Meta ────────────────────────────────────────────────────────────
export interface CategoryMeta {
  id: PromptCategory;
  label: string;
  icon: string;
  color: string;
}

export const CATEGORY_META: Record<string, CategoryMeta> = {
  coding: { id: 'coding', label: 'Coding', icon: '💻', color: '#4285F4' },
  debugging: { id: 'debugging', label: 'Debugging', icon: '🐛', color: '#EA4335' },
  'ai-agents': { id: 'ai-agents', label: 'AI Agents', icon: '🤖', color: '#9333EA' },
  'image-generation': { id: 'image-generation', label: 'Image Gen', icon: '🎨', color: '#EC4899' },
  'video-generation': { id: 'video-generation', label: 'Video Gen', icon: '🎬', color: '#F97316' },
  'academic-writing': { id: 'academic-writing', label: 'Academic', icon: '📚', color: '#6366F1' },
  resume: { id: 'resume', label: 'Resume', icon: '📄', color: '#14B8A6' },
  linkedin: { id: 'linkedin', label: 'LinkedIn', icon: '💼', color: '#0077B5' },
  email: { id: 'email', label: 'Email', icon: '✉️', color: '#34A853' },
  marketing: { id: 'marketing', label: 'Marketing', icon: '📣', color: '#FBBC05' },
  seo: { id: 'seo', label: 'SEO', icon: '🔍', color: '#059669' },
  'social-media': { id: 'social-media', label: 'Social Media', icon: '📱', color: '#8B5CF6' },
  business: { id: 'business', label: 'Business', icon: '🏢', color: '#1D4ED8' },
  'startup-pitch': { id: 'startup-pitch', label: 'Startup Pitch', icon: '🚀', color: '#DC2626' },
  research: { id: 'research', label: 'Research', icon: '🔬', color: '#7C3AED' },
  translation: { id: 'translation', label: 'Translation', icon: '🌐', color: '#0891B2' },
  cybersecurity: { id: 'cybersecurity', label: 'Cybersecurity', icon: '🔐', color: '#374151' },
  mathematics: { id: 'mathematics', label: 'Mathematics', icon: '📐', color: '#D97706' },
  'data-science': { id: 'data-science', label: 'Data Science', icon: '📊', color: '#2563EB' },
  writing: { id: 'writing', label: 'Writing', icon: '✍️', color: '#B45309' },
  general: { id: 'general', label: 'General', icon: '⚡', color: '#6B7280' },
};

// ─── v2.1 Types ──────────────────────────────────────────────────────────
export const AnalyticsEntrySchema = z.object({
  id: z.string(),
  date: z.string(),
  platform: z.string(),
  provider: z.string(),
  action: z.string(),
  category: z.string(),
  qualityScore: z.number(),
  improved: z.boolean(),
  interviewUsed: z.boolean(),
});
export type AnalyticsEntry = z.infer<typeof AnalyticsEntrySchema>;

export const InterviewPreferencesSchema = z.record(
  z.string(),
  z.record(z.string(), z.string())
);
export type InterviewPreferences = z.infer<typeof InterviewPreferencesSchema>;

export const WidgetPositionSchema = z.object({
  top: z.number().optional(),
  left: z.number().optional(),
  right: z.number().optional(),
  bottom: z.number().optional(),
});
export type WidgetPosition = z.infer<typeof WidgetPositionSchema>;
