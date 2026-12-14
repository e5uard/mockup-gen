import { BackSide, FrontSide, Matrix4, Vector3 } from 'three';

const previewIndices = new WeakMap();

export function registerPreviewGrid(face, back, columns, rows) {
  const stride = columns + 1;
  const indices = [];
  for (let y = 0; y < rows; y += 4) {
    for (let x = 0; x < columns; x += 4) {
      const top = y * stride;
      const bottom = Math.min(rows, y + 4) * stride;
      const right = Math.min(columns, x + 4);
      indices.push(top + x, bottom + x, top + right, bottom + x, bottom + right, top + right);
    }
  }
  previewIndices.set(face, indices);
  previewIndices.set(back, indices);
}

// Draw the same editable scene when a browser lacks WebGL. Exports still use the original meshes.
export class CanvasPreview {
  constructor() {
    this.domElement = document.createElement('canvas');
    this.ctx = this.domElement.getContext('2d');
    if (!this.ctx) throw new Error('Neither WebGL nor Canvas 2D is available.');
    this.capabilities = { getMaxAnisotropy: () => 1 };
    this.projection = new Matrix4();
  }

  setSize(width, height) {
    this.domElement.width = width;
    this.domElement.height = height;
  }

  setAnimationLoop(render) {
    const frame = (time) => {
      render(time);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  project(point) {
    const { width, height } = this.domElement;
    const position = point.clone().applyMatrix4(this.projection);
    return { x: (1 + position.x) * width / 2, y: (1 - position.y) * height / 2, z: position.z };
  }

  render(scene, camera) {
    const ctx = this.ctx;
    ctx.resetTransform();
    ctx.clearRect(0, 0, this.domElement.width, this.domElement.height);
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const key = scene.children.find((child) => child.isDirectionalLight);
    const ground = scene.children.find((child) => child.material?.isShadowMaterial);
    const lighting = key?.position.clone().normalize() || new Vector3(0, 0, 1);
    const halfVector = lighting.clone().add(new Vector3(0, 0, 1)).normalize();
    const faces = [];
    const lines = [];
    const shadows = new Path2D();
    scene.traverseVisible((object) => {
      if (object.isLineSegments) lines.push(object);
      if (object.isMesh && object !== ground) {
        this.collectFaces(object, faces, ground?.visible && key ? { shape: shadows, height: ground.position.z, direction: key.position } : null);
      }
    });
    if (ground?.visible) {
      ctx.filter = 'blur(10px)';
      ctx.fillStyle = `rgba(27,22,17,${ground.material.opacity})`;
      ctx.fill(shadows);
      ctx.filter = 'none';
    }
    faces.sort((left, right) => right.depth - left.depth);
    for (const face of faces) drawFace(ctx, face, lighting, halfVector, key?.intensity || 1);
    for (const line of lines) this.drawLines(line);
  }

  collectFaces(mesh, faces, shadow) {
    const { geometry } = mesh;
    const positions = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    if (!positions) return;
    const indices = previewIndices.get(geometry) || geometry.index?.array;
    const groups = Array.isArray(mesh.material) && geometry.groups.length
      ? geometry.groups : [{ start: 0, count: indices?.length || positions.count, materialIndex: 0 }];
    const projected = new Map();
    const read = (index) => {
      if (!projected.has(index)) {
        const world = new Vector3().fromBufferAttribute(positions, index).applyMatrix4(mesh.matrixWorld);
        const point = this.project(world);
        point.world = world;
        if (shadow) {
          const offset = Math.max(0, world.z - shadow.height) / shadow.direction.z;
          point.shadow = this.project(new Vector3(world.x - shadow.direction.x * offset, world.y - shadow.direction.y * offset, shadow.height));
        }
        if (uv) { point.u = uv.getX(index); point.v = uv.getY(index); }
        projected.set(index, point);
      }
      return projected.get(index);
    };
    for (const group of groups) {
      const material = Array.isArray(mesh.material) ? mesh.material[group.materialIndex] : mesh.material;
      if (!material?.visible) continue;
      const color = material.color?.getHex() ?? 0xffffff;
      const end = Math.min(group.start + group.count, indices?.length || positions.count);
      for (let i = group.start; i + 2 < end; i += 3) {
        const a = read(indices ? indices[i] : i);
        const b = read(indices ? indices[i + 1] : i + 1);
        const c = read(indices ? indices[i + 2] : i + 2);
        const signedArea = area(a, b, c);
        if (shadow) trianglePath(shadow.shape, a.shadow, b.shadow, c.shadow, false, area(a.shadow, b.shadow, c.shadow) < 0);
        const reverse = signedArea > 0;
        if (Math.abs(signedArea) < .02 || (reverse && material.side === FrontSide) || (!reverse && material.side === BackSide)) continue;
        if (outside(a, b, c, this.domElement.width, this.domElement.height)) continue;
        faces.push({ a, b, c, reverse, material, color, depth: (a.z + b.z + c.z) / 3 });
      }
    }
  }

  drawLines(line) {
    const positions = line.geometry.attributes.position;
    const { index } = line.geometry;
    const count = index?.count || positions.count;
    const path = new Path2D();
    const point = new Vector3();
    for (let i = 0; i + 1 < count; i += 2) {
      const start = this.project(point.fromBufferAttribute(positions, index ? index.getX(i) : i).applyMatrix4(line.matrixWorld));
      const end = this.project(point.fromBufferAttribute(positions, index ? index.getX(i + 1) : i + 1).applyMatrix4(line.matrixWorld));
      path.moveTo(start.x, start.y);
      path.lineTo(end.x, end.y);
    }
    const ctx = this.ctx;
    ctx.globalAlpha = line.material.opacity;
    ctx.strokeStyle = `#${line.material.color.getHexString()}`;
    ctx.lineWidth = 1;
    ctx.stroke(path);
    ctx.globalAlpha = 1;
  }
}

function area(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function outside(a, b, c, width, height) {
  return Math.max(a.x, b.x, c.x) < 0 || Math.min(a.x, b.x, c.x) > width
    || Math.max(a.y, b.y, c.y) < 0 || Math.min(a.y, b.y, c.y) > height;
}

function trianglePath(path, a, b, c, overlap = false, reverse = false) {
  if (reverse) [b, c] = [c, b];
  const middleX = (a.x + b.x + c.x) / 3;
  const middleY = (a.y + b.y + c.y) / 3;
  const move = (point, start) => {
    const x = point.x - middleX;
    const y = point.y - middleY;
    const padding = overlap ? .55 / Math.max(Math.hypot(x, y), 1) : 0;
    if (start) path.moveTo(point.x + x * padding, point.y + y * padding);
    else path.lineTo(point.x + x * padding, point.y + y * padding);
  };
  move(a, true);
  move(b, false);
  move(c, false);
  path.closePath();
}

const normal = new Vector3();
const tangent = new Vector3();

function drawFace(ctx, face, lighting, halfVector, intensity) {
  const { a, b, c, reverse, material, color } = face;
  normal.subVectors(b.world, a.world).cross(tangent.subVectors(c.world, a.world)).normalize();
  if (reverse) normal.negate();
  const diffuse = Math.max(0, normal.dot(lighting));
  const gloss = 1 - (material.roughness ?? .6);
  const metal = material.metalness || 0;
  const specular = Math.max(0, normal.dot(halfVector)) ** (4 + 30 * gloss) * gloss * (.18 + .52 * metal);
  const shading = Math.min(1.05, .72 + .24 * diffuse + .11 * (intensity - 1));
  const opacity = material.opacity * (1 - (material.transmission || 0) * .43);
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.beginPath();
  trianglePath(ctx, a, b, c, opacity > .95);
  const texture = material.map;
  if (texture?.image && a.u !== undefined && textureFace(ctx, texture, a, b, c)) {
    if (shading < 1) {
      ctx.globalAlpha = (1 - shading) * opacity;
      ctx.fillStyle = '#231d14';
      ctx.fill();
    }
    if (specular > .02) {
      ctx.globalAlpha = specular * opacity;
      ctx.fillStyle = '#fff9e9';
      ctx.fill();
    }
  } else {
    const channel = (shift) => Math.min(255, ((color >> shift) & 255) * shading + specular * 220);
    ctx.fillStyle = `rgb(${channel(16)} ${channel(8)} ${channel(0)})`;
    ctx.fill();
  }
  ctx.restore();
}

function textureFace(ctx, texture, a, b, c) {
  const v1 = texture.flipY ? 1 - a.v : a.v;
  const du2 = b.u - a.u;
  const dv2 = (texture.flipY ? 1 - b.v : b.v) - v1;
  const du3 = c.u - a.u;
  const dv3 = (texture.flipY ? 1 - c.v : c.v) - v1;
  const determinant = du2 * dv3 - du3 * dv2;
  if (Math.abs(determinant) < .0000001) return false;
  const x = ((b.x - a.x) * dv3 - (c.x - a.x) * dv2) / determinant;
  const y = ((b.y - a.y) * dv3 - (c.y - a.y) * dv2) / determinant;
  const skewX = ((c.x - a.x) * du2 - (b.x - a.x) * du3) / determinant;
  const skewY = ((c.y - a.y) * du2 - (b.y - a.y) * du3) / determinant;
  ctx.save();
  ctx.clip();
  ctx.setTransform(x, y, skewX, skewY, a.x - x * a.u - skewX * v1, a.y - y * a.u - skewY * v1);
  try { ctx.drawImage(texture.image, 0, 0, 1, 1); }
  catch { ctx.restore(); return false; }
  ctx.restore();
  return true;
}
