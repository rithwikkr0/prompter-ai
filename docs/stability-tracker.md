# Stability tracker

The public 2.4.0 archive is the baseline. The local 2.4.1 branch also contains the widget namespace and theme fixes. No browser-wide cache or user data was cleared.

| ID | Reproduction and cause | Fix location | Verification |
| --- | --- | --- | --- |
| UI-01 | Type a draft and click the old floating icon. Its click handler starts enhancement directly and opens the large result panel. Setup also previously opened a tab on first install. | Content script quick actions and service-worker navigation | Packaged Chromium tests verify the compact menu and compare tab/window/sidebar calls across enhancement. |
| UI-02 | Run the extension shortcut on a page without a responding content script. The worker treated a failed send as a request to open the dashboard. | Service worker command handler | Source audit removes this navigation fallback. The dashboard is available through explicitly selected actions. |
| UI-03 | Return a result while the composer has been edited or replaced. The old flow requires a separate Replace action. | Content script draft and request handling | Exercise automatic replacement, Undo, edits, navigation and failure in the packaged profile. |
| UI-04 | Load a page with legacy widget markup or deny site access. The dashboard can render while the current widget is absent. | Widget namespace and build marker. Site access is documented. | Packaged test mounts legacy markup alongside the candidate. Confirmation in a particular Chrome profile requires permission and reload. |
| UI-05 | Toggle themes with the system set to the opposite mode. Utility classes and widget palette previously used different theme rules. | Theme provider, styles and widget | Packaged checks exercise explicit and system modes and popup widths. |
| UI-06 | Change a setting from one surface, then switch theme in an older dashboard tab. The dashboard saved its stale copy of all settings. | Settings context and storage | The packaged preview remains enabled after a dashboard theme change and its controls stay usable. |
| AI-01 | Trigger clarification or retry rapidly. An unnecessary model availability probe precedes local-only decisions, and repeated messages can restart provider work. | Shared engine and background worker | Existing model simulations, validation tests and request lifecycle regressions. |
| AI-02 | A provider returns an error or conversational preface in the rewrite field. Direct insertion must use only valid prompt text. | Shared model output validation | Unit coverage and draft preservation on request failure. |
| STORE-01 | Upgrade an unpacked extension while existing data and legacy keys are present. A different source path assigns a different extension identity. | Stable storage keys and update instructions | Fresh-profile and same-path upgrade tests. No prompt-result cache or browser-wide reset is needed. |

Native Side Panel is intentionally requested by the toolbar or explicit Open Sidebar action. The browser may require a direct gesture on the toolbar. For an explicit Open Sidebar action only, the dashboard tab is the fallback when Side Panel is unavailable. Dedicated chat opening and submission remain explicit.
