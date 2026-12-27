import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CharacterTemplate, type CharacterData } from './character';
import { ktx2ToTexture } from './ktx2';
import { blockFaces, isTopFace, trimBlocks } from './geometry';
import { clampCoord, ridersOf, round3, snap, snapToBlocks } from './ops';
import { FACE_TEXTURES, MATERIALS, TEAM_COLORS, THEMES, type FaceTexture, type ThemeLook } from './palette';
import { powerLook, POWERUP_TYPES } from './powerups';
import type { Asset, Block, Brush, Level, Marker, MarkerKind, Selection, Team, Tool } from './types';

export interface BackdropData {
  mesh: { positions: number[]; normals: number[]; uvs: number[]; indices: number[] };
  texture: ArrayBuffer | null;
}

export type ThumbnailMap = Record<string, string>;

export interface PieceData {
  id: string;
  atlas: string;
  size: [number, number, number];
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

export type AtlasData = Record<string, ArrayBuffer>;

export type PropsData = Record<string, { mesh: BackdropData['mesh']; texture: ArrayBuffer | null }>;

export interface ControllerHost {
  getLevel(): Level;
  getTool(): Tool;
  getBrush(): Brush;
  select(selection: Selection): void;
  /** Start a gesture: pushes one undo step; later update() calls don't. */
  checkpoint(): void;
  update(fn: (level: Level) => Level): void;
  placeBlock(block: Omit<Block, 'id'>): void;
  placeMarker(kind: MarkerKind, at: { x: number; y: number; z: number }, opts?: { team?: Team; power?: string }): void;
  erase(selection: NonNullable<Selection>): void;
}

const PIECE_TURN: Record<string, number> = { '-z': 0, '+x': Math.PI / 2, '+z': Math.PI, '-x': (3 * Math.PI) / 2 };

const GRID = 1;
const MARKER_GRID = 0.5;
const DEFAULT_SIZE = 4;
const CLICK_SLOP = 4;

interface Entry<T extends THREE.Object3D> {
  object: T;
  sig: string;
}

type AssetTarget = {
  ghost: [number, number, number, number, number, number];
  block?: Omit<Block, 'id'>;
  marker?: { kind: MarkerKind; team: Team; power?: string; at: { x: number; y: number; z: number } };
};

type Surface = { point: THREE.Vector3; normal: THREE.Vector3; blockId: string | null };

type Drag =
  | {
      type: 'draw';
      tool: 'box' | 'ramp';
      baseY: number;
      anchor: { x: number; z: number };
      moved: boolean;
      startPx: [number, number];
    }
  | { type: 'marker'; id: string }
  | {
      type: 'block';
      id: string;
      planeY: number;
      start: { x: number; z: number };
      orig: { x: number; z: number };
      riders: { id: string; x: number; z: number }[];
      applied: { x: number; z: number };
    };

export class SceneController {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(42, 1, 0.1, 600);
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private raycaster = new THREE.Raycaster();
  private hemi = new THREE.HemisphereLight();
  private sun = new THREE.DirectionalLight();
  private grid: THREE.GridHelper | null = null;
  private blocks = new Map<string, Entry<THREE.Mesh>>();
  private markers = new Map<string, Entry<THREE.Group>>();
  private ghost: THREE.LineSegments;
  private highlight = new THREE.Group();
  private backdrop: THREE.Mesh | null = null;
  private trim = new THREE.Group();
  private trimSig = '';
  private props = new Map<string, THREE.Mesh>();
  private character: CharacterTemplate | null = null;
  private atlasTextures = new Map<string, THREE.Texture>();
  private faceMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private pieces = new Map<string, { data: PieceData; geometry: THREE.BufferGeometry }>();
  private pieceMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private lastLevel: Level | null = null;
  private selection: Selection = null;
  private hover: Selection = null;
  private theme: string | null = null;
  private drag: Drag | null = null;
  private pointerDownPx: [number, number] | null = null;
  private deselectOnUp = false;
  private frameQueued = false;
  private observer: ResizeObserver;
  private disposed = false;

  constructor(
    private container: HTMLElement,
    private host: ControllerHost,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';

    this.camera.position.set(0, 20, 26);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = false;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 160;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.controls.addEventListener('change', () => this.requestRender());

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.scene.add(this.hemi, this.sun, this.sun.target, this.highlight, this.trim);

    this.ghost = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
      new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.9 }),
    );
    this.ghost.renderOrder = 20;
    this.ghost.visible = false;
    this.scene.add(this.ghost);

    // Capture phase so a tool can claim a drag before OrbitControls sees it.
    container.addEventListener('pointerdown', this.onPointerDown, true);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('pointerleave', this.onPointerLeave);
    this.renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
  }

  // --- Syncing with app state -------------------------------------------------

  setLevel(level: Level) {
    this.lastLevel = level;
    this.applyTheme(THEMES[level.theme], level.theme);
    this.syncBlocks(level);
    this.syncMarkers(level);
    this.fitShadow(level);
    this.refreshHighlight();
    this.requestRender();
  }

  /** Reference scenery read from the player's own game files. */
  setBackdrop(data: BackdropData | null) {
    if (this.backdrop) {
      this.disposeObject(this.backdrop);
      this.backdrop = null;
    }
    if (data) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.mesh.positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(data.mesh.normals, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(data.mesh.uvs, 2));
      geometry.setIndex(data.mesh.indices);

      const texture = data.texture ? this.decodeTexture(data.texture) : null;
      const material = new THREE.MeshStandardMaterial({
        map: texture,
        color: texture ? 0xffffff : 0x9a93ae,
        roughness: 1,
        metalness: 0,
        side: THREE.DoubleSide,
      });
      liftGameArt(material, texture, 0.38);
      this.backdrop = new THREE.Mesh(geometry, material);
      this.backdrop.receiveShadow = true;
      this.scene.add(this.backdrop);
    }
    this.requestRender();
  }

  /** Real prop art (TNT, powerup box) read from the player's game files; markers use it when present. */
  setProps(data: PropsData | null) {
    for (const prop of this.props.values()) {
      prop.geometry.dispose();
      (prop.material as THREE.Material).dispose();
    }
    this.props.clear();
    for (const [name, prop] of Object.entries(data ?? {})) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(prop.mesh.positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(prop.mesh.normals, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(prop.mesh.uvs, 2));
      geometry.setIndex(prop.mesh.indices);
      geometry.computeBoundingBox();
      const texture = prop.texture ? this.decodeTexture(prop.texture) : null;
      const material = new THREE.MeshStandardMaterial({ map: texture, color: texture ? 0xffffff : 0xc0432e, roughness: 0.8 });
      liftGameArt(material, texture, 0.3);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.userData.shared = true;
      this.props.set(name, mesh);
    }
    for (const entry of this.markers.values()) this.disposeObject(entry.object);
    this.markers.clear();
    if (this.lastLevel) this.syncMarkers(this.lastLevel);
    this.requestRender();
  }

  /** Patches of the game's own textures for custom blocks; blocks stay flat-colored without them. */
  setAtlases(data: AtlasData | null) {
    for (const material of this.faceMaterials.values()) material.dispose();
    this.faceMaterials.clear();
    for (const material of this.pieceMaterials.values()) material.dispose();
    this.pieceMaterials.clear();
    for (const texture of this.atlasTextures.values()) texture.dispose();
    this.atlasTextures.clear();
    for (const [name, buffer] of Object.entries(data ?? {})) {
      const texture = this.decodeTexture(buffer);
      if (texture) this.atlasTextures.set(name, texture);
    }
    this.rebuildBlocks();
  }

  /** Chunks of the game's own map meshes, placed as blocks. Pieces draw as plain blocks without them. */
  setPieces(data: PieceData[] | null) {
    for (const entry of this.pieces.values()) entry.geometry.dispose();
    this.pieces.clear();
    for (const piece of data ?? []) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(piece.positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(piece.normals, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(piece.uvs, 2));
      geometry.setIndex(piece.indices);
      this.pieces.set(piece.id, { data: piece, geometry });
    }
    this.rebuildBlocks();
  }

  /** The wooden rim the exported map gets; decoration only, so it can't be picked. */
  private syncTrim(level: Level) {
    const sig = level.blocks.map((b) => [b.kind, b.x, b.y, b.z, b.w, b.h, b.d].join(',')).join(';');
    if (sig === this.trimSig) return;
    this.trimSig = sig;
    for (const child of [...this.trim.children]) {
      this.trim.remove(child);
      this.disposeObject(child);
    }
    for (const block of trimBlocks(level.blocks)) this.trim.add(this.buildBlock(block));
  }

  private rebuildBlocks() {
    this.trimSig = '';
    for (const entry of this.blocks.values()) this.disposeObject(entry.object);
    this.blocks.clear();
    if (this.lastLevel) this.syncBlocks(this.lastLevel);
    this.requestRender();
  }

  private pieceMaterial(atlas: string): THREE.MeshStandardMaterial | null {
    const texture = this.atlasTextures.get(atlas);
    if (!texture) return null;
    let material = this.pieceMaterials.get(atlas);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ map: texture, roughness: 1, metalness: 0, side: THREE.DoubleSide });
      liftGameArt(material, texture, 0.38);
      this.pieceMaterials.set(atlas, material);
    }
    return material;
  }

  private buildPiece(b: Block): THREE.Mesh | null {
    const piece = b.piece ? this.pieces.get(b.piece) : undefined;
    const material = piece && this.pieceMaterial(piece.data.atlas);
    if (!piece || !material) return null;
    const [nw, nh, nd] = piece.data.size;
    const turned = b.dir === '+x' || b.dir === '-x';
    const mesh = new THREE.Mesh(piece.geometry, material);
    mesh.scale.set((turned ? b.d : b.w) / nw, b.h / nh, (turned ? b.w : b.d) / nd);
    mesh.rotation.y = PIECE_TURN[b.dir];
    mesh.position.set(b.x, b.y, b.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.blockId = b.id;
    mesh.userData.shared = true;
    return mesh;
  }

  private faceMaterial(mat: number, top: boolean): THREE.MeshStandardMaterial | null {
    const face = FACE_TEXTURES[mat]?.[top ? 'top' : 'side'];
    const texture = face && this.atlasTextures.get(face.atlas);
    if (!face || !texture) return null;
    const key = `${mat}:${top}`;
    let material = this.faceMaterials.get(key);
    if (!material) {
      material = tiledMaterial(texture, face);
      this.faceMaterials.set(key, material);
    }
    return material;
  }

  /** The game's own character, assembled from its parts and used for spawn markers. */
  setCharacter(data: CharacterData | null) {
    this.character?.dispose();
    this.character = data
      ? new CharacterTemplate(
          data,
          data.texture ? this.decodeTexture(data.texture) : null,
          data.mask ? this.decodeTexture(data.mask) : null,
        )
      : null;
    for (const [id, entry] of this.markers) {
      if (entry.sig.startsWith('spawn')) {
        this.disposeObject(entry.object);
        this.markers.delete(id);
      }
    }
    if (this.lastLevel) this.syncMarkers(this.lastLevel);
    this.requestRender();
  }

  private spawnMarker(m: Marker): THREE.Group | null {
    if (!this.character) return null;
    const group = new THREE.Group();
    const color = teamColor(m.team);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.06, 28), clay(color, 0.35));
    ring.position.y = 0.03;
    group.add(ring, this.character.instance(color));
    return group;
  }

  private propMarker(name: string): THREE.Group | null {
    const template = this.props.get(name) ?? (name.startsWith('powerup') ? this.props.get('powerup') : undefined);
    if (!template) return null;
    const mesh = new THREE.Mesh(template.geometry, template.material);
    mesh.userData.shared = true;
    mesh.castShadow = true;
    mesh.position.y = -(template.geometry.boundingBox?.min.y ?? 0);
    const group = new THREE.Group();
    group.add(mesh);
    return group;
  }

  /** The game ships KTX2; anything else (or a GPU without the format) falls back to a flat color. */
  private decodeTexture(buffer: ArrayBuffer): THREE.CompressedTexture | null {
    try {
      return ktx2ToTexture(buffer, (name) => this.renderer.extensions.has(name));
    } catch {
      return null;
    }
  }

  setSelection(selection: Selection) {
    this.selection = selection;
    this.refreshHighlight();
    this.requestRender();
  }

  setTool(tool: Tool) {
    this.container.style.cursor = tool === 'select' ? 'default' : tool === 'erase' ? 'pointer' : 'crosshair';
    this.controls.mouseButtons.LEFT = (tool === 'select' ? THREE.MOUSE.ROTATE : -1) as THREE.MOUSE;
    this.ghost.visible = false;
    this.hover = null;
    this.refreshHighlight();
    this.requestRender();
  }

  frame(level: Level) {
    const box = new THREE.Box3();
    for (const b of level.blocks) {
      box.expandByPoint(new THREE.Vector3(b.x - b.w / 2, b.y, b.z - b.d / 2));
      box.expandByPoint(new THREE.Vector3(b.x + b.w / 2, b.y + b.h, b.z + b.d / 2));
    }
    if (box.isEmpty()) box.set(new THREE.Vector3(-8, 0, -8), new THREE.Vector3(8, 2, 8));
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max((Math.max(size.x, size.z) / 2) * 1.2, size.y, 6);
    const halfV = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const halfH = Math.atan(Math.tan(halfV) * this.camera.aspect);
    const distance = radius / Math.tan(Math.min(halfV, halfH));
    this.controls.target.copy(center);
    this.camera.position.copy(center).add(new THREE.Vector3(0, 0.62, 0.78).multiplyScalar(distance));
    this.controls.update();
    this.requestRender();
  }

  dispose() {
    this.disposed = true;
    this.observer.disconnect();
    this.container.removeEventListener('pointerdown', this.onPointerDown, true);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.controls.dispose();
    this.scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.());
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // --- Rendering ----------------------------------------------------------------

  private requestRender() {
    if (this.frameQueued || this.disposed) return;
    this.frameQueued = true;
    requestAnimationFrame(() => {
      this.frameQueued = false;
      if (!this.disposed) this.renderer.render(this.scene, this.camera);
    });
  }

  private resize() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  private applyTheme(look: ThemeLook, id: string) {
    if (this.theme === id) return;
    this.theme = id;

    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, look.skyTop);
    gradient.addColorStop(1, look.skyBottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 2, 256);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    (this.scene.background as THREE.Texture | null)?.dispose?.();
    this.scene.background = texture;
    this.scene.fog = new THREE.Fog(look.fog, 70, 190);

    this.hemi.color.set(look.hemiSky);
    this.hemi.groundColor.set(look.hemiGround);
    this.hemi.intensity = look.hemiIntensity;
    this.sun.color.set(look.sun);
    this.sun.intensity = look.sunIntensity;
    this.sun.position.set(18, 36, 14);

    if (this.grid) {
      this.scene.remove(this.grid);
      this.grid.geometry.dispose();
    }
    this.grid = new THREE.GridHelper(120, 120, look.grid, look.grid);
    const material = this.grid.material as THREE.LineBasicMaterial;
    material.transparent = true;
    material.opacity = 0.16;
    material.depthWrite = false;
    this.grid.position.y = 0.002;
    this.scene.add(this.grid);
  }

  private fitShadow(level: Level) {
    let extent = 12;
    for (const b of level.blocks) {
      extent = Math.max(extent, Math.abs(b.x) + b.w / 2, Math.abs(b.z) + b.d / 2);
    }
    const cam = this.sun.shadow.camera;
    const size = Math.min(extent + 8, 70);
    cam.left = -size;
    cam.right = size;
    cam.top = size;
    cam.bottom = -size;
    cam.near = 1;
    cam.far = 140;
    cam.updateProjectionMatrix();
  }

  private buildBlock(b: Block): THREE.Mesh {
    const piece = b.kind === 'piece' ? this.buildPiece(b) : null;
    if (piece) return piece;
    const material = MATERIALS[b.mat] ?? MATERIALS[0];
    const topMaterial = this.faceMaterial(b.mat, true);
    const sideMaterial = this.faceMaterial(b.mat, false);
    const textured = topMaterial !== null && sideMaterial !== null;
    const faces = blockFaces(b);
    // Top faces first so a textured block can use one material group for each.
    const ordered = [...faces.filter((f) => isTopFace(f.normal)), ...faces.filter((f) => !isTopFace(f.normal))];
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const top = new THREE.Color().setRGB(...material.top, THREE.SRGBColorSpace);
    const side = new THREE.Color().setRGB(...material.side, THREE.SRGBColorSpace);
    let topVertices = 0;
    for (const { tri, normal } of ordered) {
      const isTop = isTopFace(normal);
      const color = isTop ? top : side;
      if (isTop) topVertices += 3;
      for (const p of tri) {
        positions.push(...p);
        normals.push(...normal);
        colors.push(color.r, color.g, color.b);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    if (textured) {
      geometry.addGroup(0, topVertices, 0);
      geometry.addGroup(topVertices, positions.length / 3 - topVertices, 1);
    }

    const mesh = new THREE.Mesh(
      geometry,
      textured
        ? [topMaterial, sideMaterial]
        : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }),
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.blockId = b.id;
    mesh.userData.sharedMaterial = textured;
    mesh.add(
      new THREE.LineSegments(
        new THREE.EdgesGeometry(geometry, 25),
        new THREE.LineBasicMaterial({ color: 0x1b1530, transparent: true, opacity: 0.35 }),
      ),
    );
    return mesh;
  }

  private syncBlocks(level: Level) {
    this.syncTrim(level);
    const seen = new Set<string>();
    for (const b of level.blocks) {
      seen.add(b.id);
      const sig = [b.kind, b.x, b.y, b.z, b.w, b.h, b.d, b.mat, b.kind === 'box' ? '' : b.dir, b.piece ?? ''].join('|');
      const existing = this.blocks.get(b.id);
      if (existing?.sig === sig) continue;
      if (existing) this.disposeObject(existing.object);
      const mesh = this.buildBlock(b);
      this.scene.add(mesh);
      this.blocks.set(b.id, { object: mesh, sig });
    }
    for (const [id, entry] of this.blocks) {
      if (seen.has(id)) continue;
      this.disposeObject(entry.object);
      this.blocks.delete(id);
    }
  }

  private syncMarkers(level: Level) {
    const seen = new Set<string>();
    for (const m of level.markers) {
      seen.add(m.id);
      const look = m.kind === 'powerup' ? powerLook(m.power, level.powerups) : '';
      const sig = [m.kind, m.team, m.x, m.y, m.z, m.w, m.h, m.d, look].join('|');
      const existing = this.markers.get(m.id);
      if (existing?.sig === sig) continue;
      if (existing) this.disposeObject(existing.object);
      const group =
        (m.kind === 'tnt' || m.kind === 'powerup'
          ? this.propMarker(m.kind === 'powerup' ? look : m.kind)
          : m.kind === 'spawn'
            ? this.spawnMarker(m)
            : null) ?? buildMarker(m);
      group.position.set(m.x, m.y, m.z);
      group.userData.markerId = m.id;
      this.scene.add(group);
      this.markers.set(m.id, { object: group, sig });
    }
    for (const [id, entry] of this.markers) {
      if (seen.has(id)) continue;
      this.disposeObject(entry.object);
      this.markers.delete(id);
    }
  }

  private disposeObject(object: THREE.Object3D) {
    this.scene.remove(object);
    object.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.userData.shared) return;
      mesh.geometry?.dispose?.();
      if (mesh.userData.sharedMaterial) return;
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) material.forEach((m) => m.dispose());
      else material?.dispose?.();
    });
  }

  private refreshHighlight() {
    for (const child of [...this.highlight.children]) {
      this.highlight.remove(child);
      const line = child as THREE.LineSegments;
      line.geometry?.dispose?.();
      (line.material as THREE.Material)?.dispose?.();
    }
    const add = (sel: Selection, color: number) => {
      if (!sel) return;
      const entry = sel.type === 'block' ? this.blocks.get(sel.id) : this.markers.get(sel.id);
      if (!entry) return;
      let lines: THREE.LineSegments;
      if (sel.type === 'block') {
        lines = new THREE.LineSegments(new THREE.EdgesGeometry((entry.object as THREE.Mesh).geometry, 25));
        lines.position.copy(entry.object.position);
        lines.rotation.copy(entry.object.rotation);
        lines.scale.copy(entry.object.scale);
      } else {
        const box = new THREE.Box3().setFromObject(entry.object).expandByScalar(0.12);
        const size = box.getSize(new THREE.Vector3());
        lines = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(size.x, size.y, size.z)));
        lines.position.copy(box.getCenter(new THREE.Vector3()));
      }
      lines.material = new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true });
      lines.renderOrder = 10;
      this.highlight.add(lines);
    };
    add(this.selection, 0xffffff);
    if (this.hover) add(this.hover, 0xff5a44);
  }

  // --- Picking --------------------------------------------------------------------

  private setRay(e: { clientX: number; clientY: number }) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
  }

  private pickMarker(): string | null {
    const hits = this.raycaster.intersectObjects([...this.markers.values()].map((m) => m.object), true);
    for (const hit of hits) {
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.markerId) o = o.parent;
      if (o) return o.userData.markerId as string;
    }
    return null;
  }

  private pickBlock() {
    const meshes = [...this.blocks.values()].map((b) => b.object);
    const hit = this.raycaster.intersectObjects(meshes, false)[0];
    if (!hit) return null;
    return {
      id: hit.object.userData.blockId as string,
      point: hit.point,
      normal: hit.face?.normal ?? new THREE.Vector3(0, 1, 0),
    };
  }

  /** Where the cursor touches the level or the ground plane. */
  private pickSurface(): Surface | null {
    const block = this.pickBlock();
    const ground = new THREE.Vector3();
    const onGround = this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), ground);
    const origin = this.raycaster.ray.origin;
    if (block && (!onGround || block.point.distanceTo(origin) <= ground.distanceTo(origin))) {
      return { point: block.point, normal: block.normal, blockId: block.id };
    }
    if (onGround) return { point: ground, normal: new THREE.Vector3(0, 1, 0), blockId: null };
    return null;
  }

  private planePoint(y: number) {
    const point = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), point) ? point : null;
  }

  /** The piece block the cursor would place: the given (or brush's) piece at its native size. */
  private pieceSpec(surface: Surface, pieceId?: string): Omit<Block, 'id'> | null {
    const brush = this.host.getBrush();
    const piece = this.pieces.get(pieceId ?? brush.piece ?? '') ?? this.pieces.values().next().value;
    if (!piece) return null;
    const [nw, nh, nd] = piece.data.size;
    const turned = brush.dir === '+x' || brush.dir === '-x';
    const size = { w: round3(turned ? nd : nw), h: round3(nh), d: round3(turned ? nw : nd) };
    const y = this.baseHeight(surface);
    const at = snapToBlocks(
      this.host.getLevel(),
      { ...size, y, x: snap(surface.point.x, GRID), z: snap(surface.point.z, GRID) },
    );
    return { kind: 'piece', piece: piece.data.id, x: clampCoord(at.x), y, z: clampCoord(at.z), ...size, mat: 0, dir: brush.dir };
  }

  // --- Drag and drop from the asset browser ------------------------------------------------

  private assetTarget(asset: Asset, clientX: number, clientY: number): AssetTarget | null {
    this.setRay({ clientX, clientY });
    const surface = this.pickSurface();
    if (!surface) return null;
    if (asset.type === 'piece') {
      const spec = this.pieceSpec(surface, asset.id);
      if (!spec) return null;
      return { block: spec, ghost: [spec.x, spec.y, spec.z, spec.w, spec.h, spec.d] };
    }
    if (asset.type === 'shape') {
      const brush = this.host.getBrush();
      const y = this.baseHeight(surface);
      const size = { w: DEFAULT_SIZE, h: brush.h, d: DEFAULT_SIZE };
      const at = snapToBlocks(this.host.getLevel(), {
        ...size,
        y,
        x: snap(surface.point.x, GRID),
        z: snap(surface.point.z, GRID),
      });
      const block: Omit<Block, 'id'> = { kind: asset.kind, x: clampCoord(at.x), y, z: clampCoord(at.z), ...size, mat: brush.mat, dir: brush.dir };
      return { block, ghost: [block.x, y, block.z, size.w, size.h, size.d] };
    }
    if (surface.normal.y <= 0.3) return null;
    const at = {
      x: clampCoord(snap(surface.point.x, MARKER_GRID)),
      y: round3(surface.point.y),
      z: clampCoord(snap(surface.point.z, MARKER_GRID)),
    };
    return { marker: { kind: asset.kind, team: asset.team, power: asset.power, at }, ghost: [at.x, at.y, at.z, 1, 1.6, 1] };
  }

  previewAsset(asset: Asset, clientX: number, clientY: number) {
    const target = this.assetTarget(asset, clientX, clientY);
    if (target) this.placeGhost(...target.ghost);
    else this.ghost.visible = false;
    this.requestRender();
  }

  clearPreview() {
    this.ghost.visible = false;
    this.requestRender();
  }

  dropAsset(asset: Asset, clientX: number, clientY: number) {
    const target = this.assetTarget(asset, clientX, clientY);
    this.clearPreview();
    if (!target) return;
    if (target.block) this.host.placeBlock(target.block);
    else if (target.marker) this.host.placeMarker(target.marker.kind, target.marker.at, { team: target.marker.team, power: target.marker.power });
  }

  /** Small pictures of everything in the browser, drawn with the same art as the editor. */
  thumbnails(): ThumbnailMap {
    const size = 128;
    const out: ThumbnailMap = {};
    const target = new THREE.WebGLRenderTarget(size, size, { colorSpace: THREE.SRGBColorSpace });
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(3, 7, 5);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8f8aa6, 2.4), sun);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 500);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) return out;
    const pixels = new Uint8Array(size * size * 4);

    const previousColor = this.renderer.getClearColor(new THREE.Color());
    const previousAlpha = this.renderer.getClearAlpha();
    this.renderer.setClearColor(0x000000, 0);

    const shoot = (key: string, object: THREE.Object3D) => {
      scene.add(object);
      const box = new THREE.Box3().setFromObject(object);
      const center = box.getCenter(new THREE.Vector3());
      const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 0.01);
      camera.position.copy(center).addScaledVector(new THREE.Vector3(0.75, 0.62, 1).normalize(), radius * 3.5);
      camera.lookAt(center);
      this.renderer.setRenderTarget(target);
      this.renderer.clear();
      this.renderer.render(scene, camera);
      this.renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
      const image = context.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        image.data.set(pixels.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
      }
      context.putImageData(image, 0, 0);
      out[key] = canvas.toDataURL('image/png');
      scene.remove(object);
    };

    for (const piece of this.pieces.values()) {
      const material = this.pieceMaterial(piece.data.atlas);
      if (material) shoot(`piece:${piece.data.id}`, new THREE.Mesh(piece.geometry, material));
    }
    const variants: [MarkerKind, Team][] = [
      ['spawn', null], ['spawn', 'blue'], ['spawn', 'red'],
      ['flag', 'blue'], ['flag', 'red'], ['flag', 'center'],
      ['tnt', null], ['goal', 'blue'], ['goal', 'red'],
    ];
    for (const [kind, team] of variants) {
      const m: Marker = { id: kind, kind, team, x: 0, y: 0, z: 0 };
      const group =
        (kind === 'tnt' || kind === 'powerup' ? this.propMarker(kind) : kind === 'spawn' ? this.spawnMarker(m) : null) ??
        buildMarker(m);
      shoot(`marker:${kind}:${team ?? 'any'}`, group);
      this.disposeObject(group);
    }
    for (const type of POWERUP_TYPES) {
      const group = this.propMarker(type.prop);
      if (!group) continue;
      shoot(`power:${type.id}`, group);
      this.disposeObject(group);
    }

    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(previousColor, previousAlpha);
    target.dispose();
    this.requestRender();
    return out;
  }

  /** Base height for a new block placed where the cursor is. */
  private baseHeight(surface: Surface) {
    if (surface.normal.y > 0.5) return round3(surface.blockId ? surface.point.y : 0);
    return Math.floor(surface.point.y / 0.5) * 0.5;
  }

  // --- Pointer handling -------------------------------------------------------------

  private onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    this.pointerDownPx = [e.clientX, e.clientY];
    this.setRay(e);
    const tool = this.host.getTool();

    if (tool === 'select') {
      const markerId = this.pickMarker();
      if (markerId) {
        this.claim(e);
        this.host.select({ type: 'marker', id: markerId });
        this.host.checkpoint();
        this.drag = { type: 'marker', id: markerId };
        return;
      }
      const block = this.pickBlock();
      if (block) {
        this.claim(e);
        this.host.select({ type: 'block', id: block.id });
        this.host.checkpoint();
        const level = this.host.getLevel();
        const target = level.blocks.find((b) => b.id === block.id);
        if (target) {
          this.drag = {
            type: 'block',
            id: block.id,
            planeY: block.point.y,
            start: { x: block.point.x, z: block.point.z },
            orig: { x: target.x, z: target.z },
            riders: ridersOf(level, target).map((m) => ({ id: m.id, x: m.x, z: m.z })),
            applied: { x: 0, z: 0 },
          };
        }
        return;
      }
      this.deselectOnUp = true;
      return;
    }

    if (tool === 'erase') {
      const markerId = this.pickMarker();
      if (markerId) {
        this.claim(e);
        this.host.erase({ type: 'marker', id: markerId });
        return;
      }
      const block = this.pickBlock();
      if (block) {
        this.claim(e);
        this.host.erase({ type: 'block', id: block.id });
      }
      return;
    }

    const surface = this.pickSurface();
    if (!surface) return;
    this.claim(e);

    if (tool === 'piece') {
      const spec = this.pieceSpec(surface);
      if (spec) this.host.placeBlock(spec);
      return;
    }

    if (tool === 'box' || tool === 'ramp') {
      this.drag = {
        type: 'draw',
        tool,
        baseY: this.baseHeight(surface),
        anchor: { x: surface.point.x, z: surface.point.z },
        moved: false,
        startPx: [e.clientX, e.clientY],
      };
      this.updateDrawGhost(surface.point.x, surface.point.z);
      return;
    }

    if (surface.normal.y > 0.3) {
      const { team, power } = this.host.getBrush();
      this.host.placeMarker(
        tool,
        {
          x: clampCoord(snap(surface.point.x, MARKER_GRID)),
          y: round3(surface.point.y),
          z: clampCoord(snap(surface.point.z, MARKER_GRID)),
        },
        { team: team === 'auto' ? undefined : team, power },
      );
    }
  };

  /** Take this gesture away from the orbit controls. */
  private claim(e: PointerEvent) {
    e.stopPropagation();
    this.controls.enabled = false;
  }

  private onPointerMove = (e: PointerEvent) => {
    const drag = this.drag;
    if (!drag && e.target !== this.renderer.domElement) return;
    this.setRay(e);

    if (!drag) {
      this.hoverAt();
      return;
    }

    if (drag.type === 'draw') {
      const point = this.planePoint(drag.baseY);
      if (!point) return;
      if (Math.hypot(e.clientX - drag.startPx[0], e.clientY - drag.startPx[1]) > CLICK_SLOP) drag.moved = true;
      this.updateDrawGhost(point.x, point.z);
    } else if (drag.type === 'marker') {
      const surface = this.pickSurface();
      if (!surface || surface.normal.y <= 0.3) return;
      const x = clampCoord(snap(surface.point.x, MARKER_GRID));
      const z = clampCoord(snap(surface.point.z, MARKER_GRID));
      const y = round3(surface.point.y);
      this.host.update((level) => ({
        ...level,
        markers: level.markers.map((m) => (m.id === drag.id ? { ...m, x, y, z } : m)),
      }));
    } else {
      const point = this.planePoint(drag.planeY);
      if (!point) return;
      let dx = snap(point.x - drag.start.x, GRID);
      let dz = snap(point.z - drag.start.z, GRID);
      if (!e.altKey) {
        const level = this.host.getLevel();
        const block = level.blocks.find((b) => b.id === drag.id);
        if (block) {
          const at = snapToBlocks(level, { ...block, x: drag.orig.x + dx, z: drag.orig.z + dz }, block.id);
          dx = at.x - drag.orig.x;
          dz = at.z - drag.orig.z;
        }
      }
      if (dx === drag.applied.x && dz === drag.applied.z) return;
      drag.applied = { x: dx, z: dz };
      this.host.update((level) => ({
        ...level,
        blocks: level.blocks.map((b) =>
          b.id === drag.id ? { ...b, x: clampCoord(drag.orig.x + dx), z: clampCoord(drag.orig.z + dz) } : b,
        ),
        markers: level.markers.map((m) => {
          const rider = drag.riders.find((r) => r.id === m.id);
          return rider ? { ...m, x: clampCoord(rider.x + dx), z: clampCoord(rider.z + dz) } : m;
        }),
      }));
    }
  };

  private hoverAt() {
    const tool = this.host.getTool();
    if (tool === 'erase') {
      const markerId = this.pickMarker();
      const block = markerId ? null : this.pickBlock();
      const next: Selection = markerId
        ? { type: 'marker', id: markerId }
        : block
          ? { type: 'block', id: block.id }
          : null;
      if (next?.id !== this.hover?.id) {
        this.hover = next;
        this.refreshHighlight();
        this.requestRender();
      }
      return;
    }
    if (tool === 'piece') {
      const surface = this.pickSurface();
      const spec = surface && this.pieceSpec(surface);
      if (spec) this.placeGhost(spec.x, spec.y, spec.z, spec.w, spec.h, spec.d);
      else this.ghost.visible = false;
      this.requestRender();
      return;
    }
    if (tool === 'box' || tool === 'ramp') {
      const surface = this.pickSurface();
      if (!surface) {
        this.ghost.visible = false;
      } else {
        this.placeGhost(
          snap(surface.point.x, GRID),
          this.baseHeight(surface),
          snap(surface.point.z, GRID),
          DEFAULT_SIZE,
          this.host.getBrush().h,
          DEFAULT_SIZE,
        );
      }
      this.requestRender();
      return;
    }
    if (tool === 'select') {
      this.container.style.cursor = this.pickMarker() || this.pickBlock() ? 'grab' : 'default';
    }
  }

  private onPointerLeave = () => {
    if (this.drag) return;
    this.ghost.visible = false;
    if (this.hover) {
      this.hover = null;
      this.refreshHighlight();
    }
    this.requestRender();
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const drag = this.drag;
    this.drag = null;
    this.controls.enabled = true;

    if (drag?.type === 'draw') {
      const point = this.planePoint(drag.baseY);
      const brush = this.host.getBrush();
      const rect =
        !drag.moved || !point
          ? { cx: snap(drag.anchor.x, GRID), cz: snap(drag.anchor.z, GRID), w: DEFAULT_SIZE, d: DEFAULT_SIZE }
          : this.cellRect(drag.anchor, point);
      this.ghost.visible = false;
      this.host.placeBlock({
        kind: drag.tool,
        x: clampCoord(rect.cx),
        y: drag.baseY,
        z: clampCoord(rect.cz),
        w: rect.w,
        h: brush.h,
        d: rect.d,
        mat: brush.mat,
        dir: brush.dir,
      });
      this.requestRender();
    }

    if (this.deselectOnUp && this.pointerDownPx) {
      const moved = Math.hypot(e.clientX - this.pointerDownPx[0], e.clientY - this.pointerDownPx[1]);
      if (moved <= CLICK_SLOP) this.host.select(null);
    }
    this.deselectOnUp = false;
    this.pointerDownPx = null;
  };

  // --- Ghost --------------------------------------------------------------------------

  private cellRect(a: { x: number; z: number }, b: { x: number; z: number }) {
    const ax = Math.floor(a.x / GRID);
    const az = Math.floor(a.z / GRID);
    const bx = Math.floor(b.x / GRID);
    const bz = Math.floor(b.z / GRID);
    const x0 = Math.min(ax, bx) * GRID;
    const x1 = (Math.max(ax, bx) + 1) * GRID;
    const z0 = Math.min(az, bz) * GRID;
    const z1 = (Math.max(az, bz) + 1) * GRID;
    return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 };
  }

  private updateDrawGhost(x: number, z: number) {
    const drag = this.drag;
    if (drag?.type !== 'draw') return;
    const h = this.host.getBrush().h;
    if (!drag.moved) {
      this.placeGhost(snap(drag.anchor.x, GRID), drag.baseY, snap(drag.anchor.z, GRID), DEFAULT_SIZE, h, DEFAULT_SIZE);
    } else {
      const r = this.cellRect(drag.anchor, { x, z });
      this.placeGhost(r.cx, drag.baseY, r.cz, r.w, h, r.d);
    }
    this.requestRender();
  }

  private placeGhost(x: number, y: number, z: number, w: number, h: number, d: number) {
    this.ghost.visible = true;
    this.ghost.position.set(x, y + h / 2, z);
    this.ghost.scale.set(w, h, d);
  }
}

// --- Markers ------------------------------------------------------------------------------

/**
 * The game's textures are baked to be lit softly, so under a physically based sun they come out dark
 * and muddy. Feeding a little of the texture back in as emission lifts the shadows the way the game's
 * own ambient light does.
 */
function liftGameArt(material: THREE.MeshStandardMaterial, texture: THREE.Texture | null, amount: number) {
  if (!texture) return;
  material.emissive.set(0xffffff);
  material.emissiveMap = texture;
  material.emissiveIntensity = amount;
}

/**
 * A face material that samples a patch of one of the game's atlases, tiled over world space.
 * Keep in sync with tile_triangle in studio/level_export.py, which bakes the same mapping into exported meshes.
 */
function tiledMaterial(texture: THREE.Texture, face: FaceTexture): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.faceRect = { value: new THREE.Vector4(...face.rect) };
    shader.uniforms.faceTile = { value: new THREE.Vector2(...face.tile) };
    shader.uniforms.faceTint = { value: new THREE.Vector3(...face.tint) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTriPos;\nvarying vec3 vTriNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vTriPos = position;\n  vTriNormal = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vTriPos;\nvarying vec3 vTriNormal;\nuniform vec4 faceRect;\nuniform vec2 faceTile;\nuniform vec3 faceTint;',
      )
      .replace(
        '#include <map_fragment>',
        `vec3 an = abs(vTriNormal);
  bool onTop = an.y >= an.x && an.y >= an.z;
  vec2 puv = onTop ? vTriPos.xz : (an.x >= an.z ? vTriPos.zy : vTriPos.xy);
  vec2 tf = fract(puv / faceTile * 0.5) * 2.0;
  tf = 1.0 - abs(tf - 1.0);
  if (!onTop) tf.y = 1.0 - tf.y;
  vec3 tiledColor = texture2D(map, faceRect.xy + tf * (faceRect.zw - faceRect.xy)).rgb * faceTint;
  diffuseColor.rgb *= tiledColor;`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += tiledColor * 0.3;');
  };
  material.customProgramCacheKey = () => 'tiled-face';
  return material;
}

const clay = (color: string, emissive = 0) =>
  new THREE.MeshStandardMaterial({
    color,
    roughness: 0.75,
    metalness: 0,
    emissive: color,
    emissiveIntensity: emissive,
  });

function teamColor(team: Team): string {
  return team === 'blue' || team === 'red' || team === 'center' ? TEAM_COLORS[team] : TEAM_COLORS.any;
}

function cast<T extends THREE.Object3D>(object: T): T {
  object.traverse((o) => {
    o.castShadow = true;
  });
  return object;
}

function buildMarker(m: Marker): THREE.Group {
  const group = new THREE.Group();
  const color = teamColor(m.team);

  if (m.kind === 'goal') {
    const [w, h, d] = [m.w ?? 3, m.h ?? 2.5, m.d ?? 6];
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    box.position.y = h / 2;
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(box.geometry),
      new THREE.LineBasicMaterial({ color }),
    );
    edges.position.y = h / 2;
    group.add(box, edges);
  } else if (m.kind === 'spawn') {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.06, 28), clay(color, 0.35));
    ring.position.y = 0.03;
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.5, 6, 14), clay(color));
    body.position.y = 0.75;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 14), clay('#f1c7a0'));
    head.position.y = 1.4;
    const eyeMaterial = clay('#231f2e');
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), eyeMaterial);
      eye.position.set(side * 0.11, 1.44, 0.27);
      group.add(eye);
    }
    group.add(ring, cast(body), cast(head));
  } else if (m.kind === 'flag') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.08, 20), clay(color, 0.3));
    base.position.y = 0.04;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 10), clay('#e8e0d0'));
    pole.position.y = 1.2;
    const cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.7),
      new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide }),
    );
    cloth.position.set(0.58, 2.0, 0);
    group.add(base, cast(pole), cast(cloth));
  } else if (m.kind === 'powerup') {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), clay('#f2c21a', 0.25));
    crate.position.y = 0.55;
    crate.rotation.y = Math.PI / 5;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.18, 0.84), clay('#8a5a12'));
    band.position.y = 0.55;
    band.rotation.y = Math.PI / 5;
    group.add(cast(crate), band);
  } else {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), clay('#c0432e'));
    crate.position.y = 0.45;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.22, 0.94), clay('#f1ecdf'));
    band.position.y = 0.45;
    group.add(cast(crate), band);
  }
  return group;
}
