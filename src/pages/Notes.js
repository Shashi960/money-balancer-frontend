import { useEffect, useState, useMemo } from "react";
import axios from "axios";
import { toast } from "sonner";
import {
  FileText,
  Plus,
  Pin,
  Edit,
  Trash2,
  Search,
  Calculator,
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

const NOTE_TAGS = [
  { id: "Loan", emoji: "🏦", label: "Loan", color: "#ef4444" },
  { id: "EMI / Bill", emoji: "📅", label: "EMI / Bill", color: "#f59e0b" },
  { id: "General", emoji: "📝", label: "General", color: "#667eea" },
  { id: "Checklist", emoji: "✅", label: "Checklist", color: "#10b981" },
  { id: "Idea", emoji: "💡", label: "Idea", color: "#8b5cf6" },
];

const getTagMeta = (tag) => {
  return (
    NOTE_TAGS.find((t) => t.id.toLowerCase() === String(tag || "").toLowerCase()) ||
    NOTE_TAGS[2]
  );
};

const NOTES_CACHE_KEY = "mb_notes_cache";

const getCachedNotes = () => {
  try {
    const raw = localStorage.getItem(NOTES_CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const saveCachedNotes = (list) => {
  try {
    localStorage.setItem(NOTES_CACHE_KEY, JSON.stringify(Array.isArray(list) ? list : []));
  } catch {}
};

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
  if (error.message) return String(error.message);
  return fallback;
};

export default function Notes() {
  const [notes, setNotes] = useState(getCachedNotes());
  const [loading, setLoading] = useState(true);

  // Add / Edit Note Modal & Form State
  const [openDialog, setOpenDialog] = useState(false);
  const [editingNote, setEditingNote] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    title: "",
    amount: "",
    tag: "Loan",
    date: getLocalToday(),
    content: "",
    pinned: false,
  });

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState("");
  const [tagFilter, setTagFilter] = useState("all");

  useEffect(() => {
    fetchNotes();
  }, []);

  const sortNotesList = (list) => {
    return [...list].sort((a, b) => {
      const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
      return String(b.date || "").localeCompare(String(a.date || ""));
    });
  };

  const fetchNotes = async () => {
    try {
      const localBefore = getCachedNotes();
      const res = await axios.get(`${API}/notes`);
      const serverNotes = Array.isArray(res.data) ? res.data : [];

      // Upload any offline/local-only notes created while Render was redeploying
      const localOnly = localBefore.filter((n) => String(n.id || "").startsWith("local_note_"));
      const merged = [...serverNotes];
      for (const ln of localOnly) {
        try {
          const postRes = await axios.post(`${API}/notes`, {
            title: ln.title,
            amount: ln.amount,
            tag: ln.tag || "General",
            date: ln.date || getLocalToday(),
            content: ln.content || "",
            pinned: Boolean(ln.pinned),
          });
          if (postRes.data && postRes.data.id) {
            merged.push(postRes.data);
          }
        } catch {
          merged.push(ln);
        }
      }

      const sorted = sortNotesList(merged);
      setNotes(sorted);
      saveCachedNotes(sorted);
    } catch (error) {
      console.error("Error fetching notes:", error);
      // Fallback gracefully to cached notes if backend update is still rolling out
      const cached = getCachedNotes();
      if (cached.length > 0) {
        setNotes(sortNotesList(cached));
      }
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setEditingNote(null);
    setFormData({
      title: "",
      amount: "",
      tag: "Loan",
      date: getLocalToday(),
      content: "",
      pinned: false,
    });
  };

  const openAddModal = (presetTag = "Loan") => {
    setEditingNote(null);
    setFormData({
      title: "",
      amount: "",
      tag: presetTag,
      date: getLocalToday(),
      content: "",
      pinned: false,
    });
    setOpenDialog(true);
  };

  const openEditModal = (note) => {
    setEditingNote(note);
    setFormData({
      title: note.title || "",
      amount: note.amount !== null && note.amount !== undefined ? String(note.amount) : "",
      tag: note.tag || "General",
      date: note.date || getLocalToday(),
      content: note.content || "",
      pinned: Boolean(note.pinned),
    });
    setOpenDialog(true);
  };

  const rawAmountStr = String(formData.amount || "").trim();
  const hasMathOperator = /[+\-*/]/.test(rawAmountStr.replace(/^-/, ""));
  const calculatedAmount = evaluateMathExpression(rawAmountStr);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanTitle = formData.title.trim();
    if (!cleanTitle) {
      toast.error("Please enter a note title");
      return;
    }

    let finalAmount = null;
    if (rawAmountStr !== "") {
      finalAmount = calculatedAmount !== null ? calculatedAmount : parseFloat(rawAmountStr);
      if (isNaN(finalAmount) || finalAmount < 0) {
        toast.error("Please enter a valid amount or leave amount empty");
        return;
      }
    }

    setSubmitting(true);
    try {
      if (editingNote) {
        const isLocalOnly = String(editingNote.id || "").startsWith("local_note_");
        if (isLocalOnly) {
          const updatedLocal = sortNotesList(
            notes.map((n) =>
              n.id === editingNote.id
                ? {
                    ...n,
                    title: cleanTitle,
                    amount: finalAmount,
                    tag: formData.tag,
                    date: formData.date,
                    content: formData.content.trim(),
                    pinned: formData.pinned,
                  }
                : n
            )
          );
          setNotes(updatedLocal);
          saveCachedNotes(updatedLocal);
          toast.success("Note updated!");
        } else {
          try {
            const res = await axios.patch(`${API}/notes/${editingNote.id}`, {
              title: cleanTitle,
              amount: finalAmount,
              clear_amount: finalAmount === null,
              tag: formData.tag,
              date: formData.date,
              content: formData.content.trim(),
              pinned: formData.pinned,
            });
            const updated = sortNotesList(
              notes.map((n) => (n.id === editingNote.id ? res.data : n))
            );
            setNotes(updated);
            saveCachedNotes(updated);
            toast.success("Note updated!");
          } catch (apiErr) {
            if (apiErr.response?.status === 404 || apiErr.response?.status === 405) {
              const updatedLocal = sortNotesList(
                notes.map((n) =>
                  n.id === editingNote.id
                    ? {
                        ...n,
                        title: cleanTitle,
                        amount: finalAmount,
                        tag: formData.tag,
                        date: formData.date,
                        content: formData.content.trim(),
                        pinned: formData.pinned,
                      }
                    : n
                )
              );
              setNotes(updatedLocal);
              saveCachedNotes(updatedLocal);
              toast.success("Note updated locally!");
            } else {
              throw apiErr;
            }
          }
        }
      } else {
        const payload = {
          title: cleanTitle,
          amount: finalAmount,
          tag: formData.tag,
          date: formData.date || getLocalToday(),
          content: formData.content.trim(),
          pinned: Boolean(formData.pinned),
        };
        let createdNote = null;
        try {
          const res = await axios.post(`${API}/notes`, payload);
          createdNote = res.data;
        } catch (apiErr) {
          if (!apiErr.response || apiErr.response.status === 404) {
            createdNote = {
              id: `local_note_${Date.now()}`,
              ...payload,
            };
          } else {
            throw apiErr;
          }
        }
        const nextList = sortNotesList([createdNote, ...notes]);
        setNotes(nextList);
        saveCachedNotes(nextList);
        toast.success("Note saved!");
      }

      setOpenDialog(false);
      resetForm();
    } catch (error) {
      console.error("Error saving note:", error);
      toast.error(getErrorMessage(error, "Failed to save note"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePin = async (note) => {
    const nextPinned = !note.pinned;
    const optimistic = sortNotesList(
      notes.map((n) => (n.id === note.id ? { ...n, pinned: nextPinned } : n))
    );
    setNotes(optimistic);
    saveCachedNotes(optimistic);

    if (!String(note.id || "").startsWith("local_note_")) {
      try {
        await axios.patch(`${API}/notes/${note.id}`, { pinned: nextPinned });
      } catch {
        // Keep optimistic state locally if offline
      }
    }
    toast.success(nextPinned ? "Pinned note to top" : "Unpinned note");
  };

  const handleDeleteNote = async (noteId) => {
    if (!window.confirm("Delete this note?")) return;
    if (!String(noteId || "").startsWith("local_note_")) {
      try {
        await axios.delete(`${API}/notes/${noteId}`);
      } catch (err) {
        if (err.response && err.response.status !== 404) {
          toast.error(getErrorMessage(err, "Failed to delete note"));
          return;
        }
      }
    }
    const nextList = notes.filter((n) => n.id !== noteId);
    setNotes(nextList);
    saveCachedNotes(nextList);
    toast.success("Note deleted");
  };

  const filteredNotes = useMemo(() => {
    return notes.filter((n) => {
      if (tagFilter === "pinned" && !n.pinned) return false;
      if (tagFilter !== "all" && tagFilter !== "pinned" && n.tag !== tagFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          (n.title || "").toLowerCase().includes(q) ||
          (n.content || "").toLowerCase().includes(q) ||
          (n.tag || "").toLowerCase().includes(q) ||
          (n.date || "").toLowerCase().includes(q) ||
          String(n.amount ?? "").includes(q)
        );
      }
      return true;
    });
  }, [notes, tagFilter, searchQuery]);

  const totalListedAmount = useMemo(() => {
    return filteredNotes.reduce(
      (sum, n) => sum + (n.amount !== null && n.amount !== undefined ? Number(n.amount) || 0 : 0),
      0
    );
  }, [filteredNotes]);

  const pinnedCount = useMemo(() => notes.filter((n) => n.pinned).length, [notes]);

  if (loading && notes.length === 0) {
    return (
      <div className="page-container">
        <h1 className="page-title">Loading Notes...</h1>
      </div>
    );
  }

  return (
    <div className="page-container" data-testid="notes-page">
      {/* Header */}
      <div className="page-header-flex">
        <div>
          <h1 className="page-title">Notes</h1>
          <p className="page-subtitle">
            List loan amounts, EMI details, reminders, and quick financial checklists
          </p>
        </div>

        <Button
          type="button"
          className="btn btn-primary"
          onClick={() => openAddModal("Loan")}
          data-testid="add-note-btn"
        >
          <Plus size={18} />
          <span>Add Note</span>
        </Button>
      </div>

      {/* Add / Edit Note Modal */}
      <Dialog
        open={openDialog}
        onOpenChange={(open) => {
          setOpenDialog(open);
          if (!open) resetForm();
        }}
      >
        <DialogContent style={{ maxWidth: "490px" }}>
          <DialogHeader>
            <DialogTitle style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <FileText size={20} style={{ color: "#667eea" }} />
              <span>{editingNote ? "Edit Note" : "Add Financial Note"}</span>
            </DialogTitle>
            <DialogDescription>
              Save loan details, listed amounts, EMI reminders, or any personal memo
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label">Tag / Type</label>
              <div className="preset-chips">
                {NOTE_TAGS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`chip-btn ${formData.tag === t.id ? "active" : ""}`}
                    onClick={() => setFormData({ ...formData, tag: t.id })}
                  >
                    <span>{t.emoji}</span>
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Title *</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Education Loan, Bike EMI, House Advance"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                autoFocus
                required
                data-testid="note-title-input"
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
              <div className="form-group">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "0.35rem",
                  }}
                >
                  <label className="form-label" style={{ marginBottom: 0 }}>
                    Amount (₹, Optional)
                  </label>
                  <Calculator size={12} style={{ color: "#667eea" }} />
                </div>
                <input
                  type="text"
                  inputMode="decimal"
                  className="form-input"
                  placeholder="e.g. 50000 or 20k+5k"
                  value={formData.amount}
                  onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                  data-testid="note-amount-input"
                />
                {hasMathOperator && calculatedAmount !== null && (
                  <div style={{ fontSize: "0.75rem", color: "#10b981", fontWeight: 600, marginTop: "0.25rem" }}>
                    = ₹{formatINR(calculatedAmount)}
                  </div>
                )}
              </div>

              <div className="form-group">
                <label className="form-label">
                  <Calendar size={13} style={{ display: "inline", marginRight: "4px" }} />
                  Date
                </label>
                <input
                  type="date"
                  className="form-input"
                  value={formData.date}
                  onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                  data-testid="note-date-input"
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Details / List Items</label>
              <textarea
                rows={4}
                className="form-input"
                placeholder="Write loan breakdown, due dates, interest rate, or checklist items..."
                value={formData.content}
                onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                style={{ resize: "vertical", minHeight: "96px" }}
                data-testid="note-content-input"
              />
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
                marginBottom: "1.25rem",
              }}
            >
              <input
                id="note_pinned"
                type="checkbox"
                checked={formData.pinned}
                onChange={(e) => setFormData({ ...formData, pinned: e.target.checked })}
                style={{ width: "18px", height: "18px", accentColor: "#667eea", cursor: "pointer" }}
              />
              <label htmlFor="note_pinned" style={{ fontSize: "0.875rem", fontWeight: 600, cursor: "pointer" }}>
                Pin this note to the top
              </label>
            </div>

            <Button
              type="submit"
              className="btn btn-primary"
              style={{ width: "100%" }}
              disabled={submitting}
              data-testid="note-submit-btn"
            >
              {submitting ? "Saving..." : editingNote ? "Save Changes" : "Save Note"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Summary Stats Grid */}
      <div className="stats-grid" style={{ marginBottom: "1.5rem" }}>
        <div className="stat-card">
          <span className="card-title">Total Notes</span>
          <div className="card-value" style={{ marginTop: "0.35rem" }}>
            {notes.length}
          </div>
          <div className="card-subtitle">Saved in your notes list</div>
        </div>

        <div className="stat-card">
          <span className="card-title">Pinned Important</span>
          <div className="card-value" style={{ color: "#667eea", marginTop: "0.35rem" }}>
            {pinnedCount}
          </div>
          <div className="card-subtitle">Always kept at the top</div>
        </div>

        <div className="stat-card">
          <span className="card-title">Total Listed Amount</span>
          <div className="card-value" style={{ color: "#10b981", marginTop: "0.35rem" }}>
            ₹{formatINR(totalListedAmount)}
          </div>
          <div className="card-subtitle">Sum of amounts in current filter</div>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="filter-toolbar">
        <div className="filter-row">
          <div style={{ position: "relative", flex: "1 1 220px" }}>
            <Search
              size={16}
              style={{
                position: "absolute",
                left: "0.75rem",
                top: "50%",
                transform: "translateY(-50%)",
                color: "#94a3b8",
              }}
            />
            <input
              type="text"
              className="form-input"
              placeholder="Search title, loan, details, amount..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ padding: "0.55rem 0.75rem 0.55rem 2.25rem" }}
            />
          </div>

          <div className="preset-chips">
            <button
              type="button"
              className={`chip-btn ${tagFilter === "all" ? "active" : ""}`}
              onClick={() => setTagFilter("all")}
            >
              All ({notes.length})
            </button>
            <button
              type="button"
              className={`chip-btn ${tagFilter === "pinned" ? "active" : ""}`}
              onClick={() => setTagFilter("pinned")}
            >
              📌 Pinned
            </button>
            {NOTE_TAGS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`chip-btn ${tagFilter === t.id ? "active" : ""}`}
                onClick={() => setTagFilter(t.id)}
              >
                {t.emoji} {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Notes Cards Grid */}
      {filteredNotes.length === 0 ? (
        <div className="card" style={{ textAlign: "center", padding: "3rem 1.5rem" }}>
          <FileText size={44} style={{ color: "#667eea", margin: "0 auto 1rem" }} />
          <h3
            style={{
              fontSize: "1.2rem",
              fontWeight: 600,
              color: "var(--mb-text, #1e293b)",
              marginBottom: "0.4rem",
            }}
          >
            No Notes Found
          </h3>
          <p className="card-subtitle" style={{ marginBottom: "1.25rem" }}>
            Keep track of loan amounts, EMI schedules, bank details, or monthly checklists here.
          </p>
          <Button type="button" className="btn btn-primary" onClick={() => openAddModal("Loan")}>
            <Plus size={16} /> Create Your First Note
          </Button>
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
            gap: "1.15rem",
          }}
        >
          {filteredNotes.map((note) => {
            const meta = getTagMeta(note.tag);
            const hasAmount = note.amount !== null && note.amount !== undefined && note.amount !== "";
            return (
              <div
                key={note.id}
                className="card"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: "0.75rem",
                  borderLeft: note.pinned ? "4px solid #667eea" : undefined,
                }}
                data-testid={`note-card-${note.id}`}
              >
                <div>
                  {/* Top Row: Tag, Date, Actions */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "0.5rem",
                      marginBottom: "0.65rem",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
                      <span
                        style={{
                          padding: "0.2rem 0.6rem",
                          borderRadius: "999px",
                          fontSize: "0.74rem",
                          fontWeight: 600,
                          background: `${meta.color}1a`,
                          color: meta.color,
                        }}
                      >
                        {meta.emoji} {meta.label}
                      </span>
                      {note.date && (
                        <span style={{ fontSize: "0.75rem", color: "#64748b" }}>
                          {formatDateDisplay(note.date)}
                        </span>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: "0.25rem", flexShrink: 0 }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{
                          padding: "0.35rem 0.45rem",
                          color: note.pinned ? "#667eea" : "#64748b",
                          borderColor: note.pinned ? "#c7d2fe" : undefined,
                        }}
                        onClick={() => handleTogglePin(note)}
                        title={note.pinned ? "Unpin note" : "Pin note"}
                      >
                        <Pin size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: "0.35rem 0.45rem" }}
                        onClick={() => openEditModal(note)}
                        title="Edit note"
                        data-testid={`edit-note-${note.id}`}
                      >
                        <Edit size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: "0.35rem 0.45rem", color: "#ef4444" }}
                        onClick={() => handleDeleteNote(note.id)}
                        title="Delete note"
                        data-testid={`delete-note-${note.id}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Title & Amount */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "baseline",
                      gap: "0.5rem",
                      flexWrap: "wrap",
                      marginBottom: note.content ? "0.5rem" : 0,
                    }}
                  >
                    <h3
                      style={{
                        fontFamily: "'Space Grotesk', sans-serif",
                        fontSize: "1.1rem",
                        fontWeight: 700,
                        color: "var(--mb-text, #1e293b)",
                      }}
                    >
                      {note.title}
                    </h3>
                    {hasAmount && (
                      <span
                        style={{
                          fontWeight: 700,
                          fontSize: "1.05rem",
                          color: "#667eea",
                        }}
                      >
                        ₹{formatINR(note.amount)}
                      </span>
                    )}
                  </div>

                  {/* Details / List */}
                  {note.content && (
                    <div
                      style={{
                        fontSize: "0.875rem",
                        color: "var(--mb-muted, #475569)",
                        lineHeight: 1.55,
                        whiteSpace: "pre-wrap",
                        wordBreak: "break-word",
                        background: "var(--mb-subtle-bg, #f8fafc)",
                        border: "1px solid var(--mb-border, #e2e8f0)",
                        borderRadius: "10px",
                        padding: "0.65rem 0.8rem",
                      }}
                    >
                      {note.content}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
