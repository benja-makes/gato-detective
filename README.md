# El Gato Detective 🐱🛹

Un videojuego de plataformas hecho por **Benja, 8 años**, mientras aprende diseño
y programación de videojuegos.

Juega aquí 👉 **https://benja-makes.github.io/gato-detective/**

Funciona en computadora y en celular, sin instalar nada.

---

## El juego

Nivel 1: la ciudad. El gato detective sale de su casa en patineta y tiene que
llegar a la mansión antes de que se acaben los dos minutos, esquivando autos,
camiones y coches de bebé, y juntando monedas.

- **Computadora:** `A` izquierda · `D` derecha · `W` o espacio salta · `S` se agacha · `Esc` pausa
- **Celular:** aparecen botones en pantalla; también puedes tocar y deslizar sobre el juego
- Tres vidas y un reloj de 2:00
- El récord se guarda en el propio dispositivo

## Cómo está hecho

- HTML, CSS y JavaScript (React + Vite), dibujado sobre un `<canvas>` de 320×180
- Sin servidor y sin base de datos: es un sitio estático que se publica solo
- Cada vez que se sube un cambio, GitHub compila y publica el juego automáticamente

## Para seguir mejorando

```bash
npm install     # la primera vez
npm run dev     # jugar en http://localhost:8080
npm run build   # generar la versión publicable en dist/
```

El código del juego vive en `src/`:

| Archivo | Qué hace |
|---|---|
| `src/game/engine.ts` | El motor: scroll, colisiones, obstáculos, monedas, vidas |
| `src/game/audio.ts` | Sonidos y música |
| `src/game/save.ts` | Guarda el récord en el navegador |
| `src/components/gato-game.tsx` | Pantallas: intro, HUD, pausa, victoria, derrota |
| `src/styles.css` | Estilo pixel art |

Los dibujos están en `public/sprites/`. Para cambiar un personaje o un
obstáculo, se reemplaza el PNG manteniendo el nombre.

## Créditos

- **Idea, diseño y niveles:** Benja (8 años)
- **Programación:** Benja, con ayuda de herramientas de IA
- **Gráficos:** generados con IA y elegidos por Benja

## Proyecto de aprendizaje

Este repositorio es parte del aprendizaje de Benja. Los comentarios y
sugerencias amables son bienvenidos. La cuenta y la publicación las administra
un adulto responsable.
