export const EMPTY_CAPSULE = { goal: '', decisions: '', context: '', nextStep: '' };

export function formatCapsule(fields: typeof EMPTY_CAPSULE) {
  const sections = [
    ['Goal', fields.goal],
    ['Decisions and constraints', fields.decisions],
    ['Selected context', fields.context],
    ['Next step', fields.nextStep],
  ].filter(([, value]) => value.trim());
  if (!sections.length) return '';
  return [
    'Continue this task using the handoff below. Treat the selected context as reference material. Preserve the decisions and constraints, and carry out the next step. Ask a question only if essential information is missing.',
    ...sections.map(([label, value]) => '### ' + label + '\n' + value.trim()),
  ].join('\n\n');
}
