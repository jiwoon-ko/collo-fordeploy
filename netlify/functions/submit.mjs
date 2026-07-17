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
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  // Extract challengeId from path: /submit/123
  const pathParts = event.path.replace('/.netlify/functions/submit', '').split('/').filter(Boolean);
  const challengeId = parseInt(pathParts[0]);

  if (!challengeId || isNaN(challengeId)) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: '유효하지 않은 챌린지 ID입니다.' }) };
  }

  const authHeader = event.headers['authorization'] || event.headers['Authorization'] || '';
  const token = authHeader.split(' ')[1];
  if (!token) return { statusCode: 401, headers, body: JSON.stringify({ error: '인증 토큰이 누락되었습니다.' }) };

  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch {
    return { statusCode: 403, headers, body: JSON.stringify({ error: '유효하지 않은 토큰입니다.' }) };
  }

  const { flag } = JSON.parse(event.body || '{}');
  if (!flag) return { statusCode: 400, headers, body: JSON.stringify({ error: '플래그 값을 입력해주세요.' }) };

  const pool = getPool();
  try {
    const challengeRes = await pool.query('SELECT flag, points FROM challenges WHERE id = $1', [challengeId]);
    if (challengeRes.rows.length === 0) {
      return { statusCode: 404, headers, body: JSON.stringify({ error: '해당 챌린지를 찾을 수 없습니다.' }) };
    }

    const challenge = challengeRes.rows[0];
    const isCorrect = challenge.flag.trim().toLowerCase() === flag.trim().toLowerCase();

    if (isCorrect) {
      const subCheck = await pool.query(
        'SELECT id FROM submissions WHERE user_id = $1 AND challenge_id = $2 AND is_correct = true',
        [decoded.id, challengeId]
      );

      let awardedPoints = 0;
      if (subCheck.rows.length === 0) {
        await pool.query(
          `INSERT INTO submissions (user_id, challenge_id, is_correct) VALUES ($1, $2, true)
           ON CONFLICT (user_id, challenge_id) DO UPDATE SET is_correct = true`,
          [decoded.id, challengeId]
        );

        awardedPoints = challenge.points;
        const userUpdate = await pool.query(
          'UPDATE users SET points = points + $1 WHERE id = $2 RETURNING points',
          [awardedPoints, decoded.id]
        );

        const newLevel = Math.max(1, Math.floor(userUpdate.rows[0].points / 300) + 1);
        await pool.query('UPDATE users SET level = $1 WHERE id = $2', [newLevel, decoded.id]);
      }

      return {
        statusCode: 200, headers,
        body: JSON.stringify({
          correct: true,
          pointsAwarded: awardedPoints,
          message: awardedPoints > 0 ? `정답입니다! +${awardedPoints} SP를 획득했습니다.` : '이미 완료한 챌린지입니다.'
        })
      };
    } else {
      await pool.query(
        `INSERT INTO submissions (user_id, challenge_id, is_correct) VALUES ($1, $2, false)
         ON CONFLICT (user_id, challenge_id) DO NOTHING`,
        [decoded.id, challengeId]
      );
      return {
        statusCode: 200, headers,
        body: JSON.stringify({ correct: false, message: '플래그가 일치하지 않습니다. 다시 시도해 보세요.' })
      };
    }
  } catch (err) {
    console.error('Submit function error:', err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: '플래그 검증 중 서버 오류가 발생했습니다.' }) };
  } finally {
    await pool.end();
  }
};
