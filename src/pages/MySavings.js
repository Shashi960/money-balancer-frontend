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
  const [totalAdded, setTotalAdded] = useState(0);
  const [totalDeducted, setTotalDeducted] = useState(0);
  const [transactions, setTransactions] = useState([]);

  // Add / Deduct Transaction Form State
  const [txType, setTxType] = useState("add"); // "add" | "deduct"
  const [amountInput, setAmountInput] = useState("");
  const [dateInput, setDateInput] = useState(getLocalToday());
  const [notesInput, setNotesInput] = useState("");
  const [txSubmitting, setTxSubmitting] = useState(false);

  // Ledger Search & Filter
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all"); // "all" | "add" | "deduct"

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

  const applySummaryData = (data) => {
    setBalance(Number(data?.balance) || 0);
    setTotalAdded(Number(data?.total_added) || 0);
    setTotalDeducted(Number(data?.total_deducted) || 0);
    setTransactions(Array.isArray(data?.transactions) ? data.transactions : []);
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
      applySummaryData(unlockRes.data);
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
      applySummaryData(res.data);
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
      applySummaryData(unlockRes.data);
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
    setBalance(0);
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

  const isInsufficientBalance =
    txType === "deduct" && parsedAmount > 0 && parsedAmount > balance;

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
    if (txType === "deduct" && parsedAmount > balance) {
      toast.error(
        `Cannot deduct ₹${formatINR(parsedAmount)}: your current savings balance is ₹${formatINR(balance)}`
      );
      return;
    }

    setTxSubmitting(true);
    try {
      const res = await axios.post(`${API}/savings/transactions`, {
        secret_code: activeSecretCode,
        tx_type: txType,
        amount: parsedAmount,
        date: dateInput,
        notes: notesInput.trim(),
      });
      applySummaryData(res.data);
      toast.success(
        txType === "add"
          ? `Added ₹${formatINR(parsedAmount)} to My Savings! New balance: ₹${formatINR(res.data.balance)}`
          : `Deducted ₹${formatINR(parsedAmount)} from My Savings. Remaining: ₹${formatINR(res.data.balance)}`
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
      applySummaryData(res.data);
      toast.success("Savings entry deleted and balance updated");
    } catch (error) {
      console.error("Error deleting savings entry:", error);
      toast.error(getErrorMessage(error, "Failed to delete savings entry"));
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
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          (tx.notes || "").toLowerCase().includes(q) ||
          (tx.date || "").toLowerCase().includes(q) ||
          String(tx.amount || "").includes(q)
        );
      }
      return true;
    });
  }, [transactions, typeFilter, searchQuery]);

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

      {/* Summary Stat Cards */}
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
              Existing Savings Balance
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
          <div className="card-subtitle" style={{ color: "rgba(255,255,255,0.8)" }}>
            Total available in private vault
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-header">
            <span className="card-title" style={{ marginBottom: 0 }}>
              Total Added
            </span>
            <div
              className="stat-icon"
              style={{ background: "#ecfdf5", color: "#10b981" }}
            >
              <ArrowDownLeft size={22} />
            </div>
          </div>
          <div className="card-value" style={{ color: "#10b981" }}>
            +₹{formatINR(totalAdded)}
          </div>
          <div className="card-subtitle">
            {addedCount} {addedCount === 1 ? "deposit" : "deposits"} recorded
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-header">
            <span className="card-title" style={{ marginBottom: 0 }}>
              Total Deducted
            </span>
            <div
              className="stat-icon"
              style={{ background: "#fee2e2", color: "#ef4444" }}
            >
              <ArrowUpRight size={22} />
            </div>
          </div>
          <div className="card-value" style={{ color: "#ef4444" }}>
            -₹{formatINR(totalDeducted)}
          </div>
          <div className="card-subtitle">
            {deductedCount} {deductedCount === 1 ? "withdrawal" : "withdrawals"} recorded
          </div>
        </div>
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
          <h3 className="card-title" style={{ marginBottom: 0, fontSize: "0.95rem" }}>
            Update Savings Balance
          </h3>

          {/* Segmented Add / Deduct Switcher */}
          <div
            style={{
              display: "inline-flex",
              background: "#f1f5f9",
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
                padding: "0.5rem 1rem",
                borderRadius: "9px",
                border: "none",
                cursor: "pointer",
                fontWeight: 600,
                fontSize: "0.85rem",
                background: txType === "add" ? "#10b981" : "transparent",
                color: txType === "add" ? "white" : "#64748b",
                transition: "all 0.15s ease",
              }}
              data-testid="savings-mode-add"
            >
              <Plus size={16} />
              <span>Add Amount</span>
            </button>
            <button
              type="button"
              onClick={() => setTxType("deduct")}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                padding: "0.5rem 1rem",
                borderRadius: "9px",
                border: "none",
                cursor: "pointer",
                fontWeight: 600,
                fontSize: "0.85rem",
                background: txType === "deduct" ? "#ef4444" : "transparent",
                color: txType === "deduct" ? "white" : "#64748b",
                transition: "all 0.15s ease",
              }}
              data-testid="savings-mode-deduct"
            >
              <Minus size={16} />
              <span>Deduct Amount</span>
            </button>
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
                    {balance > 0 && (
                      <button
                        type="button"
                        className="chip-btn"
                        style={{ fontSize: "0.72rem", padding: "0.2rem 0.55rem" }}
                        onClick={() => setAmountInput(String(balance))}
                      >
                        All (₹{formatINR(balance)})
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
                  Insufficient balance! You only have ₹{formatINR(balance)} saved.
                </span>
              ) : (
                <>
                  <span>
                    {txType === "add"
                      ? `₹${formatINR(balance)} + ₹${formatINR(parsedAmount)}`
                      : `₹${formatINR(balance)} - ₹${formatINR(parsedAmount)}`}
                  </span>
                  <span>
                    Updated Balance: ₹{formatINR(previewBalance)}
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
                  ? "Save & Add to Savings"
                  : "Save & Deduct from Savings"}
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
                    <th>Note</th>
                    <th>Amount</th>
                    <th>Balance After</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTransactions.map((tx) => {
                    const isAdd = tx.tx_type !== "deduct";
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
                        <td style={{ color: tx.notes ? "#1e293b" : "#94a3b8" }}>
                          {tx.notes || "—"}
                        </td>
                        <td
                          style={{
                            fontWeight: 700,
                            color: isAdd ? "#10b981" : "#ef4444",
                          }}
                        >
                          {isAdd ? "+" : "-"}₹{formatINR(tx.amount)}
                        </td>
                        <td style={{ fontWeight: 600, color: "#475569" }}>
                          ₹{formatINR(tx.balance_after)}
                        </td>
                        <td>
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
                return (
                  <div key={tx.id} className="mobile-expense-item">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", marginBottom: "0.2rem" }}>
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
                        <span style={{ fontSize: "0.78rem", color: "#64748b" }}>
                          {formatDateDisplay(tx.date)}
                        </span>
                      </div>
                      <div
                        style={{
                          fontWeight: 600,
                          color: "#1e293b",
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
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexShrink: 0 }}>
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
