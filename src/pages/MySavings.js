import { useEffect, useState, useMemo } from "react";
import axios from "axios";
import { toast } from "sonner";
import {
  PiggyBank,
  Lock,
  Unlock,
  KeyRound,
  Eye,
  EyeOff,
  Plus,
  Minus,
  Trash2,
  Search,
  Calculator,
  ArrowUpRight,
  ArrowDownLeft,
  ShieldCheck,
  Calendar,
  Edit,
  Target,
  Wallet,
  Smartphone,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  getLocalToday,
  formatINR,
  formatDateDisplay,
  evaluateMathExpression,
} from "@/lib/financeUtils";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const getErrorMessage = (error, fallback = "An unexpected error occurred") => {
  if (!error) return fallback;
  const detail = error.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d) => (typeof d === "string" ? d : d.msg || JSON.stringify(d)))
      .join(", ");
  }
  if (detail && typeof detail === "object") {
    return detail.msg || detail.message || JSON.stringify(detail);
  }
  if (error.response?.data?.message) return String(error.response.data.message);
  if (error.message) return String(error.message);
  return fallback;
};

// Local mode fallback so Cash vs Online works immediately even if backend redeploy is pending
const SAVINGS_MODES_KEY = "mb_savings_tx_modes";

const getSavedTxModes = () => {
  try {
    const raw = localStorage.getItem(SAVINGS_MODES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const setSavedTxMode = (txId, mode) => {
  if (!txId) return;
  try {
    const current = getSavedTxModes();
    current[txId] = mode === "cash" ? "cash" : "online";
    localStorage.setItem(SAVINGS_MODES_KEY, JSON.stringify(current));
  } catch {}
};

const removeSavedTxMode = (txId) => {
  if (!txId) return;
  try {
    const current = getSavedTxModes();
    if (txId in current) {
      delete current[txId];
      localStorage.setItem(SAVINGS_MODES_KEY, JSON.stringify(current));
    }
  } catch {}
};

export default function MySavings() {
  // Vault lock / auth state (kept in component memory only so navigating away re-locks it)
  const [statusLoading, setStatusLoading] = useState(true);
  const [backendPendingDeploy, setBackendPendingDeploy] = useState(false);
  const [hasSecretCode, setHasSecretCode] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [activeSecretCode, setActiveSecretCode] = useState("");

  // Unlock / Setup form state
  const [codeInput, setCodeInput] = useState("");
  const [confirmCodeInput, setConfirmCodeInput] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Forgot / Reset via account password
  const [showForgotReset, setShowForgotReset] = useState(false);
  const [resetAccountPassword, setResetAccountPassword] = useState("");
  const [resetNewCode, setResetNewCode] = useState("");
  const [resetConfirmCode, setResetConfirmCode] = useState("");

  // Change secret code modal (when unlocked)
  const [openChangeCodeDialog, setOpenChangeCodeDialog] = useState(false);
  const [changeCodeData, setChangeCodeData] = useState({
    currentCode: "",
    newCode: "",
    confirmCode: "",
  });
  const [changeCodeSubmitting, setChangeCodeSubmitting] = useState(false);

  // Savings Data State
  const [balance, setBalance] = useState(0);
  const [cashBalance, setCashBalance] = useState(0);
  const [onlineBalance, setOnlineBalance] = useState(0);
  const [totalAdded, setTotalAdded] = useState(0);
  const [totalDeducted, setTotalDeducted] = useState(0);
  const [transactions, setTransactions] = useState([]);
  const [goals, setGoals] = useState([]);

  // Add / Deduct Transaction Form State
  const [txType, setTxType] = useState("add"); // "add" | "deduct"
  const [txMode, setTxMode] = useState("online"); // "cash" | "online"
  const [amountInput, setAmountInput] = useState("");
  const [dateInput, setDateInput] = useState(getLocalToday());
  const [notesInput, setNotesInput] = useState("");
  const [selectedGoalId, setSelectedGoalId] = useState("");
  const [txSubmitting, setTxSubmitting] = useState(false);

  // Edit Savings Entry Modal State
  const [openEditTxDialog, setOpenEditTxDialog] = useState(false);
  const [editingTx, setEditingTx] = useState(null);
  const [editTxData, setEditTxData] = useState({
    tx_type: "add",
    mode: "online",
    amount: "",
    date: getLocalToday(),
    notes: "",
    goal_id: "",
  });
  const [editTxSubmitting, setEditTxSubmitting] = useState(false);

  // Savings Goal Modal State
  const [openGoalDialog, setOpenGoalDialog] = useState(false);
  const [editingGoal, setEditingGoal] = useState(null);
  const [goalFormData, setGoalFormData] = useState({
    name: "",
    target_amount: "",
    emoji: "🎯",
    notes: "",
  });
  const [goalSubmitting, setGoalSubmitting] = useState(false);

  // Ledger Search & Filter
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [modeFilter, setModeFilter] = useState("all");
  const [goalFilter, setGoalFilter] = useState("all"); // "all" | "add" | "deduct"

  useEffect(() => {
    checkSavingsStatus();
  }, []);

  const checkSavingsStatus = async () => {
    setStatusLoading(true);
    setBackendPendingDeploy(false);
    try {
      const res = await axios.get(`${API}/savings/status`);
      setHasSecretCode(Boolean(res.data?.has_secret_code));
    } catch (error) {
      console.error("Error checking savings status:", error);
      if (error.response?.status === 404) {
        setBackendPendingDeploy(true);
      } else {
        toast.error(getErrorMessage(error, "Failed to load My Savings status"));
      }
    } finally {
      setStatusLoading(false);
    }
  };

  const syncPendingModesToServer = async (serverTxs, code) => {
    const savedModes = getSavedTxModes();
    const pendingEntries = Object.entries(savedModes);
    if (pendingEntries.length === 0 || !code) return;

    let syncedAny = false;
    for (const [txId, wantedMode] of pendingEntries) {
      const match = (serverTxs || []).find((t) => t.id === txId);
      if (!match) {
        removeSavedTxMode(txId);
        continue;
      }
      if ((match.mode || "online").toLowerCase() === wantedMode) {
        removeSavedTxMode(txId);
        continue;
      }
      try {
        await axios.patch(`${API}/savings/transactions/${txId}`, {
          secret_code: code,
          mode: wantedMode,
        });
        removeSavedTxMode(txId);
        syncedAny = true;
      } catch {
        // Keep in localStorage if backend patch fails
      }
    }
    if (syncedAny) {
      try {
        const res = await axios.post(`${API}/savings/unlock`, { secret_code: code });
        applySummaryData(res.data, code);
      } catch {}
    }
  };

  const applySummaryData = (data, codeOverride = "") => {
    const rawTxs = Array.isArray(data?.transactions) ? data.transactions : [];
    const totalBal = Number(data?.balance) || 0;
    const hasServerModeSupport =
      data?.cash_balance !== undefined && data?.cash_balance !== null;

    if (hasServerModeSupport) {
      setBalance(totalBal);
      setCashBalance(Number(data.cash_balance) || 0);
      setOnlineBalance(Number(data.online_balance) || 0);
      setTotalAdded(Number(data?.total_added) || 0);
      setTotalDeducted(Number(data?.total_deducted) || 0);
      setTransactions(rawTxs);
      setGoals(Array.isArray(data?.goals) ? data.goals : []);

      // Sync any locally cached Cash/Online mode tags up to the newly deployed backend
      const secret = codeOverride || activeSecretCode;
      if (secret && Object.keys(getSavedTxModes()).length > 0) {
        syncPendingModesToServer(rawTxs, secret);
      }
    } else {
      const savedModes = getSavedTxModes();
      let cashBal = 0;
      const mergedTxs = rawTxs.map((tx) => {
        const resolvedMode =
          savedModes[tx.id] ||
          ((tx.mode || "online").toLowerCase() === "cash" ? "cash" : "online");
        const amt = Number(tx.amount) || 0;
        if (resolvedMode === "cash") {
          cashBal += tx.tx_type === "deduct" ? -amt : amt;
        }
        return { ...tx, mode: resolvedMode };
      });
      cashBal = Math.round(cashBal * 100) / 100;
      const onlineBal = Math.round((totalBal - cashBal) * 100) / 100;

      setBalance(totalBal);
      setCashBalance(cashBal);
      setOnlineBalance(onlineBal);
      setTotalAdded(Number(data?.total_added) || 0);
      setTotalDeducted(Number(data?.total_deducted) || 0);
      setTransactions(mergedTxs);
      setGoals(Array.isArray(data?.goals) ? data.goals : []);
    }
  };

  const handleSetupFirstCode = async (e) => {
    e.preventDefault();
    const cleanCode = codeInput.trim();
    if (cleanCode.length < 4) {
      toast.error("Secret code must be at least 4 characters long");
      return;
    }
    if (cleanCode !== confirmCodeInput.trim()) {
      toast.error("Secret codes do not match");
      return;
    }

    setAuthSubmitting(true);
    try {
      await axios.post(`${API}/savings/setup-code`, {
        secret_code: cleanCode,
      });
      const unlockRes = await axios.post(`${API}/savings/unlock`, {
        secret_code: cleanCode,
      });
      setHasSecretCode(true);
      setActiveSecretCode(cleanCode);
      setUnlocked(true);
      applySummaryData(unlockRes.data, cleanCode);
      setCodeInput("");
      setConfirmCodeInput("");
      toast.success("Secret code created! My Savings vault is now open.");
    } catch (error) {
      console.error("Error setting up savings code:", error);
      toast.error(getErrorMessage(error, "Failed to create secret code"));
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleUnlockVault = async (e) => {
    e.preventDefault();
    const cleanCode = codeInput.trim();
    if (!cleanCode) {
      toast.error("Please enter your secret code");
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = await axios.post(`${API}/savings/unlock`, {
        secret_code: cleanCode,
      });
      setActiveSecretCode(cleanCode);
      setUnlocked(true);
      applySummaryData(res.data, cleanCode);
      setCodeInput("");
      toast.success("My Savings unlocked");
    } catch (error) {
      console.error("Unlock failed:", error);
      toast.error(getErrorMessage(error, "Incorrect secret code"));
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleForgotResetSubmit = async (e) => {
    e.preventDefault();
    const newCode = resetNewCode.trim();
    if (newCode.length < 4) {
      toast.error("New secret code must be at least 4 characters");
      return;
    }
    if (newCode !== resetConfirmCode.trim()) {
      toast.error("New secret codes do not match");
      return;
    }
    if (!resetAccountPassword) {
      toast.error("Enter your MoneyBalancer account login password");
      return;
    }

    setAuthSubmitting(true);
    try {
      await axios.post(`${API}/savings/setup-code`, {
        secret_code: newCode,
        account_password: resetAccountPassword,
      });
      const unlockRes = await axios.post(`${API}/savings/unlock`, {
        secret_code: newCode,
      });
      setActiveSecretCode(newCode);
      setUnlocked(true);
      setShowForgotReset(false);
      setResetAccountPassword("");
      setResetNewCode("");
      setResetConfirmCode("");
      applySummaryData(unlockRes.data, newCode);
      toast.success("Secret code reset and My Savings unlocked!");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to reset secret code"));
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLockVault = () => {
    setUnlocked(false);
    setActiveSecretCode("");
    setTransactions([]);
    setGoals([]);
    setBalance(0);
    setCashBalance(0);
    setOnlineBalance(0);
    setTotalAdded(0);
    setTotalDeducted(0);
    setCodeInput("");
    toast.info("My Savings locked");
  };

  const handleChangeCodeSubmit = async (e) => {
    e.preventDefault();
    const newCode = changeCodeData.newCode.trim();
    if (newCode.length < 4) {
      toast.error("New secret code must be at least 4 characters");
      return;
    }
    if (newCode !== changeCodeData.confirmCode.trim()) {
      toast.error("New secret codes do not match");
      return;
    }

    setChangeCodeSubmitting(true);
    try {
      await axios.post(`${API}/savings/setup-code`, {
        secret_code: newCode,
        current_secret_code: changeCodeData.currentCode.trim(),
      });
      setActiveSecretCode(newCode);
      setOpenChangeCodeDialog(false);
      setChangeCodeData({ currentCode: "", newCode: "", confirmCode: "" });
      toast.success("My Savings secret code updated!");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to update secret code"));
    } finally {
      setChangeCodeSubmitting(false);
    }
  };

  // Amount & Live Preview calculations
  const rawAmountStr = String(amountInput || "").trim();
  const hasMathOperator = /[+\-*/]/.test(rawAmountStr.replace(/^-/, ""));
  const calculatedAmount = evaluateMathExpression(rawAmountStr);
  const parsedAmount =
    calculatedAmount !== null ? calculatedAmount : parseFloat(rawAmountStr) || 0;

  const activeModeBalance = txMode === "cash" ? cashBalance : onlineBalance;
  const activeModeLabel = txMode === "cash" ? "Cash" : "Online";

  const isInsufficientBalance =
    txType === "deduct" && parsedAmount > 0 && (parsedAmount > balance || parsedAmount > activeModeBalance);

  const previewModeBalance = useMemo(() => {
    if (!parsedAmount || parsedAmount <= 0 || isNaN(parsedAmount)) return activeModeBalance;
    return txType === "add"
      ? Math.round((activeModeBalance + parsedAmount) * 100) / 100
      : Math.round((activeModeBalance - parsedAmount) * 100) / 100;
  }, [activeModeBalance, parsedAmount, txType]);

  const previewBalance = useMemo(() => {
    if (!parsedAmount || parsedAmount <= 0 || isNaN(parsedAmount)) return balance;
    return txType === "add"
      ? Math.round((balance + parsedAmount) * 100) / 100
      : Math.round((balance - parsedAmount) * 100) / 100;
  }, [balance, parsedAmount, txType]);

  const handleTransactionSubmit = async (e) => {
    e.preventDefault();
    if (!parsedAmount || parsedAmount <= 0 || isNaN(parsedAmount)) {
      toast.error("Please enter a valid amount greater than 0");
      return;
    }
    if (!dateInput) {
      toast.error("Please select a date");
      return;
    }
    if (txType === "deduct") {
      if (parsedAmount > balance) {
        toast.error(
          `Cannot deduct ₹${formatINR(parsedAmount)}: your total savings balance is ₹${formatINR(balance)}`
        );
        return;
      }
      if (parsedAmount > activeModeBalance) {
        toast.error(
          `Cannot deduct ₹${formatINR(parsedAmount)} from ${activeModeLabel}: available ${activeModeLabel} balance is ₹${formatINR(activeModeBalance)}`
        );
        return;
      }
    }

    setTxSubmitting(true);
    const prevIds = new Set(transactions.map((t) => t.id));
    try {
      const res = await axios.post(`${API}/savings/transactions`, {
        secret_code: activeSecretCode,
        tx_type: txType,
        mode: txMode,
        amount: parsedAmount,
        date: dateInput,
        notes: notesInput.trim(),
        goal_id: selectedGoalId || null,
      });

      const returnedTxs = Array.isArray(res.data?.transactions) ? res.data.transactions : [];
      const createdTx = returnedTxs.find((t) => !prevIds.has(t.id));
      if (createdTx && res.data?.cash_balance === undefined) {
        setSavedTxMode(createdTx.id, txMode);
      }

      applySummaryData(res.data);
      toast.success(
        txType === "add"
          ? `Added ₹${formatINR(parsedAmount)} (${activeModeLabel}) to My Savings! Total: ₹${formatINR(res.data.balance)}`
          : `Deducted ₹${formatINR(parsedAmount)} (${activeModeLabel}) from My Savings. Total: ₹${formatINR(res.data.balance)}`
      );
      setAmountInput("");
      setNotesInput("");
      setDateInput(getLocalToday());
    } catch (error) {
      console.error("Error saving transaction:", error);
      toast.error(getErrorMessage(error, "Failed to save savings entry"));
    } finally {
      setTxSubmitting(false);
    }
  };

  const handleDeleteTransaction = async (txId) => {
    if (!window.confirm("Delete this savings entry? Your total balance will be recalculated.")) {
      return;
    }
    try {
      const res = await axios.delete(`${API}/savings/transactions/${txId}`, {
        headers: { "X-Savings-Code": activeSecretCode },
      });
      removeSavedTxMode(txId);
      applySummaryData(res.data);
      toast.success("Savings entry deleted and balance updated");
    } catch (error) {
      console.error("Error deleting savings entry:", error);
      toast.error(getErrorMessage(error, "Failed to delete savings entry"));
    }
  };

  // Edit Existing Savings Entry
  const openEditTxModal = (tx) => {
    setEditingTx(tx);
    setEditTxData({
      tx_type: tx.tx_type || "add",
      mode: (tx.mode || "online").toLowerCase() === "cash" ? "cash" : "online",
      amount: String(tx.amount || ""),
      date: tx.date || getLocalToday(),
      notes: tx.notes || "",
      goal_id: tx.goal_id || "",
    });
    setOpenEditTxDialog(true);
  };

  const handleEditTxSubmit = async (e) => {
    e.preventDefault();
    if (!editingTx) return;
    const calc = evaluateMathExpression(String(editTxData.amount || "").trim());
    const finalAmt = calc !== null ? calc : parseFloat(editTxData.amount);
    if (!finalAmt || isNaN(finalAmt) || finalAmt <= 0) {
      toast.error("Please enter a valid amount greater than 0");
      return;
    }
    if (!editTxData.date) {
      toast.error("Please select a date");
      return;
    }

    const targetMode = editTxData.mode === "cash" ? "cash" : "online";
    setEditTxSubmitting(true);
    try {
      let summaryPayload = null;
      try {
        const res = await axios.patch(`${API}/savings/transactions/${editingTx.id}`, {
          secret_code: activeSecretCode,
          tx_type: editTxData.tx_type,
          mode: targetMode,
          amount: finalAmt,
          date: editTxData.date,
          notes: editTxData.notes.trim(),
          goal_id: editTxData.goal_id || null,
        });
        summaryPayload = res.data;
        removeSavedTxMode(editingTx.id);
      } catch (apiError) {
        const status = apiError.response?.status;
        if (status === 405 || status === 404) {
          // Fallback for older backend without PATCH: delete old entry, then create updated entry (with rollback safety)
          const prevIds = new Set(transactions.filter((t) => t.id !== editingTx.id).map((t) => t.id));
          await axios.delete(`${API}/savings/transactions/${editingTx.id}`, {
            headers: { "X-Savings-Code": activeSecretCode },
          });
          removeSavedTxMode(editingTx.id);

          try {
            const createRes = await axios.post(`${API}/savings/transactions`, {
              secret_code: activeSecretCode,
              tx_type: editTxData.tx_type,
              mode: targetMode,
              amount: finalAmt,
              date: editTxData.date,
              notes: editTxData.notes.trim(),
              goal_id: editTxData.goal_id || null,
            });
            summaryPayload = createRes.data;
            const returnedTxs = Array.isArray(summaryPayload?.transactions)
              ? summaryPayload.transactions
              : [];
            const newTx = returnedTxs.find((t) => !prevIds.has(t.id));
            if (newTx && summaryPayload?.cash_balance === undefined) {
              setSavedTxMode(newTx.id, targetMode);
            }
          } catch (recreateErr) {
            // Rollback original entry if replacement failed
            try {
              const rbRes = await axios.post(`${API}/savings/transactions`, {
                secret_code: activeSecretCode,
                tx_type: editingTx.tx_type || "add",
                mode: editingTx.mode || "online",
                amount: Number(editingTx.amount),
                date: editingTx.date || getLocalToday(),
                notes: editingTx.notes || "",
              });
              const rbTxs = Array.isArray(rbRes.data?.transactions) ? rbRes.data.transactions : [];
              const rbTx = rbTxs.find((t) => !prevIds.has(t.id));
              if (rbTx) setSavedTxMode(rbTx.id, editingTx.mode || "online");
              applySummaryData(rbRes.data);
            } catch {}
            throw recreateErr;
          }
        } else {
          throw apiError;
        }
      }

      if (summaryPayload) {
        applySummaryData(summaryPayload);
      }
      setOpenEditTxDialog(false);
      setEditingTx(null);
      toast.success("Savings entry updated!");
    } catch (error) {
      console.error("Error updating savings entry:", error);
      toast.error(getErrorMessage(error, "Failed to update savings entry"));
    } finally {
      setEditTxSubmitting(false);
    }
  };

  // Savings Goal Bucket Handlers
  const openCreateGoalModal = () => {
    setEditingGoal(null);
    setGoalFormData({ name: "", target_amount: "", emoji: "🎯", notes: "" });
    setOpenGoalDialog(true);
  };

  const openEditGoalModal = (goal) => {
    setEditingGoal(goal);
    setGoalFormData({
      name: goal.name || "",
      target_amount: String(goal.target_amount || ""),
      emoji: goal.emoji || "🎯",
      notes: goal.notes || "",
    });
    setOpenGoalDialog(true);
  };

  const handleGoalSubmit = async (e) => {
    e.preventDefault();
    const cleanName = goalFormData.name.trim();
    const targetAmt = parseFloat(goalFormData.target_amount);
    if (!cleanName || !targetAmt || isNaN(targetAmt) || targetAmt <= 0) {
      toast.error("Please enter a goal name and valid target amount");
      return;
    }

    setGoalSubmitting(true);
    try {
      let res;
      if (editingGoal) {
        res = await axios.patch(`${API}/savings/goals/${editingGoal.id}`, {
          secret_code: activeSecretCode,
          name: cleanName,
          target_amount: targetAmt,
          emoji: goalFormData.emoji || "🎯",
          notes: goalFormData.notes.trim(),
        });
        toast.success("Savings goal updated!");
      } else {
        res = await axios.post(`${API}/savings/goals`, {
          secret_code: activeSecretCode,
          name: cleanName,
          target_amount: targetAmt,
          emoji: goalFormData.emoji || "🎯",
          notes: goalFormData.notes.trim(),
        });
        toast.success(`Goal "${cleanName}" created!`);
      }
      applySummaryData(res.data);
      setOpenGoalDialog(false);
    } catch (error) {
      console.error("Error saving goal:", error);
      if (error.response?.status === 404) {
        toast.error("Savings Goals require Render backend redeploy (Manual Deploy → Deploy latest commit).");
      } else {
        toast.error(getErrorMessage(error, "Failed to save goal"));
      }
    } finally {
      setGoalSubmitting(false);
    }
  };

  const handleDeleteGoal = async (goal) => {
    if (!window.confirm(`Delete goal "${goal.name}"? Your money entries will still be preserved.`)) {
      return;
    }
    try {
      const res = await axios.delete(`${API}/savings/goals/${goal.id}`, {
        headers: { "X-Savings-Code": activeSecretCode },
      });
      applySummaryData(res.data);
      if (selectedGoalId === goal.id) setSelectedGoalId("");
      if (goalFilter === goal.id) setGoalFilter("all");
      toast.success("Goal removed");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to delete goal"));
    }
  };

  const applyQuickChip = (val) => {
    if (txType === "add") {
      const next = Math.round((parsedAmount + val) * 100) / 100;
      setAmountInput(String(next));
    } else {
      setAmountInput(String(val));
    }
  };

  const filteredTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (typeFilter !== "all" && tx.tx_type !== typeFilter) return false;
      const normalizedMode = (tx.mode || "online").toLowerCase() === "cash" ? "cash" : "online";
      if (modeFilter !== "all" && normalizedMode !== modeFilter) return false;
      if (goalFilter !== "all") {
        if (goalFilter === "unallocated" && tx.goal_id) return false;
        if (goalFilter !== "unallocated" && tx.goal_id !== goalFilter) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          (tx.notes || "").toLowerCase().includes(q) ||
          (tx.goal_name || "").toLowerCase().includes(q) ||
          normalizedMode.includes(q) ||
          (tx.date || "").toLowerCase().includes(q) ||
          String(tx.amount || "").includes(q)
        );
      }
      return true;
    });
  }, [transactions, typeFilter, modeFilter, goalFilter, searchQuery]);

  if (statusLoading) {
    return (
      <div className="page-container">
        <h1 className="page-title">Loading My Savings...</h1>
      </div>
    );
  }

  // ---------------- LOCKED / SETUP GATE VIEW ----------------
  if (!unlocked) {
    return (
      <div className="page-container" data-testid="savings-lock-page">
        <div className="page-header">
          <h1 className="page-title">My Savings</h1>
          <p className="page-subtitle">
            Private savings vault protected by your dedicated secret code
          </p>
        </div>

        <div
          className="card"
          style={{
            maxWidth: "440px",
            margin: "2.5rem auto",
            padding: "2rem",
            textAlign: "center",
          }}
        >
          <div
            style={{
              width: "64px",
              height: "64px",
              borderRadius: "18px",
              background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
              color: "white",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 1.25rem auto",
              boxShadow: "0 8px 20px rgba(102, 126, 234, 0.3)",
            }}
          >
            {hasSecretCode ? <Lock size={28} /> : <ShieldCheck size={28} />}
          </div>

          {backendPendingDeploy ? (
            <>
              <h2
                style={{
                  fontFamily: "'Space Grotesk', sans-serif",
                  fontSize: "1.35rem",
                  fontWeight: 700,
                  color: "#1e293b",
                  marginBottom: "0.5rem",
                }}
              >
                Backend Update Pending
              </h2>
              <p
                style={{
                  fontSize: "0.875rem",
                  color: "#64748b",
                  marginBottom: "1.25rem",
                  lineHeight: 1.55,
                }}
              >
                The new <strong>My Savings</strong> backend service is still deploying on Render. If it does not start automatically, open your Render Dashboard and click{" "}
                <strong>Manual Deploy → Deploy latest commit</strong>, then click Retry below.
              </p>
              <Button
                type="button"
                className="btn btn-primary"
                style={{ width: "100%", justifyContent: "center" }}
                onClick={checkSavingsStatus}
              >
                Retry Connection
              </Button>
            </>
          ) : !hasSecretCode ? (
            <>
              <h2
                style={{
                  fontFamily: "'Space Grotesk', sans-serif",
                  fontSize: "1.4rem",
                  fontWeight: 700,
                  color: "#1e293b",
                  marginBottom: "0.4rem",
                }}
              >
                Create Your Secret Savings Code
              </h2>
              <p
                style={{
                  fontSize: "0.875rem",
                  color: "#64748b",
                  marginBottom: "1.5rem",
                  lineHeight: 1.5,
                }}
              >
                Set a separate secret code (PIN or passphrase) to lock your{" "}
                <strong>My Savings</strong> vault. Only this secret code can open it.
              </p>

              <form onSubmit={handleSetupFirstCode} style={{ textAlign: "left" }}>
                <div className="form-group">
                  <label className="form-label">Secret Code (min 4 characters) *</label>
                  <div style={{ position: "relative" }}>
                    <input
                      type={showCode ? "text" : "password"}
                      className="form-input"
                      placeholder="Enter your secret code"
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value)}
                      autoFocus
                      required
                      style={{ paddingRight: "2.5rem" }}
                      data-testid="setup-savings-code-input"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCode(!showCode)}
                      style={{
                        position: "absolute",
                        right: "0.75rem",
                        top: "50%",
                        transform: "translateY(-50%)",
                        background: "none",
                        border: "none",
                        color: "#64748b",
                        cursor: "pointer",
                      }}
                    >
                      {showCode ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Confirm Secret Code *</label>
                  <input
                    type={showCode ? "text" : "password"}
                    className="form-input"
                    placeholder="Re-enter secret code"
                    value={confirmCodeInput}
                    onChange={(e) => setConfirmCodeInput(e.target.value)}
                    required
                    data-testid="setup-savings-confirm-input"
                  />
                </div>

                <Button
                  type="submit"
                  className="btn btn-primary"
                  style={{ width: "100%", justifyContent: "center", marginTop: "0.5rem" }}
                  disabled={authSubmitting}
                  data-testid="setup-savings-submit-btn"
                >
                  <ShieldCheck size={18} />
                  <span>
                    {authSubmitting ? "Securing Vault..." : "Save Secret Code & Open"}
                  </span>
                </Button>
              </form>
            </>
          ) : !showForgotReset ? (
            <>
              <h2
                style={{
                  fontFamily: "'Space Grotesk', sans-serif",
                  fontSize: "1.4rem",
                  fontWeight: 700,
                  color: "#1e293b",
                  marginBottom: "0.4rem",
                }}
              >
                My Savings is Locked
              </h2>
              <p
                style={{
                  fontSize: "0.875rem",
                  color: "#64748b",
                  marginBottom: "1.5rem",
                }}
              >
                Enter your secret code to view and manage your savings balance
              </p>

              <form onSubmit={handleUnlockVault} style={{ textAlign: "left" }}>
                <div className="form-group">
                  <label className="form-label">Secret Code *</label>
                  <div style={{ position: "relative" }}>
                    <input
                      type={showCode ? "text" : "password"}
                      className="form-input"
                      placeholder="Enter secret code"
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value)}
                      autoFocus
                      required
                      style={{ paddingRight: "2.5rem" }}
                      data-testid="unlock-savings-code-input"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCode(!showCode)}
                      style={{
                        position: "absolute",
                        right: "0.75rem",
                        top: "50%",
                        transform: "translateY(-50%)",
                        background: "none",
                        border: "none",
                        color: "#64748b",
                        cursor: "pointer",
                      }}
                    >
                      {showCode ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  className="btn btn-primary"
                  style={{ width: "100%", justifyContent: "center" }}
                  disabled={authSubmitting}
                  data-testid="unlock-savings-btn"
                >
                  <Unlock size={18} />
                  <span>{authSubmitting ? "Unlocking..." : "Unlock My Savings"}</span>
                </Button>
              </form>

              <button
                type="button"
                onClick={() => setShowForgotReset(true)}
                style={{
                  marginTop: "1.25rem",
                  background: "none",
                  border: "none",
                  color: "#667eea",
                  fontSize: "0.82rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Forgot secret code? Reset using login password
              </button>
            </>
          ) : (
            <>
              <h2
                style={{
                  fontFamily: "'Space Grotesk', sans-serif",
                  fontSize: "1.35rem",
                  fontWeight: 700,
                  color: "#1e293b",
                  marginBottom: "0.4rem",
                }}
              >
                Reset Savings Secret Code
              </h2>
              <p
                style={{
                  fontSize: "0.85rem",
                  color: "#64748b",
                  marginBottom: "1.25rem",
                }}
              >
                Verify with your account login password to set a new secret code
              </p>

              <form onSubmit={handleForgotResetSubmit} style={{ textAlign: "left" }}>
                <div className="form-group">
                  <label className="form-label">Account Login Password *</label>
                  <input
                    type="password"
                    className="form-input"
                    placeholder="Your MoneyBalancer login password"
                    value={resetAccountPassword}
                    onChange={(e) => setResetAccountPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">New Secret Code *</label>
                  <input
                    type="password"
                    className="form-input"
                    placeholder="Min 4 characters"
                    value={resetNewCode}
                    onChange={(e) => setResetNewCode(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Confirm New Secret Code *</label>
                  <input
                    type="password"
                    className="form-input"
                    placeholder="Re-enter new secret code"
                    value={resetConfirmCode}
                    onChange={(e) => setResetConfirmCode(e.target.value)}
                    required
                  />
                </div>
                <div style={{ display: "flex", gap: "0.6rem" }}>
                  <Button
                    type="button"
                    className="btn btn-secondary"
                    style={{ flex: 1 }}
                    onClick={() => setShowForgotReset(false)}
                  >
                    Back
                  </Button>
                  <Button
                    type="submit"
                    className="btn btn-primary"
                    style={{ flex: 2 }}
                    disabled={authSubmitting}
                  >
                    {authSubmitting ? "Resetting..." : "Reset & Unlock"}
                  </Button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    );
  }

  // ---------------- UNLOCKED MY SAVINGS VIEW ----------------
  const addedCount = transactions.filter((t) => t.tx_type === "add").length;
  const deductedCount = transactions.filter((t) => t.tx_type === "deduct").length;

  return (
    <div className="page-container" data-testid="my-savings-page">
      {/* Header */}
      <div className="page-header-flex">
        <div>
          <h1 className="page-title">My Savings</h1>
          <p className="page-subtitle">
            Private savings vault — add deposits or deduct withdrawals saved with date
          </p>
        </div>

        <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
          <Button
            type="button"
            className="btn btn-secondary"
            onClick={() => setOpenChangeCodeDialog(true)}
            data-testid="change-savings-code-btn"
          >
            <KeyRound size={16} />
            <span>Change Code</span>
          </Button>
          <Button
            type="button"
            className="btn btn-secondary"
            onClick={handleLockVault}
            style={{ color: "#764ba2", borderColor: "#ddd6fe", background: "#f5f3ff" }}
            data-testid="lock-savings-btn"
          >
            <Lock size={16} />
            <span>Lock Vault</span>
          </Button>
        </div>
      </div>

      {/* Change Secret Code Modal */}
      <Dialog
        open={openChangeCodeDialog}
        onOpenChange={(open) => {
          setOpenChangeCodeDialog(open);
          if (!open) setChangeCodeData({ currentCode: "", newCode: "", confirmCode: "" });
        }}
      >
        <DialogContent style={{ maxWidth: "420px" }}>
          <DialogHeader>
            <DialogTitle style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <KeyRound size={20} style={{ color: "#667eea" }} />
              <span>Change Secret Code</span>
            </DialogTitle>
            <DialogDescription>
              Update the secret code used to unlock My Savings
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleChangeCodeSubmit}>
            <div className="form-group">
              <label className="form-label">Current Secret Code *</label>
              <input
                type="password"
                className="form-input"
                value={changeCodeData.currentCode}
                onChange={(e) =>
                  setChangeCodeData({ ...changeCodeData, currentCode: e.target.value })
                }
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">New Secret Code (min 4 chars) *</label>
              <input
                type="password"
                className="form-input"
                value={changeCodeData.newCode}
                onChange={(e) =>
                  setChangeCodeData({ ...changeCodeData, newCode: e.target.value })
                }
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Confirm New Secret Code *</label>
              <input
                type="password"
                className="form-input"
                value={changeCodeData.confirmCode}
                onChange={(e) =>
                  setChangeCodeData({ ...changeCodeData, confirmCode: e.target.value })
                }
                required
              />
            </div>
            <Button
              type="submit"
              className="btn btn-primary"
              style={{ width: "100%" }}
              disabled={changeCodeSubmitting}
            >
              {changeCodeSubmitting ? "Updating..." : "Save New Secret Code"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Summary Stat Cards (Total Savings = Cash + Online) */}
      <div className="stats-grid">
        <div
          className="stat-card"
          style={{
            background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
            color: "white",
            borderColor: "transparent",
          }}
        >
          <div className="stat-header">
            <span
              className="card-title"
              style={{ color: "rgba(255,255,255,0.85)", marginBottom: 0 }}
            >
              Total Existing Savings
            </span>
            <div
              className="stat-icon"
              style={{ background: "rgba(255,255,255,0.2)", color: "white" }}
            >
              <PiggyBank size={22} />
            </div>
          </div>
          <div
            className="card-value"
            style={{ color: "white", fontSize: "2rem" }}
            data-testid="savings-balance-value"
          >
            ₹{formatINR(balance)}
          </div>
          <div className="card-subtitle" style={{ color: "rgba(255,255,255,0.88)", fontWeight: 500 }}>
            💵 ₹{formatINR(cashBalance)} Cash + 🏦 ₹{formatINR(onlineBalance)} Online
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-header">
            <span className="card-title" style={{ marginBottom: 0 }}>
              Cash Savings (In Hand)
            </span>
            <div
              className="stat-icon"
              style={{ background: "#ecfdf5", color: "#10b981" }}
            >
              <Wallet size={22} />
            </div>
          </div>
          <div className="card-value" style={{ color: "#10b981" }} data-testid="savings-cash-value">
            ₹{formatINR(cashBalance)}
          </div>
          <div className="card-subtitle">Physical cash stored</div>
        </div>

        <div className="stat-card">
          <div className="stat-header">
            <span className="card-title" style={{ marginBottom: 0 }}>
              Online / Account Savings
            </span>
            <div
              className="stat-icon"
              style={{ background: "#eef2ff", color: "#667eea" }}
            >
              <Smartphone size={22} />
            </div>
          </div>
          <div className="card-value" style={{ color: "#667eea" }} data-testid="savings-online-value">
            ₹{formatINR(onlineBalance)}
          </div>
          <div className="card-subtitle">Bank account / UPI savings</div>
        </div>

        <div className="stat-card">
          <div className="stat-header">
            <span className="card-title" style={{ marginBottom: 0 }}>
              Deposits & Withdrawals
            </span>
            <div
              className="stat-icon"
              style={{ background: "#f1f5f9", color: "#475569" }}
            >
              <ArrowDownLeft size={22} />
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
            <div style={{ fontSize: "1.05rem", fontWeight: 700, color: "#10b981" }}>
              +₹{formatINR(totalAdded)} ({addedCount})
            </div>
            <div style={{ fontSize: "1.05rem", fontWeight: 700, color: "#ef4444" }}>
              -₹{formatINR(totalDeducted)} ({deductedCount})
            </div>
          </div>
        </div>
      </div>

      {/* Edit Savings Entry Dialog */}
      <Dialog
        open={openEditTxDialog}
        onOpenChange={(open) => {
          setOpenEditTxDialog(open);
          if (!open) setEditingTx(null);
        }}
      >
        <DialogContent style={{ maxWidth: "460px" }}>
          <DialogHeader>
            <DialogTitle style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <Edit size={20} style={{ color: "#667eea" }} />
              <span>Edit Savings Entry</span>
            </DialogTitle>
            <DialogDescription>
              Update amount, type, date, goal bucket, or note. Balances recalculate automatically.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEditTxSubmit}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
              <div className="form-group">
                <label className="form-label">Type *</label>
                <select
                  className="form-select"
                  value={editTxData.tx_type}
                  onChange={(e) => setEditTxData({ ...editTxData, tx_type: e.target.value })}
                  data-testid="edit-savings-type"
                >
                  <option value="add">+ Add to Savings</option>
                  <option value="deduct">- Deduct from Savings</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Stored In *</label>
                <select
                  className="form-select"
                  value={editTxData.mode}
                  onChange={(e) => setEditTxData({ ...editTxData, mode: e.target.value })}
                  data-testid="edit-savings-mode"
                >
                  <option value="online">🏦 Online (Account)</option>
                  <option value="cash">💵 Cash (In Hand)</option>
                </select>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Amount (₹) *</label>
              <input
                type="text"
                inputMode="decimal"
                className="form-input"
                value={editTxData.amount}
                onChange={(e) => setEditTxData({ ...editTxData, amount: e.target.value })}
                required
                data-testid="edit-savings-amount"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Date *</label>
              <input
                type="date"
                className="form-input"
                value={editTxData.date}
                onChange={(e) => setEditTxData({ ...editTxData, date: e.target.value })}
                required
                data-testid="edit-savings-date"
              />
            </div>
            {goals.length > 0 && (
              <div className="form-group">
                <label className="form-label">Savings Goal Bucket (Optional)</label>
                <select
                  className="form-select"
                  value={editTxData.goal_id}
                  onChange={(e) => setEditTxData({ ...editTxData, goal_id: e.target.value })}
                >
                  <option value="">General Savings (No specific goal)</option>
                  {goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.emoji} {g.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="form-group">
              <label className="form-label">Note</label>
              <input
                type="text"
                className="form-input"
                placeholder="Optional note..."
                value={editTxData.notes}
                onChange={(e) => setEditTxData({ ...editTxData, notes: e.target.value })}
                data-testid="edit-savings-notes"
              />
            </div>
            <Button
              type="submit"
              className="btn btn-primary"
              style={{ width: "100%" }}
              disabled={editTxSubmitting}
              data-testid="save-edit-savings-btn"
            >
              {editTxSubmitting ? "Saving..." : "Save Changes"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create / Edit Savings Goal Modal */}
      <Dialog
        open={openGoalDialog}
        onOpenChange={(open) => {
          setOpenGoalDialog(open);
          if (!open) setEditingGoal(null);
        }}
      >
        <DialogContent style={{ maxWidth: "440px" }}>
          <DialogHeader>
            <DialogTitle style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <Target size={20} style={{ color: "#667eea" }} />
              <span>{editingGoal ? "Edit Savings Goal" : "Create Savings Goal"}</span>
            </DialogTitle>
            <DialogDescription>
              Create goal buckets (e.g. Emergency Fund, Gadget Fund) to track target progress.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleGoalSubmit}>
            <div style={{ display: "grid", gridTemplateColumns: "80px 1fr", gap: "0.75rem" }}>
              <div className="form-group">
                <label className="form-label">Icon</label>
                <input
                  type="text"
                  className="form-input"
                  value={goalFormData.emoji}
                  onChange={(e) => setGoalFormData({ ...goalFormData, emoji: e.target.value })}
                  maxLength={4}
                  style={{ textAlign: "center", fontSize: "1.25rem" }}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Goal Name *</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. Emergency Fund"
                  value={goalFormData.name}
                  onChange={(e) => setGoalFormData({ ...goalFormData, name: e.target.value })}
                  required
                  data-testid="goal-name-input"
                />
              </div>
            </div>
            <div className="chip-row" style={{ marginBottom: "1rem" }}>
              {[
                { emoji: "🛡️", name: "Emergency Fund" },
                { emoji: "💻", name: "Gadget Fund" },
                { emoji: "✈️", name: "Travel Fund" },
                { emoji: "🏍️", name: "Vehicle Fund" },
              ].map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  className="chip-btn"
                  style={{ fontSize: "0.75rem", padding: "0.2rem 0.55rem" }}
                  onClick={() =>
                    setGoalFormData((prev) => ({
                      ...prev,
                      emoji: preset.emoji,
                      name: prev.name || preset.name,
                    }))
                  }
                >
                  {preset.emoji} {preset.name}
                </button>
              ))}
            </div>
            <div className="form-group">
              <label className="form-label">Target Amount (₹) *</label>
              <input
                type="number"
                step="0.01"
                className="form-input"
                placeholder="e.g. 50000"
                value={goalFormData.target_amount}
                onChange={(e) => setGoalFormData({ ...goalFormData, target_amount: e.target.value })}
                required
                data-testid="goal-target-input"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Notes (Optional)</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. 6-month reserve"
                value={goalFormData.notes}
                onChange={(e) => setGoalFormData({ ...goalFormData, notes: e.target.value })}
              />
            </div>
            <Button
              type="submit"
              className="btn btn-primary"
              style={{ width: "100%" }}
              disabled={goalSubmitting}
              data-testid="goal-submit-btn"
            >
              {goalSubmitting ? "Saving..." : editingGoal ? "Save Goal" : "Create Goal"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Savings Goal Buckets Section */}
      <div className="card" style={{ marginBottom: "1.75rem" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "0.75rem",
            marginBottom: goals.length > 0 ? "1.1rem" : "0.5rem",
          }}
        >
          <div>
            <h3
              className="card-title"
              style={{
                marginBottom: "0.15rem",
                fontSize: "0.95rem",
                display: "flex",
                alignItems: "center",
                gap: "0.45rem",
              }}
            >
              <Target size={18} style={{ color: "#667eea" }} />
              <span>Savings Goal Buckets ({goals.length})</span>
            </h3>
            <p className="card-subtitle" style={{ fontSize: "0.8rem" }}>
              Track dedicated targets like Emergency Fund or Gadget Fund
            </p>
          </div>
          <Button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={openCreateGoalModal}
            style={{ borderColor: "#667eea", color: "#667eea" }}
            data-testid="add-savings-goal-btn"
          >
            <Plus size={15} />
            <span>New Goal</span>
          </Button>
        </div>

        {goals.length === 0 ? (
          <p className="card-subtitle" style={{ fontSize: "0.85rem", padding: "0.5rem 0" }}>
            No goal buckets yet. Tap <strong>+ New Goal</strong> to create a savings target.
          </p>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
              gap: "1rem",
            }}
          >
            {goals.map((goal) => {
              const isSelectedForEntry = selectedGoalId === goal.id;
              return (
                <div
                  key={goal.id}
                  onClick={() =>
                    setSelectedGoalId((prev) => (prev === goal.id ? "" : goal.id))
                  }
                  style={{
                    padding: "1rem",
                    borderRadius: "14px",
                    border: isSelectedForEntry
                      ? "2px solid #667eea"
                      : "1px solid var(--mb-border, #e2e8f0)",
                    background: isSelectedForEntry
                      ? "var(--mb-selected-bg, #f5f3ff)"
                      : "var(--mb-subtle-bg, #f8fafc)",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                  title="Click to select this goal for your next deposit/withdrawal"
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: "0.5rem",
                      marginBottom: "0.5rem",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", minWidth: 0 }}>
                      <span style={{ fontSize: "1.35rem" }}>{goal.emoji || "🎯"}</span>
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: "0.95rem",
                            color: "var(--mb-text, #1e293b)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {goal.name}
                        </div>
                        {goal.notes && (
                          <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                            {goal.notes}
                          </div>
                        )}
                      </div>
                    </div>
                    <div
                      style={{ display: "flex", gap: "0.25rem", flexShrink: 0 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: "0.25rem 0.4rem" }}
                        onClick={() => openEditGoalModal(goal)}
                        title="Edit Goal"
                      >
                        <Edit size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: "0.25rem 0.4rem", color: "#ef4444" }}
                        onClick={() => handleDeleteGoal(goal)}
                        title="Delete Goal"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "0.82rem",
                      fontWeight: 600,
                      marginBottom: "0.35rem",
                    }}
                  >
                    <span style={{ color: "#10b981" }}>₹{formatINR(goal.saved_amount)}</span>
                    <span style={{ color: "#64748b" }}>
                      of ₹{formatINR(goal.target_amount)} ({goal.progress_pct}%)
                    </span>
                  </div>
                  <div className="progress-track" style={{ margin: 0 }}>
                    <div
                      className="progress-fill"
                      style={{
                        width: `${Math.min(100, goal.progress_pct || 0)}%`,
                        background:
                          goal.progress_pct >= 100
                            ? "#10b981"
                            : "linear-gradient(90deg, #667eea 0%, #764ba2 100%)",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Deduct Action Form Card */}
      <div className="card" style={{ marginBottom: "1.75rem" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "0.75rem",
            marginBottom: "1.25rem",
          }}
        >
          <div>
            <h3 className="card-title" style={{ marginBottom: "0.15rem", fontSize: "0.95rem" }}>
              Update Savings Balance
            </h3>
            <p className="card-subtitle" style={{ fontSize: "0.78rem" }}>
              Choose Cash or Online — Total Savings automatically equals Cash + Online
            </p>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.6rem", alignItems: "center" }}>
            {/* Cash vs Online Mode Switcher */}
            <div
              style={{
                display: "inline-flex",
                background: "var(--mb-subtle-bg, #f1f5f9)",
                border: "1px solid var(--mb-border, #e2e8f0)",
                padding: "0.25rem",
                borderRadius: "12px",
                gap: "0.25rem",
              }}
            >
              <button
                type="button"
                onClick={() => setTxMode("cash")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.35rem",
                  padding: "0.45rem 0.9rem",
                  borderRadius: "9px",
                  border: "none",
                  cursor: "pointer",
                  fontWeight: 600,
                  fontSize: "0.82rem",
                  background: txMode === "cash" ? "#059669" : "transparent",
                  color: txMode === "cash" ? "white" : "#64748b",
                  transition: "all 0.15s ease",
                }}
                data-testid="savings-source-cash"
              >
                <Wallet size={15} />
                <span>💵 Cash</span>
              </button>
              <button
                type="button"
                onClick={() => setTxMode("online")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.35rem",
                  padding: "0.45rem 0.9rem",
                  borderRadius: "9px",
                  border: "none",
                  cursor: "pointer",
                  fontWeight: 600,
                  fontSize: "0.82rem",
                  background: txMode === "online" ? "#667eea" : "transparent",
                  color: txMode === "online" ? "white" : "#64748b",
                  transition: "all 0.15s ease",
                }}
                data-testid="savings-source-online"
              >
                <Smartphone size={15} />
                <span>🏦 Online</span>
              </button>
            </div>

            {/* Segmented Add / Deduct Switcher */}
            <div
              style={{
                display: "inline-flex",
                background: "var(--mb-subtle-bg, #f1f5f9)",
                border: "1px solid var(--mb-border, #e2e8f0)",
                padding: "0.25rem",
                borderRadius: "12px",
                gap: "0.25rem",
              }}
            >
              <button
                type="button"
                onClick={() => setTxType("add")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.35rem",
                  padding: "0.45rem 0.95rem",
                  borderRadius: "9px",
                  border: "none",
                  cursor: "pointer",
                  fontWeight: 600,
                  fontSize: "0.82rem",
                  background: txType === "add" ? "#10b981" : "transparent",
                  color: txType === "add" ? "white" : "#64748b",
                  transition: "all 0.15s ease",
                }}
                data-testid="savings-mode-add"
              >
                <Plus size={16} />
                <span>Add</span>
              </button>
              <button
                type="button"
                onClick={() => setTxType("deduct")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.35rem",
                  padding: "0.45rem 0.95rem",
                  borderRadius: "9px",
                  border: "none",
                  cursor: "pointer",
                  fontWeight: 600,
                  fontSize: "0.82rem",
                  background: txType === "deduct" ? "#ef4444" : "transparent",
                  color: txType === "deduct" ? "white" : "#64748b",
                  transition: "all 0.15s ease",
                }}
                data-testid="savings-mode-deduct"
              >
                <Minus size={16} />
                <span>Deduct</span>
              </button>
            </div>
          </div>
        </div>

        <form onSubmit={handleTransactionSubmit}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "1rem",
            }}
          >
            {/* Amount Field */}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "0.35rem",
                }}
              >
                <label className="form-label" style={{ marginBottom: 0 }}>
                  {txType === "add" ? "Amount to Add (₹) *" : "Amount to Deduct (₹) *"}
                </label>
                <span style={{ fontSize: "0.72rem", color: "#667eea" }}>
                  <Calculator size={12} style={{ display: "inline", marginRight: "3px" }} />
                  Supports math
                </span>
              </div>
              <input
                type="text"
                inputMode="decimal"
                className="form-input"
                placeholder="e.g. 1000 or 500+500"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                required
                data-testid="savings-amount-input"
              />
              {hasMathOperator && calculatedAmount !== null && (
                <div
                  style={{
                    marginTop: "0.3rem",
                    fontSize: "0.8rem",
                    color: "#059669",
                    fontWeight: 600,
                  }}
                >
                  = ₹{formatINR(calculatedAmount)}
                </div>
              )}

              {/* Quick Chips */}
              <div className="chip-row" style={{ marginTop: "0.5rem" }}>
                {txType === "add" ? (
                  [500, 1000, 2000, 5000].map((val) => (
                    <button
                      key={val}
                      type="button"
                      className="chip-btn"
                      style={{ fontSize: "0.72rem", padding: "0.2rem 0.55rem" }}
                      onClick={() => applyQuickChip(val)}
                    >
                      +₹{val.toLocaleString("en-IN")}
                    </button>
                  ))
                ) : (
                  <>
                    {[500, 1000, 2000].map((val) => (
                      <button
                        key={val}
                        type="button"
                        className="chip-btn"
                        style={{ fontSize: "0.72rem", padding: "0.2rem 0.55rem" }}
                        onClick={() => applyQuickChip(val)}
                      >
                        ₹{val.toLocaleString("en-IN")}
                      </button>
                    ))}
                    {activeModeBalance > 0 && (
                      <button
                        type="button"
                        className="chip-btn"
                        style={{ fontSize: "0.72rem", padding: "0.2rem 0.55rem" }}
                        onClick={() => setAmountInput(String(activeModeBalance))}
                      >
                        All {activeModeLabel} (₹{formatINR(activeModeBalance)})
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Date Field */}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">
                <Calendar size={13} style={{ display: "inline", marginRight: "4px" }} />
                Date *
              </label>
              <input
                type="date"
                className="form-input"
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
                required
                data-testid="savings-date-input"
              />
            </div>

            {/* Goal Bucket Field */}
            {goals.length > 0 && (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Goal Bucket (Optional)</label>
                <select
                  className="form-select"
                  value={selectedGoalId}
                  onChange={(e) => setSelectedGoalId(e.target.value)}
                  data-testid="savings-goal-select"
                >
                  <option value="">General Savings (No specific goal)</option>
                  {goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.emoji} {g.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Notes / Reason Field */}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Note / Source (Optional)</label>
              <input
                type="text"
                className="form-input"
                placeholder={
                  txType === "add"
                    ? "e.g. Monthly savings, Bonus"
                    : "e.g. Emergency need, Purchase"
                }
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                data-testid="savings-notes-input"
              />
            </div>
          </div>

          {/* Live New Balance Preview Banner */}
          {parsedAmount > 0 && (
            <div
              style={{
                marginTop: "1rem",
                padding: "0.7rem 1rem",
                borderRadius: "10px",
                background: isInsufficientBalance
                  ? "#fee2e2"
                  : txType === "add"
                  ? "#ecfdf5"
                  : "#fffbeb",
                border: `1px solid ${
                  isInsufficientBalance
                    ? "#fca5a5"
                    : txType === "add"
                    ? "#a7f3d0"
                    : "#fcd34d"
                }`,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "0.5rem",
                fontSize: "0.875rem",
                fontWeight: 600,
                color: isInsufficientBalance
                  ? "#991b1b"
                  : txType === "add"
                  ? "#065f46"
                  : "#92400e",
              }}
            >
              {isInsufficientBalance ? (
                <span>
                  Insufficient {activeModeLabel} balance! Available {activeModeLabel}: ₹
                  {formatINR(activeModeBalance)}
                </span>
              ) : (
                <>
                  <span>
                    {activeModeLabel}: ₹{formatINR(activeModeBalance)}{" "}
                    {txType === "add" ? "+" : "-"} ₹{formatINR(parsedAmount)} = ₹
                    {formatINR(previewModeBalance)}
                  </span>
                  <span>
                    Total Savings (Cash + Online): ₹{formatINR(previewBalance)}
                  </span>
                </>
              )}
            </div>
          )}

          <div style={{ marginTop: "1rem" }}>
            <Button
              type="submit"
              className="btn btn-primary"
              disabled={txSubmitting || isInsufficientBalance}
              style={{
                width: "100%",
                justifyContent: "center",
                background:
                  txType === "deduct"
                    ? "linear-gradient(135deg, #ef4444 0%, #dc2626 100%)"
                    : undefined,
              }}
              data-testid="savings-submit-btn"
            >
              {txType === "add" ? <Plus size={18} /> : <Minus size={18} />}
              <span>
                {txSubmitting
                  ? "Saving Entry..."
                  : txType === "add"
                  ? `Add to ${activeModeLabel} Savings`
                  : `Deduct from ${activeModeLabel} Savings`}
              </span>
            </Button>
          </div>
        </form>
      </div>

      {/* Savings Ledger History */}
      <div className="card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "0.75rem",
            marginBottom: "1rem",
          }}
        >
          <h3 className="card-title" style={{ marginBottom: 0, fontSize: "0.95rem" }}>
            Savings History ({filteredTransactions.length})
          </h3>

          <div className="filter-row" style={{ width: "auto", flex: "1 1 320px", justifyContent: "flex-end" }}>
            <div style={{ position: "relative", flex: "1 1 200px", maxWidth: "280px" }}>
              <Search
                size={15}
                style={{
                  position: "absolute",
                  left: "0.7rem",
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "#94a3b8",
                }}
              />
              <input
                type="text"
                className="form-input"
                placeholder="Search note, date, amount..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ padding: "0.45rem 0.7rem 0.45rem 2.1rem", fontSize: "0.85rem" }}
              />
            </div>

            {goals.length > 0 && (
              <select
                className="form-select"
                value={goalFilter}
                onChange={(e) => setGoalFilter(e.target.value)}
                style={{ width: "auto", minWidth: "145px", padding: "0.45rem 0.65rem", fontSize: "0.82rem" }}
              >
                <option value="all">All Goals</option>
                <option value="unallocated">General Only</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.emoji} {g.name}
                  </option>
                ))}
              </select>
            )}
            <select
              className="form-select"
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              style={{ width: "auto", minWidth: "120px", padding: "0.45rem 0.65rem", fontSize: "0.82rem" }}
              data-testid="savings-mode-filter"
            >
              <option value="all">Cash + Online</option>
              <option value="cash">💵 Cash Only</option>
              <option value="online">🏦 Online Only</option>
            </select>
            <div className="preset-chips">
              {[
                { id: "all", label: "All" },
                { id: "add", label: "Added (+)" },
                { id: "deduct", label: "Deducted (-)" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`chip-btn ${typeFilter === tab.id ? "active" : ""}`}
                  onClick={() => setTypeFilter(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredTransactions.length === 0 ? (
          <p style={{ color: "#718096", textAlign: "center", padding: "2rem" }}>
            No savings entries yet. Add your first deposit above!
          </p>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="table-responsive desktop-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Type</th>
                    <th>Mode</th>
                    <th>Note</th>
                    <th>Amount</th>
                    <th>Balance After</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTransactions.map((tx) => {
                    const isAdd = tx.tx_type !== "deduct";
                    const isCash = (tx.mode || "online").toLowerCase() === "cash";
                    return (
                      <tr key={tx.id} data-testid={`savings-tx-${tx.id}`}>
                        <td>{formatDateDisplay(tx.date)}</td>
                        <td>
                          <span
                            style={{
                              padding: "0.2rem 0.65rem",
                              borderRadius: "12px",
                              fontSize: "0.78rem",
                              fontWeight: 600,
                              background: isAdd ? "#d1fae5" : "#fee2e2",
                              color: isAdd ? "#065f46" : "#991b1b",
                            }}
                          >
                            {isAdd ? "+ Added" : "- Deducted"}
                          </span>
                        </td>
                        <td>
                          <span
                            style={{
                              padding: "0.2rem 0.6rem",
                              borderRadius: "10px",
                              fontSize: "0.76rem",
                              fontWeight: 600,
                              background: isCash ? "#ecfdf5" : "#eef2ff",
                              color: isCash ? "#047857" : "#4338ca",
                              border: `1px solid ${isCash ? "#a7f3d0" : "#c7d2fe"}`,
                            }}
                          >
                            {isCash ? "💵 Cash" : "🏦 Online"}
                          </span>
                        </td>
                        <td style={{ color: tx.notes ? "var(--mb-text, #1e293b)" : "#94a3b8" }}>
                          <div>{tx.notes || "—"}</div>
                          {tx.goal_name && (
                            <span
                              style={{
                                display: "inline-block",
                                marginTop: "0.2rem",
                                fontSize: "0.72rem",
                                fontWeight: 600,
                                background: "#eef2ff",
                                color: "#4f46e5",
                                padding: "1px 7px",
                                borderRadius: "999px",
                              }}
                            >
                              🎯 {tx.goal_name}
                            </span>
                          )}
                        </td>
                        <td
                          style={{
                            fontWeight: 700,
                            color: isAdd ? "#10b981" : "#ef4444",
                          }}
                        >
                          {isAdd ? "+" : "-"}₹{formatINR(tx.amount)}
                        </td>
                        <td style={{ fontWeight: 600, color: "#64748b" }}>
                          ₹{formatINR(tx.balance_after)}
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: "0.35rem" }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: "0.4rem 0.55rem" }}
                              onClick={() => openEditTxModal(tx)}
                              title="Edit entry"
                              data-testid={`edit-savings-${tx.id}`}
                            >
                              <Edit size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: "0.4rem 0.55rem", color: "#ef4444" }}
                              onClick={() => handleDeleteTransaction(tx.id)}
                              title="Delete entry"
                              data-testid={`delete-savings-${tx.id}`}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="mobile-expense-list">
              {filteredTransactions.map((tx) => {
                const isAdd = tx.tx_type !== "deduct";
                const isCash = (tx.mode || "online").toLowerCase() === "cash";
                return (
                  <div key={tx.id} className="mobile-expense-item">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", flexWrap: "wrap", marginBottom: "0.2rem" }}>
                        <span
                          style={{
                            padding: "0.12rem 0.5rem",
                            borderRadius: "10px",
                            fontSize: "0.7rem",
                            fontWeight: 600,
                            background: isAdd ? "#d1fae5" : "#fee2e2",
                            color: isAdd ? "#065f46" : "#991b1b",
                          }}
                        >
                          {isAdd ? "Added" : "Deducted"}
                        </span>
                        <span
                          style={{
                            padding: "0.12rem 0.45rem",
                            borderRadius: "10px",
                            fontSize: "0.68rem",
                            fontWeight: 600,
                            background: isCash ? "#ecfdf5" : "#eef2ff",
                            color: isCash ? "#047857" : "#4338ca",
                          }}
                        >
                          {isCash ? "💵 Cash" : "🏦 Online"}
                        </span>
                        <span style={{ fontSize: "0.76rem", color: "#64748b" }}>
                          {formatDateDisplay(tx.date)}
                        </span>
                      </div>
                      <div
                        style={{
                          fontWeight: 600,
                          color: "var(--mb-text, #1e293b)",
                          fontSize: "0.9rem",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {tx.notes || (isAdd ? "Savings Deposit" : "Savings Withdrawal")}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "0.15rem" }}>
                        Balance: ₹{formatINR(tx.balance_after)}
                        {tx.goal_name ? ` • 🎯 ${tx.goal_name}` : ""}
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexShrink: 0 }}>
                      <span
                        style={{
                          fontWeight: 700,
                          fontSize: "0.95rem",
                          color: isAdd ? "#10b981" : "#ef4444",
                        }}
                      >
                        {isAdd ? "+" : "-"}₹{formatINR(tx.amount)}
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: "0.35rem 0.45rem" }}
                        onClick={() => openEditTxModal(tx)}
                        title="Edit entry"
                      >
                        <Edit size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: "0.35rem 0.45rem", color: "#ef4444" }}
                        onClick={() => handleDeleteTransaction(tx.id)}
                        title="Delete entry"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}