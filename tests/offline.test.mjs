import assert from 'node:assert/strict';
import test from 'node:test';
import '../extension/local-engine.js';

const cases = [
  ['Hi'], ['Thanks!'], ['What is gravity?'], ['こんにちは'],
  ['Escribe una carta formal'], ['Résumé ce texte en français.'],
  ['日本語で質問に答えてください。'], ['Hola'], ['Explain photosynthesis for Grade 6'],
  ['Improve this', '', '?referent'], ['Explain this error', '', '?referent'],
  ['Fix my code', '', '?reproduction'],
  ['Improve this', 'The preceding draft is an introduction to composting.', 'conversation'],
  ['Continue the previous discussion', 'Previous topic: a React data table.', 'conversation'],
  ['Summarize the selected text', 'Selection: local libraries offer evening classes.', 'conversation'],
  ['Write a professional email', '', 'facts'], ['Draft an email declining a vendor offer.', '', 'facts'],
  ['Write an email requesting an extension without claiming illness.', '', 'facts'],
  ['Build a React dashboard', '', 'verify'], ['Fix the overflow bug in React and keep existing styles.', '', 'cause'],
  ['Debug ESP32 startup on battery power.', '', 'cause'], ['Create an Android application', '', 'verify'],
  ['Build a Unity game', '', 'verify'], ['Generate a detailed technical implementation plan.', '', 'steps'],
  ['Give me a prompt for Antigravity.', '', 'placeholder'],
  ['Research municipal composting using primary sources.', '', 'evidence'],
  ['Compare long-term outcomes of two education policies.', '', 'evidence'],
  ['Write a short story about a river and use only first person.'],
  ['Draft a concise business memo for staff.'],
  ['Translate the following into Spanish: See you on Monday.'],
  ['Analyze quarterly revenue and show only the supplied figures.'],
  ['Build a Python CSV importer. ' + 'Preserve each input record and retain the specified column names. '.repeat(100), '', 'verify'],
];

for (const [prompt, conversationContext, expected] of cases) {
  test('offline acceptance: ' + prompt.slice(0, 80), () => {
    const result = globalThis.PrompterLocalEngine.ruleBasedEnhancement({ prompt, conversationContext });
    const original = prompt.trim();
    assert.equal(result.engine, 'rules');
    assert.ok(result.enhancedPrompt.startsWith(original));
    const added = result.enhancedPrompt.slice(original.length);
    if (!expected || expected.startsWith('?')) {
      assert.equal(added, '');
      assert.deepEqual(result.interviewQuestions.map(question => question.id), expected ? [expected.slice(1)] : []);
    } else {
      assert.equal(result.interviewQuestions.length, 0);
      assert.match(added, new RegExp(expected, 'i'));
    }
  });
}
