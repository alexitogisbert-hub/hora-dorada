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

## Vegetación y arquitectura

- `src/world/flora.ts`: plátano, laurel, jacarandá, mangle, palmera datilera y washingtonia crecen de un esqueleto de ramas que se afinan. Cada forma tiene tres mallas: entera a unos metros, media hasta 105 m y pocas tarjetas más allá. La especie va por zonas de 160 m.
- `src/world/vitrina.ts`: 23 de los 25 negocios tienen vitrina con género en tres dimensiones (los otros dos están cerrados). A menos de 33 m el muro se abre donde está el cristal; más lejos se ve el dibujo del atlas. Puerta metida, rótulo en cajón y toldo de lona con faldón.
- `src/world/windows.ts`: `lookOf` da a cada edificio un rasgo (mirador, terraza, balcón francés, parasol, costillas o liso) según su estilo, su semilla y la zona. Además hay impostas, ménsulas, sillares de esquina y jardineras.
- Las posiciones, las colisiones, las entradas y los interiores no cambian: todo lo que vuela está por encima de 4,5 m o a menos de 20 cm del muro, salvo los toldos, que ya existían.

Seis calles a ras de acera (760 × 560, calidad alta), llamadas / miles de triángulos:

| Calle | Antes | Ahora |
| --- | --- | --- |
| Ladrillo | 1149 / 2429 | 1295 / 3123 |
| Hormigón | 1416 / 2827 | 1578 / 3479 |
| Cristal | 773 / 1845 | 919 / 2309 |
| Estuco | 877 / 1790 | 1081 / 2483 |
| Oficinas | 1537 / 3077 | 1606 / 3560 |
| Déco | 854 / 2067 | 1015 / 2714 |

A cambio, la ciudad ya no recalcula en cada fotograma las matrices de mallas que no se mueven: de 4,4 a 0,6 ms de CPU por pasada en el equipo de pruebas. No hay medida en una tarjeta gráfica real: el banco dibuja por software.

## Límites que dependen del recurso

- `src/world/vitrina.ts`: el género está modelado por código, sin texturas; de muy cerca se nota liso. Para más detalle harían falta modelos de producto.
- `src/world/flora.ts`: las hojas son dibujos generados por código. Un atlas de hojas y cortezas fotografiadas daría el siguiente salto.
- `src/world/textures.ts` (`concrete`): el hormigón se genera por código y se ve borroso a menos de un metro.
