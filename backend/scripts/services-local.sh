#!/usr/bin/env bash
#
# Sobe Redis (cache, RNF02) e Mailpit (caixa de e-mail de teste, RF40) sem
# sudo e sem Docker, do mesmo jeito que postgres-local.sh faz com o banco:
# os binários ficam num diretório do usuário.
#
# Mailpit: SMTP em 127.0.0.1:1025 e caixa de entrada em http://localhost:8025
#
# Com Docker disponível, o equivalente é:
#   docker run -d -p 6379:6379 redis:7-alpine
#   docker run -d -p 1025:1025 -p 8025:8025 axllent/mailpit
#
# Uso: ./scripts/services-local.sh {start|stop|status}
set -euo pipefail

PREFIX="${SERVICES_PREFIX:-$HOME/.local/statspalpite-services}"
REDIS_BIN="$PREFIX/redis/usr/bin/redis-server"
REDIS_CLI="$PREFIX/redis/usr/bin/redis-cli"
MAILPIT_BIN="$PREFIX/mailpit/mailpit"
MAILPIT_VERSION="v1.21.8"

die() { echo "erro: $*" >&2; exit 1; }

install_redis() {
  [ -x "$REDIS_BIN" ] && return 0
  echo "Baixando o Redis para $PREFIX/redis ..."
  mkdir -p "$PREFIX/redis"
  ( cd "$PREFIX/redis" \
    && apt-get download redis-server redis-tools liblzf1 libjemalloc2 >/dev/null \
    && for pkg in *.deb; do dpkg-deb -x "$pkg" .; done \
    && rm -f ./*.deb )
  [ -x "$REDIS_BIN" ] || die "não foi possível obter o Redis"
}

install_mailpit() {
  [ -x "$MAILPIT_BIN" ] && return 0
  echo "Baixando o Mailpit $MAILPIT_VERSION para $PREFIX/mailpit ..."
  mkdir -p "$PREFIX/mailpit"
  curl -fsSL "https://github.com/axllent/mailpit/releases/download/$MAILPIT_VERSION/mailpit-linux-amd64.tar.gz" \
    | tar -xz -C "$PREFIX/mailpit" mailpit
  [ -x "$MAILPIT_BIN" ] || die "não foi possível obter o Mailpit"
}

redis_env() {
  # As bibliotecas extraídas (liblzf, jemalloc) ficam fora do caminho padrão.
  export LD_LIBRARY_PATH="$PREFIX/redis/usr/lib/x86_64-linux-gnu:${LD_LIBRARY_PATH:-}"
}

start() {
  install_redis
  install_mailpit
  redis_env
  if "$REDIS_CLI" ping >/dev/null 2>&1; then
    echo "Redis já está no ar"
  else
    "$REDIS_BIN" --port 6379 --bind 127.0.0.1 --daemonize yes \
      --dir "$PREFIX/redis" --logfile "$PREFIX/redis.log" --save ""
    echo "Redis no ar em 127.0.0.1:6379"
  fi
  if curl -fs http://127.0.0.1:8025/livez >/dev/null 2>&1; then
    echo "Mailpit já está no ar"
  else
    nohup "$MAILPIT_BIN" --smtp 127.0.0.1:1025 --listen 127.0.0.1:8025 \
      > "$PREFIX/mailpit.log" 2>&1 &
    echo "Mailpit no ar: SMTP 127.0.0.1:1025, caixa em http://localhost:8025"
  fi
}

stop() {
  redis_env
  [ -x "$REDIS_CLI" ] && "$REDIS_CLI" shutdown nosave >/dev/null 2>&1 || true
  pkill -f "$MAILPIT_BIN" 2>/dev/null || true
  echo "parados"
}

status() {
  redis_env
  if [ -x "$REDIS_CLI" ] && "$REDIS_CLI" ping >/dev/null 2>&1; then echo "Redis: no ar"; else echo "Redis: parado"; fi
  if curl -fs http://127.0.0.1:8025/livez >/dev/null 2>&1; then echo "Mailpit: no ar"; else echo "Mailpit: parado"; fi
}

case "${1:-}" in
  start) start ;;
  stop) stop ;;
  status) status ;;
  *) echo "uso: $0 {start|stop|status}"; exit 1 ;;
esac
