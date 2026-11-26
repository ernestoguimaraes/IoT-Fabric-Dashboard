import { extraTelemetry } from '../shared/telemetry.js';

const MODE = { label: 'Modo', type: 'mode', kind: 'select' };

export function processAsset({
  id, name, type, family, pos, temp = 25, vib = 0.2, usage = 50,
  params = {}, metrics = [], ...extra
}) {
  const defaults = {
    mode: 'auto', speed: 100, targetTemp: temp, tempLimit: temp + 25,
    vibLimit: Math.max(1, vib * 2), ...params,
  };
  return {
    id, name, type, family, pos, typeLabel: name, metrics, defaults,
    params: { ...defaults }, base: { temp, vib, usage, targetTemp: temp },
    temp, vib, usage, status: 'online', reasons: [], commLost: false,
    lastSeen: Date.now(), isRunning: true, ...extra,
  };
}

export function processParamSchema(defaults, extras = {}) {
  const schema = {
    mode: MODE,
    speed: { label: 'Velocidade', unit: '%', min: 0, max: 130, step: 1 },
    targetTemp: { label: 'Temperatura alvo', unit: '°C', min: 0, max: 100, step: 1 },
    tempLimit: { label: 'Limite de temperatura', unit: '°C', min: 0, max: 120, step: 1 },
    vibLimit: { label: 'Limite de vibração', unit: 'mm/s', min: 0, max: 20, step: 0.1 },
  };
  for (const [key, spec] of Object.entries(extras)) schema[key] = spec;
  return Object.fromEntries(Object.keys(defaults).map((key) => [
    key,
    schema[key] || { label: key, unit: '', min: 0, max: 100, step: 1 },
  ]));
}

export function createProcessProfile({
  id, title, plant, operator, assets, simulation, kb, schema, commandsFor, kpiRows,
  contextAll, summaryChip, assistant, labels,
}) {
  const chrome = {
    wordmark: `<b>${title}</b>`,
    title: `Central de Monitoramento IoT — ${title}`,
    subtitle: plant,
    hud: `📡 ${title} <small>SPA · simulação didática</small>`,
    assetsTitle: 'Ativos do cenário',
    howtoTitle: 'Como operar o painel',
    howto: [
      '<b>Selecione um ativo</b> na cena 3D ou na lista para abrir as métricas.',
      '<b>Ajuste parâmetros</b> para acompanhar a pré-visualização de limites e estado.',
      '<b>Envie comandos</b> para pausar, retomar ou ajustar a operação simulada.',
      '<b>Consulte o assistente IoT</b> para entender as etapas e os alertas.',
    ],
    procTitle: 'Procedimento em caso de alerta',
    proc: ['Confirme a leitura e o limite configurado.', 'Avalie as etapas vizinhas antes de interromper o fluxo.', 'Registre a ação no painel de eventos.'],
    callout: '<b>Demonstração:</b> os valores são simulados e não comandam equipamentos reais.',
    contactsTitle: 'Contatos da operação',
    contacts: [['Operação', 'Ramal 5102'], ['Manutenção', 'Ramal 5177'], ['Segurança', 'Ramal 5190'], ['Suporte IoT', 'Ramal 5008']],
    session: [['Usuário', operator.login], ['Perfil de acesso', 'Operação · Demonstração'], ['Login em', '08:02'], ['Permissão de comando', 'Simulação local']],
    kpiTitle: labels.kpiTitle,
    syncTitle: 'Sincronização do simulador',
    syncSource: 'Simulador local · dados didáticos',
    gateway: 'Gateway demonstrativo',
    footer: `${title} · simulação didática · não representa controle industrial`,
    contextAll, summaryChip,
    askPlaceholder: `Pergunte sobre ${title}…`,
  };
  return {
    id, forceMock: true, documentTitle: `Smart ${title} — Central de Monitoramento IoT`,
    plant, operator, initialKpis: { commands: 0, paramChanges: 0, unplanned: 0 },
    kb, createAssets: assets, createSimulation: simulation,
    paramSchema: (type) => {
      const sample = assets().find((device) => device.type === type);
      return schema(sample?.defaults || {});
    },
    commandsFor, kpiRows, chrome, assistant: {
      intro: `Olá! Sou o assistente da Smart ${title}. Esta experiência é uma simulação didática; não substitui procedimentos operacionais nem validações reais.`,
      empty: `Posso explicar as etapas e os ativos da ${title}. Selecione um ativo ou cite seu identificador.`,
      commands: 'Comandos disponíveis: pausar, retomar, acelerar, reduzir e reiniciar a etapa simulada.',
      ...assistant,
    },
    publishNote: 'Alterações são aplicadas ao simulador local.',
    previewNote: '<span class="preview-tag">PRÉ-VISUALIZAÇÃO</span> Os limites e o estado simulados refletem o ajuste.',
    envBadge() { return 'Telemetria simulada · Agente mock · cenário didático'; },
  };
}

export function processSnapshot(devices) {
  return devices.filter((device) => !device.commLost).map((device) => {
    const reading = {
      machineId: device.id,
      ts: new Date().toISOString(),
      temp: device.temp, vib: device.vib, usage: device.usage,
      mode: device.params.mode, speed: device.params.speed,
      isRunning: !device.commLost && device.params.mode !== 'off'
        && device.params.mode !== 'paused' && device.params.speed > 0,
    };
    return { ...reading, ...extraTelemetry(device) };
  });
}

export function assetCanRun(device) {
  return !device.commLost && device.params.mode !== 'off'
    && device.params.mode !== 'paused' && device.params.speed > 0;
}

export function setProcessStatus(device, throughput = 0) {
  device.throughputTph = throughput;
  device.isRunning = assetCanRun(device) && throughput > 0;
}
