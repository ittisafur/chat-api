import request from 'supertest';
import { afterAll, afterEach, expect, it, vi } from 'vitest';
import { app } from '../src/app';
import logger from '../src/config/logger';
import { prisma } from '../src/lib/prisma';
import { newUser } from './helpers';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(() => prisma.$disconnect());

it('keeps the account when the email fails, and logs neither the key nor the link', async () => {
  vi.stubEnv('BREVO_API_KEY', 'secret-key');
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
  const logged = vi.spyOn(logger, 'error');

  const user = newUser();
  const res = await request(app).post('/api/auth/register').send(user).expect(201);
  expect(res.body.message).toContain('could not be sent');

  const { verifyToken } = await prisma.user.findUniqueOrThrow({ where: { email: user.email } });
  const output = JSON.stringify(logged.mock.calls);
  expect(output).toContain('Brevo responded with 401');
  expect(output).not.toContain('secret-key');
  expect(output).not.toContain(verifyToken);
});
