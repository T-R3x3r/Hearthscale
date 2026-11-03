import { useEffect, useState } from 'react';
import { SettingsButton, InfoRow, Modal, SettingsCard, SettingsSection } from '@hearthscale/ui';
import { get, post } from './daemon.ts';
import { host } from './host.ts';

const filename = (path: string) => path.split(/[\\/]/).at(-1) ?? path;

/** A language model another app keeps on this computer. */
interface Found {
  app: string;
  path: string;
  name: string;
  sizeBytes: number;
  linked?: string;
}

export function ModelImport({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: () => void;
}) {
  const [path, setPath] = useState<string | null>(null);
  const [projector, setProjector] = useState<string | null>(null);
  const [picking, setPicking] = useState<'model' | 'projector' | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [found, setFound] = useState<Found[] | null>(null);
  const [linking, setLinking] = useState<string | null>(null);
  const busy = pending || picking !== null || linking !== null;

  useEffect(() => {
    void get<Found[]>('/local/models/elsewhere')
      .then(setFound)
      .catch((error: unknown) => {
        setFound([]);
        setFailure(error instanceof Error ? error.message : String(error));
      });
  }, []);

  const link = async (model: Found) => {
    setLinking(model.path);
    setFailure(null);
    try {
      await post('/local/models/link', { path: model.path });
      onImported();
      onClose();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      setLinking(null);
    }
  };

  const choose = async (kind: 'model' | 'projector') => {
    setPicking(kind);
    setFailure(null);
    try {
      const chosen = await host().pickModelFile(kind === 'projector');
      if (!chosen) return;
      if (kind === 'model') {
        setPath(chosen);
        setProjector(null);
      } else setProjector(chosen);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      setPicking(null);
    }
  };

  const importModel = async () => {
    if (!path) return;
    setPending(true);
    setFailure(null);
    try {
      await post('/local/models/import', { path, ...(projector ? { projector } : {}) });
      onImported();
      onClose();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      title="Import model"
      width={600}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="hs-scroll hs-model-settings-body">
        <p className="hs-model-settings-note">
          Copy a local GGUF model into your library. The original files stay unchanged. For a split
          model, choose its first shard and keep every shard in the same folder.
        </p>
        <SettingsCard>
          <InfoRow
            title="Model file"
            sub={path ? filename(path) : 'Choose a GGUF model from this computer.'}
            value={
              <SettingsButton
                disabled={busy}
                onClick={() => void choose('model')}
                label={picking === 'model' ? 'Choosing…' : path ? 'Change file' : 'Choose GGUF'}
              />
            }
          />
          <InfoRow
            title="Vision projector"
            sub={
              projector
                ? filename(projector)
                : 'Optional. Add the matching projector for a vision model.'
            }
            value={
              <span className="hs-model-browser-line">
                <SettingsButton
                  disabled={busy || !path}
                  onClick={() => void choose('projector')}
                  label={
                    picking === 'projector'
                      ? 'Choosing…'
                      : projector
                        ? 'Change projector'
                        : 'Choose projector'
                  }
                />
                {projector && (
                  <SettingsButton disabled={busy} onClick={() => setProjector(null)}>
                    Remove
                  </SettingsButton>
                )}
              </span>
            }
          />
        </SettingsCard>
        {found && found.length > 0 && (
          <>
            <SettingsSection>Models in other apps</SettingsSection>
            <SettingsCard>
              {found.map((model) => (
                <InfoRow
                  key={model.path}
                  title={`${model.name} (${model.app})`}
                  help={`Runs from ${model.path}, with no copy.`}
                  value={
                    model.linked ? (
                      <span className="hs-model-browser-line">In your library</span>
                    ) : (
                      <SettingsButton
                        disabled={busy}
                        onClick={() => void link(model)}
                        label={linking === model.path ? 'Adding…' : 'Use in place'}
                      />
                    )
                  }
                />
              ))}
            </SettingsCard>
          </>
        )}
        {failure && (
          <p className="hs-settings-note hs-model-error" role="alert">
            {failure}
          </p>
        )}
      </div>
      <div className="hs-model-settings-footer" data-single="true">
        <SettingsButton disabled={busy} onClick={onClose}>
          Cancel
        </SettingsButton>
        <SettingsButton disabled={busy || !path} onClick={() => void importModel()}>
          {pending ? 'Checking files…' : 'Import'}
        </SettingsButton>
      </div>
    </Modal>
  );
}
