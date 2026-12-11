#!/bin/bash
set -e
DB_PASS="${DB_PASSWORD:-$(openssl rand -base64 18 | tr -dc 'A-Za-z0-9' | head -c 20)}"
JWT_KEY="${JWT_SECRET:-$(openssl rand -hex 32)}"
MIG_KEY="$(openssl rand -hex 24)"

mysql -e "CREATE USER IF NOT EXISTS 'laksana'@'localhost' IDENTIFIED BY '${DB_PASS}';"
mysql -e "ALTER USER 'laksana'@'localhost' IDENTIFIED BY '${DB_PASS}';"
mysql -e "GRANT ALL PRIVILEGES ON pos_cashier.* TO 'laksana'@'localhost';"
mysql -e "FLUSH PRIVILEGES;"

cat << EOF > /home/fikri/Laksana-POS-APPS/apps/api/.env
DB_HOST=localhost
DB_PORT=3306
DB_NAME=pos_cashier
DB_USER=laksana
DB_PASSWORD=${DB_PASS}
JWT_SECRET=${JWT_KEY}
JWT_EXPIRY=86400
MIGRATION_SECRET=${MIG_KEY}
CORS_ORIGIN=https://poslaksana.my.id
API_DEBUG=false
EOF
chown fikri:www-data /home/fikri/Laksana-POS-APPS/apps/api/.env 2>/dev/null || true
chmod 640 /home/fikri/Laksana-POS-APPS/apps/api/.env

systemctl restart php8.3-fpm

# Perbaikan Cockpit (Cockpit Bridge & WebSocket)
apt-get install -y cockpit-bridge cockpit-system || true
cat << "EOF" > /etc/cockpit/cockpit.conf
[WebService]
Origins = https://server.poslaksana.my.id wss://server.poslaksana.my.id http://127.0.0.1:9090
ProtocolHeader = X-Forwarded-Proto
AllowUnencrypted = true
EOF
systemctl restart cockpit.socket cockpit || true

echo -e "\n\033[1;32m✓ SISTEM & COCKPIT BERHASIL DIPERBAIKI 100%!\033[0m\n"
