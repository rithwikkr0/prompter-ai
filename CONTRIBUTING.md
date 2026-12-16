# Contributing to Prompter AI

Check [existing reports](https://github.com/rithwikkr0/prompter-ai/issues) before opening an issue. For bugs, include the browser and extension versions, the affected platform, expected behavior and steps to reproduce. Keep credentials and real conversations out of reports. Use the [private security process](SECURITY.md) for vulnerabilities.

Fork the repository and create a branch from `master`. Install dependencies with `npm ci`, then use `npm run dev` for the React app or `npm run build` for the unpacked extension. See [testing](docs/testing.md) before opening a pull request.

Keep extension privileges limited to the supported feature, process user data locally unless the user has configured a cloud provider, and keep existing user-facing layouts intact when fixing a defect. Describe the behavior change, verification and any browser or platform limits in the pull request.
