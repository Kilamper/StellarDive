import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";
import { showLoadingScreen } from "./loading_screen.js";
import { interactive_system_textures as textures } from "./textures.js";
import { loadBackground } from "./background.js";

let scene;
let camera;
let info;
let renderer;
let objetos = [];
let star,
  Planets = [],
  Moons = [];
let t0 = 0;
let accglobal = 0.001;
let timestamp;
const sun_texture = 'https://cdn.glitch.global/817ee296-207d-45b4-895a-5c13ffc0dcdc/sun.jpg';

let grid, perfil, plano;
const MAX_POINTS = 500;
let raycaster;
let npuntos;

const contentContainer = document.getElementById("content-container");

init();
animate();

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
  info.style.fontFamily = "Monospace";
  info.innerHTML = "Interactive System";
  contentContainer.appendChild(info);
  
  showLoadingScreen();
  
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(
    75,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
  );
  camera.position.set(0, 0, 40);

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

  //Creo un plano en z=0 que no muestro para la intersección
  let geometryp = new THREE.PlaneGeometry(400, 400);
  let materialp = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
  });
  plano = new THREE.Mesh(geometryp, materialp);
  plano.visible = false;
  scene.add(plano);

  //Rayo para intersección
  raycaster = new THREE.Raycaster();
  
  Star(4, sun_texture);

  //Polilínea dinámica prealojada ver https://threejs.org/docs/#manual/en/introduction/How-to-update-things
  let geometry = new THREE.BufferGeometry();
  // Tres valores por vértice
  let positions = new Float32Array(MAX_POINTS * 3);
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));

  //Rango a dibujar
  npuntos = 0;
  geometry.setDrawRange(0, npuntos);
  let material = new THREE.LineBasicMaterial({ color: 0xff0000 });
  perfil = new THREE.Line(geometry, material);
  //Añade al grafo de escena
  scene.add(perfil);

  //Manejador de eventos
  document.addEventListener("mousedown", onDocumentMouseDown);
  
  createFooter();
  
  t0 = Date.now();
}

function createFooter() {
  // Crear el div principal que contendrá el título y los botones
  const mainContainer = document.createElement('div');
  mainContainer.style.position = 'absolute';
  mainContainer.style.left = '50%';
  mainContainer.style.transform = 'translateX(-50%)';
  mainContainer.style.bottom = '40px'; // Ajusta la distancia desde la parte inferior
  mainContainer.style.textAlign = 'center'; // Centra el contenido

  // Crear el título y aplicarle estilos
  const title = document.createElement('h2');
  title.innerText = 'Pulsa en pantalla para agregar planetas';
  title.style.color = '#fff'; // Ajusta el color del texto del título
  title.style.marginBottom = '10px'; // Espacio entre el título y los botones
  title.style.fontFamily = "Monospace";
  title.style.fontSize = "18px";
  mainContainer.appendChild(title);

  // Añadir el contenedor principal al body
  contentContainer.append(mainContainer);
}

function onDocumentMouseDown(event) {
  //Conversión coordenadas del puntero
  const mouse = {
    x: (event.clientX / renderer.domElement.clientWidth) * 2 - 1,
    y: -(event.clientY / renderer.domElement.clientHeight) * 2 + 1,
  };

  //Intersección, define rayo
  raycaster.setFromCamera(mouse, camera);
  
  let radio = getRandom(0.5, 2.5);
  let speed = getRandom(-0.1, -0.001);
  let rotation = getRandom(0.001, 0.1);
  let f1 = getRandom(1, 2);
  let f2 = getRandom(1, 2);
  
  const keys = Object.keys(textures);
  let randomKey = keys[Math.floor(Math.random() * keys.length)];

  // Intersecta
  const intersects = raycaster.intersectObject(plano);
  // ¿Hay alguna intersección?
  if (intersects.length > 0) {
    //Añade vértice a la pòlilínea
    Planet(
      intersects[0].point.x,
      intersects[0].point.y,
      intersects[0].point.z,
      radio, speed, rotation,
      textures[randomKey],
      f1, f2,
    );
  }
}

function getRandom(min, max) {
    return Math.random() * (max - min) + min;
}

function Star(rad, tex) {
  let geometry = new THREE.SphereGeometry(rad, 20, 20);
  //Cargar textura del sol
  const loader = new THREE.TextureLoader();
  const texture = loader.load(tex);
  texture.colorSpace = THREE.SRGBColorSpace;
  let material = new THREE.MeshBasicMaterial({ map: texture });
  star = new THREE.Mesh(geometry, material);
  scene.add(star);
}

function Planet(px, py, pz, radio, vel, rot, tex, f1, f2) {
  let geometry = new THREE.SphereBufferGeometry(radio, 20, 20);
  const loader = new THREE.TextureLoader();
  const texture = loader.load(tex);
  texture.colorSpace = THREE.SRGBColorSpace;
  let material = new THREE.MeshBasicMaterial({ map: texture });

  let planet = new THREE.Mesh(geometry, material);
  
  // Posición inicial del planeta
  planet.position.set(px, py, pz);
  
  // Calcular la distancia radial del planeta al origen
  planet.userData.dist = Math.sqrt(px/f1 * px/f1 + py/f2 * py/f2);  // Distancia del planeta al Sol
  planet.userData.angle = Math.atan2(py, px);  // Ángulo inicial del planeta
  planet.userData.speed = vel;  // Velocidad angular
  planet.userData.rotate = rot;
  planet.userData.f1 = f1;
  planet.userData.f2 = f2;

  Planets.push(planet);
  scene.add(planet);
  
  //Dibuja trayectoria, con
  let curve = new THREE.EllipseCurve(
    0,
    0, // centro
    planet.userData.dist * f1,
    planet.userData.dist * f2 // radios elipse
  );
  //Crea geometría
  let points = curve.getPoints(50);
  let geome = new THREE.BufferGeometry().setFromPoints(points);
  let mate = new THREE.LineBasicMaterial({ color: 0xffffff });
  // Objeto
  let orbita = new THREE.Line(geome, mate);
  scene.add(orbita);
}

//Bucle de animación
function animate() {
  timestamp = (Date.now() - t0) * accglobal;
  
  requestAnimationFrame(animate);

  star.rotation.y += 0.0015;

  // Modifica rotación y posición de todos los planetas
  for (let object of Planets) {
    // Rotación propia del planeta
    object.rotation.y += object.userData.rotate;

    // Movimiento orbital alrededor del sol
    object.userData.angle += object.userData.speed; // Actualiza el ángulo según la velocidad
    
    // Calcula la nueva posición en función del ángulo y la distancia radial (coordenadas polares)
    object.position.x = object.userData.dist * object.userData.f1 * Math.cos(object.userData.angle);
    object.position.y = object.userData.dist * object.userData.f2 * Math.sin(object.userData.angle);
  }

  renderer.render(scene, camera);
}
