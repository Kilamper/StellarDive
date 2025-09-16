import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";
import { solar_system_textures as textures } from "./textures.js";
import { showLoadingScreen } from './loading_screen.js';
import { GUI } from 'three/examples/jsm/libs/lil-gui.module.min.js'
import { createSolarSystem } from './render_objects.js';
import { loadBackground } from "./background.js";

let scene, renderer;
let camera;
let info;
let grid;
let Stars = [],
  Planets = [],
  Moons = [],
  Atmospheres = [],
  PlanetsOrbits = [],
  MoonsOrbits = [];
let t0 = 0;
let accglobal = 0.001;
let timestamp;
let speed = { translation: 1, rotation: 1 };
let orbit = { global: true, planets: true, moons: false };
let front_view = true;
let point_view = 5;
let camera_point = undefined;
let camera_angle = 0;

let starMaterial, starMesh;

// GUI
const gui = new GUI();
const contentContainer = document.getElementById("content-container");

init();
animationLoop();

function init() {
  // Crear info div
  info = document.createElement("div");
  info.style.position = "absolute";
  info.style.top = "60px";
  info.style.width = "100%";
  info.style.textAlign = "center";
  info.style.color = "#fff";
  info.style.fontWeight = "bold";
  info.style.fontSize = "18px";
  info.style.backgroundColor = "transparent";
  info.style.zIndex = "1";
  info.style.fontFamily = "Monospace";
  info.innerHTML = "Solar System";
  contentContainer.appendChild(info);
  
  showLoadingScreen();

  // Definición de cámara
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
  camera.position.set(0, 5, 60);

  renderer = new THREE.WebGLRenderer();
  renderer.setSize(window.innerWidth, window.innerHeight);
  contentContainer.appendChild(renderer.domElement);
  
  // Create star background using shaders
  const backgroundScene = new THREE.Scene();
  const backgroundCamera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
  backgroundScene.add(loadBackground());

  const renderTarget = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight);
  renderer.setRenderTarget(renderTarget);
  renderer.render(backgroundScene, backgroundCamera);
  renderer.setRenderTarget(null);

  scene.background = renderTarget.texture;

  let camcontrols = new OrbitControls(camera, renderer.domElement);

  //Objetos
  createSolarSystem(scene, Stars, Planets, PlanetsOrbits, Moons, MoonsOrbits, speed, orbit, textures);
  
  //Luz ambiental
  const Lamb = new THREE.AmbientLight(0xffffff, 0.05);
	scene.add(Lamb);
  
  //Luz puntual indicando color, intensidad, distancia máxima (0 no límite)
  const Lpunt = new THREE.PointLight(0xffffff, 2, 0, 4);
  Lpunt.position.set(0, 0, 0);
  Lpunt.castShadow = true;
  scene.add(Lpunt);
  
  // GUI para controlar la velocidad de los planetas
  const Speed_Info = gui.addFolder('Modificar velocidad');
  Speed_Info.add(speed, 'translation', -10, 10, 0.1).name('Traslación'); // Slider de velocidad de translación
  Speed_Info.add(speed, 'rotation', -5, 5, 0.1).name('Rotación'); // Slider de velocidad de rotación
  Speed_Info.open();
  
  // GUI para mostrar u ocultar órbitas
  const Orbit_Info = gui.addFolder('Mostrar/Ocultar las órbitas');
  Orbit_Info.add(orbit, 'global').name('En general').onChange(updateOrbitVisibility);
  Orbit_Info.add(orbit, 'planets').name('Planetas').onChange(updateOrbitVisibility);
  Orbit_Info.add(orbit, 'moons').name('Lunas').onChange(updateOrbitVisibility);
  Orbit_Info.open();

  // GUI para seleccionar el punto de vista
  const View_Info = gui.addFolder('Punto de vista');
  View_Info.add({ front_view }, 'front_view').name('Vista Frontal').onChange(() => {
    point_view *= -1;
  });
  View_Info.open();
  
  createButtons(Stars[0], Planets);
  
  //Inicio tiempo
  t0 = Date.now();
}


// Función para actualizar visibilidad de órbitas
function updateOrbitVisibility() {
  // Visibilidad de las órbitas de los planetas
  for (let orbita of PlanetsOrbits) {
    orbita.visible = orbit.global && orbit.planets;
  }
  // Visibilidad de las órbitas de las lunas
  for (let orbita of MoonsOrbits) {
    orbita.visible = orbit.global && orbit.moons;
  }
}

function createButton(planet, name) {
  const label = document.createElement('label');
  label.className = 'label';

  const input = document.createElement('input');
  input.type = 'radio';
  input.name = 'planet-radio';
  input.value = name;
  input.id = name;
  input.style.display = 'none';
  input.onclick = () => {
    if (planet === Stars[0]) {
      camera_point = undefined;
      camera.position.set(0, 5, 60);
      camera.lookAt(Stars[0].position);
    } else {
      camera_point = planet;
    }
  };

  const span = document.createElement('span');
  span.className = 'text';
  span.innerText = name;

  label.appendChild(input);
  label.appendChild(span);

  return label;
}

function createButtons() {
  const mainContainer = document.createElement('div');
  mainContainer.style.position = 'absolute';
  mainContainer.style.left = '50%';
  mainContainer.style.transform = 'translateX(-50%)';
  mainContainer.style.bottom = '40px';
  mainContainer.style.textAlign = 'center';

  const title = document.createElement('h2');
  title.innerText = 'Selecciona un punto de vista';
  title.style.color = '#fff';
  title.style.marginBottom = '10px';
  title.style.fontFamily = "Monospace";
  title.style.fontSize = "18px";
  mainContainer.appendChild(title);

  const buttonContainer = document.createElement('div');
  buttonContainer.className = 'radio-input';

  const solButton = createButton(Stars[0], 'Sol');
  solButton.querySelector('input').checked = true; // Select "Sol" by default
  buttonContainer.append(solButton);
  buttonContainer.append(createButton(Planets[0], 'Mercurio'));
  buttonContainer.append(createButton(Planets[1], 'Venus'));
  buttonContainer.append(createButton(Planets[3], 'Tierra'));
  buttonContainer.append(createButton(Planets[5], 'Marte'));
  buttonContainer.append(createButton(Planets[6], 'Júpiter'));
  buttonContainer.append(createButton(Planets[7], 'Saturno'));
  buttonContainer.append(createButton(Planets[8], 'Urano'));
  buttonContainer.append(createButton(Planets[9], 'Neptuno'));

  mainContainer.appendChild(buttonContainer);
  contentContainer.append(mainContainer);
}

// Bucle de animación
function animationLoop() {
  const currentTime = Date.now();
  const deltaTime = (currentTime - t0) * accglobal;  // Diferencia de tiempo en cada fotograma
  t0 = currentTime;

  requestAnimationFrame(animationLoop);

  Stars[0].rotation.y += 0.0015 * speed.rotation;

  if (camera_point != undefined) {
    // Incremento de ángulo basado en el delta de tiempo
    camera_angle += camera_point.userData.speed * deltaTime * speed.translation;
    // Aplica el cambio de posición
    camera.position.x = Math.cos(camera_point.userData.angle) * camera_point.userData.f2 * (camera_point.userData.dist - point_view);
    camera.position.z = Math.sin(camera_point.userData.angle) * camera_point.userData.f1 * (camera_point.userData.dist - point_view);
    camera.position.y = 1;
    camera.lookAt(camera_point.position);
  }

  // Calcula el movimiento incremental para los planetas
  for (let object of Planets) {
    // Incremento de ángulo basado en el delta de tiempo
    object.userData.angle += object.userData.speed * deltaTime * speed.translation;
    
    // Aplica el cambio de posición
    object.position.x = Math.cos(object.userData.angle) * object.userData.f2 * object.userData.dist;
    object.position.z = Math.sin(object.userData.angle) * object.userData.f1 * object.userData.dist;
    object.rotation.y += object.userData.rotate * speed.rotation;
  }

  // Calcula el movimiento incremental para las lunas
  for (let object of Moons) {
    // Incremento de ángulo basado en el delta de tiempo
    object.userData.angle += object.userData.speed * deltaTime * speed.translation;

    // Aplica el cambio de posición
    object.position.x = Math.cos(object.userData.angle) * object.userData.dist;
    object.position.z = Math.sin(object.userData.angle) * object.userData.dist;
  }

  renderer.render(scene, camera);
}