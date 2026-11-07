import { InfoRow, SettingsSelect } from './settings.js';

const UNLOAD: { value: string; label: string }[] = [
  { value: 'server', label: 'As the Server does' },
  { value: 'never', label: 'Never' },
  { value: '0', label: 'At once' },
  { value: '120', label: 'After 2 minutes' },
  { value: '300', label: 'After 5 minutes' },
  { value: '600', label: 'After 10 minutes' },
  { value: '900', label: 'After 15 minutes' },
  { value: '3600', label: 'After 1 hour' },
];

/** Longer than a computer stays on. */
const NEVER_SECONDS = 10 * 365 * 24 * 3600;

/**
 * Where a resident speech model runs and how long it stays loaded while idle, as
 * rows of a settings card.
 * @category Models
 */
export function ModelHardwareRows({
  hardware,
  unloadSeconds,
  devices,
  onHardware,
  onUnload,
}: {
  hardware: string | undefined;
  unloadSeconds: number | undefined;
  /** The graphics devices its runtime can name. */
  devices: { id: string; name: string }[];
  onHardware: (hardware: string | undefined) => void;
  onUnload: (seconds: number | undefined) => void;
}) {
  return (
    <>
      <InfoRow
        id="speech-hardware"
        title="Hardware"
        help="Automatic uses the graphics card. If that fails, the same recording runs on the processor."
        value={
          <SettingsSelect
            label="Hardware"
            value={hardware ?? 'automatic'}
            options={[
              { value: 'automatic', label: 'Automatic' },
              { value: 'cpu', label: 'Processor' },
              ...devices.map((device) => ({ value: device.id, label: device.name })),
            ]}
            onPick={(value) => onHardware(value === 'automatic' ? undefined : value)}
          />
        }
      />
      <InfoRow
        id="speech-unload"
        title="Unload the model"
        value={
          <SettingsSelect
            label="Unload the model"
            value={
              unloadSeconds === undefined
                ? 'server'
                : unloadSeconds >= NEVER_SECONDS
                  ? 'never'
                  : String(unloadSeconds)
            }
            options={UNLOAD}
            onPick={(value) =>
              onUnload(
                value === 'server' ? undefined : value === 'never' ? NEVER_SECONDS : Number(value),
              )
            }
          />
        }
      />
    </>
  );
}
