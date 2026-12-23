import { describe, expect, it } from 'vitest';
import {
  createServerApplication,
  createJobQueue,
  createCronScheduler,
  defineCron,
  defineJob,
  type RenderFabricInvalidationInput
} from '../src/index.js';

describe('Native Background Jobs & Cron (defineJob / defineCron)', () => {
  it('executes background jobs with retry and exponential backoff, records dead-letters, and invalidates paths', async () => {
    const invalidations: RenderFabricInvalidationInput[] = [];
    const queue = createJobQueue({
      concurrency: 2,
      onInvalidate: (inv) => {
        invalidations.push(inv);
      }
    });

    let attempts = 0;
    const emailJob = defineJob<{ email: string; subject: string }, { sent: boolean }>({
      name: 'send-email',
      retry: {
        maxAttempts: 3,
        backoff: 'exponential',
        initialDelayMs: 10,
        maxDelayMs: 50
      },
      invalidateTags: (payload) => [`email:${payload.email}`],
      invalidateQueries: ['email-logs'],
      invalidatePaths: ['/admin/emails', { path: '/dashboard', scope: 'page' }],
      handler: async () => {
        attempts += 1;
        if (attempts < 2) {
          throw new Error('SMTP connection transient error');
        }
        return { sent: true };
      }
    });

    queue.register(emailJob);
    const jobId = queue.enqueue(emailJob, { email: 'dev@vx.local', subject: 'Welcome' });
    expect(jobId).toBeDefined();

    await queue.drain();
    expect(attempts).toBe(2);
    expect(queue.deadLetters()).toHaveLength(0);

    expect(invalidations).toHaveLength(1);
    expect(invalidations[0]?.tags).toEqual(['email:dev@vx.local']);
    expect(invalidations[0]?.queries).toEqual(['email-logs']);
    expect(invalidations[0]?.paths).toEqual(['/admin/emails', { path: '/dashboard', scope: 'page' }]);
  });

  it('records dead-letter entry when job exceeds max retry attempts', async () => {
    const queue = createJobQueue({
      maxDeadLetters: 10
    });

    let tries = 0;
    const failingJob = defineJob<{ id: string }, void>({
      name: 'always-fails',
      retry: { maxAttempts: 2, backoff: 'fixed', initialDelayMs: 5 },
      handler: async () => {
        tries += 1;
        throw new Error('Permanent database fault');
      }
    });

    queue.register(failingJob);
    queue.enqueue(failingJob, { id: 'fail-1' });

    await queue.drain();
    expect(tries).toBe(2);
    const deadLetters = queue.deadLetters();
    expect(deadLetters).toHaveLength(1);
    expect(deadLetters[0]?.jobName).toBe('always-fails');
    expect(deadLetters[0]?.error).toBe('Permanent database fault');
  });

  it('executes cron schedules with retry, overlap prevention, and cache invalidation', async () => {
    const invalidations: RenderFabricInvalidationInput[] = [];
    let cronExecutions = 0;

    const hourlyCleanup = defineCron({
      name: 'hourly-cleanup',
      cron: '0 * * * *',
      preventOverlap: true,
      retry: { maxAttempts: 2, backoff: 'fixed', initialDelayMs: 5 },
      invalidateTags: ['temp-records'],
      invalidatePaths: ['/admin/storage'],
      handler: async () => {
        cronExecutions += 1;
      }
    });

    const scheduler = createCronScheduler({
      schedules: [hourlyCleanup],
      onInvalidate: (inv) => {
        invalidations.push(inv);
      }
    });

    // Tick at 14:00:00 (matches "0 * * * *")
    const date1 = new Date('2026-11-07T14:00:00.000Z');
    const fired1 = await scheduler.tick(date1);
    expect(fired1).toEqual(['hourly-cleanup']);
    expect(cronExecutions).toBe(1);

    // Immediate second tick in the same minute epoch does not double-fire
    const firedSameMinute = await scheduler.tick(date1);
    expect(firedSameMinute).toEqual([]);
    expect(cronExecutions).toBe(1);

    // Tick at 14:01:00 does not match "0 * * * *"
    const date2 = new Date('2026-11-07T14:01:00.000Z');
    const fired2 = await scheduler.tick(date2);
    expect(fired2).toEqual([]);
    expect(cronExecutions).toBe(1);

    expect(invalidations).toHaveLength(1);
    expect(invalidations[0]?.tags).toEqual(['temp-records']);
    expect(invalidations[0]?.paths).toEqual(['/admin/storage']);

    await scheduler.stop();
  });

  it('integrates background jobs and crons with createServerApplication and drains on shutdown', async () => {
    let jobRan = false;
    const testJob = defineJob<{ msg: string }, void>({
      name: 'app-job',
      handler: async () => {
        await new Promise((r) => setTimeout(r, 10));
        jobRan = true;
      }
    });

    let cronRan = false;
    const testCron = defineCron({
      name: 'app-cron',
      cron: '* * * * *',
      handler: async () => {
        cronRan = true;
      }
    });

    const app = createServerApplication({
      jobs: [testJob],
      crons: [testCron]
    });

    expect(app.jobQueue).toBeDefined();
    expect(app.cronScheduler).toBeDefined();

    const jobId = app.jobQueue.enqueue(testJob, { msg: 'run in app' });
    expect(jobId).toBeDefined();

    // Trigger cron tick
    const fired = await app.cronScheduler.tick(new Date('2026-11-07T14:00:00.000Z'));
    expect(fired).toContain('app-cron');
    expect(cronRan).toBe(true);

    // Shutdown drains all pending background jobs and stops the scheduler
    await app.shutdown?.();
    expect(jobRan).toBe(true);
  });
});
