import * as THREE from "three";

let scene, renderer, camera, plane, hyperspaceMaterial, timeoutId, audioElement;

export function showLoadingScreen() {
  const contentContainer = document.getElementById("content-container");

  // Create the scene
  scene = new THREE.Scene();

  // Create the camera
  camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
  camera.position.z = 1; // Move the camera closer to cover the screen

  // Create the renderer
  renderer = new THREE.WebGLRenderer({ alpha: true }); // Allows transparency
  renderer.setSize(window.innerWidth, window.innerHeight);
  contentContainer.appendChild(renderer.domElement);

  // Create and configure the hyperspace animation
  createShaderPlane();

  // Play hyperspace audio
  playHyperspaceAudio();

  // Start the animation loop
  animate();

  // Set a 5-second timeout to hide the loading screen
  timeoutId = setTimeout(hideLoadingScreen, 5000);
}

function createShaderPlane() {
  const aspectRatio = window.innerWidth / window.innerHeight;
  const geometry = new THREE.PlaneGeometry(aspectRatio * 2, 2);

  // Define the hyperspace shader material
  hyperspaceMaterial = new THREE.ShaderMaterial({
    vertexShader: `
      varying vec2 vUV;
      uniform float uTime;

      void main() {
          vUV = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUV;
      uniform float uTime;

      void main() {
          vec2 uv = vUV - vec2(0.5); // Center the UV coordinates
          float radius = length(uv);

          // Generate radial star streaks
          float angle = atan(uv.y, uv.x);
          float streaks = abs(sin(angle * 40.0 - uTime * 15.0)) / (radius * 2.0 + 0.1);

          // Central flash effect
          float flash = exp(-pow(radius, 2.0) * 50.0) * sin(uTime * 8.0);

          // Combine effects: streaks and flash
          vec3 color = vec3(streaks * 0.9 + flash);

          // Fade out toward the edges
          color *= exp(-radius * 4.0);

          gl_FragColor = vec4(color, 1.0);
      }
    `,
    uniforms: {
      uTime: { value: 0.0 }, // Uniform for animation time
    },
    transparent: true,
  });

  // Create the plane mesh with the shader material
  plane = new THREE.Mesh(geometry, hyperspaceMaterial);
  scene.add(plane);
}

function animate() {
  requestAnimationFrame(animate);

  // Update the time uniform for the shader
  if (hyperspaceMaterial) {
    hyperspaceMaterial.uniforms.uTime.value += 0.01;
  }

  renderer.render(scene, camera); // Render the scene
}

function playHyperspaceAudio() {
  // Create an audio element and play the file
  audioElement = new Audio('https://cdn.glitch.global/7518ee42-8a3c-4c51-a8fe-c96b97634258/hyperspace_sound.mp3?v=1732147357854');
  audioElement.volume = 0.7; // Adjust volume as needed
  audioElement.play().catch((error) => {
    console.error("Audio playback failed:", error);
  });
}

export function hideLoadingScreen() {
  // Clear the timeout if it hasn't triggered yet
  if (timeoutId) {
    clearTimeout(timeoutId);
    timeoutId = null;
  }

  // Stop and clean up the audio
  if (audioElement) {
    audioElement.pause();
    audioElement.src = ""; // Free memory
    audioElement = null;
  }

  // Remove the renderer
  if (renderer) {
    renderer.dispose(); // Free WebGL context
    const parent = renderer.domElement.parentNode;
    if (parent) parent.removeChild(renderer.domElement);
  }

  // Clean up the shader material and scene
  if (scene) {
    scene.remove(plane);
    if (plane) {
      plane.geometry.dispose();
      if (plane.material) plane.material.dispose();
      plane = null; // Prevent memory leaks
    }
  }
}
