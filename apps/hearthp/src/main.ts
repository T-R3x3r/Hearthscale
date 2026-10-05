/**
 * The `hearthscale` command: one entry for the daemon and the CLI.
 * `serve` runs the daemon in the foreground; the commands that run alone
 * read files or build packages; every other command is a client of the
 * running daemon, found through the discovery file of the data root.
 *
 *   hearthscale serve [--data-root <dir>] [--port <n>] [--dev]   run the daemon
 *   hearthscale stop                                     drain and stop the daemon
 *   hearthscale doctor                                   the daemon, its apps, providers and engine
 *   hearthscale authority                                tail the authority log
 *   hearthscale model role <kind> [card]                 read or set the card a kind runs on
 *   hearthscale level [app] [level] [--confirm]          read or set an app's permission level
 *   hearthscale account [link|unlink|cancel]             the account link and the account's computers
 *   hearthscale connector login <id>                     sign an http connector in with no window
 *   hearthscale chat <text>                              one completion on the chat role
 *   hearthscale dev [dir]                                build and dev-link a project, rebuilding on change
 *   hearthscale logs [app]                               follow the daemon's local log
 *   hearthscale pack [dir]                               the release zips, the tag and the consent facts
 *   hearthscale publish [dir]                            pack, tag, push and create the GitHub release
 *   hearthscale import <dir>                             the app.json of an OpenAI plugin folder
 *   hearthscale sandbox status|setup                     the fence's probe; the one elevated step
 *   hearthscale fsck                                     check and repair a data root, alone
 */
import { resolve } from 'node:path';
import { startDaemon } from './boot/boot.ts';
import { account } from './commands/account.ts';
import { DataRootBusyError } from './boot/lock.ts';
import { platformDataRoot } from './boot/paths.ts';
import { authority } from './commands/authority.ts';
import { chat } from './commands/chat.ts';
import { connectorLogin } from './commands/connector.ts';
import { withDaemon } from './commands/daemon.ts';
import { dev } from './commands/dev.ts';
import { doctor } from './commands/doctor.ts';
import { importPlugin } from './commands/import.ts';
import { level } from './commands/level.ts';
import { logs } from './commands/logs.ts';
import { modelRole } from './commands/model.ts';
import { packFolder } from './commands/pack.ts';
import { publish } from './commands/publish.ts';
import { sandbox } from './commands/sandbox.ts';
import { fsck } from './commands/fsck.ts';

const USAGE =
  'usage: hearthscale <serve [--data-root <dir>] [--port <n>] [--dev] | stop | doctor | authority | model role <kind> [card] | level [app] [level] [--confirm] | account [link|unlink|cancel] | connector login <id> | chat <text> | dev [dir] | logs [app] | pack [dir] | publish [dir] | import <dir> | sandbox status|setup | fsck>';

/** The switches that take no value. */
const SWITCHES = new Set(['dev', 'confirm']);

/** `--name value` pairs, `--switch` words and the positional words of a
 *  command line. */
function parseArgs(argv: string[]): {
  flags: Map<string, string>;
  switches: Set<string>;
  words: string[];
} {
  const flags = new Map<string, string>();
  const switches = new Set<string>();
  const words: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg.startsWith('--')) {
      const name = arg.slice(2);
      if (SWITCHES.has(name)) {
        switches.add(name);
        continue;
      }
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) throw new Error(`${arg} needs a value`);
      flags.set(name, value);
      i++;
    } else {
      words.push(arg);
    }
  }
  return { flags, switches, words };
}

async function serve(argv: string[]): Promise<void> {
  const { flags, switches, words } = parseArgs(argv);
  if (words.length > 0) throw new Error(USAGE);
  const port = flags.has('port') ? Number(flags.get('port')) : 0;
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`--port ${flags.get('port')} is not a port`);
  }
  const dataRoot = flags.has('data-root') ? resolve(flags.get('data-root')!) : platformDataRoot();
  let daemon;
  try {
    daemon = await startDaemon({ dataRoot, port, dev: switches.has('dev') });
  } catch (error) {
    if (error instanceof DataRootBusyError) {
      console.error(`refused: ${error.holder}`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }
  console.log(`hearthp listening on 127.0.0.1:${daemon.port}`);
  console.log(`data root ${daemon.dataRoot}`);
  const stop = () => {
    console.log('closing');
    void daemon.close().then(
      () => process.exit(0),
      (error: unknown) => {
        console.error(error instanceof Error ? error.message : String(error));
        process.exit(1);
      },
    );
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  await new Promise<never>(() => {});
}

const [, , command, ...rest] = process.argv;
// A chat's text may hold the word "help", so only the switches count
// among a command's words.
const helpSwitches = new Set(['--help', '-h']);

try {
  if (
    command === undefined ||
    command === 'help' ||
    helpSwitches.has(command) ||
    rest.some((arg) => helpSwitches.has(arg))
  ) {
    console.log(USAGE);
  } else {
    await run(command, rest);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}

async function run(command: string, rest: string[]): Promise<void> {
  switch (command) {
    case 'serve':
      await serve(rest);
      break;
    case 'stop':
      await withDaemon(platformDataRoot(), async ({ client }) => {
        await client.shutdown();
        console.log('the daemon is closing');
      });
      break;
    case 'doctor':
      await doctor(platformDataRoot());
      break;
    case 'authority':
      await authority(platformDataRoot());
      break;
    case 'model':
      if (rest[0] !== 'role' || !rest[1])
        throw new Error('usage: hearthscale model role <kind> [card]');
      await modelRole(platformDataRoot(), rest[1], rest[2]);
      break;
    case 'level': {
      const { switches, words } = parseArgs(rest);
      await level(platformDataRoot(), words[0], words[1], switches.has('confirm'));
      break;
    }
    case 'account':
      await account(platformDataRoot(), rest[0]);
      break;
    case 'connector':
      if (rest[0] !== 'login' || !rest[1])
        throw new Error('usage: hearthscale connector login <id>');
      await connectorLogin(platformDataRoot(), rest[1]);
      break;
    case 'chat':
      await chat(platformDataRoot(), rest.join(' '));
      break;
    case 'dev':
      await dev(platformDataRoot(), resolve(rest[0] ?? '.'));
      break;
    case 'logs':
      await logs(platformDataRoot(), rest[0]);
      break;
    case 'pack':
      await packFolder(resolve(rest[0] ?? '.'));
      break;
    case 'publish':
      await publish(resolve(rest[0] ?? '.'));
      break;
    case 'import':
      if (rest.length !== 1) throw new Error('usage: hearthscale import <dir>');
      await importPlugin(resolve(rest[0]!));
      break;
    case 'sandbox':
      await sandbox(platformDataRoot(), rest[0]);
      break;
    case 'fsck':
      await fsck(platformDataRoot());
      break;
    default:
      console.log(USAGE);
      process.exitCode = 1;
  }
}
