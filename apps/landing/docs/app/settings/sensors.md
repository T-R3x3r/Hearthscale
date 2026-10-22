---
title: Sensors and actions
description: See which apps hear, see or type on your computer, stop them all at once, and read the log of every use.
---

Some apps use your computer's sensors or act on other programs. Each app names what it uses before you install it, such as **Hears your microphone** or **Types into other apps**. Open **Settings > Sensors** to see what runs now and what each app did.

## What an app can use {#what-apps-use}

| Sensor or action         | What the app gets                                                                      |
| ------------------------ | -------------------------------------------------------------------------------------- |
| Microphone               | What your microphone hears, also while you work in other windows.                      |
| Sound the computer plays | The sound of other programs, such as a call.                                           |
| Screen                   | Pictures of your screen, or of a part of it.                                           |
| What other programs show | The program and the window in front, the selected text, the clipboard and the pointer. |
| Typing into other apps   | It types, pastes or presses keys in the program in front.                              |

## See what runs now {#in-use}

While an app captures or acts, a mark shows in the rail. No app can hide it. Move the pointer onto the mark to see the app and what it uses, and select it to open **Settings > Sensors**. **In use** lists each capture and watch with the time it started.

## Stop everything at once {#stop-all}

Switch on **Stop all sensors and actions**. Every capture and watch stops at once, and every app's request is refused until you switch it off again. The app hears why its capture stopped.

## What each computer can do {#computers}

Settings lists each computer whose window serves the sensors, with **Available** or **Not available** for each sensor. Move the pointer onto the question mark to see why one is not available. The computer whose window was last in front serves every request.

| System  | What is not available                                                                                               |
| ------- | ------------------------------------------------------------------------------------------------------------------- |
| Linux   | On Wayland, the screen, the program in front and typing into other apps.                                            |
| Windows | The sound the computer plays, the selected text, the program in front and typing into other apps are not built yet. |
| macOS   | The sound the computer plays, the selected text, the program in front and typing into other apps are not built yet. |

On Linux, the sound the computer plays comes from the monitor device of PulseAudio or PipeWire.

## The log {#log}

**Log** lists the newest 500 uses, newest first: each start and stop, each reading, each action and each refusal. An action shows how many characters it typed or which keys it pressed, never the text. Move the pointer onto the question mark of a row to see the reason for a stop or a refusal.
