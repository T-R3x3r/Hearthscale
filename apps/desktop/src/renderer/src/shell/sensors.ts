/**
 * The window's part of the sensors: it reports this computer when it
 * attaches, when it comes to the front and when a device comes or goes;
 * runs each request the platform sends it, the microphone and the sound
 * the computer plays here and the rest in the main process; and keeps
 * what runs now, which the rail's indicator and Settings read. It tells
 * the main process what runs, for the tray, and the stop of all sensors,
 * which ends what the main process runs; and whether the window shows a
 * request, during which the apps' notes stay out of sight.
 */
import { useEffect, useState } from 'react';
import { ClientError } from '@hearthscale/client';
import type { Ability, PlatformEvent, SensorRequest, SensorsState } from '@hearthscale/contract';
import { client } from '../platform.ts';
import type { PlatformState } from './platform.ts';
import { remoteMessage } from './remote-error.ts';
import { sensingWords } from './words.ts';
import { capture, loudness, pcm16, RATE } from './sound.ts';

/** About half a second of sound at `RATE`. */
const PART = 8_000;
/** A stretch of 20 ms louder than this counts as a voice. */
const VOICE_DBFS = -45;
const VOICE_STRETCH = 320;

/** How PulseAudio and PipeWire name the device that carries the sound the
 *  computer plays. */
const MONITOR = /^Monitor of /;

export interface SensorsWindow {
  /** What runs now, the switch and the computers; null before the first
   *  reading. */
  state: SensorsState | null;
}

function voiced(samples: Float32Array): boolean {
  for (let at = 0; at < samples.length; at += VOICE_STRETCH) {
    if (loudness(samples.subarray(at, at + VOICE_STRETCH)) > VOICE_DBFS) return true;
  }
  return false;
}

/** 16-bit little-endian PCM in base64. */
function pcmOf(samples: Float32Array): string {
  const bytes = new Uint8Array(pcm16(samples).buffer);
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(text);
}

/** Opens the microphone or the device that carries the sound the
 *  computer plays, sends its parts, and answers how to stop it. */
async function openSound(request: SensorRequest): Promise<() => void> {
  const id = String(request.args.capture);
  let deviceId: string | undefined;
  if (request.args.source === 'capture.system-sound') {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const monitor = devices.find((d) => d.kind === 'audioinput' && MONITOR.test(d.label));
    if (!monitor) throw new Error('No device carries the sound this computer plays.');
    deviceId = monitor.deviceId;
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      ...(deviceId && { deviceId: { exact: deviceId } }),
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
  let seq = 0;
  let ended = false;
  let stopCapture = () => {};
  const end = (reason?: string) => {
    if (ended) return;
    ended = true;
    stopCapture();
    for (const track of stream.getTracks()) track.stop();
    if (reason) void client.sensors.chunk(id, { kind: 'ended', reason }).catch(() => {});
  };
  const send = (part: Float32Array) => {
    void client.sensors
      .chunk(id, {
        kind: 'audio',
        seq,
        pcm: pcmOf(part),
        rate: RATE,
        level: loudness(part),
        voice: voiced(part),
      })
      .catch((e: unknown) => {
        if (e instanceof ClientError && e.status === 404) end();
      });
    seq += 1;
  };
  try {
    stopCapture = await capture(stream, PART, send);
  } catch (e) {
    for (const track of stream.getTracks()) track.stop();
    throw e;
  }
  for (const track of stream.getTracks()) {
    track.addEventListener('ended', () => end('The device stopped.'));
  }
  return () => end();
}

/** What the page finds of the sound devices, over the main process's
 *  report. */
async function refined(abilities: Ability[]): Promise<Ability[]> {
  const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
  const inputs = devices.filter((d) => d.kind === 'audioinput');
  return abilities.map((one) => {
    if (!one.available) return one;
    if (one.sensor === 'capture.microphone' && !inputs.some((d) => !MONITOR.test(d.label))) {
      return { sensor: one.sensor, available: false, reason: 'This computer has no microphone.' };
    }
    if (one.sensor === 'capture.system-sound' && !inputs.some((d) => MONITOR.test(d.label))) {
      return {
        sensor: one.sensor,
        available: false,
        reason: 'No device carries the sound this computer plays.',
      };
    }
    return one;
  });
}

export function useSensors({ platform }: { platform: PlatformState }): SensorsWindow {
  const [state, setState] = useState<SensorsState | null>(null);
  const { subscribeTurn, daemon, apps, asks } = platform;
  const instance = daemon?.kind === 'running' ? daemon.instanceId : null;
  const asking = asks.length > 0;

  useEffect(() => {
    if (!state) return;
    const nameOf = (id: string) => apps.find((a) => a.id === id)?.manifest.name ?? id;
    window.hearthscale.sensors.shown({
      stopped: state.stopped,
      uses: sensingWords(state.active, nameOf),
    });
  }, [state, apps]);

  useEffect(() => window.hearthscale.coverOverlays(asking), [asking]);

  useEffect(() => {
    if (!instance) return;
    const sounds = new Map<string, () => void>();
    const refresh = () => void client.sensors.get().then(setState, () => {});
    const report = async () => {
      const base = await window.hearthscale.sensors.report();
      await client.sensors.report({ ...base, abilities: await refined(base.abilities) });
    };
    const perform = async (request: SensorRequest): Promise<unknown> => {
      const capture = String(request.args.capture);
      const source = request.args.source;
      if (
        request.op === 'capture.start' &&
        (source === 'capture.microphone' || source === 'capture.system-sound')
      ) {
        sounds.set(capture, await openSound(request));
        return null;
      }
      const sound = sounds.get(capture);
      if (request.op === 'capture.stop' && sound) {
        sound();
        sounds.delete(capture);
        return null;
      }
      return window.hearthscale.sensors.perform(request);
    };
    const off = subscribeTurn((event: PlatformEvent) => {
      if (event.type === 'sensors.request') {
        const request = event.request;
        void perform(request)
          .then(
            (value) => client.sensors.answer(request.id, { value: value ?? null }),
            (e: unknown) => client.sensors.answer(request.id, { error: remoteMessage(e) }),
          )
          .catch(() => {
            // The platform times the request out and reports for us.
          });
      } else if (event.type === 'sensors.changed' || event.type === 'resync') {
        refresh();
      }
    });
    const again = () => void report().catch(() => {});
    again();
    refresh();
    window.addEventListener('focus', again);
    navigator.mediaDevices.addEventListener('devicechange', again);
    return () => {
      off();
      window.removeEventListener('focus', again);
      navigator.mediaDevices.removeEventListener('devicechange', again);
      for (const stop of sounds.values()) stop();
    };
  }, [subscribeTurn, instance]);

  return { state };
}
