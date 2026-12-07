# Research Workspace — Version D

A research workspace prototype that keeps experiments, training curves, datasets, meeting decisions and project history connected.

**Deployment status:** Source code and the prebuilt static site are uploaded. Pages is currently disabled in this repository to avoid inheriting the account’s personal domain. The static build is ready for deployment under a separate GitHub account or organization.

## GitHub Pages demo

The static demo runs entirely in your browser. You can explore the sample projects, compare training curves, create projects and experiments, register datasets, schedule meetings, edit notes, record decisions and complete action items.

Changes are saved in **this browser's local storage**. They persist across refreshes but are not shared with other people or devices. Clearing the site's browser data restores the original samples. No API keys, live runtime data or credentials are published.

Live Python SDK logging requires the included local Node server. The Pages demo explains this on its API key & SDK page and includes sample curves instead.

## Run the full workspace locally

Requires Node.js 18+ (Node.js 22 is used for deployment).

```bash
git clone https://github.com/JiacongXu666/hci-research-workspace.git
cd hci-research-workspace/web
npm ci
npm run dev
```

Open **http://localhost:5176/**. The API is available under `/api`, with its independent runtime data in `web/server/data/`.

For a local production build:

```bash
npm run build
npm start
```

Open **http://localhost:8788/**.

### Connect the Python SDK

Run these commands from the repository root in another terminal:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install ./sdk
rw login <your-local-API-key> --host http://localhost:5176
python sdk/examples/train_demo.py
```

Copy your local API key from the running app's **API key & SDK** page. The SDK stores its configuration in `~/.research_workspace_d/`; it does not overwrite Version C's configuration. The demo training script logs to the local server, not to GitHub Pages.

## Update the website

GitHub Pages can publish the prebuilt site in `main / docs`. Publishing is currently disabled for this repository. Source code and the matching static site are kept together in this repository, so GitHub does not need to run Node or an API server.

After a separate deployment repository is configured, update its site with one command from that repository’s root:

```bash
npm --prefix web run deploy
```

This type-checks and builds the Pages version, updates `docs/`, commits your repository changes and pushes `main`. If Pages is enabled on that deployment repository, GitHub publishes the update automatically. Run this command when you are ready to publish your changes.

In the chosen deployment repository, use **Settings → Pages → Deploy from a branch → main → /docs**. The **Actions** tab shows the publishing result. Keep Pages disabled on this repository while its account’s personal site uses a custom domain: GitHub automatically inherits that domain for project sites. See [GitHub’s domain inheritance documentation](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/about-custom-domains-and-github-pages#using-a-custom-domain-across-multiple-repositories).

To build and preview the Pages version locally:

```bash
cd web
npm ci
npm run build:pages
npm run preview -- --mode pages
```

The preview opens under `/hci-research-workspace/`. `build:pages` creates sanitized, deterministic sample data from the original seed; it never reads or publishes `server/data/`.

## HCI improvements in Version D

- **Actionable overview:** pending research decisions, training alerts and personal action items appear before project totals. Meeting cards and project progress nodes open the corresponding records.
- **Calmer timeline:** the subway map retains experiment lineage; neutral decision cards use small status accents, filters include counts, and the full map key expands on demand. Meeting cards have explicit scroll controls.
- **Experiment summaries:** training status, latest metric, parent reference and research decision appear together. Parent step information makes comparisons between different training stages explicit. Configuration is collapsed by default.
- **Responsive lists:** core/all-column controls and horizontal scrolling prevent clipped data. Below 900px, project navigation becomes a keyboard-accessible drawer.
- **Predictable input:** text fields accept normal typing; examples require an explicit action. Recording a decision requires the user's reason.
- **Current dates:** upcoming meetings use actual dates, start times and durations. New records are dated when they are created.
- **Sourced assistant:** guided summaries use the project's current records and link to their sources, with no simulated free-text input.
- **Clear disclosure:** the code example uses a separate chevron, pointing down when collapsed and up when expanded, with native mouse and keyboard behavior.

## Project layout

```text
web/
  src/                 React UI, API client and browser demo adapter
  src/refinements.css  Version D visual and responsive changes
  scripts/             Static build, sanitized sample export and deployment
  server/              Optional Node API and original seed data
sdk/                   Python client, CLI and training example
preview/               UI screenshots
docs/                  Prebuilt site published by GitHub Pages
```

The original A, B and C directories are outside this repository and were not modified.

## Validation

The full local version passed TypeScript/Vite builds, five viewport widths (1440, 1280, 1024, 768 and 390px), and the primary experiment, decision, meeting, archive, theme and keyboard workflows. The Pages build is separately verified without API requests, including sample charts, browser storage persistence and the main editing flows.
