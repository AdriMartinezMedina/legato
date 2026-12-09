#!/bin/sh
# Arranque de la imagen de producción.
# Con LITESTREAM_REPLICA_URL: restaura la BD desde la réplica si el volumen está vacío y ejecuta Legato bajo
# Litestream, que replica cada cambio al almacenamiento de objetos. Sin ella, arranca Legato tal cual.
set -e

APP="node .output/server/index.mjs"
# Un LEGATO_DB vacío (p. ej. copiado de .env.example) no debe sacar la BD del volumen
export LEGATO_DB="${LEGATO_DB:-/data/legato.db}"

if [ -z "$LITESTREAM_REPLICA_URL" ]; then
  if [ "$NODE_ENV" = "production" ]; then
    echo "[legato] AVISO: LITESTREAM_REPLICA_URL no está definida; la base de datos no tiene copia continua." >&2
  fi
  exec $APP
fi

case "$LEGATO_DB" in
  /*) ;;
  *)
    echo "[legato] Litestream necesita una BD en archivo local (LEGATO_DB=$LEGATO_DB)." >&2
    exit 1
    ;;
esac

# Servidor nuevo o volumen perdido: recupera el último estado replicado. Si no hay réplica todavía, empieza de cero.
if [ ! -f "$LEGATO_DB" ]; then
  echo "[legato] $LEGATO_DB no existe: restaurando desde la réplica si la hay"
  litestream restore -if-db-not-exists -if-replica-exists "$LEGATO_DB"
fi

exec litestream replicate -exec "$APP"
