import mysql from 'mysql2/promise';
import fs from 'fs/promises';
import dotenv from 'dotenv';

dotenv.config();

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL not found in .env');
  }

  console.log('Connecting to database...');
  const connection = await mysql.createConnection({
    uri: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });
  
  console.log('Reading migration file...');
  const sql = await fs.readFile('./drizzle/0008_massive_backend_overhaul.sql', 'utf8');
  
  const statements = sql.split(';').map(s => s.trim()).filter(s => s.length > 0 && !s.startsWith('--'));
  
  console.log(`Found ${statements.length} statements. Running migration...`);
  
  for (let i = 0; i < statements.length; i++) {
    const stmt = statements[i];
    try {
      await connection.query(stmt);
      console.log(`✅ Statement ${i + 1} succeeded.`);
    } catch (err) {
      console.warn(`⚠️ Statement ${i + 1} failed (Continuing):`, err.message);
    }
  }
  
  console.log('Migration process finished!');
  await connection.end();
}

main().catch(console.error);
