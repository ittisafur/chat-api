import { randomUUID } from 'crypto';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { createGroup, newUser, password, signUpAndLogin } from './helpers';

afterAll(() => prisma.$disconnect());

describe('auth', () => {
  it('blocks login until the email is verified', async () => {
    const user = newUser();
    await request(app).post('/api/auth/register').send(user).expect(201);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: 'Email not verified' });
  });

  it('logs in a verified user without returning the password hash', async () => {
    const { email } = await signUpAndLogin();
    const res = await request(app).post('/api/auth/login').send({ email, password }).expect(200);

    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).not.toHaveProperty('password');
  });

  it('rejects a second account with the same email', async () => {
    const user = newUser();
    await request(app).post('/api/auth/register').send(user).expect(201);
    await request(app).post('/api/auth/register').send(user).expect(409);
  });

  it('says which fields are wrong', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...newUser(), email: 'nope', password: 'short' })
      .expect(400);

    const fields = res.body.errors.map((error: { field: string }) => error.field);
    expect(fields).toContain('email');
    expect(fields).toContain('password');
  });

  it('rejects a query object sent in place of an email', async () => {
    await request(app)
      .post('/api/auth/resend-verification')
      .send({ email: { contains: '@' } })
      .expect(400);
  });
});

describe('groups', () => {
  it('hides the member list from people outside the group', async () => {
    const [owner, outsider] = await Promise.all([signUpAndLogin(), signUpAndLogin()]);
    const groupId = await createGroup(owner.token);
    const url = `/api/users/groups/${groupId}/members`;

    await request(app).get(url).auth(outsider.token, { type: 'bearer' }).expect(403);

    const res = await request(app).get(url).auth(owner.token, { type: 'bearer' }).expect(200);
    expect(res.body.map((member: { id: string }) => member.id)).toEqual([owner.id]);
  });
});

describe('admin routes', () => {
  it('are closed to normal users and open to admins', async () => {
    const user = await signUpAndLogin();
    await request(app).get('/api/admin/users').expect(401);
    await request(app).get('/api/admin/users').auth(user.token, { type: 'bearer' }).expect(403);

    const email = `${randomUUID()}@example.com`;
    await prisma.admin.create({
      data: { email, password: await bcrypt.hash(password, 4), firstName: 'Ad', lastName: 'Min' },
    });
    const login = await request(app).post('/api/auth/login').send({ email, password }).expect(200);
    const res = await request(app)
      .get('/api/admin/users')
      .auth(login.body.token, { type: 'bearer' })
      .expect(200);

    expect(res.body[0]).not.toHaveProperty('password');
  });
});

describe('docs', () => {
  it('shows each audience its own routes', async () => {
    const paths = async (docs: string) =>
      (await request(app).get(`/api/docs/${docs}/swagger-ui-init.js`).expect(200)).text;

    const [user, admin] = await Promise.all([paths('user'), paths('admin')]);
    expect(user).toContain('/api/users/profile');
    expect(user).not.toContain('/api/admin/users');
    expect(admin).toContain('/api/admin/users');
  });
});
