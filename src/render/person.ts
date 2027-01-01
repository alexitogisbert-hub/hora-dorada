/** Piel, ojos, pelo y tela de las personas. El color de vértice trae: r = luz que llega al hueco, g = ojo, b = piel. */
import { ShaderChunk } from 'three';

export type PersonKind = 'piel' | 'tela' | 'ropa' | 'pelo';

const PARS = /* glsl */ `
uniform vec4 uTint; uniform vec4 uHem; varying float vTall;
float pAo = 1.0, pEye = 0.0, pSkin = 0.0;`;

/** Luz directa: la piel deja pasar rojo en el borde de la sombra; el pelo brilla en banda, a lo largo de la fibra. */
const LIGHTS = ShaderChunk.lights_physical_pars_fragment
  .replace('vec3 irradiance = dotNL * directLight.color;', /* glsl */ `
	float rawNL = dot( geometryNormal, directLight.direction );
	vec3 bleed = vec3( 0.2, 0.052, 0.022 ) * ( pSkin * ( 1.0 - pEye ) ) * smoothstep( -0.35, 0.12, rawNL ) * (1.0 - smoothstep(0.05, 0.75, rawNL ));
	vec3 irradiance = ( dotNL * mix( 1.0, pAo, 0.45 ) + bleed ) * directLight.color;`)
  .replace('reflectedLight.directSpecular += irradiance * specularBRDF', /* glsl */ `
	#ifdef PELO
		vec3 fib = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz + 0.001 ); fib = normalize( fib - geometryNormal * dot( fib, geometryNormal ) );
		vec3 hv = normalize( directLight.direction + geometryViewDir );
		float shiftK = ( diffuseColorLum - 0.5 ) * 0.16, th = dot( normalize( fib + geometryNormal * ( 0.06 + shiftK ) ), hv ), th2 = dot( normalize( fib - geometryNormal * ( 0.12 - shiftK ) ), hv );
		specularBRDF = vec3( 0.006 ) * pow( max( 1.0 - th * th, 0.0 ), 60.0 ) + material.diffuseColor * 0.2 * pow( max( 1.0 - th2 * th2, 0.0 ), 22.0 );
	#endif
	reflectedLight.directSpecular += irradiance * specularBRDF`);

export function person(kind: PersonKind, f: string, v: string): [string, string] {
  const hair = kind === 'pelo';
  v = v.replace('#include <common>', '#include <common>\nvarying float vTall;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTall = position.z;');
  // el cráneo no debe proyectar triángulos de sombra sobre los mechones que lo tocan
  if (hair) v = v.replace('#include <common>', '#include <common>\nuniform vec3 uSunDir;').replace('#include <shadowmap_vertex>', ShaderChunk.shadowmap_vertex.replace('* directionalLightShadows[ i ].shadowNormalBias, 0 )', '* directionalLightShadows[ i ].shadowNormalBias + uSunDir * 0.16, 0 )'));
  f = f.replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\n' + PARS);
  f = f.replace('#include <lights_physical_pars_fragment>', (hair ? 'float diffuseColorLum = 0.5;\n' : '') + LIGHTS);
  // los mechones son láminas con normales de volumen: no se invierten por detrás
  if (hair) f = '#define PELO\n' + f.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  f = f.replace('#include <color_fragment>', /* glsl */ `
    #ifdef USE_COLOR
      pAo = vColor.r; pEye = step(0.5, vColor.g); pSkin = vColor.b;
    #endif
    ${kind === 'tela' ? /* glsl */ `{ // la misma prenda en otro color
      float lum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)), top = smoothstep(uHem.x - 0.004, uHem.x + 0.004, vTall) * step(vTall, uHem.y);
      diffuseColor.rgb = mix(diffuseColor.rgb, uTint.rgb * (0.12 + lum * uHem.z), uTint.a * top * (1.0 - smoothstep(0.25, 0.6, pSkin)));
    }` : ''}
    ${hair ? 'diffuseColorLum = clamp(dot(diffuseColor.rgb, vec3(0.333)) * 4.0, 0.0, 1.0); pAo = mix(pAo, 1.0, 0.25);' : ''}
    ${kind === 'piel' ? 'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.8, 0.79, 0.8), pEye);' : ''}`);
  f = f.replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
    ${hair ? 'roughnessFactor = 0.62;' : /* glsl */ `{ float pore = (h12(floor(vMapUv * 1100.0)) - 0.5) * (1.0 - smoothstep(0.8, 4.0, vFogDepth));
      roughnessFactor = mix(max(roughnessFactor, 0.62), clamp(roughnessFactor * 0.92 + pore * 0.2, 0.3, 1.0), pSkin);
      roughnessFactor = mix(roughnessFactor, 0.07, pEye) * (1.0 - 0.3 * uWet); }`}`);
  // la lluvia oscurece la tela
  if (kind === 'tela' || kind === 'ropa') f = f.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\ndiffuseColor.rgb *= 1.0 - 0.3 * uWet * (1.0 - pSkin);');
  f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (pEye > 0.5) normal = nonPerturbedNormal;');
  f = f.replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
    { float edge = 1.0 - saturate(dot(normal, normalize(vViewPosition))), hollow = mix(pAo, 1.0, 0.08);
      // rebote dentro de los pliegues: en la piel es cálido, nunca gris
      vec3 dark = mix(vec3(hollow), pow(vec3(hollow), vec3(0.62, 0.95, 1.08)), pSkin);
      reflectedLight.indirectDiffuse *= dark * mix(vec3(1.35 + 0.55 * pow(edge, 3.0)), vec3(1.6, 1.5, 1.44) * (1.0 + 0.35 * edge * edge), pSkin);
      reflectedLight.directSpecular *= 1.0 - pow(edge, 4.0); // sin chispas en el perfil
      reflectedLight.indirectSpecular *= mix(hollow * hollow, 1.0, pEye * 0.75) * mix(0.55, 1.0, max(pSkin, pEye)); }`);
  return [f, v];
}
