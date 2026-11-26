import { createProcessProfile, processAsset, processParamSchema, processSnapshot, assetCanRun } from './processShared.js';

export const PHARMA_STAGES = [
  ['PHA-REC-001', 'Recebimento de insumos', 'receiving', [-18, 0, 0], false],
  ['PHA-PRO-001', 'Produção', 'production', [-12, 0, 0], false],
  ['PHA-QUA-001', 'Controle de qualidade', 'quality', [-6, 0, 0], false],
  ['PHA-EMB-001', 'Embalagem', 'packaging', [0, 0, 0], false],
  ['PHA-ARM-001', 'Armazém refrigerado', 'cold-storage', [6, 0, 0], true],
  ['PHA-TRA-001', 'Transporte refrigerado', 'cold-transport', [12, 0, 0], true],
  ['PHA-DIS-001', 'Distribuição refrigerada', 'distribution', [18, 0, 0], true],
  ['PHA-CON-001', 'Farmácia / consumidor refrigerado', 'consumer', [24, 0, 0], true],
];

const pharmaMetrics = [
  { key: 'inventoryUnits', label: 'Unidades em processo', unit: 'unidades', digits: 0 },
  { key: 'temp', label: 'Temperatura', unit: '°C', digits: 1, limit: 'tempLimit', minLimit: 'tempMin' },
  { key: 'throughputUnitsPerHour', label: 'Vazão', unit: 'unid/h', digits: 0 },
];

export function createPharmaAssets() {
  return PHARMA_STAGES.map(([id, name, type, pos, cold]) => {
    const temp = cold ? 5 : 22;
    const defaults = {
      mode: 'auto', speed: 100, targetTemp: temp, tempLimit: cold ? 8 : 35,
      vibLimit: 4, tempMin: cold ? 2 : 0, tempMax: cold ? 8 : 35,
    };
    const device = processAsset({
      id, name, type, family: cold ? 'cold-chain' : 'production',
      pos, temp, vib: 0.2, usage: 0,
      params: defaults, metrics: pharmaMetrics,
      inventoryUnits: 0, capacityUnits: type === 'cold-transport' ? 100 : 300,
      throughputUnitsPerHour: 0, lots: [], batchId: '', batchStatus: '',
      blockedUnits: 0, quarantinedUnits: 0, processedBatches: 0,
      deliveredUnits: 0, receivedUnits: 0, cold,
    });
    device.defaults = { ...defaults };
    device.params = { ...defaults };
    return device;
  });
}

function isColdSafe(device) {
  return !device.cold || (device.temp >= 2 && device.temp <= 8);
}

export function createPharmaSimulation(devices) {
  if (devices.length !== PHARMA_STAGES.length
    || devices.some((device, index) => device.id !== PHARMA_STAGES[index][0])) {
    throw new Error('Catálogo Pharma incompleto ou fora da ordem esperada.');
  }
  const stages = devices;
  let elapsed = 0;
  let receivedUnits = 0;
  let deliveredUnits = 0;
  let lotSequence = 0;
  let receivingRemainder = 0;

  function moveLots() {
    for (let i = stages.length - 1; i >= 0; i--) {
      const current = stages[i];
      if (!assetCanRun(current) || !isColdSafe(current)) continue;
      if (i === stages.length - 1) {
        const lot = current.lots.find((item) => !item.blocked);
        if (lot && elapsed - lot.consumerAt >= 3) {
          current.lots.splice(current.lots.indexOf(lot), 1);
          current.inventoryUnits -= lot.units;
          current.lotId = current.lots.at(-1)?.id || '';
          current.deliveredUnits += lot.units;
          current.processedBatches++;
          current.batchStatus = 'delivered';
          deliveredUnits += lot.units;
        }
        continue;
      }
      const next = stages[i + 1];
      if (!assetCanRun(next) || !isColdSafe(next)
        || next.inventoryUnits + 100 > next.capacityUnits) continue;
      const lot = current.lots.find((item) => !item.blocked);
      if (!lot) continue;
      if (current.type === 'quality' && lot.sequence % 5 === 0) {
        current.lots.splice(current.lots.indexOf(lot), 1);
        current.inventoryUnits -= lot.units;
        current.quarantinedUnits += lot.units;
        current.blockedUnits += lot.units;
        current.processedBatches++;
        current.batchStatus = 'quarantined';
        continue;
      }
      if (next.cold && !isColdSafe(next)) {
        current.lots.splice(current.lots.indexOf(lot), 1);
        current.inventoryUnits -= lot.units;
        current.lotId = current.lots.at(-1)?.id || '';
        next.quarantinedUnits += lot.units;
        next.blockedUnits += lot.units;
        next.batchId = lot.id;
        next.batchStatus = 'quarantined';
        continue;
      }
      current.lots.splice(current.lots.indexOf(lot), 1);
      current.inventoryUnits -= lot.units;
      current.lotId = current.lots.at(-1)?.id || '';
      current.processedBatches++;
      current.batchStatus = 'processed';
      next.lots.push(lot);
      next.inventoryUnits += lot.units;
      next.lotId = lot.id;
      next.batchId = lot.id;
      next.batchStatus = 'in process';
      if (next.type === 'consumer') lot.consumerAt = elapsed;
    }
  }

  function stepOnce(dt) {
    elapsed += dt;
    stages.forEach((stage) => {
      stage.throughputUnitsPerHour = 0;
      if (stage.params.mode === 'off') {
        stage.temp += (22 - stage.temp) * (1 - Math.exp(-dt / 15));
      } else if (stage.params.mode === 'paused') {
        stage.temp += (stage.params.targetTemp - stage.temp) * (1 - Math.exp(-dt / 3));
      } else {
        stage.temp += (stage.params.targetTemp - stage.temp) * (1 - Math.exp(-dt / 3));
      }
      if (stage.cold && !isColdSafe(stage) && stage.lots.length) {
        const exposedUnits = stage.lots.reduce((sum, lot) => sum + lot.units, 0);
        stage.quarantinedUnits += exposedUnits;
        stage.blockedUnits += exposedUnits;
        stage.inventoryUnits = 0;
        stage.lots = [];
        stage.batchStatus = 'quarantined';
      }
    });
    const receiving = stages[0];
    if (assetCanRun(receiving) && receiving.inventoryUnits < receiving.capacityUnits) {
      receivingRemainder += dt * receiving.params.speed / 100;
      while (receivingRemainder >= 12 && receiving.inventoryUnits + 100 <= receiving.capacityUnits) {
        receivingRemainder -= 12;
        lotSequence++;
        const lot = { id: `LOT-${String(lotSequence).padStart(5, '0')}`, sequence: lotSequence, units: 100, blocked: false };
        receiving.lots.push(lot);
        receiving.inventoryUnits += lot.units;
        receiving.lotId = lot.id;
        receiving.batchId = lot.id;
        receiving.batchStatus = 'received';
        receiving.receivedUnits += lot.units;
        receivedUnits += lot.units;
      }
    }
    moveLots();
    stages.forEach((stage) => {
      if (assetCanRun(stage) && stage.lots.length) stage.throughputUnitsPerHour = 100 * 3600 / 8;
      stage.usage = stage.capacityUnits ? stage.inventoryUnits / stage.capacityUnits * 100 : 0;
    });
  }

  return {
    step(seconds = 1) {
      if (!Number.isFinite(seconds) || seconds < 0 || seconds > 3600) throw new RangeError('Intervalo inválido.');
      const count = Math.max(1, Math.ceil(seconds));
      const dt = seconds / count;
      for (let i = 0; i < count; i++) stepOnce(dt);
      return processSnapshot(stages);
    },
    snapshot() { return processSnapshot(stages); },
    get receivedUnits() { return receivedUnits; },
    get deliveredUnits() { return deliveredUnits; },
    get quarantinedUnits() { return stages.reduce((sum, stage) => sum + stage.blockedUnits, 0); },
    get inProcessUnits() { return stages.reduce((sum, stage) => sum + stage.inventoryUnits, 0); },
    get elapsed() { return elapsed; },
  };
}

const pharmaKb = Object.fromEntries(PHARMA_STAGES.map(([, name, type]) => [type, {
  how: `${name} é uma etapa demonstrativa de um fluxo farmacêutico. Lotes ilustrativos de 100 unidades avançam somente quando a etapa seguinte está disponível.`,
  causes: type === 'quality' ? ['bloqueio demonstrativo a cada quinto lote', 'etapa seguinte indisponível'] : ['etapa pausada ou desligada', 'capacidade de armazenamento atingida'],
  maint: ['verificar a etapa anterior e a seguinte', 'confirmar capacidade e estado da linha'],
}]));
pharmaKb.quality.causes.push('Lotes bloqueados não são liberados para as etapas seguintes.');
pharmaKb['cold-storage'].causes.push('temperatura fora de 2 a 8 °C');
pharmaKb['cold-transport'].causes.push('excursão térmica em transporte');

const commands = [
  { id: 'PAUSE', label: '⏸️ Pausar etapa' }, { id: 'RESUME', label: '▶️ Retomar etapa' },
  { id: 'SPEED_UP', label: '⚡ Aumentar velocidade' }, { id: 'SLOW_DOWN', label: '🐢 Reduzir velocidade' },
  { id: 'EMERGENCY_STOP', label: '🛑 Parada de emergência', confirm: true },
];

export const pharmaProfile = createProcessProfile({
  id: 'pharma', title: 'Smart Pharma', plant: 'Cadeia farmacêutica demonstrativa · Lotes e cadeia fria',
  operator: { login: 'r.martins', name: 'Rafael Martins', avatar: 'RM', meta: 'Qualidade e operação · demonstração' },
  assets: createPharmaAssets, simulation: createPharmaSimulation, kb: pharmaKb,
  schema: (defaults) => processParamSchema(defaults, {
    tempMin: { label: 'Temperatura mínima', unit: '°C', min: 0, max: 25, step: 0.5 },
    tempMax: { label: 'Temperatura máxima', unit: '°C', min: 0, max: 40, step: 0.5 },
  }),
  commandsFor: () => commands,
  contextAll: 'cadeia inteira', summaryChip: 'Resumo da cadeia',
  labels: { kpiTitle: 'Indicadores da cadeia' },
  assistant: {
    intro: 'Olá! Sou o assistente da Smart Pharma. Os lotes e bloqueios são fictícios e não representam liberação, validação ou histórico regulatório de medicamentos reais.',
    empty: 'Posso explicar as etapas e o fluxo demonstrativo de lotes. Selecione uma etapa ou cite seu identificador.',
    summary(context) {
      const incomplete = context.machines.some((machine) => machine.telemetry?.inventoryUnits === undefined);
      return incomplete ? 'Métricas incompletas — os valores não recebidos não foram substituídos.' : 'Resumo demonstrativo da cadeia farmacêutica.';
    },
  },
  kpiRows(s) {
    const sum = (key) => {
      const known = s.machines.filter((stage) => Number.isFinite(stage[key]));
      return known.length === s.machines.length ? String(known.reduce((total, stage) => total + stage[key], 0)) : '—';
    };
    const currentLot = s.machines.find((stage) => stage.batchId)?.batchId || '—';
    return [
      { label: 'Lotes em atendimento', value: currentLot },
      { label: 'Unidades em processo', value: sum('inventoryUnits') },
      { label: 'Unidades bloqueadas', value: sum('quarantinedUnits'), color: sum('quarantinedUnits') !== '0' ? 'var(--yellow)' : '' },
      { label: 'Unidades entregues', value: sum('deliveredUnits') },
      { label: 'Unidades recebidas', value: sum('receivedUnits') },
      { label: 'Comandos enviados', value: String(s.kpis.commands) },
      { label: 'Ajustes de parâmetros', value: String(s.kpis.paramChanges) },
    ];
  },
});

export { pharmaKb };

export function pharmaParamSchema(type) {
  const asset = createPharmaAssets().find((device) => device.type === type);
  return pharmaProfile.paramSchema(type, asset?.defaults);
}
