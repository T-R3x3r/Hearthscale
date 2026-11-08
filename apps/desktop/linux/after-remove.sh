#!/bin/bash
# Runs after dpkg takes the package's files away: everything the install script
# and the client added outside them goes too. dpkg also runs this on an upgrade,
# when the new version's install script follows, and then nothing goes.
case "$1" in
  remove | purge) ;;
  *) exit 0 ;;
esac

rm -f /usr/bin/hearthscale /usr/bin/hearthd

profile=/etc/apparmor.d/${executable}
if [ -f "$profile" ]; then
  if apparmor_status --enabled >/dev/null 2>&1 && ! { [ -x /usr/bin/ischroot ] && /usr/bin/ischroot; }; then
    apparmor_parser --remove "$profile" || true
  fi
  rm -f "$profile"
fi

# The rule the client adds, with the person's permission, for held hotkeys. A
# device keeps the access the rule gave until it is made again, so the access is
# taken from each device that no other rule tags.
rule=/etc/udev/rules.d/70-hearthscale-input.rules
if [ -f "$rule" ]; then
  rm -f "$rule"
  if hash udevadm 2>/dev/null; then
    udevadm control --reload || true
    udevadm trigger --subsystem-match=input --action=change || true
    udevadm trigger --subsystem-match=misc --sysname-match=uinput --action=change || true
    udevadm settle || true
    if hash setfacl 2>/dev/null; then
      for node in /dev/uinput /dev/input/event*; do
        [ -e "$node" ] || continue
        udevadm info --query=property --name="$node" 2>/dev/null | grep -q '^CURRENT_TAGS=.*:uaccess:' || setfacl -b "$node" || true
      done
    fi
  fi
fi
