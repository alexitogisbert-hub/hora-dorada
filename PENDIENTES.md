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
