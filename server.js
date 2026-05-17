const http = require("http");
const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");
const { URL } = require("url");

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, "data");
const DB_PATH = path.join(DATA_DIR, "db.json");
const PUBLIC_DIR = path.join(__dirname, "public");

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

const categories = [
  "Salary",
  "Freelance",
  "Food",
  "Transport",
  "Rent",
  "Shopping",
  "Bills",
  "Health",
  "Education",
  "Entertainment",
  "Savings",
  "Other"
];

function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_PATH)) {
    const demoUserId = randomUUID();
    fs.writeFileSync(
      DB_PATH,
      JSON.stringify(
        {
          users: [
            {
              id: demoUserId,
              name: "Demo User",
              email: "demo@fintrack.local",
              createdAt: new Date().toISOString()
            }
          ],
          transactions: seedTransactions(demoUserId)
        },
        null,
        2
      )
    );
  }
}

function seedTransactions(userId) {
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  return [
    transaction(userId, "income", "Salary", "Monthly salary", 52000, `${currentMonth}-01`),
    transaction(userId, "expense", "Rent", "Apartment rent", 14500, `${currentMonth}-03`),
    transaction(userId, "expense", "Food", "Groceries", 3600, `${currentMonth}-05`),
    transaction(userId, "expense", "Transport", "Metro card recharge", 900, `${currentMonth}-09`),
    transaction(userId, "income", "Freelance", "Landing page project", 8500, `${currentMonth}-12`),
    transaction(userId, "expense", "Bills", "Phone and internet", 1600, `${currentMonth}-15`)
  ];
}

function transaction(userId, type, category, note, amount, date) {
  return {
    id: randomUUID(),
    userId,
    type,
    category,
    note,
    amount,
    date,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

function readDb() {
  ensureDb();
  return JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
}

function writeDb(db) {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error("Request body is too large."));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("Invalid JSON body."));
      }
    });
  });
}

function getUserId(req) {
  return req.headers["x-user-id"];
}

function requireUser(req, res, db) {
  const userId = getUserId(req);
  if (!userId) {
    sendError(res, 401, "Missing user session. Sign in first.");
    return null;
  }
  const user = db.users.find(item => item.id === userId);
  if (!user) {
    sendError(res, 401, "User session was not found. Please sign in again.");
    return null;
  }
  return user;
}

function validateTransaction(payload) {
  const type = String(payload.type || "").trim();
  const category = String(payload.category || "").trim();
  const note = String(payload.note || "").trim();
  const amount = Number(payload.amount);
  const date = String(payload.date || "").trim();

  if (!["income", "expense"].includes(type)) return "Choose income or expense.";
  if (!category) return "Category is required.";
  if (!note) return "Description is required.";
  if (!Number.isFinite(amount) || amount <= 0) return "Amount must be greater than 0.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Date must use YYYY-MM-DD format.";
  return null;
}

function filterTransactions(transactions, query) {
  let filtered = [...transactions];
  const type = query.get("type");
  const category = query.get("category");
  const search = query.get("search");
  const from = query.get("from");
  const to = query.get("to");

  if (type && type !== "all") filtered = filtered.filter(item => item.type === type);
  if (category && category !== "all") filtered = filtered.filter(item => item.category === category);
  if (from) filtered = filtered.filter(item => item.date >= from);
  if (to) filtered = filtered.filter(item => item.date <= to);
  if (search) {
    const needle = search.toLowerCase();
    filtered = filtered.filter(
      item =>
        item.note.toLowerCase().includes(needle) ||
        item.category.toLowerCase().includes(needle) ||
        item.type.toLowerCase().includes(needle)
    );
  }

  return filtered.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

function summarize(transactions) {
  const income = transactions
    .filter(item => item.type === "income")
    .reduce((total, item) => total + Number(item.amount), 0);
  const expenses = transactions
    .filter(item => item.type === "expense")
    .reduce((total, item) => total + Number(item.amount), 0);

  const categoryTotals = transactions.reduce((totals, item) => {
    if (!totals[item.category]) totals[item.category] = { income: 0, expense: 0 };
    totals[item.category][item.type] += Number(item.amount);
    return totals;
  }, {});

  const monthlyTotals = transactions.reduce((totals, item) => {
    const month = item.date.slice(0, 7);
    if (!totals[month]) totals[month] = { income: 0, expense: 0 };
    totals[month][item.type] += Number(item.amount);
    return totals;
  }, {});

  return {
    income,
    expenses,
    balance: income - expenses,
    transactionCount: transactions.length,
    savingsRate: income ? Math.round(((income - expenses) / income) * 100) : 0,
    categoryTotals,
    monthlyTotals
  };
}

async function handleApi(req, res, parsedUrl) {
  const db = readDb();

  try {
    if (req.method === "GET" && parsedUrl.pathname === "/api/health") {
      return sendJson(res, 200, { ok: true, app: "FinTrack", categories });
    }

    if (req.method === "POST" && parsedUrl.pathname === "/api/auth/sign-in") {
      const payload = await readBody(req);
      const email = String(payload.email || "").trim().toLowerCase();
      const name = String(payload.name || "").trim() || email.split("@")[0] || "FinTrack User";

      if (!email || !email.includes("@")) return sendError(res, 400, "Enter a valid email address.");

      let user = db.users.find(item => item.email === email);
      if (!user) {
        user = { id: randomUUID(), name, email, createdAt: new Date().toISOString() };
        db.users.push(user);
        writeDb(db);
      }

      return sendJson(res, 200, { user });
    }

    if (req.method === "GET" && parsedUrl.pathname === "/api/categories") {
      return sendJson(res, 200, { categories });
    }

    if (parsedUrl.pathname === "/api/transactions" && req.method === "GET") {
      const user = requireUser(req, res, db);
      if (!user) return;
      const ownTransactions = db.transactions.filter(item => item.userId === user.id);
      const transactions = filterTransactions(ownTransactions, parsedUrl.searchParams);
      return sendJson(res, 200, { transactions, summary: summarize(transactions) });
    }

    if (parsedUrl.pathname === "/api/transactions" && req.method === "POST") {
      const user = requireUser(req, res, db);
      if (!user) return;
      const payload = await readBody(req);
      const validationError = validateTransaction(payload);
      if (validationError) return sendError(res, 400, validationError);

      const record = {
        id: randomUUID(),
        userId: user.id,
        type: payload.type,
        category: String(payload.category).trim(),
        note: String(payload.note).trim(),
        amount: Number(payload.amount),
        date: payload.date,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      db.transactions.push(record);
      writeDb(db);
      return sendJson(res, 201, { transaction: record });
    }

    const transactionMatch = parsedUrl.pathname.match(/^\/api\/transactions\/([^/]+)$/);
    if (transactionMatch && req.method === "PUT") {
      const user = requireUser(req, res, db);
      if (!user) return;
      const payload = await readBody(req);
      const validationError = validateTransaction(payload);
      if (validationError) return sendError(res, 400, validationError);

      const index = db.transactions.findIndex(item => item.id === transactionMatch[1] && item.userId === user.id);
      if (index === -1) return sendError(res, 404, "Transaction not found.");

      db.transactions[index] = {
        ...db.transactions[index],
        type: payload.type,
        category: String(payload.category).trim(),
        note: String(payload.note).trim(),
        amount: Number(payload.amount),
        date: payload.date,
        updatedAt: new Date().toISOString()
      };
      writeDb(db);
      return sendJson(res, 200, { transaction: db.transactions[index] });
    }

    if (transactionMatch && req.method === "DELETE") {
      const user = requireUser(req, res, db);
      if (!user) return;
      const before = db.transactions.length;
      db.transactions = db.transactions.filter(item => !(item.id === transactionMatch[1] && item.userId === user.id));
      if (db.transactions.length === before) return sendError(res, 404, "Transaction not found.");
      writeDb(db);
      return sendJson(res, 200, { ok: true });
    }

    if (parsedUrl.pathname === "/api/summary" && req.method === "GET") {
      const user = requireUser(req, res, db);
      if (!user) return;
      const ownTransactions = db.transactions.filter(item => item.userId === user.id);
      return sendJson(res, 200, { summary: summarize(ownTransactions) });
    }

    return sendError(res, 404, "API route not found.");
  } catch (error) {
    return sendError(res, 400, error.message);
  }
}

function serveStatic(req, res, parsedUrl) {
  const requestedPath = decodeURIComponent(parsedUrl.pathname === "/" ? "/index.html" : parsedUrl.pathname);
  const filePath = path.normalize(path.join(PUBLIC_DIR, requestedPath));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    res.writeHead(200, { "Content-Type": mimeTypes[path.extname(filePath)] || "text/plain; charset=utf-8" });
    res.end(content);
  });
}

ensureDb();

const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host}`);

  if (parsedUrl.pathname.startsWith("/api/")) {
    handleApi(req, res, parsedUrl);
    return;
  }

  serveStatic(req, res, parsedUrl);
});

server.listen(PORT, () => {
  console.log(`FinTrack is running at http://localhost:${PORT}`);
});
