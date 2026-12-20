# BioBridge Simulation Console

A modular BCI reference console for exploring a synthetic EEG/EMG pipeline. It is a simulation, not a medical device.

## What it does

- Synthetic EEG/EMG signal simulation with a quality gate and a fail-closed virtual output
- Sensor kernel with webapp-native drivers (virtual bench, microphone, motion, battery, ambient light)
- SG1–SG5 interlock validator with an evidence chain
- Repo bridge: observed facts about the Bio repositories and a signed telemetry.v1 request built from a real kernel window
- Deploy page: GitHub token login, commit + push, and GitHub Pages publish

## Boundary

Synthetic data only. No hardware, no diagnosis, no physical control, no medical claims.

## Run

Open `index.html` in a browser. No build step is required.

## Deploy

Use the Deploy page to sign in with a fine-grained GitHub token, push this app to the repository, and publish it to GitHub Pages. The token stays in memory and is never saved.
