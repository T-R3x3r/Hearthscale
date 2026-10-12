/**
 * The page a new tab opens on: an address field that opens what it names
 * in the person's browser, in place of this tab, or in the system's
 * browser while that is theirs, and the tools the tab can become, one line
 * each: a new page of the person's browser, then More tools, which unfolds
 * the surfaces apps place in a tab, those of the app on screen first. With
 * no app on the rail the page says so and points at the Marketplace.
 */
import { useState } from 'react';
import {
  Button,
  DotsGlyph,
  EmptyState,
  GlobeGlyph,
  LauncherRow,
  MarketGlyph,
  SettingsSearch,
  UiIcon,
} from '@hearthscale/ui';
import { SurfaceMark } from '../AppMark.tsx';
import { useShell } from '../context.ts';
import type { TabOffer } from '../panels.tsx';
import { appOpened } from '../telemetry.ts';
import { keepPageAddress } from '../web.tsx';
import type { TabContent } from '../workspace/model.ts';

/** This machine by name or address, with an optional port and path. */
const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[::1\])(:\d+)?([/?#]|$)/i;
/** A host with a port, with an optional path. */
const HOST_PORT = /^[^/?#]+:\d+([/?#]|$)/;

/** The page a typed line opens: an address with a scheme as typed, this
 *  machine over `http:`, another host over `https:`, and any other text
 *  as a search. */
function addressOf(typed: string): string {
  if (/^[a-z]+:\/\//i.test(typed)) return typed;
  if (!typed.includes(' ')) {
    if (LOOPBACK.test(typed)) return `http://${typed}`;
    if (typed.includes('.') || HOST_PORT.test(typed)) return `https://${typed}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(typed)}`;
}

export function Launcher({ tab }: { tab: string }) {
  const { platform, workspace, sessions, panels, keys, pages } = useShell();
  const [address, setAddress] = useState('');
  const [more, setMore] = useState(false);

  if (sessions.shellApps.length === 0) {
    return (
      <EmptyState icon={<UiIcon name="app" size={30} />} title="No apps yet">
        <span>Install your first app from the Marketplace.</span>
        <Button size="sm" icon={<MarketGlyph size={14} />} onClick={() => pages.openMarket()}>
          Marketplace
        </Button>
      </EmptyState>
    );
  }

  /** The launcher opens the app a tab's content belongs to. */
  const opened = (content: TabContent) => {
    if ('app' in content) appOpened(content.app, 'launcher', platform.apps);
  };

  /** A surface open in any tile comes forward in place of this tab. */
  const openOffer = (offer: TabOffer) => {
    appOpened(offer.app, 'launcher', platform.apps);
    const shown = panels.findTab((t) => t.app === offer.app && t.surface === offer.surface);
    if (shown) {
      workspace.closeTab(tab);
      workspace.activate(shown);
    } else {
      workspace.fill(tab, {
        kind: 'surface',
        app: offer.app,
        surface: offer.surface,
        title: offer.title,
      });
    }
  };
  const offerRow = (offer: TabOffer) => {
    const owner = platform.apps.find((a) => a.id === offer.app);
    return (
      <LauncherRow
        key={`${offer.app}/${offer.surface}`}
        icon={owner && <SurfaceMark app={owner} surface={offer.surface} size={16} />}
        label={offer.title}
        onClick={() => openOffer(offer)}
      />
    );
  };
  const own = panels.tabOffers.filter((o) => !o.other);
  const others = panels.tabOffers.filter((o) => o.other);

  return (
    <div className="hs-panel-start">
      <form
        className="hs-launcher-address"
        onSubmit={(e) => {
          e.preventDefault();
          const typed = address.trim();
          if (!typed) return;
          const url = addressOf(typed);
          const page = panels.browserTab();
          if (page) {
            opened(page);
            keepPageAddress(tab, url);
            workspace.fill(tab, page);
          } else void window.hearthscale.openExternal(url);
        }}
      >
        <SettingsSearch
          value={address}
          placeholder="Search or enter an address"
          onChange={setAddress}
        />
      </form>
      {panels.browser && (
        <LauncherRow
          icon={<GlobeGlyph className="hs-panel-muted-icon" size={16} />}
          label="New page"
          keys={keys.keyChip('tab.new')}
          onClick={() => {
            const page = panels.browserTab();
            if (!page) return;
            opened(page);
            workspace.fill(tab, page);
          }}
        />
      )}
      {panels.tabOffers.length > 0 && (
        <LauncherRow
          icon={<DotsGlyph className="hs-panel-muted-icon" size={16} />}
          label="More tools"
          onClick={() => setMore((m) => !m)}
        />
      )}
      {more && (
        <>
          {own.map(offerRow)}
          {others.length > 0 && <span className="hs-panel-start-heading">From other apps</span>}
          {others.map(offerRow)}
        </>
      )}
    </div>
  );
}
