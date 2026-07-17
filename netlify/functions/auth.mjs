import pg from 'pg';
import bcrypt from 'bcryptjs';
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
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  const path = event.path.replace('/.netlify/functions/auth', '');
  const body = JSON.parse(event.body || '{}');
  const pool = getPool();

  try {
    // POST /register
    if (path === '/register' || path === '') {
      if (!body.username || !body.password) {
        return { statusCode: 400, headers, body: JSON.stringify({ error: '사용자 이름과 비밀번호를 입력해주세요.' }) };
      }

      const checkRes = await pool.query('SELECT id FROM users WHERE username = $1', [body.username]);
      if (checkRes.rows.length > 0) {
        return { statusCode: 400, headers, body: JSON.stringify({ error: '이미 존재하는 사용자 이름입니다.' }) };
      }

      const hashedPassword = await bcrypt.hash(body.password, 10);
      const insertRes = await pool.query(
        'INSERT INTO users (username, password, points, level, streak) VALUES ($1, $2, 0, 1, 1) RETURNING id, username',
        [body.username, hashedPassword]
      );

      const user = insertRes.rows[0];
      const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '7d' });
      return {
        statusCode: 201, headers,
        body: JSON.stringify({ token, user: { id: user.id, username: user.username, points: 0, level: 1, streak: 1 } })
      };
    }

    // POST /login
    if (path === '/login') {
      if (!body.username || !body.password) {
        return { statusCode: 400, headers, body: JSON.stringify({ error: '사용자 이름과 비밀번호를 입력해주세요.' }) };
      }

      const result = await pool.query('SELECT * FROM users WHERE username = $1', [body.username]);
      if (result.rows.length === 0) {
        return { statusCode: 400, headers, body: JSON.stringify({ error: '존재하지 않는 사용자이거나 비밀번호가 틀립니다.' }) };
      }

      const user = result.rows[0];
      const isMatch = await bcrypt.compare(body.password, user.password);
      if (!isMatch) {
        return { statusCode: 400, headers, body: JSON.stringify({ error: '존재하지 않는 사용자이거나 비밀번호가 틀립니다.' }) };
      }

      const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '7d' });
      return {
        statusCode: 200, headers,
        body: JSON.stringify({ token, user: { id: user.id, username: user.username, points: user.points, level: user.level, streak: user.streak } })
      };
    }

    return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
  } catch (err) {
    console.error('Auth function error:', err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: '서버 내부 오류가 발생했습니다.' }) };
  } finally {
    await pool.end();
  }
};
