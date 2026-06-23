const express = require('express');
const path = require('path');
const db = require('./db');

const app = express();
const PORT = 3940;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─────────────────────────────────────────
// ITEMS
// ─────────────────────────────────────────

app.get('/api/items', (req, res) => {
  const { status } = req.query;
  let sql = `
    SELECT i.*,
      f.rate   AS fee_rate,
      f.name   AS fee_name,
      s.amount AS ship_amount,
      s.name   AS ship_name
    FROM items i
    LEFT JOIN fee_presets f ON i.fee_preset_id = f.id
    LEFT JOIN shipping_presets s ON i.shipping_preset_id = s.id
  `;
  const params = [];
  if (status) { sql += ' WHERE i.status = ?'; params.push(status); }
  sql += ' ORDER BY i.received_at DESC, i.id DESC';
  res.json(db.prepare(sql).all(...params));
});

app.get('/api/items/export/csv', (req, res) => {
  const items = db.prepare('SELECT * FROM items ORDER BY received_at ASC').all();

  const header = [
    '番号', '受入年月日', 'ブランド', '品名', '型番', '状態',
    '仕入価格', '仕入先', '仕入先住所',
    '出品価格', 'ステータス', '売却日', '売却価格', 'メモ'
  ].join(',');

  const rows = items.map((it, i) => [
    i + 1,
    it.received_at,
    `"${(it.brand || '').replace(/"/g, '""')}"`,
    `"${(it.name || '').replace(/"/g, '""')}"`,
    `"${(it.model_no || '').replace(/"/g, '""')}"`,
    `"${(it.condition || '').replace(/"/g, '""')}"`,
    it.purchase_price,
    `"${(it.purchase_from || '').replace(/"/g, '""')}"`,
    `"${(it.purchase_from_address || '').replace(/"/g, '""')}"`,
    it.list_price || '',
    it.status,
    it.sold_at || '',
    it.sold_price || '',
    `"${(it.memo || '').replace(/"/g, '""')}"`
  ].join(','));

  const csv = '﻿' + [header, ...rows].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="furyo_daichyo.csv"');
  res.send(csv);
});

app.get('/api/items/:id', (req, res) => {
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Not found' });
  res.json(item);
});

app.post('/api/items', (req, res) => {
  const {
    received_at, brand, name, model_no, condition,
    purchase_price, purchase_from, purchase_from_address,
    list_price, memo, fee_preset_id, shipping_preset_id
  } = req.body;

  if (!received_at || !brand || !name || !purchase_price || !purchase_from) {
    return res.status(400).json({ error: '必須項目が不足しています' });
  }

  const result = db.prepare(`
    INSERT INTO items
      (received_at, brand, name, model_no, condition, purchase_price,
       purchase_from, purchase_from_address, list_price, memo,
       fee_preset_id, shipping_preset_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    received_at, brand, name, model_no || '', condition || '',
    purchase_price, purchase_from, purchase_from_address || '',
    list_price || null, memo || '',
    fee_preset_id || null, shipping_preset_id || null
  );

  res.json({ id: result.lastInsertRowid });
});

app.put('/api/items/:id', (req, res) => {
  const {
    received_at, brand, name, model_no, condition,
    purchase_price, purchase_from, purchase_from_address,
    list_price, status, sold_at, sold_price, memo,
    fee_preset_id, shipping_preset_id
  } = req.body;

  db.prepare(`
    UPDATE items SET
      received_at = ?, brand = ?, name = ?, model_no = ?, condition = ?,
      purchase_price = ?, purchase_from = ?, purchase_from_address = ?,
      list_price = ?, status = ?, sold_at = ?, sold_price = ?, memo = ?,
      fee_preset_id = ?, shipping_preset_id = ?
    WHERE id = ?
  `).run(
    received_at, brand, name, model_no || '', condition || '',
    purchase_price, purchase_from, purchase_from_address || '',
    list_price || null, status || 'active',
    sold_at || null, sold_price || null, memo || '',
    fee_preset_id || null, shipping_preset_id || null,
    req.params.id
  );

  res.json({ ok: true });
});

app.delete('/api/items/:id', (req, res) => {
  db.prepare('DELETE FROM items WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.post('/api/items/:id/sell', (req, res) => {
  const { sold_price, sold_at } = req.body;
  db.prepare(`
    UPDATE items SET status = 'sold', sold_price = ?, sold_at = ? WHERE id = ?
  `).run(sold_price, sold_at || new Date().toISOString().slice(0, 10), req.params.id);
  res.json({ ok: true });
});

// ─────────────────────────────────────────
// SETTINGS
// ─────────────────────────────────────────

app.get('/api/settings', (req, res) => {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const obj = {};
  for (const r of rows) obj[r.key] = r.value;
  res.json(obj);
});

app.put('/api/settings', (req, res) => {
  const upsert = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
  db.exec('BEGIN');
  try {
    for (const [k, v] of Object.entries(req.body)) {
      upsert.run(k, String(v));
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  res.json({ ok: true });
});

// ─────────────────────────────────────────
// FEE PRESETS
// ─────────────────────────────────────────

app.get('/api/fees', (req, res) => {
  res.json(db.prepare('SELECT * FROM fee_presets ORDER BY id').all());
});

app.post('/api/fees', (req, res) => {
  const { name, rate } = req.body;
  const r = db.prepare('INSERT INTO fee_presets (name, rate) VALUES (?, ?)').run(name, rate);
  res.json({ id: r.lastInsertRowid });
});

app.put('/api/fees/:id', (req, res) => {
  const { name, rate } = req.body;
  db.prepare('UPDATE fee_presets SET name = ?, rate = ? WHERE id = ?').run(name, rate, req.params.id);
  res.json({ ok: true });
});

app.delete('/api/fees/:id', (req, res) => {
  db.prepare('DELETE FROM fee_presets WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ─────────────────────────────────────────
// SHIPPING PRESETS
// ─────────────────────────────────────────

app.get('/api/shippings', (req, res) => {
  res.json(db.prepare('SELECT * FROM shipping_presets ORDER BY id').all());
});

app.post('/api/shippings', (req, res) => {
  const { name, amount } = req.body;
  const r = db.prepare('INSERT INTO shipping_presets (name, amount) VALUES (?, ?)').run(name, amount);
  res.json({ id: r.lastInsertRowid });
});

app.put('/api/shippings/:id', (req, res) => {
  const { name, amount } = req.body;
  db.prepare('UPDATE shipping_presets SET name = ?, amount = ? WHERE id = ?').run(name, amount, req.params.id);
  res.json({ ok: true });
});

app.delete('/api/shippings/:id', (req, res) => {
  db.prepare('DELETE FROM shipping_presets WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ─────────────────────────────────────────
// SUPPLIERS
// ─────────────────────────────────────────

app.get('/api/suppliers', (req, res) => {
  res.json(db.prepare('SELECT * FROM suppliers ORDER BY id').all());
});

app.post('/api/suppliers', (req, res) => {
  const { name, alias, address, notes } = req.body;
  const r = db.prepare('INSERT INTO suppliers (name, alias, address, notes) VALUES (?, ?, ?, ?)').run(name, alias || '', address || '', notes || '');
  res.json({ id: r.lastInsertRowid });
});

app.put('/api/suppliers/:id', (req, res) => {
  const { name, alias, address, notes } = req.body;
  db.prepare('UPDATE suppliers SET name=?, alias=?, address=?, notes=? WHERE id=?').run(name, alias || '', address || '', notes || '', req.params.id);
  res.json({ ok: true });
});

app.delete('/api/suppliers/:id', (req, res) => {
  db.prepare('DELETE FROM suppliers WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

// ─────────────────────────────────────────
// 起動
// ─────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`\n🏷️  furyo-tool 起動中`);
  console.log(`👉 http://localhost:${PORT}\n`);
});
