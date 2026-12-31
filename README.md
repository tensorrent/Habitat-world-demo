# Habitat World: live demo

[![Deploy demo](https://github.com/tensorrent/Habitat-world-demo/actions/workflows/deploy.yml/badge.svg)](https://github.com/tensorrent/Habitat-world-demo/actions/workflows/deploy.yml)

**▶ https://tensorrent.github.io/Habitat-world-demo/**

**Hear the planet, one hex at a time.** Habitat World turns acoustic biodiversity surveys into a living map of Earth. The globe is tiled with [H3](https://h3geo.org) hexagons; every hex can host games generated from the bird calls recorded inside it, and every answer players give helps verify the scientific record.

This repository hosts the **compiled build** of the landing page and the world demo. The source code is maintained privately; this repo is updated automatically by its pipeline.

## Try it

- **Landing page:** the story, live numbers and the privacy commitments.
- **Explore the world** (`/app/`): pick a sensor site or click **🎲 Surprise me**.
  - **Soundscape**: stand in a hex and hear each recorded species where it was heard (headphones on). Toggle **Raw microphone** to hear what on-device filtering removes, then try **Find by ear**.
  - **Name that call**: identify recordings. *Science rounds* use recordings the AI was unsure about, and your answers verify them.
  - **Generate**: orange hexes have data but no game yet; one click generates one.
  - **Simulate live sensors** streams new detections onto the globe.
- Link straight to a hex with `/app/#cell=<h3 index>`. **?** opens the help, **Esc** closes things.

Everything runs in your browser: there is no server, no account and no tracking. Your world (generated games, your answers) is saved in your browser's local storage; **Reset** in the side panel starts over. Sensor sites are real places, but the sensors, detections and bird calls in this demo are simulated stand-ins.

Best in current Chrome or Edge, on desktop or mobile. Satellite and street map layers load from Esri and OpenStreetMap; choose **Offline** under *Base map* to use the bundled map only.

## How this repository is deployed

```
private source repo                                     this repo
lint → unit + integration tests → e2e (desktop,      ┌──────────────────────────────────────────┐
mobile, and this exact obfuscated build) → Docker ──►│ site/ updated on main                     │
smoke test → publish-demo                            │ deploy.yml: verify → GitHub Pages → live   │
                                                     │             smoke test                    │
                                                     └──────────────────────────────────────────┘
```

| Path | What it is |
|---|---|
| `site/` | The built site, deployed as-is. **Do not edit by hand**: every publish replaces it |
| `site/build.json` | Version and source commit of the current build |
| `scripts/verify-site.mjs` | The publish gate: required files, every link resolves, first-party code is obfuscated, no source maps |
| `tests/app.test.mjs` | Runs the built app end to end with a stand-in globe (needs `happy-dom`; skipped without it) |
| `.github/workflows/deploy.yml` | Runs the gate, deploys to GitHub Pages, then fetches key URLs from the live site |

First-party JavaScript is bundled, minified and obfuscated, with no source maps. Third-party libraries are included unmodified under their own licences: see [`site/THIRD_PARTY_NOTICES.md`](site/THIRD_PARTY_NOTICES.md).

### One-time setup (repository admins)

1. *Settings → Pages → Build and deployment → Source:* **GitHub Actions**.
2. *Settings → Deploy keys*: add the publishing key from the source repo, with **write access**. The private half is the `DEMO_DEPLOY_KEY` secret there.
3. Optional: *Settings → Environments → github-pages*: limit to `main` and add required reviewers for a manual go-live approval.

### Preview locally

ES modules need a web server (opening the file directly won't work). Any static server, at any path:

```bash
cd site && python3 -m http.server 8000      # → http://localhost:8000/
```
