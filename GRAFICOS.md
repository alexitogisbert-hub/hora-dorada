# Mejora gráfica: qué cambió y qué se comprobó

Comparación con el commit `a48d8e2`, con la misma posición, hora, clima y calidad (1280 × 720, alta). Todo se midió con un renderizador por software: sirve para comparar versiones, **no** para saber los FPS en una tarjeta gráfica real.

## De dónde salía la bruma

Paseo marítimo, 18:54, sol de frente. Brillo medio y porcentaje de imagen quemada (por encima de 0,94):

| Prueba sobre la versión anterior | Brillo | Quemado |
| --- | --- | --- |
| Tal como estaba | 0,831 | 18,1 % |
| Sin luz volumétrica | 0,660 | 0,7 % |
| Sin halo solar en la niebla | 0,831 | 18,1 % |
| Sin bloom | 0,746 | 8,7 % |
| **Versión actual, con todo activo** | 0,730 | 1,0 % |

La causa era la luz volumétrica: usaba una densidad seis veces mayor que la niebla y sumaba luz sin descontar la que se pierde por el camino. Ahora comparte densidad con la niebla y aplica transmitancia.

## Coste

Llamadas de dibujo y miles de triángulos por fotograma (960 × 540):

| Escena | Antes | Ahora |
| --- | --- | --- |
| Calle, alta | 2368 / 3738 | 1541 / 2904 |
| Calle, media | 1888 / 3077 | 1102 / 2194 |
| Calle, baja | 709 / 1502 | 747 / 1681 |
| Montaña, alta | 1174 / 1596 | 708 / 978 |
| Lluvia, alta | 879 / 2118 | 919 / 2287 |

El ahorro viene de no dibujar el reflejo del suelo en seco. Las sombras cuestan unas 400 llamadas en la calle. El relieve de las fachadas solo existe a menos de 60–90 m, y el detalle fino de los materiales se apaga en los dos niveles más bajos.

## Límites que dependen del recurso

- `src/world/shopfronts.ts`: el interior de los 25 escaparates es un dibujo plano. Es lo que más se nota a un metro.
- `src/world/props.ts` (`tree`) y `src/world/wildMesh.ts` (`pine`): árboles de tarjetas generados por código; hay pocas formas base.
- `src/world/textures.ts` (`concrete`): el hormigón se genera por código y se ve borroso a menos de un metro.
