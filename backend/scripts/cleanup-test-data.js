const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./data/xiaoxiong.db');

const TEST_USERNAMES = ['xiaoxiong_test', 'parent_test', 'hack_admin', 'achieve_probe', 'streak_probe'];

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });
}

(async () => {
  const placeholders = TEST_USERNAMES.map(() => '?').join(',');
  const users = await all(`SELECT id, username FROM users WHERE username IN (${placeholders})`, TEST_USERNAMES);
  const ids = users.map(u => u.id);

  if (!ids.length) {
    console.log('No test users found.');
    db.close();
    return;
  }

  const idPlaceholders = ids.map(() => '?').join(',');

  await run(`DELETE FROM user_achievements WHERE user_id IN (${idPlaceholders})`, ids);
  await run(`DELETE FROM point_transactions WHERE user_id IN (${idPlaceholders})`, ids);
  await run(`DELETE FROM daily_logs WHERE user_id IN (${idPlaceholders})`, ids);
  await run(`DELETE FROM wrong_questions WHERE user_id IN (${idPlaceholders})`, ids);
  await run(`DELETE FROM homework WHERE user_id IN (${idPlaceholders})`, ids);
  await run(`DELETE FROM users WHERE id IN (${idPlaceholders})`, ids);

  console.log(`Deleted test users: ${users.map(u => u.username).join(', ')}`);
  db.close();
})().catch(err => {
  console.error(err);
  db.close();
  process.exit(1);
});
