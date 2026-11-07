#!/bin/bash
# Sets up the Linux leg's runner inside its WSL system of Ubuntu 22.04, as root.
# `runner.ps1 -Linux` runs this with the runner's archive address and SHA-256,
# the repository, a registration token, the runner's name and its label. The
# system sees no Windows disk and starts no Windows program, so a build cannot
# pick up a Windows tool, and the user `runner` may use sudo without a password,
# for the workflow's package step.
set -eu

DOWNLOAD=$1
SHA=$2
REPO=$3
TOKEN=$4
NAME=$5
LABEL=$6

cat > /etc/wsl.conf <<'CONF'
[automount]
enabled=false
[interop]
enabled=false
appendWindowsPath=false
[user]
default=runner
CONF

id runner >/dev/null 2>&1 || useradd --create-home --shell /bin/bash runner
echo 'runner ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/runner
chmod 440 /etc/sudoers.d/runner

apt-get update
apt-get install -y curl git

folder=/home/runner/runner
mkdir -p "$folder"
curl --fail --location --silent --show-error --output /tmp/runner.tar.gz "$DOWNLOAD"
echo "$SHA  /tmp/runner.tar.gz" | sha256sum --check --status
tar -xzf /tmp/runner.tar.gz -C "$folder"
rm /tmp/runner.tar.gz
"$folder/bin/installdependencies.sh"
chown -R runner:runner "$folder"

su runner -c "cd '$folder' && ./config.sh --unattended --url '$REPO' --token '$TOKEN' --name '$NAME' --labels '$LABEL' --no-default-labels --work _w"
