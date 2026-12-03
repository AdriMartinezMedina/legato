FROM node:24-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-slim
# Certificados raíz del sistema: el cliente nativo de libsql (Turso) los necesita para TLS
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 LEGATO_DB=/data/legato.db
COPY --from=build /app/.output ./.output
# Binario nativo de libsql (BD remota Turso): se carga con require dinámico y la build no lo incluye sola
COPY --from=build /app/node_modules/@libsql ./.output/server/node_modules/@libsql
VOLUME /data
EXPOSE 3000
USER node
CMD ["node", ".output/server/index.mjs"]
