const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir);

const db = new DatabaseSync(path.join(dataDir, 'furyo.db'));

db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS items (
    id                    INTEGER PRIMARY KEY AUTOINCREMENT,
    received_at           TEXT NOT NULL,
    brand                 TEXT NOT NULL,
    name                  TEXT NOT NULL,
    model_no              TEXT DEFAULT '',
    condition             TEXT DEFAULT '',
    purchase_price        INTEGER NOT NULL,
    purchase_from         TEXT NOT NULL,
    purchase_from_address TEXT DEFAULT '',
    list_price            INTEGER,
    status                TEXT DEFAULT 'active',
    sold_at               TEXT,
    sold_price            INTEGER,
    memo                  TEXT DEFAULT '',
    created_at            TEXT DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT
  );

  CREATE TABLE IF NOT EXISTS fee_presets (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    name  TEXT NOT NULL,
    rate  REAL NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shipping_presets (
    id     INTEGER PRIMARY KEY AUTOINCREMENT,
    name   TEXT NOT NULL,
    amount INTEGER NOT NULL
  );
`);

// 既存DBへのカラム追加（初回以降の起動に対応）
try { db.exec(`ALTER TABLE items ADD COLUMN fee_preset_id INTEGER`) } catch {}
try { db.exec(`ALTER TABLE items ADD COLUMN shipping_preset_id INTEGER`) } catch {}
try { db.exec(`ALTER TABLE suppliers ADD COLUMN alias TEXT DEFAULT ''`) } catch {}

// 仕入先マスタ
db.exec(`
  CREATE TABLE IF NOT EXISTS suppliers (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    name    TEXT NOT NULL,
    alias   TEXT DEFAULT '',
    address TEXT DEFAULT '',
    notes   TEXT DEFAULT ''
  )
`);

const supCount = db.prepare('SELECT COUNT(*) as c FROM suppliers').get();
if (supCount.c === 0) {
  const ins = db.prepare('INSERT INTO suppliers (name, alias, address) VALUES (?, ?, ?)');
  ins.run('株式会社エコリング', 'エコリング', '〒671-0232 兵庫県姫路市御国野町御着352番地');
  ins.run('メルカリ株式会社', 'メルカリ', '〒106-6235 東京都港区六本木6-10-1');
  ins.run('ヤフー株式会社', 'ヤフオク', '〒102-8282 東京都千代田区紀尾井町1-3');
  ins.run('リサイクルショップ（その他）', '', '');
}

// 既存データにエイリアス付与（初回起動済み環境向け）
db.prepare(`UPDATE suppliers SET alias='エコリング' WHERE name='株式会社エコリング' AND (alias IS NULL OR alias='')`).run();
db.prepare(`UPDATE suppliers SET alias='メルカリ' WHERE name='メルカリ株式会社' AND (alias IS NULL OR alias='')`).run();
db.prepare(`UPDATE suppliers SET alias='ヤフオク' WHERE name='ヤフー株式会社' AND (alias IS NULL OR alias='')`).run();

const insertSettingIfMissing = db.prepare(
  `INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`
);

const defaultSettings = [
  ['theme', 'light'],
  ['alert_days', '30'],
  ['license_no', ''],
  ['owner_name', ''],
  ['owner_address', ''],
];
for (const [k, v] of defaultSettings) {
  insertSettingIfMissing.run(k, v);
}

const feeCount = db.prepare('SELECT COUNT(*) as c FROM fee_presets').get();
if (feeCount.c === 0) {
  const ins = db.prepare('INSERT INTO fee_presets (name, rate) VALUES (?, ?)');
  ins.run('ヤフオク（落札システム）', 0.10);
  ins.run('メルカリ', 0.10);
  ins.run('ラクマ', 0.06);
}

const shipCount = db.prepare('SELECT COUNT(*) as c FROM shipping_presets').get();
if (shipCount.c === 0) {
  const ins = db.prepare('INSERT INTO shipping_presets (name, amount) VALUES (?, ?)');
  ins.run('らくらく匿名配送（~60サイズ）', 700);
  ins.run('らくらく匿名配送（~80サイズ）', 800);
  ins.run('ゆうパック（60）', 750);
  ins.run('ゆうパック（80）', 870);
  ins.run('ゆうパック（100）', 1030);
}

module.exports = db;
