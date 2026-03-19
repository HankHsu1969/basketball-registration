const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = path.join(__dirname, 'tournament.db');

let db;

function getDb() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    initializeSchema();
  }
  return db;
}

function initializeSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS teams (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      reg_number  TEXT    NOT NULL UNIQUE,
      team_name   TEXT    NOT NULL,
      captain_name TEXT   NOT NULL,
      captain_phone TEXT  NOT NULL,
      captain_email TEXT  NOT NULL,
      player_count INTEGER NOT NULL,
      players     TEXT    NOT NULL,
      category    TEXT    NOT NULL,
      age_group   TEXT    NOT NULL,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS sequences (
      year  INTEGER PRIMARY KEY,
      last_seq INTEGER NOT NULL DEFAULT 0
    );
  `);
}

function generateRegNumber() {
  const database = getDb();
  const year = new Date().getFullYear();

  const row = database
    .prepare('SELECT last_seq FROM sequences WHERE year = ?')
    .get(year);

  let nextSeq;
  if (row) {
    nextSeq = row.last_seq + 1;
    database
      .prepare('UPDATE sequences SET last_seq = ? WHERE year = ?')
      .run(nextSeq, year);
  } else {
    nextSeq = 1;
    database
      .prepare('INSERT INTO sequences (year, last_seq) VALUES (?, ?)')
      .run(year, nextSeq);
  }

  const seq = String(nextSeq).padStart(4, '0');
  return `BKT-${year}-${seq}`;
}

function registerTeam(data) {
  const database = getDb();
  const regNumber = generateRegNumber();

  const stmt = database.prepare(`
    INSERT INTO teams
      (reg_number, team_name, captain_name, captain_phone, captain_email,
       player_count, players, category, age_group)
    VALUES
      (@reg_number, @team_name, @captain_name, @captain_phone, @captain_email,
       @player_count, @players, @category, @age_group)
  `);

  const result = stmt.run({
    reg_number:    regNumber,
    team_name:     data.teamName,
    captain_name:  data.captainName,
    captain_phone: data.captainPhone,
    captain_email: data.captainEmail,
    player_count:  data.playerCount,
    players:       JSON.stringify(data.players),
    category:      data.category,
    age_group:     data.ageGroup,
  });

  return { id: result.lastInsertRowid, regNumber };
}

function getAllTeams() {
  const database = getDb();
  const rows = database
    .prepare('SELECT * FROM teams ORDER BY created_at DESC')
    .all();
  return rows.map(r => ({ ...r, players: JSON.parse(r.players) }));
}

function getTeamsByFilter(category, ageGroup) {
  const database = getDb();
  let sql = 'SELECT * FROM teams WHERE 1=1';
  const params = [];

  if (category && category !== 'all') {
    sql += ' AND category = ?';
    params.push(category);
  }
  if (ageGroup && ageGroup !== 'all') {
    sql += ' AND age_group = ?';
    params.push(ageGroup);
  }
  sql += ' ORDER BY created_at DESC';

  const rows = database.prepare(sql).all(...params);
  return rows.map(r => ({ ...r, players: JSON.parse(r.players) }));
}

function deleteTeam(id) {
  const database = getDb();
  const result = database.prepare('DELETE FROM teams WHERE id = ?').run(id);
  return result.changes > 0;
}

function getStats() {
  const database = getDb();
  const total = database.prepare('SELECT COUNT(*) as cnt FROM teams').get().cnt;
  const players = database.prepare('SELECT SUM(player_count) as total FROM teams').get().total || 0;
  return { totalTeams: total, totalPlayers: players };
}

module.exports = {
  getDb,
  registerTeam,
  getAllTeams,
  getTeamsByFilter,
  deleteTeam,
  getStats,
};
