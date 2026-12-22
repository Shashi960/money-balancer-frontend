// src/lib/financeUtils.js
import axios from "axios";

export function getLocalToday() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getLocalMonth() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function getPastDateStr(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatDateDisplay(dateStr) {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts.map(Number);
  const dateObj = new Date(y, m - 1, d);
  return dateObj.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatShortDate(dateStr) {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts.map(Number);
  const dateObj = new Date(y, m - 1, d);
  return dateObj.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function formatMonthLabel(ym) {
  if (!ym || !ym.includes("-")) return ym;
  const [y, m] = ym.split("-").map(Number);
  const dateObj = new Date(y, m - 1, 1);
  return dateObj.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
}

export function formatINR(amount) {
  const num = Number(amount) || 0;
  return num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Safely evaluates simple arithmetic expressions like "43+28+12" or "954+15" or "100*2-15"
 * Returns number | null
 */
export function evaluateMathExpression(rawInput) {
  if (rawInput === null || rawInput === undefined) {
    return null;
  }
  const str = String(rawInput).replace(/\s+/g, "");
  if (!str) return null;

  // Plain number check
  if (/^\d+(\.\d+)?$/.test(str)) {
    return parseFloat(str);
  }

  // Only allow digits, decimal points, +, -, *, /
  if (!/^[\d+\-*/.]+$/.test(str)) {
    return null;
  }

  if (!/[+\-*/]/.test(str) || /[+\-*/.]$/.test(str)) {
    return null;
  }

  try {
    // Tokenize numbers and operators (+, -, *, /)
    const tokens = str.match(/(\d+(?:\.\d+)?|[+\-*/])/g);
    if (!tokens || tokens.join("") !== str) return null;

    // First pass: handle * and /
    const addSubStack = [];
    let i = 0;
    while (i < tokens.length) {
      const token = tokens[i];
      if (token === "*" || token === "/") {
        const prev = Number(addSubStack.pop());
        const next = Number(tokens[i + 1]);
        if (isNaN(prev) || isNaN(next) || (token === "/" && next === 0)) return null;
        addSubStack.push(token === "*" ? prev * next : prev / next);
        i += 2;
      } else {
        addSubStack.push(token);
        i += 1;
      }
    }

    // Second pass: handle + and -
    let total = Number(addSubStack[0]);
    if (isNaN(total)) return null;
    for (let j = 1; j < addSubStack.length; j += 2) {
      const op = addSubStack[j];
      const val = Number(addSubStack[j + 1]);
      if (isNaN(val)) return null;
      if (op === "+") total += val;
      else if (op === "-") total -= val;
      else return null;
    }

    if (Number.isFinite(total) && total >= 0) {
      return Math.round(total * 100) / 100;
    }
  } catch {
    return null;
  }
  return null;
}

// ---------- Daily Reminder & No-Spend Days Storage ----------
const REMINDER_KEY = "mb_reminder_settings";
const NO_SPEND_KEY = "mb_no_spend_days";
const LAST_NOTIFIED_KEY = "mb_last_notified_date";

export function getReminderSettings() {
  try {
    const raw = localStorage.getItem(REMINDER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        enabled: parsed.enabled !== undefined ? Boolean(parsed.enabled) : true,
        time: parsed.time || "21:00",
      };
    }
  } catch (e) {
    console.error("Failed to read reminder settings", e);
  }
  return { enabled: true, time: "21:00" };
}

export function saveReminderSettings(settings) {
  const clean = {
    enabled: Boolean(settings.enabled),
    time: settings.time || "21:00",
  };
  localStorage.setItem(REMINDER_KEY, JSON.stringify(clean));
  window.dispatchEvent(new Event("mb-reminder-updated"));
  return clean;
}

export function getNoSpendDays() {
  try {
    const raw = localStorage.getItem(NO_SPEND_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return arr;
    }
  } catch (e) {
    console.error(e);
  }
  return [];
}

export function markNoSpendDay(dateStr) {
  const current = getNoSpendDays();
  if (!current.includes(dateStr)) {
    const updated = [...current, dateStr].slice(-60); // keep last 60 days
    localStorage.setItem(NO_SPEND_KEY, JSON.stringify(updated));
    window.dispatchEvent(new Event("mb-nospend-updated"));
    return updated;
  }
  return current;
}

export function unmarkNoSpendDay(dateStr) {
  const current = getNoSpendDays();
  const updated = current.filter((d) => d !== dateStr);
  localStorage.setItem(NO_SPEND_KEY, JSON.stringify(updated));
  window.dispatchEvent(new Event("mb-nospend-updated"));
  return updated;
}

let _lastNoSpendSyncAt = 0;

export async function syncNoSpendDaysFromServer(apiBase, force = false) {
  const localDays = getNoSpendDays();
  const now = Date.now();
  if (!force && now - _lastNoSpendSyncAt < 15000) {
    return localDays;
  }
  try {
    const res = await axios.get(`${apiBase}/no-spend-days`);
    const serverDays = Array.isArray(res.data) ? res.data : [];

    // Push any local-only days up to the server so nothing created offline is lost
    const serverSet = new Set(serverDays);
    const localOnly = localDays.filter((d) => d && !serverSet.has(d));
    let merged = [...serverDays];

    for (const d of localOnly) {
      try {
        const postRes = await axios.post(`${apiBase}/no-spend-days`, { date: d });
        if (Array.isArray(postRes.data)) {
          merged = postRes.data;
        }
      } catch {
        // Ignore single-day push failure
      }
    }

    const cleanMerged = Array.from(new Set(merged)).sort().slice(-60);
    _lastNoSpendSyncAt = Date.now();
    localStorage.setItem(NO_SPEND_KEY, JSON.stringify(cleanMerged));
    window.dispatchEvent(new Event("mb-nospend-updated"));
    return cleanMerged;
  } catch {
    return localDays;
  }
}

export async function markNoSpendDaySynced(apiBase, dateStr) {
  const updatedLocal = markNoSpendDay(dateStr);
  try {
    const res = await axios.post(`${apiBase}/no-spend-days`, { date: dateStr });
    if (Array.isArray(res.data)) {
      localStorage.setItem(NO_SPEND_KEY, JSON.stringify(res.data));
      window.dispatchEvent(new Event("mb-nospend-updated"));
      return res.data;
    }
  } catch {
    // Offline fallback already saved in localStorage
  }
  return updatedLocal;
}

export async function unmarkNoSpendDaySynced(apiBase, dateStr) {
  const updatedLocal = unmarkNoSpendDay(dateStr);
  try {
    const res = await axios.delete(`${apiBase}/no-spend-days/${dateStr}`);
    if (Array.isArray(res.data)) {
      localStorage.setItem(NO_SPEND_KEY, JSON.stringify(res.data));
      window.dispatchEvent(new Event("mb-nospend-updated"));
      return res.data;
    }
  } catch {
    // Offline fallback already saved in localStorage
  }
  return updatedLocal;
}

export async function syncLocalDebtLedgersToServer(apiBase, debts) {
  if (!Array.isArray(debts)) return;
  for (const d of debts) {
    const debtId = d.id || d._id;
    if (!debtId) continue;
    const key = `debt_payments_${debtId}`;
    let localPayments = [];
    try {
      const raw = localStorage.getItem(key);
      localPayments = raw ? JSON.parse(raw) : [];
    } catch {
      localPayments = [];
    }
    if (!Array.isArray(localPayments) || localPayments.length === 0) continue;

    const serverPayments = Array.isArray(d.payments) ? d.payments : [];
    if (serverPayments.length > 0) {
      // Server already has authoritative payment ledger; clear stale local copy
      localStorage.removeItem(key);
      continue;
    }

    // Migrate local-only ledger up to server via PATCH without double-deducting amount
    try {
      const totalPaid = localPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const origAmt =
        d.original_amount !== undefined && d.original_amount !== null
          ? Number(d.original_amount)
          : Math.round((Number(d.amount || 0) + totalPaid) * 100) / 100;

      const res = await axios.patch(`${apiBase}/debts/${debtId}`, {
        payments: localPayments.map((p) => ({
          id: p.id,
          amount: Number(p.amount) || 0,
          date: p.date || getLocalToday(),
          notes: p.notes || "",
        })),
        original_amount: origAmt,
        status: d.status || "pending",
      });

      if (res.data && Array.isArray(res.data.payments) && res.data.payments.length > 0) {
        localStorage.removeItem(key);
      }
    } catch {
      // Server may not accept payments patch yet; keep local ledger safely
    }
  }
}

export function getLastNotifiedDate() {
  return localStorage.getItem(LAST_NOTIFIED_KEY) || "";
}

export function setLastNotifiedDate(dateStr) {
  localStorage.setItem(LAST_NOTIFIED_KEY, dateStr);
}

export async function requestNotificationPermission() {
  if (!("Notification" in window)) {
    return "unsupported";
  }
  if (Notification.permission === "granted") {
    return "granted";
  }
  try {
    const permission = await Notification.requestPermission();
    return permission;
  } catch (e) {
    console.error("Notification permission error:", e);
    return "denied";
  }
}

export async function triggerExpenseNotification(
  title = "💸 Daily Expense Reminder",
  body = "Don't forget to log today's expenses in Money Balancer!"
) {
  if (!("Notification" in window)) return false;
  if (Notification.permission !== "granted") return false;

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && reg.showNotification) {
        await reg.showNotification(title, {
          body,
          icon: "/favicon.ico",
          badge: "/favicon.ico",
          tag: "daily-expense-reminder",
          renotify: true,
          data: { url: "/add-expense" },
        });
        return true;
      }
    }
    const n = new Notification(title, {
      body,
      icon: "/favicon.ico",
      tag: "daily-expense-reminder",
    });
    n.onclick = () => {
      window.focus();
      window.location.href = "/add-expense";
      n.close();
    };
    return true;
  } catch (e) {
    console.error("Failed to show notification:", e);
    return false;
  }
}

export function exportExpensesToCSV(expenses, filename = "expenses.csv") {
  if (!expenses || expenses.length === 0) return;
  const headers = ["Date", "Title", "Category", "Amount (INR)", "Payment Mode", "Notes"];
  const rows = expenses.map((e) => [
    e.date || "",
    `"${String(e.title || "").replace(/"/g, '""')}"`,
    e.category || "",
    Number(e.amount || 0).toFixed(2),
    e.payment_mode || "UPI",
    `"${String(e.notes || "").replace(/"/g, '""')}"`,
  ]);
  const csvContent =
    "data:text/csv;charset=utf-8," +
    [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// ---------- Indian Bank / UPI SMS Debit Parser ----------
const CATEGORY_KEYWORDS = {
  Food: [
    "swiggy",
    "zomato",
    "food",
    "restaurant",
    "cafe",
    "coffee",
    "tea",
    "bakery",
    "hotel",
    "domino",
    "kfc",
    "mcdonald",
    "blinkit",
    "zepto",
    "bigbasket",
    "eatsure",
    "tiffin",
    "mess",
    "canteen",
    "milk",
  ],
  Travel: [
    "rapido",
    "uber",
    "ola",
    "irctc",
    "redbus",
    "bus",
    "metro",
    "bmtc",
    "petrol",
    "fuel",
    "hpcl",
    "bpcl",
    "iocl",
    "shell",
    "fastag",
    "toll",
    "auto",
    "cab",
    "train",
    "flight",
  ],
  Shopping: [
    "amazon",
    "flipkart",
    "myntra",
    "ajio",
    "meesho",
    "dmart",
    "reliance",
    "zudio",
    "decathlon",
    "mall",
    "store",
    "mart",
    "supermarket",
    "grocer",
  ],
  Bills: [
    "jio",
    "airtel",
    "vodafone",
    "bsnl",
    "bescom",
    "electricity",
    "water",
    "gas",
    "broadband",
    "wifi",
    "recharge",
    "billdesk",
    "act fibernet",
    "tataplay",
    "bill",
  ],
  Entertainment: [
    "netflix",
    "spotify",
    "hotstar",
    "prime",
    "bookmyshow",
    "pvr",
    "inox",
    "youtube",
    "movie",
    "game",
  ],
  Healthcare: [
    "apollo",
    "medplus",
    "pharmacy",
    "hospital",
    "clinic",
    "doctor",
    "1mg",
    "pharmeasy",
    "medical",
    "health",
    "lab",
    "medicine",
  ],
  Education: [
    "udemy",
    "coursera",
    "college",
    "school",
    "fees",
    "book",
    "course",
    "tuition",
    "exam",
  ],
};

export function parseSingleBankSms(rawText) {
  if (!rawText || !String(rawText).trim()) return null;
  const text = String(rawText).trim();
  const lower = text.toLowerCase();

  // Ignore pure OTP messages
  if (
    (lower.includes("otp") || lower.includes("verification code")) &&
    !["debited", "spent", "paid", "deducted", "sent"].some((w) => lower.includes(w))
  ) {
    return null;
  }

  // Extract amount: Rs. 450.00, INR 1,250.50, ₹85, debited by 210.00
  const amountPatterns = [
    /(?:rs\.?|inr|₹|amt)\s*[:\-]?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i,
    /debited\s+(?:by|with|for)?\s*(?:rs\.?|inr|₹)?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i,
    /spent\s+(?:rs\.?|inr|₹)?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i,
    /paid\s+(?:rs\.?|inr|₹)?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i,
    /sent\s+(?:rs\.?|inr|₹)?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i,
  ];

  let amount = null;
  for (const pat of amountPatterns) {
    const m = text.match(pat);
    if (m && m[1]) {
      const val = parseFloat(m[1].replace(/,/g, ""));
      if (!isNaN(val) && val > 0) {
        amount = Math.round(val * 100) / 100;
        break;
      }
    }
  }

  if (!amount) return null;

  // Extract payee / merchant
  let payee = null;
  const payeePatterns = [
    /(?:to\s+vpa|paid\s+to|sent\s+to|trf\s+to|towards|to|at)\s+([A-Za-z0-9_.\-@ &]{2,35}?)(?:\s+on\b|\s+ref\b|\s+upi\b|\s+via\b|\s+avl\b|\s+bal\b|\.|,|$)/i,
    /upi[\/\-][0-9]+[\/\-]([A-Za-z0-9_.\- ]{2,30}?)(?:[\/\-]|\.|\s|$)/i,
    /info\s*:\s*([A-Za-z0-9_.\-\/ ]{3,35}?)(?:\.|,|$)/i,
  ];

  for (const pat of payeePatterns) {
    const m = text.match(pat);
    if (m && m[1]) {
      let candidate = m[1].replace(/^[ .,\-:/]+|[ .,\-:/]+$/g, "");
      const cl = candidate.toLowerCase();
      if (
        candidate &&
        !cl.startsWith("a/c") &&
        !cl.startsWith("ac ") &&
        !cl.startsWith("account") &&
        !cl.startsWith("xx") &&
        !cl.startsWith("card")
      ) {
        if (candidate.includes("@")) {
          candidate = candidate.split("@")[0];
        }
        candidate = candidate.replace(/\s+/g, " ").trim();
        if (candidate.length >= 2) {
          payee = candidate
            .split(" ")
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
            .join(" ");
          break;
        }
      }
    }
  }

  if (!payee) {
    payee = "UPI / Bank Debit";
  }

  // Detect category
  const combined = `${payee} ${text}`.toLowerCase();
  let category = "Other";
  for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS)) {
    if (words.some((w) => combined.includes(w))) {
      category = cat;
      break;
    }
  }

  return {
    id: `local_sms_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: payee,
    amount,
    category,
    date: getLocalToday(),
    raw_text: text.slice(0, 400),
    source: "local",
  };
}

export function parseBankSmsBatch(rawInput) {
  if (!rawInput || !String(rawInput).trim()) return [];
  // Split multiple SMS messages separated by blank lines or common bank prefixes
  const chunks = String(rawInput)
    .split(/\n\s*\n|\r?\n(?=(?:Dear|Rs\.|INR|₹|Your\s+A\/c|Acct|A\/c|Sent\s+Rs|Paid\s+Rs|Debited))/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const results = [];
  for (const chunk of chunks) {
    const parsed = parseSingleBankSms(chunk);
    if (parsed) results.push(parsed);
  }
  if (results.length === 0) {
    const single = parseSingleBankSms(rawInput);
    if (single) results.push(single);
  }
  return results;
}

const LOCAL_SMS_KEY = "mb_local_pending_sms";

export function getLocalPendingSms() {
  try {
    const raw = localStorage.getItem(LOCAL_SMS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return arr;
    }
  } catch (e) {
    console.error(e);
  }
  return [];
}

export function addLocalPendingSms(items) {
  const existing = getLocalPendingSms();
  const list = Array.isArray(items) ? items : [items];
  const updated = [...list, ...existing].slice(0, 50);
  localStorage.setItem(LOCAL_SMS_KEY, JSON.stringify(updated));
  window.dispatchEvent(new Event("mb-sms-updated"));
  return updated;
}

export function removeLocalPendingSms(id) {
  const existing = getLocalPendingSms();
  const updated = existing.filter((item) => item.id !== id);
  localStorage.setItem(LOCAL_SMS_KEY, JSON.stringify(updated));
  window.dispatchEvent(new Event("mb-sms-updated"));
  return updated;
}

// ---------- Default & Custom Expense Categories ----------
export const DEFAULT_CATEGORIES = [
  { id: "default_food", name: "Food", emoji: "🍔", color: "#667eea", isDefault: true },
  { id: "default_travel", name: "Travel", emoji: "🚗", color: "#4facfe", isDefault: true },
  { id: "default_shopping", name: "Shopping", emoji: "🛍️", color: "#43e97b", isDefault: true },
  { id: "default_bills", name: "Bills", emoji: "💡", color: "#764ba2", isDefault: true },
  { id: "default_entertainment", name: "Entertainment", emoji: "🎬", color: "#f59e0b", isDefault: true },
  { id: "default_healthcare", name: "Healthcare", emoji: "🏥", color: "#ef4444", isDefault: true },
  { id: "default_education", name: "Education", emoji: "📚", color: "#f093fb", isDefault: true },
  { id: "default_other", name: "Other", emoji: "📦", color: "#64748b", isDefault: true },
];

const CUSTOM_CATEGORIES_KEY = "mb_custom_categories";

export function getStoredCustomCategories() {
  try {
    const raw = localStorage.getItem(CUSTOM_CATEGORIES_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return arr;
    }
  } catch (e) {
    console.error("Failed to read custom categories", e);
  }
  return [];
}

export function saveStoredCustomCategories(list) {
  const clean = Array.isArray(list) ? list : [];
  localStorage.setItem(CUSTOM_CATEGORIES_KEY, JSON.stringify(clean));
  window.dispatchEvent(new Event("mb-categories-updated"));
  return clean;
}

export function getAllCategories() {
  const custom = getStoredCustomCategories();
  return [...DEFAULT_CATEGORIES, ...custom];
}

export function getCategoryMeta(categoryName) {
  const target = String(categoryName || "Other").trim().toLowerCase();
  const match = getAllCategories().find(
    (c) => String(c.name || "").trim().toLowerCase() === target
  );
  if (match) return match;
  return {
    id: `unknown_${target}`,
    name: categoryName || "Other",
    emoji: "🏷️",
    color: "#667eea",
    isDefault: false,
  };
}

let _lastCatsSyncAt = 0;

export async function fetchAndSyncCustomCategories(apiBase, force = false) {
  const now = Date.now();
  const localCats = getStoredCustomCategories();
  if (!force && now - _lastCatsSyncAt < 15000) {
    return getAllCategories();
  }
  try {
    const res = await axios.get(`${apiBase}/categories`);
    if (Array.isArray(res.data)) {
      const serverCats = [...res.data];
      const serverNames = new Set(
        serverCats.map((c) => String(c.name || "").trim().toLowerCase())
      );

      // Migrate any local-only custom categories up to the backend so mobile devices see them
      const localOnly = localCats.filter(
        (c) => c.name && !serverNames.has(String(c.name).trim().toLowerCase())
      );
      for (const lc of localOnly) {
        try {
          const postRes = await axios.post(`${apiBase}/categories`, {
            name: lc.name,
            emoji: lc.emoji || "🏷️",
            color: lc.color || "#667eea",
          });
          if (postRes.data && postRes.data.id) {
            serverCats.push(postRes.data);
            serverNames.add(String(postRes.data.name).trim().toLowerCase());
          }
        } catch {
          // Keep locally if upload fails
          serverCats.push(lc);
        }
      }

      _lastCatsSyncAt = Date.now();
      saveStoredCustomCategories(serverCats);
    }
  } catch {
    // Use cached custom categories if offline or backend update pending
  }
  return getAllCategories();
}

export async function createCustomCategorySynced(apiBase, { name, emoji = "🏷️", color = "#667eea" }) {
  const cleanName = String(name || "").trim();
  const cleanEmoji = String(emoji || "🏷️").trim() || "🏷️";
  const cleanColor = String(color || "#667eea").trim() || "#667eea";

  if (!cleanName) {
    throw new Error("Category name is required");
  }
  const existing = getAllCategories();
  if (existing.some((c) => c.name.trim().toLowerCase() === cleanName.toLowerCase())) {
    throw new Error("Category already exists");
  }

  let created = {
    id: `local_cat_${Date.now()}`,
    name: cleanName,
    emoji: cleanEmoji,
    color: cleanColor,
    isDefault: false,
  };

  try {
    const res = await axios.post(`${apiBase}/categories`, {
      name: cleanName,
      emoji: cleanEmoji,
      color: cleanColor,
    });
    if (res.data && res.data.id) {
      created = res.data;
    }
  } catch (err) {
    // If backend validation failed (e.g. 400), bubble it up; only fallback on 404/network
    if (err.response && err.response.status !== 404) {
      const msg = err.response?.data?.detail || "Failed to add category";
      throw new Error(typeof msg === "string" ? msg : "Failed to add category");
    }
  }

  const nextCustom = [...getStoredCustomCategories(), created];
  saveStoredCustomCategories(nextCustom);
  return { created, all: getAllCategories() };
}

export async function deleteCustomCategorySynced(apiBase, categoryId) {
  try {
    if (!String(categoryId).startsWith("local_cat_")) {
      await axios.delete(`${apiBase}/categories/${categoryId}`);
    }
  } catch {
    // Ignore 404 fallback errors
  }
  const nextCustom = getStoredCustomCategories().filter((c) => c.id !== categoryId);
  saveStoredCustomCategories(nextCustom);
  return getAllCategories();
}

// ---------- User Session Isolation for Browser Caches ----------
const ACTIVE_USER_KEY = "mb_active_user";

export function clearUserSessionCaches(nextUsername = "") {
  try {
    const prevUser = (localStorage.getItem(ACTIVE_USER_KEY) || "").trim().toLowerCase();
    const nextUser = String(nextUsername || "").trim().toLowerCase();

    // Always clear server-backed caches & sync cooldowns so data never bleeds between sessions
    localStorage.removeItem(NO_SPEND_KEY);
    localStorage.removeItem(CUSTOM_CATEGORIES_KEY);
    localStorage.removeItem(LOCAL_SMS_KEY);
    localStorage.removeItem(LAST_NOTIFIED_KEY);
    localStorage.removeItem("mb_notes_cache");
    _lastNoSpendSyncAt = 0;
    _lastCatsSyncAt = 0;

    // If switching to a different account (or registering a brand new user), clear local fallback caches too
    if (nextUser && prevUser !== nextUser) {
      localStorage.removeItem("mb_savings_tx_modes");
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k && k.startsWith("debt_payments_")) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    }

    if (nextUser) {
      localStorage.setItem(ACTIVE_USER_KEY, nextUser);
    }
  } catch (e) {
    console.error("Failed clearing session caches:", e);
  }
}


