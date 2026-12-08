# UniFix — Campus Issue Tracker

UniFix is a full-stack campus operations platform for reporting maintenance issues and managing lost-and-found items. Students can submit and support reports, track updates, and sign in to manage their own posts. Campus staff can route issues between departments, update progress, view performance metrics, and provide public resolution details.

## Highlights

- Student registration and login with 8-hour bearer sessions
- Community issue reporting, searching, filtering, sorting, and one-vote-per-account support
- Photo uploads for issues and lost-and-found posts
- Department-specific staff dashboards and campus-wide administration
- Issue transfer, status updates, transfer history, removal reasons, and 72-hour overdue alerts
- Department acceptance/resolution metrics and a campus-wide resolution leaderboard
- Lost-and-found listings with expiration and handoff workflows
- Responsive interface with loading, empty, error, and success states

## Technology

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite 6, Lucide React |
| Backend | Node.js, Express 5 |
| Database | MongoDB, Mongoose 8 |
| Authentication | JSON Web Tokens and salted, hashed student passwords |
| Testing | Node test runner, Supertest |
| Monorepo tooling | npm workspaces and concurrently |

## Project Structure

```text
Campus_Issue_Tracker/
├── client/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── api.js
│   │   ├── issueAlerts.js
│   │   ├── main.jsx
│   │   └── styles.css
│   └── test/
│       └── issueAlerts.test.js
├── server/
│   ├── middleware/
│   ├── models/
│   ├── test/
│   │   └── api.test.js
│   ├── app.js
│   └── index.js
├── .env.example
├── package.json
└── README.md
```

## Requirements

- Node.js 20 or newer
- npm 10 or newer
- MongoDB 6 or newer, either local or hosted
- A modern web browser

Check your installation:

```sh
node --version
npm --version
mongod --version
```

## Installation

### 1. Clone the repository

```sh
git clone https://github.com/dhruva207-ctrml/Campus_Issue_Tracker.git
cd Campus_Issue_Tracker
```

### 2. Install dependencies

The root workspace installs both the client and server.

```sh
npm install
```

For a clean, lockfile-based installation:

```sh
npm ci
```

### 3. Start MongoDB

Start your local MongoDB service, or obtain a MongoDB connection string.

The default development database URL is:

```text
mongodb://127.0.0.1:27017/campus-issue-tracker
```

### 4. Create the environment file

PowerShell:

```powershell
Copy-Item .env.example .env
```

Command Prompt:

```bat
copy .env.example .env
```

macOS/Linux:

```sh
cp .env.example .env
```

### 5. Configure environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `MONGODB_URI` | Yes | MongoDB connection string |
| `PORT` | No | API port; defaults to `5000` |
| `CLIENT_URL` | Production only | Browser origin allowed by CORS |
| `ADMIN_PIN` | Production | Campus-wide staff PIN |
| `ADMIN_TOKEN_SECRET` | Production | Long random secret used to sign tokens |
| `ELECTRICITY_ADMIN_PIN` | Production | Electricity department PIN |
| `WATER_ADMIN_PIN` | Production | Water department PIN |
| `CLEANLINESS_ADMIN_PIN` | Production | Cleanliness department PIN |
| `INFRASTRUCTURE_ADMIN_PIN` | Production | Infrastructure department PIN |
| `OTHER_ADMIN_PIN` | Production | Other department PIN |

Example:

```dotenv
MONGODB_URI=mongodb://127.0.0.1:27017/campus-issue-tracker
PORT=5000
CLIENT_URL=http://localhost:5173
ADMIN_PIN=
ADMIN_TOKEN_SECRET=
ELECTRICITY_ADMIN_PIN=
WATER_ADMIN_PIN=
CLEANLINESS_ADMIN_PIN=
INFRASTRUCTURE_ADMIN_PIN=
OTHER_ADMIN_PIN=
```

Generate a strong token secret with Node.js:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Never commit `.env` or reuse demo PINs in production.

### 6. Start the application

```sh
npm run dev
```

This runs the API and Vite development server together:

- Frontend: http://localhost:5173
- API: http://localhost:5000
- Health check: http://localhost:5000/api/health

Vite proxies `/api` requests to the Express server during development.

## Demo Staff PINs

The development server supplies demo PINs when no values are configured:

| Account | PIN |
| --- | --- |
| Campus administrator | `` |
| Electricity |  |
| Water |  |
| Cleanliness |  |
| Infrastructure |  |
| Other |  |

Department staff can manage only issues in their category. The campus administrator can manage all categories.

## Core Features

### Issue Reporting

Students can submit an issue with:

- A title between 3 and 100 characters
- A description of at least 10 characters
- A location
- A category
- An optional JPEG, PNG, or WebP image under 2 MB

Students can search, filter, and sort the public issue board. One account can support an issue once, and an account cannot support its own report.

Before staff begins work, the issue creator can edit or delete their report. After work starts, the category must be changed through the staff transfer workflow.

### Staff Management

Staff can:

- Move an issue to In Progress or Resolved
- Add a student-visible status message
- Transfer a miscategorized issue to another department
- Remove an issue with a public removal reason
- View department averages and overdue reports

When an issue is removed, its description, location, and photo are cleared. It remains visible as a removal notice.

### Lost and Found

Signed-in students can post lost or found items with:

- A required JPEG, PNG, or WebP photo under 2 MB
- A title and optional description
- A last-seen or found location
- A collection or submission location

Any signed-in student can mark a lost item as found and submitted or update handoff details. Found items automatically expire 24 hours after their latest found or handoff update.

### Performance Metrics

- Acceptance time starts when a department receives or reports an issue.
- Acceptance time ends at the first In Progress update.
- Resolution time ends at the first Resolved update.
- Only reports containing the corresponding timestamps contribute to averages.

## API Overview

Public endpoints:

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | API health status |
| `GET` | `/api/issues` | List issues |
| `GET` | `/api/lost-found` | List active lost-and-found posts |
| `GET` | `/api/lost-found/:id` | Get full lost-and-found details |

Student endpoints require a student bearer token:

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/student/register` | Create a student account |
| `POST` | `/api/student/session` | Sign in a student |
| `POST` | `/api/issues` | Report an issue |
| `PATCH` | `/api/issues/:id` | Edit an owned issue before work starts |
| `DELETE` | `/api/issues/:id/own` | Delete an owned open issue |
| `POST` | `/api/issues/:id/vote` | Support an issue |
| `POST` | `/api/lost-found` | Create a lost-and-found post |
| `PATCH` | `/api/lost-found/:id` | Edit an owned post |
| `DELETE` | `/api/lost-found/:id` | Delete an owned post |

Admin endpoints require an admin bearer token:

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/admin/session` | Sign in with a staff PIN |
| `PATCH` | `/api/issues/:id/status` | Update issue status |
| `PATCH` | `/api/issues/:id/transfer` | Transfer issue category |
| `DELETE` | `/api/issues/:id` | Remove an issue |

## Data Models

MongoDB stores three main collections:

- `students`: email, password salt, and password hash
- `issues`: report details, category, status, creator, votes, timestamps, transfer history, status updates, and removal information
- `lostfounditems`: item details, photo, locations, handoff status, creator, and expiration time

Admin PINs and JWT secrets are environment configuration, not database records. Student sessions are valid for eight hours.

## Testing

Run the server test suite:

```sh
npm test
```

Run the client alert tests directly:

```sh
node --test client/test/issueAlerts.test.js
```

Run a production frontend build:

```sh
npm run build
```

The build output is written to `client/dist`.

## Production Deployment

Set these variables in the deployment environment:

```text
NODE_ENV=production
MONGODB_URI=<your-mongodb-url>
PORT=5000
CLIENT_URL=<your-public-client-origin>
ADMIN_PIN=<unique-campus-pin>
ADMIN_TOKEN_SECRET=<long-random-secret>
ELECTRICITY_ADMIN_PIN=<unique-pin>
WATER_ADMIN_PIN=<unique-pin>
CLEANLINESS_ADMIN_PIN=<unique-pin>
INFRASTRUCTURE_ADMIN_PIN=<unique-pin>
OTHER_ADMIN_PIN=<unique-pin>
```

Build and start:

```sh
npm ci
npm run build
npm start
```

Express serves the compiled Vite application from `client/dist` and the API from the same origin. Configure the process platform or hosting provider to use `npm start` and forward its public port.

## Troubleshooting

### MongoDB connection fails

- Confirm MongoDB is running.
- Verify `MONGODB_URI` in `.env`.
- For hosted MongoDB, allow the deployment IP in the provider's network access settings.
- Check the database username, password, and URL encoding.

### The API is running but the frontend cannot connect

- Confirm the API is available at http://localhost:5000/api/health.
- Start the app with `npm run dev` instead of opening `client/index.html`.
- Confirm no other process is using ports `5000` or `5173`.

### Admin login fails in production

Ensure every required production PIN and `ADMIN_TOKEN_SECRET` is set. Demo credentials are disabled in production.

### Student login or voting fails

Create or sign in to a student account before submitting or supporting reports. Sessions expire after eight hours.

### The production build is 404ing

Run `npm run build` before `npm start`, verify that `client/dist` exists, and set `NODE_ENV=production`.

## Security Notes

- Use TLS for public deployments.
- Store secrets outside source control.
- Use unique, high-entropy staff PINs and JWT secrets.
- Student email addresses are not verified through college single sign-on.
- Passwords are salted and hashed; plain-text passwords are never stored.
- Staff and student tokens expire after eight hours.

## License

No license file is currently included. Add one before redistributing or publishing this project.
