---
title: Sensors and actions
description: See which apps use sensors or type on your device, stop them all at once, and read the log of every use.
---

Some apps use the sensors of your device or act on other programs. Before you install an app, the Marketplace lists what the app uses, such as **Uses your microphone** or **Types into your other programs**. Open **Settings → Sensors** to see what runs now and what each app did.

## What an app can use {#what-apps-use}

| Sensor or action                 | What the app gets                                                                                                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Microphone                       | What your microphone hears, also while you work in other windows.                                                                                                         |
| Sound the device plays           | The sound of other programs, such as a call.                                                                                                                              |
| Sound of other apps              | The sound of one program you name and the programs it started, such as a call program.                                                                                    |
| Screen                           | Pictures of one of your screens, or of a part of it.                                                                                                                      |
| Windows of other apps            | Pictures of one window of another program, until it closes.                                                                                                               |
| Camera                           | Pictures from your camera.                                                                                                                                                |
| What other programs show         | The program and the window in front, the selected text, the clipboard and the pointer.                                                                                    |
| Text around the cursor           | The text before and after the cursor in the field you are writing in, and what you selected there. Never a password field.                                                |
| Typing into programs             | It types, pastes or presses keys in the program in front. In a Hearthscale window, it only puts text in a text field.                                                     |
| Notes and panels over other apps | A short note on top of your other windows, with the app's name on it, or a separate panel.                                                                                |
| Game controllers                 | The buttons, sticks and triggers of your controllers, also while you play elsewhere, and their rumble.                                                                    |
| State of the device              | Whether you use the device or locked it, the power and battery, the network, the screens, the colour scheme, and the media keys you press, which still reach your player. |

## See what runs now {#in-use}

While an app captures or acts, the Hearthscale icon in the tray carries a red dot, also while the Hearthscale window is closed. The Hearthscale button in the Windows taskbar carries a dot too. No app can hide them. Move the pointer onto the tray icon to see each app and what it uses, and select one of them in the tray icon's menu to open **Settings → Sensors**. **In use** lists each capture and watch with the time it started, and each reading and action for a few seconds after it. A panel appears in the list only while it is visible.

An app's note or panel never covers what Hearthscale asks you: while Hearthscale shows a request, a question such as a confirmation, or a system dialog, the notes and panels hide.

## Stop everything at once {#stop-all}

Switch on **Stop all sensors and actions**, or select **Stop all sensors and actions** in the tray icon's menu while an app captures or acts. Every capture, watch, typing and key press stops at once, every note and panel over your other apps closes, and every app's request is refused until you switch it off again. The app receives the reason.

## Keyboard access on Linux {#keyboard-access}

On Linux, hotkeys and the keys that apps press need your password once, for a system rule that lets your programs read the keyboard and send keys. To remove the rule, select **Remove** next to **Keyboard access** in **Settings → Sensors**, then enter your password. You are asked again only when you record new keys for a hotkey. Removing the Debian package removes the rule too.

After Hearthscale is removed, remove the rule in a terminal, then restart the device:

```sh
sudo rm /etc/udev/rules.d/70-hearthscale-input.rules
```

## What each device can do {#computers}

Settings lists each device that has a Hearthscale window open, with **Available**, **Partly available** or **Not available** for each sensor. Move the pointer onto the question mark to see why a sensor is not available, or which part of it is not. The device whose window was last in front serves every request.

| System  | What is not available                                                                                                                                                                     |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linux   | Game controllers and the sound of other apps. On Wayland, the screen, windows of other apps and the program in front. Of the state of the device, the lock, the power and the media keys. |
| Windows | The text you select in other programs.                                                                                                                                                    |

The sound of other apps needs Windows 10 version 2004 or later, and no app hears Hearthscale's own programs.

## The log {#log}

**Log** lists every use, newest first: the newest 500 starts and stops of captures and watches, and the newest 500 readings, actions and refusals. Readings and actions never push a start or a stop out of the log. An action shows how many characters it typed or which keys it pressed, never the text. Move the pointer onto the question mark of a row to see the reason for a stop or a refusal.
