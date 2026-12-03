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

## WhatsApp

The buyer enquiry button opens `https://wa.me/2348167927189` with a pre-filled product message. Enquiry clicks are recorded by the API. Negotiations and sales are manually managed in the admin dashboard.
