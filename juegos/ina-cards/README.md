# Inazuma: Duelo de Resonancia

Juego de cartas de Inazuma para dos personas. La beta 0.4 incorpora supertécnicas combinadas del rol.

## Qué incluye

- Salas privadas mediante un código de seis caracteres.
- Partidas sincronizadas y validadas por un servidor de Cloudflare.
- Modo de prueba local para jugar los dos turnos en un mismo dispositivo.
- 60 cartas, 14 disponibles desde el inicio y 46 desbloqueables con desafíos.
- Afinidades, talentos de descarte, buffs, debuffs y entrenadores aleatorios.
- Reglas, cartas y apariencia separadas para poder modificarlas sin rehacer todo.

## Dónde cambiar cada parte

- `cards.js`: personajes, costes, efectos, textos y versiones mejoradas.
- `fichajes.js`: 28 adaptaciones del Centro Inazuma con sus efectos y condiciones de fichaje.
- `combinadas.js`: 11 parejas y 2 tríos. La última carta resuelve la técnica en cualquier orden de participantes.
- `engine.js`: reglas y resolución de turnos.
- `styles.css`: diseño visual para PC y móvil.
- `config.js`: dirección pública del servidor de partidas.
- `server/`: servidor gratuito de Cloudflare.

## Estado actual

El modo local y el Worker comparten el mismo catálogo y motor. Al publicar cambios de reglas, actualiza ambos a la misma versión. El servidor está publicado en Cloudflare y su
dirección ya está configurada en `config.js`. El juego está abierto como primera Beta; la historia,
las versiones despertadas, el equilibrio definitivo y el diseño visual continúan en construcción.
