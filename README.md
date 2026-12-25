# IAmedeiros Pulse

Gerador de vídeos musicais e visualizador de áudio em tempo real construído com **React 19**, **TypeScript**, **Vite**, **WebGL (GLSL)** e exportação local em **MP4 (WebCodecs / FFmpeg)**.

## Recursos principais

- **Motor GPU WebGL multi-composição** (`src/engine/pulse/PulseWebGLEngine.ts`) com texturas procedurais geradas diretamente na memória (100% offline, zero dependências externas de imagem).
- **Análise DSP de áudio em tempo real** (`src/engine/pulse/PulseAudioProvider.ts`): FFT 4096 bins, detecção de *beat*, separação por bandas (**Todas | Beat | Grave | Médio | Agudo**), atraso acumulado para ondas em cascata e *waveform* PCM para osciloscópio real.
- **Modelos de ondas e barras**: `Line` (morph líquido), `Bars`, `RoundBars`, `SharpBars`, `CapsuleBars`, `PeakBars`, `DualMirrorBars` e `Oscilloscope` (circular 360° e linear).
- **Partículas e shaders GLSL originais**:
  - **Bio-fluidos**: `MetaballsGoo` (*lava lamp* com `smin`), `AmoebaBlob`, `GooeyOrbiters` e `SynapseGoo`.
  - **Atmosféricos & dinâmicos**: `OrganicFloat` (*Simplex Noise*), `BoilingOrbit`, `CircleOrbit`, `FireworksBurst`, `DnaHelix`, `MatrixRain` e `AuroraRibbons`.
- **Câmera, Atmosfera & Cinema FX**: `God Rays`, `Shockwave` expansivo no grave, `Camera Shake`, `Bass Zoom`, `Glitch`, `Scanlines (VHS/CRT)`, `Grão de Filme`, `Vinheta Óptica` e `Fade-in / Fade-out`.
- **Mídia & Exportação**:
  - Imagens **ou vídeos em loop (MP4 / WebM / MOV)** no plano de fundo com ajuste independente por formato (`16:9`, `9:16`, `1:1`).
  - **Chroma Key** (`Verde`, `Azul`, `Preto`) para facilitar a composição em editores externos.
  - Exportação **MP4** no navegador via **WebCodecs (`mp4-muxer`)** ou via servidor local Node + FFmpeg.
- **Presets modulares**: 30 cenas originais prontas + inserção/mesclagem de componentes individuais, todos editáveis na aba **Camadas**.

## Como executar

### Requisitos
- Node.js 18+
- (Opcional) `ffmpeg` no `PATH` para exportação via servidor local

### Instalação e desenvolvimento

```bash
npm install
npm run dev
```

Para subir frontend (`:1212`) e servidor local de renderização (`:1313`) juntos:

```bash
npm run dev:all
```

### Build de produção

```bash
npm run build
```

## Estrutura do projeto

```text
src/
  components/        Interface modular (palco, painel lateral, inspetor de camadas, modais)
  engine/
    audio/           Wrapper Web Audio API
    pulse/           Motor WebGL, DSP, parser de cenas, presets e texturas procedurais
    hyperframes/     Tipos de overlays gráficos (cartão de título, barra de progresso, selo)
  hooks/             Exportação WebCodecs MP4, servidor local e estado de mídia
  presets/           Conversores de presets
server/              Servidor Express opcional para stream de preview e render via FFmpeg
public/defaults/     Logo e plano de fundo padrão da aplicação
```

## Licença

Uso privado — todos os direitos reservados.
