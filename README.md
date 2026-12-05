# SAGE Euphoria 2026

SAGE Euphoria 2026 is SAGE University’s festival registration and ticketing platform. Participants can browse events, register individually or with a team, and purchase festival passes. Organizers manage registrations and payments through an admin dashboard, while volunteers check QR passes at the gate.

## Registration and entry

| Area | What it does |
| --- | --- |
| Event registration | Participants browse events by category, choose registration options, and look up their entries under **My Registrations**. |
| Festival passes | A purchase can cover multiple people. Each pass holder gets an individual ticket ID and QR pass linked to the same order. |
| Payments and email | The backend handles Easebuzz payments, email verification codes, registration confirmations, and QR pass delivery. A simulated payment mode supports local development. |
| Admin dashboard | Organizers review registrations and pass purchases, export filtered records, manage pricing phases and bulk discounts, and track QR delivery. |
| Volunteer scanner | Entry operators use a dedicated portal to scan QR passes. The backend checks validity for the festival day and records entry so volunteers can identify repeat scans. |

## Repository structure

| Location | What you’ll find |
| --- | --- |
| [src](src) | React 19 and TypeScript frontend built with Vite, React Router, and Tailwind CSS. Public pages, the admin dashboard, and the scanner portal are connected in [src/main.tsx](src/main.tsx). |
| [backend/src/modules](backend/src/modules) | Express API modules for the event catalog, registrations, verification, payments, festival passes, admin operations, and gate scanning. |
| [backend/prisma](backend/prisma) | PostgreSQL schema, migrations, and development seed data. The [Prisma schema](backend/prisma/schema.prisma) defines how purchases, pass holders, payments, and entry records relate. |
| [vercel.json](vercel.json) | Vercel configuration for the frontend and backend services. Requests under `/api` go to Express, and page requests go to the frontend. |

## Run locally

Use Node.js 22.12 or later, npm 10 or later, and a dedicated development PostgreSQL database. Run the following steps from the repository root unless a different directory is specified.

1. Install the workspace dependencies with `npm install`.

2. Copy [backend/.env.example](backend/.env.example) to `backend/.env`. Set `DATABASE_URL` and `DIRECT_URL` to your development database, then set a local `JWT_SECRET`.

3. For local testing, set `NODE_ENV=development`, `PAYMENT_GATEWAY=simulation`, `EMAIL_PROVIDER=console`, and `QR_PASS_EMAIL_ENABLED=false`. Leave the SMTP credentials empty so verification messages go to the development console.

4. From the `backend` directory, apply the database migrations with `npx prisma migrate deploy --config prisma7.config.ts`. To populate that database with development records, run `npx prisma db seed --config prisma7.config.ts`.

5. Return to the repository root and start the API with `npm --prefix backend run dev`. Open a second terminal at the repository root and start the frontend with `npm run dev`.

Open [the local site](http://localhost:5173). Vite forwards `/api` requests to the backend on port 5000. The [API health endpoint](http://localhost:5000/api/health) lets you check the backend separately.

## Build commands

| Command from the repository root | What it builds |
| --- | --- |
| `npm run build` | Type-checks and builds the frontend, then generates sharing metadata for event pages. |
| `npm run build:backend` | Generates the Prisma client and compiles the Express backend. |
