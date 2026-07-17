import pg from 'pg';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;
const JWT_SECRET = process.env.JWT_SECRET || 'sentinel_arena_secret_key';

const getPool = () => new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 1,
});

export const handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };

  const pool = getPool();
  try {
    const challengesRes = await pool.query(
      'SELECT id, title, category, level, points, "desc", code, logs, guide, solution, flag, created_by FROM challenges ORDER BY id ASC'
    );

    // Parse logs JSONB field
    const challenges = challengesRes.rows.map(c => ({
      ...c,
      logs: typeof c.logs === 'string' ? JSON.parse(c.logs) : (Array.isArray(c.logs) ? c.logs : [])
    }));

    // Try to get completed challenges if token is provided
    let completed = [];
    const authHeader = event.headers['authorization'] || event.headers['Authorization'] || '';
    const token = authHeader.split(' ')[1];
    if (token) {
      try {
        const decoded = jwt.verify(token, JWT_SECRET);
        const completedRes = await pool.query(
          'SELECT challenge_id FROM submissions WHERE user_id = $1 AND is_correct = true',
          [decoded.id]
        );
        completed = completedRes.rows.map(r => r.challenge_id);
      } catch {
        // Token invalid - proceed without completed data
      }
    }

    return {
      statusCode: 200, headers,
      body: JSON.stringify({ challenges, completed })
    };
  } catch (err) {
    console.error('Challenges function error:', err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: '챌린지 정보를 가져오지 못했습니다.' }) };
  } finally {
    await pool.end();
  }
};
