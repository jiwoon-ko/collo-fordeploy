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

  const { category, level, apiKey, provider } = JSON.parse(event.body || '{}');
  if (!apiKey) return { statusCode: 400, headers, body: JSON.stringify({ error: 'AI API Key가 설정되지 않았습니다.' }) };

  const points = level === 'Beginner' ? 120 : level === 'Intermediate' ? 250 : 450;

  const systemPrompt = `당신은 웹 해킹 교육용 보안 문제를 만드는 출제자입니다.
카테고리: ${category}, 난이도: ${level} 에 해당하는 새로운 보안 챌린지를 생성해 주세요.
출력은 정확히 아래 스키마를 따르는 하나의 JSON 객체로 반환하고, 다른 텍스트는 절대 포함하지 마십시오.

{
  "title": "챌린지 이름 (영어, 예: Session Mirage)",
  "desc": "취약점 핵심을 관찰하고 안전한 수정을 하도록 유도하는 미션 설명 (한글)",
  "code": "취약점이 포함된 코드 조각 (React/TypeScript 또는 Node.js/Express)",
  "logs": ["시뮬레이션 로그 1", "시뮬레이션 로그 2", "시뮬레이션 로그 3"],
  "guide": "취약점의 구조, 이론, 소스-싱크 개념과 안전한 방어 코드를 제시하는 이론 가이드 (한글)",
  "flag": "flag{영문_소문자_및_언더바}",
  "solution": "관리자용 상세 해답지. 취약점 설명, 공격 페이로드 예시, 패치된 안전한 방어 코드 포함 (한글)"
}`;

  try {
    let resultJsonText = '';

    if (provider === 'gemini') {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: systemPrompt }] }],
            generationConfig: { responseMimeType: 'application/json' }
          })
        }
      );
      const data = await response.json();
      if (data.error) throw new Error(data.error.message);
      resultJsonText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } else {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: 'You only output JSON matching the requested schema.' },
            { role: 'user', content: systemPrompt }
          ],
          max_tokens: 1500
        })
      });
      const data = await response.json();
      if (data.error) throw new Error(data.error.message);
      resultJsonText = data.choices?.[0]?.message?.content || '';
    }

    const challengeData = JSON.parse(resultJsonText);
    const pool = getPool();
    try {
      const insertRes = await pool.query(
        `INSERT INTO challenges (title, category, level, points, "desc", code, logs, guide, flag, solution, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'AI')
         RETURNING id, title, category, level, points, "desc", code, logs, guide, solution, flag, created_by`,
        [
          challengeData.title, category, level, points,
          challengeData.desc, challengeData.code,
          JSON.stringify(challengeData.logs || []),
          challengeData.guide, challengeData.flag, challengeData.solution
        ]
      );
      return { statusCode: 201, headers, body: JSON.stringify(insertRes.rows[0]) };
    } finally {
      await pool.end();
    }
  } catch (err) {
    console.error('Generate challenge error:', err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: `AI 문제 생성 중 오류: ${err.message}` }) };
  }
};
