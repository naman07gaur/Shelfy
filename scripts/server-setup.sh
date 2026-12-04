#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 EC2 server for Shelfy. Run as the "ubuntu" user:
#   curl -fsSL https://raw.githubusercontent.com/<you>/<repo>/main/scripts/server-setup.sh | bash
# or copy it over and run: bash server-setup.sh
set -euo pipefail

echo "▶ System updates"
sudo apt-get update -y
sudo DEBIAN_FRONTEND=noninteractive apt-get upgrade -y
sudo apt-get install -y git ca-certificates curl unattended-upgrades postgresql-client \
  nginx certbot python3-certbot-nginx

echo "▶ Automatic security updates"
sudo dpkg-reconfigure -f noninteractive unattended-upgrades

echo "▶ Docker Engine + Compose plugin"
if ! command -v docker >/dev/null; then
  sudo install -m 0755 -d /etc/apt/keyrings
  sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  sudo chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
    | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  sudo apt-get update -y
  sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
sudo usermod -aG docker "$USER"
sudo systemctl enable --now docker

echo "▶ 2 GB swap (keeps 'next build' from running out of memory)"
if ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo "▶ nginx"
sudo systemctl enable --now nginx
sudo rm -f /etc/nginx/sites-enabled/default

echo "✓ Done. Log out and back in (so the docker group applies), then clone the repo:"
echo "  sudo mkdir -p /opt/shelfy && sudo chown \$USER /opt/shelfy"
echo "  git clone <your repo url> /opt/shelfy"
