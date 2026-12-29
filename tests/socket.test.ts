import { AddressInfo } from 'net';
import request from 'supertest';
import { io, Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { app, httpServer } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { createGroup, signUpAndLogin } from './helpers';

let url: string;
const sockets: Socket[] = [];

beforeAll(async () => {
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
});

afterEach(() => sockets.splice(0).forEach((socket) => socket.disconnect()));

afterAll(async () => {
  await new Promise((resolve) => httpServer.close(resolve));
  await prisma.$disconnect();
});

const open = (token?: string) => {
  const socket = io(url, { auth: { token }, reconnection: false, forceNew: true });
  sockets.push(socket);
  return socket;
};

const next = <T = any>(socket: Socket, event: string) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`No "${event}" event`)), 2000);
    socket.once(event, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
  });

const connect = async (token: string) => {
  const socket = open(token);
  await next(socket, 'connect');
  return socket;
};

describe('sockets', () => {
  it('refuses a connection without a valid token', async () => {
    expect((await next<Error>(open(), 'connect_error')).message).toBe('Authentication required');
    expect((await next<Error>(open('nope'), 'connect_error')).message).toBe('Authentication failed');
  });

  it('delivers and stores a direct message', async () => {
    const [alice, bob] = await Promise.all([signUpAndLogin(), signUpAndLogin()]);
    const [aliceSocket, bobSocket] = await Promise.all([connect(alice.token), connect(bob.token)]);

    const received = next(bobSocket, 'direct-message');
    aliceSocket.emit('direct-message', { receiverId: bob.id, content: 'Hi Bob' });

    const message = await received;
    expect(message).toMatchObject({ content: 'Hi Bob', senderId: alice.id });
    expect(await prisma.message.findUnique({ where: { id: message.id } })).toMatchObject({
      receiverId: bob.id,
    });
  });

  it('rejects a malformed message', async () => {
    const alice = await signUpAndLogin();
    const socket = await connect(alice.token);

    const error = next(socket, 'error');
    socket.emit('direct-message', { receiverId: 'nope', content: 'Hi' });

    expect(await error).toEqual({ message: 'Invalid receiver ID' });
  });

  it('puts members back in their groups when they reconnect', async () => {
    const alice = await signUpAndLogin();
    const groupId = await createGroup(alice.token);
    const socket = await connect(alice.token);

    const received = next(socket, 'group-message');
    socket.emit('group-message', { groupId, content: 'Back again' });

    expect(await received).toMatchObject({ content: 'Back again', groupId });
  });

  it('stops group messages as soon as someone leaves through the API', async () => {
    const [alice, bob] = await Promise.all([signUpAndLogin(), signUpAndLogin()]);
    const groupId = await createGroup(alice.token);
    const [aliceSocket, bobSocket] = await Promise.all([connect(alice.token), connect(bob.token)]);
    const path = `/api/users/groups/${groupId}`;

    await request(app).post(`${path}/join`).auth(bob.token, { type: 'bearer' }).expect(200);
    const whileMember = next(bobSocket, 'group-message');
    aliceSocket.emit('group-message', { groupId, content: 'Welcome' });
    expect(await whileMember).toMatchObject({ content: 'Welcome' });

    await request(app).post(`${path}/leave`).auth(bob.token, { type: 'bearer' }).expect(200);
    const seenByBob: unknown[] = [];
    bobSocket.on('group-message', (message) => seenByBob.push(message));

    // Bob's direct message is sent after the group one, so once it arrives he has missed the other
    const delivered = next(aliceSocket, 'group-message');
    aliceSocket.emit('group-message', { groupId, content: 'Bob has left' });
    await delivered;
    const direct = next(bobSocket, 'direct-message');
    aliceSocket.emit('direct-message', { receiverId: bob.id, content: 'Bye' });
    await direct;

    expect(seenByBob).toEqual([]);
  });

  it('leaves on every device when someone leaves on one', async () => {
    const [alice, bob] = await Promise.all([signUpAndLogin(), signUpAndLogin()]);
    const groupId = await createGroup(alice.token);
    const [aliceSocket, phone, laptop] = await Promise.all(
      [alice, bob, bob].map(({ token }) => connect(token)),
    );

    const onLaptop = next(laptop, 'group-message');
    const joined = next(phone, 'group-joined');
    phone.emit('join-group', { groupId });
    await joined;
    aliceSocket.emit('group-message', { groupId, content: 'Welcome' });
    expect(await onLaptop).toMatchObject({ content: 'Welcome' });

    const left = next(phone, 'group-left');
    phone.emit('leave-group', { groupId });
    await left;
    const seenOnLaptop: unknown[] = [];
    laptop.on('group-message', (message) => seenOnLaptop.push(message));

    const delivered = next(aliceSocket, 'group-message');
    aliceSocket.emit('group-message', { groupId, content: 'Bob has left' });
    await delivered;
    const direct = next(laptop, 'direct-message');
    aliceSocket.emit('direct-message', { receiverId: bob.id, content: 'Bye' });
    await direct;

    expect(seenOnLaptop).toEqual([]);
  });
});
