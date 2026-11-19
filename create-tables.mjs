import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const sql = `
-- 4. Create collections table
CREATE TABLE IF NOT EXISTS \`collections\` (
  \`id\` int AUTO_INCREMENT NOT NULL,
  \`studentId\` int NOT NULL,
  \`name\` varchar(255) NOT NULL,
  \`description\` text,
  \`isPublic\` boolean NOT NULL DEFAULT false,
  \`createdAt\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT \`collections_id\` PRIMARY KEY(\`id\`)
);
ALTER TABLE \`collections\` ADD CONSTRAINT \`collections_studentId_students_id_fk\` FOREIGN KEY (\`studentId\`) REFERENCES \`students\`(\`id\`) ON DELETE cascade ON UPDATE no action;

-- 5. Create collectionItems table
CREATE TABLE IF NOT EXISTS \`collectionItems\` (
  \`id\` int AUTO_INCREMENT NOT NULL,
  \`collectionId\` int NOT NULL,
  \`fileId\` int NOT NULL,
  \`addedAt\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT \`collectionItems_id\` PRIMARY KEY(\`id\`)
);
ALTER TABLE \`collectionItems\` ADD CONSTRAINT \`collectionItems_collectionId_collections_id_fk\` FOREIGN KEY (\`collectionId\`) REFERENCES \`collections\`(\`id\`) ON DELETE cascade ON UPDATE no action;
ALTER TABLE \`collectionItems\` ADD CONSTRAINT \`collectionItems_fileId_academicFiles_id_fk\` FOREIGN KEY (\`fileId\`) REFERENCES \`academicFiles\`(\`id\`) ON DELETE cascade ON UPDATE no action;

-- 6. Create reviews table
CREATE TABLE IF NOT EXISTS \`reviews\` (
  \`id\` int AUTO_INCREMENT NOT NULL,
  \`fileId\` int NOT NULL,
  \`studentId\` int NOT NULL,
  \`rating\` int NOT NULL,
  \`comment\` text,
  \`createdAt\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT \`reviews_id\` PRIMARY KEY(\`id\`)
);
ALTER TABLE \`reviews\` ADD CONSTRAINT \`reviews_fileId_academicFiles_id_fk\` FOREIGN KEY (\`fileId\`) REFERENCES \`academicFiles\`(\`id\`) ON DELETE cascade ON UPDATE no action;
ALTER TABLE \`reviews\` ADD CONSTRAINT \`reviews_studentId_students_id_fk\` FOREIGN KEY (\`studentId\`) REFERENCES \`students\`(\`id\`) ON DELETE cascade ON UPDATE no action;

-- 7. Create citations table
CREATE TABLE IF NOT EXISTS \`citations\` (
  \`id\` int AUTO_INCREMENT NOT NULL,
  \`citingFileId\` int NOT NULL,
  \`citedFileId\` int NOT NULL,
  \`createdAt\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT \`citations_id\` PRIMARY KEY(\`id\`)
);
ALTER TABLE \`citations\` ADD CONSTRAINT \`citations_citingFileId_academicFiles_id_fk\` FOREIGN KEY (\`citingFileId\`) REFERENCES \`academicFiles\`(\`id\`) ON DELETE cascade ON UPDATE no action;
ALTER TABLE \`citations\` ADD CONSTRAINT \`citations_citedFileId_academicFiles_id_fk\` FOREIGN KEY (\`citedFileId\`) REFERENCES \`academicFiles\`(\`id\`) ON DELETE cascade ON UPDATE no action;

-- 8. Create apiKeys table
CREATE TABLE IF NOT EXISTS \`apiKeys\` (
  \`id\` int AUTO_INCREMENT NOT NULL,
  \`studentId\` int NOT NULL,
  \`keyHash\` varchar(255) NOT NULL,
  \`name\` varchar(255) NOT NULL,
  \`lastUsedAt\` timestamp,
  \`createdAt\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT \`apiKeys_id\` PRIMARY KEY(\`id\`),
  CONSTRAINT \`apiKeys_keyHash_unique\` UNIQUE(\`keyHash\`)
);
ALTER TABLE \`apiKeys\` ADD CONSTRAINT \`apiKeys_studentId_students_id_fk\` FOREIGN KEY (\`studentId\`) REFERENCES \`students\`(\`id\`) ON DELETE cascade ON UPDATE no action;
`;

async function main() {
  const conn = await mysql.createConnection({
    uri: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    multipleStatements: true
  });
  
  try {
    await conn.query(sql);
    console.log('✅ Successfully created all missing tables!');
  } catch(err) {
    console.error('Failed:', err.message);
  }
  
  await conn.end();
}

main();
