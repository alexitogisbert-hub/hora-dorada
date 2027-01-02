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
