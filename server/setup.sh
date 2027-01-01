#!/usr/bin/env bash
# Sets up the co-op server on a fresh Ubuntu or Debian machine:  sudo ./setup.sh play.example.com
# Run it again after an update; it keeps its secret.
set -euo pipefail
cd "$(dirname "$0")"
HOST="${1:-$(sed -n 's/^HOST=//p' .env 2>/dev/null || true)}"
[[ "$HOST" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]+$ ]] || { echo "Say which name points at this machine: sudo ./setup.sh play.example.com"; exit 1; }
[[ $EUID -eq 0 ]] || { echo "Run it with sudo."; exit 1; }

if ! docker compose version >/dev/null 2>&1; then
  echo "Installing Docker"
  apt-get update -q
  apt-get install -yq docker.io docker-compose-v2 || apt-get install -yq docker.io docker-compose-plugin
fi
command -v curl >/dev/null || apt-get install -yq curl

PRIVATE_IP="$(ip -4 route get 1.1.1.1 | sed -n 's/.* src \([0-9.]*\).*/\1/p')"
PUBLIC_IP="$(curl -4fsS https://api.ipify.org || echo "$PRIVATE_IP")"
POINTS_AT="$(getent ahostsv4 "$HOST" | awk 'NR==1{print $1}')"
[[ "$POINTS_AT" == "$PUBLIC_IP" ]] || echo "Careful: $HOST points at '${POINTS_AT:-nothing}', this machine is $PUBLIC_IP. Correct that first, or https will not work."

SECRET="$(sed -n 's/^SECRET=//p' .env 2>/dev/null || true)"
ORIGINS="$(sed -n 's/^ORIGINS=//p' .env 2>/dev/null || true)"
umask 077
cat > .env <<END
HOST=$HOST
PUBLIC_IP=$PUBLIC_IP
PRIVATE_IP=$PRIVATE_IP
SECRET=${SECRET:-$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')}
ORIGINS=${ORIGINS:-https://lagilava.github.io,app://game,https://localhost}
END

if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  for port in 80/tcp 443/tcp 3478/tcp 3478/udp 49160:49660/udp; do ufw allow "$port" >/dev/null; done
fi
docker compose up -d --build
echo
echo "Running. Open these in your provider's firewall too: TCP 80, 443, 3478 and UDP 3478, 49160 to 49660."
echo "Check https://$HOST/health: it should say ok."
echo "Then put this as the first line of the RELAY secret: https://$HOST/relay"
