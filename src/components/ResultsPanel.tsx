import { useState } from 'react';
import { toast } from 'sonner';
import { motion } from 'framer-motion';
import type { Variants } from 'framer-motion';
import {
  Copy, Check, Download, Save,
  BarChart2, AlertTriangle, Lightbulb, Wand2, ArrowUpRight,
} from 'lucide-react';
import { copyToClipboard, downloadFile, scoreToColor } from '../utils/nanoid';
import { CircularScore, ScoreSkeleton } from './CircularScore';
import { CATEGORY_META } from '../types';
import type { EnhancementResult } from '../types';
import { useEnhancement } from '../contexts';
import { engineLabels } from '../ai/gemini';
import { storage } from '../storage';
import { nanoid } from '../utils/nanoid';

const container: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.08 } },
};

const item: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 300, damping: 28 } },
};

/* ─── Skeleton for result panels ─────────────────────────────────────────────── */
export function ResultSkeleton() {
  return (
    <motion.div
      className="space-y-4"
      variants={container}
      initial="hidden"
      animate="show"
    >
      {/* Score + Intent row */}
      <motion.div variants={item} className="glass-card-static p-5 flex gap-6">
        <ScoreSkeleton />
        <div className="flex-1 space-y-3 mt-2">
          <div className="skeleton h-5 w-32" />
          <div className="skeleton h-7 w-24 rounded-full" />
          <div className="skeleton h-4 w-48" />
        </div>
      </motion.div>
      {/* Missing context */}
      <motion.div variants={item} className="glass-card-static p-5 space-y-3">
        <div className="skeleton h-4 w-36" />
        <div className="flex gap-2">
          {[80, 100, 72].map((w, i) => <div key={i} className="skeleton h-7 rounded-full" style={{ width: w }} />)}
        </div>
      </motion.div>
      {/* Improvements */}
      <motion.div variants={item} className="glass-card-static p-5 space-y-3">
        <div className="skeleton h-4 w-28" />
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="skeleton w-8 h-8 rounded-xl shrink-0" />
            <div className="flex-1 space-y-1.5">
              <div className="skeleton h-3.5 w-24" />
              <div className="skeleton h-3 w-full" />
            </div>
          </div>
        ))}
      </motion.div>
      {/* Enhanced prompt */}
      <motion.div variants={item} className="glass-card-static p-5 space-y-3">
        <div className="skeleton h-4 w-36" />
        <div className="skeleton h-40 w-full rounded-2xl" />
      </motion.div>
    </motion.div>
  );
}

/* ─── Enhanced Prompt Card ────────────────────────────────────────────────────── */
function EnhancedPromptCard({ result, originalPrompt }: { result: EnhancementResult; originalPrompt: string }) {
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [format, setFormat] = useState('md');
  const { setPrompt } = useEnhancement();

  const handleCopy = async () => {
    if (!await copyToClipboard(result.enhancedPrompt)) {
      toast.error('Clipboard access failed. Select the prompt to copy it manually.');
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSave = async () => {
    if ([originalPrompt, result.enhancedPrompt].some((prompt) => globalThis.PrompterLocalEngine.containsSensitiveData(prompt))) {
      toast.error('Remove possible credentials before saving this prompt.');
      return;
    }
    try {
      const history = await storage.getHistory();
      if (!history.some((entry) => entry.originalPrompt === originalPrompt && entry.enhancedPrompt === result.enhancedPrompt)) {
        await storage.addHistoryEntry({
          id: nanoid(), originalPrompt, enhancedPrompt: result.enhancedPrompt, result, timestamp: Date.now(),
          tags: [result.intent.category], isFavorite: false,
        });
      }
    } catch {
      toast.error('Could not save this prompt. Try again.');
      return;
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleExport = () => {
    const name = 'prompter-' + Date.now();
    if (format === 'json') {
      downloadFile(JSON.stringify({ originalPrompt, result }, null, 2), name + '.json', 'application/json');
    } else if (format === 'txt') {
      downloadFile(result.enhancedPrompt, name + '.txt');
    } else if (format === 'pdf') {
      const printWindow = window.open('', '_blank');
      if (!printWindow) {
        toast.error('Allow pop-ups to open the print-to-PDF view.');
        return;
      }
      printWindow.opener = null;
      const doc = printWindow.document;
      doc.title = 'Prompter AI · Enhanced Prompt';
      const heading = doc.createElement('h1');
      heading.textContent = 'Enhanced Prompt';
      const content = doc.createElement('pre');
      content.textContent = result.enhancedPrompt;
      content.style.whiteSpace = 'pre-wrap';
      content.style.overflowWrap = 'anywhere';
      doc.body.append(heading, content);
      printWindow.focus();
      printWindow.print();
    } else {
      const content = `# Enhanced Prompt\n\n## Original\n${originalPrompt}\n\n## Enhanced\n${result.enhancedPrompt}\n\n## Explanation\n${result.explanation}`;
      downloadFile(content, name + '.md', 'text/markdown');
    }
  };

  return (
    <motion.div variants={item} className="glass-card-static p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center"
            style={{ background: 'linear-gradient(135deg, rgba(52,168,83,0.15), rgba(16,163,127,0.15))' }}>
            <Wand2 size={15} className="text-success" />
          </div>
          <h3 className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>Enhanced Prompt</h3>
        </div>
        <span className="badge badge-success">Ready</span>
      </div>

      <textarea
        aria-label="Enhanced prompt"
        className="input-field min-h-40 font-mono text-xs leading-relaxed"
        value={result.enhancedPrompt}
        readOnly
      />

      {/* Explanation */}
      <div className="p-3 rounded-xl" style={{ background: 'rgba(66,133,244,0.06)', border: '1px solid rgba(66,133,244,0.12)' }}>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          <span className="font-semibold text-primary-500">Why it's better: </span>
          {result.explanation}
        </p>
      </div>

      {/* Action buttons */}
      <div className="flex items-center gap-2 flex-wrap">
        <button className="btn-primary" onClick={handleCopy}>
          {copied ? <><Check size={15} /> Copied!</> : <><Copy size={15} /> Copy</>}
        </button>
        <button className="btn-secondary" onClick={() => setPrompt(result.enhancedPrompt)}>
          <ArrowUpRight size={15} /> Use This
        </button>
        <button className="btn-secondary" onClick={handleSave}>
          {saved ? <><Check size={15} /> Saved!</> : <><Save size={15} /> Save</>}
        </button>
        <select className="btn-secondary" aria-label="Export format" value={format}
          onChange={(event) => setFormat(event.target.value)}>
          <option value="md">Markdown</option>
          <option value="txt">Text</option>
          <option value="json">JSON</option>
          <option value="pdf">Print / PDF</option>
        </select>
        <button className="btn-ghost" onClick={handleExport}>
          <Download size={15} /> Export
        </button>
      </div>
    </motion.div>
  );
}

/* ─── Results Panel ──────────────────────────────────────────────────────────── */
function Interview({ result, original }: { result: EnhancementResult; original: string }) {
  const { enhance } = useEnhancement();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [hidden, setHidden] = useState(false);
  const questions = result.interviewQuestions || [];
  const details = questions.flatMap(({ id, question }) => answers[id]?.trim() ? [question + ' ' + answers[id].trim()] : []);
  const draft = details.length ? original + '\n\n' + details.join('\n') : original;
  if (hidden || !questions.length) return null;
  return (
    <motion.section variants={item} className="glass-card-static p-5 space-y-4" aria-labelledby="prompt-interview-title">
      <h3 id="prompt-interview-title" className="font-semibold">Prompt interview</h3>
      {questions.map(({ id, question, options, aiRecommended }) => (
        <fieldset key={id} className="space-y-2">
          <legend className="text-sm font-semibold mb-2">{question}</legend>
          <div className="flex flex-wrap gap-2">
            {options.map((option) => (
              <button key={option} className="btn-secondary text-xs" aria-pressed={answers[id] === option}
                onClick={() => setAnswers((previous) => ({ ...previous, [id]: option }))}>
                {option}{aiRecommended === option ? ' (suggested)' : ''}
              </button>
            ))}
          </div>
          <label className="block text-xs">
            Your answer
            <input className="input-field mt-1" value={answers[id] || ''} maxLength={1000}
              onChange={(event) => setAnswers((previous) => ({ ...previous, [id]: event.target.value }))} />
          </label>
        </fieldset>
      ))}
      {details.length > 0 && <p className="whitespace-pre-wrap break-words text-xs">{draft}</p>}
      <div className="flex gap-2 flex-wrap">
        <button className="btn-primary" onClick={() => void enhance({ prompt: draft, skipInterview: true })}>Enhance with answers</button>
        <button className="btn-secondary" onClick={() => void enhance({ skipInterview: true })}>Skip interview</button>
        <button className="btn-ghost" onClick={() => setHidden(true)}>Cancel interview</button>
      </div>
    </motion.section>
  );
}

export function ResultsPanel() {
  const { state } = useEnhancement();

  if (state.status === 'loading') return <ResultSkeleton />;
  if (!state.result || state.status !== 'success') return null;

  const { result, currentPrompt } = state;
  const categoryMeta = CATEGORY_META[result.intent.category] ?? CATEGORY_META['general'];
  const scoreColor = scoreToColor(result.qualityScore);

  return (
    <motion.div
      className="space-y-4"
      variants={container}
      initial="hidden"
      animate="show"
    >
      {/* Score + Intent */}
      <motion.div variants={item} className="glass-card-static p-5">
        {result.engine && (
          <p className="text-xs mb-3" style={{ color: 'var(--text-secondary)' }} role="status">
            {engineLabels[result.engine]}{result.engineNotice ? ' · ' + result.engineNotice : ''}
          </p>
        )}
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex flex-col items-center">
            <CircularScore score={result.qualityScore} size={110} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-3">
              <BarChart2 size={15} style={{ color: 'var(--text-muted)' }} />
              <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                Detected Intent
              </span>
            </div>
            <div className="flex items-center gap-2 mb-3 flex-wrap">
              <span className="text-xl">{categoryMeta.icon}</span>
              <span className="font-bold text-base" style={{ color: 'var(--text-primary)' }}>
                {result.intent.label}
              </span>
              <span className="badge badge-primary">{result.intent.confidence}% confidence</span>
            </div>
            <div className="w-full rounded-full h-2 mb-1" style={{ background: 'var(--bg-muted)' }}>
              <motion.div
                className="h-2 rounded-full"
                style={{ background: categoryMeta.color }}
                initial={{ width: 0 }}
                animate={{ width: `${result.intent.confidence}%` }}
                transition={{ duration: 1, delay: 0.3, ease: [0.4, 0, 0.2, 1] }}
              />
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              Quality: <span style={{ color: scoreColor, fontWeight: 600 }}>{result.qualityScore}/100</span>
              {result.confidenceScore !== undefined && (
                <span className="ml-3">
                  Reasoning Confidence: <span style={{ color: '#34A853', fontWeight: 600 }}>{result.confidenceScore}%</span>
                </span>
              )}
            </p>
          </div>
        </div>
      </motion.div>

      {result.scoreBreakdown && (
        <motion.section variants={item} className="glass-card-static p-5">
          <h3 className="font-semibold text-sm mb-3">Prompt quality breakdown</h3>
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            {Object.entries(result.scoreBreakdown).map(([axis, score]) => (
              <div key={axis}>
                <dt className="capitalize" style={{ color: 'var(--text-muted)' }}>
                  {axis === 'outputFormat' ? 'Output format' : axis}
                </dt>
                <dd className="font-semibold">{score}/100</dd>
              </div>
            ))}
          </dl>
        </motion.section>
      )}

      <Interview key={currentPrompt} result={result} original={currentPrompt} />

      {/* Recognized Tech Entities */}
      {result.entitiesDetected && result.entitiesDetected.length > 0 && (
        <motion.div variants={item} className="glass-card-static p-4">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xs">⚡</span>
            <h3 className="font-semibold text-xs uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Recognized Entities (NER)
            </h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {result.entitiesDetected.map((entity) => (
              <span
                key={entity}
                className="text-xs px-2.5 py-1 rounded-lg font-mono font-semibold"
                style={{
                  background: 'rgba(66, 133, 244, 0.1)',
                  color: '#60a5fa',
                  border: '1px solid rgba(66, 133, 244, 0.2)',
                }}
              >
                {entity}
              </span>
            ))}
          </div>
        </motion.div>
      )}

      {/* Assumptions Used */}
      {result.assumptions && result.assumptions.length > 0 && (
        <motion.div variants={item} className="glass-card-static p-5">
          <div className="flex items-center gap-2 mb-3">
            <Check size={15} style={{ color: '#34A853' }} />
            <h3 className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
              Assumptions Used (Contextual Reasoning)
            </h3>
            <span className="badge badge-success ml-auto">No Interruption Needed</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {result.assumptions.map((asm, i) => (
              <div
                key={i}
                className="flex items-center gap-2 text-xs p-2.5 rounded-xl font-medium"
                style={{
                  background: 'rgba(52, 168, 83, 0.08)',
                  color: 'var(--text-primary)',
                  border: '1px solid rgba(52, 168, 83, 0.15)',
                }}
              >
                <span className="text-success font-bold">✓</span>
                <span>{asm.replace(/^✓\s*/, '')}</span>
              </div>
            ))}
          </div>
        </motion.div>
      )}

      {/* Missing Context */}
      {result.missingContext.length > 0 && (
        <motion.div variants={item} className="glass-card-static p-5">
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle size={15} style={{ color: '#FBBC05' }} />
            <h3 className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
              Missing Context
            </h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {result.missingContext.map((ctx) => (
              <span key={ctx} className="badge badge-warning">⚠ {ctx}</span>
            ))}
          </div>
        </motion.div>
      )}

      {/* Improvements */}
      {result.improvements.length > 0 && (
        <motion.div variants={item} className="glass-card-static p-5">
          <div className="flex items-center gap-2 mb-3">
            <Lightbulb size={15} className="text-primary-500" />
            <h3 className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
              Improvements Made
            </h3>
            <span className="badge badge-primary ml-auto">{result.improvements.length}</span>
          </div>
          <div className="space-y-3">
            {result.improvements.map((imp, i) => (
              <motion.div
                key={i}
                className="flex items-start gap-3 p-3 rounded-xl"
                style={{ background: 'var(--bg-muted)' }}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.05 }}
              >
                <span className="text-xl shrink-0">{imp.icon ?? '✨'}</span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>{imp.type}</p>
                  <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{imp.description}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </motion.div>
      )}

      {/* Enhanced Prompt */}
      <EnhancedPromptCard result={result} originalPrompt={currentPrompt} />
    </motion.div>
  );
}
