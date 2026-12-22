import React, { useState } from "react";
import { Wallet, LogIn, UserPlus, AlertCircle, Eye, EyeOff } from "lucide-react";
import axios from "axios";
import { toast } from "sonner";
import { clearUserSessionCaches } from "@/lib/financeUtils";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const getErrorMessage = (err, fallback = "Invalid email/username or password") => {
  if (!err) return fallback;
  const detail = err.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d) => {
        if (typeof d === "string") return d;
        const msg = d?.msg || "Validation error";
        return msg.replace(/^Value error,\s*/i, "");
      })
      .join(", ");
  }
  if (detail && typeof detail === "object") {
    return detail.msg || detail.message || JSON.stringify(detail);
  }
  if (err.response?.data?.message) return String(err.response.data.message);
  if (err.message) return String(err.message);
  return fallback;
};

export default function Login({ onLogin }) {
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorBanner("");

    const cleanIdentifier = email.trim();
    if (cleanIdentifier.length < 3) {
      const msg = "Username or email must be at least 3 characters long";
      setErrorBanner(msg);
      toast.error(msg);
      return;
    }
    if (/\s/.test(cleanIdentifier)) {
      const msg = "Username or email cannot contain spaces";
      setErrorBanner(msg);
      toast.error(msg);
      return;
    }
    if (isRegister && password.length < 4) {
      const msg = "Password must be at least 4 characters long";
      setErrorBanner(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    try {
      if (isRegister) {
        await axios.post(`${API}/auth/register`, {
          email: cleanIdentifier,
          password,
          full_name: fullName.trim() || null,
        });

        toast.success("Registration successful! Signing you in...");

        const formData = new URLSearchParams();
        formData.append("username", cleanIdentifier);
        formData.append("password", password);

        const loginRes = await axios.post(`${API}/auth/login`, formData, {
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
        });

        clearUserSessionCaches(cleanIdentifier);
        localStorage.setItem("token", loginRes.data.access_token);
        onLogin(loginRes.data.access_token);
      } else {
        const formData = new URLSearchParams();
        formData.append("username", cleanIdentifier);
        formData.append("password", password);

        const loginRes = await axios.post(`${API}/auth/login`, formData, {
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
        });

        clearUserSessionCaches(cleanIdentifier);
        localStorage.setItem("token", loginRes.data.access_token);
        onLogin(loginRes.data.access_token);
        toast.success("Logged in successfully!");
      }
    } catch (err) {
      console.error("Auth error:", err);
      const safeMessage = getErrorMessage(
        err,
        isRegister ? "Could not register account. Please try again." : "Invalid username/email or password"
      );
      setErrorBanner(safeMessage);
      toast.error(safeMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        display: "flex",
        minHeight: "100vh",
        alignItems: "center",
        justifyContent: "center",
        background: "var(--mb-bg, linear-gradient(135deg, #f5f7fa 0%, #e8ecf1 100%))",
        padding: "1rem",
      }}
    >
      <div
        className="card"
        style={{
          maxWidth: "420px",
          width: "100%",
          padding: "2.25rem",
          boxShadow: "0 10px 25px rgba(0,0,0,0.06)",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            marginBottom: "1.75rem",
          }}
        >
          <div style={{ color: "#667eea", marginBottom: "0.9rem" }}>
            <Wallet size={48} />
          </div>
          <h1
            className="page-title"
            style={{ fontSize: "1.75rem", marginBottom: "0.4rem", textAlign: "center" }}
          >
            Money Balancer
          </h1>
          <p className="page-subtitle" style={{ textAlign: "center" }}>
            {isRegister ? "Create an account to get started" : "Sign in to manage your balances"}
          </p>
        </div>

        {errorBanner && (
          <div
            role="alert"
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: "0.5rem",
              padding: "0.75rem 0.9rem",
              borderRadius: "10px",
              background: "#fee2e2",
              border: "1px solid #fca5a5",
              color: "#991b1b",
              fontSize: "0.85rem",
              fontWeight: 500,
              marginBottom: "1.1rem",
              lineHeight: 1.4,
            }}
            data-testid="auth-error-banner"
          >
            <AlertCircle size={17} style={{ flexShrink: 0, marginTop: "1px" }} />
            <span>{errorBanner}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {isRegister && (
            <div className="form-group">
              <label className="form-label">Full Name (Optional)</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  setErrorBanner("");
                }}
                className="form-input"
                placeholder="e.g. Rahul Sharma"
                data-testid="register-fullname-input"
              />
            </div>
          )}

          <div className="form-group">
            <label className="form-label">Email Address / Username *</label>
            <input
              type="text"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setErrorBanner("");
              }}
              className="form-input"
              required
              placeholder="e.g. rahul123 or rahul@example.com"
              data-testid="auth-identifier-input"
            />
          </div>

          <div className="form-group">
            <label className="form-label">Password *</label>
            <div style={{ position: "relative" }}>
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setErrorBanner("");
                }}
                className="form-input"
                required
                placeholder="••••••••"
                style={{ paddingRight: "2.5rem" }}
                data-testid="auth-password-input"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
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
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary"
            style={{ width: "100%", justifyContent: "center", marginTop: "1.25rem", height: "2.75rem" }}
            data-testid="auth-submit-btn"
          >
            {loading ? (
              "Processing..."
            ) : (
              <>
                {isRegister ? <UserPlus size={18} /> : <LogIn size={18} />}
                <span style={{ marginLeft: "0.5rem" }}>
                  {isRegister ? "Sign Up" : "Sign In"}
                </span>
              </>
            )}
          </button>
        </form>

        <div
          style={{
            marginTop: "1.5rem",
            textAlign: "center",
            fontSize: "0.875rem",
            color: "var(--mb-muted, #64748b)",
          }}
        >
          {isRegister ? (
            <span>
              Already have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setIsRegister(false);
                  setErrorBanner("");
                }}
                style={{
                  background: "none",
                  border: "none",
                  color: "#667eea",
                  fontWeight: 600,
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                Sign In
              </button>
            </span>
          ) : (
            <span>
              Don&apos;t have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setIsRegister(true);
                  setErrorBanner("");
                }}
                style={{
                  background: "none",
                  border: "none",
                  color: "#667eea",
                  fontWeight: 600,
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                Register
              </button>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
