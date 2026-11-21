const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PORT = process.env.PORT || 3000;
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.map': 'application/json'
};

// In-memory translation cache to optimize speed and avoid redundant API hits
const translationCache = new Map();

// Built-in fallback dictionary for common Portuguese presentation terminology
const PRESENTATION_DICTIONARY = {
  'relatório anual': 'Annual Report',
  'desempenho': 'Performance',
  'inovação': 'Innovation',
  'resultados financeiros': 'Financial Results',
  'metas estratégicas': 'Strategic Goals',
  'principais conquistas': 'Key Achievements',
  'crescimento': 'Growth',
  'receita líquida': 'Net Revenue',
  'trimestre': 'Quarter',
  'clientes ativos': 'Active Clients',
  'satisfação global': 'Overall Satisfaction',
  'resumo executivo': 'Executive Summary',
  'introdução': 'Introduction',
  'conclusão': 'Conclusion',
  'próximos passos': 'Next Steps',
  'visão geral': 'Overview',
  'estratégia': 'Strategy',
  'análise de mercado': 'Market Analysis',
  'indicadores chave': 'Key Indicators',
  'departamento': 'Department',
  'confidencial': 'Confidential',
  'direção geral': 'General Management'
};

async function translateWithMyMemory(text) {
  try {
    const endpoint = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=pt|en`;
    const res = await fetch(endpoint);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data && data.responseData && data.responseData.translatedText) {
      let result = data.responseData.translatedText;
      // MyMemory sometimes returns HTML entities (e.g. &quot;, &#39;)
      result = result
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>');
      return result;
    }
  } catch (err) {
    console.warn(`[MyMemory Error for "${text.slice(0, 30)}..."]:`, err.message);
  }
  return null;
}

async function translateWithGemini(text, apiKey) {
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${apiKey}`;
    const prompt = `Translate the following Portuguese presentation/document text to English accurately and concisely, preserving technical, corporate, and layout formatting. Return ONLY the translated English text with no quotes, commentary or Markdown wrappers:\n\n${text}`;
    
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.1 }
      })
    });
    
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    const candidate = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (candidate) return candidate.trim();
  } catch (err) {
    console.warn('[Gemini Error]:', err.message);
  }
  return null;
}

async function translateWithGTX(text) {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=pt&tl=en&dt=t&q=${encodeURIComponent(text)}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    });
    if (!res.ok) throw new Error(`GTX status ${res.status}`);
    const data = await res.json();
    if (data && data[0]) {
      return data[0].map(chunk => chunk[0]).join('');
    }
  } catch (err) {
    console.warn(`[GTX Error for "${text.slice(0, 30)}..."]:`, err.message);
  }
  return null;
}

// Translate a single text string with smart fallback waterfall
async function translateText(rawText, apiKey) {
  const text = rawText.trim();
  if (!text) return rawText;
  
  if (/^[\d\s.,\-+*%#@()\/\\:;]+$/.test(text)) {
    return rawText;
  }

  const cacheKey = text.toLowerCase();
  if (translationCache.has(cacheKey)) {
    return matchCase(rawText, translationCache.get(cacheKey));
  }

  if (PRESENTATION_DICTIONARY[cacheKey]) {
    const trans = PRESENTATION_DICTIONARY[cacheKey];
    translationCache.set(cacheKey, trans);
    return matchCase(rawText, trans);
  }

  let translated = null;

  // 1. Try Gemini AI if key is available
  if (apiKey) {
    translated = await translateWithGemini(text, apiKey);
  }

  // 2. Try Google GTX (Unlimited free quota)
  if (!translated) {
    translated = await translateWithGTX(text);
  }

  // 3. Try MyMemory API
  if (!translated) {
    translated = await translateWithMyMemory(text);
  }

  // 4. Fallback: return original text
  if (!translated) {
    translated = text;
  }

  translationCache.set(cacheKey, translated);
  return matchCase(rawText, translated);
}

function matchCase(source, target) {
  if (source === source.toUpperCase() && source.length > 2) {
    return target.toUpperCase();
  }
  if (source[0] === source[0].toUpperCase() && source.slice(1) === source.slice(1).toLowerCase()) {
    return target.charAt(0).toUpperCase() + target.slice(1);
  }
  return target;
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname;

  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // API: Batch translate
  if (pathname === '/api/translate' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body || '{}');
        const items = payload.items || [];
        const apiKey = payload.apiKey || '';

        console.log(`[Translate API] Translating batch of ${items.length} items...`);
        const results = [];

        for (let i = 0; i < items.length; i += 4) {
          const chunk = items.slice(i, i + 4);
          const chunkResults = await Promise.all(
            chunk.map(item => translateText(item, apiKey))
          );
          results.push(...chunkResults);
          if (i + 4 < items.length) {
            await new Promise(r => setTimeout(r, 120));
          }
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, translations: results }));
      } catch (err) {
        console.error('[Translate API Error]:', err);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
    });
    return;
  }

  // API: Gemini Vision slide OCR & translation for image-based PDFs
  if (pathname === '/api/gemini-slide' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body || '{}');
        const base64Image = payload.image;
        const apiKey = payload.apiKey || process.env.GEMINI_API_KEY || '';

        if (!apiKey) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: false, error: 'Chave de API Gemini é necessária para análise visual de diapositivos.' }));
          return;
        }

        console.log('[Gemini Slide API] Analyzing slide with Gemini Vision (gemini-3.1-flash-lite)...');
        const prompt = `You are an expert presentation localization and OCR engine.
Analyze this high-resolution presentation slide image.
Detect all visible text blocks (titles, subtitles, cards, bullet points, badges, buttons, footers).
For each text block, output:
- "pt": exact text in Portuguese as seen on the slide
- "en": accurate, professional English translation suitable for executive presentations
- "box_2d": [ymin, xmin, ymax, xmax] coordinates normalized from 0 to 1000
- "color": text hex color (e.g. "#ffffff", "#81dfab", "#ef8d4b", "#1a1a1a")
- "bg_color": background/card hex color immediately behind this text (e.g. "#0c1b18", "#132621", "#ffffff", "#f9f9f9")
- "font_size_pt": approximate font size in points
- "is_bold": boolean
- "align": "left" | "center"

Return ONLY a valid JSON array of objects.`;

        // Use modern supported model gemini-3.1-flash-lite or gemini-3.5-flash
        let endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${apiKey}`;
        let geminiRes = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: prompt },
                { inlineData: { mimeType: 'image/jpeg', data: base64Image } }
              ]
            }],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: 'application/json'
            }
          })
        });

        // Fallback to gemini-3.5-flash if 3.1 is busy
        if (!geminiRes.ok && (geminiRes.status === 404 || geminiRes.status === 503)) {
          endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${apiKey}`;
          geminiRes = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{
                parts: [
                  { text: prompt },
                  { inlineData: { mimeType: 'image/jpeg', data: base64Image } }
                ]
              }],
              generationConfig: {
                temperature: 0.1,
                responseMimeType: 'application/json'
              }
            })
          });
        }

        if (!geminiRes.ok) {
          const errText = await geminiRes.text();
          throw new Error(`Gemini Vision HTTP ${geminiRes.status}: ${errText}`);
        }

        const geminiData = await geminiRes.json();
        const rawJsonText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawJsonText) throw new Error('Nenhum dado retornado pelo Gemini Vision.');

        const blocks = JSON.parse(rawJsonText);
        console.log(`[Gemini Slide API] Successfully detected ${blocks.length} text blocks on slide.`);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, blocks }));
      } catch (err) {
        console.error('[Gemini Slide Error]:', err.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
    });
    return;
  }

  // API: Sample presentation
  if (pathname === '/api/sample') {
    const samplePath = path.join(__dirname, 'sample-apresentacao-pt.pdf');
    if (fs.existsSync(samplePath)) {
      const stat = fs.statSync(samplePath);
      res.writeHead(200, {
        'Content-Type': 'application/pdf',
        'Content-Length': stat.size,
        'Content-Disposition': 'inline; filename="sample-apresentacao-pt.pdf"'
      });
      fs.createReadStream(samplePath).pipe(res);
      return;
    }
  }

  // Static file serving
  let safePath = path.normalize(pathname).replace(/^(\.\.[\/\\])+/, '');
  if (safePath === '/' || safePath === '\\') {
    safePath = '/index.html';
  }

  const filePath = path.join(__dirname, safePath);

  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(filePath).pipe(res);
  } else {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Ficheiro Não Encontrado');
  }
});

function startServer(port) {
  server.listen(port, () => {
    console.log(`\n========================================================`);
    console.log(`🚀 Tradutor de PDFs & Apresentações PT -> EN`);
    console.log(`🌐 Servidor a correr em: http://localhost:${port}`);
    console.log(`📂 Pasta do projeto: ${__dirname}`);
    console.log(`========================================================\n`);
  }).on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log(`Porta ${port} ocupada, a tentar porta ${port + 1}...`);
      startServer(port + 1);
    } else {
      console.error('Erro ao iniciar servidor:', err);
    }
  });
}

startServer(PORT);
