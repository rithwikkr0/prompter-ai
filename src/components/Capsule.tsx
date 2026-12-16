import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { storage } from '../storage';
import { EMPTY_CAPSULE, formatCapsule } from '../utils/capsule';
import { copyToClipboard } from '../utils/nanoid';

const fields = [
  ['goal', 'Goal', 400],
  ['decisions', 'Decisions and constraints', 1200],
  ['context', 'Selected context', 3600],
  ['nextStep', 'Next step', 500],
] as const;

export function Capsule({ initiallyOpen = false }: { initiallyOpen?: boolean }) {
  const [capsule, setCapsule] = useState(EMPTY_CAPSULE);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const preview = formatCapsule(capsule);

  useEffect(() => {
    let active = true;
    storage.getCapsule().then((saved) => {
      if (active) setCapsule(saved);
    }, () => {
      if (active) toast.error('Could not load the saved Capsule.');
    }).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  function canUseCapsule() {
    if (!globalThis.PrompterLocalEngine.containsSensitiveData(preview)) return true;
    toast.error('Possible credentials detected. Remove them from the Capsule first.');
    return false;
  }

  async function save() {
    if (!canUseCapsule()) return;
    setSaving(true);
    try {
      await storage.saveCapsule(capsule);
      toast.success(preview ? 'Capsule saved on this device.' : 'Saved Capsule cleared.');
    } catch {
      toast.error('Could not save the Capsule.');
    } finally {
      setSaving(false);
    }
  }

  async function copy() {
    if (!canUseCapsule()) return;
    if (await copyToClipboard(preview)) toast.success('Capsule copied. Paste it into the new chat and review before sending.');
    else toast.error('Could not copy the Capsule. Select the preview text to copy it.');
  }

  return (
    <details open={initiallyOpen || undefined} className="glass-card-static p-4">
      <summary className="cursor-pointer font-semibold text-sm">Capsule · Continue in a new chat</summary>
      <div className="mt-3 space-y-3">
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          Keep the goal, important decisions, and next step. Paste only the conversation excerpts the new chat needs.
        </p>
        <fieldset disabled={!ready || saving} className="space-y-3">
          {fields.map(([key, label, limit]) => (
            <label className="block text-sm" key={key}>
              {label}
              <textarea className="input-field mt-1" rows={key === 'context' ? 4 : 2}
                maxLength={limit} value={capsule[key]}
                onChange={(event) => setCapsule({ ...capsule, [key]: event.target.value })} />
            </label>
          ))}
          {preview && <label className="block text-sm">
            Capsule preview · {preview.length.toLocaleString()} characters
            <textarea className="input-field mt-1" rows={5} value={preview} readOnly />
          </label>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" disabled={!preview} onClick={() => void copy()}>Copy Capsule</button>
            <button type="button" className="btn-secondary" onClick={() => void save()}>Save Capsule locally</button>
            <button type="button" className="btn-secondary" disabled={!preview} onClick={() => setCapsule(EMPTY_CAPSULE)}>Clear fields</button>
          </div>
        </fieldset>
        {preview && <nav aria-label="Continue in a new chat" className="flex flex-wrap gap-3 text-sm">
          <a className="btn-secondary" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Open ChatGPT</a>
          <a className="btn-secondary" href="https://gemini.google.com/app" target="_blank" rel="noopener noreferrer">Open Gemini</a>
          <a className="btn-secondary" href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">Open Claude</a>
        </nav>}
      </div>
    </details>
  );
}
