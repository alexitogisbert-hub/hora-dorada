# Pendientes

Lo que se dejó a propósito para una revisión posterior. Coordenadas del mapa en metros (x, z).

## Río: piloto de Copacabana (aprobado)

### 1. Dos puntos de arena húmeda donde el límite de paso aún empuja
- **Dónde:** (4220, 3382) y (4220, 3384), junto al agua, hacia el metro 165 del paseo.
- **Qué pasa:** al pisarlos, el jugador se desplaza 0,6 y 1,5 m. Son 2 de los 1.790 puntos de arena comprobados, en una cuadrícula de 2 m.
- **Por qué:** ahí empalman el límite corregido de la playa antigua (`src/world/rio/limite.ts`) y el dato general de la orilla.
- **Posible arreglo:** alargar unos metros el límite corregido hacia la playa norte (`S1` en `limite.ts`) y repetir la comprobación.

### 2. Los destinos marcados en la arena antigua se van a la calle
- **Dónde:** la arena de la playa antigua, entre los metros 78 y 165 del paseo. En la playa norte funciona bien.
- **Qué pasa:** en cuatro puntos probados, el destino acabó en la calle, entre 31 y 58 m de donde se marcó. Se puede llegar andando; solo falla la marca del mapa.
- **Por qué:** `wayTo`, en `src/game.ts`, decide si un punto es mar con `land.coast`, el dato general, que ahí se queda corto.
- **Posible arreglo:** que `wayTo` use el mismo límite que el paso (`land.limite`). Afecta a un sistema general del juego, así que necesita aprobación.

## Río: primera línea de Ipanema (aprobada)

### 3. Los coches solo salen de la arena por el extremo oeste
- **Dónde:** la playa frente al paseo de Ipanema. La salida queda al oeste de x = 3857.
- **Qué pasa:** un coche que baja a la arena no puede volver a subir por las gradas. Por el extremo oeste sí sale, con un salto de hasta 1,6 m que ya existía antes.
- **Por qué:** la arena queda alrededor de 1 m por debajo del paseo y las gradas solo se pueden subir a pie.
- **Posible arreglo:** una rampa de servicio entre el paseo y la arena.

### 4. Ipanema y Copacabana comparten comercios
- **Dónde:** los locales de las cuatro manzanas de Ipanema.
- **Qué pasa:** repiten las 11 marcas de Copacabana.
- **Por qué:** la textura común de escaparates no tiene sitio para más.
- **Posible arreglo:** ampliar esa textura o crear otra para Ipanema. Hay que comprobar que Copacabana no cambia.

### 5. El mosaico es una interpretación
- **Dónde:** el paseo y las aceras de Ipanema (`malha()` en `src/world/rio/texturas.ts`).
- **Qué pasa:** recuerda al dibujo geométrico de Ipanema, pero no lo reproduce con exactitud.

### 6. Cuatro palmeras distintas junto a la unión con Copacabana
- **Dónde:** el paseo de Ipanema, a partir de x = 4000.
- **Qué pasa:** no son cocoteros como las demás.
- **Por qué:** los cocoteros se dibujan por lotes de 200 m compartidos con Copacabana, y añadir ahí alteraba los suyos.

## Río: resto de la ciudad

### 7. Edificios provisionales en las calles interiores
- **Dónde:** detrás de la primera línea de Ipanema y en las demás zonas de Río sin rehacer.
- **Qué pasa:** siguen los edificios genéricos, que contrastan con los nuevos.
- **Cuándo:** en una futura fase de Río.

## Río: Corcovado y Cristo Redentor (aprobado)

### 8. La barrera roja y blanca corta la llegada
- **Dónde:** el final de la carretera del Corcovado, hacia (3872, 3169). Sale de la lista general de finales de carretera (`out.ends`, en `src/world/outskirts.ts`), que también usan otras carreteras.
- **Qué pasa:** sigue cruzada ante el mirador. Los coches aparcan antes y a pie se rodea, pero afea la llegada.
- **Por qué:** esta fase no podía tocar las carreteras.
- **Posible arreglo:** retirarla o cambiarla por un remate acorde con el mirador. Hay que comprobar después que ningún coche cae por la ladera. **Necesita autorización.**

### 9. Un cuarto punto de Copacabana cambia unos píxeles
- **Dónde:** la arena, en (4209, 3373), mirando a la cima. No es uno de los tres puntos autorizados.
- **Qué pasa:** asoma una esquina de la base del Cristo, no la estatua, y falta un árbol de la cima que antes se veía. Cambia un 0,02 % de la imagen.
- **Por qué:** es uno de los nueve árboles que se quitaron porque caían dentro del mirador y la explanada.
- **Estado:** documentado; no hay arreglo previsto.

### 10. El quiosco de recuerdos es solo visual
- **Dónde:** «Lembranças do Corcovado», junto a la llegada.
- **Qué pasa:** muestra artículos y precios en reales, pero no se puede comprar.
- **Posible mejora:** permitir la compra. Afecta a los sistemas generales de tiendas y dinero, así que necesita aprobación.

## Rendimiento

### 11. Dos vistas del Centro de Río superan el límite de triángulos
- **Dónde:** desde (4130, 3000), en calidad alta, mirando en los rumbos −2,51 y −0,63 radianes.
- **Qué pasa:** dibujan 1,952 y 1,9001 millones de triángulos; el límite es 1,9 millones. Las órdenes de dibujo sí cumplen (814 y 832 de 900).
- **Por qué:** ya lo superaban antes de la fase del Corcovado, que no las empeoró en triángulos.
- **Cuándo:** en una optimización futura, por ejemplo al rehacer el Centro.

### 12. Faltan los FPS reales
- **Qué pasa:** hasta ahora solo se han medido órdenes de dibujo y triángulos, porque el entorno de pruebas no tiene GPU.
- **Qué hacer:** medir en un equipo con GPU, en calidad media y alta, al menos en la cima del Corcovado, Copacabana, Ipanema y el Centro.
