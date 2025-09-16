import * as THREE from "three";

let uniforms = {};

export function createSolarSystem(scene, Stars, Planets, PlanetsOrbits, Moons, MoonsOrbits, speed, orbit, textures) {
  Star(8, scene, textures.sun, Stars);

  Planet(0.5, 14, -1, 0.001, 1.0, 1.1, scene, speed, Planets, PlanetsOrbits, textures.mercury);
  Planet(0.75, 19, -0.5, -0.005, 1.0, 1.2, scene, speed, Planets, PlanetsOrbits, textures.venus);
  Planet(0.77, 19, -0.5, 0.001, 1.0, 1.2, scene, speed, Planets, PlanetsOrbits, textures.venus_atmosphere);
  Planet(1, 24, -0.25, 0.05, 1.0, 1.2, scene, speed, Planets, PlanetsOrbits, textures.earth, textures.earth_bump, textures.earth_spec, undefined, textures.earth_night);
  Planet(1.03, 24, -0.25, -0.001, 1.0, 1.2, scene, speed, Planets, PlanetsOrbits, textures.earth_cloudmap, undefined, undefined, textures.earth_cloudtrans);
  Planet(0.8, 29, -0.125, 0.05, 1.0, 1.3, scene, speed, Planets, PlanetsOrbits, textures.mars);
  Planet(2.5, 36, -0.025, 0.12, 1.0, 1.4, scene, speed, Planets, PlanetsOrbits, textures.jupiter);
  Planet(2, 44, -0.0125, 0.11, 1.0, 1.5, scene, speed, Planets, PlanetsOrbits, textures.saturn);
  Planet(1.5, 50, -0.0025, -0.07, 1.0, 1.6, scene, speed, Planets, PlanetsOrbits, textures.uranus);
  Planet(1.6, 56, -0.00125, 0.075, 1.0, 1.7, scene, speed, Planets, PlanetsOrbits, textures.neptune);

  Moon(Planets[3], 0.2, 2, -0.75, Moons, MoonsOrbits, orbit, textures.moon);
  Rings(Planets[7], 2.2, 3.4, textures.saturn_rings);
}

function Star(rad, scene, tex, Stars) {
  let geometry = new THREE.SphereGeometry(rad, 20, 20);
  //Cargar textura del sol
  const loader = new THREE.TextureLoader();
  const texture = loader.load(tex);
  texture.colorSpace = THREE.SRGBColorSpace;
  let material = new THREE.MeshBasicMaterial({ map: texture });
  let star = new THREE.Mesh(geometry, material);
  Stars.push(star);
  scene.add(star);
}

function Planet(radio, dist, vel, rot, f1, f2, scene, speed, Planets, PlanetsOrbits, tex, texbump = undefined, texspec = undefined, texalpha = undefined, texshader = undefined) {
  let geom = new THREE.SphereGeometry(radio, 30, 30);
  //Cargar textura
  const loader = new THREE.TextureLoader();
  const texture = loader.load(tex);
  texture.colorSpace = THREE.SRGBColorSpace;

  let mat;

  if (texshader == undefined) {
    mat = new THREE.MeshPhongMaterial({ map: texture });
  } else if (texshader != undefined) {
    const texture_night = loader.load(texshader);
    uniforms = {
      texture1: { value: texture },
      texture2: { value: texture_night },    
      u_resolution: {
        type: "v2",
        value: new THREE.Vector2(),
      },
    };
    mat = new THREE.ShaderMaterial({
    uniforms: uniforms,
    fragmentShader: fragmentShader(),
    vertexShader: vertexShader(),
  });
  }

  //Rugosidad
  if (texbump != undefined) {
    mat.bumpMap = loader.load(texbump);
    mat.bumpScale = 1;
  }

  //Especular
  if (texspec != undefined) {
    mat.specularMap = loader.load(texspec);
    mat.specular = new THREE.Color("grey");
  }

  //Transparencia
  if (texalpha != undefined) {
    //Con mapa de transparencia
    mat.alphaMap = loader.load(texalpha);
    mat.transparent = true;
    mat.side = THREE.DoubleSide;
    mat.opacity = 1.0;
  }

  let planet = new THREE.Mesh(geom, mat);
  planet.userData.dist = dist;
  planet.userData.speed = vel * speed.translation;
  planet.userData.rotate = rot * speed.rotation;
  planet.userData.f1 = f1;
  planet.userData.f2 = f2;
  planet.userData.angle = 0;

  Planets.push(planet);
  scene.add(planet);

  //Dibuja trayectoria, con
  let curve = new THREE.EllipseCurve(
    0,
    0, // centro
    dist * f2,
    dist * f1 // radios elipse
  );
  //Crea geometría
  let points = curve.getPoints(50);
  let geome = new THREE.BufferGeometry().setFromPoints(points);
  let mate = new THREE.LineBasicMaterial({ color: 0xffffff });
  // Objeto
  let orbita = new THREE.Line(geome, mate);
  orbita.rotateX(Math.PI / 2);
  PlanetsOrbits.push(orbita);
  scene.add(orbita);
}

function Moon(planet, radio, dist, vel, Moons, MoonsOrbits, orbit, tex) {
  var geom = new THREE.SphereGeometry(radio, 10, 10);
  //Cargar textura
  const loader = new THREE.TextureLoader();
  const texture = loader.load(tex);
  texture.colorSpace = THREE.SRGBColorSpace;
  var mat = new THREE.MeshPhongMaterial({ map: texture });
  var moon = new THREE.Mesh(geom, mat);
  moon.userData.dist = dist;
  moon.userData.speed = vel;
  moon.userData.angle = 0;
  moon.castShadow = true;
  Moons.push(moon);
  planet.add(moon);

  //Dibuja trayectoria, con
  let curve = new THREE.EllipseCurve(
    0,
    0, // centro
    dist,
    dist // radios elipse
  );
  //Crea geometría
  let points = curve.getPoints(20);
  let geome = new THREE.BufferGeometry().setFromPoints(points);
  let mate = new THREE.LineBasicMaterial({ color: 0xffffff });
  // Objeto
  let orbita = new THREE.Line(geome, mate);
  orbita.rotateX(Math.PI / 2);
  orbita.visible = orbit.moons;
  MoonsOrbits.push(orbita);
  planet.add(orbita);
}

function Rings(planet, innerRadius, outerRadius, tex) {
  // Cargar textura
  const loader = new THREE.TextureLoader();
  const texture = loader.load(tex);
  texture.colorSpace = THREE.SRGBColorSpace;

  const geometry = new THREE.RingGeometry(2, 4, 64);
  var pos = geometry.attributes.position;
  var v3 = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v3.fromBufferAttribute(pos, i);
    geometry.attributes.uv.setXY(i, v3.length() < 3 ? 0 : 1, 1);
  }
  // adjustRingGeometry(geometry);

  const material = new THREE.MeshBasicMaterial({
    map: texture,
    side: THREE.DoubleSide,
    transparent: true,
  });

  // Crear el mesh del anillo
  const ring = new THREE.Mesh(geometry, material);
  ring.rotation.x = Math.PI / 2; // Rotar el anillo para que esté horizontal

  // Añadir el anillo al planeta
  planet.add(ring);
}

function fragmentShader() {
  return `
        uniform sampler2D texture1;
        uniform sampler2D texture2;
        varying vec2 vUv;
        varying vec3 v_Luz;
        varying vec3 v_Normal;

        void main() {
            float LdotN = dot(v_Luz, v_Normal);
            //Utiliza distinta textura en función de si mira hacia la luz (LdotN>0) o no hacia la luz
            if (LdotN > 0.0) {
              gl_FragColor = vec4( texture2D(texture1, vUv).rgb * LdotN, 1.0);//Pondera color por LdotN, Lambert
            } else {
              gl_FragColor = vec4( texture2D(texture2, vUv).rgb, 1.0);
            }
          }
			  `;
}

function vertexShader() {
  return `
        varying vec2 vUv;
        varying vec3 v_Normal;
        varying vec3 v_Luz;
        
				void main() {
				  vUv = uv;
				  vec4 modelViewPosition = modelViewMatrix * vec4(position, 1.0);
          //Posición del sol
          vec4 viewSunPos = viewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          //Normal
          v_Normal = normalize( normalMatrix * normal );
          //Vector hacia el sol, la fuente de luz
          v_Luz = normalize(viewSunPos.xyz - modelViewPosition.xyz);
				  gl_Position = projectionMatrix * modelViewPosition; 
				}
			  `;
}