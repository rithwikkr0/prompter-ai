const context = new URLSearchParams(location.search).get('context');
if (context === 'tab' || context === 'sidepanel' || location.hash.includes('onboarding')) {
  document.documentElement.classList.add('pf-full-mode');
}
