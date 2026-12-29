import { randomUUID } from 'crypto';
import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';

// A new one each run that still meets the password rules
export const password = randomUUID().replace('-', '!aA1');

export const newUser = () => ({
  firstName: 'Test',
  lastName: 'User',
  email: `${randomUUID()}@example.com`,
  password,
  country: 'Bangladesh',
});

// Goes through the real sign-up, email verification and login flow
export const signUpAndLogin = async () => {
  const user = newUser();
  await request(app).post('/api/auth/register').send(user).expect(201);

  const { id, verifyToken } = await prisma.user.findUniqueOrThrow({ where: { email: user.email } });
  await request(app).get('/api/auth/verify-email').query({ token: verifyToken }).expect(200);

  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: user.email, password })
    .expect(200);

  return { id, email: user.email, token: login.body.token as string };
};

export const createGroup = async (token: string) => {
  const res = await request(app)
    .post('/api/users/groups')
    .auth(token, { type: 'bearer' })
    .send({ name: 'Test group' })
    .expect(201);

  return res.body.id as string;
};
