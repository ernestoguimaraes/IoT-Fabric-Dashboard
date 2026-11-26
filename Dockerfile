FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# Modo DEMO: telemetria e assistente simulados (padrão mock)
ENV VITE_TELEMETRY_MODE=mock VITE_AGENT_MODE=mock
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production API_PORT=8080 API_HOST=0.0.0.0
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY app/src ./app/src
COPY server ./server
EXPOSE 8080
CMD ["node", "server/index.js"]
