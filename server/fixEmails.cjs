const mysql = require('mysql2/promise');
require('dotenv').config();

async function run() {
  const conn = await mysql.createConnection({ 
    host: 'localhost', 
    user: 'root', 
    database: 'gita_archive' 
  });
  
  await conn.execute("UPDATE students SET email = CONCAT('temp_', id, '@example.com') WHERE email IS NULL OR email = ''");
  console.log('Fixed emails');
  process.exit(0);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
