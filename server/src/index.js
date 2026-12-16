import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { PrismaClient } from "@prisma/client";
import { Resend } from "resend";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const prisma = new PrismaClient();

const PORT = Number(process.env.PORT) || 4000;
const JWT_SECRET = process.env.JWT_SECRET || "dev-only-change-me";
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN;
const INVITE_CODE = process.env.INVITE_CODE || "CUREON2026";
const RESEND_API_KEY = process.env.RESEND_API_KEY || "";
const resend = RESEND_API_KEY ? new Resend(RESEND_API_KEY) : null;

const app = express();
app.use(
  cors({
    origin: CLIENT_ORIGIN || true,
    credentials: true,
  })
);
app.use(express.json());

// ── 신규: 필드 한글 라벨 매핑 ──
const FIELD_LABELS = {
  title: "제목",
  category: "구분",
  startDate: "시작일",
  endDate: "종료일",
  partner: "관계처",
  region: "지역",
  status: "상태",
  progress: "진척률",
  managerName: "담당자명",
  managerPhone: "담당자 연락처",
  managerEmail: "담당자 이메일",
  teamDept: "부서",
  teamMembers: "담당자 목록",
  meetingTime: "회의 시간",
};

// ── 신규: 변경 감지 + 이력 저장 함수 ──
async function recordChanges(taskId, oldData, newData, userName) {
  const tracked = Object.keys(FIELD_LABELS);
  const changes = [];
  for (const field of tracked) {
    const ov = String(oldData[field] ?? "");
    const nv = String(newData[field] ?? oldData[field] ?? "");
    if (newData[field] !== undefined && ov !== nv) {
      changes.push({
        taskId,
        action: "update",
        field,
        oldValue: ov,
        newValue: nv,
        userName,
      });
    }
  }
  if (changes.length > 0) {
    await prisma.taskHistory.createMany({ data: changes });
  }
  return changes;
}

// ── 이메일 알림 헬퍼 ──
const STATUS_LABELS = {
  not_started: "미착수",
  in_progress: "진행중",
  delayed: "지연",
  completed: "완료",
};

const CATEGORY_LABELS = {
  sales: "영업",
  proposal: "제안",
  estimate: "견적",
  meeting: "회의",
  execution: "수행",
  /* 기존 키 호환 */
  project: "제안",
  dev: "견적",
  plan: "회의",
};

// ── 공통 이메일 레이아웃 ──
function emailWrap(title, bodyHtml, accentColor = "#1d4ed8") {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:'Apple SD Gothic Neo','Malgun Gothic',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 16px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08);">
        <!-- Header -->
        <tr><td style="background:${accentColor};padding:24px 32px;">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="color:#ffffff;font-size:18px;font-weight:700;letter-spacing:-0.3px;">${title}</td>
              <td align="right" style="color:rgba(255,255,255,0.7);font-size:12px;">CUREON</td>
            </tr>
          </table>
        </td></tr>
        <!-- Body -->
        <tr><td style="padding:28px 32px 32px;">
          ${bodyHtml}
        </td></tr>
        <!-- Footer -->
        <tr><td style="padding:16px 32px;border-top:1px solid #e2e8f0;">
          <p style="margin:0;color:#94a3b8;font-size:12px;text-align:center;">CUREON 사업관리</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function infoRow(label, value) {
  return `<tr>
    <td style="padding:10px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:13px;font-weight:600;width:80px;">${label}</td>
    <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#1e293b;font-size:14px;">${value}</td>
  </tr>`;
}

// ── 이력(로그) 메일용 헬퍼 ──
function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/\n/g, "<br>");
}

function logsTableHtml(logs, heading = "이력") {
  if (!logs || logs.length === 0) return "";
  const rows = logs
    .map((l) => `<tr>
      <td style="padding:10px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:12px;width:110px;vertical-align:top;">${esc(l.date)}<br>${esc(l.author)}</td>
      <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#1e293b;font-size:14px;line-height:1.5;">${esc(l.content)}</td>
    </tr>`)
    .join("");
  return `
    <p style="margin:22px 0 8px;color:#475569;font-size:13px;font-weight:700;">📝 ${heading} (${logs.length}건)</p>
    <table style="width:100%;border-collapse:collapse;border-radius:8px;overflow:hidden;">${rows}</table>`;
}

// 업무 저장 시 함께 넘어온 이력을 저장하고 저장된 이력을 돌려줌
async function createLogsFromBody(taskId, logs) {
  if (!Array.isArray(logs)) return [];
  const created = [];
  for (const l of logs) {
    if (!l || !String(l.content || "").trim()) continue;
    created.push(
      await prisma.taskLog.create({
        data: {
          taskId,
          content: String(l.content).trim(),
          author: String(l.author || "-"),
          date: String(l.date || new Date().toISOString().slice(0, 10)),
        },
      })
    );
  }
  return created;
}

async function notifyAllUsers(subject, htmlBody, excludeEmail) {
  if (!resend) return;
  try {
    const users = await prisma.user.findMany({ select: { email: true } });
    const recipients = users
      .map((u) => u.email)
      .filter((e) => e && e !== excludeEmail);
    if (recipients.length === 0) return;
    await resend.emails.send({
      from: "CUREON 사업관리 <noreply@noti.cureon.co.kr>",
      to: recipients,
      subject,
      html: htmlBody,
    });
  } catch (err) {
    console.error("이메일 발송 실패:", err.message);
  }
}

function buildChangeHtml(taskTitle, changes, userName, newLogs = []) {
  const rows = changes
    .map((c) => {
      const label = FIELD_LABELS[c.field] || c.field;
      let oldVal = c.oldValue || "-";
      let newVal = c.newValue || "-";
      if (c.field === "status") {
        oldVal = STATUS_LABELS[c.oldValue] || c.oldValue || "-";
        newVal = STATUS_LABELS[c.newValue] || c.newValue || "-";
      }
      if (c.field === "progress") {
        oldVal = c.oldValue + "%";
        newVal = c.newValue + "%";
      }
      return `<tr>
        <td style="padding:10px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:13px;font-weight:600;width:80px;">${label}</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#ef4444;font-size:14px;text-decoration:line-through;">${oldVal}</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#059669;font-size:14px;font-weight:600;">${newVal}</td>
      </tr>`;
    })
    .join("");
  const onlyLogs = changes.length === 0;
  return emailWrap(onlyLogs ? "이력 추가" : "업무 수정", `
    <p style="margin:0 0 20px;color:#374151;font-size:15px;line-height:1.6;">
      <strong style="color:#111827;">${userName}</strong>님이 <strong style="color:#1d4ed8;">${taskTitle}</strong> ${onlyLogs ? "업무에 이력을 추가했습니다." : "업무를 수정했습니다."}
    </p>
    ${changes.length ? `<table style="width:100%;border-collapse:collapse;border-radius:8px;overflow:hidden;">
      <tr style="background:#e2e8f0;">
        <td style="padding:8px 14px;font-size:12px;font-weight:700;color:#475569;">항목</td>
        <td style="padding:8px 14px;font-size:12px;font-weight:700;color:#475569;">변경 전</td>
        <td style="padding:8px 14px;font-size:12px;font-weight:700;color:#475569;">변경 후</td>
      </tr>
      ${rows}
    </table>` : ""}
    ${logsTableHtml(newLogs, "추가된 이력")}`, "#1d4ed8");
}

function authMiddleware(req, res, next) {
  const h = req.headers.authorization;
  const token = h?.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: "로그인이 필요합니다." });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "세션이 만료되었거나 유효하지 않습니다." });
  }
}

// ── 신규: 요청에서 사용자 이름 가져오기 ──
async function getUserName(req) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.sub },
      select: { name: true },
    });
    return user?.name || req.user.email || "알 수 없음";
  } catch {
    return req.user.email || "알 수 없음";
  }
}

function taskToClient(t) {
  let members = [];
  try {
    members = JSON.parse(t.teamMembers || "[]");
  } catch {
    members = [];
  }
  return {
    id: t.id,
    title: t.title,
    projectCode: t.projectCode || "",
    meetingTime: t.meetingTime || "",
    category: t.category,
    startDate: t.startDate,
    endDate: t.endDate,
    partner: t.partner || "",
    region: t.region || "",
    status: t.status,
    progress: t.progress,
    manager: {
      name: t.managerName || "-",
      phone: t.managerPhone || "-",
      email: t.managerEmail || "-",
    },
    team: {
      dept: t.teamDept || "-",
      members,
    },
    logs: (t.logs || []).map((l) => ({
      id: l.id,
      content: l.content,
      date: l.date,
      author: l.author,
    })),
  };
}

// ────────────────────────────────
// AUTH
// ────────────────────────────────

app.post("/api/auth/register", async (req, res) => {
  const { email, password, name, inviteCode } = req.body || {};
  if (!inviteCode || inviteCode.trim() !== INVITE_CODE)
    return res.status(403).json({ error: "가입코드가 올바르지 않습니다." });
  if (!email || !password || !name)
    return res.status(400).json({ error: "이메일, 비밀번호, 이름을 입력하세요." });
  const exists = await prisma.user.findUnique({ where: { email: String(email) } });
  if (exists) return res.status(409).json({ error: "이미 등록된 이메일입니다." });
  const passwordHash = await bcrypt.hash(String(password), 10);
  const user = await prisma.user.create({
    data: {
      email: String(email).trim().toLowerCase(),
      passwordHash,
      name: String(name).trim(),
    },
  });
  const token = jwt.sign({ sub: user.id, email: user.email }, JWT_SECRET, {
    expiresIn: "7d",
  });
  res.json({
    token,
    user: { id: user.id, email: user.email, name: user.name },
  });
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password)
    return res.status(400).json({ error: "이메일과 비밀번호를 입력하세요." });
  const user = await prisma.user.findUnique({
    where: { email: String(email).trim().toLowerCase() },
  });
  if (!user || !(await bcrypt.compare(String(password), user.passwordHash)))
    return res.status(401).json({ error: "이메일 또는 비밀번호가 올바르지 않습니다." });
  const token = jwt.sign({ sub: user.id, email: user.email }, JWT_SECRET, {
    expiresIn: "7d",
  });
  res.json({
    token,
    user: { id: user.id, email: user.email, name: user.name },
  });
});

app.get("/api/auth/me", authMiddleware, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user.sub },
    select: { id: true, email: true, name: true },
  });
  if (!user) return res.status(404).json({ error: "사용자를 찾을 수 없습니다." });
  res.json(user);
});

// ────────────────────────────────
// TASKS
// ────────────────────────────────

// 회의 시간: "HH:MM" (00~23시, 00/30분)만 허용, 그 외는 빈값
function cleanMeetingTime(v) {
  const m = /^([01]\d|2[0-3]):(00|30)$/.exec(String(v ?? "").trim());
  return m ? `${m[1]}:${m[2]}` : "";
}
const isMeetingCat = (c) => c === "meeting" || c === "plan";

// projectCode는 Prisma 스키마 외 필드 → raw SQL로 보충
async function attachProjectCodes(tasks) {
  if (!tasks.length) return tasks;
  const ids = tasks.map((t) => t.id);
  const codes = await prisma.$queryRawUnsafe(
    `SELECT "id", "projectCode", "meetingTime" FROM "Task" WHERE "id" = ANY($1::text[])`, ids
  );
  const map = Object.fromEntries(codes.map((r) => [r.id, r]));
  for (const t of tasks) {
    t.projectCode = map[t.id]?.projectCode || "";
    t.meetingTime = map[t.id]?.meetingTime || "";
  }
  return tasks;
}

app.get("/api/tasks", authMiddleware, async (req, res) => {
  const rows = await prisma.task.findMany({
    orderBy: { startDate: "asc" },
    include: { logs: { orderBy: { id: "asc" } } },
  });
  await attachProjectCodes(rows);
  res.json(rows.map(taskToClient));
});

app.get("/api/tasks/:id", authMiddleware, async (req, res) => {
  const t = await prisma.task.findUnique({
    where: { id: req.params.id },
    include: { logs: { orderBy: { id: "asc" } } },
  });
  if (!t) return res.status(404).json({ error: "업무를 찾을 수 없습니다." });
  await attachProjectCodes([t]);
  res.json(taskToClient(t));
});

app.post("/api/tasks", authMiddleware, async (req, res) => {
  const b = req.body || {};
  if (!b.title || !b.startDate || !b.endDate)
    return res.status(400).json({ error: "제목, 시작일, 종료일은 필수입니다." });
  const members = Array.isArray(b.team?.members)
    ? b.team.members
    : typeof b.teamMembers === "string"
      ? b.teamMembers.split(",").map((s) => s.trim()).filter(Boolean)
      : [];
  const mgr = b.manager || {};
  const team = b.team || {};
  const row = await prisma.task.create({
    data: {
      title: String(b.title),
      category: String(b.category || "sales"),
      startDate: String(b.startDate),
      endDate: String(b.endDate),
      partner: String(b.partner || ""),
      region: String(b.region || ""),
      status: String(b.status || "not_started"),
      progress: Number(b.progress) || 0,
      managerName: String(mgr.name ?? b.managerName ?? ""),
      managerPhone: String(mgr.phone ?? b.managerPhone ?? ""),
      managerEmail: String(mgr.email ?? b.managerEmail ?? ""),
      teamDept: String(team.dept ?? b.teamDept ?? ""),
      teamMembers: JSON.stringify(members),
    },
    include: { logs: true },
  });
  // projectCode는 Prisma 스키마 외 필드이므로 raw SQL로 저장
  if (b.projectCode) {
    await prisma.$executeRawUnsafe(`UPDATE "Task" SET "projectCode" = $1 WHERE "id" = $2`, String(b.projectCode), row.id);
    row.projectCode = String(b.projectCode);
  }
  // meetingTime도 Prisma 스키마 외 필드 → raw SQL로 저장
  row.meetingTime = cleanMeetingTime(b.meetingTime);
  if (row.meetingTime) {
    await prisma.$executeRawUnsafe(`UPDATE "Task" SET "meetingTime" = $1 WHERE "id" = $2`, row.meetingTime, row.id);
  }

  // ── 신규: 생성 이력 기록 ──
  const userName = await getUserName(req);
  await prisma.taskHistory.create({
    data: {
      taskId: row.id,
      action: "create",
      field: "all",
      oldValue: "",
      newValue: row.title,
      userName,
    },
  });

  // ── 함께 입력한 이력 저장 (메일 발송 전에) ──
  const newLogs = await createLogsFromBody(row.id, b.logs);
  row.logs = newLogs;

  // ── 이메일 알림: 새 업무 생성 ──
  notifyAllUsers(
    `[새 업무] ${row.title}`,
    emailWrap("새 업무 등록", `
      <p style="margin:0 0 20px;color:#374151;font-size:15px;line-height:1.6;">
        <strong style="color:#111827;">${userName}</strong>님이 새 업무를 등록했습니다.
      </p>
      <table style="width:100%;border-collapse:collapse;border-radius:8px;overflow:hidden;">
        ${infoRow("제목", row.title)}
        ${infoRow("구분", CATEGORY_LABELS[row.category] || row.category)}
        ${infoRow("기간", row.startDate + " ~ " + row.endDate)}
        ${infoRow("지역", row.region || "-")}
        ${isMeetingCat(row.category)
          ? infoRow("회의 시간", row.meetingTime || "미정")
          : infoRow("상태", STATUS_LABELS[row.status] || row.status)}
      </table>
      ${logsTableHtml(newLogs)}`, "#059669"),
    req.user.email
  );

  res.status(201).json(taskToClient(row));
});

app.put("/api/tasks/:id", authMiddleware, async (req, res) => {
  const b = req.body || {};
  const existing = await prisma.task.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ error: "업무를 찾을 수 없습니다." });
  let members = undefined;
  if (b.team?.members != null) {
    members = JSON.stringify(Array.isArray(b.team.members) ? b.team.members : []);
  } else if (b.teamMembers != null) {
    members =
      typeof b.teamMembers === "string"
        ? JSON.stringify(
            b.teamMembers.split(",").map((s) => s.trim()).filter(Boolean)
          )
        : JSON.stringify(b.teamMembers);
  }
  const mgr = b.manager;
  const team = b.team;

  // projectCode는 Prisma 외 필드 — raw SQL로 별도 처리
  if (b.projectCode != null) {
    await prisma.$executeRawUnsafe(`UPDATE "Task" SET "projectCode" = $1 WHERE "id" = $2`, String(b.projectCode), req.params.id);
  }
  const updateData = {
    ...(b.title != null && { title: String(b.title) }),
    ...(b.category != null && { category: String(b.category) }),
    ...(b.startDate != null && { startDate: String(b.startDate) }),
    ...(b.endDate != null && { endDate: String(b.endDate) }),
    ...(b.partner != null && { partner: String(b.partner) }),
    ...(b.region != null && { region: String(b.region) }),
    ...(b.status != null && { status: String(b.status) }),
    ...(b.progress != null && { progress: Number(b.progress) || 0 }),
    ...(mgr && {
      managerName: mgr.name != null ? String(mgr.name) : undefined,
      managerPhone: mgr.phone != null ? String(mgr.phone) : undefined,
      managerEmail: mgr.email != null ? String(mgr.email) : undefined,
    }),
    ...(team && {
      teamDept: team.dept != null ? String(team.dept) : undefined,
    }),
    ...(members != null && { teamMembers: members }),
  };

  // ── 신규: 변경 이력 자동 기록 ──
  const userName = await getUserName(req);
  const changes = await recordChanges(req.params.id, existing, updateData, userName);

  // ── 회의 시간 (raw SQL 필드) 저장 + 변경 이력 ──
  if (b.meetingTime != null) {
    const [old] = await prisma.$queryRawUnsafe(`SELECT "meetingTime" FROM "Task" WHERE "id" = $1`, req.params.id);
    const ov = old?.meetingTime || "";
    const nv = cleanMeetingTime(b.meetingTime);
    if (ov !== nv) {
      await prisma.$executeRawUnsafe(`UPDATE "Task" SET "meetingTime" = $1 WHERE "id" = $2`, nv, req.params.id);
      const ch = { taskId: req.params.id, action: "update", field: "meetingTime", oldValue: ov, newValue: nv, userName };
      await prisma.taskHistory.create({ data: ch });
      changes.push(ch);
    }
  }

  // ── 함께 입력한 이력 저장 (메일 발송 전에) ──
  const newLogs = await createLogsFromBody(req.params.id, b.logs);

  const row = await prisma.task.update({
    where: { id: req.params.id },
    data: updateData,
    include: { logs: { orderBy: { id: "asc" } } },
  });

  await attachProjectCodes([row]);

  // ── 이메일 알림: 업무 수정 ──
  if (changes.length > 0 || newLogs.length > 0) {
    notifyAllUsers(
      `[${changes.length > 0 ? "업무 수정" : "이력 추가"}] ${row.title}`,
      buildChangeHtml(row.title, changes, userName, newLogs),
      req.user.email
    );
  }

  res.json(taskToClient(row));
});

app.delete("/api/tasks/:id", authMiddleware, async (req, res) => {
  try {
    const existing = await prisma.task.findUnique({ where: { id: req.params.id } });

    // ── 신규: 삭제 이력 기록 ──
    if (existing) {
      const userName = await getUserName(req);
      await prisma.taskHistory.create({
        data: {
          taskId: req.params.id,
          action: "delete",
          field: "all",
          oldValue: existing.title,
          newValue: "",
          userName,
        },
      });

      // ── 이메일 알림: 업무 삭제 ──
      notifyAllUsers(
        `[업무 삭제] ${existing.title}`,
        emailWrap("업무 삭제", `
          <p style="margin:0;color:#374151;font-size:15px;line-height:1.6;">
            <strong style="color:#111827;">${userName}</strong>님이 아래 업무를 삭제했습니다.
          </p>
          <div style="margin:20px 0;padding:16px 20px;background:#fef2f2;border-left:4px solid #ef4444;border-radius:6px;">
            <p style="margin:0;color:#991b1b;font-size:15px;font-weight:600;">${existing.title}</p>
          </div>`, "#dc2626"),
        req.user.email
      );
    }

    // 관련 이력·로그 먼저 삭제 후 업무 삭제
    await prisma.taskHistory.deleteMany({ where: { taskId: req.params.id } });
    await prisma.taskLog.deleteMany({ where: { taskId: req.params.id } });
    await prisma.task.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch {
    res.status(404).json({ error: "업무를 찾을 수 없습니다." });
  }
});

// ────────────────────────────────
// 신규: 수정 이력 API
// ────────────────────────────────

// 특정 업무의 이력 조회
app.get("/api/tasks/:id/history", authMiddleware, async (req, res) => {
  const rows = await prisma.taskHistory.findMany({
    where: { taskId: req.params.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  res.json(
    rows.map((r) => ({
      id: r.id,
      taskId: r.taskId,
      action: r.action,
      field: r.field,
      fieldLabel: FIELD_LABELS[r.field] || r.field,
      oldValue: r.oldValue,
      newValue: r.newValue,
      userName: r.userName,
      createdAt: r.createdAt.toISOString(),
    }))
  );
});

// 전체 이력 조회 (월간 뷰용, 최근 N건)
app.get("/api/history", authMiddleware, async (req, res) => {
  const { since, until } = req.query;
  const where = {};
  if (since || until) {
    where.createdAt = {};
    if (since) where.createdAt.gte = new Date(since);
    if (until) where.createdAt.lte = new Date(until);
  }
  const rows = await prisma.taskHistory.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  res.json(
    rows.map((r) => ({
      id: r.id,
      taskId: r.taskId,
      action: r.action,
      field: r.field,
      fieldLabel: FIELD_LABELS[r.field] || r.field,
      oldValue: r.oldValue,
      newValue: r.newValue,
      userName: r.userName,
      createdAt: r.createdAt.toISOString(),
    }))
  );
});

// ────────────────────────────────
// TASK LOGS (기존 유지)
// ────────────────────────────────

app.post("/api/tasks/:id/logs", authMiddleware, async (req, res) => {
  const b = req.body || {};
  if (!b.content || !b.author)
    return res.status(400).json({ error: "내용과 작성자를 입력하세요." });
  const task = await prisma.task.findUnique({ where: { id: req.params.id } });
  if (!task) return res.status(404).json({ error: "업무를 찾을 수 없습니다." });
  const log = await prisma.taskLog.create({
    data: {
      taskId: req.params.id,
      content: String(b.content),
      author: String(b.author),
      date: String(b.date || new Date().toISOString().slice(0, 10)),
    },
  });
  // ── 이메일 알림: 이력 추가 ──
  const userName = await getUserName(req);
  notifyAllUsers(
    `[이력 추가] ${task.title}`,
    emailWrap("이력 추가", `
      <p style="margin:0;color:#374151;font-size:15px;line-height:1.6;">
        <strong style="color:#111827;">${esc(userName)}</strong>님이 <strong style="color:#1d4ed8;">${esc(task.title)}</strong> 업무에 이력을 추가했습니다.
      </p>
      ${logsTableHtml([log])}`, "#1d4ed8"),
    req.user.email
  );
  res.status(201).json({
    id: log.id,
    content: log.content,
    date: log.date,
    author: log.author,
  });
});

app.put("/api/tasks/:taskId/logs/:logId", authMiddleware, async (req, res) => {
  const logId = parseInt(req.params.logId, 10);
  if (Number.isNaN(logId)) return res.status(400).json({ error: "잘못된 로그 ID입니다." });
  const b = req.body || {};
  const log = await prisma.taskLog.findFirst({
    where: { id: logId, taskId: req.params.taskId },
  });
  if (!log) return res.status(404).json({ error: "이력을 찾을 수 없습니다." });
  const updated = await prisma.taskLog.update({
    where: { id: logId },
    data: {
      ...(b.content != null && { content: String(b.content) }),
      ...(b.author != null && { author: String(b.author) }),
      ...(b.date != null && { date: String(b.date) }),
    },
  });
  // ── 이메일 알림: 이력 수정 ──
  if (log.content !== updated.content || log.date !== updated.date || log.author !== updated.author) {
    const task = await prisma.task.findUnique({ where: { id: req.params.taskId } });
    const userName = await getUserName(req);
    notifyAllUsers(
      `[이력 수정] ${task?.title || ""}`,
      emailWrap("이력 수정", `
        <p style="margin:0;color:#374151;font-size:15px;line-height:1.6;">
          <strong style="color:#111827;">${esc(userName)}</strong>님이 <strong style="color:#1d4ed8;">${esc(task?.title)}</strong> 업무의 이력을 수정했습니다.
        </p>
        ${logsTableHtml([log], "변경 전")}
        ${logsTableHtml([updated], "변경 후")}`, "#1d4ed8"),
      req.user.email
    );
  }
  res.json({
    id: updated.id,
    content: updated.content,
    date: updated.date,
    author: updated.author,
  });
});

app.delete("/api/tasks/:taskId/logs/:logId", authMiddleware, async (req, res) => {
  const logId = parseInt(req.params.logId, 10);
  if (Number.isNaN(logId)) return res.status(400).json({ error: "잘못된 로그 ID입니다." });
  const log = await prisma.taskLog.findFirst({
    where: { id: logId, taskId: req.params.taskId },
  });
  if (!log) return res.status(404).json({ error: "이력을 찾을 수 없습니다." });
  await prisma.taskLog.delete({ where: { id: logId } });
  // ── 이메일 알림: 이력 삭제 ──
  const task = await prisma.task.findUnique({ where: { id: req.params.taskId } });
  const userName = await getUserName(req);
  notifyAllUsers(
    `[이력 삭제] ${task?.title || ""}`,
    emailWrap("이력 삭제", `
      <p style="margin:0;color:#374151;font-size:15px;line-height:1.6;">
        <strong style="color:#111827;">${esc(userName)}</strong>님이 <strong style="color:#1d4ed8;">${esc(task?.title)}</strong> 업무의 이력을 삭제했습니다.
      </p>
      ${logsTableHtml([log], "삭제된 이력")}`, "#dc2626"),
    req.user.email
  );
  res.status(204).send();
});

// ────────────────────────────────
// STATIC / ERROR
// ────────────────────────────────

const staticDir = path.join(__dirname, "..", "..", "client", "dist");
if (process.env.NODE_ENV === "production") {
  app.use(express.static(staticDir));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.sendFile(path.join(staticDir, "index.html"), (err) => {
      if (err) next();
    });
  });
}

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "서버 오류가 발생했습니다." });
});

app.listen(PORT, () => {
  console.log(`API listening on http://localhost:${PORT}`);
});
