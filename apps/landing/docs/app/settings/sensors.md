---
title: Sensors and actions
description: See which apps hear, see or type on your computer, stop them all at once, and read the log of every use.
---

Some apps use your computer's sensors or act on other programs. Each app names what it uses before you install it, such as **Hears your microphone** or **Types into other apps**. Open **Settings → Sensors** to see what runs now and what each app did.

## What an app can use {#what-apps-use}

| Sensor or action         | What the app gets                                                                      |
| ------------------------ | -------------------------------------------------------------------------------------- |
| Microphone               | What your microphone hears, also while you work in other windows.                      |
| Sound the computer plays | The sound of other programs, such as a call.                                           |
| Screen                   | Pictures of your main screen, or of a part of it.                                      |
| What other programs show | The program and the window in front, the selected text, the clipboard and the pointer. |
| Typing into other apps   | It types, pastes or presses keys in the program in front.                              |
| Notes over other apps    | It shows a short note on top of your other windows, with the app's name on it.         |

## See what runs now {#in-use}

While an app captures or acts, a mark shows in the rail, and the Hearthscale icon in the tray carries a red dot, also while the Hearthscale window is closed. No app can hide them. Move the pointer onto the mark or the tray icon to see each app and what it uses, and select the mark to open **Settings → Sensors**. **In use** lists each capture and watch with the time it started, and each reading and action for a few seconds after it.

An app's note never covers a request you answer: while Hearthscale shows one, the notes hide.

## Stop everything at once {#stop-all}

Switch on **Stop all sensors and actions**, or select **Stop all sensors and actions** in the tray icon's menu while an app captures or acts. Every capture, watch and typing stops at once, every note hides, and every app's request is refused until you switch it off again. The app hears why its capture stopped.

## What each computer can do {#computers}

Settings lists each computer that has a Hearthscale window open, with **Available**, **Partly available** or **Not available** for each sensor. Move the pointer onto the question mark to see why a sensor is not available, or which part of it is not. The computer whose window was last in front serves every request.

| System  | What is not available                                                                                                                   |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Linux   | On Wayland, the screen, the program in front, typing into other apps and notes over them.                                               |
| Windows | The sound the computer plays and typing into other apps. Of what other programs show, only the clipboard and the pointer are available. |
| macOS   | The sound the computer plays and typing into other apps. Of what other programs show, only the clipboard and the pointer are available. |

On Linux, the sound the computer plays comes from the monitor device of PulseAudio or PipeWire. On macOS, the microphone and the screen also need Hearthscale's permission in **Privacy & Security**.

## The log {#log}

**Log** lists every use, newest first: the newest 500 starts and stops of captures and watches, and the newest 500 readings, actions and refusals. Readings and actions never push a start or a stop out of the log. An action shows how many characters it typed or which keys it pressed, never the text. Move the pointer onto the question mark of a row to see the reason for a stop or a refusal.
