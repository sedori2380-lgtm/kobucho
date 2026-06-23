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

// 仕入先初期データ（nameが存在しない場合のみ挿入）
const initSuppliers = [
  { name: '株式会社エコリング',           alias: 'エコリング', address: '〒671-0232 兵庫県姫路市御国野町御着352番地' },
  { name: 'メルカリ株式会社',             alias: 'メルカリ',   address: '〒106-6235 東京都港区六本木6-10-1' },
  { name: 'ヤフー株式会社',               alias: 'ヤフオク',   address: '〒102-8282 東京都千代田区紀尾井町1-3' },
  { name: 'リサイクルショップ（その他）', alias: '',           address: '' },
];
const checkSup = db.prepare('SELECT id FROM suppliers WHERE name = ?');
const insSup   = db.prepare('INSERT INTO suppliers (name, alias, address) VALUES (?, ?, ?)');
for (const s of initSuppliers) {
  if (!checkSup.get(s.name)) insSup.run(s.name, s.alias, s.address);
}

// 既存データにエイリアス付与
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

const initFees = [
  { name: 'ヤフオク（落札システム）', rate: 0.10 },
  { name: 'メルカリ', rate: 0.10 },
  { name: 'ラクマ',   rate: 0.06 },
];
const checkFee = db.prepare('SELECT id FROM fee_presets WHERE name = ?');
const insFee   = db.prepare('INSERT INTO fee_presets (name, rate) VALUES (?, ?)');
for (const f of initFees) {
  if (!checkFee.get(f.name)) insFee.run(f.name, f.rate);
}

const initShips = [
  { name: 'らくらく匿名配送（~60サイズ）', amount: 700 },
  { name: 'らくらく匿名配送（~80サイズ）', amount: 800 },
  { name: 'ゆうパック（60）',              amount: 750 },
  { name: 'ゆうパック（80）',              amount: 870 },
  { name: 'ゆうパック（100）',             amount: 1030 },
];
const checkShip = db.prepare('SELECT id FROM shipping_presets WHERE name = ?');
const insShip   = db.prepare('INSERT INTO shipping_presets (name, amount) VALUES (?, ?)');
for (const s of initShips) {
  if (!checkShip.get(s.name)) insShip.run(s.name, s.amount);
}

module.exports = db;
