import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import * as THREE from 'three';
import {
  disposeVisualResources, loadVisualAssets, prepareStaticModel, showAssetLabel,
} from '../app/src/usecases/shared/visualAssets.js';

function tracked(resource) {
  let count = 0;
  resource.addEventListener('dispose', () => { count++; });
  return () => count;
}

function model() {
  const root = new THREE.Group();
  const material = new THREE.MeshStandardMaterial();
  const left = new THREE.BoxGeometry(1, 1, 1);
  const right = new THREE.BoxGeometry(1, 1, 1);
  const a = new THREE.Mesh(left, material);
  const b = new THREE.Mesh(right, material);
  a.position.set(-1, 2, 0);
  b.position.set(1, 2, 0);
  root.add(a, b);
  return { root, material, left, right };
}

test('static models are centered, grounded, scaled and merged without duplicating shared resources', () => {
  const { root, material, left, right } = model();
  const texture = new THREE.Texture();
  material.map = texture;
  const leftDisposed = tracked(left);
  const rightDisposed = tracked(right);
  const materialDisposed = tracked(material);
  const textureDisposed = tracked(texture);
  const prepared = prepareStaticModel(root, 3);
  const box = new THREE.Box3().setFromObject(prepared);
  const size = box.getSize(new THREE.Vector3());
  assert.ok(Math.abs(box.min.y) < 1e-6);
  assert.ok(Math.abs((box.min.x + box.max.x) / 2) < 1e-6);
  assert.ok(Math.abs(Math.max(size.x, size.z) - 3) < 1e-6);
  const meshes = [];
  prepared.traverse((node) => { if (node.isMesh) meshes.push(node); });
  assert.equal(meshes.length, 1);
  assert.equal(leftDisposed(), 1);
  assert.equal(rightDisposed(), 1);
  const mergedDisposed = tracked(meshes[0].geometry);
  disposeVisualResources([prepared, prepared.clone(true)], [texture]);
  assert.equal(mergedDisposed(), 1);
  assert.equal(materialDisposed(), 1);
  assert.equal(textureDisposed(), 1);
});

test('instanced meshes and their shared resources are released once', () => {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshStandardMaterial();
  const mesh = new THREE.InstancedMesh(geometry, material, 2);
  const scene = new THREE.Scene();
  scene.add(mesh);
  const meshDisposed = tracked(mesh);
  const geometryDisposed = tracked(geometry);
  const materialDisposed = tracked(material);
  disposeVisualResources([scene, mesh, scene]);
  assert.equal(meshDisposed(), 1);
  assert.equal(geometryDisposed(), 1);
  assert.equal(materialDisposed(), 1);
});

test('local visual assets configure PBR textures and release models and textures once', async () => {
  const map = new THREE.Texture();
  const normalMap = new THREE.Texture();
  const mapDisposed = tracked(map);
  const normalDisposed = tracked(normalMap);
  const { root, material } = model();
  const materialDisposed = tracked(material);
  const requested = [];
  const assets = await loadVisualAssets({
    textures: { ground: { path: 'assets/test/ground', repeat: [4, 6] } },
    models: { animal: { path: 'assets/test/animal.glb', length: 2 } },
  }, {
    textureLoader: { async loadAsync(path) {
      requested.push(path);
      return path.endsWith('-normal.jpg') ? normalMap : map;
    } },
    modelLoader: { async loadAsync(path) { requested.push(path); return { scene: root }; } },
  });
  assert.deepEqual(requested.sort(), [
    '/assets/test/animal.glb', '/assets/test/ground-normal.jpg', '/assets/test/ground.jpg',
  ]);
  assert.equal(assets.textures.ground.map.colorSpace, THREE.SRGBColorSpace);
  assert.equal(assets.textures.ground.normalMap.colorSpace, THREE.NoColorSpace);
  for (const texture of [map, normalMap]) {
    assert.equal(texture.wrapS, THREE.RepeatWrapping);
    assert.equal(texture.wrapT, THREE.RepeatWrapping);
    assert.deepEqual(texture.repeat.toArray(), [4, 6]);
    assert.equal(texture.anisotropy, 4);
  }
  const scene = new THREE.Scene();
  scene.add(assets.models.animal.clone(true));
  assets.dispose(scene);
  assets.dispose(scene);
  assert.equal(mapDisposed(), 1);
  assert.equal(normalDisposed(), 1);
  assert.equal(materialDisposed(), 1);
});

test('failed local asset loads report the failing path and release successful loads', async () => {
  const map = new THREE.Texture();
  const mapDisposed = tracked(map);
  const { root, material, left, right } = model();
  const materialDisposed = tracked(material);
  const leftDisposed = tracked(left);
  const rightDisposed = tracked(right);
  await assert.rejects(loadVisualAssets({
    textures: { ground: { path: 'assets/test/ground', repeat: [1, 1] } },
    models: { animal: { path: 'assets/test/animal.glb', length: 2 } },
  }, {
    textureLoader: { async loadAsync(path) {
      if (path.endsWith('-normal.jpg')) throw new Error('arquivo ausente');
      return map;
    } },
    modelLoader: { async loadAsync() { return { scene: root }; } },
  }), /assets\/test\/ground-normal\.jpg: arquivo ausente/);
  assert.equal(mapDisposed(), 1);
  assert.equal(materialDisposed(), 1);
  assert.equal(leftDisposed(), 1);
  assert.equal(rightDisposed(), 1);
});

test('online labels appear nearby or when selected; alerts remain visible', () => {
  assert.equal(showAssetLabel('online', false, 30, 20), false);
  assert.equal(showAssetLabel('online', false, 19, 20), true);
  assert.equal(showAssetLabel('online', true, 30, 20), true);
  assert.equal(showAssetLabel('alert', false, 30, 20), true);
  assert.equal(showAssetLabel('offline', false, 30, 20), true);
});

test('farm models and surface textures are self-contained local assets', async () => {
  for (const name of ['cow', 'sheep']) {
    const bytes = await readFile(new URL(`../app/public/assets/farm/${name}.glb`, import.meta.url));
    assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
    assert.equal(bytes.readUInt32LE(4), 2);
    const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
    assert.match(json.asset.copyright, /CC0/);
    assert.ok((json.buffers || []).every((buffer) => !buffer.uri || buffer.uri.startsWith('data:')));
    assert.ok((json.images || []).every((image) => !image.uri || image.uri.startsWith('data:')));
  }
  for (const path of [
    'farm/soil.jpg', 'farm/soil-normal.jpg',
    'energy/grass.jpg', 'energy/grass-normal.jpg',
    'energy/concrete.jpg', 'energy/concrete-normal.jpg',
  ]) {
    const bytes = await readFile(new URL(`../app/public/assets/${path}`, import.meta.url));
    assert.ok(bytes.length > 10000, path);
    assert.equal(bytes.readUInt16BE(0), 0xffd8, path);
  }
});
