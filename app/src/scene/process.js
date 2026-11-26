import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { assetCanRun } from '../scenarios/processShared.js';

const STATUS = { online: 0x36c98f, alert: 0xf0b44a, offline: 0xf05a68 };

export function initProcessScene(container, devices, { onPick, profile } = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(profile?.id === 'energy' ? 0x87b9cc : 0x101a24);
  scene.fog = new THREE.Fog(scene.background, 55, 125);
  const camera = new THREE.PerspectiveCamera(42, container.clientWidth / container.clientHeight, 0.1, 180);
  camera.position.set(33, 33, 40);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  const labels = new CSS2DRenderer();
  labels.setSize(container.clientWidth, container.clientHeight);
  Object.assign(labels.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
  container.appendChild(labels.domElement);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(2, 0, 3);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.maxPolarAngle = Math.PI / 2.08;
  controls.minDistance = 11;
  controls.maxDistance = 95;

  scene.add(new THREE.HemisphereLight(0xd8efff, 0x3c4652, 2.1));
  const key = new THREE.DirectionalLight(0xffedcf, 3.2);
  key.position.set(-20, 38, 22);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x71aaff, 1.1);
  fill.position.set(28, 18, -22);
  scene.add(fill);

  const mat = (color, roughness = 0.55, metalness = 0.15, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const groundMaterial = mat(profile?.id === 'energy' ? 0x477b56 : 0x202c36, 0.95);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 82), groundMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(2, -0.07, 3);
  ground.receiveShadow = true;
  scene.add(ground);
  const grid = new THREE.GridHelper(100, 50, 0x5d8291, 0x456473);
  grid.position.set(2, 0, 3);
  grid.material.transparent = true;
  grid.material.opacity = profile?.id === 'energy' ? 0.16 : 0.22;
  scene.add(grid);

  const group = new THREE.Group();
  scene.add(group);
  const hitTargets = [];
  const entries = [];
  let selectedId = null;
  let disposed = false;
  let frame = 0;
  const clock = new THREE.Clock();

  function addMesh(parent, geometry, material, position, rotation) {
    const mesh = new THREE.Mesh(geometry, material);
    if (position) mesh.position.set(...position);
    if (rotation) mesh.rotation.set(...rotation);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const box = (parent, size, color, position, roundness = 0) => {
    const geometry = new THREE.BoxGeometry(...size);
    return addMesh(parent, geometry, mat(color), position);
  };
  const cylinder = (parent, radiusTop, radiusBottom, height, color, position, sides = 24) =>
    addMesh(parent, new THREE.CylinderGeometry(radiusTop, radiusBottom, height, sides), mat(color), position);
  function label(name, parent, y = 2.6) {
    const node = document.createElement('div');
    node.textContent = name;
    Object.assign(node.style, {
      padding: '4px 8px', borderRadius: '6px', color: '#f4f8fc',
      background: 'rgba(7, 17, 26, .82)', border: '1px solid rgba(123, 194, 214, .42)',
      font: '600 11px Segoe UI, sans-serif', whiteSpace: 'nowrap',
      textShadow: '0 1px 3px #000',
    });
    const object = new CSS2DObject(node);
    object.position.y = y;
    parent.add(object);
    return object;
  }

  function buildEnergyBackdrop() {
    const water = addMesh(group, new THREE.BoxGeometry(28, 0.24, 11), mat(0x2689b8, 0.25, 0.15, { transparent: true, opacity: 0.82 }), [-1, 0.03, -19]);
    water.receiveShadow = true;
    box(group, [22, 1.2, 1.1], 0x82919a, [-1, 0.55, -12.9]);
    box(group, [25, 0.28, 1.3], 0x414d57, [-1, 1.18, -12.9]);
    for (let i = 0; i < 4; i++) {
      cylinder(group, 0.52, 0.52, 0.26, 0xe9a63b, [-1 + i * 2.8, 1.4, -10.7], 20).rotation.z = Math.PI / 2;
    }
    for (let i = 0; i < 4; i++) {
      box(group, [0.12, 0.1, 22], 0x303f40, [4.1 + i * 2.1, 0.08, 5]);
      for (let j = 0; j < 5; j++) box(group, [1.6, 0.12, 1.1], 0x4c6070, [4.1 + i * 2.1, 0.7, -9 + j * 6]);
    }
    for (let i = 0; i < 4; i++) {
      const x = -17 + i * 8;
      cylinder(group, 0.08, 0.12, 7, 0x7d8b8b, [x, 3.5, 1]);
      const cross = box(group, [2.4, 0.08, 0.08], 0x646e6d, [x, 6.7, 1]);
      cross.castShadow = false;
    }
    addZone('RESERVATÓRIO E CASA DE FORÇA', [-1, 0.02, -19], 0x8dd9f5);
    addZone('CAMPO SOLAR', [-16, 0.02, -4], 0xc9f08f);
    addZone('DISTRIBUIÇÃO URBANA', [13, 0.02, 12], 0xffdf93);
  }
  function buildMiningBackdrop() {
    for (const [pos, color] of [[[-14, 0.01, -1], 0x866a50], [[3, 0.01, 0], 0x515e69], [[20, 0.01, 2], 0x6a7b65], [[5, 0.01, 20], 0x455b67]]) {
      addMesh(group, new THREE.BoxGeometry(18, 0.05, 14), mat(color), pos);
    }
    addZone('CAVA · EXTRAÇÃO', [-14, 0.08, -1], 0xffc674);
    addZone('BRITAGEM E BENEFICIAMENTO', [4, 0.08, 0], 0x7fe0d1);
    addZone('SILOS E ESTOQUE', [20, 0.08, 2], 0x9fe5a9);
    addZone('EXPEDIÇÃO', [5, 0.08, 20], 0x9dbdff);
  }
  function buildPharmaBackdrop() {
    addMesh(group, new THREE.BoxGeometry(55, 0.08, 18), mat(0x263a4b), [3, 0.02, 0]);
    for (let i = 0; i < 7; i++) {
      const x = -13 + i * 6;
      box(group, [0.12, 0.06, 3], 0x9ec2d4, [x, 0.18, 0]);
      cylinder(group, 0.18, 0.18, 0.08, 0x79c6d6, [x, 0.42, 0], 16).rotation.z = Math.PI / 2;
    }
    addZone('FLUXO DO LOTE · PROCESSO DEMONSTRATIVO', [3, 0.04, -8], 0x9ee6e2);
    box(group, [55, 0.14, 0.35], 0xd2a851, [3, 0.42, 0]);
  }
  function addZone(text, pos, color) {
    const node = document.createElement('div');
    node.textContent = text;
    Object.assign(node.style, {
      padding: '6px 12px', borderRadius: '5px', color: '#eaf2f8',
      background: 'rgba(10,18,24,.75)', border: `1px solid #${color.toString(16).padStart(6, '0')}`,
      font: '700 10px Segoe UI, sans-serif', letterSpacing: '.12em', whiteSpace: 'nowrap',
    });
    const tag = new CSS2DObject(node);
    tag.position.set(pos[0], pos[1], pos[2]);
    group.add(tag);
  }

  if (profile?.id === 'energy') buildEnergyBackdrop();
  else if (profile?.id === 'mining') buildMiningBackdrop();
  else buildPharmaBackdrop();

  function buildDevice(device) {
    const root = new THREE.Group();
    root.position.set(device.pos[0], device.pos[1], device.pos[2]);
    group.add(root);
    const accent = device.family === 'solar' ? 0x4da7e8
      : device.family === 'hydro' ? 0x27b9db
      : device.family === 'mobility' || device.family === 'transport' ? 0xe6a43b
      : device.family === 'storage' ? 0x77c98c
      : device.family === 'cold-chain' ? 0x68b8e4 : 0x43c9b2;
    const parts = [];
    const wheels = [];
    const rotors = [];
    const dimensions = new THREE.Vector3(1.5, 1.3, 1.3);

    if (device.type === 'solar-array') {
      const frame = box(root, [1.9, 0.12, 1.25], 0x354551, [0, 0.48, 0]);
      frame.rotation.x = -0.18;
      const panel = box(root, [1.82, 0.08, 1.17], 0x1d5b83, [0, 0.62, 0]);
      panel.rotation.x = -0.18;
      for (let i = -1; i <= 1; i++) box(root, [0.018, 0.09, 1.12], 0x93d8ef, [i * 0.6, 0.67, 0]);
      dimensions.set(2, 1.2, 1.4);
    } else if (device.type === 'solar-inverter' || device.type === 'power-circuit') {
      box(root, [1.4, 1.3, 0.9], accent, [0, 0.68, 0]);
      box(root, [0.75, 0.55, 0.06], 0x132631, [0, 0.85, 0.48]);
      dimensions.set(1.5, 1.5, 1.1);
    } else if (device.type === 'hydro-turbine') {
      cylinder(root, 0.58, 0.58, 0.32, 0x9baeb8, [0, 0.8, 0], 28).rotation.z = Math.PI / 2;
      for (let i = 0; i < 6; i++) {
        const blade = box(root, [0.74, 0.08, 0.14], 0x35b9cf, [0, 0.8, 0]);
        blade.rotation.y = Math.PI / 3 * i;
        rotors.push(blade);
      }
      box(root, [1.8, 0.45, 1.2], 0x687983, [0, 0.2, 0]);
      dimensions.set(2, 1.9, 1.6);
    } else if (device.type === 'hydro-gate') {
      box(root, [2.4, 1.9, 0.28], 0x73818b, [0, 1, 0]);
      box(root, [1.15, 1.25, 0.34], 0x30a9bd, [0, 0.92, 0.2]);
      dimensions.set(2.5, 2.2, 1.3);
    } else if (device.type === 'house') {
      box(root, [1.6, 1.15, 1.5], 0xd6d2bd, [0, 0.68, 0]);
      const roof = addMesh(root, new THREE.ConeGeometry(1.2, 0.85, 4), mat(0x8f5545), [0, 1.66, 0], [0, Math.PI / 4, 0]);
      box(root, [0.38, 0.66, 0.08], 0x467c93, [0.3, 0.4, 0.77]);
      dimensions.set(2.5, 2.6, 2.3);
      parts.push(roof);
    } else if (device.type.startsWith('ev-charger')) {
      box(root, [0.75, 1.45, 0.5], accent, [0, 0.75, 0]);
      box(root, [0.48, 0.35, 0.06], 0x10232e, [0, 1, 0.28]);
      const cable = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.035, 8, 22, Math.PI), mat(0x202b34));
      cable.position.set(0.28, 0.55, 0.32);
      root.add(cable);
      dimensions.set(1.2, 1.8, 1);
    } else if (device.type === 'electric-car' || device.type === 'electric-truck' || device.type === 'haul-truck' || device.type === 'delivery-truck') {
      const truck = device.type !== 'electric-car';
      box(root, truck ? [2.5, 0.8, 1.2] : [1.7, 0.58, 0.95], accent, [0, truck ? 0.7 : 0.58, 0]);
      box(root, truck ? [0.85, 0.9, 1.08] : [0.72, 0.53, 0.85], truck ? 0x647987 : 0xb9d7e5, [truck ? -0.75 : -0.1, truck ? 1.2 : 0.98, 0]);
      const axleX = truck ? [-0.82, 0, 0.82] : [-0.52, 0.52];
      for (const x of axleX) for (const z of [-0.58, 0.58]) {
        const wheel = cylinder(root, 0.22, 0.22, 0.14, 0x182028, [x, 0.27, z], 18);
        wheel.rotation.x = Math.PI / 2;
        wheels.push(wheel);
      }
      dimensions.set(truck ? 3.1 : 2.3, 1.8, 1.8);
    } else if (device.type === 'excavator') {
      box(root, [2.2, 0.45, 1.15], 0x37424b, [0, 0.25, 0]);
      box(root, [1.35, 0.75, 1.05], 0xe6a33a, [0, 0.85, 0]);
      box(root, [0.7, 0.58, 0.72], 0x9ac4d3, [-0.23, 1.45, -0.06]);
      const boom = box(root, [1.5, 0.2, 0.22], 0xe6a33a, [1.1, 1.55, 0]);
      boom.rotation.z = -0.38;
      box(root, [0.58, 0.18, 0.45], 0x6c4a2d, [1.95, 0.65, 0]);
      dimensions.set(3.2, 2.6, 1.8);
    } else if (device.type === 'crusher' || device.type === 'processing-plant') {
      box(root, [2.2, device.type === 'crusher' ? 1.8 : 2.5, 1.7], device.type === 'crusher' ? 0xd9903e : 0x4e8d86, [0, device.type === 'crusher' ? 0.92 : 1.25, 0]);
      box(root, [1.25, 0.45, 0.12], 0x14252e, [0, 1.15, 0.88]);
      cylinder(root, 0.45, 0.45, 0.25, 0xa9bbc0, [0, 0.72, 0.92], 24).rotation.x = Math.PI / 2;
      dimensions.set(2.6, 3, 2.3);
    } else if (device.type === 'conveyor') {
      box(root, [5, 0.22, 1], 0x303b43, [0, 1.25, 0]);
      for (const x of [-1.8, -0.6, 0.6, 1.8]) {
        box(root, [0.16, 1.1, 0.16], 0x687982, [x, 0.62, 0]);
        const roller = cylinder(root, 0.18, 0.18, 1.05, 0x889ba4, [x, 1.28, 0], 18);
        roller.rotation.x = Math.PI / 2;
        rotors.push(roller);
      }
      dimensions.set(5.5, 2.2, 1.4);
    } else if (device.type === 'product-silo') {
      cylinder(root, 0.9, 0.9, 2.4, 0xa7b5b8, [0, 1.25, 0], 32);
      addMesh(root, new THREE.ConeGeometry(0.9, 0.6, 32), mat(0x687c84), [0, 2.75, 0]);
      dimensions.set(2, 3.5, 2);
    } else if (device.type === 'distribution-center' || device.type === 'distribution-terminal') {
      box(root, [2.8, 1.7, 2.1], device.type === 'distribution-terminal' ? 0x7890b4 : 0x708d79, [0, 0.88, 0]);
      box(root, [1.25, 0.85, 0.08], 0x152832, [0, 0.75, 1.08]);
      dimensions.set(3.1, 2.3, 2.4);
    } else if (device.type === 'cold-storage') {
      box(root, [3.7, 2.7, 2.5], 0x4d83a3, [0, 1.35, 0]);
      box(root, [0.12, 1.9, 1.25], 0xd2eef7, [0.95, 1.25, 1.28]);
      dimensions.set(4, 3.3, 2.8);
    } else if (device.type === 'cold-transport') {
      box(root, [2.6, 1, 1.35], 0x66badd, [0, 0.78, 0]);
      box(root, [0.8, 0.8, 1.22], 0xd5edf5, [-0.9, 1.1, 0]);
      for (const x of [-0.82, 0.75]) for (const z of [-0.68, 0.68]) {
        const wheel = cylinder(root, 0.22, 0.22, 0.14, 0x182028, [x, 0.27, z], 18);
        wheel.rotation.x = Math.PI / 2; wheels.push(wheel);
      }
      dimensions.set(3.5, 1.9, 1.9);
    } else {
      box(root, [2.2, 1.7, 1.7], accent, [0, 0.9, 0]);
      box(root, [1.1, 0.6, 0.08], 0x14252e, [0, 1, 0.88]);
    }

    const haloMaterial = new THREE.MeshBasicMaterial({ color: STATUS.online, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
    const radius = Math.max(dimensions.x, dimensions.z) * 0.54;
    const halo = new THREE.Mesh(new THREE.RingGeometry(radius, radius + 0.12, 48), haloMaterial);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.025;
    root.add(halo);
    const nameLabel = label(device.id, root, dimensions.y + 0.5);
    nameLabel.element.title = device.name;
    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(dimensions.x + 0.5, dimensions.y + 0.5, dimensions.z + 0.5),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    hit.userData.deviceId = device.id;
    root.add(hit);
    hitTargets.push(hit);
    entries.push({ device, root, halo, wheels, rotors, hit });
  }

  devices.forEach(buildDevice);
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const onClick = (event) => {
    const bounds = renderer.domElement.getBoundingClientRect();
    pointer.set((event.clientX - bounds.left) / bounds.width * 2 - 1, -((event.clientY - bounds.top) / bounds.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const target = raycaster.intersectObjects(hitTargets, false)[0]?.object;
    if (target) onPick?.(target.userData.deviceId);
  };
  renderer.domElement.addEventListener('click', onClick);
  const resizeObserver = new ResizeObserver(() => {
    if (!container.clientWidth || !container.clientHeight) return;
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
    labels.setSize(container.clientWidth, container.clientHeight);
  });
  resizeObserver.observe(container);

  function animate() {
    if (disposed) return;
    frame = requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    entries.forEach(({ device, root, halo, wheels, rotors }) => {
      const stateColor = STATUS[device.status] || STATUS.online;
      halo.material.color.setHex(stateColor);
      halo.material.opacity = selectedId === device.id ? 0.95 : device.status === 'online' ? 0.28 : 0.75 + Math.sin(t * 4) * 0.12;
      if (device.family === 'mobility' && Number.isFinite(device.positionX)) {
        root.position.x += (device.positionX - root.position.x) * Math.min(1, dt * 8);
        root.position.z += (device.positionZ - root.position.z) * Math.min(1, dt * 8);
      }
      const running = assetCanRun(device);
      wheels.forEach((wheel) => { wheel.rotation.z += running ? dt * 7 : 0; });
      rotors.forEach((rotor) => { rotor.rotation.y += running ? dt * 2.8 : 0; });
      root.position.y = device.family === 'mobility' && device.vehicleState === 'driving'
        ? Math.sin(t * 8 + device.pos[0]) * 0.015 : 0;
    });
    controls.update();
    renderer.render(scene, camera);
    labels.render(scene, camera);
  }
  animate();

  return {
    select(id) { selectedId = id; },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('click', onClick);
      controls.dispose();
      scene.traverse((object) => {
        if (object.geometry) object.geometry.dispose();
        if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
        else object.material?.dispose();
      });
      labels.domElement.remove();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
