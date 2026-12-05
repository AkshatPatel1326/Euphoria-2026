# SAGE Euphoria 2026

SAGE Euphoria 2026 is SAGE University’s festival registration and ticketing platform. Participants can browse events, register for competitions, and buy festival passes. Organizers manage orders in the admin dashboard, and volunteers use a separate QR scanner to check people in at the gate.

This repository contains the React frontend, Express API, and PostgreSQL schema.

## From checkout to the festival gate

A student buys three passes in one order. Each friend gets a separate ticket, so they can arrive at different times.

1. **Checkout.** The buyer selects the passes and enters each holder’s details. The platform assigns one order ID to the purchase.
2. **Ticket delivery.** Once the order is confirmed, each holder gets a ticket ID and a QR pass. Organizers can check delivery status and resend a pass if needed.
3. **Gate check.** A volunteer scans the QR code. The scanner checks whether the pass covers that date and whether the holder has already entered that day.
4. **Entry.** An accepted scan records entry for that holder. The other tickets in the order remain available. Someone with a multi-day pass can use the same QR code on the next date their pass covers.

## Features by role

| Role | Available features |
| --- | --- |
| Participant | Browse events by category, view competition details, register individually or with a team, buy festival passes, and look up registrations. |
| Organizer | Review registrations and pass orders, manage pricing phases, apply eligible bulk discounts, export filtered records, track QR delivery, and review entry records. |
| Entry volunteer | Sign in to the scanner portal and scan a pass. The result shows whether to admit the holder, whether they have already entered, or whether the pass is invalid for that date. |

## Engineering decisions

**One order ID per purchase, one ticket ID per holder.** Organizers use the order ID to reconcile a payment for the whole group. Volunteers use the individual ticket to check in the person at the gate.

**Entry is recorded by festival date.** A single “used” flag would mark a two-day pass as spent after the first evening. Recording the holder and date together lets the scanner identify a repeat visit that evening and still accept the pass on its next eligible day.

**Each purchase keeps its original price.** A pricing phase can change between payment and confirmation. Storing the price with the purchase lets an organizer confirm the amount the buyer paid, even after the next phase begins.

## Architecture

| Component | Role in the platform |
| --- | --- |
| Web application | React 19, TypeScript, React Router, and Tailwind CSS power the festival pages, admin dashboard, and scanner. Vite runs the development server and builds the frontend. |
| API | Node.js and Express handle registrations, one-time password (OTP) verification, payments, pass issuance, QR delivery, and gate checks. |
| Database | Prisma maps the PostgreSQL records for events, teams, registrations, payments, pass purchases, holders, and entries. |
| Payments and email | Easebuzz handles checkout. The backend email service sends verification codes, confirmations, and QR passes. |
| Deployment | Vercel routes `/api` requests to Express and page requests to the frontend. |

## Run locally

Use Node.js 22.12 or later, npm 10 or later, and a PostgreSQL database dedicated to development. The backend is part of the root npm workspace.

### 1. Install dependencies

Run this from the repository root.

```bash
npm install
```

### 2. Configure the backend

Copy [`backend/.env.example`](backend/.env.example) to `backend/.env`. Set `DATABASE_URL` and `DIRECT_URL` to your development database connection strings, then set a local `JWT_SECRET`. The example file also lists the settings for storage and portal accounts.

Use these values for simulated payments and console email during development.

```dotenv
NODE_ENV=development
PAYMENT_GATEWAY=simulation
EMAIL_PROVIDER=console
QR_PASS_EMAIL_ENABLED=false
```

Leave `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS` empty. If SMTP credentials are present, the backend can select SMTP even with `EMAIL_PROVIDER=console`.

### 3. Set up the development database

From the `backend` directory, apply the migrations.

```bash
npx prisma migrate deploy --config prisma7.config.ts
```

To load the seed records, run this from the same directory.

```bash
npx prisma db seed --config prisma7.config.ts
```

### 4. Start the application

Open two terminals at the repository root.

| Terminal | Command |
| --- | --- |
| API | `npm --prefix backend run dev` |
| Frontend | `npm run dev` |

Open the [local festival site](http://localhost:5173). Vite forwards `/api` requests to the backend on port 5000. You can check the API separately at the [health endpoint](http://localhost:5000/api/health).

## Repository guide

| Path | What to look for |
| --- | --- |
| [`src/main.tsx`](src/main.tsx) | Frontend routes and access requirements for participant, admin, and scanner pages. |
| [`src/pages/`](src/pages) | Pages for event discovery, registration, pass purchases, payment results, and scanning. |
| [`backend/src/routes/index.ts`](backend/src/routes/index.ts) | API route groups and the health endpoint. |
| [`backend/src/modules/`](backend/src/modules) | Registration, payment, verification, pass, and scanner logic. |
| [`backend/prisma/schema.prisma`](backend/prisma/schema.prisma) | Relationships between purchases, payments, individual tickets, and gate entries. |
| [`vercel.json`](vercel.json) | Service definitions, request routing, and the schedule for processing queued email. |

## Build commands

Run both commands from the repository root.

| Command | Result |
| --- | --- |
| `npm run build` | Type-checks and builds the frontend, then generates sharing metadata for event pages. |
| `npm run build:backend` | Generates the Prisma client and compiles the Express backend. |
