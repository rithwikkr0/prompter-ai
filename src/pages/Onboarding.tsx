import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Cpu, Palette, Rocket, Check, ChevronRight, Sparkles } from 'lucide-react';
import { useSettings } from '../contexts';

const STEPS = [
  { id: 'welcome', icon: Sparkles, label: 'Welcome' },
  { id: 'local', icon: Cpu, label: 'AI engine' },
  { id: 'theme', icon: Palette, label: 'Theme' },
  { id: 'done', icon: Rocket, label: 'Ready!' },
];

export function OnboardingPage() {
  const navigate = useNavigate();
  const { settings, updateSettings } = useSettings();
  const [step, setStep] = useState(0);
  const handleFinish = async () => {
    await updateSettings({ onboardingDone: true });
    navigate('/');
  };

  const slideVariants = {
    enter: { opacity: 0, x: 40, scale: 0.97 },
    center: { opacity: 1, x: 0, scale: 1 },
    exit: { opacity: 0, x: -40, scale: 0.97 },
  };

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center p-6 relative overflow-hidden"
      style={{ background: 'var(--bg-app)' }}
    >
      {/* Background glow orbs */}
      <div className="bg-orb w-80 h-80 -top-20 -left-20" style={{ background: '#4285F4' }} />
      <div className="bg-orb w-64 h-64 bottom-0 right-0" style={{ background: '#9333EA', animationDelay: '3s' }} />

      {/* Step dots */}
      <div className="flex items-center gap-3 mb-8 z-10">
        {STEPS.map((s, i) => (
          <div key={s.id} className="flex items-center gap-3">
            <div className={`step-dot ${i < step ? 'done' : i === step ? 'active' : ''}`} />
            {i < STEPS.length - 1 && (
              <div
                className="h-px w-10 transition-all duration-500"
                style={{ background: i < step ? '#34A853' : 'var(--border)' }}
              />
            )}
          </div>
        ))}
      </div>

      {/* Card */}
      <div className="glass-card-static w-full max-w-sm p-8 z-10 relative overflow-hidden">
        {/* Top aurora strip */}
        <div className="absolute top-0 left-0 right-0 h-0.5 aurora-gradient" />

        <AnimatePresence mode="wait">
          {/* Step 0: Welcome */}
          {step === 0 && (
            <motion.div
              key="welcome"
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
            >
              <div className="text-center mb-6">
                <div
                  className="w-20 h-20 rounded-3xl mx-auto mb-4 flex items-center justify-center text-4xl"
                  style={{ background: 'linear-gradient(135deg, #4285F4, #9333EA)' }}
                >
                  ✨
                </div>
                <h1 className="text-2xl font-bold mb-2 gradient-text">Welcome to Prompter AI</h1>
                <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                  The AI-powered prompt engineering assistant for Google Gemini, ChatGPT, Claude, Perplexity, Copilot, and Grok.
                </p>
              </div>

              <div className="space-y-3 mb-6">
                {[
                  { icon: '✨', text: 'Enhance prompts with one click' },
                  { icon: '🔍', text: 'Analyze prompt quality score' },
                  { icon: '🔄', text: 'Rewrite prompts for any AI model' },
                  { icon: '⌨️', text: 'Keyboard shortcut: Ctrl+Shift+E' },
                ].map(({ icon, text }) => (
                  <div key={text} className="flex items-center gap-3">
                    <span className="text-lg">{icon}</span>
                    <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>{text}</span>
                  </div>
                ))}
              </div>

              <button className="btn-primary w-full" onClick={() => setStep(1)}>
                Get Started <ChevronRight size={16} />
              </button>
            </motion.div>
          )}

          {step === 1 && (
            <motion.div key="local" variants={slideVariants} initial="enter" animate="center" exit="exit">
              <div className="mb-6">
                <div className="w-12 h-12 rounded-2xl mb-4 flex items-center justify-center"
                  style={{ background: 'linear-gradient(135deg, rgba(66,133,244,0.2), rgba(147,51,234,0.2))' }}>
                  <Cpu size={22} className="text-primary-500" />
                </div>
                <h2 className="text-xl font-bold mb-1" style={{ color: 'var(--text-primary)' }}>Free local enhancement</h2>
                <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                  Prompter AI uses Chrome's on-device model when available and local rules otherwise. Set up the Chrome model or connect an optional cloud provider in Settings.
                </p>
              </div>
              <button className="btn-primary w-full" onClick={() => setStep(2)}>
                Continue without a key <ChevronRight size={16} />
              </button>
            </motion.div>
          )}

          {/* Step 2: Theme */}
          {step === 2 && (
            <motion.div
              key="theme"
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
            >
              <div className="mb-6">
                <div className="w-12 h-12 rounded-2xl mb-4 flex items-center justify-center"
                  style={{ background: 'linear-gradient(135deg, rgba(66,133,244,0.2), rgba(147,51,234,0.2))' }}>
                  <Palette size={22} className="text-primary-500" />
                </div>
                <h2 className="text-xl font-bold mb-1" style={{ color: 'var(--text-primary)' }}>
                  Choose Your Theme
                </h2>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Customize the appearance of the popup.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 mb-6">
                {(['light', 'system', 'dark'] as const).map((theme) => (
                  <button
                    key={theme}
                    className="p-4 rounded-2xl border transition-all text-center"
                    style={{
                      background: settings.theme === theme ? 'rgba(66,133,244,0.08)' : 'var(--bg-muted)',
                      borderColor: settings.theme === theme ? '#4285F4' : 'var(--border)',
                    }}
                    onClick={() => updateSettings({ theme })}
                  >
                    <div className="text-xl mb-1">
                      {theme === 'light' ? '☀️' : theme === 'dark' ? '🌙' : '🖥️'}
                    </div>
                    <div className="text-xs font-semibold capitalize" style={{
                      color: settings.theme === theme ? '#4285F4' : 'var(--text-secondary)',
                    }}>{theme}</div>
                    {settings.theme === theme && (
                      <Check size={12} className="mx-auto mt-1 text-primary-500" />
                    )}
                  </button>
                ))}
              </div>

              <button className="btn-primary w-full" onClick={() => setStep(3)}>
                Continue <ChevronRight size={16} />
              </button>
            </motion.div>
          )}

          {/* Step 3: Done */}
          {step === 3 && (
            <motion.div
              key="done"
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
              className="text-center"
            >
              <motion.div
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', damping: 15, stiffness: 200, delay: 0.1 }}
                className="w-20 h-20 rounded-3xl mx-auto mb-4 flex items-center justify-center text-4xl"
                style={{ background: 'linear-gradient(135deg, #34A853, #059669)' }}
              >
                🚀
              </motion.div>
              <h2 className="text-2xl font-bold mb-2" style={{ color: 'var(--text-primary)' }}>
                You're all set!
              </h2>
              <p className="text-sm mb-6" style={{ color: 'var(--text-secondary)' }}>
                {typeof (globalThis as unknown as { chrome?: { runtime?: { sendMessage?: unknown } } }).chrome?.runtime?.sendMessage === 'function'
                  ? <>Navigate to any AI platform, type a prompt, and click the <strong>✨</strong> floating button to enhance it instantly.</>
                  : <>Type your prompt in the Dashboard, click <strong>Enhance</strong>, and copy the improved result into any AI platform.</>
                }
              </p>

              <div className="glass-card-static p-4 mb-6 text-left space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider mb-3" style={{ color: 'var(--text-muted)' }}>
                  Quick shortcuts
                </p>
                {(typeof (globalThis as unknown as { chrome?: { runtime?: { sendMessage?: unknown } } }).chrome?.runtime?.sendMessage === 'function'
                  ? [
                      { key: 'Ctrl+Shift+E', action: 'Enhance current prompt' },
                      { key: 'Right-click', action: 'Enhance / Rewrite / Analyze' },
                      { key: '✨ button', action: 'Click to enhance, right-click for more' },
                    ]
                  : [
                      { key: 'Ctrl+K', action: 'Open command palette' },
                      { key: 'Enter / Button', action: 'Enhance your prompt' },
                      { key: 'Settings', action: 'Configure API keys & models' },
                    ]
                ).map(({ key, action }) => (
                  <div key={key} className="flex items-center justify-between">
                    <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>{action}</span>
                    <code className="text-xs px-2 py-0.5 rounded-lg font-mono"
                      style={{ background: 'var(--bg-muted)', color: 'var(--text-primary)' }}>{key}</code>
                  </div>
                ))}
              </div>

              <button className="btn-success w-full" onClick={handleFinish}>
                <Rocket size={16} /> Open Dashboard
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Version tag */}
      <p className="mt-6 text-xs z-10" style={{ color: 'var(--text-muted)' }}>
        Prompter AI · Rithwik K R
      </p>
    </div>
  );
}
