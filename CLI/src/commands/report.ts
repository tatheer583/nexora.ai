import fs from 'node:fs';
import path from 'node:path';
import type { BusinessService, OrchestratorService, UsageService } from '../../../Desktop/src/main/core-exports';
import type { CliResult } from './models';

export function handleReportCommand(
  business: BusinessService,
  usage: UsageService,
  orchestrator: OrchestratorService,
  workspaceId: string,
  timezone: string,
  opts: { outPath?: string },
  asJson: boolean,
): CliResult {
  try {
    const usageSummary = usage.getSummary({ workspaceId, range: 'all', timezone });
    const runs = orchestrator.listRuns(workspaceId, 20);
    const report = business.generateExecutiveReport(workspaceId, { usageSummary, runs });
    let savedPath: string | null = null;
    if (opts.outPath) {
      const target = path.resolve(opts.outPath);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, report.markdown, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
      savedPath = target;
    }
    if (asJson) {
      return {
        code: 0,
        stdout: JSON.stringify(
          {
            generatedAt: report.generatedAt,
            companyName: report.companyName,
            metrics: report.metrics,
            outPath: savedPath,
            markdown: savedPath ? undefined : report.markdown,
          },
          null,
          2,
        ) + '\n',
        stderr: '',
      };
    }
    if (savedPath) {
      return {
        code: 0,
        stdout: `Wrote verified Executive Operations Report for "${report.companyName}" to ${savedPath}\n`,
        stderr: '',
      };
    }
    return { code: 0, stdout: report.markdown, stderr: '' };
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    if (e?.code === 'EEXIST') {
      return { code: 1, stdout: '', stderr: 'Refusing to overwrite an existing report file. Choose a new --out path.\n' };
    }
    return { code: 1, stdout: '', stderr: `${String((err as Error)?.message || err)}\n` };
  }
}
