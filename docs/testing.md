# Testing

Use Node.js 24 to reproduce the CI environment.

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run package
npx playwright install chromium
npm run test:browser
```

The browser tests load production files extracted from the generated release ZIP. Platform fixtures are controlled HTML pages and do not represent testing on authenticated third-party sites. Before publishing, record the actual versions and results for Chrome, the available Chromium variants and any live platforms tested. Include a capable Chrome device when validating real on-device generation.

See the [release checklist](release.md) for the remaining verification steps.

## 2.3.0 release candidate verification

- Windows 11, Intel Core i7-1365U and 16 GB installed RAM. Production build and TypeScript passed. Lint returned zero errors with non-blocking source warnings. Vite reported a 667 kB main JavaScript chunk. npm audit reported zero known dependency vulnerabilities at validation time.
- All 11 core tests passed on Node.js 24. The archive suite passed in Chromium 160.0.8195.19 using the final 315,328-byte ZIP. It exercised no-key onboarding, application routes, the widget and interview, textarea and contenteditable replacement and undo, unchanged user drafts, multi-tab isolation, offline fallback, and mock cloud responses, rate limits, credentials screening and cancellation.
- Edge 159.0.4402.55 and Brave 159.1.101.63 passed unpacked no-key fixture smoke tests. Anonymous live smoke found both the widget and editor on Gemini, Perplexity and Grok. ChatGPT and Claude returned HTTP 403 in the test session. Copilot redirected to copilot.com and required sign-in.
- One final Chromium run recorded 1,562 ms to first interactive panel click, 235 ms to widget appearance from fixture navigation, and 622 ms from widget click to first rule-based result. The fixture reporter recorded 3.5 MiB used renderer JavaScript heap and 1,279 ms total accumulated main-thread task time. These are single-run fixture observations.
- The staged Pages website loaded at its project base path, including the landing page at 360 px and the standalone editor at 1,180 px. The demo and screenshots worked and the landing page linked to the versioned extension ZIP. Public deployment and remote asset verification are pending.
- The Prompt API reported unavailable on the test machine, whose profile volume had about 18 GB free versus Chrome's documented 22 GB minimum. The on-device model branch was covered with a mock. Real browser-model inference on an eligible Chrome device and authenticated live cloud/provider flows remain unverified.

## Final release acceptance

The 32-prompt offline corpus covers short and long requests, programming, research, business writing, education, multiple languages, ambiguity and visible conversation context. It checks preservation of the original text, clarification behavior, task-specific guidance and the offline engine label. The review fixed missing clarification for “Explain this error” and missing guidance for requests starting with “Research.”

**Real on-device inference status is unverified.** Stable Chrome 159.0.8154.60 reported an unavailable Prompt API model in a clean headless profile. WebGPU exposed an adapter on the Windows 11 system with Intel Iris Xe and 16 GB nominal RAM. The profile volume had 19.7 GB free, below Chrome’s documented 22 GB eligibility threshold. No model download was attempted. [Chrome device requirements](https://developer.chrome.com/docs/ai/get-started)

Authenticated platform and real cloud-provider tests require an authorized session and remain unverified. The verified offline rules engine is the stable release feature.
