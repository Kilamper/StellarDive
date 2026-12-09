# StellarDive 🌌

Una aplicación web interactiva que simula el Sistema Solar y permite crear sistemas estelares personalizados usando Three.js. Ofrece una experiencia inmersiva y educativa para explorar el espacio.

[![StellarDive](https://cdn.glitch.global/7518ee42-8a3c-4c51-a8fe-c96b97634258/solar_system_image.png?v=1732145722029)](https://stellardive.web.app)

## ✨ Características principales

- **Simulación precisa del Sistema Solar**: Movimientos orbitales y rotaciones realistas
- **Creador de sistemas interactivo**: Crea planetas personalizados con propiedades aléatorias
- **Shaders avanzados**: Efectos visuales para fondos estelares y pantallas de carga
- **Vista multiperspectiva**: Cambia entre la vista general y perspectivas planetarias
- **Controles personalizables**: Ajusta velocidades de traslación y rotación
- **Interfaces intuitivas**: Botones, menús y controles de cámara optimizados
- **Texturas de alta calidad**: Incluye texturas día/noche para la Tierra

## 👨‍💻 Autor

- **Kilian Armas Pérez**

## 1. Sistema Solar

#### Características:

- **Exploración del Sistema**: Los usuarios puedene explorar una representación de el Sistema Solar.
- **Selección del Punto de Vista**: Se puede cambiar en cualquier momento el punto de vista, entre una vista general del sistema o una vista individual de cada uno de los planetas.
- **Regulación de la Velocidad**: En cualquier momento, se puede reducir o aumentar tanto la velocidad de traslación como la velocidad de rotación de los planetas desde el menú desplegable.
- **Modificación de la Visibilidad de las Órbitas**: Marca o desmarca las casillas del menú desplegable para cambiar la visibilidad de las órbitas desde el menú desplegable en la esquina superior izquierda.

![Sistema Solar](https://cdn.glitch.global/7518ee42-8a3c-4c51-a8fe-c96b97634258/solar_system_image.png?v=1732145722029)

#### Uso:

1. **Explorar el Sistema**: Mantén presionado el click sobre la pantalla y mueve el ratón para rotar la vista del Sistema Solar.

2. **Seleccionar otra Vista del Sistema**: Pulsa uno de los botones de la barra inferior para cambiar el punto de vista del sistema.

3. **Modificar la Velocidad y la Visualización de las Órbitas**: Modifica la velocidad de los planetas desde las barras del menú desplegable, o cambia la visibilidad de las órbitas.

### Adiciones:

- **Mejora visual de los botones**: Se han sustituido los antiguos botones por unos completamente nuevos más acordes a la aplicación.
- **Posibilidad de cambiar el punto de vista**: Se ha agregado una opción en el menú GUI para decidir si se quiere ver el planeta desde la parte frontal o posterior.
- **Doble textura día/noche a La Tierra**: Se ha implementado una doble textura al planeta Tierra para que el lado de cara al sol muestre una textura diurna y el otro lado muestre una textura nocturna del planeta.
- **Sustitución del fondo por un shader**: Se ha cambiado la imagen que se usaba como fondo a un shader que genera un patrón de estrellas.
- **Pantalla de carga hecha mediante shader**: Se ha modificado la pantalla de carga para que en vez de mostrar un vídeo del salto hiperespacial, genere un patrón similar mediante shaders.

## 2. Sistema Interactivo

Este proyecto es un sistema solar interactivo construido con Three.js. Permite a los usuarios crear planetas al hacer clic en la pantalla y visualizar su órbita alrededor de una estrella (el sol).

#### Características:

- **Interactividad**: Los usuarios pueden agregar planetas al hacer clic en la pantalla, donde se generan posiciones aleatorias en un plano invisible.
- **Órbitas Elípticas**: Los planetas se mueven en trayectorias elípticas alrededor del sol, simulando el movimiento real de los cuerpos celestes.
- **Texturas Personalizadas**: Se utilizan texturas personalizadas para los planetas y el sol, mejorando la apariencia visual del sistema. Si se presta la suficiente atención se pueden ver texturas no tan comunes, ejem, Estrella de la Muerte, digo otros planetas ficticios.
- **Controles de Cámara**: Incluye controles de cámara interactivos que permiten a los usuarios acercar, alejar y rotar la vista.

![Sistema Interactivo](https://cdn.glitch.global/7518ee42-8a3c-4c51-a8fe-c96b97634258/interactive_system_image.png?v=1732145974984)

#### Uso:

1. **Agregar Planetas**: Haz clic en cualquier lugar de la pantalla para crear un nuevo planeta en esa posición. La posición se determinará por la intersección del clic con un plano invisible en la escena.

2. **Aleatoriedad de los Planetas**: Todas las características de los planetas son generadas aleatoriamente en un cierto rango (tamaño, velocidad de traslación, rotación, órbita, etc).

3. **Visualizar la Órbita**: Cada planeta tendrá su propia trayectoria elíptica representada por una línea blanca. Los planetas se moverán alrededor del sol siguiendo estas trayectorias.

### Adiciones: 

- **Mejora visual de los botones**: Se han sustituido los antiguos botones por unos completamente nuevos más acordes a la aplicación.
- **Sustitución del fondo por un shader**: Se ha cambiado la imagen que se usaba como fondo a un shader que genera un patrón de estrellas.
- **Pantalla de carga hecha mediante shader**: Se ha modificado la pantalla de carga para que en vez de mostrar un vídeo del salto hiperespacial, genere un patrón similar mediante shaders.

## 3. Estructura del Código

El proyecto está compuesto por varios módulos, cada uno responsable de diferentes aspectos del sistema solar:

- **`render_objects.js`**: Funciones para crear el sol, planetas, lunas y anillos. Configura la escena y agrega los objetos al entorno.
  
- **`loading_screen.js`**: Muestra un shader que simula el salto hiperespacial como pantalla de carga mientras los recursos se están cargando.

- **`textures.js`**: Contiene las texturas utilizadas para el espacio, el sol, los planetas y otros objetos.

- **`background.js`**: Genera el patrón de estrellas para el fondo de la aplicación usando vertex shader y fragment shader.

## 4. Novedades de la versión 2

- **Sistema Solar**: panel de datos de cada astro (ES/EN), Plutón, cinturón de asteroides y de Kuiper, lunas de Júpiter y Saturno, cometa con cola, eclipses analíticos (Luna sobre la Tierra, lunas sobre Júpiter), escala real conmutable, control de tiempo físico (posiciones reales por efemérides, rotación ligada al tiempo, tiempo real 1 s = 1 s, salto a cualquier fecha entre 1800 y 2200) y bloom en el Sol.
- **Sistema Interactivo**: modo de gravedad real N-cuerpos (integrador leapfrog, fusión de masas, absorción por la estrella), lanzamiento arrastrando con trayectoria prevista, edición del planeta seleccionado, tres tipos de estrella, estelas, guardar/cargar, compartir por URL y captura PNG.
- **General**: sonido sintetizado con WebAudio (con botón de silencio), ES/EN, alto contraste, modo bajo consumo (automático en móvil), calidad adaptativa según FPS, regiones `aria-live` y gestos táctiles (pellizco; doble toque para centrar en el modo solar).

## 5. Desarrollo

```bash
npm install
npm run dev        # Vite en http://localhost:5173
npm run build      # genera dist/
npm start          # sirve dist/ con Express en http://localhost:3000 (PORT opcional)
npm test           # tests unitarios (servidor, datos, física, serialización, i18n)
npm run test:e2e   # Playwright (PW_CHANNEL=msedge para usar Edge local)
```

- Estructura: `client/` (código del navegador, empaquetado con Vite), `public/textures/` (texturas), `server.js` (Express), `test/` y `e2e/`.
- Texturas en `public/textures/` (Solar System Scope, CC BY 4.0; mapa especular de la Tierra de los ejemplos de three.js, MIT). Los cuerpos sin textura libre usan texturas procedurales.
- Navegación por hash: `#/` menú, `#/solar`, `#/interactive[?s=código]`. `Esc` vuelve al menú, `Espacio` pausa, `1-9`/`0` selecciona astro.
- `common.js` agrupa renderer, cámara, controles, bloom, resize, calidad adaptativa y `dispose`; `planets_data.js` y `physics.js` son módulos puros y probados.
