# Imagen de producción: Legato + SQLite en un volumen + Litestream para la copia continua (ver docs/DESPLIEGUE.md).
FROM node:24-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Binario de Litestream de su imagen oficial (versión fijada; súbela a mano tras leer sus notas de versión)
FROM litestream/litestream:0.5.20 AS litestream

FROM node:24-slim
# Certificados raíz del sistema: el cliente nativo de libsql (Turso) y Litestream (S3/R2) los necesitan para TLS
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 LEGATO_DB=/data/legato.db
COPY --from=litestream /usr/local/bin/litestream /usr/local/bin/litestream
COPY deploy/litestream.yml /etc/litestream.yml
COPY --chmod=755 deploy/docker-entrypoint.sh /usr/local/bin/legato-entrypoint
COPY --from=build /app/.output ./.output
# Binario nativo de libsql (BD remota Turso): se carga con require dinámico y la build no lo incluye sola
COPY --from=build /app/node_modules/@libsql ./.output/server/node_modules/@libsql
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["legato-entrypoint"]
