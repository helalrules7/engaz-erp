import { readFileSync } from 'node:fs';
import { openAdminClient } from './client';
import { demoPlanSchema, failureCode, PlanFailure, runPlan } from './plan';

const USAGE = `Usage (ENGAZ_API_URL, ENGAZ_ADMIN_EMAIL and ENGAZ_ADMIN_PASSWORD in the environment, never on the command line):
  pnpm --filter @engaz/admin admin apply <plan.json>                 projects, users, cash boxes; each new password shows once
  pnpm --filter @engaz/admin admin devices                           the company's devices
  pnpm --filter @engaz/admin admin assign-box <box-id> <device-code> the device that pays out of that box (spec 5.4)`;

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required\n${USAGE}`);
  return value;
}

const [command, ...args] = process.argv.slice(2);
if (command !== 'apply' && command !== 'devices' && command !== 'assign-box') {
  console.error(USAGE);
  process.exit(2);
}
const client = await openAdminClient(env('ENGAZ_API_URL').replace(/\/+$/, ''), env('ENGAZ_ADMIN_EMAIL'), env('ENGAZ_ADMIN_PASSWORD'));
try {
  if (command === 'apply') {
    const file = args[0];
    if (!file) throw new Error(USAGE);
    const plan = demoPlanSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
    try {
      const report = await runPlan(client, plan);
      console.error('Each password below shows once: hand it to its user and keep no copy.');
      console.log(JSON.stringify(report, null, 2));
    } catch (error) {
      if (!(error instanceof PlanFailure)) throw error;
      // What was created exists on the server: print it (passwords included) so nothing is lost, then fail.
      console.error('The plan stopped partway. Everything created so far is below (each password shows once); fix the cause and apply only the rest.');
      console.log(JSON.stringify({ ...error.report, failed: failureCode(error.cause) }, null, 2));
      process.exitCode = 1;
    }
  } else if (command === 'devices') {
    for (const device of await client.listDevices()) {
      console.log([device.code, device.kind, device.displayName, device.revokedAt ? 'revoked' : 'active', device.lastSeenAt ?? 'never'].join('\t'));
    }
  } else {
    const [boxId, code] = args;
    if (!boxId || !code) throw new Error(USAGE);
    const device = (await client.listDevices()).find((candidate) => candidate.code === code && candidate.revokedAt === null);
    if (!device) throw new Error(`No active device ${code}`);
    await client.setCashBoxOwner(boxId, device.id);
    console.log(`cash box ${boxId} -> ${code}`);
  }
} finally {
  await client.close().catch(() => undefined);
}
