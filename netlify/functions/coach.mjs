import dotenv from 'dotenv';
dotenv.config();

export const handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  const { challengeTitle, category, code, desc, messages, apiKey, provider } = JSON.parse(event.body || '{}');
  if (!apiKey) return { statusCode: 400, headers, body: JSON.stringify({ error: 'AI API Key가 설정되지 않았습니다. Control room에서 API 키를 등록해 주세요.' }) };

  const historyPrompt = messages.map(m => `${m.role === 'you' ? 'User' : 'Coach'}: ${m.text}`).join('\n');

  const systemInstructions = `당신은 Sentinel Arena 교육 사이트의 친절한 "AI 보안 코치"입니다.
사용자는 웹 보안 취약점을 실습하고 있습니다. 
주어진 챌린지 정보:
- 제목: ${challengeTitle}
- 카테고리: ${category}
- 코드: \n\`\`\`\n${code}\n\`\`\`
- 미션 설명: ${desc}

**가장 중요한 규칙**: 
1. 절대로 정답 플래그(Flag)나 최종 공격 페이로드를 직접 알려주지 마세요.
2. 힌트 기반으로 질문에 점진적으로 답하고, 데이터의 Source와 Sink 사이의 경계를 발견하도록 격려해 주세요.
3. 한국어(Korean)로 부드럽고 전문적인 톤으로, 짧고 명확하게 설명하세요.`;

  try {
    let text = '';

    if (provider === 'gemini') {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              role: 'user',
              parts: [{ text: `${systemInstructions}\n\n대화 내역:\n${historyPrompt}\n\n코치의 다음 한마디:` }]
            }]
          })
        }
      );
      const data = await response.json();
      if (data.error) throw new Error(data.error.message);
      text = data.candidates?.[0]?.content?.parts?.[0]?.text || '답변을 생성하지 못했습니다.';
    } else {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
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
      if (data.error) throw new Error(data.error.message);
      text = data.choices?.[0]?.message?.content || '답변을 생성하지 못했습니다.';
    }

    return { statusCode: 200, headers, body: JSON.stringify({ text }) };
  } catch (err) {
    console.error('AI coach error:', err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: `AI 코치 호출 실패: ${err.message}` }) };
  }
};
