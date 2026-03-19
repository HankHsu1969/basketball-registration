const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = 'admin123';

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── Auth middleware ───────────────────────────────────────────────────────────
function requireAdmin(req, res, next) {
  const pwd = req.headers['x-admin-password'];
  if (pwd !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: '未授權：密碼錯誤' });
  }
  next();
}

// ── Validation helper ─────────────────────────────────────────────────────────
function validateRegistration(data) {
  const errors = [];

  if (!data.teamName || data.teamName.trim().length < 2)
    errors.push('隊伍名稱至少需要 2 個字元');

  if (!data.captainName || data.captainName.trim().length < 2)
    errors.push('隊長姓名至少需要 2 個字元');

  if (!data.captainPhone || !/^[0-9\-+\s]{7,15}$/.test(data.captainPhone.trim()))
    errors.push('請輸入有效的電話號碼');

  if (!data.captainEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.captainEmail.trim()))
    errors.push('請輸入有效的電子郵件');

  const count = parseInt(data.playerCount, 10);
  if (isNaN(count) || count < 5 || count > 12)
    errors.push('球員人數必須在 5 到 12 之間');

  if (!Array.isArray(data.players) || data.players.length !== count)
    errors.push('球員資料不完整');

  if (data.players) {
    data.players.forEach((p, i) => {
      if (!p.name || p.name.trim().length < 1)
        errors.push(`第 ${i + 1} 位球員姓名不能為空`);
      if (!['XS', 'S', 'M', 'L', 'XL', 'XXL'].includes(p.tshirt))
        errors.push(`第 ${i + 1} 位球員請選擇有效的 T-Shirt 尺寸`);
    });
  }

  if (!['3v3', '5v5'].includes(data.category))
    errors.push('請選擇有效的競賽組別');

  if (!['U18', 'U21', 'Open', 'Masters35'].includes(data.ageGroup))
    errors.push('請選擇有效的年齡組別');

  return errors;
}

// ── Routes ────────────────────────────────────────────────────────────────────

// POST /api/register
app.post('/api/register', (req, res) => {
  try {
    const data = req.body;
    const errors = validateRegistration(data);

    if (errors.length > 0) {
      return res.status(400).json({ error: '資料驗證失敗', details: errors });
    }

    const result = db.registerTeam(data);
    res.status(201).json({
      success: true,
      message: '報名成功！',
      regNumber: result.regNumber,
      id: result.id,
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: '伺服器錯誤，請稍後再試' });
  }
});

// GET /api/admin/teams
app.get('/api/admin/teams', requireAdmin, (req, res) => {
  try {
    const { category, ageGroup } = req.query;
    const teams = db.getTeamsByFilter(category, ageGroup);
    const stats = db.getStats();
    res.json({ teams, stats });
  } catch (err) {
    console.error('Get teams error:', err);
    res.status(500).json({ error: '伺服器錯誤' });
  }
});

// DELETE /api/admin/teams/:id
app.delete('/api/admin/teams/:id', requireAdmin, (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: '無效的 ID' });

    const deleted = db.deleteTeam(id);
    if (!deleted) return res.status(404).json({ error: '找不到該隊伍' });

    res.json({ success: true, message: '已成功刪除隊伍' });
  } catch (err) {
    console.error('Delete error:', err);
    res.status(500).json({ error: '伺服器錯誤' });
  }
});

// GET /api/admin/export  — returns CSV
app.get('/api/admin/export', requireAdmin, (req, res) => {
  try {
    const teams = db.getAllTeams();

    const BOM = '\uFEFF';
    const header = [
      '報名編號', '隊伍名稱', '隊長姓名', '隊長電話', '隊長Email',
      '球員人數', '競賽組別', '年齡組別', '球員名單', '報名時間',
    ];

    const rows = teams.map(t => {
      const playerList = t.players
        .map((p, i) => `${i + 1}.${p.name}(${p.tshirt})`)
        .join(' | ');
      return [
        t.reg_number,
        t.team_name,
        t.captain_name,
        t.captain_phone,
        t.captain_email,
        t.player_count,
        t.category,
        t.age_group,
        playerList,
        t.created_at,
      ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',');
    });

    const csv = BOM + [header.join(','), ...rows].join('\r\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="teams.csv"');
    res.send(csv);
  } catch (err) {
    console.error('Export error:', err);
    res.status(500).json({ error: '匯出失敗' });
  }
});

// Fallback — serve index.html for any unmatched route
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`🏀 籃球錦標賽報名系統已啟動`);
  console.log(`   前台報名：http://localhost:${PORT}`);
  console.log(`   管理後台：http://localhost:${PORT}/admin.html`);
});
