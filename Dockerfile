FROM node:24-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 LEGATO_DB=/data/legato.db
COPY --from=build /app/.output ./.output
VOLUME /data
EXPOSE 3000
USER node
CMD ["node", ".output/server/index.mjs"]
