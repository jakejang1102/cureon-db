import { useState, useEffect, useCallback } from "react";
import { auth, tasksApi, getToken, setToken } from "./api.js";

/** 구분별 라벨 + 표시 색 (범례·월간 제목·카드 테두리) */
const CATEGORY_PALETTE = {
  sales: { label: "영업", fg: "#c2410c", bg: "#fff7ed", border: "#fdba74" },
  proposal: { label: "제안", fg: "#1d4ed8", bg: "#eff6ff", border: "#93c5fd" },
  estimate: { label: "견적", fg: "#15803d", bg: "#f0fdf4", border: "#86efac" },
  meeting: { label: "회의", fg: "#b45309", bg: "#fffbeb", border: "#fcd34d" },
  execution: { label: "수행", fg: "#6d28d9", bg: "#f5f3ff", border: "#c4b5fd" },
};

/* 기존 DB 카테고리 키 호환 매핑 */
const CATEGORY_MIGRATE = { project: "proposal", dev: "estimate", plan: "meeting" };

function catStyle(category) {
  const key = CATEGORY_MIGRATE[category] || category;
  return (
    CATEGORY_PALETTE[key] || {
      label: category || "-",
      fg: "#52525b",
      bg: "#f4f4f5",
      border: "#d4d4d8",
    }
  );
}

const STATUS_MAP = {
  not_started: "미착수",
  in_progress: "진행중",
  delayed: "지연",
  completed: "완료",
};

/* 회의는 상태 대신 회의 시간을 표시 */
const isMeetingCat = (c) => c === "meeting" || c === "plan";
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = ["00", "30"];
const statusText = (t) =>
  isMeetingCat(t.category)
    ? (t.meetingTime ? `🕐 ${t.meetingTime}` : "🕐 시간 미정")
    : (STATUS_MAP[t.status] || t.status || "-");

const getDaysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
const getFirstDayOfMonth = (y, m) => new Date(y, m, 1).getDay();
const pad = (n) => String(n).padStart(2, "0");
const fmtDate = (d) => {
  if (!d) return "-";
  return `${d.slice(0, 4)}.${d.slice(5, 7)}.${d.slice(8, 10)}`;
};
const todayStr = () => {
  const t = new Date();
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
};
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const MONTHS_KR = [
  "1월",
  "2월",
  "3월",
  "4월",
  "5월",
  "6월",
  "7월",
  "8월",
  "9월",
  "10월",
  "11월",
  "12월",
];

function AuthScreen({ onAuthed }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState(() => localStorage.getItem("savedEmail") || "");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [rememberEmail, setRememberEmail] = useState(() => !!localStorage.getItem("savedEmail"));
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (mode === "login") {
        if (rememberEmail) {
          localStorage.setItem("savedEmail", email);
        } else {
          localStorage.removeItem("savedEmail");
        }
        const r = await auth.login(email, password);
        setToken(r.token);
        onAuthed(r.user);
      } else {
        if (!inviteCode.trim()) {
          setError("가입코드를 입력하세요.");
          setLoading(false);
          return;
        }
        if (!name.trim()) {
          setError("이름을 입력하세요.");
          setLoading(false);
          return;
        }
        const r = await auth.register(email, password, name, inviteCode);
        setToken(r.token);
        onAuthed(r.user);
      }
    } catch (err) {
      setError(err.message || "오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <h1>CUREON 사업관리</h1>
        <p>{mode === "login" ? "계정으로 로그인하세요." : "새 계정을 만듭니다."}</p>
        {error && <div className="auth-error">{error}</div>}
        <form onSubmit={submit}>
          {mode === "register" && (
            <div className="form-row">
              <label>가입코드</label>
              <input
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="관리자에게 받은 코드를 입력하세요"
                required={mode === "register"}
              />
            </div>
          )}
          {mode === "register" && (
            <div className="form-row">
              <label>이름</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                required={mode === "register"}
              />
            </div>
          )}
          <div className="form-row">
            <label>이메일</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </div>
          <div className="form-row">
            <label>비밀번호</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
              minLength={6}
            />
          </div>
          {mode === "login" && (
            <div className="form-row" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <input
                type="checkbox"
                id="rememberEmail"
                checked={rememberEmail}
                onChange={(e) => setRememberEmail(e.target.checked)}
                style={{ width: "auto", margin: 0 }}
              />
              <label htmlFor="rememberEmail" style={{ fontSize: "0.9rem", color: "#666", cursor: "pointer", marginBottom: 0 }}>
                아이디 기억
              </label>
            </div>
          )}
          <div className="form-actions">
            <button type="submit" className="btn" disabled={loading}>
              {loading ? "처리 중…" : mode === "login" ? "로그인" : "가입"}
            </button>
          </div>
        </form>
        <div className="auth-toggle">
          {mode === "login" ? (
            <>
              계정이 없으신가요?{" "}
              <button type="button" onClick={() => { setMode("register"); setError(""); }}>
                회원가입
              </button>
            </>
          ) : (
            <>
              이미 계정이 있으신가요?{" "}
              <button type="button" onClick={() => { setMode("login"); setError(""); }}>
                로그인
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function TaskFormModal({ title, initial, selectedDate, currentUser, onClose, onSave }) {
  /* 기존 카테고리 키 → 새 키 매핑 (DB 호환) */
  const migrateCat = (c) => {
    const map = { project: "proposal", dev: "estimate", plan: "meeting" };
    return map[c] || c;
  };

  const [form, setForm] = useState(() => {
    if (!initial) {
      return {
        title: "", projectCode: "", category: "sales",
        startDate: selectedDate, endDate: selectedDate,
        partner: "", region: "", status: "not_started", progress: 0, meetingTime: "",
        managerName: "", managerPhone: "", managerEmail: "",
        teamDept: "", teamMembers: "",
      };
    }
    const m = initial.manager || {};
    const t = initial.team || {};
    return {
      title: initial.title || "",
      projectCode: initial.projectCode || "",
      category: migrateCat(initial.category || "sales"),
      startDate: initial.startDate || selectedDate,
      endDate: initial.endDate || selectedDate,
      partner: initial.partner || "",
      region: initial.region || "",
      status: initial.status || "not_started",
      meetingTime: initial.meetingTime || "",
      progress: initial.progress ?? 0,
      managerName: m.name && m.name !== "-" ? m.name : "",
      managerPhone: m.phone && m.phone !== "-" ? m.phone : "",
      managerEmail: m.email && m.email !== "-" ? m.email : "",
      teamDept: t.dept && t.dept !== "-" ? t.dept : "",
      teamMembers: Array.isArray(t.members) ? t.members.join(", ") : "",
    };
  });
  const upd = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  /* ── 이력 (pending logs) ── */
  const [pendingLogs, setPendingLogs] = useState(initial?.logs || []);
  const [logDraft, setLogDraft] = useState("");

  const addLog = () => {
    if (!logDraft.trim()) return;
    setPendingLogs((prev) => [
      ...prev,
      {
        id: `tmp-${Date.now()}`,
        content: logDraft.trim(),
        author: currentUser?.name || "-",
        date: todayStr(),
      },
    ]);
    setLogDraft("");
  };

  const removeLog = (logId) => {
    setPendingLogs((prev) => prev.filter((l) => l.id !== logId));
  };

  const handleSave = () => {
    if (!form.title.trim()) return;
    const body = {
      title: form.title.trim(),
      projectCode: form.projectCode.trim(),
      category: form.category,
      startDate: form.startDate,
      endDate: form.endDate,
      partner: form.partner,
      region: form.region,
      status: form.status,
      meetingTime: isMeetingCat(form.category) ? (form.meetingTime || "09:00") : "",
      progress: Number(form.progress) || 0,
      manager: {
        name: form.managerName || "-",
        phone: form.managerPhone || "-",
        email: form.managerEmail || "-",
      },
      team: {
        dept: form.teamDept || "-",
        members: form.teamMembers
          ? form.teamMembers.split(",").map((s) => s.trim()).filter(Boolean)
          : [],
      },
      _pendingLogs: pendingLogs.filter((l) => String(l.id).startsWith("tmp-")),
    };
    onSave(body);
  };

  /* ── 공통 인라인 스타일 ── */
  const S = {
    label: { fontSize: "0.76rem", fontWeight: 600, color: "#475569", marginBottom: 2 },
    input: { fontSize: "0.82rem", padding: "6px 9px" },
    row: { marginBottom: 9 },
    sectionTitle: { fontSize: "0.76rem", fontWeight: 700, color: "#3b82f6", margin: "12px 0 7px", paddingBottom: 4, borderBottom: "1px solid #dbeafe" },
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal"
        onClick={(e) => e.stopPropagation()}
        style={{ width: 840, maxWidth: "95vw", maxHeight: "85vh", display: "flex", flexDirection: "column" }}
      >
        <div className="modal-header">
          <h2>{title}</h2>
          <button type="button" className="modal-close" onClick={onClose}>×</button>
        </div>

        {/* ── 2단 본문 ── */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", flex: 1, minHeight: 0 }}>

          {/* 왼쪽: 업무 정보 */}
          <div style={{ padding: "18px 22px", borderRight: "1px solid #e5e7eb", overflowY: "auto", fontSize: "0.82rem", lineHeight: 1.4 }}>
            <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "#64748b", marginBottom: 12, paddingBottom: 7, borderBottom: "2px solid #e2e8f0", letterSpacing: "0.04em" }}>
              📋 업무 정보
            </div>

            <div className="form-row" style={S.row}>
              <label style={S.label}>제목 *</label>
              <input value={form.title} onChange={(e) => upd("title", e.target.value)} placeholder="업무 제목" style={S.input} />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 9 }}>
              <div className="form-row" style={S.row}>
                <label style={S.label}>프로젝트 코드</label>
                <input value={form.projectCode} onChange={(e) => upd("projectCode", e.target.value)} placeholder="예: UZ-2026-012" style={S.input} />
              </div>
              <div className="form-row" style={S.row}>
                <label style={S.label}>진척률 (%)</label>
                <input type="number" min={0} max={100} value={form.progress} onChange={(e) => upd("progress", e.target.value)} style={S.input} />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 9 }}>
              <div className="form-row" style={S.row}>
                <label style={S.label}>구분</label>
                <select value={form.category} onChange={(e) => upd("category", e.target.value)} style={S.input}>
                  {Object.entries(CATEGORY_PALETTE).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </div>
              {isMeetingCat(form.category) ? (
                <div className="form-row" style={S.row}>
                  <label style={S.label}>회의 시간 (24시간)</label>
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <select
                      value={(form.meetingTime || "09:00").slice(0, 2)}
                      onChange={(e) => upd("meetingTime", `${e.target.value}:${(form.meetingTime || "09:00").slice(3, 5)}`)}
                      style={{ ...S.input, flex: 1 }}
                    >
                      {HOURS.map((h) => <option key={h} value={h}>{h}시</option>)}
                    </select>
                    <select
                      value={(form.meetingTime || "09:00").slice(3, 5)}
                      onChange={(e) => upd("meetingTime", `${(form.meetingTime || "09:00").slice(0, 2)}:${e.target.value}`)}
                      style={{ ...S.input, flex: 1 }}
                    >
                      {MINUTES.map((m) => <option key={m} value={m}>{m}분</option>)}
                    </select>
                  </div>
                </div>
              ) : (
                <div className="form-row" style={S.row}>
                  <label style={S.label}>상태</label>
                  <select value={form.status} onChange={(e) => upd("status", e.target.value)} style={S.input}>
                    {Object.entries(STATUS_MAP).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="form-row" style={S.row}>
                <label style={S.label}>시작일</label>
                <input type="date" value={form.startDate} onChange={(e) => upd("startDate", e.target.value)} style={S.input} />
              </div>
              <div className="form-row" style={S.row}>
                <label style={S.label}>종료일</label>
                <input type="date" value={form.endDate} onChange={(e) => upd("endDate", e.target.value)} style={S.input} />
              </div>
              <div className="form-row" style={S.row}>
                <label style={S.label}>관계처</label>
                <input value={form.partner} onChange={(e) => upd("partner", e.target.value)} style={S.input} />
              </div>
              <div className="form-row" style={S.row}>
                <label style={S.label}>지역</label>
                <input value={form.region} onChange={(e) => upd("region", e.target.value)} style={S.input} />
              </div>
            </div>

            <div style={S.sectionTitle}>담당자</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 9 }}>
              <div className="form-row" style={S.row}>
                <label style={S.label}>이름</label>
                <input value={form.managerName} onChange={(e) => upd("managerName", e.target.value)} style={S.input} />
              </div>
              <div className="form-row" style={S.row}>
                <label style={S.label}>연락처</label>
                <input value={form.managerPhone} onChange={(e) => upd("managerPhone", e.target.value)} style={S.input} />
              </div>
            </div>
            <div className="form-row" style={S.row}>
              <label style={S.label}>이메일</label>
              <input value={form.managerEmail} onChange={(e) => upd("managerEmail", e.target.value)} style={S.input} />
            </div>

            <div style={S.sectionTitle}>수행</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 9 }}>
              <div className="form-row" style={S.row}>
                <label style={S.label}>부서</label>
                <input value={form.teamDept} onChange={(e) => upd("teamDept", e.target.value)} style={S.input} />
              </div>
              <div className="form-row" style={S.row}>
                <label style={S.label}>담당자 (쉼표 구분)</label>
                <input value={form.teamMembers} onChange={(e) => upd("teamMembers", e.target.value)} placeholder="홍길동, 김영희" style={S.input} />
              </div>
            </div>
          </div>

          {/* 오른쪽: 이력 — 목록만 스크롤 */}
          <div style={{ background: "#fafbfc", display: "flex", flexDirection: "column", padding: "18px 22px", overflow: "hidden" }}>
            <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "#64748b", marginBottom: 12, paddingBottom: 7, borderBottom: "2px solid #e2e8f0", letterSpacing: "0.04em", flexShrink: 0 }}>
              📝 이력 <span style={{ fontWeight: 400, color: "#94a3b8", fontSize: "0.7rem", marginLeft: 6 }}>선택사항</span>
            </div>

            {/* 이력 목록 — 여기만 스크롤 */}
            <div style={{ flex: 1, overflowY: "auto", minHeight: 0, paddingRight: 4 }}>
              {pendingLogs.length === 0 && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "32px 16px", color: "#94a3b8", fontSize: "0.8rem", textAlign: "center" }}>
                  <div style={{ fontSize: "1.8rem", marginBottom: 6, opacity: 0.4 }}>📋</div>
                  등록된 이력이 없습니다.<br />아래에서 이력을 추가하거나,<br />나중에 추가할 수 있습니다.
                </div>
              )}
              {pendingLogs.map((log, i) => (
                <div
                  key={log.id}
                  style={{
                    padding: "9px 11px", background: "#fff", borderRadius: 7,
                    border: "1px solid #e2e8f0", marginBottom: 7,
                    fontSize: "0.8rem", lineHeight: 1.4,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3 }}>
                    <span style={{ fontWeight: 600, color: "#1e293b", fontSize: "0.75rem" }}>{log.author}</span>
                    <span style={{ fontSize: "0.7rem", color: "#94a3b8" }}>{fmtDate(log.date)}</span>
                  </div>
                  <div style={{ color: "#334155" }}>
                    {log.content}
                    {String(log.id).startsWith("tmp-") && (
                      <button
                        type="button"
                        onClick={() => removeLog(log.id)}
                        style={{
                          float: "right", border: "none", background: "none", color: "#ef4444",
                          fontSize: "0.7rem", cursor: "pointer", padding: "2px 5px", borderRadius: 4, marginLeft: 6,
                        }}
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* 이력 입력 — 하단 고정 */}
            <div style={{ background: "#fff", border: "1px solid #d1d5db", borderRadius: 8, padding: 9, flexShrink: 0, marginTop: 10 }}>
              <textarea
                placeholder="이력 내용을 입력하세요..."
                value={logDraft}
                onChange={(e) => setLogDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); addLog(); } }}
                style={{ width: "100%", border: "none", resize: "none", fontSize: "0.8rem", fontFamily: "inherit", outline: "none", minHeight: 44, color: "#1e293b", lineHeight: 1.35 }}
              />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6, paddingTop: 6, borderTop: "1px solid #f1f5f9" }}>
                <span style={{ fontSize: "0.72rem", color: "#94a3b8" }}>작성자: <strong>{currentUser?.name ?? "-"}</strong></span>
                <button
                  type="button"
                  onClick={addLog}
                  style={{
                    padding: "4px 12px", border: "none", borderRadius: 5,
                    background: "#3b82f6", color: "#fff", fontSize: "0.75rem",
                    fontWeight: 600, cursor: "pointer",
                  }}
                >
                  + 추가
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* ── 하단 버튼 ── */}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, padding: "12px 24px", borderTop: "1px solid #e5e7eb", background: "#f8fafc", flexShrink: 0 }}>
          <button type="button" className="btn" onClick={onClose}>취소</button>
          <button type="button" className="btn" onClick={handleSave} style={{ background: "#2563eb", color: "#fff", borderColor: "#2563eb" }}>저장</button>
        </div>
      </div>
    </div>
  );
}

function TaskModal({
  task,
  currentUser,
  onClose,
  onUpdated,
  onOpenEdit,
  onDeleted,
}) {
  const [logContent, setLogContent] = useState("");
  const [editingLog, setEditingLog] = useState(null);
  const [editDraft, setEditDraft] = useState({ content: "", author: "", date: "" });
  const [progressDraft, setProgressDraft] = useState(task?.progress ?? 0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setProgressDraft(task?.progress ?? 0);
  }, [task?.id, task?.progress]);

  if (!task) return null;

  const cs = catStyle(task.category);
  const catLabel = cs.label;
  const stLabel = statusText(task);
  const mgr = task.manager || {};
  const tm = task.team || {};
  const logs = task.logs || [];

  const refresh = async () => {
    const list = await tasksApi.list();
    const t = list.find((x) => x.id === task.id);
    if (t) onUpdated(t);
  };

  const handleAddLog = async () => {
    if (!logContent.trim() || !currentUser?.name) return;
    setBusy(true);
    try {
      await tasksApi.addLog(task.id, {
        content: logContent.trim(),
        author: currentUser.name,
        date: todayStr(),
      });
      setLogContent("");
      await refresh();
    } catch (e) {
      alert(e.message);
    } finally {
      setBusy(false);
    }
  };

  const startEditLog = (log) => {
    setEditingLog(log.id);
    setEditDraft({
      content: log.content,
      author: log.author,
      date: log.date,
    });
  };

  const saveEditLog = async () => {
    if (!editingLog) return;
    setBusy(true);
    try {
      await tasksApi.updateLog(task.id, editingLog, {
        content: editDraft.content,
        author: editDraft.author,
        date: editDraft.date,
      });
      setEditingLog(null);
      await refresh();
    } catch (e) {
      alert(e.message);
    } finally {
      setBusy(false);
    }
  };

  const deleteLog = async (logId) => {
    if (!confirm("이 이력을 삭제할까요?")) return;
    setBusy(true);
    try {
      await tasksApi.removeLog(task.id, logId);
      await refresh();
    } catch (e) {
      alert(e.message);
    } finally {
      setBusy(false);
    }
  };

  const deleteTask = async () => {
    if (!confirm("이 업무와 관련된 모든 이력을 전체 삭제할까요?\n\n삭제된 데이터는 복구할 수 없습니다.")) return;
    setBusy(true);
    try {
      await tasksApi.remove(task.id);
      onDeleted();
    } catch (e) {
      alert(e.message);
    } finally {
      setBusy(false);
    }
  };

  const saveProgress = async () => {
    const next = Math.max(0, Math.min(100, Number(progressDraft) || 0));
    setBusy(true);
    try {
      await tasksApi.update(task.id, { progress: next });
      setProgressDraft(next);
      await refresh();
    } catch (e) {
      alert(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "relative", background: "#fff", borderRadius: 14,
          width: 860, maxWidth: "95vw", maxHeight: "85vh",
          display: "flex", flexDirection: "column",
          boxShadow: "0 25px 60px rgba(0,0,0,.18)",
          overflow: "hidden",
        }}
      >
        {/* 헤더 */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "18px 24px 14px", borderBottom: "1px solid #e5e7eb", flexShrink: 0 }}>
          <div>
            <div style={{ marginBottom: 6 }}>
              <span className="badge" style={{ background: cs.bg, color: cs.fg, borderColor: cs.border }}>{catLabel}</span>
              <span className="badge" style={{ marginLeft: 6 }}>{stLabel}</span>
            </div>
            <h2 style={{ margin: 0, fontSize: "1.1rem" }}>{task.title}</h2>
          </div>
          <button type="button" onClick={onClose} style={{ background: "none", border: "none", fontSize: "1.4rem", cursor: "pointer", color: "#94a3b8", padding: "4px 8px" }}>×</button>
        </div>

        {/* ── 2단 본문 ── */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", flex: 1, minHeight: 0, overflow: "hidden" }}>

          {/* 왼쪽: 업무 정보 */}
          <div style={{ padding: "18px 22px", borderRight: "1px solid #e5e7eb", overflowY: "auto", fontSize: "0.85rem", lineHeight: 1.5 }}>
            <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "#64748b", marginBottom: 10, paddingBottom: 6, borderBottom: "2px solid #e2e8f0", letterSpacing: "0.04em" }}>📋 업무 정보</div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 14px", marginBottom: 14 }}>
              <div><span style={{ fontSize: "0.74rem", color: "#94a3b8" }}>기간</span><div>{fmtDate(task.startDate)} ~ {fmtDate(task.endDate)}</div></div>
              <div><span style={{ fontSize: "0.74rem", color: "#94a3b8" }}>관계처</span><div>{task.partner || "-"}</div></div>
              <div><span style={{ fontSize: "0.74rem", color: "#94a3b8" }}>지역</span><div>{task.region || "-"}</div></div>
              <div><span style={{ fontSize: "0.74rem", color: "#94a3b8" }}>구분</span><div>{catLabel}</div></div>
            </div>

            <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "#3b82f6", margin: "12px 0 6px", paddingBottom: 4, borderBottom: "1px solid #dbeafe" }}>담당자</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 14px", marginBottom: 10 }}>
              <div><span style={{ fontSize: "0.74rem", color: "#94a3b8" }}>이름</span><div>{mgr.name || "-"}</div></div>
              <div><span style={{ fontSize: "0.74rem", color: "#94a3b8" }}>연락처</span><div><a href={`tel:${mgr.phone}`}>{mgr.phone || "-"}</a></div></div>
            </div>
            <div style={{ marginBottom: 10 }}><span style={{ fontSize: "0.74rem", color: "#94a3b8" }}>이메일</span><div><a href={`mailto:${mgr.email}`}>{mgr.email || "-"}</a></div></div>

            <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "#3b82f6", margin: "12px 0 6px", paddingBottom: 4, borderBottom: "1px solid #dbeafe" }}>수행</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 14px", marginBottom: 14 }}>
              <div><span style={{ fontSize: "0.74rem", color: "#94a3b8" }}>부서</span><div>{tm.dept || "-"}</div></div>
              <div>
                <span style={{ fontSize: "0.74rem", color: "#94a3b8" }}>담당자</span>
                <div>{(tm.members || []).map((m, i) => (<span key={i} className="team-chip" style={{ marginRight: 4 }}>{m}</span>))}</div>
              </div>
            </div>

            <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "#3b82f6", margin: "12px 0 6px", paddingBottom: 4, borderBottom: "1px solid #dbeafe" }}>프로젝트 코드 / 진척률</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 14px" }}>
              <div><span style={{ fontSize: "0.74rem", color: "#94a3b8" }}>프로젝트 코드</span><div style={{ fontWeight: 600 }}>{task.projectCode || "-"}</div></div>
              <div>
                <span style={{ fontSize: "0.74rem", color: "#94a3b8" }}>진척률</span>
                <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 2 }}>
                  <input type="number" min={0} max={100} value={progressDraft} onChange={(e) => setProgressDraft(e.target.value)} style={{ width: 70, fontSize: "0.85rem", padding: "4px 8px" }} />
                  <span>%</span>
                  <button type="button" className="btn" onClick={saveProgress} disabled={busy} style={{ fontSize: "0.75rem", padding: "3px 10px" }}>저장</button>
                </div>
              </div>
            </div>
          </div>

          {/* 오른쪽: 이력 — 목록만 스크롤 */}
          <div style={{ background: "#fafbfc", display: "flex", flexDirection: "column", padding: "18px 22px", overflow: "hidden" }}>
            <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "#64748b", marginBottom: 10, paddingBottom: 6, borderBottom: "2px solid #e2e8f0", letterSpacing: "0.04em", flexShrink: 0 }}>
              📝 이력 <span style={{ fontWeight: 400, color: "#94a3b8", fontSize: "0.7rem", marginLeft: 6 }}>{logs.length}건</span>
            </div>

            {/* 이력 목록 — 여기만 스크롤 */}
            <div style={{ flex: 1, overflowY: "auto", minHeight: 0, paddingRight: 4 }}>
              {logs.length === 0 && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "32px 16px", color: "#94a3b8", fontSize: "0.8rem", textAlign: "center" }}>
                  <div style={{ fontSize: "1.8rem", marginBottom: 6, opacity: 0.4 }}>📋</div>
                  등록된 이력이 없습니다.
                </div>
              )}
              {logs.map((log, i) =>
                editingLog === log.id ? (
                  <div key={log.id} style={{ padding: "10px 11px", background: "#fff", borderRadius: 7, border: "1px solid #93c5fd", marginBottom: 7 }}>
                    <textarea value={editDraft.content} onChange={(e) => setEditDraft((d) => ({ ...d, content: e.target.value }))} rows={2} style={{ width: "100%", fontSize: "0.8rem", padding: "6px 8px", border: "1px solid #d1d5db", borderRadius: 5, resize: "vertical", fontFamily: "inherit" }} />
                    <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap", alignItems: "center" }}>
                      <input type="date" value={editDraft.date} onChange={(e) => setEditDraft((d) => ({ ...d, date: e.target.value }))} style={{ fontSize: "0.78rem", padding: "3px 6px" }} />
                      <input placeholder="작성자" value={editDraft.author} onChange={(e) => setEditDraft((d) => ({ ...d, author: e.target.value }))} style={{ fontSize: "0.78rem", padding: "3px 6px", width: 80 }} />
                      <button type="button" className="btn" onClick={saveEditLog} disabled={busy} style={{ fontSize: "0.73rem", padding: "3px 10px" }}>저장</button>
                      <button type="button" className="btn" onClick={() => setEditingLog(null)} disabled={busy} style={{ fontSize: "0.73rem", padding: "3px 10px" }}>취소</button>
                    </div>
                  </div>
                ) : (
                  <div key={log.id} style={{ padding: "9px 11px", background: "#fff", borderRadius: 7, border: "1px solid #e2e8f0", marginBottom: 7, fontSize: "0.8rem", lineHeight: 1.4 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3 }}>
                      <span style={{ fontWeight: 600, color: "#1e293b", fontSize: "0.75rem" }}>{log.author}</span>
                      <span style={{ fontSize: "0.7rem", color: "#94a3b8" }}>{fmtDate(log.date)}</span>
                    </div>
                    <div style={{ color: "#334155" }}>
                      {log.content}
                      <span style={{ float: "right" }}>
                        <button type="button" onClick={() => startEditLog(log)} style={{ border: "none", background: "none", color: "#3b82f6", fontSize: "0.7rem", cursor: "pointer", padding: "2px 5px" }}>수정</button>
                        <button type="button" onClick={() => deleteLog(log.id)} style={{ border: "none", background: "none", color: "#ef4444", fontSize: "0.7rem", cursor: "pointer", padding: "2px 5px" }}>삭제</button>
                      </span>
                    </div>
                  </div>
                )
              )}
            </div>

            {/* 이력 입력 — 하단 고정 */}
            <div style={{ background: "#fff", border: "1px solid #d1d5db", borderRadius: 8, padding: 9, flexShrink: 0, marginTop: 10 }}>
              <textarea
                placeholder="이력 내용을 입력하세요..."
                value={logContent}
                onChange={(e) => setLogContent(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleAddLog(); } }}
                style={{ width: "100%", border: "none", resize: "none", fontSize: "0.8rem", fontFamily: "inherit", outline: "none", minHeight: 44, color: "#1e293b", lineHeight: 1.35 }}
              />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6, paddingTop: 6, borderTop: "1px solid #f1f5f9" }}>
                <span style={{ fontSize: "0.72rem", color: "#94a3b8" }}>작성자: <strong>{currentUser?.name ?? "-"}</strong></span>
                <button type="button" onClick={handleAddLog} disabled={busy} style={{ padding: "4px 12px", border: "none", borderRadius: 5, background: "#3b82f6", color: "#fff", fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}>+ 등록</button>
              </div>
            </div>
          </div>
        </div>

        {/* ── 하단 버튼 ── */}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, padding: "12px 24px", borderTop: "1px solid #e5e7eb", background: "#f8fafc", flexShrink: 0 }}>
          <button type="button" className="btn" onClick={() => onOpenEdit(task)} disabled={busy}>업무 수정</button>
          <button type="button" className="btn danger" onClick={deleteTask} disabled={busy}>업무 삭제</button>
        </div>
      </div>
    </div>
  );
}

/* ── 수정 이력 빨간 점 표시 컴포넌트 (24시간 이내만 표시) ── */
function HistoryBadge({ histories }) {
  if (!histories || histories.length === 0) return null;
  const t = new Date();
  const todayString = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
  const y = new Date(t);
  y.setDate(y.getDate() - 1);
  const yesterdayString = `${y.getFullYear()}-${pad(y.getMonth() + 1)}-${pad(y.getDate())}`;
  const recent = histories.filter((log) => log.date === todayString || log.date === yesterdayString);
  if (recent.length === 0) return null;
  return (
    <span
      className="history-badge"
      title={`최근 수정 ${recent.length}건`}
    />
  );
}

export default function App() {
  const today = new Date();
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());
  const [day, setDay] = useState(today.getDate());
  const [view, setView] = useState("month");
  const [selectedTask, setSelectedTask] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editTask, setEditTask] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [calendarOnly] = useState(
    () => new URLSearchParams(window.location.search).get("calendar") === "1"
  );

  const loadTasks = useCallback(async () => {
    const list = await tasksApi.list();
    setTasks(list);
  }, []);

  useEffect(() => {
    (async () => {
      if (!getToken()) {
        setBooting(false);
        return;
      }
      try {
        const u = await auth.me();
        setUser(u);
        await loadTasks();
      } catch {
        setUser(null);
      } finally {
        setBooting(false);
      }
    })();
  }, [loadTasks]);

  useEffect(() => {
    if (calendarOnly) setView("month");
  }, [calendarOnly]);

  useEffect(() => {
  if (!user) return;
  const interval = setInterval(() => {
    loadTasks();
  }, 5 * 60 * 1000); // 5분 = 300,000ms
  return () => clearInterval(interval);
}, [user, loadTasks]);

  const openCalendarWindow = () => {
    const u = new URL(window.location.href);
    u.searchParams.set("calendar", "1");
    window.open(u.toString(), "_blank", "noopener,noreferrer,width=1280,height=900");
  };

  const goToMainApp = () => {
    const u = new URL(window.location.href);
    u.searchParams.delete("calendar");
    window.location.href = `${u.pathname}${u.search}`;
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    setTasks([]);
    setSelectedTask(null);
  };

  const getTasksForDate = (y, m, d) => {
    const ds = `${y}-${pad(m + 1)}-${pad(d)}`;
    return tasks.filter((t) => t.startDate <= ds && t.endDate >= ds);
  };

  const getTasksForMonth = (y, m) => {
    const s = `${y}-${pad(m + 1)}-01`;
    const e = `${y}-${pad(m + 1)}-${pad(getDaysInMonth(y, m))}`;
    return tasks.filter((t) => t.startDate <= e && t.endDate >= s);
  };

  const goToday = () => {
    setYear(today.getFullYear());
    setMonth(today.getMonth());
    setDay(today.getDate());
  };

  const navigate = (dir) => {
    if (view === "year") setYear((y) => y + dir);
    else if (view === "month") {
      const d = new Date(year, month + dir, 1);
      setYear(d.getFullYear());
      setMonth(d.getMonth());
    } else {
      const d = new Date(year, month, day + dir);
      setYear(d.getFullYear());
      setMonth(d.getMonth());
      setDay(d.getDate());
    }
  };

  const navTitle =
    view === "year"
      ? `${year}년`
      : view === "month"
        ? `${year}년 ${MONTHS_KR[month]}`
        : `${year}년 ${month + 1}월 ${day}일 (${WEEKDAYS[new Date(year, month, day).getDay()]})`;

  const selectedDateStr = `${year}-${pad(month + 1)}-${pad(day)}`;

  const handleAddSave = async (body) => {
    try {
      /* 새 이력은 업무와 함께 서버로 보내서, 알림 메일에 이력이 포함되도록 함 */
      body.logs = (body._pendingLogs || []).map((l) => ({ content: l.content, author: l.author, date: l.date }));
      delete body._pendingLogs;
      const created = await tasksApi.create(body);
      await loadTasks();
      setShowAddModal(false);
      setSelectedTask(created);
    } catch (e) {
      alert(e.message);
    }
  };

  const handleEditSave = async (body) => {
    if (!editTask) return;
    try {
      /* 새 이력은 업무와 함께 서버로 보내서, 알림 메일에 이력이 포함되도록 함 */
      body.logs = (body._pendingLogs || []).map((l) => ({ content: l.content, author: l.author, date: l.date }));
      delete body._pendingLogs;
      const updated = await tasksApi.update(editTask.id, body);
      await loadTasks();
      setEditTask(null);
      setSelectedTask(updated);
    } catch (e) {
      alert(e.message);
    }
  };

  const handleCellClick = (cellDay, cellMonth, cellYear) => {
    setDay(cellDay);
    setMonth(cellMonth);
    setYear(cellYear);
    setView("day");
  };

  if (booting) {
    return (
      <div className="app">
        <p style={{ color: "var(--muted)", padding: 24 }}>불러오는 중…</p>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthed={(u) => { setUser(u); loadTasks(); }} />;
  }

  const YearView = () => (
    <div className="year-grid">
      {Array.from({ length: 12 }, (_, mi) => {
        const days = getDaysInMonth(year, mi);
        const first = getFirstDayOfMonth(year, mi);
        const mTasks = getTasksForMonth(year, mi);
        return (
          <div
            key={mi}
            className="year-month-card"
            onClick={() => {
              setMonth(mi);
              setView("month");
            }}
          >
            <div className="year-month-title">{MONTHS_KR[mi]}</div>
            <div className="year-mini-grid">
              {WEEKDAYS.map((w) => (
                <div key={w} style={{ fontWeight: 600, color: "var(--muted)", fontSize: 9 }}>
                  {w}
                </div>
              ))}
              {Array.from({ length: first }, (_, i) => (
                <div key={`e${i}`} />
              ))}
              {Array.from({ length: days }, (_, i) => {
                const d = i + 1;
                const isToday =
                  year === today.getFullYear() &&
                  mi === today.getMonth() &&
                  d === today.getDate();
                const has = getTasksForDate(year, mi, d).length > 0;
                return (
                  <div
                    key={d}
                    className={`year-mini-day${isToday ? " today-mini" : ""}${has ? " has-task" : ""}`}
                  >
                    {d}
                  </div>
                );
              })}
            </div>
            <div className="year-task-dots">
              {mTasks.slice(0, 16).map((t) => (
                <div
                  key={t.id}
                  className="year-task-dot"
                  style={{ background: catStyle(t.category).fg }}
                  title={t.title}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );

  const MonthView = () => {
    const days = getDaysInMonth(year, month);
    const firstDay = getFirstDayOfMonth(year, month);
    const prevMonthDate = new Date(year, month - 1, 1);
    const prevDays = getDaysInMonth(prevMonthDate.getFullYear(), prevMonthDate.getMonth());
    const totalCells = Math.ceil((firstDay + days) / 7) * 7;
    return (
      <>
        <div className="cal-header">
          {WEEKDAYS.map((w) => (
            <div key={w} className="cal-header-cell">
              {w}
            </div>
          ))}
        </div>
        <div className="cal-grid">
          {Array.from({ length: totalCells }, (_, i) => {
            let d;
            let cm;
            let cy;
            let isOther = false;
            if (i < firstDay) {
              const prev = new Date(year, month - 1, 1);
              cm = prev.getMonth();
              cy = prev.getFullYear();
              d = prevDays - firstDay + i + 1;
              isOther = true;
            } else if (i >= firstDay + days) {
              const next = new Date(year, month + 1, 1);
              cm = next.getMonth();
              cy = next.getFullYear();
              d = i - firstDay - days + 1;
              isOther = true;
            } else {
              d = i - firstDay + 1;
              cm = month;
              cy = year;
            }
            const isToday =
              !isOther &&
              cy === today.getFullYear() &&
              cm === today.getMonth() &&
              d === today.getDate();
            const dayTasks = getTasksForDate(cy, cm, d);
            return (
              <div
                key={i}
                className={`cal-cell${isOther ? " other-month" : ""}${isToday ? " today" : ""}`}
                onClick={() => handleCellClick(d, cm, cy)}
              >
                <div className="cal-date">{d}</div>
                {dayTasks.map((t) => {
                  const cs = catStyle(t.category);
                  const tHistory = t.logs || [];
                  return (
                    <div
                      key={t.id}
                      className="cal-task"
                      style={{
                        background: cs.bg,
                        color: cs.fg,
                        borderColor: cs.border,
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedTask(t);
                      }}
                    >
                      <span className="cal-task-title">{isMeetingCat(t.category) && t.meetingTime ? `${t.meetingTime} ` : ""}{t.title}</span>
                      <HistoryBadge histories={tHistory} />
                    </div>
                  );
                })}
                
              </div>
            );
          })}
        </div>
      </>
    );
  };

  const DayView = () => {
    const dayTasks = getTasksForDate(year, month, day);
    if (!dayTasks.length) {
      return <div className="day-empty">이 날짜에 등록된 업무가 없습니다.</div>;
    }
    return (
      <div className="day-view">
        {dayTasks.map((t) => {
          const cs = catStyle(t.category);
          const catLabel = cs.label;
          const stLabel = statusText(t);
          const mgr = t.manager || {};
          return (
            <div
              key={t.id}
              className="day-task-card"
              style={{ borderLeftColor: cs.fg }}
              onClick={() => setSelectedTask(t)}
            >
              <div className="day-task-info">
                <h3>{t.title}</h3>
                <div className="day-task-meta">
                  <span>{t.region || "-"}</span>
                  <span>{mgr.name || "-"}</span>
                  <span>
                    {fmtDate(t.startDate)} ~ {fmtDate(t.endDate)}
                  </span>
                </div>
              </div>
              <span
                className="badge"
                style={{
                  background: cs.bg,
                  color: cs.fg,
                  borderColor: cs.border,
                }}
              >
                {catLabel}
              </span>
              <span className="badge">{stLabel}</span>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <>
      <div className="app">
        <div className="header">
          <div>
            <h1>{calendarOnly ? "달력" : "CUREON 사업관리"}</h1>
            <div className="header-sub">
              {calendarOnly ? "새 창에서 연 달력 화면입니다." : "일정 · 업무 · 이력"}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
            <div className="view-tabs">
              {[
                ["year", "연간"],
                ["month", "월간"],
                ["day", "일간"],
              ].map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  className={`view-tab${view === k ? " active" : ""}`}
                  onClick={() => setView(k)}
                >
                  {l}
                </button>
              ))}
            </div>
            <div className="user-bar">
              <span>{user.name}</span>
              <button type="button" className="btn-text" onClick={logout}>
                로그아웃
              </button>
            </div>
          </div>
        </div>

        <div className="nav-bar">
          <div className="nav-arrows">
            <button type="button" onClick={() => navigate(-1)}>
              ◀
            </button>
            <span className="nav-title">{navTitle}</span>
            <button type="button" onClick={() => navigate(1)}>
              ▶
            </button>
          </div>
          <div className="nav-actions">
            <button
              type="button"
              className="today-btn"
              onClick={() => setShowAddModal(true)}
              style={{ background: "#2563eb", color: "#fff", fontWeight: 600 }}
            >
              + 새 업무
            </button>
            {!calendarOnly && (
              <button type="button" className="today-btn" onClick={openCalendarWindow}>
                달력 새 창
              </button>
            )}
            <button type="button" className="today-btn" onClick={goToday}>
              오늘
            </button>
            {calendarOnly && (
              <button type="button" className="today-btn" onClick={goToMainApp}>
                메인 화면
              </button>
            )}
          </div>
        </div>

        <div className="legend">
          {Object.entries(CATEGORY_PALETTE).map(([k, v]) => (
            <div key={k} className="legend-item">
              <span
                className="legend-swatch"
                style={{ background: v.bg, borderColor: v.border }}
              />
              <span>{v.label}</span>
            </div>
          ))}
          <div className="legend-item">
            <span
              className="legend-swatch"
              style={{   background: "#E24B4A",
              borderColor: "#E24B4A",
              borderRadius: "50%",
              width: 10,
              height: 10,
              minWidth: 10,
              minHeight: 10,
            }}
            />
            <span>수정됨 (48시간 후 초기화)</span>
          </div>
        </div>

        {view === "year" && <YearView />}
        {view === "month" && <MonthView />}
        {view === "day" && <DayView />}

      </div>

      {selectedTask && (
        <TaskModal
          task={selectedTask}
          currentUser={user}
          onClose={() => setSelectedTask(null)}
          onUpdated={setSelectedTask}
          onOpenEdit={(t) => {
            setSelectedTask(null);
            setEditTask(t);
          }}
          onDeleted={() => {
            setSelectedTask(null);
            loadTasks();
          }}
        />
      )}

      {showAddModal && (
        <TaskFormModal
          key="new-task"
          title="새 업무"
          selectedDate={selectedDateStr}
          currentUser={user}
          onClose={() => setShowAddModal(false)}
          onSave={handleAddSave}
        />
      )}

      {editTask && (
        <TaskFormModal
          key={editTask.id}
          title="업무 수정"
          initial={editTask}
          selectedDate={selectedDateStr}
          currentUser={user}
          onClose={() => setEditTask(null)}
          onSave={handleEditSave}
        />
      )}
    </>
  );
}
