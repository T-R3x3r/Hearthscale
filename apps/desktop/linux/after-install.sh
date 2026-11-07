#!/bin/bash
# Runs after dpkg places the package under /opt: the `hearthscale` and `hearthd`
# commands, the client's sandbox helper, the menu entry and the AppArmor profile.

ln -sf '/opt/${sanitizedProductName}/resources/bin/hearthscale' /usr/bin/hearthscale
ln -sf '/opt/${sanitizedProductName}/resources/bin/hearthd' /usr/bin/hearthd

# Ubuntu 24.04 and later restrict user namespaces, so Electron's sandbox starts
# through this helper, which runs as root.
chown root:root '/opt/${sanitizedProductName}/chrome-sandbox'
chmod 4755 '/opt/${sanitizedProductName}/chrome-sandbox'

if hash update-mime-database 2>/dev/null; then
  update-mime-database /usr/share/mime || true
fi
if hash update-desktop-database 2>/dev/null; then
  update-desktop-database /usr/share/applications || true
fi

# An AppArmor older than the profile's abi/4.0 has no restriction on user
# namespaces for the profile to lift, and loading a profile means nothing in a
# chroot.
if apparmor_status --enabled >/dev/null 2>&1; then
  source='/opt/${sanitizedProductName}/resources/apparmor-profile'
  target=/etc/apparmor.d/${executable}
  if apparmor_parser --skip-kernel-load --debug "$source" >/dev/null 2>&1; then
    cp -f "$source" "$target"
    if ! { [ -x /usr/bin/ischroot ] && /usr/bin/ischroot; }; then
      apparmor_parser --replace --write-cache --skip-read-cache "$target"
    fi
  fi
fi
