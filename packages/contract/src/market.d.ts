/**
 * The marketplace (`docs/launch/13-marketplace.md`): one catalogue of four
 * kinds — an app, a plugin, a connector and a theme — the categories a
 * listing may name, the payment kinds it discloses, and the theme
 * manifest with the lint every theme sheet must pass. The api writes the
 * catalogue, the daemon and the client read it, and the packer, the
 * scanner and the client all validate a theme through the one parser and
 * the one lint here.
 */
import type { ConnectorConfig } from './platform.ts';
/** What an app or a plugin is for: one to three per listing, from this
 *  list and no other. */
export declare const CATEGORIES: {
    readonly chat: "Chat and assistants";
    readonly writing: "Writing";
    readonly coding: "Coding and developer tools";
    readonly research: "Research and knowledge";
    readonly notes: "Notes and documents";
    readonly productivity: "Productivity and tasks";
    readonly communication: "Communication";
    readonly data: "Data and spreadsheets";
    readonly finance: "Finance";
    readonly design: "Design and images";
    readonly audio: "Audio and music";
    readonly video: "Video";
    readonly games: "Games";
    readonly education: "Education";
    readonly health: "Health";
    readonly lifestyle: "Lifestyle";
    readonly automation: "Automation";
    readonly utilities: "Utilities";
};
export type Category = keyof typeof CATEGORIES;
export declare const CATEGORY_NAMES: Category[];
/** How many categories one listing may name. */
export declare const MAX_CATEGORIES = 3;
/** What a listing discloses about money, never a price: nothing is paid,
 *  something behind it is, or the whole of it is. */
export declare const PAYMENT_KINDS: readonly ["free", "optional", "paid"];
export type PaymentKind = (typeof PAYMENT_KINDS)[number];
export declare const PAYMENT_LABELS: Record<PaymentKind, string>;
/** Checks a manifest's `categories` and `payment` fields in place; throws
 *  with the reason on the first violation. Both are optional on a
 *  manifest, and a listing requires both. */
export declare function checkListingFields(m: Record<string, unknown>): void;
/** What every listed artifact carries: one release on the publisher's
 *  own repository, and the pictures and text that live beside it at the
 *  release tag. */
interface MarketArtifactBase {
    id: string;
    name: string;
    version: string;
    description: string;
    payment: PaymentKind;
    author: string;
    homepage: string;
    /** GitHub's SPDX id for the repository's licence, or "Other". */
    license: string;
    /** The asset on the publisher's release. */
    url: string;
    sha256: string;
    bytes: number;
    /** An `https:` address at the release tag, or a `data:image/svg+xml` or
     *  `data:image/png` one on a seed row. */
    icon: string;
    /** `https:` addresses at the release tag, at most five. */
    screenshots: string[];
    /** The README's `https:` address at the release tag. */
    readme: string;
    source: {
        repo: string;
        publisher: string;
        firstPublished: string;
        /** The build on GitHub's runner matched the asset. `repo` names the
         *  source repository where it is public. */
        verified?: {
            repo?: string;
            at: string;
        };
    };
    /** When the entry was first listed, and when this version's release was
     *  published. */
    publishedAt: string;
    updatedAt: string;
    /** Drawn large above the grid; written by an admin. */
    featured?: true;
}
/** An app or a plugin: one release artifact, and every consent fact the
 *  enable card would ask for. `kind` is computed from the manifest, and
 *  `facts` is `consentedFacts` of it, so the browse card cannot promise
 *  less than the installer enables. */
export interface MarketPackageEntry extends MarketArtifactBase {
    kind: 'app' | 'plugin';
    api: number;
    categories: Category[];
    facts: string[];
}
/** A theme: a folder of sheets the client installs into its own themes
 *  directory, with no facts and no api major. */
export interface MarketThemeEntry extends MarketArtifactBase {
    kind: 'theme';
    /** Which axes the folder supplies. */
    theme: {
        shape: boolean;
        light: boolean;
        dark: boolean;
        icons: boolean;
        font: boolean;
    };
}
/** A connector: no artifact and no repository behind it, so it carries a
 *  `ConnectorConfig` template instead. `enabled` is not on it — the
 *  Install click is the consent, and nothing is written into
 *  `connectors.json` until then. */
export interface MarketConnectorEntry {
    kind: 'connector';
    id: string;
    name: string;
    description: string;
    homepage: string;
    config: Omit<ConnectorConfig, 'id' | 'enabled'>;
    /** Hearthscale's own editorial row: there is no repository behind it and
     *  no release to date. */
    source: {
        publisher: string;
    };
    featured?: true;
}
/** One row of the catalogue. Ids are global across the four kinds. */
export type MarketEntry = MarketPackageEntry | MarketThemeEntry | MarketConnectorEntry;
/** What one artifact may unpack to and how many entries it may hold. The
 *  installer and the scanner both read these from inside the unzip filter,
 *  because a matching hash says nothing about what the bytes expand to. */
export declare const ARCHIVE_LIMITS: {
    readonly bytes: number;
    readonly entries: 2000;
};
/** Whether an archive entry's name reaches outside the folder it is
 *  unpacked into: a parent step, an absolute path, or a drive. */
export declare function escapingPath(name: string): boolean;
/** The sheets a theme folder may hold, each worn on its own axis. */
export declare const THEME_SHEETS: readonly ["theme.css", "light.css", "dark.css"];
/** The folders a theme may hold beside its sheets. */
export declare const THEME_FOLDERS: readonly ["icons", "fonts"];
export interface ThemeManifest {
    /** Equals the folder name. */
    id: string;
    name: string;
    /** Semver, shown and never interpreted. */
    version: string;
    description: string;
    author?: string;
    payment?: PaymentKind;
}
/** Parses and validates a theme's `manifest.json`; throws with the
 *  reason on the first violation. */
export declare function parseThemeManifest(value: unknown): ThemeManifest;
/** Every problem in one sheet, each naming the file and the line. */
export declare function lintThemeSheet(file: string, css: string): string[];
export {};
//# sourceMappingURL=market.d.ts.map