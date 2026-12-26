<p align="center">
  <img src="./assets/hero-pulse.svg" alt="IAmedeiros Pulse — Visualizador WebGL de Áudio" width="100%" />
</p>

<p align="center">
  <a href="https://iarlymedeiros7.github.io/react_visualizer/docs/"><strong>🌐 Abrir Página Animada ao Vivo (GitHub Pages)</strong></a>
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

## Sobre o Projeto

O **IAmedeiros Pulse** é um gerador de vídeos musicais e visualizador de áudio em tempo real feito com **React 19**, **TypeScript**, **Vite** e **WebGL (GLSL)**. Todo o processamento gráfico e a exportação em **MP4** acontecem localmente na máquina do usuário, com **texturas procedurais 100% offline** (zero dependências externas de imagem).

<p align="center">
  <img src="./assets/wave-divider.svg" alt="" width="100%" />
</p>

## Cena Real da Aplicação

Captura direta do motor **WebGL** pulsando ao vivo com áudio sintetizado (`118 BPM`), sem filtros externos:

<p align="center">
  <img src="./assets/pulse-live-demo.gif" alt="IAmedeiros Pulse — Orbe Vórtice de Partículas pulsando ao vivo no WebGL" width="88%" />
</p>

| Orbe Morph Líquido (Ouro, Verde & Rubi) | Orbe Vórtice de Partículas (Multi-Cores) |
| :---: | :---: |
| ![Orbe Morph Líquido animado](./assets/orb-morph-live.gif) | ![Orbe Vórtice de Partículas no pico do grave](./assets/scene-orb-vortex.png) |

| Shockwave Trap (Cápsula Neon) | Lava Lamp (Gelatina Translúcida) |
| :---: | :---: |
| ![Shockwave Trap — Impacto no Grave](./assets/scene-shockwave.png) | ![Lava Lamp — Gelatina Translúcida](./assets/scene-lava.png) |

| Adoração Celestial (Raios Dourados) | Fitas Aurora (Seda Cósmica) |
| :---: | :---: |
| ![Adoração Celestial — Luz & Ouro Sagrado](./assets/scene-worship.png) | ![Fitas Aurora — Seda Cósmica](./assets/scene-aurora.png) |

<p align="center">
  <img src="./assets/wave-divider.svg" alt="" width="100%" />
</p>

## Recursos Principais

| Módulo | O que entrega |
| :--- | :--- |
| **Motor WebGL Multi-Composição** | `src/engine/pulse/PulseWebGLEngine.ts` com blur multi-camada, blending aditivo e texturas procedurais geradas na memória |
| **Áudio DSP em Tempo Real** | FFT 4096 bins, detecção de *beat*, atraso acumulado e seletor por banda (**Todas · Beat · Grave · Médio · Agudo**) |
| **Ondas & Barras (8 modos)** | `Line` (morph líquido), `Bars`, `RoundBars`, `SharpBars`, `CapsuleBars`, `PeakBars`, `DualMirrorBars` e `Oscilloscope` (PCM circular e linear) |
| **Bio-Fluidos GLSL** | `MetaballsGoo` (*lava lamp* com `smin`), `AmoebaBlob`, `GooeyOrbiters` e `SynapseGoo` |
| **Partículas & Atmosfera** | `OrganicFloat` (*Simplex Noise*), `BoilingOrbit`, `CircleOrbit`, `FireworksBurst`, `DnaHelix`, `MatrixRain` e `AuroraRibbons` |
| **Câmera & Cinema FX** | `God Rays`, `Shockwave` expansivo no grave, `Camera Shake`, `Bass Zoom`, `Glitch`, `Scanlines (VHS/CRT)`, `Grão de Filme`, `Vinheta Óptica` e `Fade-in / Fade-out` |
| **Fundo Vídeo & Chroma Key** | Suporte a **MP4 / WebM / MOV em loop** por formato (`16:9`, `9:16`, `1:1`) e **Chroma Key** (`Verde`, `Azul`, `Preto`) |
| **Exportação MP4 Local** | WebCodecs direto no navegador (`mp4-muxer`) ou servidor local Node + FFmpeg |

<p align="center">
  <img src="./assets/wave-divider.svg" alt="" width="100%" />
</p>

## Como Executar

### Requisitos
- **Node.js 18+**
- *(Opcional)* `ffmpeg` no `PATH` para renderização via servidor local

```bash
# Instalar dependências
npm install

# Frontend em tempo real (http://localhost:1212)
npm run dev

# Frontend (:1212) + Servidor de render (:1313)
npm run dev:all

# Build de produção
npm run build
```

## Página Animada (`docs/index.html`)

O repositório inclui uma página institucional **animada e interativa** em [`docs/index.html`](./docs/index.html) (Canvas 2D + CSS puro, zero CDNs). Você pode abri-la direto no navegador localmente ou publicá-la em qualquer hospedagem estática (GitHub Pages quando público, Vercel, Netlify ou Cloudflare Pages).

## Estrutura

```text
assets/              Banner SVG animado e divisores usados no README
docs/                Página animada interativa (HTML5 Canvas + CSS)
public/defaults/     Logo e plano de fundo padrão da aplicação
server/              Servidor Express opcional para stream e render FFmpeg
src/
  components/        Interface modular (palco, inspetor, modais e presets)
  engine/
    audio/           Web Audio API
    pulse/           Motor WebGL, DSP, parser de cenas, presets e texturas procedurais
    hyperframes/     Tipos de overlays gráficos
  hooks/             Exportação WebCodecs MP4, servidor local e estado de mídia
  presets/           Conversores de presets
```

## Licença

Distribuído sob a licença **Apache License 2.0** — veja o arquivo [`LICENSE`](./LICENSE) para detalhes.
