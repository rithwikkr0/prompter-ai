import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { HelpCircle, ChevronDown, ChevronUp, BookOpen, AlertTriangle, ShieldCheck, Mail } from 'lucide-react';

interface FaqItem {
  q: string;
  a: string;
}

export function HelpPage() {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const faqs: FaqItem[] = [
    {
      q: 'How does Prompter AI work?',
      a: 'Use the floating button on a supported AI chat or open the extension dashboard. You can review the suggested rewrite, then copy it or replace the draft in the chat.'
    },
    {
      q: 'Where are my API keys stored?',
      a: 'Optional API keys are stored in local extension storage. Cloud requests and connection tests send the key to your selected provider.'
    },
    {
      q: 'Which AI platforms are currently supported?',
      a: 'The floating assistant is available on ChatGPT, Gemini, Claude, Perplexity, Microsoft Copilot, and Grok. Available context depends on what the conversation currently displays.'
    },
    {
      q: 'What is Smart Interview Mode?',
      a: 'Prompter AI asks a question when an essential detail is missing. You can choose an option, type your own answer, or skip straight to enhancement.'
    },
    {
      q: 'Can I use this extension for free?',
      a: 'The extension is free and open-source. Automatic mode uses Chrome’s on-device AI when available and local rules otherwise. Cloud mode is optional and follows your chosen provider’s pricing.'
    },
    {
      q: 'The floating button did not show up, what should I do?',
      a: 'Make sure the extension is active on a supported page. Refresh the page once. If you are using a custom browser context or a browser page that was already open when the extension was installed, reload it so the scripts can initialize correctly.'
    }
  ];

  return (
    <div className="w-full max-w-2xl mx-auto space-y-6">
      {/* Header */}
      <motion.div initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-2xl font-bold mb-1" style={{ color: 'var(--text-primary)' }}>
          Help & <span className="gradient-text">Support</span>
        </h1>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Troubleshooting, documentation, and answers to frequently asked questions
        </p>
      </motion.div>

      {/* Troubleshooting Alert */}
      <div className="p-4 rounded-2xl flex gap-3 items-start border border-amber-500/20 bg-amber-500/5 text-amber-300">
        <AlertTriangle size={18} className="shrink-0 mt-0.5" />
        <div className="text-xs space-y-1">
          <span className="font-bold block text-amber-200">On-device AI setup</span>
          <p className="leading-relaxed">
            Open Settings to check device support and, if available, set up Chrome’s model. You can start enhancing immediately with local rules.
          </p>
        </div>
      </div>

      {/* FAQ Section */}
      <div className="glass-card-static p-5 space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center bg-blue-500/10 text-blue-500">
            <HelpCircle size={16} />
          </div>
          <h2 className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>Frequently Asked Questions</h2>
        </div>

        <div className="space-y-2.5">
          {faqs.map((faq, index) => {
            const isOpen = openIndex === index;
            return (
              <div
                key={index}
                className="rounded-2xl border border-slate-700/10 transition-colors"
                style={{ background: 'var(--bg-muted)' }}
              >
                <button
                  onClick={() => setOpenIndex(isOpen ? null : index)}
                  className="w-full flex items-center justify-between p-4 text-left font-semibold text-xs text-slate-200"
                >
                  <span>{faq.q}</span>
                  {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="overflow-hidden"
                    >
                      <p className="px-4 pb-4 text-xs leading-relaxed text-slate-400 border-t border-slate-700/10 pt-3">
                        {faq.a}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
