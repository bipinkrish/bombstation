import * as THREE from 'three';

export interface PartMesh {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

export interface CharacterData {
  parts: Record<string, PartMesh>;
  texture: ArrayBuffer | null;
  mask: ArrayBuffer | null;
}

interface Placement {
  part: string;
  position: [number, number, number];
  armDown: boolean;
  side: -1 | 0 | 1;
}

/*
 * The standing pose, from the game's own rig numbers (bacommon.characterranges / characterrig):
 * body centers, then each joint pinned to the next. Limb art lies along its z axis, so limbs hang
 * by turning 90 degrees about x. The right side is authored at -x, the left mirrors it.
 */
const TORSO_Y = 1.8;
const PELVIS_Y = 1.66;
const HEAD_Y = 2.25;

function placements(): Placement[] {
  const out: Placement[] = [
    { part: 'head', position: [0, HEAD_Y, 0], armDown: false, side: 0 },
    { part: 'torso', position: [0, TORSO_Y, 0], armDown: false, side: 0 },
    { part: 'pelvis', position: [0, PELVIS_Y, 0], armDown: false, side: 0 },
  ];
  for (const s of [-1, 1] as const) {
    const shoulderX = s * 0.15;
    const upperArmY = TORSO_Y + 0.14 - 0.1;
    const elbowY = upperArmY - 0.07;
    const lowerArmY = elbowY - 0.08;
    out.push(
      { part: 'upper_arm', position: [shoulderX + 0.02 * s, upperArmY, 0], armDown: true, side: s },
      { part: 'fore_arm', position: [shoulderX + 0.02 * s, lowerArmY, 0], armDown: true, side: s },
      { part: 'hand', position: [shoulderX + 0.02 * s, lowerArmY - 0.04, 0], armDown: true, side: s },
    );

    const hipX = s * 0.1;
    const upperLegY = PELVIS_Y - 0.01 - 0.05;
    const kneeY = upperLegY - 0.05;
    const lowerLegY = kneeY - 0.05;
    const ankleY = lowerLegY - 0.05;
    out.push(
      { part: 'upper_leg', position: [hipX, upperLegY, 0], armDown: true, side: s },
      { part: 'lower_leg', position: [hipX, lowerLegY, 0], armDown: true, side: s },
      { part: 'toes', position: [hipX, ankleY + 0.04, 0.05], armDown: false, side: s },
    );
  }
  return out;
}

function geometryOf(mesh: PartMesh): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(mesh.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(mesh.normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(mesh.uvs, 2));
  geometry.setIndex(mesh.indices);
  return geometry;
}

/** A character's parts in standing pose, feet on y = 0, sharing one material per tint. */
export class CharacterTemplate {
  private geometries = new Map<string, THREE.BufferGeometry>();
  private materials = new Map<string, THREE.MeshStandardMaterial>();
  private lift = 0;

  constructor(
    data: CharacterData,
    private map: THREE.Texture | null,
    private mask: THREE.Texture | null,
  ) {
    for (const [part, mesh] of Object.entries(data.parts)) this.geometries.set(part, geometryOf(mesh));
    const probe = this.build('#ffffff');
    this.lift = -new THREE.Box3().setFromObject(probe).min.y;
  }

  private material(color: string): THREE.MeshStandardMaterial {
    let material = this.materials.get(color);
    if (material) return material;
    const tint = new THREE.Color(color);
    material = new THREE.MeshStandardMaterial({
      map: this.map,
      color: this.map ? 0xffffff : tint,
      roughness: 0.8,
      metalness: 0,
    });
    if (this.map) {
      material.emissive.set(0xffffff);
      material.emissiveMap = this.map;
      material.emissiveIntensity = 0.28;
    }
    if (this.map && this.mask) {
      const mask = this.mask;
      material.onBeforeCompile = (shader) => {
        shader.uniforms.maskMap = { value: mask };
        shader.uniforms.tint = { value: tint };
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform sampler2D maskMap;\nuniform vec3 tint;')
          .replace(
            '#include <map_fragment>',
            '#include <map_fragment>\n  vec3 teamTint = mix(vec3(1.0), tint * 1.6, texture2D(maskMap, vMapUv).r);\n  diffuseColor.rgb *= teamTint;',
          )
          .replace(
            '#include <emissivemap_fragment>',
            '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= teamTint;',
          );
      };
      material.customProgramCacheKey = () => 'character-tint';
    }
    this.materials.set(color, material);
    return material;
  }

  private build(color: string): THREE.Group {
    const group = new THREE.Group();
    const material = this.material(color);
    for (const p of placements()) {
      const geometry = this.geometries.get(p.part);
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...p.position);
      if (p.armDown) mesh.rotation.x = Math.PI / 2;
      if (p.side === 1) mesh.scale.x = -1;
      mesh.castShadow = true;
      mesh.userData.shared = true;
      group.add(mesh);
    }
    return group;
  }

  instance(color: string): THREE.Group {
    const group = this.build(color);
    group.position.y = this.lift;
    const holder = new THREE.Group();
    holder.add(group);
    return holder;
  }

  dispose() {
    for (const geometry of this.geometries.values()) geometry.dispose();
    for (const material of this.materials.values()) material.dispose();
    this.map?.dispose();
    this.mask?.dispose();
  }
}
