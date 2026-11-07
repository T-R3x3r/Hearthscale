#!/usr/bin/python3
"""A keyboard and mouse of the kernel's uinput, for a test on Linux.

Lines on stdin: `new <name>` makes a device with that name and answers its name,
`down <name> <code>` and `up <name> <code>` press and let go of a key or a button
on it, `repeat <name> <code>` sends an auto-repeat, and `gone <name>` removes it.
Each line is answered `ok`.
"""
import fcntl
import os
import struct
import sys
import time

UI_SET_EVBIT = 0x40045564
UI_SET_KEYBIT = 0x40045565
UI_SET_RELBIT = 0x40045566
UI_DEV_CREATE = 0x5501
UI_DEV_DESTROY = 0x5502
EV_SYN, EV_KEY, EV_REL = 0, 1, 2
BUS_USB = 3
BUTTONS = range(0x110, 0x118)
USER_DEV = '80sHHHHi' + '64i' * 4
EVENT = '@llHHi'

devices = {}


def make(name):
    fd = os.open('/dev/uinput', os.O_WRONLY | os.O_NONBLOCK)
    fcntl.ioctl(fd, UI_SET_EVBIT, EV_KEY)
    fcntl.ioctl(fd, UI_SET_EVBIT, EV_REL)
    for code in list(range(1, 249)) + list(BUTTONS):
        fcntl.ioctl(fd, UI_SET_KEYBIT, code)
    fcntl.ioctl(fd, UI_SET_RELBIT, 0)
    fcntl.ioctl(fd, UI_SET_RELBIT, 1)
    os.write(fd, struct.pack(USER_DEV, name.encode(), BUS_USB, 0x1d6b, 0x0104, 1, 0, *([0] * 256)))
    fcntl.ioctl(fd, UI_DEV_CREATE)
    devices[name] = fd
    time.sleep(0.5)


def send(fd, kind, code, value):
    os.write(fd, struct.pack(EVENT, 0, 0, kind, code, value))
    os.write(fd, struct.pack(EVENT, 0, 0, EV_SYN, 0, 0))


for line in sys.stdin:
    verb, name, *rest = line.split()
    if verb == 'new':
        make(name)
    elif verb == 'gone':
        fd = devices.pop(name)
        fcntl.ioctl(fd, UI_DEV_DESTROY)
        os.close(fd)
    else:
        value = {'down': 1, 'up': 0, 'repeat': 2}[verb]
        send(devices[name], EV_KEY, int(rest[0]), value)
    print('ok', flush=True)
