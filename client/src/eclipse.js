import * as THREE from 'three';

// Sombras analíticas entre esferas (eclipses): barato y sin mapas de sombras.
// Cada receptor tiene hasta MAX_OCC esferas oclusoras (xyz = centro en mundo, w = radio).
export const MAX_OCC = 5;

export function makeOccUniform() {
  return { value: Array.from({ length: MAX_OCC }, () => new THREE.Vector4(0, 0, 0, 0)) };
}

export const OCC_GLSL = /* glsl */ `
  uniform vec4 uOcc[${MAX_OCC}];
  float occlusion(vec3 P) {
    vec3 L = normalize(-P); // el Sol está en el origen
    float lit = 1.0;
    for (int i = 0; i < ${MAX_OCC}; i++) {
      vec4 o = uOcc[i];
      if (o.w > 0.0) {
        vec3 d = o.xyz - P;
        float tt = dot(d, L);
        if (tt > 0.0) lit *= smoothstep(o.w * 0.8, o.w * 1.15, length(d - L * tt));
      }
    }
    return lit;
  }
`;

/** Añade oclusión analítica a un MeshPhongMaterial. */
export function patchPhongOcclusion(material, uniform) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uOcc = uniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOccPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOccPos = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vOccPos;\n${OCC_GLSL}`)
      .replace('#include <dithering_fragment>', 'gl_FragColor.rgb *= mix(0.1, 1.0, occlusion(vOccPos));\n#include <dithering_fragment>');
  };
  material.customProgramCacheKey = () => 'occ-phong';
  return material;
}

/** Actualiza los oclusores de un receptor a partir de objetos y radios en mundo. */
export function updateOccluders(uniform, sources) {
  const v = new THREE.Vector3();
  for (let i = 0; i < MAX_OCC; i++) {
    const s = sources[i];
    if (s) {
      s.obj.getWorldPosition(v);
      uniform.value[i].set(v.x, v.y, v.z, s.radius());
    } else uniform.value[i].w = 0;
  }
}
