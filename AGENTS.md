# Notas para asistentes de IA

Este repo es **el juego de un niño de 8 años**. Antes de cambiar algo, respeta
estas reglas.

## Qué es

Sitio estático (React + Vite + `<canvas>`) publicado en GitHub Pages mediante
GitHub Actions. No hay servidor, ni base de datos, ni backend: todo corre en el
navegador. No agregues backend, cuentas, analítica ni cookies.

## Reglas técnicas

- `vite.config.ts` usa `base: "./"`. **Todas las rutas de assets deben ser
  relativas** (`sprites/x.png`, nunca `/sprites/x.png`): el sitio vive en una
  subcarpeta (`/gato-detective/`).
- El canvas es de 320×180 y todo se dibuja escalado. Mantén ese tamaño base.
- La fuente pixel se sirve localmente desde `src/fonts/`. No uses CDNs externos.
- El idioma de la interfaz es **español**.
- Los textos usan tono amable y claro, entendible por un niño.
- `npm run build` debe pasar antes de proponer un commit.

## Reglas de privacidad

- Nada de nombres completos, colegio, ciudad, fotos del niño ni datos
  personales. Solo "Benja, 8 años".
- Nada de claves, tokens o `.env`.
- `index.html` y `robots.txt` mantienen el sitio fuera de buscadores.

## Estructura

| Ruta | Contenido |
|---|---|
| `src/game/engine.ts` | Motor del juego (scroll, colisiones, obstáculos, HUD) |
| `src/game/audio.ts` | Sonidos |
| `src/game/save.ts` | Récord en `localStorage` |
| `src/components/gato-game.tsx` | Pantallas y HUD |
| `src/styles.css` | Estilos pixel art (Tailwind v4 + CSS propio) |
| `public/sprites/` | Sprites PNG y las 4 imágenes de la intro |

## Cómo probar

```bash
npm install
npm run dev      # http://localhost:8080
npm run build
```

Verifica en escritorio y en viewport móvil (390×844): sin desbordamiento
horizontal, consola limpia, y en la carrera `A` debe ir a la izquierda y `D` a
la derecha.
