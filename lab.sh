#!/usr/bin/env bash
# HellCorp local lab control. Requires Docker with the Compose v2 plugin.
set -euo pipefail
cd "$(dirname "$0")"
LAB_SERVICES="app nginx mysql mongodb redis mailpit metadata s3"
LAB_VOLUMES="hellcorp_mysql_data hellcorp_mongo_data hellcorp_app_uploads hellcorp_app_logs"
dc() { docker compose "$@"; }
ok()   { printf '  [ ok ] %s\n' "$*"; }
fail() { printf '  [FAIL] %s\n' "$*"; FAILED=1; }

urls() { cat <<'U'

  Target (hunt here) ..... http://localhost:3000
  Mail inbox ............. http://localhost:8025   (password resets, contact emails)
  Triage console ......... http://localhost:4000   (submit reports here)
U
}

doctor() {
  FAILED=0; echo "HellCorp doctor"
  command -v docker >/dev/null && ok "docker found" || { fail "docker not found"; return 1; }
  docker compose version >/dev/null 2>&1 && ok "docker compose v2 found" || fail "docker compose v2 plugin missing"
  docker info >/dev/null 2>&1 && ok "docker daemon reachable" || { fail "docker daemon not reachable"; return 1; }
  if dc ps --status running -q app | grep -q .; then
    if docker ps --filter label=com.docker.compose.project=hellcorp --format '{{.Names}} {{.Ports}}' | grep -Eq '0\.0\.0\.0|:::'; then
      fail "a lab port is published on all interfaces (must be 127.0.0.1 only)"
    else ok "all published ports are loopback-only"; fi
    dc exec -T app node -e "fetch('https://example.com',{signal:AbortSignal.timeout(4000)}).then(()=>process.exit(1)).catch(()=>process.exit(0))" \
      && ok "lab container has NO internet access" || fail "lab container can reach the internet"
    dc exec -T app node -e "fetch('http://triager:4000/api/me',{signal:AbortSignal.timeout(4000)}).then(()=>process.exit(1)).catch(()=>process.exit(0))" \
      && ok "lab cannot reach the triage service" || fail "lab can reach the triage service"
    curl -fsS -o /dev/null http://127.0.0.1:3000/api/v1/health && ok "target answers on :3000" || fail "target not answering on :3000"
    curl -fsS -o /dev/null http://127.0.0.1:4000/api/me && ok "triage console answers on :4000" || fail "triage console not answering on :4000"
  else
    echo "  (lab is not running - start it with ./lab.sh up, then re-run doctor for the live isolation checks)"
  fi
  return $FAILED
}

case "${1:-help}" in
  up)      [ -f .env ] || cp .env.example .env; dc up -d --build; urls ;;
  down)    dc down ;;
  reset)   echo "Destroying lab state (databases, uploads, logs). Triage history is kept."
           dc rm -sf $LAB_SERVICES >/dev/null; docker volume rm $LAB_VOLUMES >/dev/null 2>&1 || true
           dc up -d --build; urls ;;
  nuke)    dc down -v --remove-orphans ;;
  status)  dc ps ;;
  logs)    dc logs -f --tail=100 "${2:-app}" ;;
  doctor)  doctor ;;
  *)       echo "usage: ./lab.sh {up|down|reset|nuke|status|logs [service]|doctor}"; echo "  reset = fresh lab, keeps your reports; nuke = delete everything"; exit 1 ;;
esac
