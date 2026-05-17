# FinTrack - Expense Tracker

FinTrack is a polished expense tracker that runs with only Node.js. It gives you a finance dashboard, local sign-in, user-specific transaction isolation, REST APIs, filters, and add/edit/delete transaction management.

## Run It

Open this folder in VS Code, then run:

```bash
npm start
```

Open:

```text
http://localhost:3000
```

## Features

- Dashboard for total income, expenses, net balance, and savings rate.
- Local sign-in flow that keeps each email's transactions separate.
- Add, edit, delete, search, and filter transactions.
- Interactive tables, monthly cash-flow bars, and category insights.
- REST API routes for auth, transactions, categories, health, and summary.
- Local JSON database at `data/db.json`.

## REST API

- `GET /api/health`
- `POST /api/auth/sign-in`
- `GET /api/categories`
- `GET /api/transactions`
- `POST /api/transactions`
- `PUT /api/transactions/:id`
- `DELETE /api/transactions/:id`
- `GET /api/summary`

Most transaction routes need this header:

```text
X-User-Id: your-user-id
```

The browser app handles that automatically after sign-in.

## Resume-Friendly Version

If you want to describe this honestly while keeping the resume wording close:

```text
Built FinTrack, a full-stack expense tracker with Node.js REST APIs, local user authentication, user-specific data isolation, transaction CRUD, filters, and interactive finance dashboards.
```

When you later learn MongoDB, React, Express, or Clerk, this project can be upgraded into the exact MERN stack version.
