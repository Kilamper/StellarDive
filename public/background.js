import * as THREE from 'three';

export function loadBackground() {
  const vertexShader = `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const fragmentShader = `
    uniform float time;
    varying vec2 vUv;
    void main() {
      vec3 color = vec3(0.0);
      float stars = fract(sin(dot(vUv.xy, vec2(12.9898, 78.233))) * 43758.5453);
      if (stars > 0.99) { // Increase the threshold to generate fewer stars
        color = vec3(1.0);
      }

      gl_FragColor = vec4(color, 1.0);
    }
  `;

  const starMaterial = new THREE.ShaderMaterial({
    vertexShader: vertexShader,
    fragmentShader: fragmentShader,
    side: THREE.BackSide
  });

  const starGeometry = new THREE.SphereGeometry(500, 32, 32);
  const starMesh = new THREE.Mesh(starGeometry, starMaterial);

  return starMesh;
}