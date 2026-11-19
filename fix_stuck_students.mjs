import 'dotenv/config';
import mysql from 'mysql2/promise';

async function fixStuckStudents() {
  if (!process.env.DATABASE_URL) {
    console.error("No DATABASE_URL found");
    return;
  }
  const pool = mysql.createPool(process.env.DATABASE_URL);
  
  try {
    const [result] = await pool.query(
      `UPDATE students SET verificationStatus = 'VERIFIED' WHERE registrationStatus = 'approved' AND verificationStatus = 'PENDING'`
    );
    console.log("Fix applied! Result:", result);
  } catch (err) {
    console.error("Error:", err);
  } finally {
    await pool.end();
  }
}

fixStuckStudents();
