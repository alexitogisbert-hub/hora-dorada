# Movimiento de las personas

El personaje elige en cada momento, entre capturas de movimiento reales, el fotograma que mejor continúa su postura y
su trayectoria (`src/entities/motion.ts`). `src/entities/figure.ts` lo pasa al esqueleto: enlaza sin saltos, fija los
pies que apoyan, los adapta a la pendiente y limita cuánto se estira la rodilla.

- **Base de capturas** (`public/modelos/mov_m.bin`, `mov_f.bin`): andar, trotar, correr, arrancar, frenar, girar y
  curvas a varias velocidades. Las tomas con etiqueta `accion` (saltos) no entran en la búsqueda: las lanza el juego.
- **Saltos** (`PlayerModel.jump`): `salto` desde parado y `zancada_d` / `zancada_i` en carrera, según el pie que apoya.
  Cada toma lleva tres marcas (flexión, despegue, contacto) y avanza con el tiempo que falta para tocar el suelo de
  verdad, calculado con la física; no con un cronómetro propio.
- **Vuelta a la normalidad**: al acabar una acción se busca la captura que mejor continúa la postura que tiene el
  esqueleto en ese instante.
- El protagonista se subdivide al cargar (`src/core/refine.ts`); los peatones no.

## Ver qué está pasando

Añade `?movimiento` a la dirección (por ejemplo `http://localhost:5173/?movimiento`):

- círculo azul: dónde está el cuerpo de la física; naranja: dónde se dibuja; línea rosa: trayectoria prevista;
- bajo cada pie: verde si apoya quieto, rojo si apoya y resbala, gris si está en el aire;
- panel: captura y fotograma elegidos, acción, velocidad, ajuste de zancada y desfase en centímetros.
