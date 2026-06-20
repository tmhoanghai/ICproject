import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";

dotenv.config();

const db = {
  reports: new Map<string, any>(),
  stats: new Map<string, any>(),
};

async function logSt(val: number) {
  const d = new Date().toISOString().split('T')[0];
  db.stats.set(d, { date: d, memberCount: val, ts: Date.now() });
}

const sess: Record<string, string> = {};

async function clb() {
  const slug = "independence-group";
  const h = { "User-Agent": "IndependenceGroupTerminal/1.1 (tmhoanghai4@gmail.com)" };
  try {
    const ir = await fetch(`https://api.chess.com/pub/club/${slug}`, { headers: h });
    if (!ir.ok) throw new Error("API Err");
    const info = await ir.json();
    let mems = { weekly: [], monthly: [], all_time: [], admin: [] };
    let matching = { finished: [], in_progress: [], registered: [] };
    const [mr, mtr] = await Promise.all([
      fetch(`https://api.chess.com/pub/club/${slug}/members`, { headers: h }).catch(() => null),
      fetch(`https://api.chess.com/pub/club/${slug}/matches`, { headers: h }).catch(() => null)
    ]);
    if (mr?.ok) mems = await mr.json();
    if (mtr?.ok) matching = await mtr.json();
    return { info, members: mems, matches: matching };
  } catch (e) { throw e; }
}

async function getP(u: string) {
  const h = { "User-Agent": "IndependenceGroupTerminal/1.1 (tmhoanghai4@gmail.com)" };
  const r = await fetch(`https://api.chess.com/pub/player/${u}`, { headers: h });
  return r.ok ? await r.json() : null;
}

async function isIn(u: string, sl: string) {
  const h = { "User-Agent": "IndependenceGroupTerminal/1.1 (tmhoanghai4@gmail.com)" };
  const r = await fetch(`https://api.chess.com/pub/player/${u}/clubs`, { headers: h });
  if (!r.ok) return false;
  const d = await r.json();
  return (d.clubs || []).some((c: any) => c.url.split("/").pop().toLowerCase() === sl.toLowerCase());
}

async function run() {
  const app = express();
  app.use(express.json());

  app.get("/api/stats", async (req, res) => {
    try {
      const { info, members } = await clb();
      const val = members.all_time?.length || info.members_count || 0;
      let hist = Array.from(db.stats.values()).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
      const today = new Date().toISOString().split("T")[0];
      if (hist.length > 0) {
        hist.reverse();
        const lp = hist[hist.length - 1];
        if (lp.date === today) lp.memberCount = val;
        else { hist.push({ date: today, memberCount: val }); if (hist.length > 30) hist.shift(); }
      } else {
        const mock = [];
        const base = Math.max(0, val - 8);
        for (let i = 29; i >= 0; i--) {
          const d = new Date(); d.setDate(d.getDate() - i);
          mock.push({ date: d.toISOString().split('T')[0], memberCount: i === 0 ? val : base + Math.floor((29 - i) / 4) });
        }
        hist = mock;
      }
      res.json({ current: val, history: hist });
    } catch { res.status(500).json({ error: "Fail" }); }
  });

  app.post("/api/command", async (req, res) => {
    try {
      const { command, sessionId: sid } = req.body;
      const c = command?.trim() || "";
      const lc = c.toLowerCase();
      const adm = sid ? sess[sid] : null;
      const SL = "independence-group";

      if (lc.startsWith("/login ")) {
        const p = c.split(" ");
        if (p[2] === "toilamotsigma123") {
          const nsid = Math.random().toString(36).substring(7);
          sess[nsid] = p[1];
          return res.json({ text: `CHÀO ADMIN ${p[1].toUpperCase()}!`, sessionId: nsid });
        }
        return res.json({ text: "Sai pass." });
      }

      if (lc === "/logout") { if (sid) delete sess[sid]; return res.json({ text: "Out.", sessionId: null }); }

      if (lc.startsWith("/show status ")) {
        const u = c.split(" ").slice(2).join(" ").trim().toLowerCase();
        if (!u) return res.json({ text: "User?" });
        const d = await getP(u);
        if (!d) return res.json({ text: "N/A" });
        const ban = d.status.includes("closed");
        return res.json({ text: `NGƯỜI CHƠI: ${d.username.toUpperCase()}\n- Ban: ${ban ? "❌" : "✅"}\n- Link: https://www.chess.com/member/${d.username}`, image: d.avatar || null });
      }

      if (lc.startsWith("/show check ")) {
        const u = c.split(" ").slice(2).join(" ").trim().toLowerCase();
        if (!u) return res.json({ text: "User?" });
        const [inC, pd] = await Promise.all([isIn(u, SL), getP(u)]);
        const r = db.reports.get(u);
        let w = r ? `\n\n⚠️ CẢNH BÁO: ${r.type.toUpperCase()} - ${r.reason}` : "";
        return res.json({ text: (inC ? `✅ "${u.toUpperCase()}" OK.` : `❌ Không thấy "${u}".`) + w, image: pd?.avatar || null });
      }

      if (lc === "/show profile") {
        const { info } = await clb();
        return res.json({ text: `PRO: ${info.name}\n- Rate: ${info.average_daily_rating}\n- Create: ${new Date(info.created * 1000).toLocaleDateString()}`, image: info.icon || null });
      }

      if (lc.startsWith("/show report ban ") || lc.startsWith("/show report mute ")) {
        if (!adm) return res.json({ text: "Admin?" });
        const p = c.split(" "), t = lc.includes(" ban ") ? "ban" : "mute", u = p[3]?.toLowerCase(), r = p.slice(4).join(" ") || "N/A";
        if (!u) return res.json({ text: "User?" });
        db.reports.set(u, { username: u, type: t, reason: r, admin: adm, ts: Date.now() });
        return res.json({ text: `✅ Đã ghi ${t.toUpperCase()} cho "${u.toUpperCase()}".` });
      }

      if (lc.startsWith("/show unreport ")) {
        if (!adm) return res.json({ text: "Admin?" });
        const u = c.split(" ")[2]?.toLowerCase();
        if (!u) return res.json({ text: "User?" });
        db.reports.delete(u);
        return res.json({ text: `✅ Đã gỡ "${u.toUpperCase()}".` });
      }

      if (lc === "/show staff") {
        const { members } = await clb();
        const ads = (members.admin || []).map((m: any) => m.username);
        const ps = await Promise.all(ads.map((n: string) => getP(n)));
        const now = Math.floor(Date.now() / 1000);
        const list = ads.map((n: string, i: number) => {
          const p = ps[i];
          const isO = p && (now - p.last_online < 300);
          return `${isO ? "🟢" : "⚪"} ${n}`;
        });
        return res.json({ text: `ADMINS:\n` + list.join("\n") });
      }

      if (lc === "/show members") {
        const { info, members } = await clb();
        const v = members.all_time?.length || info.members_count || 0;
        logSt(v).catch(() => {});
        return res.json({ text: `MEM: ${v}\n- Week: ${members.weekly?.length || 0}\n- Month: ${members.monthly?.length || 0}` });
      }

      if (lc === "/chart members") return res.json({ text: "Tải chart...", type: "chart" });

      if (lc === "/show matches") {
        const { matches } = await clb();
        return res.json({ text: `TRẬN: Live ${matches.in_progress?.length || 0} | Chờ ${matches.registered?.length || 0} | Xong ${matches.finished?.length || 0}` });
      }

      if (lc === "/help") return res.json({ text: "LỆNH: /show [profile|staff|members|matches|check|status], /chart members, /login, /logout, /help" });

      res.json({ text: `Lệnh "${c}" lỗi.` });
    } catch (e: any) { res.status(500).json({ text: `LỖI: ${e.message}` }); }
  });

  if (process.env.NODE_ENV !== "production") {
    const v = await createViteServer({ server: { middlewareMode: true }, appType: "spa" });
    app.use(v.middlewares);
  } else {
    const d = path.join(process.cwd(), 'dist');
    app.use(express.static(d));
    app.get('*', (req, res) => res.sendFile(path.join(d, 'index.html')));
  }

  app.listen(3000, "0.0.0.0", () => console.log("3000"));
}

run();
