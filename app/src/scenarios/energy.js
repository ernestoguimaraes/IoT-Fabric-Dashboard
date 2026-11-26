import { createProcessProfile, processAsset, processParamSchema, processSnapshot, assetCanRun } from './processShared.js';

const metric = (key, label, unit, digits = 1, limit, invert = false) => ({
  key, label, unit, digits, ...(limit ? { limit } : {}), ...(invert ? { invert: true } : {}),
});

const commonMetrics = [
  metric('temp', 'Temperatura', '°C', 1, 'tempLimit'),
  metric('vib', 'Vibração', 'mm/s', 2, 'vibLimit'),
  metric('usage', 'Utilização', '%', 0),
];

const energyMetricSets = {
  'solar-array': [metric('powerKw', 'Geração solar', 'kW', 2), metric('dirtPct', 'Sujidade do painel', '%', 1, 'dirtLimit'), metric('temp', 'Temperatura', '°C', 1, 'tempLimit')],
  'solar-inverter': [metric('powerKw', 'Potência AC', 'kW', 2), metric('powerFactor', 'Fator de potência', '', 2, 'powerFactorMin', true), metric('temp', 'Temperatura', '°C', 1, 'tempLimit')],
  'hydro-turbine': [metric('powerKw', 'Geração hídrica', 'kW', 2), metric('flowM3s', 'Vazão na turbina', 'm³/s', 2), metric('vib', 'Vibração', 'mm/s', 2, 'vibLimit')],
  'hydro-gate': [metric('levelM', 'Nível do reservatório', 'm', 2), metric('spillM3s', 'Vazão do vertedouro', 'm³/s', 2), metric('temp', 'Temperatura do motor', '°C', 1, 'tempLimit')],
  'ev-charger-car': [metric('currentA', 'Corrente de carga', 'A', 1, 'currentLimit'), metric('queue', 'Fila de veículos', 'veículos', 0, 'queueLimit'), metric('temp', 'Temperatura do conector', '°C', 1, 'tempLimit')],
  'ev-charger-truck': [metric('currentA', 'Corrente de carga', 'A', 1, 'currentLimit'), metric('queue', 'Fila de veículos', 'veículos', 0, 'queueLimit'), metric('temp', 'Temperatura do conector', '°C', 1, 'tempLimit')],
  house: [metric('servedKw', 'Consumo atendido', 'kW', 2), metric('supplyPct', 'Atendimento', '%', 0, 'supplyMin', true), metric('energyKwh', 'Energia consumida', 'kWh', 3)],
  'electric-car': [metric('batteryPct', 'Bateria', '%', 1, 'batteryMin', true), metric('speedKmh', 'Velocidade', 'km/h', 1), metric('chargeKw', 'Potência de recarga', 'kW', 1)],
  'electric-truck': [metric('batteryPct', 'Bateria', '%', 1, 'batteryMin', true), metric('speedKmh', 'Velocidade', 'km/h', 1), metric('chargeKw', 'Potência de recarga', 'kW', 1)],
  'power-circuit': [metric('powerKw', 'Potência transportada', 'kW', 1), metric('loadPct', 'Carregamento', '%', 0, 'loadLimit'), metric('voltageV', 'Tensão', 'V', 0)],
};

const solarPos = Array.from({ length: 10 }, (_, i) => [-29 + (i % 5) * 3.2, 0, -11 + Math.floor(i / 5) * 3.2]);
const housesPos = Array.from({ length: 10 }, (_, i) => [7 + (i % 5) * 3.4, 0, 4 + Math.floor(i / 5) * 4]);
const chargerPos = [[8, 0, -5], [12, 0, -5], [16, 0, -5], [11, 0, 0], [16, 0, 0]];
const circuitPos = [[0, 0, -1], [1, 0, -10], [10, 0, 2]];
const carIds = ['VEH-CAR-001', 'VEH-CAR-002', 'VEH-CAR-003', 'VEH-CAR-004'];
const truckIds = ['VEH-TRK-001', 'VEH-TRK-002'];

const modes = { mode: 'auto', speed: 100 };
function make(type, id, name, family, pos, readings = {}, params = {}) {
  const defaults = {
    ...modes, targetTemp: readings.temp ?? 25, tempLimit: readings.tempLimit ?? 80,
    vibLimit: readings.vibLimit ?? 3, ...params,
  };
  const device = processAsset({
    id, name, type, family, pos, temp: readings.temp ?? 25,
    vib: readings.vib ?? 0.2, usage: readings.usage ?? 50,
    params: defaults, metrics: energyMetricSets[type] || commonMetrics,
    ...readings,
  });
  device.defaults = { ...defaults };
  device.params = { ...defaults };
  return device;
}

export function createEnergyAssets() {
  const devices = [];
  for (let i = 0; i < 10; i++) {
    const n = i + 1;
    devices.push(make('solar-array', `SOL-ARR-${String(n).padStart(3, '0')}`, `Painel Solar ${n}`, 'solar', solarPos[i], {
      dirtPct: n === 3 ? 38 : 10 + (n % 4) * 3, ratedKw: 0.55, temp: n === 3 ? 58 : 42,
      usage: 75, powerKw: 0, tempLimit: 65,
    }, { dirtLimit: 35 }));
  }
  for (let i = 0; i < 2; i++) {
    const n = i + 1;
    devices.push(make('solar-inverter', `SOL-INV-${String(n).padStart(3, '0')}`, `Inversor Central ${n}`, 'solar', [-24 + i * 7, 0, -5], {
      powerFactor: i === 1 ? 0.82 : 0.97, ratedKw: 3, powerKw: 0, temp: 41 + i * 11, tempLimit: 60,
    }, { powerFactorMin: 0.9 }));
  }
  for (let i = 0; i < 3; i++) {
    const n = i + 1;
    devices.push(make('hydro-turbine', `HID-TUR-${String(n).padStart(3, '0')}`, `Turbina ${n}`, 'hydro', [-1 + i * 3, 0, -17], {
      flowM3s: 0, powerKw: 0, vib: i === 1 ? 1.6 : 0.6, temp: 48 + i * 2, ratedKw: 45, tempLimit: 75,
    }, { vibLimit: 1.2, flowSetpoint: 0.35, ...(i === 2 ? { mode: 'off', speed: 0 } : {}) }));
  }
  devices.push(make('hydro-gate', 'HID-COM-001', 'Comporta do Vertedouro', 'hydro', [9, 0, -17], {
    levelM: 4, spillM3s: 0, inflowM3s: 0.08, temp: 36, tempLimit: 60,
  }, { gatePct: 20 }));
  for (let i = 0; i < 3; i++) {
    devices.push(make('ev-charger-car', `EVC-CAR-${String(i + 1).padStart(3, '0')}`, `Posto para carros ${i + 1}`, 'charging', chargerPos[i], {
      ratedKw: 7.4, currentA: i === 2 ? 110 : 28, queue: i === 2 ? 5 : 0,
      temp: 32, tempLimit: 55,
    }, { currentLimit: 95, queueLimit: 4 }));
  }
  for (let i = 0; i < 2; i++) {
    devices.push(make('ev-charger-truck', `EVC-TRK-${String(i + 1).padStart(3, '0')}`, `Posto para caminhões ${i + 1}`, 'charging', chargerPos[i + 3], {
      ratedKw: 30, currentA: i === 0 ? 180 : 75, queue: 0, temp: 37, tempLimit: 60,
    }, { currentLimit: 160, queueLimit: 3 }));
  }
  for (let i = 0; i < 10; i++) {
    devices.push(make('house', `CAS-${String(i + 1).padStart(3, '0')}`, `Casa ${i + 1}`, 'residential', housesPos[i], {
      demandKw: 1.4 + (i % 4) * 0.3, servedKw: 0, supplyPct: 0, energyKwh: 0,
    }, { supplyMin: 95 }));
  }
  [...carIds, ...truckIds].forEach((id, i) => {
    const truck = id.includes('TRK');
    const n = truck ? Number(id.slice(-3)) + 4 : Number(id.slice(-3));
    const position = [3 + (i % 3) * 1.2, 0, 7 + Math.floor(i / 3) * 2];
    devices.push(make(truck ? 'electric-truck' : 'electric-car', id, `${truck ? 'Caminhão elétrico' : 'Carro elétrico'} ${n}`, 'mobility', position, {
      batteryPct: i === 1 || i === 4 ? 19 : 48 + i * 4, batteryKwh: truck ? 90 : 28,
      chargeKw: 0, speedKmh: 0, positionX: position[0], positionZ: position[2],
      vehicleState: 'driving', chargerId: '', moving: true, routeDistance: i * 5,
      ratedKw: truck ? 30 : 7.4,
    }, { batteryMin: 15 }));
  });
  [['RED-SOL-001', 'Circuito Solar', 55], ['RED-HID-001', 'Circuito Hidrelétrico', 130], ['RED-CID-001', 'Distribuição Urbana', 80]]
    .forEach(([id, name, capacityKw], i) => devices.push(make('power-circuit', id, name, 'grid', circuitPos[i], {
      ratedKw: capacityKw, powerKw: 0, demandKw: i === 2
        ? devices.filter((d) => d.type === 'house').reduce((sum, d) => sum + d.demandKw, 0) : 0,
      loadPct: 0, voltageV: 400,
    }, { loadLimit: 90 })));
  return devices;
}

const vehicleRoute = (distance, lane) => {
  const t = (distance % 80) / 80 * Math.PI * 2;
  return { x: 4 + Math.cos(t) * 12, z: 7 + lane + Math.sin(t) * 8 };
};

export function createEnergySimulation(devices) {
  const byId = Object.fromEntries(devices.map((d) => [d.id, d]));
  let elapsed = 0;
  function stepOnce(dt) {
    elapsed += dt;
    const arrays = devices.filter((d) => d.type === 'solar-array');
    const inverters = devices.filter((d) => d.type === 'solar-inverter');
    const turbines = devices.filter((d) => d.type === 'hydro-turbine');
    const gate = byId['HID-COM-001'];
    const solarCircuit = byId['RED-SOL-001'];
    const hydroCircuit = byId['RED-HID-001'];
    const cityCircuit = byId['RED-CID-001'];
    const vehicles = devices.filter((d) => d.family === 'mobility');
    const solarReady = assetCanRun(solarCircuit) && inverters.some(assetCanRun);
    const rawSolar = arrays.reduce((sum, d) => {
      d.powerKw = assetCanRun(d) ? d.ratedKw * 0.9 * (1 - d.dirtPct / 100) * d.params.speed / 100 : 0;
      return sum + d.powerKw;
    }, 0);
    inverters.forEach((d) => { d.powerKw = assetCanRun(d) ? Math.min(d.ratedKw, rawSolar / Math.max(1, inverters.length)) : 0; });
    const solarKw = solarReady ? Math.min(rawSolar, inverters.reduce((sum, d) => sum + d.powerKw, 0)) : 0;
    const flowAvailable = Math.max(0, gate.levelM) > 0;
    turbines.forEach((d) => {
      d.flowM3s = flowAvailable && assetCanRun(d) && assetCanRun(hydroCircuit)
        ? Math.min(d.params.flowSetpoint * d.params.speed / 100, 0.12) : 0;
      d.powerKw = Math.min(d.ratedKw, d.flowM3s * 9.81 * Math.max(0, gate.levelM) * 0.8);
      d.usage = d.flowM3s ? Math.min(100, d.flowM3s / d.params.flowSetpoint * 100) : 0;
    });
    const turbineFlow = turbines.reduce((sum, d) => sum + d.flowM3s, 0);
    const spill = assetCanRun(gate) ? Math.max(0, gate.params.gatePct / 100 * 0.12) : 0;
    gate.spillM3s = spill;
    gate.levelM = Math.max(0, Math.min(6, gate.levelM + (gate.inflowM3s - turbineFlow - spill) * dt * 0.12));
    const hydroKw = assetCanRun(hydroCircuit) ? turbines.reduce((sum, d) => sum + d.powerKw, 0) : 0;
    solarCircuit.powerKw = assetCanRun(solarCircuit) ? solarKw : 0;
    hydroCircuit.powerKw = hydroKw;

    for (const v of vehicles) {
      v.chargeKw = 0;
      if (v.batteryPct <= 20 && v.vehicleState === 'driving') v.vehicleState = 'seeking';
      if (v.vehicleState === 'seeking') {
        const chargers = devices.filter((d) => d.family === 'charging' && d.type.includes(v.type === 'electric-truck' ? 'truck' : 'car'));
        const charger = chargers.find((c) => assetCanRun(c) && assetCanRun(cityCircuit)
          && !vehicles.some((other) => other !== v && other.chargerId === c.id));
        if (charger) {
          v.chargerId = charger.id;
          v.vehicleState = 'charging';
          v.positionX = charger.pos[0];
          v.positionZ = charger.pos[2];
        }
      }
      if (v.vehicleState === 'charging') {
        const charger = byId[v.chargerId];
        if (!charger || !assetCanRun(charger) || !assetCanRun(cityCircuit)) {
          v.vehicleState = 'seeking';
          v.chargerId = '';
        } else if (v.batteryPct >= 80) {
          v.vehicleState = 'leaving';
          v.chargerId = '';
        }
      } else if (v.vehicleState === 'seeking') {
        v.speedKmh = 0;
      } else {
        v.vehicleState = 'driving';
        v.routeDistance += Math.min(0.5, Math.max(0, v.params.speed / 100) * dt * 0.15);
        const pose = vehicleRoute(v.routeDistance, v.type === 'electric-truck' ? 1.4 : 0);
        v.positionX = pose.x;
        v.positionZ = pose.z;
      }
      v.speedKmh = v.vehicleState === 'driving' && assetCanRun(v) ? 18 * v.params.speed / 100 : 0;
      v.pos = [v.positionX, 0, v.positionZ];
    }

    const demanders = [
      ...devices.filter((d) => d.type === 'house'),
      ...vehicles.filter((d) => d.vehicleState === 'charging'),
    ];
    const demand = demanders.reduce((sum, d) => sum + (d.family === 'residential' ? d.demandKw : d.ratedKw), 0);
    const supply = assetCanRun(cityCircuit) ? (solarKw + hydroKw) * 0.98 : 0;
    const ratio = demand > 0 ? Math.min(1, supply / demand) : 0;
    demanders.forEach((d) => {
      if (d.family === 'residential') {
        d.servedKw = assetCanRun(cityCircuit) ? d.demandKw * ratio : 0;
        d.supplyPct = d.demandKw ? d.servedKw / d.demandKw * 100 : 0;
        d.energyKwh += d.servedKw * dt / 3600;
      } else {
        d.servedKw = assetCanRun(cityCircuit) ? d.ratedKw * ratio : 0;
        d.chargeKw = d.servedKw;
        d.batteryPct = Math.min(100, d.batteryPct + d.chargeKw / d.batteryKwh * dt / 36);
        if (d.batteryPct >= 80) {
          d.vehicleState = 'leaving';
          d.chargerId = '';
        }
      }
    });
    const servedKw = demanders.reduce((sum, d) => sum + (d.family === 'residential' ? d.servedKw : d.chargeKw), 0);
    cityCircuit.demandKw = demand;
    cityCircuit.unservedKw = Math.max(0, demand - servedKw);
    cityCircuit.powerKw = servedKw;
    cityCircuit.loadPct = Math.min(150, demand / cityCircuit.ratedKw * 100);
    cityCircuit.voltageV = cityCircuit.loadPct > 100 ? 380 : 400;
    devices.filter((d) => d.family === 'charging').forEach((d) => {
      const active = vehicles.find((v) => v.chargerId === d.id && v.vehicleState === 'charging');
      d.queue = vehicles.filter((v) => v.vehicleState === 'seeking' && (v.type === 'electric-truck') === d.type.includes('truck')).length;
      d.usage = active ? 100 : Math.min(100, d.queue * 15);
      d.currentA = active?.chargeKw ? active.chargeKw / 0.23 : 0;
      d.servedKw = active?.chargeKw || 0;
    });
    devices.forEach((d) => {
      if (d.type === 'house') d.usage = d.demandKw ? d.supplyPct : 0;
      if (d.type === 'power-circuit') d.usage = d.loadPct;
      if (d.type === 'solar-array') d.usage = d.powerKw / d.ratedKw * 100;
      d.isRunning = !d.commLost && d.params.mode !== 'off' && d.params.mode !== 'paused' && d.params.speed > 0;
    });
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

const energyKb = {
  'solar-array': { how: 'Painéis fotovoltaicos convertem irradiância em energia; a sujidade reduz a geração.', causes: ['sujidade do painel', 'sombreamento', 'temperatura elevada'], maint: ['limpar módulos', 'inspecionar conectores', 'verificar sombreamento'] },
  'solar-inverter': { how: 'O inversor converte a energia CC dos painéis para a rede CA.', causes: ['fator de potência baixo', 'temperatura elevada'], maint: ['verificar ventilação', 'inspecionar proteções e aterramento'] },
  'hydro-turbine': { how: 'A água do reservatório movimenta a turbina e gera energia conforme vazão e altura.', causes: ['vibração elevada', 'vazão insuficiente'], maint: ['inspecionar mancais', 'verificar grade de entrada'] },
  'hydro-gate': { how: 'A comporta regula o nível do reservatório e a descarga do vertedouro.', causes: ['nível baixo', 'mecanismo obstruído'], maint: ['verificar sensor de nível', 'inspecionar mecanismo'] },
  house: { how: 'O medidor residencial informa demanda, energia consumida e percentual de fornecimento.', causes: ['geração insuficiente', 'circuito isolado'], maint: ['comparar demanda e geração', 'verificar o circuito urbano'] },
  'power-circuit': { how: 'Os circuitos conectam as fontes de energia à distribuição e aos consumidores.', causes: ['sobrecarga', 'fonte isolada', 'déficit de geração'], maint: ['comparar potência e carregamento', 'verificar fontes e consumidores'] },
  'electric-car': { how: 'Veículos elétricos procuram uma vaga compatível ao atingir 20% de bateria e deixam o posto ao chegar a 80%.', causes: ['bateria baixa', 'fila de recarga', 'déficit de geração'], maint: ['acompanhar a bateria', 'verificar a potência entregue'] },
  'electric-truck': { how: 'Caminhões elétricos usam postos de maior potência e retornam à rota após a recarga demonstrativa.', causes: ['bateria baixa', 'fila de recarga'], maint: ['verificar posto compatível', 'acompanhar a potência recebida'] },
  'ev-charger-car': { how: 'Posto demonstrativo de recarga para carros elétricos.', causes: ['corrente elevada', 'fila longa'], maint: ['verificar conector', 'acompanhar corrente e temperatura'] },
  'ev-charger-truck': { how: 'Posto demonstrativo de recarga para caminhões elétricos.', causes: ['corrente elevada', 'fila longa'], maint: ['verificar cabo e conector', 'acompanhar corrente e temperatura'] },
};

const controls = [{ id: 'PAUSE', label: '⏸️ Isolar / pausar' }, { id: 'RESUME', label: '▶️ Retomar' }, { id: 'SPEED_UP', label: '⚡ Aumentar' }, { id: 'SLOW_DOWN', label: '🐢 Reduzir' }, { id: 'EMERGENCY_STOP', label: '🛑 Isolar alimentação', confirm: true }];
export const energyProfile = createProcessProfile({
  id: 'energy', title: 'Smart Energy', plant: 'Estação de Energia Vale do Rio Verde · Solar + Hidrelétrica + Recarga',
  operator: { login: 'c.andrade', name: 'Camila Andrade', avatar: 'CA', meta: 'Engenheira de operação · demonstração' },
  assets: createEnergyAssets, simulation: createEnergySimulation, kb: energyKb,
  schema: (defaults) => processParamSchema(defaults, {
    dirtLimit: { label: 'Limite de sujidade', unit: '%', min: 0, max: 100, step: 1 },
    powerFactorMin: { label: 'Fator de potência mínimo', unit: '', min: 0, max: 1, step: 0.01 },
    supplyMin: { label: 'Fornecimento mínimo', unit: '%', min: 0, max: 100, step: 1 },
    currentLimit: { label: 'Corrente máxima', unit: 'A', min: 0, max: 300, step: 1 },
    queueLimit: { label: 'Limite de fila', unit: 'veículos', min: 0, max: 20, step: 1 },
    loadLimit: { label: 'Limite de carregamento', unit: '%', min: 0, max: 150, step: 1 },
    batteryMin: { label: 'Bateria mínima', unit: '%', min: 0, max: 50, step: 1 },
    flowSetpoint: { label: 'Vazão alvo', unit: 'm³/s', min: 0, max: 0.12, step: 0.01 },
    gatePct: { label: 'Abertura da comporta', unit: '%', min: 0, max: 100, step: 1 },
  }),
  commandsFor: (device) => device?.family === 'mobility'
    ? [...controls, { id: 'CYCLE_START', label: '🔄 Retomar percurso' }] : controls,
  contextAll: 'estação inteira', summaryChip: 'Resumo da estação',
  labels: { kpiTitle: 'Indicadores da estação' },
  assistant: { intro: 'Olá! Sou o assistente da Smart Energy. A simulação didática demonstra geração solar e hídrica, fornecimento urbano e recarga de veículos; não controla equipamentos reais.' },
  kpiRows(s) {
    const avail = s.machines.length ? s.machines.filter((m) => m.status !== 'offline').length / s.machines.length : 0;
    const read = (id, key) => Number.isFinite(s.byId[id]?.[key]) ? `${s.byId[id][key].toFixed(1)} ${key === 'levelM' ? 'm' : 'kW'}` : '—';
    const queue = s.machines.filter((m) => m.vehicleState === 'seeking').length;
    return [
      { label: 'Disponibilidade', value: `${(avail * 100).toFixed(1)} %`, color: avail >= .9 ? 'var(--green)' : avail >= .75 ? 'var(--yellow)' : 'var(--red)' },
      { label: 'Geração solar', value: read('RED-SOL-001', 'powerKw') },
      { label: 'Geração hídrica', value: read('RED-HID-001', 'powerKw') },
      { label: 'Demanda urbana', value: read('RED-CID-001', 'powerKw') },
      { label: 'Veículos aguardando', value: String(queue), color: queue ? 'var(--yellow)' : '' },
      { label: 'Comandos enviados', value: String(s.kpis.commands) },
      { label: 'Ajustes de parâmetros', value: String(s.kpis.paramChanges) },
    ];
  },
});
