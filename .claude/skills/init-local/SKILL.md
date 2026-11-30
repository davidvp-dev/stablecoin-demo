---
name: init-local
description: Levanta en local la infraestructura (docker compose), el contrato en Anvil y core-api + chain-service (o los backends contra Sepolia con --sepolia). Solo cuando el usuario escribe /init-local.
disable-model-invocation: true
argument-hint: "[--sepolia | --clean | --stop]"
---

Despliega el entorno local de V1 con `scripts/init-local.sh`.

1. Ejecuta `scripts/init-local.sh $ARGUMENTS` desde la raíz del repo con un timeout de 600000 ms
   (el build de los dos servicios tarda). No leas ni imprimas `.env`: el script ya lo evita.
2. Si termina bien, resume en español qué estaba ya levantado y qué se ha arrancado o desplegado,
   con las URLs y los logs (`.local/logs/`).
3. Si falla, lee el log que indica el mensaje (`.local/logs/...` o `docker logs ...`), y di la causa
   y cómo arreglarla. No arregles nada por tu cuenta.
4. `--clean` borra los volúmenes de Docker (Postgres, Kafka y la chain de Anvil). No lo ejecutes nunca
   sin que el usuario lo haya pasado como argumento; si el script lo sugiere, propónlo y espera.
