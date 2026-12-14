import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { materials, templates, getAsset } from './data.js';
import { sampleArtwork } from './art.js';
import { CanvasPreview, registerPreviewGrid } from './canvas-preview.js';

const previewHeight = 3.15;
const images = new Map();
const surfaces = new Map();
const projected = new THREE.Vector3();
const mouse = new THREE.Vector2();
const raycaster = new THREE.Raycaster();

function grainMap() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(size, size);
  let seed = 43;
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (1664525 * seed + 1013904223) >>> 0;
    const value = 75 + (seed >>> 25);
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value;
    pixels.data[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3.2, 4.5);
  return texture;
}

function makeGrid(indices, geometry) {
  const lines = new THREE.BufferGeometry();
  lines.setAttribute('position', new THREE.BufferAttribute(new Float32Array(indices.length * 3), 3));
  return {
    lines,
    sync() {
      const vertices = geometry.attributes.position;
      const target = lines.attributes.position;
      for (let i = 0; i < indices.length; i += 1) {
        const v = indices[i];
        target.setXYZ(i, vertices.getX(v), vertices.getY(v), vertices.getZ(v) + 0.006);
      }
      target.needsUpdate = true;
      lines.computeBoundingSphere();
    },
  };
}

function sheetGeometry(width, realWidth) {
  const across = 64;
  const down = 80;
  const face = new THREE.PlaneGeometry(width, previewHeight, across, down);
  const back = face.clone();
  registerPreviewGrid(face, back, across, down);
  const rim = new THREE.BufferGeometry();
  const stride = across + 1;
  const edge = [];
  for (let x = 0; x < across; x += 1) edge.push(x);
  for (let y = 0; y < down; y += 1) edge.push(y * stride + across);
  for (let x = across; x > 0; x -= 1) edge.push(down * stride + x);
  for (let y = down; y > 0; y -= 1) edge.push(y * stride);
  const rimPositions = new THREE.BufferAttribute(new Float32Array(edge.length * 6), 3);
  rim.setAttribute('position', rimPositions);
  const rimIndices = [];
  edge.forEach((_, i) => {
    const a = i * 2;
    const b = ((i + 1) % edge.length) * 2;
    rimIndices.push(a, a + 1, b, b, a + 1, b + 1);
  });
  rim.setIndex(rimIndices);
  const gridIndices = [];
  for (let y = 0; y <= down; y += 8) {
    for (let x = 0; x < across; x += 1) gridIndices.push(y * stride + x, y * stride + x + 1);
  }
  for (let x = 0; x <= across; x += 8) {
    for (let y = 0; y < down; y += 1) gridIndices.push(y * stride + x, (y + 1) * stride + x);
  }
  const grid = makeGrid(gridIndices, face);
  let lastRadius = -1;
  let lastBend = -1;
  let lastDepth = -1;
  return {
    face, back, rim, grid: grid.lines,
    deform(radiusMm, bend, thicknessMm) {
      if (Math.abs(lastBend - bend) < 0.00015 && lastRadius === radiusMm && lastDepth === thicknessMm) return;
      lastRadius = radiusMm;
      lastBend = bend;
      lastDepth = thicknessMm;
      const depth = thicknessMm * width / realWidth;
      const halfW = width / 2;
      const halfH = previewHeight / 2;
      const radius = Math.min(halfW * 0.32, radiusMm * width / realWidth);
      const front = face.attributes.position;
      const reverse = back.attributes.position;
      const uv = face.attributes.uv;
      for (let i = 0; i < front.count; i += 1) {
        const u = uv.getX(i) * 2 - 1;
        const v = uv.getY(i) * 2 - 1;
        let x = u * halfW;
        let y = v * halfH;
        if (radius > 0 && Math.abs(x) > halfW - radius && Math.abs(y) > halfH - radius) {
          const ox = (Math.abs(x) - halfW + radius) / radius;
          const oy = (Math.abs(y) - halfH + radius) / radius;
          const divisor = Math.hypot(ox, oy) / Math.max(ox, oy);
          x = Math.sign(x) * (halfW - radius + ox * radius / divisor);
          y = Math.sign(y) * (halfH - radius + oy * radius / divisor);
        }
        const lower = Math.max(0, -v + 0.12);
        const upper = Math.max(0, v);
        const skew = 0.92 + 0.34 * u;
        const z = bend * (0.32 * upper ** 2 + 1.65 * lower ** 2 * skew + 0.19 * u * v - 0.12);
        y += bend * 0.29 * lower ** 3 * skew;
        front.setXYZ(i, x, y, z + depth / 2);
        reverse.setXYZ(i, x, y, z - depth / 2);
      }
      edge.forEach((v, i) => {
        rimPositions.setXYZ(i * 2, front.getX(v), front.getY(v), front.getZ(v));
        rimPositions.setXYZ(i * 2 + 1, reverse.getX(v), reverse.getY(v), reverse.getZ(v));
      });
      for (const shape of [face, back, rim]) {
        shape.attributes.position.needsUpdate = true;
        shape.computeVertexNormals();
        shape.computeBoundingSphere();
      }
      grid.sync();
    },
  };
}

function baseCanvas(width, height) {
  const canvas = document.createElement('canvas');
  if (width > height) {
    canvas.width = 1536;
    canvas.height = Math.max(32, Math.round(1536 * height / width));
  } else {
    canvas.height = 1536;
    canvas.width = Math.max(32, Math.round(1536 * width / height));
  }
  return canvas;
}

function imageFromAsset(id) {
  if (id === 'sample') return Promise.resolve(sampleArtwork());
  if (!images.has(id)) {
    images.set(id, getAsset(id).then(async (blob) => {
      if (!blob) throw new Error('Artwork file is missing.');
      const url = URL.createObjectURL(blob);
      const img = new Image();
      try {
        img.src = url;
        await img.decode();
        return img;
      } finally {
        URL.revokeObjectURL(url);
      }
    }).catch((error) => { images.delete(id); throw error; }));
  }
  return images.get(id);
}

function paintArtwork(ctx, image, art) {
  const { width, height } = ctx.canvas;
  const ratio = (image.naturalWidth || image.width) / (image.naturalHeight || image.height);
  const fitWidth = Math.min(width, height * ratio) * art.size / 100;
  const fitHeight = fitWidth / ratio;
  ctx.save();
  ctx.globalAlpha = art.opacity / 100;
  ctx.translate(width * (0.5 + art.x / 100), height * (0.5 + art.y / 100));
  ctx.rotate(art.rotate * Math.PI / 180);
  ctx.drawImage(image, -fitWidth / 2, -fitHeight / 2, fitWidth, fitHeight);
  ctx.restore();
}

function paintSurface(ctx, settings, preset, originalMap) {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  if (originalMap) {
    try { ctx.drawImage(originalMap, 0, 0, width, height); return; } catch { /* use the original base color */ }
  }
  ctx.fillStyle = settings.color;
  ctx.fillRect(0, 0, width, height);
  if (!preset?.bump) return;
  const intensity = { paper: 0.50, clay: 0.75, concrete: 1.15, moss: 1.35, aluminum: 0.45 }[preset.id];
  if (!intensity) return;
  if (!surfaces.has(preset.id)) {
    const noise = document.createElement('canvas');
    noise.width = noise.height = 256;
    const noiseCtx = noise.getContext('2d');
    const data = noiseCtx.createImageData(256, 256);
    let seed = 83;
    for (let index = 0; index < data.data.length; index += 4) {
      seed = (1664525 * seed + 1013904223) >>> 0;
      const val = seed >>> 24;
      const gray = val > 125 ? 255 : 0;
      data.data[index] = data.data[index + 1] = data.data[index + 2] = gray;
      data.data[index + 3] = Math.abs(val - 125) * 0.42 * intensity;
    }
    noiseCtx.putImageData(data, 0, 0);
    surfaces.set(preset.id, noise);
  }
  ctx.globalCompositeOperation = 'soft-light';
  ctx.fillStyle = ctx.createPattern(surfaces.get(preset.id), 'repeat');
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';
}

function makeRenderer() {
  const canvas = document.createElement('canvas');
  const attributes = { antialias: true, alpha: true, preserveDrawingBuffer: true };
  try {
    const context = canvas.getContext('webgl2', attributes);
    if (context) {
      const renderer = new THREE.WebGLRenderer({ ...attributes, canvas, context });
      renderer.setClearColor(0x000000, 0);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.VSMShadowMap;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.toneMapping = THREE.NeutralToneMapping;
      return renderer;
    }
  } catch { /* Continue with the Canvas viewport if WebGL initialization fails. */ }
  return new CanvasPreview();
}

export class Stage {
  constructor(container, callbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.renderer = makeRenderer();
    this.renderer.domElement.setAttribute('aria-label', 'Interactive mockup viewport');
    container.prepend(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-3, 3, 2.2, -2.2, 0.1, 50);
    this.camera.position.set(0, 0, 9);
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.hemisphere = new THREE.HemisphereLight('#fff8eb', '#8e8b88', 1.25);
    this.key = new THREE.DirectionalLight('#fff7e9', 2.1);
    this.key.position.set(-2.8, 3.4, 7);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    Object.assign(this.key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: .1, far: 20 });
    this.key.shadow.normalBias = 0.015;
    this.key.shadow.radius = 9;
    this.key.shadow.blurSamples = 10;
    this.fill = new THREE.DirectionalLight('#d8e5ff', .62);
    this.fill.position.set(3, -2, 4);
    this.scene.add(this.hemisphere, this.key, this.fill);
    const groundMaterial = new THREE.ShadowMaterial({ opacity: .20, transparent: true, depthWrite: false });
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), groundMaterial);
    this.ground.position.z = -1.04;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);
    if (this.renderer.isWebGLRenderer) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const room = new RoomEnvironment();
      this.scene.environment = pmrem.fromScene(room, .045).texture;
      this.scene.environmentIntensity = .39;
      room.dispose();
      pmrem.dispose();
    }
    this.grain = grainMap();
    this.modelCache = new Map();
    this.objectParts = [];
    this.wires = [];
    this.zoom = 1;
    this.orbit = { x: .48, y: -.22, z: .30 };
    this.view = '3d';
    this.flat = false;
    this.changed = true;
    this.vel = 0;
    this.bend = 0.38;
    new ResizeObserver(() => this.resize()).observe(container);
    this.bind();
    this.lastTime = performance.now();
    this.renderer.setAnimationLoop((now) => this.render(now));
  }

  resize() {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height) return;
    this.renderer.setSize(width, height);
    this.frameCamera(width, height);
    this.changed = true;
  }

  frameCamera(width = this.container.clientWidth, height = this.container.clientHeight) {
    const aspect = width / Math.max(1, height);
    const vertical = Math.max(this.flat ? 2.09 : 2.14, 1.64 / aspect) / this.zoom;
    this.camera.left = -vertical * aspect;
    this.camera.right = vertical * aspect;
    this.camera.top = vertical;
    this.camera.bottom = -vertical;
    this.camera.updateProjectionMatrix();
    this.layoutGuides();
  }

  layoutGuides() {
    const model = templates[this.doc?.type];
    if (!model || !this.settings) return;
    const pixelsPerUnit = this.container.clientHeight / (this.camera.top - this.camera.bottom);
    const height = previewHeight * (this.settings.scale / 100) * pixelsPerUnit;
    this.container.style.setProperty('--wire-half-width', `${height * model.width / model.height / 2}px`);
    this.container.style.setProperty('--wire-half-height', `${height / 2}px`);
  }

  makeMaterial(side = THREE.FrontSide) {
    return new THREE.MeshPhysicalMaterial({ side, bumpMap: this.grain, roughness: .88, envMapIntensity: .65 });
  }

  disposeModel() {
    this.root.traverse((object) => {
      if (object.isMesh || object.isLineSegments) {
        object.geometry.dispose();
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
      }
    });
    this.root.clear();
    this.tex?.dispose();
    this.objectParts = [];
    this.wires = [];
    this.sheet = null;
    this.tex = null;
    this.printKey = null;
    this.printRevision = (this.printRevision || 0) + 1;
  }

  async open(doc) {
    this.doc = doc;
    this.disposeModel();
    this.partIndex = 0;
    this.zoom = 1;
    this.orbit = doc.type === 'paper' || doc.type === 'card' ? { x: .48, y: -.22, z: .30 } : { x: .26, y: -.48, z: .08 };
    this.bend = doc.settings.curl / 100;
    this.vel = 0;
    this.frameCamera();
    this.changed = true;
    if (doc.source) {
      let pending = this.modelCache.get(doc.source.asset);
      if (!pending) {
        pending = getAsset(doc.source.asset).then((blob) => this.parseModel(blob, doc.source.format));
        this.modelCache.set(doc.source.asset, pending);
        pending.catch(() => this.modelCache.delete(doc.source.asset));
      }
      const model = await pending;
      if (this.doc !== doc) return;
      this.installImported(model);
    } else {
      this.installTemplate(templates[doc.type]);
    }
    this.update(doc.settings);
    this.callbacks.parts(this.objectParts.map((part) => part.name));
  }

  async parseModel(blob, format) {
    if (!blob) throw new Error('The saved model file could not be found.');
    if (format === 'obj') {
      const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js');
      return new OBJLoader().parse(await blob.text());
    }
    const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/libs/meshopt_decoder.module.js'),
    ]);
    const buffer = format === 'gltf' ? await blob.text() : await blob.arrayBuffer();
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, '');
    return gltf.scene;
  }

  installImported(model) {
    const group = model.clone(true);
    group.updateMatrixWorld(true);
    const content = new THREE.Group();
    group.traverse((object) => {
      if (!object.isMesh || !object.geometry.attributes.position) return;
      const geometry = object.geometry.clone().applyMatrix4(object.matrixWorld);
      if (!geometry.attributes.uv) this.projectUV(geometry);
      const originals = (Array.isArray(object.material) ? object.material : [object.material]).map((material) => material.clone());
      const editable = originals.map((material) => {
        if (material.isMeshPhysicalMaterial) return material.clone();
        const physical = new THREE.MeshPhysicalMaterial();
        if (material.isMeshStandardMaterial) THREE.MeshStandardMaterial.prototype.copy.call(physical, material);
        else {
          if (material.color) physical.color.copy(material.color);
          physical.map = material.map || null;
          physical.side = material.side;
        }
        return physical;
      });
      const mesh = new THREE.Mesh(geometry, Array.isArray(object.material) ? editable : editable[0]);
      mesh.name = object.name || `Mesh ${this.objectParts.length + 1}`;
      mesh.castShadow = mesh.receiveShadow = true;
      content.add(mesh);
      this.objectParts.push({ mesh, originals, name: mesh.name });
    });
    if (!this.objectParts.length) throw new Error('This file does not contain a mesh.');
    const bounds = new THREE.Box3().setFromObject(content);
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const ratio = previewHeight / Math.max(size.x, size.y, size.z, 0.0001);
    content.position.copy(center.multiplyScalar(-ratio));
    content.scale.setScalar(ratio);
    content.userData.metersPerUnit = 1 / ratio;
    this.root.add(content);
    for (const { mesh } of this.objectParts) this.addWire(mesh);
    this.artProportion = this.objectParts.map(({ mesh }) => {
      const part = new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position).getSize(new THREE.Vector3());
      return [Math.max(part.x, part.z * .2, .001), Math.max(part.y, part.z * .2, .001)];
    });
  }

  projectUV(geometry) {
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox;
    const size = bounds.getSize(new THREE.Vector3());
    const axes = ['x', 'y', 'z'].sort((a, b) => size[b] - size[a]).slice(0, 2).sort();
    const position = geometry.attributes.position;
    const uv = new Float32Array(position.count * 2);
    for (let i = 0; i < position.count; i += 1) {
      projected.fromBufferAttribute(position, i);
      axes.forEach((axis, coordinate) => { uv[i * 2 + coordinate] = (projected[axis] - bounds.min[axis]) / Math.max(size[axis], .0001); });
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }

  installTemplate(template) {
    const width = previewHeight * template.width / template.height;
    const depth = previewHeight * template.depth / template.height;
    this.artProportion = [[template.width, template.height]];
    let mesh;
    if (template.kind === 'sheet') {
      this.sheet = sheetGeometry(width, template.width);
      mesh = new THREE.Mesh(this.sheet.face, this.makeMaterial());
      mesh.name = 'Print surface';
      const back = new THREE.Mesh(this.sheet.back, this.makeMaterial(THREE.BackSide));
      back.name = 'Reverse';
      const rim = new THREE.Mesh(this.sheet.rim, this.makeMaterial(THREE.DoubleSide));
      rim.name = 'Paper edge';
      back.castShadow = true;
      this.root.add(back, rim);
      this.support = [back, rim];
      this.addWire(mesh, this.sheet.grid);
    } else {
      const geometry = template.kind === 'box'
        ? new THREE.BoxGeometry(width, previewHeight, depth)
        : new THREE.CylinderGeometry(width / 2, width / 2, previewHeight, 72, 1);
      const skins = Array.from({ length: template.kind === 'box' ? 6 : 3 }, () => this.makeMaterial());
      if (template.kind === 'cylinder') this.artProportion = [[template.width * Math.PI, template.height]];
      mesh = new THREE.Mesh(geometry, skins);
      mesh.name = template.name;
      this.support = [];
      this.addWire(mesh);
    }
    mesh.castShadow = true;
    this.root.add(mesh);
    this.objectParts.push({ mesh, name: mesh.name });
  }

  addWire(mesh, geometry = new THREE.WireframeGeometry(mesh.geometry)) {
    const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: '#b04d38', transparent: true, opacity: .51, depthTest: false }));
    lines.visible = false;
    lines.renderOrder = 4;
    mesh.add(lines);
    this.wires.push(lines);
  }

  selectPart(index) {
    this.partIndex = Number(index);
  }

  update(settings) {
    this.settings = settings;
    this.targetBend = settings.curl / 100;
    this.root.scale.setScalar(settings.scale / 100);
    if (this.view === '2d') this.layoutGuides();
    this.ground.material.opacity = settings.shadows ? .17 + settings.light * .00085 : 0;
    this.key.intensity = .73 + settings.light * .009;
    this.fill.intensity = .28 + settings.light * .003;
    this.hemisphere.intensity = .63 + settings.light * .0038;
    this.syncView();
    const job = this.applyMaterials(settings);
    job.catch((error) => this.callbacks.error(error.message));
    this.paintJob = job;
    this.changed = true;
  }

  baseFor(index, settings) {
    if (!this.doc.source) return settings;
    return settings.parts[index] || { material: 'original', color: this.originalColor(index), roughness: 60, metalness: 0 };
  }

  originalColor(index) {
    const original = this.objectParts[index]?.originals?.[0];
    return original?.color ? `#${original.color.getHexString()}` : '#e5e0d8';
  }

  async applyMaterials(settings) {
    const art = settings.artwork;
    const index = art?.part || 0;
    const style = this.baseFor(index, settings);
    const key = art ? JSON.stringify([art, style.color, style.material]) : '';
    if (key !== this.printKey) {
      this.printKey = key;
      const revision = ++this.printRevision;
      this.printReady = art ? imageFromAsset(art.asset).then((image) => {
        if (revision !== this.printRevision) return;
        const size = this.artProportion[index] || [1, 1];
        if (!this.tex) {
          this.tex = new THREE.CanvasTexture(baseCanvas(...size));
          this.tex.colorSpace = THREE.SRGBColorSpace;
          this.tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
        }
        const [width, height] = size;
        const next = baseCanvas(width, height);
        if (next.width !== this.tex.image.width || next.height !== this.tex.image.height) this.tex.image = next;
        const original = style.material === 'original' ? this.objectParts[index]?.originals?.[0]?.map?.image : null;
        const ctx = this.tex.image.getContext('2d');
        paintSurface(ctx, style, materials.find((item) => item.id === style.material), original);
        paintArtwork(ctx, image, art);
        this.tex.needsUpdate = true;
      }) : Promise.resolve();
    }
    await this.printReady;
    if (this.settings !== settings) return;
    this.objectParts.forEach(({ mesh, originals }, order) => {
      const style = this.baseFor(order, settings);
      const printedSide = this.doc.type === 'carton' ? 4 : 0;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      list.forEach((material, slot) => {
        const printed = Boolean(art && order === index && (originals || slot === printedSide) && this.tex);
        this.configureMaterial(material, style, originals?.[slot], printed);
      });
    });
    if (!this.doc.source) this.support?.forEach((mesh) => this.configureMaterial(mesh.material, settings, null, false));
    this.changed = true;
  }

  configureMaterial(material, style, original, printed) {
    const preset = materials.find((item) => item.id === style.material);
    const map = printed ? this.tex : (preset ? null : original?.map) || null;
    const previousMap = material.map;
    const previousBump = material.bumpMap;
    const previousTransmission = material.transmission > 0;
    const previousCoat = material.clearcoat > 0;
    material.map = map;
    const color = printed ? '#ffffff' : preset || style.material !== 'original' ? style.color : original?.color || style.color;
    material.color?.set(color);
    if ('roughness' in material) material.roughness = preset ? style.roughness / 100 : original?.roughness ?? .6;
    if ('metalness' in material) material.metalness = preset ? style.metalness / 100 : original?.metalness ?? 0;
    if ('transmission' in material) {
      material.transmission = preset ? Math.max(0, (preset.transmission || 0) * (printed ? .35 : 1)) : original?.transmission || 0;
      material.thickness = material.transmission ? .12 : 0;
      material.clearcoat = preset?.coat || original?.clearcoat || 0;
    }
    material.bumpScale = preset?.bump || original?.bumpScale || 0;
    material.bumpMap = preset?.bump ? this.grain : original?.bumpMap || null;
    if (Boolean(previousMap) !== Boolean(map) || Boolean(previousBump) !== Boolean(material.bumpMap) || previousTransmission !== (material.transmission > 0) || previousCoat !== (material.clearcoat > 0)) material.needsUpdate = true;
  }

  syncView() {
    const wire = this.view === '2d';
    this.root.rotation.set(wire ? 0 : this.orbit.x, wire ? 0 : this.orbit.y, wire ? 0 : this.orbit.z);
    this.root.position.set(0, wire ? 0 : .07, 0);
    this.wires.forEach((line) => { line.visible = wire; });
    this.ground.visible = !wire && !!this.settings?.shadows;
    this.changed = true;
  }

  setView(mode) {
    this.view = mode;
    this.syncView();
  }

  setInspect(active) {
    this.flat = active;
    this.frameCamera();
    this.changed = true;
  }

  reset() {
    this.zoom = 1;
    this.orbit = this.sheet ? { x: .48, y: -.22, z: .30 } : { x: .26, y: -.48, z: .08 };
    this.frameCamera();
    this.syncView();
    this.callbacks.zoom(100);
  }

  adjustZoom(amount) {
    this.zoom = THREE.MathUtils.clamp(this.zoom * amount, .5, 3);
    this.frameCamera();
    this.changed = true;
    this.callbacks.zoom(Math.round(this.zoom * 100));
  }

  hit(event) {
    const bounds = this.renderer.domElement.getBoundingClientRect();
    mouse.set((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top) / bounds.height * 2 + 1);
    raycaster.setFromCamera(mouse, this.camera);
    const art = this.settings?.artwork;
    const mesh = this.objectParts[art?.part || 0]?.mesh;
    return mesh && raycaster.intersectObject(mesh, false).find((intersection) => intersection.uv);
  }

  bind() {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.adjustZoom(Math.exp(-event.deltaY * .0014));
    }, { passive: false });
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !this.doc) return;
      const art = this.settings?.artwork;
      const uv = this.placing && art ? this.hit(event)?.uv : null;
      if (this.placing && !uv) return;
      if (!uv && this.view === '2d') return;
      this.drag = { x: event.clientX, y: event.clientY, u: uv?.x, v: uv?.y, art: uv && { x: art.x, y: art.y }, moved: false };
      canvas.setPointerCapture(event.pointerId);
      canvas.classList.add('dragging');
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!this.drag) return;
      const { x, y, u, v, art } = this.drag;
      const dx = event.clientX - x;
      const dy = event.clientY - y;
      if (art) {
        const uv = this.hit(event)?.uv;
        if (!uv) return;
        const placeX = THREE.MathUtils.clamp(Math.round(art.x + (uv.x - u) * 100), -100, 100);
        const placeY = THREE.MathUtils.clamp(Math.round(art.y - (uv.y - v) * 100), -100, 100);
        this.callbacks.move(placeX, placeY, false);
      } else {
        this.orbit.x = THREE.MathUtils.clamp(this.orbit.x + dy * .009, -Math.PI * 1.4, Math.PI * 1.4);
        this.orbit.y += dx * .009;
        this.drag.x = event.clientX;
        this.drag.y = event.clientY;
        this.syncView();
      }
      this.drag.moved = true;
    });
    const end = () => {
      if (this.drag?.art && this.drag.moved) this.callbacks.move(null, null, true);
      this.drag = null;
      canvas.classList.remove('dragging');
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  render(now) {
    if (!this.settings) return;
    const dt = Math.min(1 / 28, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (this.sheet) {
      const spring = 22 + this.settings.stiffness * 1.65;
      const damping = 2.6 + this.settings.damping * .27;
      if (Math.abs(this.targetBend - this.bend) > .0001 || Math.abs(this.vel) > .001) {
        this.vel += ((this.targetBend - this.bend) * spring - damping * this.vel) * dt;
        this.bend += this.vel * dt;
        this.changed = true;
      }
      this.sheet.deform(this.settings.radius, this.view === '2d' ? 0 : this.bend, this.settings.thickness ?? templates[this.doc.type].depth);
    }
    if (this.changed) {
      this.renderer.render(this.scene, this.camera);
      this.changed = false;
    }
  }

  async exportModel() {
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
    await this.paintJob;
    const thickness = this.settings.thickness ?? templates[this.doc.type]?.depth;
    if (this.sheet) this.sheet.deform(this.settings.radius, this.targetBend, thickness);
    const model = this.root.clone(true);
    model.rotation.set(0, 0, 0);
    model.position.set(0, 0, 0);
    const template = templates[this.doc.type];
    if (template) model.scale.multiplyScalar(template.height / 1000 / previewHeight);
    else {
      const content = model.children[0];
      const metersPerUnit = content?.userData.metersPerUnit || 1;
      model.scale.multiplyScalar(metersPerUnit);
    }
    model.name = this.doc.name;
    const lines = [];
    let printedTexture;
    model.traverse((object) => {
      if (object.isLineSegments) lines.push(object);
      if (object.isMesh) {
        object.geometry = object.geometry.clone();
        const source = Array.isArray(object.material) ? object.material : [object.material];
        const copies = source.map((material) => material.clone());
        if (copies.some((material) => material.side === THREE.BackSide)) {
          const indices = object.geometry.index;
          for (let i = 0; i < indices.count; i += 3) {
            const first = indices.getX(i);
            indices.setX(i, indices.getX(i + 2));
            indices.setX(i + 2, first);
          }
          object.geometry.computeVertexNormals();
          copies.forEach((material) => { material.side = THREE.FrontSide; });
        }
        for (const material of copies) {
          if (!this.tex || material.map !== this.tex) continue;
          if (!printedTexture) {
            const image = this.tex.image;
            const canvas = document.createElement('canvas');
            canvas.width = image.width;
            canvas.height = image.height;
            canvas.getContext('2d').drawImage(image, 0, 0);
            printedTexture = this.tex.clone();
            printedTexture.source = new THREE.Source(canvas);
          }
          material.map = printedTexture;
        }
        object.material = Array.isArray(object.material) ? copies : copies[0];
      }
    });
    lines.forEach((line) => line.removeFromParent());
    if (this.sheet) this.sheet.deform(this.settings.radius, this.view === '2d' ? 0 : this.bend, thickness);
    this.changed = true;
    try {
      return await new GLTFExporter().parseAsync(model, { binary: true });
    } finally {
      model.traverse((object) => {
        if (object.isMesh) {
          object.geometry.dispose();
          (Array.isArray(object.material) ? object.material : [object.material]).forEach((material) => material.dispose());
        }
      });
      printedTexture?.dispose();
    }
  }

  async exportImage() {
    await this.paintJob;
    this.renderer.render(this.scene, this.camera);
    const source = this.renderer.domElement;
    const result = this.composeImage(source.width, source.height, false);
    return new Promise((resolve) => result.toBlob(resolve, 'image/png'));
  }

  thumbnail() {
    const source = this.renderer.domElement;
    if (!this.objectParts.length || !source.width || !source.height || !this.settings) return null;
    if (this.changed) this.render(performance.now());
    return this.composeImage(336, 212, true).toDataURL('image/webp', .82);
  }

  composeImage(width, height, crop) {
    const source = this.renderer.domElement;
    const result = document.createElement('canvas');
    result.width = width;
    result.height = height;
    const ctx = result.getContext('2d');
    ctx.fillStyle = this.settings.background;
    ctx.fillRect(0, 0, result.width, result.height);
    const glow = ctx.createRadialGradient(result.width * .39, result.height * .25, 0, result.width * .49, result.height * .45, result.width * .72);
    glow.addColorStop(0, 'rgba(255,255,255,.32)');
    glow.addColorStop(1, 'rgba(13,10,9,.075)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, result.width, result.height);
    const ratio = crop ? height / source.height : 1;
    const scaledWidth = source.width * ratio;
    const scaledHeight = source.height * ratio;
    ctx.drawImage(source, (width - scaledWidth) / 2, (height - scaledHeight) / 2, scaledWidth, scaledHeight);
    return result;
  }
}
