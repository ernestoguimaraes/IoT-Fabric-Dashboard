# ─── Front-end (Vite) ────────────────────────────────────────────────────────
# mock   → simulador local no navegador (padrão, não precisa do servidor)
# fabric → telemetria via proxy (/api) lida do Eventhouse do Fabric RTI
VITE_TELEMETRY_MODE=mock
# mock    → assistente local com contexto e sugestões da planta
# foundry → agente real; cada pergunta leva o contexto ao vivo da planta (alertas, máquina selecionada)
VITE_AGENT_MODE=mock
# Os dois modos se aplicam a Smart Factory, Smart Farm, Smart Energy e Smart Mining.

# ─── Proxy (server/index.js) ─────────────────────────────────────────────────
API_PORT=8787
# Restringe o proxy sem autenticação à máquina local. Vazio usa o padrão do Node.
API_HOST=127.0.0.1

# Fabric Real-Time Intelligence
# Eventstream → fonte "Custom endpoint" (protocolo Event Hubs, chave SAS)
FABRIC_EVENTSTREAM_CONNECTION_STRING=
FABRIC_EVENTSTREAM_NAME=
# Eventhouse (KQL) — Query URI e banco
FABRIC_KUSTO_URI=https://<seu-eventhouse>.kusto.fabric.microsoft.com
FABRIC_KUSTO_DATABASE=IoTFactory
FABRIC_KUSTO_SCOPE=https://kusto.kusto.windows.net/.default
# Opcional: tenant do Eventhouse, quando diferente do tenant padrão do Foundry.
FABRIC_KUSTO_TENANT_ID=
FABRIC_TELEMETRY_TABLE=MachineTelemetry
FABRIC_POLL_MS=3000
# Exemplo para ingestão real: ajuste conforme a latência; o padrão do proxy é 15 s.
FABRIC_STALE_SEC=90
# Sem Fabric? true = o proxy emula Eventstream+Eventhouse em memória (testa o caminho fabric ponta a ponta)
FABRIC_LOOPBACK=false
# Simulador de dispositivos (npm run simulate:devices)
# factory | farm | energy | mining; um processo por cenario para publicar simultaneamente
SCENARIO=factory
DEVICE_INTERVAL_MS=2000
# Controle HTTP local do simulador (padrao: http://localhost:${API_PORT})
DEVICE_CONTROL_URL=http://localhost:8787

# Microsoft Foundry Agent Service (autenticação via DefaultAzureCredential / az login)
FOUNDRY_PROJECT_ENDPOINT=https://<recurso>.services.ai.azure.com/api/projects/<projeto>
FOUNDRY_AGENT_NAME=
# Compatibilidade opcional com o Agent Service clássico (ID asst_...):
# FOUNDRY_AGENT_ID=
FOUNDRY_API_VERSION=v1
FOUNDRY_SCOPE=https://ai.azure.com/.default
# true = registra mensagens, payload exato enviado e resposta no console do proxy
FOUNDRY_DEBUG=false
# logs das chamadas ao agente no console do navegador (padrão: ligado em dev)
VITE_AGENT_DEBUG=
