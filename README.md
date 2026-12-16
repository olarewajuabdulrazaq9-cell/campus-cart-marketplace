# Campus Cart

Campus Cart is a campus marketplace for buying and selling new and fairly used student items. It is a subsidiary of AN NUUR TECH SOLUTION LTD.

## Technology

- HTML5, Tailwind CSS 4, vanilla JavaScript ES modules, Vite
- Node.js/Express 5 REST API
- MySQL and Prisma
- Server-side sessions, bcrypt, Zod, Multer, Helmet

## Prerequisites

- Node.js 24 or newer
- npm
- MySQL 8 or MariaDB-compatible server

## Setup

1. Install dependencies: `npm install`
2. Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL`, `SESSION_SECRET`, and admin credentials.
3. Create the database: `CREATE DATABASE campus_cart CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`
4. Generate Prisma: `npm run prisma:generate`
5. Apply migrations: `npm run prisma:migrate`
6. Seed categories/settings/admin: `npm run prisma:seed -w backend`

For secure sessions in production, configure MySQL-backed session storage and HTTPS. The environment example includes the session secret placeholder; never use the development secret in deployment.

## Run

- Full app: `npm run dev`
- Frontend: `npm run dev -w frontend`
- Backend: `npm run dev -w backend`
- Frontend `http://localhost:5173`
- API `http://localhost:4000`

## Administrator

Set `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in `backend/.env`, then run `npm run prisma:seed -w backend`. Sign in at `/admin/login`. Ordinary registration cannot create administrators.

## Testing

`npm test`

The privacy tests cover unauthenticated and ordinary-user access. Extend them with seeded two-user and two-listing fixtures to verify cross-seller private receipt and price isolation. Public API serialization never includes `askingPrice`, `sellerWhatsapp`, `receiptPath`, or seller records.

## Private files

Product images are public URLs. Product receipts are stored in `backend/private-uploads` and delivered only through seller/admin receipt endpoints after authorization. Keep private-uploads outside the public static directory.

## Vercel deployment

The root `vercel.json` uses Vercel Services: the Vite frontend is rooted at `frontend/` and serves its `dist/` output, while the Express backend is rooted at `backend/` with `src/server.js` as its entrypoint. Top-level service rewrites send `/api/*` and `/uploads/*` to the backend without changing the original request path; other requests go to the frontend. The frontend service rewrites SPA paths to `index.html`, so direct navigation and refreshes work. The backend exports its Express app for Vercel and still listens locally through `npm run dev -w backend`.

Keep the Vercel project root at the repository root so it can read this `vercel.json`; service roots and their build settings are declared there. Production requires `SESSION_STORE=mysql`, `DATABASE_URL`, `SESSION_SECRET`, and `FRONTEND_URL` set to the production origin. The MySQL session store creates its own `sessions` table, so its database user needs permission to create that table. Apply existing migrations before deployment with `npm run prisma:deploy`, and provision the administrator separately with `npm run prisma:seed` when `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` are configured in the Vercel environment. Do not run a seed with a hardcoded password.

Vercel's writable `/tmp` storage is temporary and isolated to a function instance. It is used only as upload staging; it is not persistent image storage. Select and implement persistent object storage before production use. Listing images must be served from public storage, while receipts must remain private and accessible only through the authorized seller/admin receipt routes. Do not expose private receipts through `/uploads/*`.

## WhatsApp

The buyer enquiry button opens `https://wa.me/2348167927189` with a pre-filled product message. Enquiry clicks are recorded by the API. Negotiations and sales are manually managed in the admin dashboard.
