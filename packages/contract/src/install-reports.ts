/**
 * Install reports: what the Windows installer of Hearthscale or Hearthscale
 * Server sends to hearthscale.com when an installation fails and the person
 * presses Send report on its failure card. A report names no person and no
 * file. The installer mirrors these types by hand, and the api's
 * `POST /api/install-reports` takes them. A string with no bound of its own
 * below holds at most 500 characters, a list at most 64 entries, and every
 * number is a whole number of at least 0.
 */

export const INSTALL_REPORT_FORMAT = 1;

export interface InstallReport {
  /** The api refuses a format it does not read. */
  format: typeof INSTALL_REPORT_FORMAT;
  /** The product the installer installs. */
  product: 'hearthscale' | 'server';
  /** The installer's version. */
  installer: string;
  /** The release the feed named, once the installer read it. */
  release: string | null;
  /** The stage that failed: lowercase letters and `-`, at most 40. */
  stage: string;
  /** The failure's sentence as the card showed it, at most 2000
   *  characters. */
  message: string;
  system: InstallSystem;
  /** The version of the Visual C++ runtime Windows has registered. */
  vcRuntime: string | null;
  libraries: InstallLibrary[];
  /** The runtimes as the Server states them; empty when no Server
   *  answered. */
  runtimes: InstallRuntime[];
}

export interface InstallSystem {
  windows: string;
  arch: 'x64' | 'arm64';
  /** The processor's model name. */
  cpu: string;
  memoryMib: number;
  /** Where it was read. */
  freeDiskMib: number | null;
  gpus: InstallGpu[];
}

export interface InstallGpu {
  name: string;
  /** The driver's version, where Windows reports one. */
  driver: string | null;
}

/** A library file as found: a DLL of one machine type, a file that does
 *  not read as one, or no file. */
export type LibraryState = '64-bit' | '32-bit' | 'arm64' | 'damaged' | 'missing';

/** One library file, in the Windows system folder and in folders of the
 *  system path. */
export interface InstallLibrary {
  name: string;
  system32: LibraryState;
  path: { folder: string; state: LibraryState }[];
}

export interface InstallRuntime {
  name: string;
  build: string;
  selected: boolean;
  installed: boolean;
  state: string;
  /** Why the runtime cannot run, where it cannot. */
  reason: string | null;
  /** Why its install failed, where it failed. */
  installError: string | null;
}
