import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

async function main() {
  const conn = await mysql.createConnection({
    uri: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });
  
  try {
    await conn.query('ALTER TABLE `academicFiles` ADD COLUMN `title` varchar(255)');
    console.log('✅ Successfully added title column!');
  } catch(err) {
    console.error('Failed or already exists:', err.message);
  }
  
  await conn.end();
}

main();
