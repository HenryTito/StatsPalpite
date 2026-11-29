#!/usr/bin/env bash
#
# Gera um certificado autoassinado para testar o HTTPS da API localmente
# (RNF07). Vale para localhost, 127.0.0.1 e 10.0.2.2 (o host visto pelo
# emulador Android).
#
# Autoassinado serve para desenvolvimento: o navegador e o Android avisam que
# não confiam nele. O certificado VÁLIDO exige um domínio público e uma
# autoridade certificadora (Let's Encrypt, ou o TLS automático do Railway/
# Render). Veja docs/sprint-3/admin-personalizacao.md.
#
# Uso: ./scripts/generate-cert.sh   (grava em backend/secrets/, ignorado pelo git)
set -euo pipefail

DIR="$(cd "$(dirname "$0")/.." && pwd)/secrets"
mkdir -p "$DIR"

openssl req -x509 -newkey rsa:2048 -sha256 -days 365 -nodes \
  -keyout "$DIR/dev-key.pem" -out "$DIR/dev-cert.pem" \
  -subj "/CN=localhost/O=StatsPalpite dev" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1,IP:10.0.2.2" 2>/dev/null

chmod 600 "$DIR/dev-key.pem"
echo "Certificado gerado em $DIR"
echo "No backend/.env:"
echo "  HTTPS_KEY_FILE=secrets/dev-key.pem"
echo "  HTTPS_CERT_FILE=secrets/dev-cert.pem"
echo "  HTTPS_PORT=3443"
