exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { statusCode: 500, body: JSON.stringify({ error: 'Missing GEMINI_API_KEY on Netlify' }) };
  }

  try {
    const { sysPrompt, contents, useSearch } = JSON.parse(event.body || '{}');
    const modelsToTry = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3-flash'];
    let aiText = '';
    let sources = [];
    let lastErr = '';

    for (const modelName of modelsToTry) {
      const payload = {
        systemInstruction: { parts: [{ text: sysPrompt || 'Bạn là Trợ lý AI Gusan.' }] },
        contents: Array.isArray(contents) && contents.length ? contents : [{ role: 'user', parts: [{ text: 'Xin chào' }] }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 1024 }
      };
      if (useSearch !== false) payload.tools = [{ google_search: {} }];

      let resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      let data = await resp.json();

      if (!data?.candidates?.[0]?.content?.parts?.[0]?.text && payload.tools) {
        delete payload.tools;
        resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        data = await resp.json();
      }

      aiText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const chunks = data?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      sources = chunks
        .filter(c => c.web && c.web.uri)
        .map(c => ({ title: c.web.title || 'Nguồn web', uri: c.web.uri }))
        .slice(0, 4);

      if (aiText) break;
      lastErr = data?.error?.message || 'Unknown Gemini error';
    }

    if (!aiText) {
      return { statusCode: 502, body: JSON.stringify({ error: lastErr }) };
    }
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: aiText, sources })
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};
