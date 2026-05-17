const state = {
  user: JSON.parse(localStorage.getItem("fintrack_user") || "null"),
  transactions: [],
  categories: [],
  filters: {
    search: "",
    type: "all",
    category: "all"
  }
};

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0
});

const accountName = document.querySelector("#accountName");
const authDialog = document.querySelector("#authDialog");
const authForm = document.querySelector("#authForm");
const switchAccountButton = document.querySelector("#switchAccountButton");
const transactionDialog = document.querySelector("#transactionDialog");
const transactionForm = document.querySelector("#transactionForm");
const transactionDialogTitle = document.querySelector("#transactionDialogTitle");
const openTransactionButton = document.querySelector("#openTransactionButton");
const closeTransactionButton = document.querySelector("#closeTransactionButton");
const searchInput = document.querySelector("#searchInput");
const typeFilter = document.querySelector("#typeFilter");
const categoryFilter = document.querySelector("#categoryFilter");
const transactionRows = document.querySelector("#transactionRows");
const toast = document.querySelector("#toast");

const metrics = {
  income: document.querySelector("#incomeMetric"),
  expense: document.querySelector("#expenseMetric"),
  balance: document.querySelector("#balanceMetric"),
  savings: document.querySelector("#savingsMetric")
};

async function api(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };

  if (state.user) headers["X-User-Id"] = state.user.id;

  const response = await fetch(path, { ...options, headers });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "Something went wrong.");
  }

  return data;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2200);
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function buildQuery() {
  const params = new URLSearchParams();
  Object.entries(state.filters).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  return params.toString();
}

async function loadCategories() {
  const data = await api("/api/categories");
  state.categories = data.categories;

  const optionHtml = state.categories.map(category => `<option value="${category}">${category}</option>`).join("");
  transactionForm.category.innerHTML = optionHtml;
  categoryFilter.innerHTML = `<option value="all">All categories</option>${optionHtml}`;
}

async function loadTransactions() {
  if (!state.user) return;
  const data = await api(`/api/transactions?${buildQuery()}`);
  state.transactions = data.transactions;
  renderDashboard(data.summary);
  renderTransactions();
}

function renderAccount() {
  accountName.textContent = state.user ? state.user.email : "Guest";
}

function renderDashboard(summary) {
  metrics.income.textContent = currency.format(summary.income);
  metrics.expense.textContent = currency.format(summary.expenses);
  metrics.balance.textContent = currency.format(summary.balance);
  metrics.savings.textContent = `${summary.savingsRate}%`;
  renderBarChart(summary.monthlyTotals);
  renderCategoryInsights(summary.categoryTotals);
}

function renderBarChart(monthlyTotals) {
  const chart = document.querySelector("#barChart");
  const months = getRecentMonths(6);
  const max = Math.max(
    1,
    ...months.flatMap(month => [
      monthlyTotals[month]?.income || 0,
      monthlyTotals[month]?.expense || 0
    ])
  );

  chart.innerHTML = months
    .map(month => {
      const income = monthlyTotals[month]?.income || 0;
      const expense = monthlyTotals[month]?.expense || 0;
      return `
        <div class="bar-group" title="${month}">
          <div class="bar-pair">
            <div class="bar income" style="height:${Math.max(4, (income / max) * 100)}%"></div>
            <div class="bar expense" style="height:${Math.max(4, (expense / max) * 100)}%"></div>
          </div>
          <div class="bar-label">${formatMonth(month)}</div>
        </div>
      `;
    })
    .join("");
}

function renderCategoryInsights(categoryTotals) {
  const donut = document.querySelector("#donutChart");
  const list = document.querySelector("#topCategories");
  const expenses = Object.entries(categoryTotals)
    .map(([category, totals]) => ({ category, total: totals.expense }))
    .filter(item => item.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);

  const totalExpense = expenses.reduce((sum, item) => sum + item.total, 0);

  if (!expenses.length) {
    donut.style.background = "#e7ece8";
    list.innerHTML = `<div class="empty-state">No expenses in this view yet.</div>`;
    return;
  }

  const colors = ["#16805d", "#c2413b", "#b97913", "#3068a3", "#7057a3"];
  let cursor = 0;
  const gradientStops = expenses.map((item, index) => {
    const size = (item.total / totalExpense) * 100;
    const start = cursor;
    cursor += size;
    return `${colors[index]} ${start}% ${cursor}%`;
  });

  donut.style.background = `conic-gradient(${gradientStops.join(", ")})`;
  list.innerHTML = expenses
    .map((item, index) => {
      const width = Math.round((item.total / expenses[0].total) * 100);
      return `
        <div class="category-item">
          <div class="category-row">
            <strong>${escapeHtml(item.category)}</strong>
            <span>${currency.format(item.total)}</span>
          </div>
          <div class="category-track">
            <div class="category-fill" style="width:${width}%; background:${colors[index]}"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderTransactions() {
  if (!state.transactions.length) {
    transactionRows.innerHTML = `
      <tr>
        <td colspan="6" class="empty-state">No transactions match this view.</td>
      </tr>
    `;
    return;
  }

  transactionRows.innerHTML = state.transactions
    .map(item => {
      const signedAmount = item.type === "income" ? item.amount : -item.amount;
      return `
        <tr>
          <td>${escapeHtml(item.date)}</td>
          <td><strong>${escapeHtml(item.note)}</strong></td>
          <td>${escapeHtml(item.category)}</td>
          <td><span class="type-pill ${item.type}">${item.type}</span></td>
          <td class="amount-cell">${currency.format(signedAmount)}</td>
          <td class="action-cell">
            <div class="row-actions">
              <button class="icon-button" type="button" data-action="edit" data-id="${item.id}" title="Edit">Edit</button>
              <button class="icon-button" type="button" data-action="delete" data-id="${item.id}" title="Delete">Del</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");
}

function getRecentMonths(count) {
  const months = [];
  const date = new Date();
  date.setDate(1);
  for (let index = count - 1; index >= 0; index -= 1) {
    const copy = new Date(date);
    copy.setMonth(date.getMonth() - index);
    months.push(`${copy.getFullYear()}-${String(copy.getMonth() + 1).padStart(2, "0")}`);
  }
  return months;
}

function formatMonth(month) {
  const [year, monthIndex] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en", { month: "short" }).format(new Date(year, monthIndex - 1, 1));
}

function openTransactionDialog(transaction = null) {
  transactionForm.reset();
  transactionForm.date.value = today();
  transactionForm.id.value = "";
  transactionDialogTitle.textContent = "Add transaction";

  if (transaction) {
    transactionDialogTitle.textContent = "Edit transaction";
    transactionForm.id.value = transaction.id;
    transactionForm.note.value = transaction.note;
    transactionForm.amount.value = transaction.amount;
    transactionForm.category.value = transaction.category;
    transactionForm.date.value = transaction.date;
    transactionForm.type.value = transaction.type;
  }

  transactionDialog.showModal();
}

async function handleAuth(event) {
  event.preventDefault();
  const payload = Object.fromEntries(new FormData(authForm).entries());
  const data = await api("/api/auth/sign-in", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  state.user = data.user;
  localStorage.setItem("fintrack_user", JSON.stringify(state.user));
  authDialog.close();
  renderAccount();
  await loadTransactions();
  showToast("Signed in. Your transactions are isolated to this email.");
}

async function handleTransactionSave(event) {
  event.preventDefault();
  const payload = Object.fromEntries(new FormData(transactionForm).entries());
  const id = payload.id;
  delete payload.id;

  const path = id ? `/api/transactions/${id}` : "/api/transactions";
  const method = id ? "PUT" : "POST";

  await api(path, {
    method,
    body: JSON.stringify(payload)
  });
  transactionDialog.close();
  await loadTransactions();
  showToast(id ? "Transaction updated." : "Transaction added.");
}

async function handleTableClick(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const transaction = state.transactions.find(item => item.id === button.dataset.id);
  if (!transaction) return;

  if (button.dataset.action === "edit") {
    openTransactionDialog(transaction);
    return;
  }

  if (button.dataset.action === "delete") {
    await api(`/api/transactions/${transaction.id}`, { method: "DELETE" });
    await loadTransactions();
    showToast("Transaction deleted.");
  }
}

function wireEvents() {
  authForm.addEventListener("submit", handleAuth);
  switchAccountButton.addEventListener("click", () => authDialog.showModal());
  openTransactionButton.addEventListener("click", () => openTransactionDialog());
  closeTransactionButton.addEventListener("click", () => transactionDialog.close());
  transactionForm.addEventListener("submit", handleTransactionSave);
  transactionRows.addEventListener("click", handleTableClick);

  searchInput.addEventListener("input", event => {
    state.filters.search = event.target.value.trim();
    loadTransactions();
  });
  typeFilter.addEventListener("change", event => {
    state.filters.type = event.target.value;
    loadTransactions();
  });
  categoryFilter.addEventListener("change", event => {
    state.filters.category = event.target.value;
    loadTransactions();
  });
}

async function start() {
  wireEvents();
  await loadCategories();
  renderAccount();

  if (!state.user) {
    authDialog.showModal();
    return;
  }

  await loadTransactions();
}

start().catch(error => showToast(error.message));
