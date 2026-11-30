# AprobarCarnet · Simulador Vial 3D DGT

Simulador interactivo de conducción 3D en primera persona pensado para practicar situaciones reales del examen de conducir (DGT), desarrollado con **TypeScript**, **Three.js** y **Vite**.

## Características

- **Cabina 3D en primera persona**: vista interior con control de cámara para mirar hacia los retrovisores y el entorno.
- **Escenarios viales y modo examen**: modo campaña (incluyendo repaso de fallos) y modo examen con evaluación.
- **Tráfico, señalización y shaders propios**: actores de tráfico, fábrica de señales y shaders GLSL para asfalto, edificios y cielo.
- **Audio Web interactivo**: efectos de sonido para validación de espejos, cámara lenta y resultados.

## Requisitos

- Node.js 18+ y npm

## Instalación y uso

```bash
npm install
npm run dev
```

### Otros scripts

- `npm run typecheck` — Comprobación de tipos con TypeScript (`tsc --noEmit`).
- `npm run build` — Compilación de producción en `dist/`.
- `npm run preview` — Vista previa local de la build de producción.

## Estructura del proyecto

```text
src/
├── audio/        # Motor de audio (SoundEngine)
├── game/         # Lógica de juego, escenarios, tipos y almacenamiento de progreso
├── scene/        # Escena 3D, cabina, cámara, señalización y tráfico (Three.js)
├── shaders/      # Shaders GLSL (asfalto, edificios, cielo)
├── styles/       # Hojas de estilo (main, hud)
├── ui/           # Interfaz HUD (HudOverlay)
└── main.ts       # Punto de entrada
```

## Licencia

[MIT](./LICENSE)
