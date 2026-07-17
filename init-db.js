import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  console.error('ERROR: DATABASE_URL environment variable is not defined.');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false
  }
});

async function initializeDatabase() {
  console.log('Connecting to Neon Database...');
  const client = await pool.connect();
  
  try {
    console.log('Connected successfully. Starting migrations...');

    // 1. Create Users Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(50) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        points INT DEFAULT 0,
        level INT DEFAULT 1,
        streak INT DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('✓ Users table created or verified.');

    // 2. Create Challenges Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS challenges (
        id SERIAL PRIMARY KEY,
        title VARCHAR(100) NOT NULL,
        category VARCHAR(50) NOT NULL,
        level VARCHAR(50) NOT NULL,
        points INT NOT NULL,
        "desc" TEXT NOT NULL,
        code TEXT NOT NULL,
        logs JSONB NOT NULL,
        guide TEXT NOT NULL,
        flag VARCHAR(100) NOT NULL,
        solution TEXT NOT NULL,
        created_by VARCHAR(50) DEFAULT 'system',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('✓ Challenges table created or verified.');

    // 3. Create Submissions Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS submissions (
        id SERIAL PRIMARY KEY,
        user_id INT REFERENCES users(id) ON DELETE CASCADE,
        challenge_id INT REFERENCES challenges(id) ON DELETE CASCADE,
        submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        is_correct BOOLEAN NOT NULL,
        UNIQUE(user_id, challenge_id)
      );
    `);
    console.log('✓ Submissions table created or verified.');

    // 4. Seed Default Challenges
    const defaultChallenges = [
      {
        title: 'Echo Chamber',
        category: 'XSS',
        level: 'Beginner',
        points: 120,
        desc: '반사형 입력이 페이지에 닿는 과정을 추적하세요.',
        code: `const search = new URLSearchParams(location.search);\nconst query = search.get('q') || '';\nresult.innerHTML = \`Results for: \${query}\`;\n// What crosses the rendering boundary?`,
        logs: JSON.stringify([
          'Sandbox initialized',
          'Policy: simulation-only environment',
          'Flow map updated: input → template → browser parser'
        ]),
        guide: '이 시나리오의 핵심은 "입력이 위험한가"가 아니라, 그 입력이 어떤 API를 통해 브라우저에 전달되는가입니다. innerHTML은 문자열을 HTML로 해석하므로 텍스트 표시에 적합하지 않은 렌더링 경계입니다. 대신 textContent를 사용하거나 인코딩을 적용하세요.',
        flag: 'flag{echo_reflection_found}',
        solution: '반사형 XSS(Reflected Cross-Site Scripting) 취약점입니다.\n\n[발생 원인]\nURL 파라미터 `q`에서 입력값을 받아 브라우저의 HTML을 직접 파싱하여 렌더링하는 `innerHTML` API에 값을 삽입하기 때문에 발생합니다. 공격자는 스크립트 실행이 가능한 `<img src=x onerror=alert(1)>` 등을 주입하여 피해자의 브라우저 내에서 악성 스크립트를 실행할 수 있습니다.\n\n[해결 방법]\n1. HTML을 파싱하지 않는 안전한 출력 메소드 `textContent` 또는 `innerText`를 사용하여 사용자 입력을 순수 텍스트로 처리합니다.\n   예: `result.textContent = "Results for: " + query;`\n2. HTML 요소를 렌더링해야 하는 부득이한 상황인 경우 DOMPurify와 같은 신뢰성 있는 HTML 살균(Sanitize) 라이브러리를 사용하여 스크립트 실행이 불가능하도록 정제합니다.'
      },
      {
        title: 'False Query',
        category: 'SQLi',
        level: 'Beginner',
        points: 160,
        desc: '로그인 쿼리의 신뢰 경계를 찾아보세요.',
        code: `const { username, password } = req.body;\n// 문자열 결합을 통한 취약한 SQL 생성\nconst query = \`SELECT * FROM users WHERE username = '\${username}' AND password = '\${password}'\`;\nconst result = await db.query(query);`,
        logs: JSON.stringify([
          'DB Pool initialized',
          'Query listener registered',
          'Database check: input sanitized?'
        ]),
        guide: '사용자가 입력한 값이 쿼리 문자열과 단순히 결합되면 데이터베이스에 직접 영향을 주는 명령어로 변환됩니다. 문자열을 연결하여 SQL을 직접 생성하지 않고, 매개변수화된 쿼리(Parameterized Query)를 사용하여 바인딩 처리해야 합니다.',
        flag: 'flag{sql_injection_bypass}',
        solution: 'SQL 인젝션(SQL Injection) 취약점입니다.\n\n[발생 원인]\n사용자가 제어할 수 있는 입력값 `username`과 `password`를 검증이나 바인딩 처리 없이 문자열 포맷팅(`\${username}`)을 통해 SQL 명령 구문에 직접 조립하기 때문에 발생합니다. 공격자가 `username` 필드에 `admin\' OR \'1\'=\'1`을 삽입하면 데이터베이스는 패스워드가 무엇이든 상관없이 항상 `True`를 반환하는 구문으로 해석하여 로그인 인증을 우회합니다.\n\n[해결 방법]\n1. 준비된 선언(Prepared Statement)과 매개변수화된 쿼리(Parameterized Queries)를 사용하여 사용자의 입력을 코드(Command)가 아닌 데이터(Data)로만 안전하게 처리하게 설계합니다.\n   예: `db.query("SELECT * FROM users WHERE username = $1 AND password = $2", [username, password]);`'
      },
      {
        title: 'Header Ghost',
        category: 'Web',
        level: 'Intermediate',
        points: 250,
        desc: '응답 헤더에 숨겨진 정책의 틈을 읽습니다.',
        code: `app.use((req, res, next) => {\n  // Origin 헤더를 동적으로 읽어 자격증명(Credentials)과 함께 응답\n  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');\n  res.setHeader('Access-Control-Allow-Credentials', 'true');\n  next();\n});`,
        logs: JSON.stringify([
          'Middleware chain mounted',
          'CORS preflight request received',
          'Parsing origin header...'
        ]),
        guide: 'CORS 정책에서 Access-Control-Allow-Credentials가 true일 때, Access-Control-Allow-Origin을 동적으로 요청의 Origin으로 고스란히 돌려주면 모든 사이트에서 사용자의 브라우저 세션(쿠키 등)을 탈취하여 API를 호출할 수 있게 됩니다.',
        flag: 'flag{cors_wildcard_credential}',
        solution: '느슨한 CORS 구성 및 자격 증명 노출 취약점(CORS Misconfiguration with Credentials)입니다.\n\n[발생 원인]\n웹 자격 증명(`Access-Control-Allow-Credentials: true`)을 요구하면서 모든 요청 도메인(`Origin` 헤더값)에 대해 예외 없이 공유 허용(`Access-Control-Allow-Origin`)을 반사해주어 발생합니다. 공격자는 본인의 웹사이트에 악성 스크립트를 삽입한 후, 피해자가 피해 사이트에 로그인된 상태에서 스크립트를 통해 API 요청을 보내고 이에 대한 결과 데이터를 가로챌 수 있습니다.\n\n[해결 방법]\n1. `Access-Control-Allow-Origin`에 들어오는 도메인을 사전에 신뢰성 있는 화이트리스트 도메인(예: `https://trusted.app`)으로 엄격히 필터링 및 대조하여 일치하는 경우에만 동적으로 구성합니다.\n2. 크로스 오리진 요청에 개인정보(인증 쿠키, 헤더 등) 전송이 필요하지 않은 경우 `Access-Control-Allow-Credentials` 값을 제거하거나 허용하지 않습니다.'
      },
      {
        title: 'Quiet Harbor',
        category: 'API',
        level: 'Intermediate',
        points: 310,
        desc: '권한 검증의 순서를 안전하게 모델링합니다.',
        code: `app.get('/api/users/:id/profile', async (req, res) => {\n  // 요청 파라미터 id를 검증 없이 데이터베이스 조회하여 반환\n  const userProfile = await db.getUserProfile(req.params.id);\n  res.json(userProfile);\n});`,
        logs: JSON.stringify([
          'API Gateway routing established',
          'Token context verified internally',
          'Loading requested resource...'
        ]),
        guide: '사용자가 로그인되어 세션이 입증되었더라도, 자신이 소유하지 않은 ID(req.params.id)의 자원을 요청할 때 이를 검증(소유권/권한 확인)하지 않으면 데이터가 누출됩니다(IDOR 취약점). 요청 데이터와 로그인한 사용자의 정보를 대조하십시오.',
        flag: 'flag{idor_access_bypass}',
        solution: '안전하지 않은 직접 객체 참조(IDOR - Insecure Direct Object Reference) 취약점입니다.\n\n[발생 원인]\n사용자로부터 입력된 ID 파라미터(`req.params.id`)와 현재 인증된 사용자(JWT 또는 세션 상의 사용자 ID)가 해당 정보를 열람할 실제 권한을 가졌는지에 대한 대조/검증 로직이 결여되어 발생합니다. 이를 통해 공격자는 ID값을 1씩 증가시키는 단순한 방식(Parameter Tampering)만으로 시스템 상의 전체 사용자 프로필을 열람할 수 있습니다.\n\n[해결 방법]\n1. 비즈니스 로직 단에서 반드시 인증된 사용자 세션 데이터와 자원의 소유 관계를 대조하는 서버 측 검증 필터를 도입합니다.\n   예: `if (req.user.id !== req.params.id) return res.status(403).json({ error: "Access denied" });`'
      }
    ];

    for (const ch of defaultChallenges) {
      // Check if challenge already exists
      const checkRes = await client.query('SELECT id FROM challenges WHERE title = $1', [ch.title]);
      if (checkRes.rows.length === 0) {
        await client.query(`
          INSERT INTO challenges (title, category, level, points, "desc", code, logs, guide, flag, solution)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        `, [ch.title, ch.category, ch.level, ch.points, ch.desc, ch.code, ch.logs, ch.guide, ch.flag, ch.solution]);
        console.log(`✓ Seeded challenge: ${ch.title}`);
      } else {
        console.log(`- Challenge already exists, skipping seed: ${ch.title}`);
      }
    }

    console.log('Database initialization completed successfully!');
  } catch (error) {
    console.error('Error during database initialization:', error);
    throw error;
  } finally {
    client.release();
  }
}

initializeDatabase()
  .then(() => {
    pool.end();
    process.exit(0);
  })
  .catch((err) => {
    pool.end();
    process.exit(1);
  });
