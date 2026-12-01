const { Pool } = require("pg");
const ssl = process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : false;
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl, max: 10, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000 });
pool.on("error", err => console.error("Unexpected PostgreSQL pool error:", err.message));
module.exports = { pool, query: (text, params) => pool.query(text, params) };
