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

  const authHeader = event.headers['authorization'] || event.headers['Authorization'] || '';
  const token = authHeader.split(' ')[1];

  if (!token) return { statusCode: 401, headers, body: JSON.stringify({ error: '인증 토큰이 누락되었습니다.' }) };

  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch {
    return { statusCode: 403, headers, body: JSON.stringify({ error: '유효하지 않은 토큰입니다.' }) };
  }

  const pool = getPool();
  try {
    const userRes = await pool.query(
      'SELECT id, username, points, level, streak FROM users WHERE id = $1',
      [decoded.id]
    );
    if (userRes.rows.length === 0) {
      return { statusCode: 404, headers, body: JSON.stringify({ error: '사용자를 찾을 수 없습니다.' }) };
    }

    const completedRes = await pool.query(
      'SELECT challenge_id FROM submissions WHERE user_id = $1 AND is_correct = true',
      [decoded.id]
    );
    const completed = completedRes.rows.map(r => r.challenge_id);

    return {
      statusCode: 200, headers,
      body: JSON.stringify({ user: userRes.rows[0], completed })
    };
  } catch (err) {
    console.error('Me function error:', err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: '서버 내부 오류가 발생했습니다.' }) };
  } finally {
    await pool.end();
  }
};
