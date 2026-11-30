# stablecoin-demo (EURD)

Demo de stablecoin de euro respaldada 1:1. Las reglas globales de `~/.claude/CLAUDE.md` aplican.
Antes de proponer cambios de diseño lee `README.md` y `docs/` (...). No dupliques ese contenido aquí.
Plan de trabajo activo: `IMPLEMENTATION_PLAN_V1.md` (no está en git). Léelo al empezar una tarea y dime qué paso del plan estamos tocando.

## Mapa del repo
- `contracts/`: Foundry. `src/EURDemo.sol`, tests unitarios y de invariantes en `test/`, deploy en `script/DeployEURDemo.s.sol`.
- `core-api/`: Spring Boot (Java 25), OpenAPI-first, `JdbcClient` + Flyway. Fuente de verdad de órdenes y ledger.
- `chain-service/`: Spring Boot. Único componente que escribe y lee la chain (tiene `MINTER_ROLE`).
- `portal/`: React + Vite + wagmi/viem.
- `docker-compose.yml`: PostgreSQL (5433), Kafka (9092), Kafka UI (8090), Anvil (8545).

## Quién escribe qué
- `contracts/src/` y `contracts/test/` (incluido `invariant/`): solo yo. Tú revisas y me das pistas.
- `contracts/script/`: puedes escribirlo.
- `core-api/`, `chain-service/`, `portal/`, `infra/`, `docs/`: puedes escribirlo respetando las convenciones de abajo.
- Tests de Java y del portal: puedes escribirlos.

## Convenciones del proyecto (ya documentadas, respétalas)
- **Contract-first:** el OpenAPI (`api-definition.yml`) y `docs/events.md` se actualizan antes que el código. Un cambio incompatible de eventos crea un topic `*.v2`.
- **Importes:** el backend trabaja en céntimos enteros. La conversión (1 céntimo = 10.000 unidades, 6 decimales) solo ocurre en chain-service y portal.
- **Direcciones:** minúsculas al guardar y EIP-55 al devolver.
- **orderId:** UUID en backend, bytes32 on-chain (regla en `docs/events.md`).
- **Kafka at-least-once:** consumidores idempotentes por `eventId`; outbox en core-api.
- **Transacciones:** `@Transactional` solo si hay más de una escritura que deben ir juntas, en el método público del servicio que llama el controller (ojo con la auto-invocación).
- Ningún componente lee la base de datos de otro.
- Si cambian los estados de una orden, actualiza los diagramas de `docs/architecture.md`.
- Si cambia el contrato (ABI o eventos), revisa todos sus consumidores: `contracts/abi/`, chain-service y portal.
- **Firmas:** las wallets se verifican con SIWE (EIP-191). Las autorizaciones EIP-712 para `redeem` están fuera de alcance (ver README); no las introduzcas salvo que yo lo pida.

## Seguridad
- No leas ni imprimas `.env` ni `contracts/.env` (contienen claves privadas). Para saber qué variables existen, usa `.env.example`.
- Nunca commits ni push sin que yo lo pida (regla global).

## Comandos
- Infra: `docker compose up -d`
- Contratos: `cd contracts && forge build && forge test -vvv`
- Deploy local: `forge script script/DeployEURDemo.s.sol --rpc-url anvil --broadcast`
- Backend: `./mvnw test` dentro de `core-api/` o `chain-service/`
- Portal: `cd portal && npm run dev`