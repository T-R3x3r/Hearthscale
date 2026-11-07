import { useEffect, useState, type ReactNode } from 'react';
import type { ModelCatalog } from '@hearthscale/contract';
import {
  Button,
  InfoRow,
  LaptopGlyph,
  ListRow,
  Mark,
  ModelOffer,
  modelOfferRows,
  PublisherPicturesContext,
  Mono,
  SettingsButton,
  SettingsCard,
  shortKey,
  useCopy,
} from '@hearthscale/ui';

interface Asking {
  endpointId: string;
  name?: string;
}

interface Shown {
  name: string;
  endpointId: string;
  linked: boolean;
  linking: string | null;
  managed: boolean;
  asking: Asking[];
  catalog: Pick<ModelCatalog, 'models' | 'recommendations'>;
}

/** The picture this Server keeps of a publisher. */
const pictureOf = (_server: string | undefined, owner: string) =>
  `/setup/publishers/${encodeURIComponent(owner)}`;

async function call(path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    ...(body !== undefined && {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  const data: unknown = response.status === 204 ? null : await response.json();
  if (!response.ok) {
    const message = (data as { error?: { message?: string } } | null)?.error?.message;
    throw new Error(message ?? 'The Server did not answer. Try again.');
  }
  return data;
}

export function Setup() {
  const [shown, setShown] = useState<Shown | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState(false);

  useEffect(() => {
    let live = true;
    const read = () =>
      void call('/setup/state')
        .then((state) => {
          if (live) setShown(state as Shown);
        })
        .catch(() => {
          if (live) setError('The Server did not answer. This page tries again.');
        });
    read();
    const timer = setInterval(read, 2000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

  const act = async (path: string, body: unknown) => {
    setBusy(true);
    setError(null);
    try {
      return await call(path, body);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const link = async () => {
    const page = window.open('', '_blank');
    const answer = (await act('/setup/link', {})) as { url: string } | null;
    if (answer && page) page.location.href = answer.url;
    else page?.close();
  };

  const answer = async (endpointId: string, allow: boolean) => {
    await act(`/setup/requests/${endpointId}`, { allow });
  };

  if (!shown) {
    return (
      <Column title="Hearthscale Server">
        {!error && (
          <p className="site-tier-note" role="status">
            Loading…
          </p>
        )}
        <Failure error={error} />
      </Column>
    );
  }

  const id = <EndpointId id={shown.endpointId} />;

  if (shown.managed) {
    const { recommendations } = shown.catalog;
    const rows = modelOfferRows(shown.catalog);
    const untouched = rows.every(({ model }) => model.state === 'absent');
    const pulling = rows.some(({ model }) => model.state === 'downloading');
    return (
      <Column title={`${shown.name} is set up`}>
        <p className="site-tier-lead">
          {shown.linked
            ? 'It is linked to your Hearthscale account. Manage it from Hearthscale on any of your computers.'
            : 'Manage it from Hearthscale on the computer you allowed. Allow more computers there, in API & access.'}
        </p>
        {!skipped && rows.length > 0 && (untouched || pulling) && (
          <div className="site-account-part">
            <p className="site-tier-lead">Models for this computer</p>
            <PublisherPicturesContext value={pictureOf}>
              <ModelOffer
                rows={rows}
                onDownload={(ids) => void act('/setup/models', { ids })}
                onSkip={() => setSkipped(true)}
              />
            </PublisherPicturesContext>
          </div>
        )}
        {rows.length === 0 && recommendations?.problem && (
          <p className="site-tier-lead">{recommendations.problem}</p>
        )}
        <Failure error={error} />
        {id}
      </Column>
    );
  }

  if (shown.asking.length > 0) {
    return (
      <Column title="Allow your computer">
        <p className="site-tier-lead">
          These computers ask to use and manage this Server. Allow yours, and deny the rest.
        </p>
        <div className="site-account-part">
          <SettingsCard>
            {shown.asking.map((asking) => (
              <ListRow
                key={asking.endpointId}
                mark={<LaptopGlyph size={16} />}
                title={
                  <span>
                    {asking.name ?? 'A computer'} <Mono>{shortKey(asking.endpointId)}</Mono>
                  </span>
                }
                actions={
                  <>
                    <Button disabled={busy} onClick={() => void answer(asking.endpointId, false)}>
                      Deny
                    </Button>
                    <Button
                      variant="primary"
                      disabled={busy}
                      onClick={() => void answer(asking.endpointId, true)}
                    >
                      Allow
                    </Button>
                  </>
                }
              />
            ))}
          </SettingsCard>
        </div>
        <Failure error={error} />
      </Column>
    );
  }

  return (
    <Column title={shown.linking ? 'Waiting for approval' : `Set up ${shown.name}`}>
      <p className="site-tier-lead">
        {shown.linking
          ? 'Approve the link in the tab that opened. Then every computer on your account can use and manage this Server.'
          : 'Link this Server to your Hearthscale account. Every computer on your account can then use and manage it.'}
      </p>
      {shown.linking ? (
        <Button
          variant="primary"
          size="lg"
          onClick={() => window.open(shown.linking ?? '', '_blank')}
        >
          Open the page again
        </Button>
      ) : (
        <Button variant="primary" size="lg" disabled={busy} onClick={() => void link()}>
          Link to your account
        </Button>
      )}
      <Failure error={error} />
      <p className="site-or">or</p>
      <p className="site-tier-lead">
        To use it without an account, add it in Hearthscale under Settings, Providers, Add a
        computer, with this endpoint id. Then allow your computer here.
      </p>
      {id}
    </Column>
  );
}

function EndpointId({ id }: { id: string }) {
  const { copied, copy } = useCopy();
  return (
    <div className="site-account-part">
      <SettingsCard>
        <InfoRow
          title="Endpoint id"
          sub={id}
          value={
            <SettingsButton
              label={copied ? 'Copied' : 'Copy'}
              onClick={(event) => copy(id, event.currentTarget)}
            />
          }
        />
      </SettingsCard>
    </div>
  );
}

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="site-wrap site-signin">
      <div>
        <Mark width={72} height={56} />
      </div>
      <h1 className="site-tier-title">{title}</h1>
      <div className="site-signin-body">{children}</div>
    </section>
  );
}

function Failure({ error }: { error: string | null }) {
  return error ? (
    <p className="site-form-error" role="alert">
      {error}
    </p>
  ) : null;
}
