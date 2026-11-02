---
title: Sensors and actions
description: See which apps hear, see or type on your computer, stop them all at once, and read the log of every use.
---

Some apps use your computer's sensors or act on other programs. Each app names what it uses before you install it, such as **Uses your microphone** or **Types into your other programs**. Open **Settings → Sensors** to see what runs now and what each app did.

## What an app can use {#what-apps-use}

| Sensor or action                 | What the app gets                                                                                                                                                           |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Microphone                       | What your microphone hears, also while you work in other windows.                                                                                                           |
| Sound the computer plays         | The sound of other programs, such as a call.                                                                                                                                |
| Sound of other apps              | The sound of one program you name and the programs it started, such as a call program.                                                                                      |
| Screen                           | Pictures of one of your screens, or of a part of it.                                                                                                                        |
| Windows of other apps            | Pictures of one window of another program, until it closes.                                                                                                                 |
| Camera                           | Pictures from your camera.                                                                                                                                                  |
| What other programs show         | The program and the window in front, the selected text, the clipboard and the pointer.                                                                                      |
| Typing into other apps           | It types, pastes or presses keys in the program in front, never in a Hearthscale window.                                                                                    |
| Notes and panels over other apps | It shows a short note on top of your other windows, with the app's name on it, or a panel of its own.                                                                       |
| Game controllers                 | The buttons, sticks and triggers of your controllers, also while you play elsewhere, and their rumble.                                                                      |
| State of the computer            | Whether you use the computer or locked it, the power and battery, the network, the screens, the colour scheme, and the media keys you press, which still reach your player. |

## See what runs now {#in-use}

While an app captures or acts, the Hearthscale icon in the tray carries a red dot, also while the Hearthscale window is closed. The Hearthscale button in the Windows taskbar and its icon in the macOS Dock carry a dot too. No app can hide them. Move the pointer onto the tray icon to see each app and what it uses, and select one of them in the tray icon's menu to open **Settings → Sensors**. **In use** lists each capture and watch with the time it started, and each reading and action for a few seconds after it.

An app's note or panel never covers what Hearthscale asks you: while Hearthscale shows a request, a question such as a confirmation, or a system dialog, the notes and panels hide.

## Stop everything at once {#stop-all}

Switch on **Stop all sensors and actions**, or select **Stop all sensors and actions** in the tray icon's menu while an app captures or acts. Every capture, watch and typing stops at once, every note and panel over your other apps closes, and every app's request is refused until you switch it off again. The app hears why its capture stopped.

## What each computer can do {#computers}

Settings lists each computer that has a Hearthscale window open, with **Available**, **Partly available** or **Not available** for each sensor. Move the pointer onto the question mark to see why a sensor is not available, or which part of it is not. The computer whose window was last in front serves every request.

| System  | What is not available                                                                                                                                                                                                                                   |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linux   | Game controllers and the sound of other apps. On Wayland, the screen, windows of other apps, the program in front, typing into other apps and notes over them. Of the state of the computer, the lock, the power and the media keys.                    |
| Windows | Typing into other apps. Of what other programs show, only the clipboard and the pointer are available.                                                                                                                                                  |
| macOS   | Game controllers, the sound the computer plays, the sound of other apps, windows of other apps and typing into other apps. Of what other programs show, only the clipboard and the pointer are available. Of the state of the computer, the media keys. |

On Linux, the sound the computer plays comes from the monitor device of PulseAudio or PipeWire. On macOS, the microphone, the screen and the camera also need Hearthscale's permission in **Privacy & Security**. The sound of other apps needs Windows 10 version 2004 or later, and no app hears a program that runs Hearthscale or one of its parts.

## The log {#log}

**Log** lists every use, newest first: the newest 500 starts and stops of captures and watches, and the newest 500 readings, actions and refusals. Readings and actions never push a start or a stop out of the log. An action shows how many characters it typed or which keys it pressed, never the text. Move the pointer onto the question mark of a row to see the reason for a stop or a refusal.
