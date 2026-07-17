import express from 'express';
import pg from 'pg';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;
const app = express();
const PORT = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'sentinel_arena_secret_key';

app.use(cors());
app.use(express.json());

// Initialize PG Pool
let pool = null;
if (process.env.DATABASE_URL) {
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
      rejectUnauthorized: false
    }
  });
  
  // Test DB connection
  pool.connect((err, client, release) => {
    if (err) {
      console.error('⚠️ Neon DB connection warning. Make sure your DATABASE_URL in .env is correct:', err.message);
    } else {
      console.log('⚡ Connected to Neon PostgreSQL DB successfully.');
      release();
    }
  });
} else {
  console.warn('⚠️ WARNING: DATABASE_URL is not set. Database features will be unavailable until you add it.');
}

// Authentication Middleware
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (!token) return res.status(401).json({ error: '인증 토큰이 누락되었습니다.' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: '유효하지 않은 토큰입니다.' });
    req.user = user;
    next();
  });
};

// --- AUTHENTICATION ENDPOINTS ---

// Register
app.post('/api/auth/register', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: '사용자 이름과 비밀번호를 입력해주세요.' });
  }

  if (!pool) {
    return res.status(500).json({ error: '데이터베이스 연결이 설정되지 않았습니다. .env 파일을 확인해 주세요.' });
  }

  try {
    // Check if user exists
    const userCheck = await pool.query('SELECT id FROM users WHERE username = $1', [username]);
    if (userCheck.rows.length > 0) {
      return res.status(400).json({ error: '이미 존재하는 사용자 이름입니다.' });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);
    
    // Insert user
    const insertRes = await pool.query(
      'INSERT INTO users (username, password, points, level, streak) VALUES ($1, $2, 0, 1, 1) RETURNING id, username',
      [username, hashedPassword]
    );

    const user = insertRes.rows[0];
    const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '7d' });
    
    res.status(201).json({ token, user: { id: user.id, username: user.username, points: 0, level: 1, streak: 1 } });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: '회원가입 처리 중 내부 서버 오류가 발생했습니다.' });
  }
});

// Login
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: '사용자 이름과 비밀번호를 입력해주세요.' });
  }

  if (!pool) {
    return res.status(500).json({ error: '데이터베이스 연결이 설정되지 않았습니다. .env 파일을 확인해 주세요.' });
  }

  try {
    const result = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
    if (result.rows.length === 0) {
      return res.status(400).json({ error: '존재하지 않는 사용자 이름이거나 비밀번호가 틀립니다.' });
    }

    const user = result.rows[0];
    const isPasswordMatch = await bcrypt.compare(password, user.password);
    
    if (!isPasswordMatch) {
      return res.status(400).json({ error: '존재하지 않는 사용자 이름이거나 비밀번호가 틀립니다.' });
    }

    const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '7d' });
    
    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        points: user.points,
        level: user.level,
        streak: user.streak
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: '로그인 처리 중 내부 서버 오류가 발생했습니다.' });
  }
});

// Get Profile Info
app.get('/api/auth/me', authenticateToken, async (req, res) => {
  if (!pool) return res.status(500).json({ error: '데이터베이스를 사용할 수 없습니다.' });

  try {
    const userRes = await pool.query('SELECT id, username, points, level, streak FROM users WHERE id = $1', [req.user.id]);
    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
    }
    
    // Get list of completed challenges
    const completedRes = await pool.query(
      'SELECT challenge_id FROM submissions WHERE user_id = $1 AND is_correct = true',
      [req.user.id]
    );

    const completed = completedRes.rows.map(row => row.challenge_id);
    
    res.json({
      user: userRes.rows[0],
      completed
    });
  } catch (error) {
    console.error('Profile fetch error:', error);
    res.status(500).json({ error: '프로필 정보 로드 중 오류가 발생했습니다.' });
  }
});


// --- CHALLENGES ENDPOINTS ---

// List challenges
app.get('/api/challenges', async (req, res) => {
  if (!pool) {
    return res.status(500).json({ error: '데이터베이스 연결이 필요합니다.' });
  }

  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    
    // Get all challenges
    const challengesRes = await pool.query('SELECT id, title, category, level, points, "desc", code, logs, guide, solution, created_by FROM challenges ORDER BY id ASC');
    
    let completed = [];
    if (token) {
      try {
        const decoded = jwt.verify(token, JWT_SECRET);
        const completedRes = await pool.query(
          'SELECT challenge_id FROM submissions WHERE user_id = $1 AND is_correct = true',
          [decoded.id]
        );
        completed = completedRes.rows.map(row => row.challenge_id);
      } catch (err) {
        // Token verification failed, continue as guest
      }
    }

    res.json({
      challenges: challengesRes.rows,
      completed
    });
  } catch (error) {
    console.error('Fetch challenges error:', error);
    res.status(500).json({ error: '챌린지 정보를 가져오는 데 실패했습니다.' });
  }
});

// Submit Flag
app.post('/api/challenges/:id/submit', authenticateToken, async (req, res) => {
  const challengeId = parseInt(req.params.id);
  const { flag } = req.body;

  if (!flag) return res.status(400).json({ error: '플래그 값을 입력해주세요.' });
  if (!pool) return res.status(500).json({ error: '데이터베이스 연결이 필요합니다.' });

  try {
    // 1. Get correct flag
    const challengeRes = await pool.query('SELECT flag, points FROM challenges WHERE id = $1', [challengeId]);
    if (challengeRes.rows.length === 0) {
      return res.status(404).json({ error: '해당 챌린지를 찾을 수 없습니다.' });
    }
    
    const challenge = challengeRes.rows[0];
    const isCorrect = challenge.flag.trim().toLowerCase() === flag.trim().toLowerCase();

    if (isCorrect) {
      // 2. Check if already solved
      const subCheck = await pool.query(
        'SELECT id FROM submissions WHERE user_id = $1 AND challenge_id = $2 AND is_correct = true',
        [req.user.id, challengeId]
      );

      let awardedPoints = 0;
      if (subCheck.rows.length === 0) {
        // Record submission
        await pool.query(
          `INSERT INTO submissions (user_id, challenge_id, is_correct)
           VALUES ($1, $2, true)
           ON CONFLICT (user_id, challenge_id) DO UPDATE SET is_correct = true`,
          [req.user.id, challengeId]
        );

        // Award points
        awardedPoints = challenge.points;
        const userUpdate = await pool.query(
          'UPDATE users SET points = points + $1 WHERE id = $2 RETURNING points',
          [awardedPoints, req.user.id]
        );

        // Calculate and update level (1 level per 300 points)
        const currentPoints = userUpdate.rows[0].points;
        const newLevel = Math.max(1, Math.floor(currentPoints / 300) + 1);
        await pool.query('UPDATE users SET level = $1 WHERE id = $2', [newLevel, req.user.id]);
      }

      return res.json({
        correct: true,
        pointsAwarded: awardedPoints,
        message: awardedPoints > 0 ? `정답입니다! +${awardedPoints} SP를 획득했습니다.` : '이미 완료한 챌린지입니다.'
      });
    } else {
      // Record incorrect submission
      await pool.query(
        `INSERT INTO submissions (user_id, challenge_id, is_correct)
         VALUES ($1, $2, false)
         ON CONFLICT (user_id, challenge_id) DO NOTHING`,
        [req.user.id, challengeId]
      );
      
      return res.json({
        correct: false,
        message: '플래그가 일치하지 않습니다. 다시 시도해 보세요.'
      });
    }
  } catch (error) {
    console.error('Submission verification error:', error);
    res.status(500).json({ error: '플래그 검증 중 서버 오류가 발생했습니다.' });
  }
});


// --- RANKINGS ENDPOINT ---

app.get('/api/rankings', async (req, res) => {
  if (!pool) return res.status(500).json({ error: '데이터베이스 연결이 필요합니다.' });

  try {
    // Select users ordered by points desc, including some mock data if empty
    const usersRes = await pool.query('SELECT id, username, points, level FROM users ORDER BY points DESC LIMIT 50');
    
    // Base ranks table
    let ranks = usersRes.rows.map((row, idx) => ({
      username: row.username,
      points: row.points,
      level: row.level,
      isMe: false, // will be identified by client
      rank: idx + 1
    }));

    // If there are less than 3 users, seed static mock users for visuals (only returned, not saved)
    const mockUsers = [
      { username: 'Mina Park', points: 2480, level: 9, rank: 1, isMe: false },
      { username: 'Alex Chen', points: 2210, level: 8, rank: 2, isMe: false },
      { username: 'Sora Lee', points: 1960, level: 7, rank: 3, isMe: false }
    ];

    // Merge and re-sort
    const combined = [...ranks];
    mockUsers.forEach(mu => {
      if (!combined.some(u => u.username.toLowerCase() === mu.username.toLowerCase())) {
        combined.push(mu);
      }
    });

    combined.sort((a, b) => b.points - a.points);
    combined.forEach((u, i) => u.rank = i + 1);

    res.json(combined);
  } catch (error) {
    console.error('Rankings load error:', error);
    res.status(500).json({ error: '랭킹 데이터를 로드하지 못했습니다.' });
  }
});


// --- AI ENDPOINTS (PROXY TO APIS) ---

// AI Coach Helper API
app.post('/api/ai/coach', async (req, res) => {
  const { challengeTitle, category, code, desc, messages, apiKey, provider } = req.body;

  if (!apiKey) return res.status(400).json({ error: 'AI API Key가 설정되지 않았습니다. API 키를 입력해주세요.' });

  const historyPrompt = messages.map(m => `${m.role === 'you' ? 'User' : 'Coach'}: ${m.text}`).join('\n');
  const systemInstructions = `당신은 Sentinel Arena 교육 사이트의 친절한 "AI 보안 코치"입니다.
사용자는 웹 보안 취약점을 실습하고 있습니다. 
주어진 챌린지 정보:
- 제목: ${challengeTitle}
- 카테고리: ${category}
- 코드: \n\`\`\`\n${code}\n\`\`\`
- 미션 설명: ${desc}

**가장 중요한 규칙**: 
1. 사용자가 해결을 할 수 있도록 유도해야 하지만, 절대로 정답 플래그(Flag)나 최종 공격 페이로드 전체를 직접 가르쳐주거나 스포일러해서는 안 됩니다.
2. 힌트 기반으로 질문에 점진적으로 답해주고, 데이터의 입력(Source)과 렌더링/처리가 발생하는 곳(Sink) 사이의 안전하지 않은 경계를 발견하게끔 격려해 주세요.
3. 한국어(Korean)로 부드럽고 전문적인 톤으로 이야기하세요. 짧고 명확하게 설명하세요.`;

  try {
    if (provider === 'gemini') {
      // Call Google Gemini API
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [{ text: `${systemInstructions}\n\n대화 내역:\n${historyPrompt}\n\n코치의 다음 한마디:` }]
              }
            ]
          })
        }
      );

      const data = await response.json();
      if (data.error) {
        throw new Error(data.error.message || 'Gemini API Error');
      }

      const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '답변을 생성하지 못했습니다.';
      return res.json({ text });
    } else {
      // Default to OpenAI
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            { role: 'system', content: systemInstructions },
            { role: 'user', content: `대화 내역:\n${historyPrompt}\n\n코치의 다음 한마디:` }
          ],
          max_tokens: 400
        })
      });

      const data = await response.json();
      if (data.error) {
        throw new Error(data.error.message || 'OpenAI API Error');
      }

      const text = data.choices?.[0]?.message?.content || '답변을 생성하지 못했습니다.';
      return res.json({ text });
    }
  } catch (error) {
    console.error('AI Coach connection error:', error);
    res.status(500).json({ error: `AI 코치 호출에 실패했습니다: ${error.message}` });
  }
});

// AI Challenge Generator API
app.post('/api/ai/generate-challenge', async (req, res) => {
  const { category, level, apiKey, provider } = req.body;

  if (!apiKey) return res.status(400).json({ error: 'AI API Key가 설정되지 않았습니다. Control room에서 API 키를 설정해주세요.' });
  if (!pool) return res.status(500).json({ error: '데이터베이스 연결이 필요합니다.' });

  const points = level === 'Beginner' ? 120 : level === 'Intermediate' ? 250 : 450;
  
  const systemPrompt = `당신은 웹 해킹 교육용 보안 문제를 만드는 출제자입니다.
카테고리: ${category}, 난이도: ${level} 에 해당하는 새로운 보안 챌린지를 생성해 주세요.
출력은 정확히 아래 스키마를 따르는 하나의 JSON 객체로 반환하고, 다른 텍스트는 절대 포함하지 마십시오.

\`\`\`json
{
  "title": "챌린지 이름 (영어, 예: Session Mirage)",
  "desc": "취약점 핵심을 관찰하고 안전한 수정을 하도록 유도하는 미션 설명 (한글)",
  "code": "취약점이 포함된 코드 조각 (React/TypeScript 또는 Node.js/Express, 한 줄당 줄바꿈 삽입)",
  "logs": [
    "시뮬레이션 로그 1",
    "시뮬레이션 로그 2",
    "시뮬레이션 로그 3"
  ],
  "guide": "취약점의 구조, 이론, 소스-싱크 개념과 안전한 방어 코드를 제시하는 이론 가이드 (한글)",
  "flag": "flag{영문_소문자_및_언더바_구조로_형성된_정답_플래그}",
  "solution": "관리자용 상세 해답지. 취약점의 설명, 공격 페이로드 예시(재현 방법), 패치된 안전한 방어 코드 예시를 포함할 것 (한글)"
}
\`\`\`

**요구사항**:
1. 코드에는 실존하는 특정 취약점(예: XSS의 innerHTML 또는 eval, SQLi의 문자열 결합 쿼리, API의 IDOR 또는 권한 우회 등)이 정밀하게 설계되어 드러나 있어야 합니다.
2. \`flag\` 필드는 임의로 재미있게 작명해 주세요 (예: flag{xss_stored_alert_success}).
3. \`solution\` 필드는 서비스 관리자가 직접 정답인지 테스트하고 원리를 이해하는 데 사용하는 상세 가이드입니다.`;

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
            generationConfig: { responseMimeType: "application/json" }
          })
        }
      );

      const data = await response.json();
      if (data.error) {
        throw new Error(data.error.message || 'Gemini API Error');
      }

      resultJsonText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } else {
      // Default to OpenAI
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          response_format: { type: "json_object" },
          messages: [
            { role: 'system', content: 'You only output JSON matching the requested schema.' },
            { role: 'user', content: systemPrompt }
          ],
          max_tokens: 1500
        })
      });

      const data = await response.json();
      if (data.error) {
        throw new Error(data.error.message || 'OpenAI API Error');
      }

      resultJsonText = data.choices?.[0]?.message?.content || '';
    }

    // Parse JSON
    const challengeData = JSON.parse(resultJsonText);
    
    // Insert into DB
    const insertRes = await pool.query(
      `INSERT INTO challenges (title, category, level, points, "desc", code, logs, guide, flag, solution, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'AI')
       RETURNING id, title, category, level, points, "desc", code, logs, guide, solution, created_by`,
      [
        challengeData.title,
        category,
        level,
        points,
        challengeData.desc,
        challengeData.code,
        JSON.stringify(challengeData.logs || []),
        challengeData.guide,
        challengeData.flag,
        challengeData.solution,
      ]
    );

    const newChallenge = insertRes.rows[0];
    res.status(201).json(newChallenge);
  } catch (error) {
    console.error('Challenge generation error:', error);
    res.status(500).json({ error: `AI 문제 생성 중 오류가 발생했습니다: ${error.message}` });
  }
});

// Start express server
app.listen(PORT, () => {
  console.log(`🚀 Sentinel Arena backend server running on http://localhost:${PORT}`);
});
