import { useMemo, useState, useEffect } from 'react'
import './custom.css'

type View = 'home' | 'challenges' | 'arena' | 'rankings' | 'learn' | 'admin' | 'auth'
type Challenge = {
  id: number
  title: string
  category: string
  level: string
  points: number
  desc: string
  code: string
  logs: string[]
  guide: string
  flag: string
  solution: string
  created_by?: string
}

const fallbackChallenges: Challenge[] = [
  { 
    id: 1, 
    title: 'Echo Chamber', 
    category: 'XSS', 
    level: 'Beginner', 
    points: 120, 
    desc: '반사형 입력이 페이지에 닿는 과정을 추적하세요.', 
    code: `const search = new URLSearchParams(location.search);\nconst query = search.get('q') || '';\nresult.innerHTML = \`Results for: \${query}\`;\n// What crosses the rendering boundary?`,
    logs: ['Sandbox initialized', 'Policy: simulation-only environment', 'Flow map updated: input → template → browser parser'],
    guide: '이 시나리오의 핵심은 "입력이 위험한가"가 아니라, 그 입력이 어떤 API를 통해 브라우저에 전달되는가입니다. innerHTML은 문자열을 HTML로 해석하므로 텍스트 표시에 적합하지 않은 렌더링 경계입니다. 대신 textContent를 사용하세요.',
    flag: 'flag{echo_reflection_found}',
    solution: '반사형 XSS 취약점입니다. 사용자 입력이 검증 없이 innerHTML을 통해 직접 렌더링되고 있습니다. textContent나 안전하게 인코딩 처리된 방식을 사용하면 방어가 가능합니다.'
  },
  { 
    id: 2, 
    title: 'False Query', 
    category: 'SQLi', 
    level: 'Beginner', 
    points: 160, 
    desc: '로그인 쿼리의 신뢰 경계를 찾아보세요.', 
    code: `const { username, password } = req.body;\nconst query = \`SELECT * FROM users WHERE username = '\${username}' AND password = '\${password}'\`;\nconst result = await db.query(query);`,
    logs: ['DB Pool initialized', 'Query listener registered', 'Database check: input sanitized?'],
    guide: '사용자가 입력한 값이 쿼리 문자열과 결합되어 데이터베이스의 명령으로 변환되는 취약점입니다. 매개변수화된 쿼리(Parameterized Query)를 사용하여 방어하세요.',
    flag: 'flag{sql_injection_bypass}',
    solution: 'SQL 인젝션 취약점입니다. 입력값을 SQL 쿼리 문자열에 결합하기 때문에 발생합니다. 매개변수화 쿼리(Prepared Statement)를 활용해 바인딩하면 방어 가능합니다.'
  },
  { 
    id: 3, 
    title: 'Header Ghost', 
    category: 'Web', 
    level: 'Intermediate', 
    points: 250, 
    desc: '응답 헤더에 숨겨진 정책의 틈을 읽습니다.', 
    code: `app.use((req, res, next) => {\n  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');\n  res.setHeader('Access-Control-Allow-Credentials', 'true');\n  next();\n});`,
    logs: ['Middleware chain mounted', 'CORS preflight request received', 'Parsing origin header...'],
    guide: 'Access-Control-Allow-Credentials가 true일 때, Origin을 동적으로 반사하면 모든 사이트에서 세션을 탈취하여 API 호출을 허용하게 됩니다. 신뢰 도메인 리스트를 설계하세요.',
    flag: 'flag{cors_wildcard_credential}',
    solution: '느슨한 CORS 구성 취약점입니다. Credentials 허용 시 Origin 헤더를 무조건적으로 반사하지 않고, 화이트리스트 기반 대조 필터를 작성하여 일치하는 신뢰 도메인만 승인해야 합니다.'
  },
  { 
    id: 4, 
    title: 'Quiet Harbor', 
    category: 'API', 
    level: 'Intermediate', 
    points: 310, 
    desc: '권한 검증의 순서를 안전하게 모델링합니다.', 
    code: `app.get('/api/users/:id/profile', async (req, res) => {\n  const userProfile = await db.getUserProfile(req.params.id);\n  res.json(userProfile);\n});`,
    logs: ['API Gateway routing established', 'Token context verified internally', 'Loading requested resource...'],
    guide: '로그인 세션이 있더라도 요청받은 사용자 ID(:id)와 세션 상 소유권이 일치하는지 대조하지 않으면 다른 사용자의 데이터가 누출됩니다(IDOR). 권한 검증 단계를 강화하세요.',
    flag: 'flag{idor_access_bypass}',
    solution: '안전하지 않은 직접 객체 참조(IDOR) 취약점입니다. 세션 토큰에서 파싱된 사용자 ID와 URL 매개변수의 ID가 동일한지 서버 측에서 검증하는 조건문을 추가해야 합니다.'
  },
]

const Icon = ({ name, size = 18 }: { name: string; size?: number }) => {
  const paths: Record<string, string> = {
    home: 'M3 10.7 12 3l9 7.7v9.8a.5.5 0 0 1-.5.5H15v-6H9v6H3.5a.5.5 0 0 1-.5-.5v-9.3Z',
    grid: 'M4 4h6v6H4V4Zm10 0h6v6h-6V4ZM4 14h6v6H4v-6Zm10 0h6v6h-6v-6Z',
    trophy: 'M8 4h8v3h3v2a4 4 0 0 1-3 3.87A5 5 0 0 1 13 16.7V19h3v2H8v-2h3v-2.3a5 5 0 0 1-3-3.83A4 4 0 0 1 5 9V7h3V4Z',
    book: 'M5 4.5A2.5 2.5 0 0 1 7.5 2H20v18H7.5A2.5 2.5 0 0 0 5 22V4.5Zm2.5-.5A.5.5 0 0 0 7 4.5v13.1c.16-.04.33-.07.5-.09H18V4H7.5Z',
    shield: 'M12 2 20 5v6c0 5-3.45 9.74-8 11-4.55-1.26-8-6-8-11V5l8-3Zm0 3.13L7 7v4c0 3.7 2.4 7.12 5 8.35 2.6-1.23 5-4.65 5-8.35V7l-5-1.87Z',
    plus: 'M12 5v14M5 12h14',
    arrow: 'M5 12h13m-5-5 5 5-5 5',
    check: 'm5 12 4.2 4L19 6.5',
    bolt: 'm13 2-9 12h7l-1 8 10-13h-7l0-7Z',
    terminal: 'm5 7 4 4-4 4m6 1h7',
    lock: 'M6 10V7a6 6 0 0 1 12 0v3m-13 0h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z',
    spark: 'm12 2 1.7 6.3L20 10l-6.3 1.7L12 18l-1.7-6.3L4 10l6.3-1.7L12 2Z',
    logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name] || paths.spark} /></svg>
}

function App() {
  const [view, setView] = useState<View>('home')
  const [challenges, setChallenges] = useState<Challenge[]>(fallbackChallenges)
  const [selected, setSelected] = useState<Challenge>(fallbackChallenges[0])
  const [completed, setCompleted] = useState<number[]>([])
  
  // Authentication state
  const [user, setUser] = useState<{ id: number; username: string; points: number; level: number; streak: number } | null>(null)
  const [token, setToken] = useState<string>(localStorage.getItem('token') || '')
  
  const [toast, setToast] = useState('')
  const notify = (message: string) => { setToast(message); window.setTimeout(() => setToast(''), 3000) }

  // Load user profile & challenges on mount or token change
  const fetchProfile = async (currentToken: string) => {
    if (!currentToken) {
      setUser(null);
      setCompleted([]);
      return;
    }
    try {
      const res = await fetch('/api/auth/me', {
        headers: { 'Authorization': `Bearer ${currentToken}` }
      });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user);
        setCompleted(data.completed || []);
      } else {
        // Clear expired token
        localStorage.removeItem('token');
        setToken('');
        setUser(null);
      }
    } catch (err) {
      console.warn('Backend server is down or database is initializing. Running in fallback mode.', err);
    }
  }

  const fetchChallenges = async (currentToken: string) => {
    try {
      const headers: Record<string, string> = {};
      if (currentToken) headers['Authorization'] = `Bearer ${currentToken}`;
      
      const res = await fetch('/api/challenges', { headers });
      if (res.ok) {
        const data = await res.json();
        
        // Parse logs if it comes as DB JSON
        const parsed = data.challenges.map((c: any) => ({
          ...c,
          logs: typeof c.logs === 'string' ? JSON.parse(c.logs) : (Array.isArray(c.logs) ? c.logs : [])
        }));
        setChallenges(parsed);
        if (parsed.length > 0) {
          // Keep selection synchronized with current ID
          const currentSelected = parsed.find((c: Challenge) => c.id === selected.id) || parsed[0];
          setSelected(currentSelected);
        }
        if (data.completed) {
          setCompleted(data.completed);
        }
      }
    } catch (err) {
      console.log('Using static challenges list (fallback mode).');
    }
  }

  useEffect(() => {
    fetchProfile(token);
    fetchChallenges(token);
  }, [token])

  const handleLogout = () => {
    localStorage.removeItem('token');
    setToken('');
    setUser(null);
    setCompleted([]);
    setView('home');
    notify('성공적으로 로그아웃되었습니다.');
  }

  const openChallenge = (challenge: Challenge) => {
    setSelected(challenge);
    setView('arena');
  }

  const nav = [
    { id: 'home', label: 'Overview', icon: 'home' },
    { id: 'challenges', label: 'Challenges', icon: 'grid' },
    { id: 'rankings', label: 'Rankings', icon: 'trophy' },
    { id: 'learn', label: 'Learning', icon: 'book' },
    { id: 'admin', label: 'Control room', icon: 'shield' }
  ] as { id: View; label: string; icon: string }[]

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => setView('home')}>
          <span className="brand-mark"><span /></span>
          <span>SENTINEL<em>ARENA</em></span>
        </button>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {nav.map(item => (
            <button 
              key={item.id} 
              className={'nav-item ' + (view === item.id ? 'active' : '')} 
              onClick={() => setView(item.id)}
            >
              <Icon name={item.icon}/>
              <span>{item.label}</span>
              {item.id === 'challenges' && <b>{challenges.length}</b>}
            </button>
          ))}
        </nav>
        
        <div className="sidebar-bottom">
          <div className="streak-card">
            <span className="streak-icon">✦</span>
            <div>
              <strong>{user ? `${user.streak} day streak` : 'Streak Guard'}</strong>
              <small>{user ? 'Keep your signal strong.' : 'Sign in to save streak'}</small>
            </div>
          </div>
          
          {user ? (
            <div className="profile" style={{ display: 'flex', alignItems: 'center' }}>
              <span className="avatar">{user.username[0].toUpperCase()}</span>
              <span>
                <strong>{user.username}</strong>
                <small>Operator · Lv. {user.level}</small>
              </span>
              <button className="logout-btn" onClick={handleLogout} title="Log Out">
                <Icon name="logout" size={16}/>
              </button>
            </div>
          ) : (
            <button className="nav-item guest-mode" onClick={() => setView('auth')}>
              <Icon name="lock" size={14}/>
              <span>Sign In / Sign Up</span>
            </button>
          )}
        </div>
      </aside>
      
      <main className="main">
        <header className="topbar">
          <div className="crumb">
            <span>Workspace</span>
            <span>/</span>
            <strong>{view === 'home' ? 'Overview' : view === 'arena' ? selected.title : nav.find(n => n.id === view)?.label || view.toUpperCase()}</strong>
          </div>
          <div className="top-actions">
            {user && (
              <span style={{ fontSize: '11px', color: '#7669e8', fontWeight: 'bold', marginRight: '15px', fontFamily: 'DM Mono' }}>
                {user.points} SP
              </span>
            )}
            <button className="ghost-btn" onClick={() => notify('연결된 데이터베이스: Neon Serverless Postgres')}>◔</button>
            <button className="help" onClick={() => setView('learn')}>?</button>
          </div>
        </header>
        
        {view === 'home' && <Home setView={setView} openChallenge={openChallenge} completed={completed} challenges={challenges} user={user}/>} 
        {view === 'challenges' && <Challenges challenges={challenges} openChallenge={openChallenge} completed={completed}/>} 
        {view === 'arena' && <Arena challenge={selected} completed={completed} setCompleted={setCompleted} notify={notify} token={token} user={user} fetchProfile={() => fetchProfile(token)}/>} 
        {view === 'rankings' && <Rankings user={user}/>} 
        {view === 'learn' && <Learning openChallenge={openChallenge} challenges={challenges}/>} 
        {view === 'admin' && <Admin notify={notify} token={token} user={user} challenges={challenges} refreshChallenges={() => fetchChallenges(token)}/>}
        {view === 'auth' && <Auth notify={notify} setToken={setToken} setView={setView}/>}
      </main>
      
      {toast && <div className="toast"><Icon name="check" size={16}/>{toast}</div>}
    </div>
  )
}

function Home({ 
  setView, 
  openChallenge, 
  completed, 
  challenges,
  user
}: { 
  setView: (v: View) => void; 
  openChallenge: (c: Challenge) => void; 
  completed: number[];
  challenges: Challenge[];
  user: any
}) {
  const progress = challenges.length > 0 ? Math.round((completed.length / challenges.length) * 100) : 0
  const nextLevelPoints = user ? (Math.floor(user.points / 300) + 1) * 300 : 300;

  return (
    <div className="page home-page">
      <section className="welcome">
        <div>
          <span className="eyebrow"><i /> SECURITY TRAINING PLATFORM</span>
          <h1>Train your instinct.<br/><span>Build your defense.</span></h1>
          <p>안전한 시뮬레이션 안에서 공격의 흐름을 이해하고,<br/>더 견고한 서비스를 설계하세요.</p>
          <div className="hero-actions">
            <button className="primary" onClick={() => setView('challenges')}>
              챌린지 둘러보기 <Icon name="arrow" size={16}/>
            </button>
            <button className="text-btn" onClick={() => setView('learn')}>학습 경로 보기</button>
          </div>
        </div>
        <div className="signal-visual" aria-label="Security signal visual">
          <div className="orb o1"/><div className="orb o2"/><div className="scan-line"/>
          <div className="hex h1">⌘</div><div className="hex h2">◈</div>
          <div className="signal-core"><Icon name="shield" size={39}/></div>
          <span className="signal-caption">LIVE NEON ENVIRONMENT</span>
        </div>
      </section>
      
      <section className="stats">
        <Stat label="CURRENT RANK" value={user ? `OPERATOR` : `GUEST`} meta={user ? `Lv. ${user.level}` : 'Sign in to rank'} icon="trophy"/>
        <Stat label="SIGNAL POINTS" value={`${user ? user.points : 0} SP`} meta={user ? `Next level at ${nextLevelPoints} SP` : '0 points'} icon="bolt"/>
        <Stat label="COMPLETION" value={`${progress}%`} meta={`${completed.length} of ${challenges.length} modules`} icon="check"/>
      </section>
      
      <section className="section-heading">
        <div>
          <span className="eyebrow"><i /> KEEP EXPLORING</span>
          <h2>Continue your training</h2>
        </div>
        <button className="link-btn" onClick={() => setView('challenges')}>
          All challenges <Icon name="arrow" size={15}/>
        </button>
      </section>
      
      <div className="challenge-grid">
        {challenges.slice(0, 3).map(c => (
          <ChallengeCard key={c.id} challenge={c} done={completed.includes(c.id)} onClick={() => openChallenge(c)}/>
        ))}
      </div>
      
      <section className="coach-banner">
        <div className="coach-orbit"><span>✦</span></div>
        <div>
          <span className="eyebrow"><i /> AI SECURITY COACH</span>
          <h3>막히는 지점이 있나요?</h3>
          <p>해답을 바로 보여주지 않고, 다음에 살펴볼 단서를 함께 찾아드릴게요.</p>
        </div>
        <button className="outline-btn" onClick={() => {
          if (challenges.length > 0) openChallenge(challenges[0]);
        }}>
          코치와 시작하기 <Icon name="spark" size={16}/>
        </button>
      </section>
    </div>
  )
}

function Stat({ label, value, meta, icon }: { label: string; value: string; meta: string; icon: string }) { 
  return (
    <div className="stat">
      <div className="stat-icon"><Icon name={icon}/></div>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
        <span>{meta}</span>
      </div>
    </div>
  )
}

function ChallengeCard({ challenge, done, onClick }: { challenge: Challenge; done: boolean; onClick: () => void }) { 
  const accentClass = useMemo(() => {
    switch (challenge.category) {
      case 'XSS': return 'violet';
      case 'SQLi': return 'amber';
      case 'Web': return 'cyan';
      default: return 'pink';
    }
  }, [challenge.category]);

  const symbol = useMemo(() => {
    if (done) return '✓';
    switch (challenge.category) {
      case 'XSS': return '◌';
      case 'SQLi': return '⌁';
      case 'Web': return '↗';
      default: return '◎';
    }
  }, [challenge.category, done]);

  return (
    <button className={'challenge-card ' + accentClass} onClick={onClick}>
      <div className="card-top">
        <span className="challenge-symbol">{symbol}</span>
        <span className="tag">{challenge.category}</span>
      </div>
      <div className="card-body">
        <h3>{challenge.title}</h3>
        <p>{challenge.desc}</p>
      </div>
      <div className="card-bottom">
        <span className="difficulty">
          <i className={challenge.level === 'Beginner' ? 'easy' : ''}/>
          {challenge.level}
        </span>
        <span className="points">+{challenge.points} SP</span>
      </div>
    </button>
  )
}

function Challenges({ 
  challenges, 
  openChallenge, 
  completed 
}: { 
  challenges: Challenge[]; 
  openChallenge: (c: Challenge) => void; 
  completed: number[] 
}) { 
  const [filter, setFilter] = useState('All')
  const categories = ['All', 'XSS', 'SQLi', 'Web', 'API']
  const filtered = filter === 'All' ? challenges : challenges.filter(c => c.category === filter)
  
  return (
    <div className="page">
      <section className="page-title">
        <span className="eyebrow"><i /> PRACTICE LABS</span>
        <h1>Choose your next signal</h1>
        <p>모든 실습은 격리된 학습 시나리오에서 안전하게 진행됩니다.</p>
      </section>
      <div className="filter-row">
        {categories.map(f => (
          <button className={filter === f ? 'selected' : ''} key={f} onClick={() => setFilter(f)}>{f}</button>
        ))}
      </div>
      <div className="challenge-grid all-challenges">
        {filtered.map(c => (
          <ChallengeCard key={c.id} challenge={c} done={completed.includes(c.id)} onClick={() => openChallenge(c)}/>
        ))}
      </div>
    </div>
  )
}

function Arena({ 
  challenge, 
  completed, 
  setCompleted, 
  notify,
  token,
  user,
  fetchProfile
}: { 
  challenge: Challenge; 
  completed: number[]; 
  setCompleted: React.Dispatch<React.SetStateAction<number[]>>; 
  notify: (s: string) => void;
  token: string;
  user: any;
  fetchProfile: () => void;
}) {
  const [tab, setTab] = useState<'brief'|'lab'|'guide'>('brief')
  const [payload, setPayload] = useState('')
  const [logs, setLogs] = useState<string[]>([])
  const [flag, setFlag] = useState('')
  const [coachOpen, setCoachOpen] = useState(true)
  const [coachInput, setCoachInput] = useState('')
  
  // Interactive Visualizer state
  const [visualState, setVisualState] = useState<'idle' | 'exploit' | 'defend'>('idle')
  const [visualAlert, setVisualAlert] = useState<{ type: 'danger' | 'success'; text: string } | null>(null)

  // AI Security Coach states
  const [messages, setMessages] = useState<{ role: 'coach' | 'you'; text: string }[]>([])
  const [coachLoading, setCoachLoading] = useState(false)

  // Reset states when challenge changes
  useEffect(() => {
    setPayload(challenge.category === 'XSS' ? '<img src=x onerror=alert(1)>' : challenge.category === 'SQLi' ? "' OR '1'='1" : 'admin')
    setLogs(challenge.logs || ['Sandbox initialized', 'Policy: simulation-only environment'])
    setFlag('')
    setVisualState('idle')
    setVisualAlert(null)
    setMessages([
      { role: 'coach', text: `반갑습니다. ${challenge.category} 취약점 실습에 도달하셨군요. 먼저 입력값과 위험한 출력 경로를 매핑해 보면서 시작해 볼까요?` }
    ])
  }, [challenge])

  const runSimulation = () => {
    let outputLogs = [...(challenge.logs || [])];
    outputLogs.push(`Input received: ${payload.slice(0, 32)}…`);
    
    let state: 'idle' | 'exploit' | 'defend' = 'idle';
    let alertMsg = null;

    if (challenge.category === 'XSS') {
      const isXss = /<script|onerror|onload|javascript:|onclick|<img|<svg|<iframe/i.test(payload);
      if (isXss) {
        state = 'exploit';
        outputLogs.push('FLOW WARNING: Unsanitized script executed in browser DOM!');
        outputLogs.push('Result: Alert function triggered (XSS Successful).');
        alertMsg = { type: 'danger' as const, text: '반사형 XSS 성공! 입력값이 innerHTML에 검증 없이 로드되어 자바스크립트가 브라우저 컨텍스트에서 실행되었습니다.' };
      } else {
        state = 'defend';
        outputLogs.push('Flow sanitized: Input rendered as literal textContent.');
        alertMsg = { type: 'success' as const, text: '방어 완료! 입력값이 단순 문자열로 처리되어 위험한 스크립트가 실행되지 않았습니다.' };
      }
    } else if (challenge.category === 'SQLi') {
      const isSqli = /'|"|or|and|union|select|--|#/i.test(payload);
      if (isSqli) {
        state = 'exploit';
        outputLogs.push('FLOW WARNING: SQL command injection detected! Query structure modified.');
        outputLogs.push('Database query: Bypassed authentication constraints.');
        alertMsg = { type: 'danger' as const, text: 'SQL Injection 성공! 싱글 쿼터(\') 및 조건절 주입을 통해 SQL 명령어 구문 구조가 변경되어 강제 참(True) 로그인이 발생했습니다.' };
      } else {
        state = 'defend';
        outputLogs.push('Flow parameterized: Input bound as plain literal values.');
        alertMsg = { type: 'success' as const, text: '방어 완료! Parameterized Query를 통해 입력값이 데이터 바인딩 형식으로만 처리되어 쿼리 구조가 안전하게 유지되었습니다.' };
      }
    } else {
      // Default / API / IDOR
      const isTampered = /[^0-9]/i.test(payload) || payload !== '4'; 
      if (isTampered && payload.trim().length > 0) {
        state = 'exploit';
        outputLogs.push('FLOW WARNING: Object reference mismatch! Context verification bypassed.');
        alertMsg = { type: 'danger' as const, text: 'IDOR 권한 우회 가능성 감지! 로그인한 사용자의 고유 ID 세션과 매개변수 리소스 ID가 대조되지 않아 타인의 프로필 정보가 누출되었습니다.' };
      } else {
        state = 'defend';
        outputLogs.push('Flow defended: Server-side ownership filter matched.');
        alertMsg = { type: 'success' as const, text: '방어 성공: 요청 세션의 소유권 필터가 활성화되어 권한 밖의 리소스에 대한 접근이 원천 차단되었습니다.' };
      }
    }

    setLogs(outputLogs);
    setVisualState(state);
    setVisualAlert(alertMsg);
    notify('시뮬레이션 흐름이 업데이트되었습니다.');
  }

  const submitFlag = async () => {
    if (!flag.trim()) {
      notify('플래그 값을 입력해주세요.');
      return;
    }

    if (!token) {
      // Fallback local verification for guests
      if (flag.trim().toLowerCase() === challenge.flag.trim().toLowerCase()) {
        if (!completed.includes(challenge.id)) {
          setCompleted(prev => [...prev, challenge.id]);
        }
        notify(`[게스트 모드] 정답입니다! +${challenge.points} SP를 가상 획득했습니다. 로그인 시 DB에 저장됩니다.`);
      } else {
        notify('플래그가 일치하지 않습니다. 코치 힌트를 받아보세요!');
      }
      return;
    }

    try {
      const res = await fetch(`/api/challenges/${challenge.id}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ flag })
      });
      
      const data = await res.json();
      if (res.ok) {
        if (data.correct) {
          if (!completed.includes(challenge.id)) {
            setCompleted(prev => [...prev, challenge.id]);
          }
          notify(data.message);
          fetchProfile(); // update user score & level
        } else {
          notify(data.message);
        }
      } else {
        notify(data.error || '플래그 제출 중 오류가 발생했습니다.');
      }
    } catch (err) {
      notify('서버와의 통신 오류가 발생했습니다.');
    }
  }

  const askCoach = async () => {
    if (!coachInput.trim()) return;
    
    const userApiKey = localStorage.getItem('ai_api_key') || '';
    const aiProvider = localStorage.getItem('ai_provider') || 'openai';

    if (!userApiKey) {
      setMessages(prev => [
        ...prev,
        { role: 'you', text: coachInput },
        { role: 'coach', text: '⚠️ AI 보안 코치를 활성화하려면 우측 상단 [Control room] 메뉴에서 본인의 AI API Key(OpenAI 혹은 Gemini)를 먼저 등록해 주셔야 작동합니다. (브라우저 로컬 저장소에만 보관됩니다.)' }
      ]);
      setCoachInput('');
      return;
    }

    const currentMessages = [...messages, { role: 'you' as const, text: coachInput }];
    setMessages(currentMessages);
    setCoachInput('');
    setCoachLoading(true);

    try {
      const res = await fetch('/api/ai/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeTitle: challenge.title,
          category: challenge.category,
          code: challenge.code,
          desc: challenge.desc,
          messages: currentMessages,
          apiKey: userApiKey,
          provider: aiProvider
        })
      });

      const data = await res.json();
      if (res.ok) {
        setMessages(prev => [...prev, { role: 'coach', text: data.text }]);
      } else {
        setMessages(prev => [...prev, { role: 'coach', text: `코칭 서버 응답 실패: ${data.error || '알 수 없는 오류'}` }]);
      }
    } catch (err: any) {
      setMessages(prev => [...prev, { role: 'coach', text: `연결 실패: ${err.message}` }]);
    } finally {
      setCoachLoading(false);
    }
  }

  return (
    <div className="arena-page">
      <div className="arena-head">
        <button
          className="back"
          onClick={() => {
            if (window.history.length > 1) {
              window.history.back();
            } else {
              notify('목록에서 챌린지를 선택하세요.');
            }
          }}
        >
          ←
        </button>
        <div>
          <span className="eyebrow"><i /> {challenge.category} · {challenge.level.toUpperCase()}</span>
          <h1>{challenge.title}</h1>
        </div>
        <span className="arena-points">+{challenge.points} SP</span>
      </div>
      
      <div className="arena-tabs">
        {([
          ['brief', 'Mission brief'],
          ['lab', 'Live lab'],
          ['guide', 'Theory & guide']
        ] as const).map(([id, label]) => (
          <button className={tab === id ? 'active' : ''} key={id} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      
      <div className="arena-layout">
        <section className="lab-panel">
          {tab === 'brief' && <MissionBrief challenge={challenge} onStart={() => setTab('lab')}/>}
          
          {tab === 'lab' && (
            <>
              <div className="panel-title">
                <div>
                  <span className="tiny-label">SIMULATION CONSOLE</span>
                  <h2>Observe the reflection</h2>
                </div>
                <span className="safe-chip"><Icon name="lock" size={13}/> Isolated</span>
              </div>
              
              <div className="code-window">
                <div className="code-bar">
                  <span/><span/><span/>
                  <b>source_sandbox.tsx</b>
                </div>
                <pre>
                  <code>
                    {challenge.code.split('\n').map((line, i) => (
                      <div key={i}>
                        <em>{String(i + 1).padStart(2, '0')}</em>
                        {line.includes('innerHTML') || line.includes('query =') || line.includes('getUserProfile') ? (
                          <mark>{line}</mark>
                        ) : (
                          <span>{line}</span>
                        )}
                      </div>
                    ))}
                  </code>
                </pre>
              </div>
              
              <div className="input-row">
                <label>Test input</label>
                <textarea value={payload} onChange={e => setPayload(e.target.value)} />
                <button className="run-btn" onClick={runSimulation}>
                  <Icon name="terminal" size={16}/> Run simulation
                </button>
              </div>
              
              <FlowMap logs={logs} visualState={visualState}/>
              
              {visualAlert && (
                <div className={'visual-alert ' + visualAlert.type}>
                  <span className="visual-alert-pulse"/>
                  <span><strong>{visualAlert.type === 'danger' ? 'VULNERABILITY EXPLOITED' : 'SECURE RENDER'}</strong>: {visualAlert.text}</span>
                </div>
              )}
            </>
          )}
          
          {tab === 'guide' && <Guide challenge={challenge} onTry={() => setTab('lab')}/>}
        </section>
        
        <aside className="side-stack">
          <div className="flag-panel">
            <div className="panel-title">
              <div>
                <span className="tiny-label">OBJECTIVE</span>
                <h3>Capture the flag</h3>
              </div>
              <Icon name="shield"/>
            </div>
            <p>취약한 렌더링 경로를 확인하고 아래 플래그를 제출하세요.</p>
            <div className="flag-form">
              <input value={flag} onChange={e => setFlag(e.target.value)} placeholder="flag{...}" />
              <button onClick={submitFlag}>Submit</button>
            </div>
            <small>완료 여부는 {user ? 'Neon DB 데이터에 영구' : '로컬 임시 데모 상태로'} 기록됩니다.</small>
          </div>
          
          <div className={'coach-panel ' + (coachOpen ? '' : 'collapsed')}>
            <button className="coach-head" onClick={() => setCoachOpen(v => !v)}>
              <span className="coach-dot"><Icon name="spark" size={16}/></span>
              <span><b>Sentinel Coach</b><small>AI 기반 힌트 안내</small></span>
              <span>{coachOpen ? '−' : '+'}</span>
            </button>
            
            {coachOpen && (
              <>
                <div className="messages">
                  {messages.map((m, i) => (
                    <div key={i} className={'message ' + m.role}>{m.text}</div>
                  ))}
                  {coachLoading && (
                    <div className="message coach" style={{ fontStyle: 'italic', opacity: 0.7 }}>
                      코치가 힌트를 도출하고 있습니다...
                    </div>
                  )}
                </div>
                <div className="coach-input">
                  <input 
                    value={coachInput} 
                    onChange={e => setCoachInput(e.target.value)} 
                    onKeyDown={e => e.key === 'Enter' && askCoach()} 
                    placeholder="코치에게 힌트를 물어보세요"
                  />
                  <button onClick={askCoach}>↑</button>
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}

function MissionBrief({ challenge, onStart }: { challenge: Challenge; onStart: () => void }) { 
  const displayTitle = challenge.category === 'XSS' 
    ? '도착점(Sink)을 찾으세요.' 
    : challenge.category === 'SQLi' 
    ? 'SQL 쿼리 신뢰경계를 확인하세요.' 
    : '매개변수 리소스 접근을 조절하세요.';

  return (
    <div className="mission">
      <div className="mission-glyph">
        {challenge.category === 'XSS' ? '◌' : challenge.category === 'SQLi' ? '⌁' : '◎'}
      </div>
      <span className="tiny-label">CHALLENGE OBJECTIVE</span>
      <h2>{challenge.category} 취약 코드를 확인하고<br/><span>{displayTitle}</span></h2>
      <p>{challenge.desc}</p>
      <div className="mission-list">
        <div><b>01</b><span>입력 데이터 소스 확인</span></div>
        <div><b>02</b><span>API 호출 싱크(Sink) 검토</span></div>
        <div><b>03</b><span>안전한 대안 로직 추론</span></div>
      </div>
      <button className="primary" onClick={onStart}>실습 환경 열기 <Icon name="arrow" size={16}/></button>
    </div>
  )
}

function FlowMap({ logs, visualState }: { logs: string[]; visualState: 'idle' | 'exploit' | 'defend' }) { 
  return (
    <div className="flow">
      <div className="flow-title">
        <span className="tiny-label">ATTACK / DEFENSE MAP</span>
        <b>데이터 흐름 관찰</b>
      </div>
      <div className="flow-nodes">
        <div>
          <span>01</span>
          <b>User Input</b>
          <small>Untrusted Source</small>
        </div>
        <i>→</i>
        <div className={visualState === 'exploit' ? 'pulse-exploit' : ''}>
          <span>02</span>
          <b>Template</b>
          <small>Sink Entry</small>
        </div>
        <i>→</i>
        <div className={visualState === 'exploit' ? 'pulse-exploit' : 'risk'}>
          <span>03</span>
          <b>Command Parser</b>
          <small>{visualState === 'exploit' ? 'Exploited!' : 'Risk evaluation'}</small>
        </div>
        <i>→</i>
        <div className={visualState === 'defend' ? 'pulse-defend' : 'defense'}>
          <span>04</span>
          <b>Safe Handler</b>
          <small>{visualState === 'defend' ? 'Defended!' : 'Secured Boundary'}</small>
        </div>
      </div>
      <div className="terminal-log">
        {logs.slice(-3).map((l, i) => (
          <p key={i}><span>›</span>{l}</p>
        ))}
      </div>
    </div>
  )
}

function Guide({ challenge, onTry }: { challenge: Challenge; onTry: () => void }) { 
  return (
    <div className="guide">
      <span className="tiny-label">GUIDED WALKTHROUGH</span>
      <h2>문자열이 코드가 되는 순간</h2>
      <p>{challenge.guide}</p>
      <div className="guide-cards">
        <article>
          <b>1. Source</b>
          <p>사용자 입력은 잠재적 위험 요소입니다. 입력 파라미터를 항시 신뢰하지 마세요.</p>
        </article>
        <article>
          <b>2. Sink</b>
          <p>데이터가 쿼리 혹은 템플릿 파서 등의 실행 경계(Sink)에 들어갈 때 보안 필터를 적용하십시오.</p>
        </article>
        <article>
          <b>3. Defense</b>
          <p>매개변수 쿼리, 이스케이프 문자 필터링, 그리고 세션 값과의 대조를 통해 구조적 흐름을 차단하세요.</p>
        </article>
      </div>
      <div className="solution-note">
        <Icon name="shield"/>
        <span>
          <b>관리자용 힌트/요약</b>
          <br/>
          스키마 정의 플래그: <code>{challenge.flag}</code>
        </span>
      </div>
      <button className="primary" onClick={onTry}>실습으로 확인하기 <Icon name="arrow" size={16}/></button>
    </div>
  )
}

function Rankings({ user }: { user: any }) { 
  const [ranks, setRanks] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchRankings = async () => {
      try {
        const res = await fetch('/api/rankings');
        if (res.ok) {
          const data = await res.json();
          setRanks(data);
        }
      } catch (err) {
        console.warn('Rankings API loading failed. Using fallback mock ranks.');
        // Fallback rankings
        setRanks([
          { username: 'Mina Park', points: 2480, level: 9, rank: 1 },
          { username: 'Alex Chen', points: 2210, level: 8, rank: 2 },
          { username: 'Sora Lee', points: 1960, level: 7, rank: 3 }
        ]);
      } finally {
        setLoading(false);
      }
    };
    fetchRankings();
  }, []);

  const top3 = useMemo(() => ranks.slice(0, 3), [ranks]);
  const restRanks = useMemo(() => ranks.slice(3), [ranks]);

  if (loading) {
    return <div className="loading-box">랭킹 데이터를 불러오는 중...</div>;
  }

  return (
    <div className="page">
      <section className="page-title">
        <span className="eyebrow"><i /> COMMUNITY SIGNAL</span>
        <h1>Rankings</h1>
        <p>매주 새로운 실습과 함께 신호를 쌓아 보세요.</p>
      </section>
      
      {top3.length > 0 && (
        <div className="podium">
          {top3[1] && (
            <div className="podium-user second">
              <span>2</span>
              <i>{top3[1].username.slice(0, 2).toUpperCase()}</i>
              <b>{top3[1].username}</b>
              <small>{top3[1].points} SP</small>
            </div>
          )}
          {top3[0] && (
            <div className="podium-user first">
              <span>1</span>
              <i>{top3[0].username.slice(0, 2).toUpperCase()}</i>
              <b>{top3[0].username}</b>
              <small>{top3[0].points} SP</small>
              <em>✦</em>
            </div>
          )}
          {top3[2] && (
            <div className="podium-user third">
              <span>3</span>
              <i>{top3[2].username.slice(0, 2).toUpperCase()}</i>
              <b>{top3[2].username}</b>
              <small>{top3[2].points} SP</small>
            </div>
          )}
        </div>
      )}
      
      <div className="rank-table">
        <div className="rank-head">
          <span>RANK</span>
          <span>OPERATOR</span>
          <span>LEVEL</span>
          <span>SIGNAL POINTS</span>
        </div>
        {ranks.map((r, i) => {
          const isCurrentUser = user && r.username.toLowerCase() === user.username.toLowerCase();
          return (
            <div className={'rank-row ' + (isCurrentUser ? 'me' : '')} key={i}>
              <strong>#{r.rank}</strong>
              <span className="rank-person">
                <i>{r.username.slice(0, 2).toUpperCase()}</i>
                {r.username}
              </span>
              <span>Lv. {r.level}</span>
              <b>{r.points} SP</b>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Learning({ openChallenge, challenges }: { openChallenge: (c: Challenge) => void; challenges: Challenge[] }) { 
  const startLearning = () => {
    if (challenges.length > 0) {
      openChallenge(challenges[0]);
    }
  }

  return (
    <div className="page">
      <section className="page-title">
        <span className="eyebrow"><i /> FOUNDATION FIRST</span>
        <h1>Learn the map before the maze.</h1>
        <p>공격을 따라 하기보다, 데이터의 이동과 방어 결정을 먼저 이해합니다.</p>
      </section>
      
      <div className="learning-path">
        <article className="path-active">
          <span>01</span>
          <div>
            <small>START HERE · 12 MIN</small>
            <h2>웹 요청과 신뢰 경계</h2>
            <p>브라우저, 서버, 데이터베이스가 주고받는 데이터를 지도로 읽어봅니다.</p>
          </div>
          <button onClick={startLearning}>Begin <Icon name="arrow" size={15}/></button>
        </article>
        <article>
          <span>02</span>
          <div>
            <small>CORE CONCEPT · 18 MIN</small>
            <h2>출처(Source)와 도착점(Sink)</h2>
            <p>취약점은 데이터의 의미가 변하는 경계에서 시작됩니다.</p>
          </div>
          <button onClick={startLearning}>Open <Icon name="arrow" size={15}/></button>
        </article>
        <article>
          <span>03</span>
          <div>
            <small>APPLY · 25 MIN</small>
            <h2>안전한 렌더링 패턴</h2>
            <p>프레임워크의 기본 보호와 우회되는 상황을 구분합니다.</p>
          </div>
          <button onClick={startLearning}>Open <Icon name="arrow" size={15}/></button>
        </article>
      </div>
    </div>
  )
}

function Admin({ 
  notify, 
  token,
  user,
  challenges,
  refreshChallenges
}: { 
  notify: (s: string) => void; 
  token: string;
  user: any;
  challenges: Challenge[];
  refreshChallenges: () => void;
}) {
  const [provider, setProvider] = useState<string>(localStorage.getItem('ai_provider') || 'openai')
  const [api, setApi] = useState<string>(localStorage.getItem('ai_api_key') || '')
  
  // Challenge builder form inputs
  const [genCategory, setGenCategory] = useState('XSS')
  const [genLevel, setGenLevel] = useState('Beginner')
  const [generating, setGenerating] = useState(false)

  // Track expanded solutions by challenge ID
  const [expandedSolutionId, setExpandedSolutionId] = useState<number | null>(null)

  const saveApiKey = () => {
    localStorage.setItem('ai_api_key', api);
    localStorage.setItem('ai_provider', provider);
    notify('AI API 설정이 브라우저 로컬 저장소에 저장되었습니다.');
  }

  const clearApiKey = () => {
    localStorage.removeItem('ai_api_key');
    setApi('');
    notify('설정된 API 키가 해제되었습니다.');
  }

  const handleAiGeneration = async () => {
    if (!api) {
      notify('AI API 키를 먼저 입력하고 테스트한 뒤 생성해 주세요.');
      return;
    }
    setGenerating(true);
    notify(`${genCategory} (${genLevel}) 아레나 문제를 AI로 생성 중입니다...`);

    try {
      const res = await fetch('/api/ai/generate-challenge', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          category: genCategory,
          level: genLevel,
          apiKey: api,
          provider: provider
        })
      });

      const data = await res.json();
      if (res.ok) {
        notify(`성공적으로 새로운 챌린지 [${data.title}]를 생성하여 Neon DB에 배포했습니다!`);
        refreshChallenges(); // Refetch challenges
      } else {
        notify(data.error || '문제 생성에 실패했습니다.');
      }
    } catch (err: any) {
      notify(`서버 통신 오류: ${err.message}`);
    } finally {
      setGenerating(false);
    }
  }

  const toggleSolution = (id: number) => {
    if (expandedSolutionId === id) {
      setExpandedSolutionId(null);
    } else {
      setExpandedSolutionId(id);
    }
  }

  return (
    <div className="page">
      <section className="page-title control-title">
        <div>
          <span className="eyebrow"><i /> ADMIN ONLY</span>
          <h1>Control room</h1>
          <p>챌린지를 설계하고, 해답과 검증 규칙을 관리합니다.</p>
        </div>
        <span className="admin-lock">
          <Icon name="lock" size={15}/> {user ? `Authenticated as ${user.username}` : 'Demo Access (Read-Only)'}
        </span>
      </section>
      
      <div className="admin-grid">
        <section className="builder">
          <div className="panel-title">
            <div>
              <span className="tiny-label">CHALLENGE BUILDER</span>
              <h2>AI 아레나 문제 자동 생성</h2>
            </div>
            <span className="step">AI Generator</span>
          </div>
          
          <div className="form-grid" style={{ gridTemplateColumns: '1fr', marginTop: '15px' }}>
            <label>
              카테고리 선택
              <select value={genCategory} onChange={e => setGenCategory(e.target.value)}>
                <option value="XSS">XSS (Cross-Site Scripting)</option>
                <option value="SQLi">SQL Injection</option>
                <option value="API">API Security (IDOR/Auth Bypass)</option>
              </select>
            </label>
            <label style={{ marginTop: '10px' }}>
              난이도 및 포인트 설정
              <select value={genLevel} onChange={e => setGenLevel(e.target.value)}>
                <option value="Beginner">Beginner · 120 SP</option>
                <option value="Intermediate">Intermediate · 250 SP</option>
                <option value="Advanced">Advanced · 450 SP</option>
              </select>
            </label>
          </div>
          
          {generating ? (
            <div className="ai-loader">
              <div className="ai-spinner"/>
              <span style={{ fontSize: '10px', color: '#6857e7', fontFamily: 'DM Mono' }}>AI is scripting challenge parameters...</span>
            </div>
          ) : (
            <button 
              className="primary" 
              onClick={handleAiGeneration} 
              style={{ width: '100%', marginTop: '10px' }}
              disabled={!token}
            >
              <Icon name="plus" size={16}/> AI 기반 아레나 문제 생성
            </button>
          )}
          
          {!token && (
            <div className="success-line" style={{ background: '#fff5f5', color: '#c53030', border: '1px solid #fed7d7', marginTop: '10px' }}>
              ⚠️ 데이터베이스 저장을 위해서는 로그인이 필요합니다.
            </div>
          )}
        </section>
        
        <aside className="api-card">
          <span className="tiny-label">AI COACH & GENERATOR CONNECTION</span>
          <h3>Bring your own key</h3>
          <p>아레나 생성 및 코치 도우미 작동을 위해 본인의 AI API Key를 브라우저에 임시 연결해 주세요.</p>
          
          <div style={{ marginTop: '15px' }}>
            <label>AI PROVIDER</label>
            <select className="provider-select" value={provider} onChange={e => setProvider(e.target.value)}>
              <option value="openai">OpenAI (gpt-4o-mini)</option>
              <option value="gemini">Google Gemini (1.5 Flash)</option>
            </select>
          </div>

          <div style={{ marginTop: '10px' }}>
            <label>API Key</label>
            <input 
              type="password" 
              value={api} 
              onChange={e => setApi(e.target.value)} 
              placeholder={provider === 'openai' ? 'sk-...' : 'AIzaSy...'} 
            />
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button className="outline-btn" onClick={saveApiKey} style={{ background: '#6857e7', color: 'white', border: 0 }}>저장</button>
            {api && <button className="outline-btn" onClick={clearApiKey} style={{ color: '#ec5959', borderColor: '#ec5959' }}>해제</button>}
          </div>
          
          <small><Icon name="lock" size={12}/> 본 데이터는 귀하의 로컬 스토리지에 암호적 흐름으로만 남습니다.</small>
        </aside>
      </div>
      
      <section className="solution-table">
        <div className="panel-title">
          <div>
            <span className="tiny-label">SOLUTION REGISTRY</span>
            <h2>검증된 챌린지 해답 (해답지)</h2>
          </div>
          <button className="link-btn" onClick={refreshChallenges}>새로고침 ↻</button>
        </div>
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', marginTop: '15px' }}>
          {challenges.map(c => {
            const isExpanded = expandedSolutionId === c.id;
            return (
              <div key={c.id} style={{ borderBottom: '1px solid #efeff3', paddingBottom: '15px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span className="check-circle" style={{ background: c.created_by === 'AI' ? '#eff6ff' : '#e8f8f3', color: c.created_by === 'AI' ? '#2563eb' : '#3a9d85' }}>
                      {c.created_by === 'AI' ? '🤖' : '✓'}
                    </span>
                    <div>
                      <b style={{ fontSize: '12px' }}>{c.title} <span style={{ fontWeight: 'normal', color: '#718096', fontSize: '10px' }}>({c.category} · {c.level})</span></b>
                      <small style={{ display: 'block', color: '#718096', fontSize: '9px', fontFamily: 'DM Mono', marginTop: '2px' }}>
                        정답 플래그: <code>{c.flag}</code>
                      </small>
                    </div>
                  </div>
                  <button 
                    onClick={() => toggleSolution(c.id)} 
                    style={{ border: '1px solid #6857e7', background: isExpanded ? '#6857e7' : 'transparent', color: isExpanded ? 'white' : '#6857e7', padding: '5px 10px', borderRadius: '4px', font: '600 10px Manrope', cursor: 'pointer' }}
                  >
                    {isExpanded ? '닫기 ▲' : '해답지 보기 ▼'}
                  </button>
                </div>
                
                {isExpanded && (
                  <div className="solution-details">
                    <h4>[관리자 검증용 해답 가이드]</h4>
                    <p style={{ whiteSpace: 'pre-wrap' }}>{c.solution || '등록된 해답 가이드가 없습니다.'}</p>
                    
                    <h4 style={{ marginTop: '12px' }}>[공격 취약 코드 스니펫]</h4>
                    <pre><code>{c.code}</code></pre>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}

function Auth({ 
  notify, 
  setToken, 
  setView 
}: { 
  notify: (s: string) => void; 
  setToken: (t: string) => void; 
  setView: (v: View) => void 
}) {
  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setError('사용자 이름과 비밀번호를 입력해주세요.');
      return;
    }
    setError('');
    setLoading(true);

    const url = activeTab === 'login' ? '/api/auth/login' : '/api/auth/register';

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });

      const data = await res.json();
      if (res.ok) {
        localStorage.setItem('token', data.token);
        setToken(data.token);
        notify(activeTab === 'login' ? '로그인에 성공했습니다!' : '회원가입 및 로그인이 완료되었습니다!');
        setView('home');
      } else {
        setError(data.error || '인증 처리에 실패했습니다.');
      }
    } catch (err) {
      setError('백엔드 서버와 통신할 수 없습니다. Neon DB 연결 상태와 Express 서버가 실행 중인지 확인해주세요.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-container">
      <div className="auth-card">
        <h2 className="auth-title">SENTINEL<span>ARENA</span></h2>
        
        <div className="auth-tabs">
          <button 
            className={`auth-tab ${activeTab === 'login' ? 'active' : ''}`}
            onClick={() => { setActiveTab('login'); setError(''); }}
          >
            로그인
          </button>
          <button 
            className={`auth-tab ${activeTab === 'register' ? 'active' : ''}`}
            onClick={() => { setActiveTab('register'); setError(''); }}
          >
            회원가입
          </button>
        </div>

        {error && <div className="auth-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="auth-group">
            <label className="auth-label">Username</label>
            <input 
              type="text" 
              className="auth-input"
              value={username}
              onChange={e => setUsername(e.target.value)}
              placeholder="operator_name"
              disabled={loading}
            />
          </div>
          
          <div className="auth-group">
            <label className="auth-label">Password</label>
            <input 
              type="password" 
              className="auth-input"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              disabled={loading}
            />
          </div>

          <button type="submit" className="auth-btn" disabled={loading}>
            {loading ? '처리 중...' : activeTab === 'login' ? '로그인' : '회원가입'}
          </button>
        </form>

        <button className="auth-guest-btn" onClick={() => setView('home')} disabled={loading}>
          게스트 모드로 탐색하기
        </button>
      </div>
    </div>
  )
}

export default App
