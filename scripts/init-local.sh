#!/usr/bin/env bash
# Starts the local V1 environment: docker compose (Postgres, Kafka, Kafka UI, Anvil),
# the EURDemo contract on Anvil if it isn't there, and core-api + chain-service
# as background jars.
#
#   scripts/init-local.sh            Anvil: start whatever isn't running
#   scripts/init-local.sh --sepolia  backends with the "sepolia" Spring profile, against the
#                                    contract already deployed on Sepolia (never deploys there)
#   scripts/init-local.sh --clean    docker compose down -v first: wipes Postgres, Kafka
#                                    and Anvil, then redeploys the contract (destructive)
#   scripts/init-local.sh --stop     stop the two services started by this script
#
# Logs: .local/logs/<service>.log. The jars are copied to .local/run, so a rebuild
# from VS Code while they run doesn't touch them.
# The script never prints .env: it reads only the variables it checks, and prints
# only contract addresses.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOCAL="$ROOT/.local"
mkdir -p "$LOCAL/logs" "$LOCAL/run" "$LOCAL/pids"

SERVICES=(chain-service core-api)   # chain-service first: it creates the Kafka topics it publishes

port_of()   { [[ $1 == core-api ]] && echo 8080 || echo 8081; }
health_of() { [[ $1 == core-api ]] && echo "http://localhost:8080/api/actuator/health" \
                                    || echo "http://localhost:8081/chain/actuator/health"; }

info() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m  ✓\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m  !\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31m  ✗\033[0m %s\n' "$*" >&2; exit 1; }

# wait_for <description> <seconds> <command...>
wait_for() {
  local what=$1 secs=$2; shift 2
  for ((i = 0; i < secs; i++)); do
    if "$@" >/dev/null 2>&1; then ok "$what"; return 0; fi
    sleep 1
  done
  return 1
}

# One variable of .env, without echoing anything else
env_value() { grep -E "^$1=" "$ROOT/.env" | tail -1 | cut -d= -f2- | tr -d '"'"'"' ' || true; }

# Sum of the LAG column of a consumer group (0 if the group doesn't exist)
group_lag() {
  docker exec sd-kafka /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 \
    --describe --group "$1" 2>/dev/null | awk '$6 ~ /^[0-9]+$/ { s += $6 } END { print s + 0 }'
}

stop_services() {
  for svc in "${SERVICES[@]}"; do
    local pidfile="$LOCAL/pids/$svc.pid"
    if [[ -f $pidfile ]] && kill -0 "$(cat "$pidfile")" 2>/dev/null; then
      kill "$(cat "$pidfile")" && ok "$svc stopped (pid $(cat "$pidfile"))"
    else
      ok "$svc was not running from this script"
    fi
    rm -f "$pidfile"
    # Safety net: any java still running this script's jar (e.g. from an older pid file)
    pkill -f -- "-jar $LOCAL/run/$svc.jar" 2>/dev/null && ok "$svc: leftover jar process stopped" || true
  done
  rm -f "$LOCAL/pids/network"
}

# ── arguments ───────────────────────────────────────────────────────────────
CLEAN=false
NETWORK=anvil
case "${1:-}" in
  --stop)    info "Stopping core-api and chain-service"; stop_services; exit 0 ;;
  --clean)   CLEAN=true ;;
  --sepolia) NETWORK=sepolia ;;
  "")        ;;
  *)         fail "unknown option $1 (use --sepolia, --clean or --stop)" ;;
esac

# ── prerequisites ───────────────────────────────────────────────────────────
info "Checking prerequisites ($NETWORK)"
for cmd in docker java forge cast curl; do
  command -v "$cmd" >/dev/null || fail "$cmd is not installed"
done
[[ -f $ROOT/.env ]] || fail ".env is missing: cp .env.example .env and fill it in (README step 2)"
[[ -e $ROOT/contracts/.env ]] || fail "contracts/.env is missing: cd contracts && ln -s ../.env .env (README step 3)"

if [[ $NETWORK == anvil ]]; then
  RPC=http://localhost:8545
  CHAIN_ID=31337
  EURD=$(env_value EURD_CONTRACT_ADDRESS_ANVIL)
  [[ $EURD =~ ^0x[0-9a-fA-F]{40}$ ]] || fail "EURD_CONTRACT_ADDRESS_ANVIL in .env is not an address"
else
  RPC=$(env_value RPC_URL_SEPOLIA)            # may carry an API key: never printed
  CHAIN_ID=11155111
  EURD=$(env_value EURD_CONTRACT_ADDRESS_SEPOLIA)
  [[ -n $RPC ]] || fail "RPC_URL_SEPOLIA is empty in .env"
  [[ $EURD =~ ^0x[0-9a-fA-F]{40}$ ]] || fail "EURD_CONTRACT_ADDRESS_SEPOLIA in .env is not an address"
  [[ $(env_value EURD_DEPLOY_BLOCK_SEPOLIA) =~ ^[0-9]+$ ]] \
    || fail "EURD_DEPLOY_BLOCK_SEPOLIA in .env must be the deploy block number"
  [[ -n $(env_value MINTER_PRIVATE_KEY_SEPOLIA) ]] || fail "MINTER_PRIVATE_KEY_SEPOLIA is empty in .env"
fi
ok "tools, .env and contract address ($EURD)"

# Services already listening: fine only if this script started them for the same network
for svc in "${SERVICES[@]}"; do
  port=$(port_of "$svc")
  if lsof -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
    if [[ -f $LOCAL/pids/$svc.pid && $(cat "$LOCAL/pids/network" 2>/dev/null) == "$NETWORK" ]]; then
      continue
    fi
    fail "port $port is in use by another $svc (VS Code, or another network): stop it first (scripts/init-local.sh --stop or the VS Code debugger)"
  fi
done

# ── infrastructure ──────────────────────────────────────────────────────────
cd "$ROOT"
if $CLEAN; then
  info "--clean: stopping the services and wiping the docker volumes"
  stop_services
  docker compose down -v
fi

info "Starting docker compose"
healthy() { [[ $(docker inspect -f '{{.State.Health.Status}}' "$1" 2>/dev/null) == healthy ]]; }
if [[ $NETWORK == anvil ]]; then
  docker compose up -d
else
  docker compose up -d postgres kafka kafka-ui   # Anvil isn't needed
fi
wait_for "Postgres healthy" 60 healthy sd-postgres || fail "Postgres not healthy: docker logs sd-postgres"
wait_for "Kafka healthy"    90 healthy sd-kafka    || fail "Kafka not healthy: docker logs sd-kafka"

if [[ $NETWORK == anvil ]]; then
  wait_for "Anvil answering on $RPC" 30 cast block-number --rpc-url "$RPC" \
    || fail "Anvil not answering: docker logs sd-anvil"
else
  wait_for "Sepolia RPC answering" 20 cast block-number --rpc-url "$RPC" \
    || fail "the Sepolia RPC (RPC_URL_SEPOLIA) doesn't answer"
  [[ $(cast chain-id --rpc-url "$RPC") == "$CHAIN_ID" ]] || fail "RPC_URL_SEPOLIA is not chain $CHAIN_ID"
fi

# Kafka topics and groups are shared by both networks: a MintApproved left pending by
# the other network would be minted on this one
info "Checking pending messages in Kafka"
lag=$(group_lag chain-service)
if [[ $lag -gt 0 ]]; then
  if [[ $NETWORK == sepolia ]]; then
    fail "chain-service has $lag pending messages on mint-orders.v1, probably from Anvil: they would be minted on Sepolia. Process them on Anvil first, or reset the group (see docs/deployments.md)"
  fi
  warn "chain-service has $lag pending messages on mint-orders.v1: they will be processed now"
else
  ok "chain-service group: no lag"
fi
lag=$(group_lag core-api)
[[ $lag -gt 0 ]] && warn "core-api has $lag pending events on chain-events.v1; the other network's ones are logged as unknown orders" \
                 || ok "core-api group: no lag"

# ── contract ────────────────────────────────────────────────────────────────
info "Checking the EURDemo contract on $NETWORK"
if [[ $(cast code "$EURD" --rpc-url "$RPC") == 0x ]]; then
  [[ $NETWORK == sepolia ]] && fail "no code at $EURD on Sepolia: deploy it first (docs/deployments.md, with --skip-simulation)"
  # Anvil keeps its chain in memory: an empty chain with an old checkpoint in chain_db
  # means Anvil was restarted, and the databases describe a chain that no longer exists
  checkpoints=$(docker exec sd-postgres sh -c 'psql -U "$POSTGRES_USER" -d chain_db -tAc "SELECT count(*) FROM block_checkpoints"' 2>/dev/null || echo 0)
  [[ ${checkpoints:-0} -gt 0 ]] \
    && fail "Anvil restarted with an empty chain, but chain_db still has the old chain's checkpoint: run with --clean"
  info "No code at $EURD: deploying"
  (cd contracts && forge script script/DeployEURDemo.s.sol --rpc-url anvil --broadcast) \
    > "$LOCAL/logs/deploy.log" 2>&1 || fail "deploy failed: see .local/logs/deploy.log"
  [[ $(cast code "$EURD" --rpc-url "$RPC") != 0x ]] \
    || fail "deployed, but not at $EURD (see .local/logs/deploy.log): update EURD_CONTRACT_ADDRESS_ANVIL in .env"
  ok "deployed at $EURD (log: .local/logs/deploy.log)"
else
  ok "deployed at $EURD"
fi

# ── services ────────────────────────────────────────────────────────────────
if [[ $NETWORK == sepolia ]]; then PROFILE=sepolia; else PROFILE=""; fi
echo "$NETWORK" > "$LOCAL/pids/network"
for svc in "${SERVICES[@]}"; do
  port=$(port_of "$svc")
  if [[ -f $LOCAL/pids/$svc.pid ]] && kill -0 "$(cat "$LOCAL/pids/$svc.pid")" 2>/dev/null; then
    ok "$svc already running for $NETWORK (pid $(cat "$LOCAL/pids/$svc.pid"))"
    continue
  fi
  info "Building $svc"
  (cd "$svc" && ./mvnw -q -DskipTests package) > "$LOCAL/logs/$svc-build.log" 2>&1 \
    || fail "$svc build failed: see .local/logs/$svc-build.log"
  jar=$(ls "$svc"/target/*.jar | grep -v -- '-plain.jar' | head -1)
  cp "$jar" "$LOCAL/run/$svc.jar"

  info "Starting $svc on port $port (profile: ${PROFILE:-default})"
  # cwd = module folder, so spring.config.import finds ../.env
  # (`cd x && java &` would background the whole list, and $! would be a subshell, not java)
  (cd "$svc" || exit 1
   SPRING_PROFILES_ACTIVE="$PROFILE" nohup java -jar "$LOCAL/run/$svc.jar" > "$LOCAL/logs/$svc.log" 2>&1 &
   echo $! > "$LOCAL/pids/$svc.pid")
  if ! wait_for "$svc UP" 120 sh -c "curl -sf '$(health_of "$svc")' | grep -q '\"UP\"'"; then
    fail "$svc didn't come UP in 120 s: tail -50 .local/logs/$svc.log"
  fi
done

health=$(curl -s http://localhost:8081/chain/health || true)
grep -q "$CHAIN_ID" <<<"$health" && ok "chain-service on chain $CHAIN_ID" \
  || warn "chain-service /chain/health doesn't show chain $CHAIN_ID: $health"

info "Local environment ready ($NETWORK)"
cat <<EOF
  core-api       http://localhost:8080/api      log: .local/logs/core-api.log
  chain-service  http://localhost:8081/chain    log: .local/logs/chain-service.log
  Kafka UI       http://localhost:8090
  Chain          $NETWORK (chain $CHAIN_ID), EURDemo $EURD
  Stop:          scripts/init-local.sh --stop
EOF
