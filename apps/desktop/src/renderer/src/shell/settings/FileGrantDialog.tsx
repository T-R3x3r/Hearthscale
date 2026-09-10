import { useEffect, useState } from 'react';
import { isPlugin, type AppCatalogEntry } from '@hearthscale/contract';
import { SelectionDialog, Toggle, UiIcon } from '@hearthscale/ui';
import { AppIcon } from '../../appIcons.tsx';
import { createGrant, listApps } from '../../api.ts';

export function FileGrantDialog({
  paths,
  onChanged,
  onClose,
}: {
  paths: string[];
  onChanged: () => void;
  onClose: () => void;
}) {
  const [apps, setApps] = useState<AppCatalogEntry[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [write, setWrite] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void listApps()
      .then((catalog) => {
        if (live) setApps(catalog.sort((a, b) => a.manifest.name.localeCompare(b.manifest.name)));
      })
      .catch((error: unknown) => {
        if (live) setError(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, []);

  const grant = async () => {
    if (saving || selected.length === 0) return;
    setSaving(true);
    setError(null);
    const capability = write ? 'fs.write' : 'fs.read';
    const failures: string[] = [];
    const pending: string[] = [];
    for (const id of selected) {
      try {
        for (const path of paths) {
          await createGrant({
            principal: { kind: 'app', id },
            capability,
            subject: path,
            label: `${write ? 'Read and write' : 'Read only'}: ${path}`,
          });
        }
      } catch (error) {
        pending.push(id);
        failures.push(
          `${apps.find((app) => app.manifest.id === id)?.manifest.name ?? id}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    onChanged();
    setSaving(false);
    if (failures.length === 0) onClose();
    else {
      setSelected(pending);
      setError(failures.join('\n'));
    }
  };

  return (
    <SelectionDialog
      title="Grant access"
      description={paths.join('\n')}
      options={apps.map(({ manifest }) => ({
        id: manifest.id,
        name: manifest.name,
        icon: (
          <AppIcon
            manifest={manifest}
            size={20}
            mark={<UiIcon name={isPlugin(manifest) ? 'plugin' : 'app'} size={20} />}
          />
        ),
      }))}
      selected={selected}
      onChange={setSelected}
      action="Grant access"
      onSubmit={() => void grant()}
      onCancel={onClose}
      busy={saving}
      emptyMessage={loading ? 'Loading apps and plugins...' : 'No apps or plugins installed.'}
      error={error}
    >
      <div className="hs-selection-controls">
        <span>{write ? 'Read and write' : 'Read only'}</span>
        <Toggle aria-label="Allow editing" checked={write} onChange={setWrite} disabled={saving} />
      </div>
    </SelectionDialog>
  );
}
