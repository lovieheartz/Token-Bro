#!/usr/bin/env node

const { Pool } = require('pg');
require('dotenv').config();

async function showSchema() {
  if (!process.env.DATABASE_URL) {
    console.error('❌ DATABASE_URL environment variable is required!');
    process.exit(1);
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
  });

  try {
    const res = await pool.query(`
      SELECT 
        table_name,
        column_name,
        data_type,
        character_maximum_length,
        is_nullable,
        column_default
      FROM information_schema.columns
      WHERE table_schema = 'public'
      ORDER BY table_name, ordinal_position;
    `);

    console.log('📊 Current Database Schema:');
    console.log('===========================');
    
    let currentTable = '';
    res.rows.forEach(row => {
      if (row.table_name !== currentTable) {
        currentTable = row.table_name;
        console.log(`\nTable: ${currentTable}`);
        console.log('---------------------------------');
      }
      
      const nullable = row.is_nullable === 'YES' ? 'NULL' : 'NOT NULL';
      const defaultValue = row.column_default ? `DEFAULT ${row.column_default}` : '';
      const maxLength = row.character_maximum_length 
        ? `(${row.character_maximum_length})` 
        : '';
        
      console.log(`  ${row.column_name.padEnd(20)} ${row.data_type}${maxLength} ${nullable} ${defaultValue}`);
    });
    
    console.log('\n✅ Schema displayed successfully');
  } catch (error) {
    console.error('❌ Failed to show schema:', error);
  } finally {
    await pool.end();
  }
}

showSchema();