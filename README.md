<p align="center">
  <img src="./assets/hero-pulse.svg" alt="IAmedeiros Pulse — Real-Time WebGL Audio Visualizer" width="100%" />
</p>

<p align="center">
  <a href="https://iarlymedeiros7.github.io/react_visualizer/docs/"><strong>🌐 Open Live Interactive Showcase (GitHub Pages)</strong></a>
  &nbsp;·&nbsp;
  <strong>Apache 2.0</strong>
  &nbsp;·&nbsp;
  <strong>React 19</strong>
  &nbsp;·&nbsp;
  <strong>TypeScript</strong>
  &nbsp;·&nbsp;
  <strong>WebGL GLSL</strong>
  &nbsp;·&nbsp;
  <strong>WebCodecs MP4</strong>
</p>

<p align="center">
  <img src="./assets/wave-divider.svg" alt="" width="100%" />
</p>

## About

**IAmedeiros Pulse** is a real-time audio visualizer and music video generator built with **React 19**, **TypeScript**, **Vite**, and **WebGL (GLSL)**. All GPU rendering and **MP4** export run locally on the user's machine with **100% offline procedural textures** and zero external image dependencies.

<p align="center">
  <img src="./assets/wave-divider.svg" alt="" width="100%" />
</p>

## Live App Preview

Captured directly from the running **WebGL** engine reacting to a synthesized groove (`118 BPM`) — zero mockups:

<p align="center">
  <img src="./assets/pulse-live-demo.gif" alt="IAmedeiros Pulse — Particle Vortex Orb pulsing live in WebGL" width="88%" />
</p>

| Liquid Morph Orb (Gold, Green & Ruby) | Particle Vortex Orb (Multi-Color) |
| :---: | :---: |
| ![Liquid Morph Orb animation](./assets/orb-morph-live.gif) | ![Particle Vortex Orb at bass peak](./assets/scene-orb-vortex.png) |

| Shockwave Trap (Neon Capsules) | Lava Lamp (Translucent Jelly) |
| :---: | :---: |
| ![Shockwave Trap preset](./assets/scene-shockwave.png) | ![Lava Lamp preset](./assets/scene-lava.png) |

| Celestial Worship (Golden God Rays) | Aurora Ribbons (Cosmic Silk) |
| :---: | :---: |
| ![Celestial Worship preset](./assets/scene-worship.png) | ![Aurora Ribbons preset](./assets/scene-aurora.png) |

<p align="center">
  <img src="./assets/wave-divider.svg" alt="" width="100%" />
</p>

## Key Features

| Module | What it provides |
| :--- | :--- |
| **Multi-Composition WebGL Engine** | `src/engine/pulse/PulseWebGLEngine.ts` with multi-pass blur, additive blending, and in-memory procedural textures |
| **Real-Time Audio DSP** | 4096-bin FFT, beat detection, accumulated delay, and per-layer frequency band routing (**All · Beat · Bass · Mid · High**) |
| **Waves & Bars (8 Modes)** | `Line` (liquid morph), `Bars`, `RoundBars`, `SharpBars`, `CapsuleBars`, `PeakBars`, `DualMirrorBars`, and real PCM `Oscilloscope` |
| **GLSL Bio-Fluids** | `MetaballsGoo` (*lava lamp* with smooth `smin`), `AmoebaBlob`, `GooeyOrbiters`, and `SynapseGoo` |
| **Particles & Atmosphere** | `OrganicFloat` (*Simplex Noise*), `BoilingOrbit`, `CircleOrbit`, `FireworksBurst`, `DnaHelix`, `MatrixRain`, and `AuroraRibbons` |
| **Camera & Cinema FX** | `God Rays`, expanding bass `Shockwave`, `Camera Shake`, `Bass Zoom`, `Glitch`, `Scanlines (VHS/CRT)`, `Film Grain`, `Optical Vignette`, and `Fade-in / Fade-out` |
| **Video Background & Chroma Key** | Looping **MP4 / WebM / MOV** backgrounds per aspect ratio (`16:9`, `9:16`, `1:1`) plus **Chroma Key** (`Green`, `Blue`, `Black`) |
| **Local MP4 Export** | Hardware-accelerated browser export via WebCodecs (`mp4-muxer`) or optional local Node + FFmpeg server |

<p align="center">
  <img src="./assets/wave-divider.svg" alt="" width="100%" />
</p>

## Quick Start

### Requirements
- **Node.js 18+**
- *(Optional)* `ffmpeg` on `PATH` for local server rendering

```bash
# Install dependencies
npm install

# Run real-time frontend (http://localhost:1212)
npm run dev

# Run frontend (:1212) + optional render server (:1313)
npm run dev:all

# Production build
npm run build
```

## Interactive Showcase (`docs/index.html`)

The repository includes a live animated showcase at [`docs/index.html`](./docs/index.html) (Canvas 2D + pure CSS, zero external CDNs), published via GitHub Pages at **[iarlymedeiros7.github.io/react_visualizer/docs/](https://iarlymedeiros7.github.io/react_visualizer/docs/)**.

## Project Structure

```text
assets/              Animated SVG hero, dividers, live GIFs, screenshots & social preview
docs/                Interactive animated showcase page (HTML5 Canvas + CSS)
public/defaults/     Default app logo and backdrop assets
server/              Optional Express server for streaming and FFmpeg rendering
src/
  components/        Modular UI (stage, inspector, modals, preset browser)
  engine/
    audio/           Web Audio API wrapper
    pulse/           WebGL engine, DSP, scene parser, presets & procedural textures
    hyperframes/     Graphic overlay types
  hooks/             WebCodecs MP4 export, local server bridge & media state
  presets/           Preset converters
```

## License

Licensed under the **Apache License 2.0** — see [`LICENSE`](./LICENSE) for details.
