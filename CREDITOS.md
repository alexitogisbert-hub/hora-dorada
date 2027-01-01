# Créditos y licencias

## Modelos (`public/modelos`)

**Personas y animaciones** (`protagonista.glb`, `p01.glb` a `p12.glb`, `agente_m.glb`, `agente_f.glb`, `anim_m.glb`, `anim_f.glb`, y parte de `mov_m.bin` y `mov_f.bin`)
Microsoft Rocketbox Avatar Library, https://github.com/microsoft/Microsoft-Rocketbox
Convertidas a glTF, con menos polígonos, texturas más pequeñas y oclusión y máscaras de piel y ojos calculadas por vértice. Algunas prendas cambian de color en el juego. A los agentes se les ha cambiado el color del uniforme y los rótulos, y se les han quitado las armas. Licencia MIT:

> MIT License. Copyright (c) 2020 Microsoft.
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

**Deportivo** (`deportivo.glb`, también las ruedas del tráfico)
"Car Concept", modelo y texturas de Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, a partir de un modelo de dominio público de Unity Fan.
https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept
Licencia Creative Commons Atribución 4.0 (https://creativecommons.org/licenses/by/4.0/deed.es).
Cambios: simplificado, reproporcionado, sin las texturas originales, sin logotipos y con matrícula, escapes y pilotos nuevos.

**Saltos, golpes, caídas, entrada al coche y parte de la marcha y la carrera** (`acciones.glb`, `mov_m.bin`, `mov_f.bin`)
Captura de movimiento de la CMU Graphics Lab Motion Capture Database, http://mocap.cs.cmu.edu. The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

Sujetos añadidos para arrancar, correr, frenar, tomar curvas y saltar: 16, 49, 78, 104 y 127 (readaptados al esqueleto de los personajes, algunos acelerados hasta la velocidad del juego).
Cambios: recortada, adaptada al esqueleto de Rocketbox y retocada.

**Muebles** (`muebles/`)
glTF Sample Assets de Khronos, https://github.com/KhronosGroup/glTF-Sample-Assets
Cambios en todos: menos polígonos, texturas más pequeñas y sin algunas extensiones de material.

| Archivo | Modelo original | Autoría | Licencia |
| --- | --- | --- | --- |
| `sofa_cuero` | SheenWoodLeatherSofa | Eric Chadwick, Darmstadt Graphics Group GmbH, a partir de un modelo CC0 de Fran Calvente | CC BY 4.0 |
| `sofa_terciopelo` | GlamVelvetSofa | Eric Chadwick, Wayfair | CC BY 4.0 |
| `planta` | DiffuseTransmissionPlant | Eric Chadwick, Darmstadt Graphics Group GmbH, a partir de un modelo CC0 de Rico Cilliers | CC BY 4.0 |
| `puf` | SpecularSilkPouf | Eric Chadwick, Wayfair | CC BY 4.0 |
| `aplique` | AnisotropyBarnLamp | Eric Chadwick, Wayfair | CC BY 4.0 |
| `nevera` | CommercialRefrigerator | Eric Chadwick, a partir de [«Commercial Fridge»](https://sketchfab.com/3d-models/commercial-fridge-2174e1e4f1f24f1a95aa110ee060f473) de Sean Thomas | CC BY 4.0 |
| `zapatilla` | MaterialsVariantsShoe | Shopify | CC BY 4.0 |
| `silla`, `flores`, `camara`, `radio` | SheenChair, GlassVaseFlowers, AntiqueCamera, BoomBox | Véase la página de cada modelo | CC0 1.0 |

El resto de `muebles/` (`silla_comedor`, `mesa_redonda`, `cruasan`, `manzana`, `limon`, `granada`, `aguacate`, `boniato`, `cebolla`, `vinos`, `cesta`, `tarta1`, `tarta2`, `maceta`, `lampara`, `reloj`, `carton`, `butaca`, `espejo`, `microondas`, `jarron` y `platanos`) y los materiales de `public/texturas` son de Poly Haven, https://polyhaven.com, con licencia CC0 1.0. Están simplificados, con texturas más pequeñas y, en algún caso, con el color ajustado.

CC BY 4.0: https://creativecommons.org/licenses/by/4.0/deed.es

## Tipografías (paquetes `@fontsource`)

Overpass, Lobster, Pacifico, Abril Fatface, Alfa Slab One, Bebas Neue, Josefin Sans y Oswald: SIL Open Font License 1.1.
Yellowtail: Apache License 2.0.

## Código

Three.js: licencia MIT.

Las calles, los edificios, los coches del tráfico, los rótulos y los sonidos se generan en el propio juego. Los nombres de los comercios son inventados.
