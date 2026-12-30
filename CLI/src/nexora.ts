#!/usr/bin/env node
/**
 * Nexora AI CLI
 * Wired directly to Nexora's real SQLite database, Employee Studio, Orchestrator,
 * Connector Detector, and Authoritative Usage Accounting Ledger.
 * Zero fabricated token counts, zero auto-sending, zero Codex invocations.
 */
import fs from 'node:fs';
import { runTeam } from './commands/team';
import { parseArgs } from 'node:util';
import os from 'node:os';
import path from 'node:path';
import {
  ACCOUNTING_ACCEPTANCE_FIXTURE,
  BusinessService,
  DesktopDatabase,
  OrchestratorService,
  SecretStore,
  DirectProviderAdapter,
  UsageService,
  updateWorkspaceAndProfile,
  detectAllConnectors,
  evaluateUpdateManifest,
  formatUsdExact,
  communityStatus,
  type UpdateManifest,
} from '../../Desktop/src/main/core-exports';
import { handleActivityCommand } from './commands/activity';
import {
  handleApprovalsDecide,
  handleApprovalsExport,
  handleApprovalsList,
  handleApprovalsShow,
} from './commands/approvals';
import { handleBackupCommand } from './commands/backup';
import { handleColabExport, handleColabImport, handleColabStatus } from './commands/colab';
import { handleCompanyCommand } from './commands/company';
import { handleFinanceAdd, handleFinanceSummary } from './commands/finance';
import { handleInboxCommand } from './commands/inbox';
import { handleKnowledgeAdd, handleKnowledgeList, handleKnowledgeRevoke } from './commands/knowledge';
import { handleModelsAdd, handleModelsList, handleModelsRemove, handleModelsToggle } from './commands/models';
import { assertSafeLocalPath } from './commands/pathGuard';
import { handleProjectsExport, handleProjectsList, handleProjectsUpdate, handleProjectsWin } from './commands/projects';
import { handleReportCommand } from './commands/report';
import { handleRunsCancel, handleRunsExport, handleRunsList } from './commands/runs';
import { handleSalesAdd, handleSalesDraft, handleSalesList } from './commands/sales';
import { handleWorkflowResume, handleWorkflowRun, handleWorkflowsList } from './commands/workflows';

// scripts/build.mjs injects the package version or the explicit release override.
declare const __NEXORA_CLI_VERSION__: string;
export const CLI_VERSION = __NEXORA_CLI_VERSION__;

export function resolveDbPath(overridePath?: string): string {
  if (overridePath) return assertSafeLocalPath(overridePath, '--db');
  if (process.env.NEXORA_DB_PATH) return assertSafeLocalPath(process.env.NEXORA_DB_PATH, 'NEXORA_DB_PATH');
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'Nexora AI Desktop', 'nexora-desktop.db');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'Nexora AI Desktop', 'nexora-desktop.db');
  }
  const xdg = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(xdg, 'Nexora AI Desktop', 'nexora-desktop.db');
}

// Parse before opening SQLite. A missing or duplicate --db must never
// silently select the user's normal workspace.
const commands: Record<string, string[]> = {
  init: ['company', 'timezone'], doctor: [], agents: [],
  models: ['connector', 'model', 'label', 'base-url', 'default'],
  colab: ['title', 'objective', 'runtime', 'out', 'in'],
  workflows: ['input', 'model-id', 'note'],
  runs: ['limit', 'out'],
  approvals: ['version', 'note', 'out'],
  inbox: [],
  sales: ['kind', 'title', 'buyer', 'country', 'industry', 'url', 'budget', 'deadline', 'eligibility', 'evidence'],
  projects: ['status', 'add-milestone', 'due', 'qa-note', 'out'],
  finance: ['kind', 'amount', 'currency', 'ref', 'note', 'project-id'],
  knowledge: ['scope', 'title', 'content', 'source'],
  report: ['out'],
  backup: ['out'],
  company: ['name', 'description', 'industry', 'website', 'auto-fill'],
  activity: ['limit'], run: ['demo', 'model-id'], status: [],
  usage: ['fixture'], license: [], update: ['check', 'manifest'],
};

function parseCommand(argv: string[]) {
  const booleans = new Set(['json', 'default', 'auto-fill', 'demo', 'fixture', 'check']);
  const options = Object.fromEntries(['json', 'db', ...Object.values(commands).flat()].map(name => [
    name, { type: booleans.has(name) ? 'boolean' as const : 'string' as const },
  ]));
  const { positionals: [cmd, ...rest], tokens } = parseArgs({
    args: argv, options, allowPositionals: true, tokens: true,
  });
  if (!Object.hasOwn(commands, cmd)) throw new Error('Unknown command. Run "nexora help".');
  const flags = new Map<string, string>();
  for (const token of tokens) {
    if (token.kind !== 'option') continue;
    const { name, value } = token;
    if (!['json', 'db', ...commands[cmd]].includes(name)) throw new Error('Unexpected --' + name + ' for ' + cmd + '.');
    if (flags.has(name)) throw new Error('Specify --' + name + ' only once.');
    if (value !== undefined && !value.trim()) throw new Error('Missing value for --' + name + '.');
    flags.set(name, value ?? 'true');
  }
  const [sub] = rest;
  if (cmd === 'models') {
    const edits = ['enable', 'disable', 'remove', 'delete'];
    if (edits.includes(sub)) {
      if (rest.length !== 2 || !rest[1].trim()) throw new Error('Specify one model ID or label.');
    } else if (rest.length > 1 || (sub && !['list', 'add'].includes(sub))) {
      throw new Error('Use models list, add, enable, disable or remove.');
    }
    if (sub !== 'add' && commands.models.some(f => flags.has(f))) throw new Error('Use models add to set options.');
  } else if (cmd === 'agents') {
    if (rest.length && !(sub === 'list' && rest.length === 1) &&
        !(['activate', 'deactivate', 'revoke'].includes(sub) && rest.slice(1).join(' ').trim())) {
      throw new Error('Use agents or agents activate|deactivate|revoke NAME.');
    }
  } else if (cmd === 'colab') {
    if (!sub || sub === 'status') {
      if (rest.length > 1 || commands.colab.some(f => flags.has(f))) throw new Error('Use colab status, colab export, or colab import --in FILE.json.');
    } else if (sub === 'export') {
      if (rest.length > 1 || flags.has('in')) throw new Error('Use colab export [--title T] [--objective O] [--runtime cpu|t4|l4] [--out FILE].');
      const runtime = flags.get('runtime');
      if (runtime && !['cpu', 't4', 'l4'].includes(runtime)) throw new Error('Choose --runtime cpu, t4 or l4.');
    } else if (sub === 'import') {
      if (rest.length > 1 || ['title', 'objective', 'runtime', 'out'].some(f => flags.has(f))) throw new Error('Use colab import --in FILE.json.');
    } else {
      throw new Error('Use colab status, colab export, or colab import --in FILE.json.');
    }
  } else if (cmd === 'workflows') {
    if (!sub || sub === 'list') {
      if (rest.length > 1 || commands.workflows.some(f => flags.has(f))) throw new Error('Use workflows list, workflows run [ID] --input TASK, or workflows resume RUN_ID [--note TEXT].');
    } else if (sub === 'run') {
      if (rest.length > 2 || flags.has('note')) throw new Error('Use workflows run [ID] --input TASK [--model-id ID].');
    } else if (sub === 'resume') {
      if (rest.length !== 2 || !rest[1].trim() || flags.has('input')) throw new Error('Use workflows resume RUN_ID [--note TEXT] [--model-id ID].');
    } else {
      throw new Error('Use workflows list, workflows run [ID] --input TASK, or workflows resume RUN_ID [--note TEXT].');
    }
  } else if (cmd === 'runs') {
    if (!sub || sub === 'list') {
      if (rest.length > 1 || flags.has('out')) throw new Error('Use runs [list] [--limit N], runs export RUN_ID [--out FILE], or runs cancel RUN_ID.');
    } else if (sub === 'export') {
      if (rest.length !== 2 || !rest[1].trim() || flags.has('limit')) throw new Error('Use runs export RUN_ID [--out FILE].');
    } else if (sub === 'cancel') {
      if (rest.length !== 2 || !rest[1].trim() || commands.runs.some(f => flags.has(f))) throw new Error('Use runs cancel RUN_ID.');
    } else {
      throw new Error('Use runs [list] [--limit N], runs export RUN_ID [--out FILE], or runs cancel RUN_ID.');
    }
  } else if (cmd === 'approvals') {
    if (!sub || sub === 'list') {
      if (rest.length > 1 || commands.approvals.some(f => flags.has(f))) throw new Error('Use approvals [list], show ID, approve|reject|snooze ID --version N, or export ID [--out FILE].');
    } else if (sub === 'show') {
      if (rest.length !== 2 || !rest[1].trim() || commands.approvals.some(f => flags.has(f))) throw new Error('Use approvals show ID.');
    } else if (['approve', 'reject', 'snooze'].includes(sub)) {
      if (rest.length !== 2 || !rest[1].trim() || flags.has('out')) throw new Error('Use approvals approve|reject|snooze ID --version N [--note TEXT].');
    } else if (sub === 'export') {
      if (rest.length !== 2 || !rest[1].trim() || flags.has('version') || flags.has('note')) throw new Error('Use approvals export ID [--out FILE].');
    } else {
      throw new Error('Use approvals [list], show ID, approve|reject|snooze ID --version N, or export ID [--out FILE].');
    }
  } else if (cmd === 'sales') {
    if (!sub || sub === 'list') {
      if (rest.length > 1 || commands.sales.some(f => flags.has(f))) throw new Error('Use sales [list], sales add ..., or sales draft OPP_ID.');
    } else if (sub === 'add') {
      if (rest.length !== 1) throw new Error('Use sales add --kind posted|prospect|inbound --title ... --buyer ... --country ... --evidence ....');
    } else if (sub === 'draft') {
      if (rest.length !== 2 || !rest[1].trim() || commands.sales.some(f => flags.has(f))) throw new Error('Use sales draft OPP_ID.');
    } else {
      throw new Error('Use sales [list], sales add ..., or sales draft OPP_ID.');
    }
  } else if (cmd === 'projects') {
    if (!sub || sub === 'list') {
      if (rest.length > 1 || commands.projects.some(f => flags.has(f))) throw new Error('Use projects [list], projects win OPP_ID, projects update ID ..., or projects export ID [--out FILE].');
    } else if (sub === 'win') {
      if (rest.length !== 2 || !rest[1].trim() || commands.projects.some(f => flags.has(f))) throw new Error('Use projects win OPP_ID.');
    } else if (sub === 'update') {
      if (rest.length !== 2 || !rest[1].trim() || flags.has('out')) throw new Error('Use projects update ID [--status S] [--add-milestone TITLE] [--due DUE] [--qa-note TEXT].');
    } else if (sub === 'export') {
      if (rest.length !== 2 || !rest[1].trim() || ['status', 'add-milestone', 'due', 'qa-note'].some(f => flags.has(f))) throw new Error('Use projects export ID [--out FILE].');
    } else {
      throw new Error('Use projects [list], projects win OPP_ID, projects update ID ..., or projects export ID [--out FILE].');
    }
  } else if (cmd === 'finance') {
    if (!sub || sub === 'summary') {
      if (rest.length > 1 || commands.finance.some(f => flags.has(f))) throw new Error('Use finance [summary] or finance add --kind ... --amount ... --ref ....');
    } else if (sub === 'add') {
      if (rest.length !== 1) throw new Error('Use finance add --kind receipt|expense|model_cost|invoice_draft --amount N --currency USD --ref R.');
    } else {
      throw new Error('Use finance [summary] or finance add --kind ... --amount ... --ref ....');
    }
  } else if (cmd === 'knowledge') {
    if (!sub || sub === 'list') {
      if (rest.length > 1 || ['title', 'content', 'source'].some(f => flags.has(f))) throw new Error('Use knowledge [list|search QUERY] [--scope S], knowledge add ..., or knowledge revoke DOC_ID.');
    } else if (sub === 'search') {
      if (rest.length < 2 || !rest.slice(1).join(' ').trim() || ['title', 'content', 'source'].some(f => flags.has(f))) throw new Error('Use knowledge search QUERY [--scope S].');
    } else if (sub === 'add') {
      if (rest.length !== 1) throw new Error('Use knowledge add --scope S --title T --content C [--source REF].');
    } else if (sub === 'revoke') {
      if (rest.length !== 2 || !rest[1].trim() || commands.knowledge.some(f => flags.has(f))) throw new Error('Use knowledge revoke DOC_ID.');
    } else {
      throw new Error('Use knowledge [list|search QUERY], knowledge add ..., or knowledge revoke DOC_ID.');
    }
  } else if (cmd === 'run') {
    if (flags.has('demo') && (rest.length || flags.has('model-id'))) throw new Error('Run --demo separately from an instruction or model.');
    if (!flags.has('demo') && !rest.join(' ').trim()) throw new Error('Provide an instruction or pass --demo.');
  } else if (rest.length) {
    throw new Error('Unexpected argument. Run "nexora help".');
  }
  return { cmd, rest, flags };
}


export function printHelp(): string {
  return [
    `Nexora AI CLI v${CLI_VERSION} — AI Workforce & Multi-Agent Operations`,
    '',
    'USAGE',
    '  nexora <command> [options]',
    '',
    'COMMANDS',
    '  nexora team --help               Independent work orders and local browser pairing',
    '  nexora --version                 Print the installed Nexora CLI version',
    '  nexora init [--company NAME]     Initialize a local Nexora workspace & 13 employee templates',
    '  nexora doctor [--json]           Check Node runtime, SQLite integrity, and local connectors',
    '  nexora agents [--json]           List AI employees, roles, tool counts, and active status',
    '  nexora agents activate|deactivate|revoke <NAME>  Manage an employee status',
    '  nexora models list [--json]      List user-added AI providers and models',
    '  nexora models add --connector X --model Y [--label L] [--base-url U]',
    '  nexora models enable|disable <ID> Toggle an added AI model on or off',
    '  nexora models remove <ID>        Remove local profile and its dedicated key only',
    '  nexora colab status [--json]     Show JSON exchange status (live Colab MCP on HOLD)',
    '  nexora colab export [--out FILE] Export job JSON for a separate runner',
    '  nexora colab import --in FILE.json  Import validated Colab result JSON',
    '  nexora workflows [--json]        List configured multi-agent workflows',
    '  nexora workflows run [ID] --input "TASK"  Offline workflow or --model-id ID for local Ollama',
    '  nexora workflows resume <RUN_ID> [--note TEXT]  Approve gate & continue paused run',
    '  nexora runs [list|export <ID>|cancel <ID>]  Inspect, export, or cancel runs',
    '  nexora inbox [--json]            Show Owner Review Inbox (pending approvals, gates, Colab, projects)',
    '  nexora approvals [list] [--json] List drafts waiting for manual owner approval',
    '  nexora approvals show <ID> [--json]  Inspect full proposal draft text and canonical price',
    '  nexora approvals approve|reject|snooze <ID> --version <N> [--note TEXT]',
    '  nexora approvals export <ID> [--out FILE]  Export an approved proposal as Markdown',
    '  nexora sales [list] [--json]     List posted opportunities, prospects, and inbound leads',
    '  nexora sales add --kind posted --title T --buyer B --country C --evidence E',
    '  nexora sales draft <OPP_ID>      Create or open a proposal draft for an opportunity',
    '  nexora projects [list] [--json]  List confirmed client delivery projects',
    '  nexora projects win <OPP_ID>     Confirm an open posted opportunity as a won project',
    '  nexora projects update <ID> [--status S] [--add-milestone T] [--due D]',
    '  nexora projects export <ID> [--out FILE]  Export project brief as Markdown',
    '  nexora finance [summary] [--json] Show multi-currency ledger totals (demo excluded)',
    '  nexora finance add --kind receipt|expense|model_cost|invoice_draft --amount N --currency USD --ref R',
    '  nexora knowledge [list|search Q] [--scope S]  Search scoped Company Memory',
    '  nexora knowledge add --scope S --title T --content C [--source REF]',
    '  nexora knowledge revoke <DOC_ID> Revoke a knowledge document',
    '  nexora report [--out FILE] [--json]  Generate factual Executive Operations Report',
    '  nexora backup --out FILE [--json]    Create a verified SQLite VACUUM backup',
    '  nexora company [--name N] [--description D] [--auto-fill]  View or update company profile',
    '  nexora activity [--limit N]      Show recent local workspace audit log entries',
    '  nexora run --demo                Run the labeled offline Dubai restaurant fixture workflow',
    '  nexora run "<instruction>"       Run offline, or use --model-id ID for local Ollama',
    '  nexora status [--json]           Show workspace status, leads, drafts, runs, and schedule',
    '  nexora usage [--fixture] [--json] Show token usage. --fixture uses an isolated sample ledger',
    '  nexora license [--json]          Inspect local community capabilities',
    '  nexora update --check --manifest FILE.json [--json]  Inspect local metadata only',
    '  nexora help                      Display this help reference',
    '',
    'GLOBAL OPTIONS',
    '  --db <path>                      Use an explicit SQLite database path (default: OS app-data)',
    '  --json                           Emit machine-readable JSON output',
    '',
    'SAFETY GUARANTEES',
    '  Zero auto-sending · Zero silent paid API fallback · Codex disabled · Manual owner approvals',
  ].join('\n');
}

export async function runCli(argv: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  if (
    argv.length === 0 ||
    argv[0] === 'help' ||
    argv[0] === '--help' ||
    argv[0] === '-h' ||
    (argv[0] !== 'team' && argv.length === 2 && (argv[1] === '--help' || argv[1] === '-h'))
  ) {
    return { code: 0, stdout: printHelp() + '\n', stderr: '' };
  }
  if ((argv.length === 1 && (argv[0] === '--version' || argv[0] === '-v')) || argv[0] === 'version') {
    return { code: 0, stdout: `nexora ${CLI_VERSION}\n`, stderr: '' };
  }

  if (argv.some(arg => /^--api-key(?:=|$)/i.test(arg))) {
    return { code: 1, stdout: '', stderr: 'Do not pass keys in arguments. Configure credentials in Desktop.\n' };
  }
  if (argv[0] === 'team') return runTeam(argv.slice(1));
  let parsed: ReturnType<typeof parseCommand>;
  try {
    parsed = parseCommand(argv);
  } catch (err) {
    // Native parse errors may include user-supplied data. Only return our own validation messages.
    const reason = err instanceof Error && !('code' in err) ? err.message : 'Invalid option or missing value. Run "nexora help".';
    return { code: 1, stdout: '', stderr: reason + '\n' };
  }
  const { cmd, rest, flags } = parsed;
  const asJson = flags.has('json');
  // Pure local metadata commands must never open, create, or seed a SQLite profile.
  if (cmd === 'license') {
    const result = communityStatus();
    if (asJson) {
      return { code: 0, stdout: JSON.stringify(result, null, 2) + '\n', stderr: '' };
    }
    const lines = [
      `Nexora local edition (${result.tier})`,
      `  Mode:                 ${result.mode}`,
      `  Status:               ${result.reason}`,
      `  Seats / Employees:    ${result.seats} seat · up to ${result.maxActiveEmployees} active employees`,
    ];
    return { code: 0, stdout: lines.join('\n') + '\n', stderr: '' };
  }

  // Local metadata inspection must not open a profile, contact a feed or install files.
  if (cmd === 'update') {
    const source = flags.get('manifest');
    if (!flags.has('check') ||
        !source || !source.endsWith('.json') || /^[\\/]{2}/.test(source) ||
        /^[a-z][a-z\d+.-]+:/i.test(source)) {
      return { code: 1, stdout: '', stderr: 'Updates are on hold. Use update --check --manifest FILE.json for local inspection only.\n' };
    }
    try {
      const absolute = path.resolve(source);
      const info = fs.lstatSync(absolute);
      if (!info.isFile() || info.size > 1024 * 1024) throw new Error('Invalid manifest file.');
      const manifest = JSON.parse(fs.readFileSync(absolute, 'utf8')) as UpdateManifest;
      const platform = process.platform === 'win32' ? 'cli-windows-zip' : 'cli-unix-tarball';
      const check = evaluateUpdateManifest(CLI_VERSION, manifest, platform);
      const displayed = asJson ? JSON.stringify(check, null, 2) : [
        'Local manifest for ' + platform,
        'Current version ' + check.currentVersion,
        'Manifest version ' + check.latestVersion,
        check.reason,
        'No publisher verification, network requests or installation.',
      ].join('\n');
      return { code: check.trusted ? 0 : 1, stdout: displayed + '\n', stderr: '' };
    } catch {
      return { code: 1, stdout: '', stderr: 'Could not read a local JSON manifest of at most 1 MiB.\n' };
    }
  }
  const fixture = cmd === 'usage' && flags.has('fixture');
  let dbPath: string;
  try {
    dbPath = fixture ? ':memory:' : resolveDbPath(flags.get('db'));
  } catch (err) {
    return { code: 1, stdout: '', stderr: `${String((err as Error)?.message || err)}\n` };
  }
  if (cmd === 'backup' && !fs.existsSync(dbPath)) {
    return {
      code: 1,
      stdout: '',
      stderr: 'Source workspace database does not exist. Specify an existing --db path or run "nexora init" first.\n',
    };
  }
  const db = new DesktopDatabase(dbPath, true);
  const secrets = new SecretStore(db, null);
  const usage = new UsageService(db);
  const business = new BusinessService(db);
  const orchestrator = new OrchestratorService(db, business, usage, secrets);
  orchestrator.registerAdapter(new DirectProviderAdapter('local_ollama', secrets));

  try {
    if (cmd === 'init') {
      const ws = db.ensureDefaultWorkspace();
      const updated = updateWorkspaceAndProfile(db, ws.id, {
        companyName: flags.get('company')?.trim() ?? ws.companyName,
        timezone: flags.get('timezone') ?? ws.timezone,
        onboardingCompleted: true,
        onboardingStep: 4,
      });
      const emps = business.ensureSeededEmployees(updated.id);
      const wfs = orchestrator.ensureSeededWorkflows(updated.id);
      const payload = {
        initialized: true,
        version: CLI_VERSION,
        dbPath,
        workspaceId: updated.id,
        companyName: updated.companyName,
        timezone: updated.timezone,
        employeesSeeded: emps.length,
        workflowsSeeded: wfs.length,
        autoSend: false,
      };
      const out = asJson
        ? JSON.stringify(payload, null, 2)
        : [
            `Initialized Nexora workspace "${updated.companyName}" (${updated.timezone})`,
            `Database:  ${dbPath}`,
            `Employees: ${emps.length} seeded (all inactive by default until reviewed)`,
            `Workflows: ${wfs.length} seeded (scheduled triggers disabled by default)`,
            'Safety:    Manual owner approval required · Zero auto-send',
          ].join('\n');
      return { code: 0, stdout: out + '\n', stderr: '' };
    }

    const ws = db.ensureDefaultWorkspace();
    business.ensureSeededEmployees(ws.id);
    orchestrator.ensureSeededWorkflows(ws.id);

    if (cmd === 'doctor') {
      const integrity = db.integrityCheck();
      const schemaVersion = db.getSchemaVersion();
      const connectors = await detectAllConnectors(ws.id, secrets);
      const payload = {
        cliVersion: CLI_VERSION,
        nodeVersion: process.version,
        platform: `${process.platform}/${process.arch}`,
        dbPath,
        sqliteIntegrityOk: integrity,
        schemaVersion,
        connectors: Object.fromEntries(
          Object.entries(connectors).map(([k, v]) => [
            k,
            {
              installed: v.installed,
              signedIn: v.signedIn,
              ready: v.ready,
              status: v.status,
              version: v.version ?? null,
            },
          ]),
        ),
      };
      if (asJson) {
        return { code: integrity ? 0 : 1, stdout: JSON.stringify(payload, null, 2) + '\n', stderr: '' };
      }
      const lines = [
        `Nexora Doctor (CLI v${CLI_VERSION} · Node ${process.version} · ${process.platform}/${process.arch})`,
        `SQLite: ${dbPath} | integrity=${integrity ? 'ok' : 'FAIL'} | schema=v${schemaVersion}`,
        '',
        'Connectors (passive local status — zero network probes or credential reads):',
      ];
      for (const [id, info] of Object.entries(connectors)) {
        lines.push(
          `  - ${id.padEnd(16)} installed=${String(info.installed).padEnd(5)} signedIn=${info.signedIn.padEnd(8)} ready=${String(info.ready).padEnd(5)} status=${info.status}${info.version ? ` (${info.version})` : ''}`,
        );
      }
      return { code: integrity ? 0 : 1, stdout: lines.join('\n') + '\n', stderr: '' };
    }

    if (cmd === 'agents') {
      if (['activate', 'deactivate', 'revoke'].includes(rest[0]) && rest.slice(1).join(' ').trim()) {
        const action = rest[0] as 'activate' | 'deactivate' | 'revoke';
        const query = rest.slice(1).join(' ').trim().toLowerCase();
        const employees = business.listEmployees(ws.id);
        const exact = employees.filter(e => e.name.toLowerCase() === query);
        const matches = exact.length ? exact : employees.filter(e => e.name.toLowerCase().includes(query));
        if (matches.length > 1) return { code: 1, stdout: '', stderr: 'Ambiguous employee. Use a unique full name.\n' };
        const [match] = matches;
        if (!match) {
          return { code: 1, stdout: '', stderr: `No employee matching "${query}". Run "nexora agents" to list all.\n` };
        }
        if (action === 'revoke') {
          const revoked = business.revokeEmployee(ws.id, match.id);
          const out = asJson
            ? JSON.stringify(revoked, null, 2)
            : `Revoked employee "${revoked.name}" (v${revoked.version}, all tool access halted).`;
          return { code: 0, stdout: out + '\n', stderr: '' };
        }
        if (action === 'activate' && match.revoked) {
          return {
            code: 1,
            stdout: '',
            stderr: `Cannot activate revoked employee "${match.name}". Review or restore first.\n`,
          };
        }
        const active = action === 'activate';
        const updated = business.updateEmployee(ws.id, match.id, { active }, `${active ? 'Activated' : 'Deactivated'} via nexora CLI`);
        const out = asJson
          ? JSON.stringify(updated, null, 2)
          : `${active ? 'Activated' : 'Deactivated'} employee "${updated.name}" (v${updated.version}, tools: ${updated.allowedTools.join(', ') || 'none'}).`;
        return { code: 0, stdout: out + '\n', stderr: '' };
      }
      const emps = business.listEmployees(ws.id);
      if (asJson) {
        return { code: 0, stdout: JSON.stringify(emps, null, 2) + '\n', stderr: '' };
      }
      const lines = [`AI Employees in "${ws.companyName}" (${emps.length} total):`];
      for (const e of emps) {
        const st = e.revoked ? 'revoked' : e.active ? 'active' : 'inactive';
        lines.push(
          `  - ${e.name.padEnd(24)} role=${e.systemRole.padEnd(9)} status=${st.padEnd(8)} tools=${String(e.allowedTools.length).padEnd(2)} v${e.version}`,
        );
      }
      return { code: 0, stdout: lines.join('\n') + '\n', stderr: '' };
    }

    if (cmd === 'run') {
      if (flags.has('demo')) {
        const res = orchestrator.runOwnerDubaiDemo(ws.id);
        if (asJson) {
          return { code: 0, stdout: JSON.stringify(res, null, 2) + '\n', stderr: '' };
        }
        const lines = [
          `Run ${res.run.id} (${res.run.status}) — [OFFLINE FIXTURE DEMO]`,
          `  Posted eligible projects: ${res.postedCount}`,
          `  Speculative prospects:    ${res.prospectCount} (kept separate)`,
          `  Closed notices rejected:  ${res.rejectedClosedCount}`,
          `  Duplicates skipped:       ${res.deduplicatedCount}`,
          `  Pending proposal drafts:  ${res.pendingDraftsCount} (waiting for owner approval)`,
          `  External messages sent:   ${res.externalMessagesSent}`,
        ];
        return { code: 0, stdout: lines.join('\n') + '\n', stderr: '' };
      }

      const instruction = rest.join(' ').trim();
      const userModelId = flags.get('model-id');
      const profile = userModelId ? db.getUserModel(ws.id, userModelId) : null;
      if (userModelId && !profile?.enabled) {
        return { code: 1, stdout: '', stderr: 'Select an enabled model ID from nexora models list.\n' };
      }
      if (profile && profile.connector !== 'local_ollama') {
        return { code: 1, stdout: '', stderr: 'This provider is on HOLD. Choose local Ollama or omit --model-id.\n' };
      }
      if (ws.globalPaused) return { code: 1, stdout: '', stderr: 'Emergency pause is active.\n' };
      const conv = orchestrator.createConversation(ws.id, {
        firstMessage: instruction,
        connector: profile?.connector ?? 'offline_fixture',
        model: profile?.modelId ?? 'offline-template',
      });
      try {
        const res = await orchestrator.sendChatInstruction({
          workspaceId: ws.id, conversationId: conv.id, content: instruction, userModelId,
          connector: 'offline_fixture', model: 'offline-template',
        });
        const out = asJson
          ? JSON.stringify({ runId: res.run.id, status: res.run.status, reply: res.assistantMessage.content }, null, 2)
          : `Run ${res.run.id} (${res.run.status} · ${res.run.executionHost})\n\n${res.assistantMessage.content}`;
        return { code: res.run.status === 'completed' ? 0 : 1, stdout: out + '\n', stderr: '' };
      } catch (err) {
        orchestrator.deleteConversation(ws.id, conv.id);
        throw err;
      }
    }

    if (cmd === 'status') {
      const emps = business.listEmployees(ws.id);
      const opps = business.listOpportunities(ws.id);
      const props = business.listProposals(ws.id);
      const realOpps = opps.filter((o) => !o.isDemoFixture);
      const demoOpps = opps.filter((o) => o.isDemoFixture);
      const realProps = props.filter((p) => !p.isDemoFixture);
      const demoProps = props.filter((p) => p.isDemoFixture);
      const runs = orchestrator.listRuns(ws.id, 5);
      const sched = business.getScheduleStatus(ws.id);
      const fin = business.getFinanceSummaryByCurrency(ws.id);
      const summarizeOpps = (list: typeof opps) => ({
        postedOpen: list.filter((o) => o.kind === 'posted' && o.status === 'open').length,
        prospects: list.filter((o) => o.kind === 'prospect').length,
        closedRejected: list.filter((o) => o.status === 'closed_rejected').length,
      });
      const summarizeProps = (list: typeof props) => ({
        pendingApproval: list.filter((p) => p.status === 'pending_approval').length,
        approvedManualOnly: list.filter((p) => p.status === 'approved_manual_only').length,
      });
      const payload = {
        workspace: { id: ws.id, companyName: ws.companyName, timezone: ws.timezone, globalPaused: ws.globalPaused },
        employees: { total: emps.length, active: emps.filter((e) => e.active && !e.revoked).length, revoked: emps.filter((e) => e.revoked).length },
        opportunities: summarizeOpps(opps),
        proposals: summarizeProps(props),
        real: {
          opportunities: summarizeOpps(realOpps),
          proposals: summarizeProps(realProps),
        },
        demoFixtures: {
          opportunities: summarizeOpps(demoOpps),
          proposals: summarizeProps(demoProps),
        },
        recentRuns: runs.length,
        schedule: sched,
        financeByCurrency: fin.byCurrency,
      };
      if (asJson) {
        return { code: 0, stdout: JSON.stringify(payload, null, 2) + '\n', stderr: '' };
      }
      const demoNote = demoOpps.length || demoProps.length
        ? ` (separate demo fixtures: ${demoOpps.length} opp, ${demoProps.length} proposal)`
        : '';
      const lines = [
        `Nexora Workspace Status — ${ws.companyName} (${ws.timezone})`,
        `  Emergency Pause:  ${ws.globalPaused ? 'PAUSED' : 'Active'}`,
        `  AI Employees:     ${payload.employees.active} active / ${payload.employees.total} total${payload.employees.revoked ? ` (${payload.employees.revoked} revoked)` : ''}`,
        `  Real Pipeline:    ${payload.real.opportunities.postedOpen} posted open · ${payload.real.opportunities.prospects} prospects · ${payload.real.proposals.pendingApproval} pending approval · ${payload.real.proposals.approvedManualOnly} approved${demoNote}`,
        `  Recent Runs:      ${payload.recentRuns}`,
        `  Scheduler:        ${sched.activeScheduler} (Next: ${sched.nextRunLabel})`,
      ];
      return { code: 0, stdout: lines.join('\n') + '\n', stderr: '' };
    }

    if (cmd === 'usage') {
      if (flags.has('fixture')) {
        for (const rule of Object.values(ACCOUNTING_ACCEPTANCE_FIXTURE.prices)) {
          usage.upsertPriceRule(rule);
        }
        usage.recordBatch(ACCOUNTING_ACCEPTANCE_FIXTURE.events.map((e) => ({ ...e, workspaceId: ws.id })), ws.timezone);
      }
      const summary = usage.getSummary({ workspaceId: ws.id, range: 'all', timezone: ws.timezone });
      if (asJson) {
        return { code: 0, stdout: JSON.stringify(fixture ? { ...summary, fixture: true } : summary, null, 2) + '\n', stderr: '' };
      }
      const lines = [
        ...(fixture ? ['[Offline usage fixture · sample data only]'] : []),
        `Nexora Usage Summary (${ws.companyName})`,
        `  Top Model Answer: ${summary.nexoraRuns.topModelAnswer}`,
        `  Nexora Runs:      ${summary.nexoraRuns.knownTokens.toLocaleString('en-US')} known tokens (${summary.nexoraRuns.unmeteredRequests}/${summary.nexoraRuns.totalRequests} unmetered)`,
      ];
      for (const m of summary.nexoraRuns.byModel) {
        const tok = m.knownTokens !== null ? m.knownTokens.toLocaleString('en-US') : 'Unknown';
        const cost = m.actualChargeUsd != null ? `${formatUsdExact(m.actualChargeUsd)} actual` : formatUsdExact(m.estimatedCostUsd);
        lines.push(`    - ${m.model.padEnd(20)} tokens=${tok.padEnd(10)} cost=${cost}`);
      }
      lines.push(
        `  Provider Totals:  ${summary.providerTotals.bySourceAndModel.map((p) => `${p.source}/${p.model}=${p.knownTokens.toLocaleString('en-US')} (${p.utcDate} UTC)`).join(', ') || 'None imported'}`,
      );
      lines.push(`  Colab Runtime:    ${summary.colabRuntime.totalMinutes} minutes (tracked separately from tokens)`);
      return { code: 0, stdout: lines.join('\n') + '\n', stderr: '' };
    }

    if (cmd === 'models') {
      const sub = rest[0] || 'list';
      if (sub === 'list') {
        return handleModelsList(db, secrets, ws.id, asJson);
      }
      if (sub === 'add') {
        return handleModelsAdd(
          db,
          secrets,
          ws.id,
          {
            label: flags.get('label'),
            connector: flags.get('connector'),
            modelId: flags.get('model'),
            baseUrl: flags.get('base-url'),
            isDefault: flags.has('default'),
          },
          asJson,
        );
      }
      if (sub === 'enable' || sub === 'disable') {
        const target = rest[1] || '';
        if (!target) return { code: 1, stdout: '', stderr: `Usage: nexora models ${sub} <id-or-label>\n` };
        return handleModelsToggle(db, ws.id, target, sub === 'enable', asJson);
      }
      if (sub === 'remove' || sub === 'delete') {
        const target = rest[1] || '';
        if (!target) return { code: 1, stdout: '', stderr: 'Usage: nexora models remove <id-or-label>\n' };
        return handleModelsRemove(db, secrets, ws.id, target, asJson);
      }
      return { code: 1, stdout: '', stderr: `Unknown models subcommand "${sub}". Try: list, add, enable, disable, remove.\n` };
    }

    if (cmd === 'colab') {
      const sub = rest[0] || 'status';
      if (sub === 'status') {
        return await handleColabStatus(db, usage, ws.id, asJson);
      }
      if (sub === 'export') {
        return handleColabExport(
          db,
          usage,
          ws.id,
          {
            title: flags.get('title'),
            objective: flags.get('objective'),
            runtime: flags.get('runtime'),
            outPath: flags.get('out'),
          },
          asJson,
        );
      }
      if (sub === 'import') {
        return handleColabImport(db, usage, ws.id, { inPath: flags.get('in') }, asJson);
      }
      return { code: 1, stdout: '', stderr: `Unknown colab subcommand "${sub}". Try: status, export, import.\n` };
    }

    if (cmd === 'workflows') {
      const sub = rest[0];
      if (sub === 'run') {
        const wfRef = rest[1] ?? '';
        return await handleWorkflowRun(
          orchestrator,
          ws.id,
          wfRef,
          { inputPrompt: flags.get('input'), userModelId: flags.get('model-id') },
          asJson,
        );
      }
      if (sub === 'resume') {
        return await handleWorkflowResume(
          orchestrator,
          ws.id,
          rest[1],
          { note: flags.get('note'), userModelId: flags.get('model-id') },
          asJson,
        );
      }
      return handleWorkflowsList(orchestrator, ws.id, asJson);
    }

    if (cmd === 'runs') {
      const sub = rest[0] || 'list';
      if (sub === 'list') {
        return handleRunsList(orchestrator, ws.id, flags.get('limit'), asJson);
      }
      if (sub === 'export') {
        return handleRunsExport(orchestrator, ws.id, rest[1], { outPath: flags.get('out') }, asJson);
      }
      if (sub === 'cancel') {
        return await handleRunsCancel(orchestrator, ws.id, rest[1], asJson);
      }
      return { code: 1, stdout: '', stderr: `Unknown runs subcommand "${sub}". Try: list, export, cancel.\n` };
    }

    if (cmd === 'inbox') {
      return handleInboxCommand(business, ws.id, asJson);
    }

    if (cmd === 'approvals') {
      const sub = rest[0] || 'list';
      if (sub === 'list') {
        return handleApprovalsList(business, ws.id, asJson);
      }
      if (sub === 'show') {
        return handleApprovalsShow(business, ws.id, rest[1], asJson);
      }
      if (sub === 'approve' || sub === 'reject' || sub === 'snooze') {
        const decision = sub === 'approve' ? 'approved' : sub === 'reject' ? 'rejected' : 'snoozed';
        return handleApprovalsDecide(
          business,
          ws.id,
          ws.role,
          { proposalId: rest[1], versionRaw: flags.get('version'), decision, note: flags.get('note') },
          asJson,
        );
      }
      if (sub === 'export') {
        return handleApprovalsExport(business, ws.id, { proposalId: rest[1], outPath: flags.get('out') }, asJson);
      }
      return { code: 1, stdout: '', stderr: `Unknown approvals subcommand "${sub}".\n` };
    }

    if (cmd === 'sales') {
      const sub = rest[0] || 'list';
      if (sub === 'list') {
        return handleSalesList(business, ws.id, asJson);
      }
      if (sub === 'add') {
        return handleSalesAdd(
          business,
          ws.id,
          ws.role,
          {
            kind: flags.get('kind'),
            title: flags.get('title'),
            buyer: flags.get('buyer'),
            country: flags.get('country'),
            industry: flags.get('industry'),
            url: flags.get('url'),
            budget: flags.get('budget'),
            deadline: flags.get('deadline'),
            eligibility: flags.get('eligibility'),
            evidence: flags.get('evidence'),
          },
          asJson,
        );
      }
      if (sub === 'draft') {
        return handleSalesDraft(business, ws.id, rest[1], ws.role, asJson);
      }
      return { code: 1, stdout: '', stderr: `Unknown sales subcommand "${sub}".\n` };
    }

    if (cmd === 'projects') {
      const sub = rest[0] || 'list';
      if (sub === 'list') {
        return handleProjectsList(business, ws.id, asJson);
      }
      if (sub === 'win') {
        return handleProjectsWin(business, ws.id, rest[1], ws.role, asJson);
      }
      if (sub === 'update') {
        return handleProjectsUpdate(
          business,
          ws.id,
          rest[1],
          ws.role,
          {
            status: flags.get('status'),
            addMilestone: flags.get('add-milestone'),
            due: flags.get('due'),
            qaNote: flags.get('qa-note'),
          },
          asJson,
        );
      }
      if (sub === 'export') {
        return handleProjectsExport(business, ws.id, rest[1], { outPath: flags.get('out') }, asJson);
      }
      return { code: 1, stdout: '', stderr: `Unknown projects subcommand "${sub}".\n` };
    }

    if (cmd === 'report') {
      return handleReportCommand(business, usage, orchestrator, ws.id, ws.timezone, { outPath: flags.get('out') }, asJson);
    }

    if (cmd === 'backup') {
      return handleBackupCommand(db, dbPath, { outPath: flags.get('out') }, asJson);
    }

    if (cmd === 'finance') {
      const sub = rest[0] || 'summary';
      if (sub === 'summary') {
        return handleFinanceSummary(business, ws.id, asJson);
      }
      if (sub === 'add') {
        return handleFinanceAdd(
          business,
          ws.id,
          ws.role,
          {
            kind: flags.get('kind'),
            amount: flags.get('amount'),
            currency: flags.get('currency'),
            ref: flags.get('ref'),
            note: flags.get('note'),
            projectId: flags.get('project-id'),
          },
          asJson,
        );
      }
      return { code: 1, stdout: '', stderr: `Unknown finance subcommand "${sub}".\n` };
    }

    if (cmd === 'knowledge') {
      const sub = rest[0] || 'list';
      if (sub === 'list') {
        return handleKnowledgeList(business, ws.id, { scope: flags.get('scope') }, asJson);
      }
      if (sub === 'search') {
        return handleKnowledgeList(business, ws.id, { query: rest.slice(1).join(' ').trim(), scope: flags.get('scope') }, asJson);
      }
      if (sub === 'add') {
        return handleKnowledgeAdd(
          business,
          ws.id,
          ws.role,
          {
            scope: flags.get('scope'),
            title: flags.get('title'),
            content: flags.get('content'),
            source: flags.get('source'),
          },
          asJson,
        );
      }
      if (sub === 'revoke') {
        return handleKnowledgeRevoke(business, ws.id, rest[1], ws.role, asJson);
      }
      return { code: 1, stdout: '', stderr: `Unknown knowledge subcommand "${sub}".\n` };
    }

    if (cmd === 'company') {
      return handleCompanyCommand(
        db,
        ws.id,
        {
          name: flags.get('name'),
          description: flags.get('description'),
          industry: flags.get('industry'),
          website: flags.get('website'),
          autoFill: flags.has('auto-fill'),
        },
        asJson,
      );
    }

    if (cmd === 'activity') {
      return handleActivityCommand(db, ws.id, flags.get('limit'), asJson);
    }

    return {
      code: 1,
      stdout: '',
      stderr: `Unknown command "${cmd}". Run "nexora help" to view available commands.\n`,
    };
  } finally {
    db.close();
  }
}

// Execute when invoked directly as a CLI binary (use process.exitCode to avoid Windows Node 24 libuv UV_HANDLE_CLOSING assertion)
const isDirect =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  /nexora(\.mjs|\.ts|\.cjs)?$/i.test(path.basename(process.argv[1]));

if (isDirect) {
  runCli(process.argv.slice(2))
    .then((res) => {
      if (res.stdout) process.stdout.write(res.stdout);
      if (res.stderr) process.stderr.write(res.stderr);
      process.exitCode = res.code;
    })
    .catch((err) => {
      process.stderr.write(`Error: ${String((err as Error)?.message || err)}\n`);
      process.exitCode = 1;
    });
}
