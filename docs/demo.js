const form = document.querySelector('#demo-form');
const promptInput = document.querySelector('#prompt');
const result = document.querySelector('#result');
const resultLabel = document.querySelector('#result-label');
const output = document.querySelector('#output');

function showResult(prompt, label) {
  resultLabel.textContent = label;
  output.textContent = [
    'Task',
    prompt,
    '',
    'Use the information provided. If a missing detail materially affects the result, state the assumption you make or ask one focused question.',
    '',
    'Put the requested deliverable first, then include any essential context or next steps.',
  ].join('\n');
  result.hidden = false;
}

form.addEventListener('submit', event => {
  event.preventDefault();
  const prompt = promptInput.value.trim();
  if (prompt) showResult(prompt, 'Rule-based output for your prompt');
});

document.querySelector('#sample').addEventListener('click', () => {
  promptInput.value = 'Write a professional email asking to move next Tuesday’s meeting to Wednesday.';
  showResult(promptInput.value, 'Sample prompt · Rule-based output');
});
