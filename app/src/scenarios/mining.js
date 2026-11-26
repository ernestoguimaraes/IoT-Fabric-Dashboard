import { createProcessProfile, processAsset, processParamSchema, processSnapshot, assetCanRun } from './processShared.js';

const miningMetric = (key, label, unit, digits = 1, limit) => ({
  key, label, unit, digits, ...(limit ? { limit } : {}),
});

export const MINING_POSITIONS = {
  excavator: [-18, 0, -4],
  haulStarts: [[-14, 0, -17], [-14, 0, -7], [-14, 0, 3], [-14, 0, 13]],
  crushers: [[-1, 0, -10], [-1, 0, 0], [-1, 0, 10]],
  conveyor: [5, 0, 0], processor: [11, 0, 0],
  silos: Array.from({ length: 6 }, (_, i) => [16 + (i % 3) * 4, 0, -8 + Math.floor(i / 3) * 12]),
  deliveryTruck: [15, 0, 13], terminal: [7, 0, 16],
  centers: [[-4, 0, 20], [4, 0, 20], [12, 0, 20]],
};

export const MINING_HAUL_ROUTES = Object.fromEntries(
  MINING_POSITIONS.haulStarts.map((start, i) => [`MIN-HAU-${String(i + 1).padStart(3, '0')}`, {
    points: [[start[0], start[2]], [-7, start[2]], [0, start[2]]],
  }]),
);

export function miningRouteLength(points) {
  return points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0);
}

export function miningRoutePose(points, distance) {
  let remaining = Math.max(0, distance);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (remaining <= length || i === points.length - 1) {
      const t = length ? Math.min(1, remaining / length) : 0;
      return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t };
    }
    remaining -= length;
  }
  const [x, z] = points.at(-1);
  return { x, z };
}

export function miningDeliveryRoute(silo, center) {
  return { points: [[silo.pos[0], silo.pos[2]], [center.pos[0], center.pos[2]]] };
}

const metrics = [
  miningMetric('throughputTph', 'Vazão', 't/h', 1),
  miningMetric('inventoryT', 'Estoque', 't', 1),
  miningMetric('vib', 'Vibração', 'mm/s', 1, 'vibLimit'),
];
const device = (id, name, type, family, pos, readings = {}, params = {}) => {
  const defaults = { mode: 'auto', speed: 100, targetTemp: 35, tempLimit: 80, vibLimit: 4, ...params };
  const result = processAsset({
    id, name, type, family, pos, temp: readings.temp ?? 35, vib: readings.vib ?? 0.5,
    usage: 0, params: defaults, metrics: type === 'product-silo'
      ? [miningMetric('inventoryT', 'Estoque', 't', 1), miningMetric('temp', 'Temperatura', '°C', 1, 'tempLimit'), miningMetric('throughputTph', 'Vazão', 't/h', 1)]
      : metrics,
    ...readings,
  });
  result.defaults = { ...defaults };
  result.params = { ...defaults };
  return result;
};

export function createMiningAssets() {
  const list = [
    device('MIN-EXC-001', 'Escavadeira da cava', 'excavator', 'extraction', MINING_POSITIONS.excavator, { inventoryT: 12, capacityT: 80, extractedT: 31, throughputTph: 0 }),
  ];
  for (let i = 0; i < 4; i++) {
    const pos = MINING_POSITIONS.haulStarts[i];
    list.push(device(`MIN-HAU-${String(i + 1).padStart(3, '0')}`, `Caminhão de mina ${i + 1}`, 'haul-truck', 'transport', pos, {
      payloadT: 0, capacityT: 8, positionX: pos[0], positionZ: pos[2], speedKmh: 0,
      vehicleState: 'loading', routeDistance: 0, targetCrusher: `MIN-BRI-${String((i % 3) + 1).padStart(3, '0')}`,
    }));
  }
  for (let i = 0; i < 3; i++) {
    const pos = MINING_POSITIONS.crushers[i];
    list.push(device(`MIN-BRI-${String(i + 1).padStart(3, '0')}`, `Britador ${i + 1}`, 'crusher', 'processing', pos, {
      inventoryT: i === 0 ? 6 : 0, capacityT: 24, throughputTph: 0,
      vib: i === 1 ? 5.2 : 0.7,
    }, { vibLimit: i === 1 ? 4 : 4 }));
  }
  list.push(device('MIN-CNV-001', 'Correia transportadora', 'conveyor', 'processing', MINING_POSITIONS.conveyor, {
    inventoryT: 3, capacityT: 30, throughputTph: 0,
  }));
  list.push(device('MIN-PRC-001', 'Usina de beneficiamento', 'processing-plant', 'processing', MINING_POSITIONS.processor, {
    inventoryT: 2, capacityT: 24, tailingsT: 0, throughputTph: 0,
  }));
  for (let i = 0; i < 6; i++) {
    const pos = MINING_POSITIONS.silos[i];
    list.push(device(`MIN-SIL-${String(i + 1).padStart(3, '0')}`, `Silo de produto ${i + 1}`, 'product-silo', 'storage', pos, {
      inventoryT: i === 0 ? 8 : 0, capacityT: 50, throughputTph: 0,
      temp: i === 4 ? 88 : 35,
    }, { tempLimit: i === 4 ? 80 : 90 }));
  }
  list.push(device('MIN-TRK-001', 'Caminhão de entrega', 'delivery-truck', 'transport', MINING_POSITIONS.deliveryTruck, {
    payloadT: 0, capacityT: 12, positionX: MINING_POSITIONS.deliveryTruck[0],
    positionZ: MINING_POSITIONS.deliveryTruck[2], speedKmh: 0,
    vehicleState: 'loading', routeDistance: 0, targetCenter: 0, targetSilo: 0,
  }));
  list.push(device('MIN-TER-001', 'Terminal de expedição', 'distribution-terminal', 'distribution', MINING_POSITIONS.terminal, {
    deliveredT: 0, throughputTph: 0,
  }));
  for (let i = 0; i < 3; i++) {
    list.push(device(`MIN-DIS-${String(i + 1).padStart(3, '0')}`, `Centro de distribuição ${i + 1}`, 'distribution-center', 'distribution', MINING_POSITIONS.centers[i], {
      deliveredT: 0, capacityT: 1000, throughputTph: 0, temp: i === 1 ? 85 : 35,
    }, { tempLimit: i === 1 ? 80 : 90 }));
  }
  return list;
}

function enabled(device) {
  return assetCanRun(device);
}

export function createMiningSimulation(devices) {
  const byId = Object.fromEntries(devices.map((d) => [d.id, d]));
  let elapsed = 0;
  let crusherTurn = 0, siloTurn = 0, centerTurn = 0;
  function transfer(from, to, amount) {
    if (!enabled(from) || !enabled(to) || !Number.isFinite(from.inventoryT) || !Number.isFinite(to.inventoryT)) return 0;
    const moved = Math.min(amount, from.inventoryT, to.capacityT - to.inventoryT);
    if (moved <= 0) return 0;
    from.inventoryT -= moved;
    to.inventoryT += moved;
    from.throughputTph = Math.max(from.throughputTph, moved * 3600);
    to.throughputTph = Math.max(to.throughputTph, moved * 3600);
    return moved;
  }
  function stepOnce(dt) {
    elapsed += dt;
    const excavator = byId['MIN-EXC-001'];
    if (enabled(excavator) && excavator.inventoryT < excavator.capacityT) {
      const amount = Math.min(0.35 * dt * excavator.params.speed / 100, excavator.capacityT - excavator.inventoryT);
      excavator.inventoryT += amount;
      excavator.extractedT += amount;
      excavator.throughputTph = amount * 3600;
    }
    devices.forEach((d) => { d.throughputTph = 0; });

    for (const truck of devices.filter((d) => d.type === 'haul-truck')) {
      if (!enabled(truck)) {
        if (truck.vehicleState !== 'stopped') truck.resumeState = truck.vehicleState;
        truck.vehicleState = 'stopped';
        truck.speedKmh = 0;
        continue;
      }
      if (truck.vehicleState === 'stopped') {
        truck.vehicleState = truck.resumeState || (truck.payloadT > 0 ? 'hauling' : 'loading');
        truck.resumeState = '';
      }
      const crusher = byId[truck.targetCrusher];
      if (truck.vehicleState === 'loading' && enabled(excavator) && enabled(crusher) && truck.payloadT < truck.capacityT) {
        const amount = Math.min(1.8 * dt, excavator.inventoryT, truck.capacityT - truck.payloadT);
        excavator.inventoryT -= amount;
        truck.payloadT += amount;
        if (truck.payloadT >= truck.capacityT * 0.75) {
          truck.vehicleState = 'hauling';
          truck.routeDistance = 0;
        }
      }
      if (truck.vehicleState === 'hauling') {
        truck.routeDistance += Math.min(2.2 * dt, 0.625);
        const target = crusher.pos;
        const start = MINING_POSITIONS.haulStarts[Number(truck.id.slice(-3)) - 1];
        const route = [[start[0], start[2]], [target[0], start[2]], [target[0], target[2]]];
        const pose = miningRoutePose(route, truck.routeDistance);
        truck.positionX = pose.x; truck.positionZ = pose.z;
        if (truck.routeDistance >= miningRouteLength(route)) truck.vehicleState = 'unloading';
      } else if (truck.vehicleState === 'unloading' && enabled(crusher)) {
        const moved = Math.min(truck.payloadT, crusher.capacityT - crusher.inventoryT, 2 * dt);
        crusher.inventoryT += moved;
        truck.payloadT -= moved;
        crusher.throughputTph = moved * 3600;
        if (truck.payloadT < 1e-8) {
          truck.payloadT = 0;
          truck.vehicleState = 'returning';
          truck.routeDistance = 0;
        }
      } else if (truck.vehicleState === 'returning') {
        const start = MINING_POSITIONS.haulStarts[Number(truck.id.slice(-3)) - 1];
        const route = [[crusher.pos[0], crusher.pos[2]], [start[0], crusher.pos[2]], [start[0], start[2]]];
        truck.routeDistance += Math.min(2.2 * dt, 0.625);
        const pose = miningRoutePose(route, truck.routeDistance);
        truck.positionX = pose.x; truck.positionZ = pose.z;
        if (truck.routeDistance >= miningRouteLength(route)) {
          truck.vehicleState = 'loading';
          truck.routeDistance = 0;
        }
      }
      truck.speedKmh = ['hauling', 'returning'].includes(truck.vehicleState) ? 18 : 0;
      truck.pos = [truck.positionX, 0, truck.positionZ];
    }

    const belt = byId['MIN-CNV-001'];
    const plant = byId['MIN-PRC-001'];
    for (const crusher of devices.filter((d) => d.type === 'crusher')) {
      if (enabled(crusher) && enabled(belt)) transfer(crusher, belt, 1.1 * dt * crusher.params.speed / 100);
      crusher.usage = crusher.throughputTph ? 75 : 0;
    }
    if (enabled(belt) && enabled(plant)) transfer(belt, plant, 3 * dt * belt.params.speed / 100);
    if (enabled(plant)) {
      const availableSilos = devices.filter((d) => d.type === 'product-silo' && enabled(d) && d.inventoryT < d.capacityT);
      if (availableSilos.length) {
        const silo = availableSilos[siloTurn++ % availableSilos.length];
        const amount = Math.min(2.4 * dt * plant.params.speed / 100, plant.inventoryT, silo.capacityT - silo.inventoryT);
        plant.inventoryT -= amount;
        silo.inventoryT += amount * 0.9;
        plant.tailingsT += amount * 0.1;
        plant.throughputTph = amount * 3600;
        silo.throughputTph = amount * 0.9 * 3600;
      }
    }

    const delivery = byId['MIN-TRK-001'];
    const centers = devices.filter((d) => d.type === 'distribution-center');
    const terminal = byId['MIN-TER-001'];
    let activeCenter = centers[delivery.targetCenter % centers.length];
    if (enabled(delivery)) {
      if (delivery.vehicleState === 'stopped') {
        delivery.vehicleState = delivery.resumeState || (delivery.payloadT > 0 ? 'delivering' : 'loading');
        delivery.resumeState = '';
      }
      if (delivery.vehicleState === 'unloading' && !enabled(activeCenter)) {
        const availableIndex = centers.findIndex((center) => enabled(center));
        if (availableIndex >= 0) {
          delivery.targetCenter = availableIndex;
          activeCenter = centers[availableIndex];
          delivery.vehicleState = 'delivering';
          delivery.fromX = delivery.positionX;
          delivery.fromZ = delivery.positionZ;
          delivery.routeDistance = 0;
        }
      }
      if (delivery.vehicleState === 'loading') {
        const silos = devices.filter((d) => d.type === 'product-silo' && enabled(d) && d.inventoryT > 0.01);
        if (silos.length) {
          const silo = silos[delivery.targetSilo++ % silos.length];
          const amount = Math.min(2 * dt, silo.inventoryT, delivery.capacityT - delivery.payloadT);
          silo.inventoryT -= amount;
          delivery.payloadT += amount;
          if (delivery.payloadT >= delivery.capacityT * 0.75 || silo.inventoryT < 0.01) {
            delivery.vehicleState = 'delivering';
            delivery.routeDistance = 0;
            delivery.fromX = silo.pos[0]; delivery.fromZ = silo.pos[2];
          }
        }
      } else if (delivery.vehicleState === 'delivering') {
        const route = [[delivery.fromX, delivery.fromZ], [activeCenter.pos[0], activeCenter.pos[2]]];
        delivery.routeDistance += Math.min(2.2 * dt, 0.625);
        const pose = miningRoutePose(route, delivery.routeDistance);
        delivery.positionX = pose.x; delivery.positionZ = pose.z;
        delivery.pos = [pose.x, 0, pose.z];
        if (delivery.routeDistance >= miningRouteLength(route)) delivery.vehicleState = 'unloading';
      } else if (delivery.vehicleState === 'unloading' && enabled(activeCenter) && enabled(terminal)) {
        const amount = Math.min(delivery.payloadT, 2.5 * dt);
        delivery.payloadT -= amount;
        activeCenter.deliveredT += amount;
        activeCenter.throughputTph = amount * 3600;
        byId['MIN-TER-001'].deliveredT += amount;
        byId['MIN-TER-001'].throughputTph = amount * 3600;
        if (delivery.payloadT < 1e-8) {
          delivery.payloadT = 0;
          centerTurn = (centerTurn + 1) % centers.length;
          delivery.targetCenter = centerTurn;
          delivery.vehicleState = 'returning';
          delivery.routeDistance = 0;
        }
      } else if (delivery.vehicleState === 'returning') {
        const route = [[delivery.positionX, delivery.positionZ], [MINING_POSITIONS.deliveryTruck[0], MINING_POSITIONS.deliveryTruck[2]]];
        delivery.routeDistance += Math.min(2.2 * dt, 0.625);
        const pose = miningRoutePose(route, delivery.routeDistance);
        delivery.positionX = pose.x; delivery.positionZ = pose.z;
        if (delivery.routeDistance >= miningRouteLength(route)) delivery.vehicleState = 'loading';
      }
    } else {
      if (delivery.vehicleState !== 'stopped') delivery.resumeState = delivery.vehicleState;
      delivery.vehicleState = 'stopped';
    }
    for (const d of devices) {
      d.isRunning = enabled(d);
      d.usage = d.isRunning ? Math.min(100, d.throughputTph / 36) : 0;
    }
  }
  return {
    step(seconds = 1) {
      if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Intervalo inválido.');
      const count = Math.max(1, Math.ceil(seconds / 0.25));
      const dt = seconds / count;
      for (let i = 0; i < count; i++) stepOnce(dt);
      return processSnapshot(devices);
    },
    snapshot() { return processSnapshot(devices); },
    get elapsed() { return elapsed; },
  };
}

const miningKb = {
  excavator: { how: 'A escavadeira alimenta o estoque inicial da cava.', causes: ['baixa disponibilidade', 'cava sem material'], maint: ['inspecionar caçamba', 'verificar a frente de lavra'] },
  'haul-truck': { how: 'Os caminhões de mina transportam minério da cava para britadores designados.', causes: ['carga elevada', 'rota interrompida'], maint: ['inspecionar pneus', 'verificar rota e carga'] },
  crusher: { how: 'Britadores reduzem o tamanho do minério e alimentam a correia compartilhada.', causes: ['vibração elevada', 'sobrecarga'], maint: ['inspecionar mancais', 'verificar alimentação'] },
  conveyor: { how: 'A correia compartilha o fluxo entre os britadores e a usina.', causes: ['falta de material', 'correia parada'], maint: ['inspecionar alinhamento', 'verificar roletes'] },
  'processing-plant': { how: 'A usina separa o fluxo em 90% de produto e 10% de rejeitos.', causes: ['alimentação insuficiente', 'usina indisponível'], maint: ['inspecionar peneiras', 'verificar balanço de massa'] },
  'product-silo': { how: 'Os silos armazenam produto até a retirada pelo caminhão de entrega.', causes: ['temperatura elevada', 'capacidade próxima do limite'], maint: ['verificar temperatura', 'acompanhar nível de estoque'] },
  'delivery-truck': { how: 'O caminhão alterna silos e centros de distribuição; a entrega é contabilizada somente após descarga.', causes: ['destino indisponível', 'carga parcial'], maint: ['verificar rota', 'confirmar disponibilidade do centro'] },
  'distribution-terminal': { how: 'O terminal agrega as entregas dos centros sem duplicar a massa.', causes: ['entrega interrompida'], maint: ['reconciliar totais dos centros'] },
  'distribution-center': { how: 'Cada centro registra a massa recebida quando o caminhão descarrega.', causes: ['temperatura elevada', 'centro indisponível'], maint: ['verificar recebimento', 'acompanhar temperatura'] },
};
const commands = [
  { id: 'PAUSE', label: '⏸️ Pausar etapa' }, { id: 'RESUME', label: '▶️ Retomar etapa' },
  { id: 'SPEED_UP', label: '⚡ Aumentar velocidade' }, { id: 'SLOW_DOWN', label: '🐢 Reduzir velocidade' },
  { id: 'EMERGENCY_STOP', label: '🛑 Parada de emergência', confirm: true },
];

export const miningProfile = createProcessProfile({
  id: 'mining', title: 'Smart Mining', plant: 'Mina demonstrativa · Extração, beneficiamento e distribuição',
  operator: { login: 'm.santos', name: 'Marina Santos', avatar: 'MS', meta: 'Operação de mina · demonstração' },
  assets: createMiningAssets, simulation: createMiningSimulation, kb: miningKb,
  schema: (defaults) => processParamSchema(defaults),
  commandsFor: () => commands,
  contextAll: 'mina inteira', summaryChip: 'Resumo da mina',
  labels: { kpiTitle: 'Indicadores da mina' },
  assistant: { intro: 'Olá! Sou o assistente da Smart Mining. Posso explicar extração, transporte, britagem, beneficiamento, rejeitos e entregas. Os valores são didáticos.' },
  kpiRows(s) {
    const read = (id, key) => Number.isFinite(s.byId[id]?.[key]) ? `${s.byId[id][key].toFixed(1)} t` : '—';
    return [
      { label: 'Massa extraída', value: read('MIN-EXC-001', 'extractedT') },
      { label: 'Rejeitos', value: read('MIN-PRC-001', 'tailingsT') },
      { label: 'Entregue', value: read('MIN-TER-001', 'deliveredT') },
      { label: 'Comandos enviados', value: String(s.kpis.commands) },
      { label: 'Ajustes de parâmetros', value: String(s.kpis.paramChanges) },
    ];
  },
});

export { miningKb };
