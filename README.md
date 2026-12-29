# Chat API

[![CI](https://github.com/ittisafur/chat-api/actions/workflows/ci.yml/badge.svg)](https://github.com/ittisafur/chat-api/actions/workflows/ci.yml)

A chat backend with direct messages and group chat. REST handles accounts and groups, Socket.IO delivers messages, and everything is stored in PostgreSQL.

**Built with:** Node.js, TypeScript, Express, Socket.IO, Prisma, PostgreSQL, Zod, Vitest

## What it does

- **Accounts:** sign-up with email verification, bcrypt password hashing and JWT login
- **Direct messages:** saved to the database, then delivered to every device the receiver has open
- **Groups:** create, join by group ID, leave and list members. Leaving through the API also stops messages on sockets that are already open.
- **Admin API:** separate admin accounts and routes for users, groups and other admins
- **Input checks:** request bodies and socket messages go through the same Zod schemas
- **Docs:** Swagger pages for the user API and the admin API

## Run it locally

You need Node.js 24 and Docker.

```bash
git clone https://github.com/ittisafur/chat-api.git
cd chat-api
npm install
cp .env.example .env
docker compose up -d
npx prisma migrate dev
npm run seed
npm run dev
```

The API runs on http://localhost:3000. Without a Brevo key, the email verification link is printed in the console, so you can sign up without sending real email.

- User API docs: http://localhost:3000/api/docs/user
- Admin API docs: http://localhost:3000/api/docs/admin

## Tests

```bash
npm test
```

The tests run the real Express app and Socket.IO server against PostgreSQL, in their own `chat_api_test` database. Set `TEST_DATABASE_URL` to use a different one.

## Socket events

Connect with the login token: `io(url, { auth: { token } })`. Your existing groups are joined for you.

| Send | Payload | What happens |
| --- | --- | --- |
| `direct-message` | `receiverId`, `content` | The receiver gets `direct-message`, you get `message-sent` |
| `join-group` | `groupId` | You get `group-joined`, the group gets `user-joined` |
| `leave-group` | `groupId` | You get `group-left`, the group gets `user-left` |
| `group-message` | `groupId`, `content` | Everyone in the group gets `group-message` |

If something is wrong with a message, you get an `error` event that says what.

## Project layout

```
src/
├── config/       logger and Swagger setup
├── controllers/  request handlers for auth, users and admins
├── lib/          shared Prisma client
├── middleware/   auth, body validation and rate limiting
├── routes/       routes and their API docs
├── services/     email
├── socket/       Socket.IO auth and events
└── utils/        Zod schemas
prisma/           database schema and migrations
tests/            API and socket tests
```
