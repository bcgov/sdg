import { describe, expect, it } from 'vitest';

import { answerArgs, parseReconcileArgs, USAGE } from './reconcile.js';

describe('authz-reconcile arguments', () => {
  it.each([
    ['no arguments', [], { mode: 'run', repair: null }],
    ['--help', ['--help'], { mode: 'help' }],
    ['-h', ['-h'], { mode: 'help' }],
    ['--repair', ['--repair'], { mode: 'run', repair: { force: false, maxRemovals: 10, pendingOnly: false } }],
    [
      '--repair --max-removals 3 --force',
      ['--repair', '--max-removals', '3', '--force'],
      { mode: 'run', repair: { force: true, maxRemovals: 3, pendingOnly: false } },
    ],
    [
      '--repair --pending-only',
      ['--repair', '--pending-only'],
      { mode: 'run', repair: { force: false, maxRemovals: 10, pendingOnly: true } },
    ],
  ])('Should read %s', (_case, argv, expected) => {
    expect(parseReconcileArgs(argv)).toEqual(expected);
  });

  it.each([
    ['an unknown flag', ['--fix'], "Unknown option '--fix'"],
    ['a positional argument', ['console-admin'], "Unexpected argument 'console-admin'"],
    ['--force without --repair', ['--force'], '--force, --max-removals and --pending-only need --repair'],
    ['--pending-only without --repair', ['--pending-only'], '--force, --max-removals and --pending-only need --repair'],
    ['--pending-only with --force', ['--repair', '--pending-only', '--force'], '--pending-only fixes no drift'],
    [
      '--pending-only with --max-removals',
      ['--repair', '--pending-only', '--max-removals', '3'],
      '--pending-only fixes no drift',
    ],
    ['a --max-removals that is not a whole number', ['--repair', '--max-removals', 'ten'], 'must be a whole number'],
  ])('Should call %s invalid, naming it', (_case, argv, problem) => {
    const parsed = parseReconcileArgs(argv);
    expect(parsed.mode).toBe('invalid');
    expect(parsed).toMatchObject({ problem: expect.stringContaining(problem) });
  });

  it('Should print the usage to stdout and exit 0 for --help', () => {
    const out: string[] = [];
    const err: string[] = [];

    expect(answerArgs({ mode: 'help' }, { out: (line) => out.push(line), err: (line) => err.push(line) })).toBe(0);
    expect(out).toEqual([USAGE]);
    expect(err).toEqual([]);
  });

  it('Should print the problem and the usage to stderr and exit 2 for a bad argument', () => {
    const out: string[] = [];
    const err: string[] = [];
    const parsed = parseReconcileArgs(['--fix']);
    if (parsed.mode !== 'invalid') throw new Error('expected an invalid parse');

    expect(answerArgs(parsed, { out: (line) => out.push(line), err: (line) => err.push(line) })).toBe(2);
    expect(out).toEqual([]);
    expect(err).toEqual([`authz-reconcile: ${parsed.problem}\n\n${USAGE}`]);
    expect(err[0]).toContain("Unknown option '--fix'");
  });
});
