// Vercel Edge Function: Google Gemini API Proxy
// 特性：Edge Runtime 邊緣計算，具備網域白名單與防惡意蹭用防護機制

export const config = {
  runtime: 'edge', // 啟用邊緣極速執行環境
};

// 允許存取本代理之合法來源清單 (包含正式站台、Vercel 預覽網域與本地開發環境)
const ALLOWED_ORIGIN_PATTERNS = [
  /^https:\/\/premium-business-calculator\.vercel\.app$/,
  /^https:\/\/.*?-premium-business-calculator.*?\.vercel\.app$/,
  /^https:\/\/410355-collab\.github\.io$/,
  /^http:\/\/localhost(:\d+)?$/,
  /^http:\/\/127\.0\.0\.1(:\d+)?$/
];

function isOriginAllowed(origin) {
  if (!origin) return false;
  return ALLOWED_ORIGIN_PATTERNS.some(pattern => pattern.test(origin));
}

function getCorsHeaders(origin) {
  // 若為合法來源，回傳該特定來源，拒絕萬用字元 '*' 以防第三方網站跨站調用
  const safeOrigin = isOriginAllowed(origin) ? origin : 'https://premium-business-calculator.vercel.app';
  return {
    'Access-Control-Allow-Origin': safeOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-goog-api-key',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

export default async function handler(req) {
  const origin = req.headers.get('origin') || '';
  const referer = req.headers.get('referer') || '';
  const corsHeaders = getCorsHeaders(origin);

  // 1. 處理 OPTIONS 預檢請求
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: corsHeaders,
    });
  }

  // 2. 僅允許 POST 請求
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  // 3. 來源驗證 (防護外部爬蟲/外站調用後端免費金鑰)
  const clientKey = req.headers.get('x-goog-api-key');
  
  // 若客戶端「未自帶個人 Key」而打算消耗站長後端環境變數 GEMINI_API_KEY，必須嚴格檢驗來源
  if (!clientKey) {
    const isAllowedFromOrigin = isOriginAllowed(origin);
    const isAllowedFromReferer = referer && ALLOWED_ORIGIN_PATTERNS.some(pattern => {
      try {
        const refOrigin = new URL(referer).origin;
        return pattern.test(refOrigin);
      } catch (e) {
        return false;
      }
    });

    // 瀏覽器現代安全標頭：Sec-Fetch-Site (cross-site 調用直接封鎖)
    const secFetchSite = req.headers.get('sec-fetch-site');
    const isCrossSite = secFetchSite === 'cross-site';

    if ((!isAllowedFromOrigin && !isAllowedFromReferer) || isCrossSite) {
      return new Response(
        JSON.stringify({
          error: { message: 'Forbidden: 拒絕未經授權的跨站調用或外部請求。請在個人設定中填入您自己的 Gemini API Key。' }
        }),
        {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }
  }

  // 優先使用客戶端自備 Key，其次才是後端環境變數 Key
  const apiKey = clientKey || process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return new Response(
      JSON.stringify({
        error: { message: '後端未設定 GEMINI_API_KEY 環境變數，請在設定中填寫個人 API Key。' }
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  try {
    const urlObj = new URL(req.url);
    const model = urlObj.searchParams.get('model') || 'gemini-flash-lite-latest';
    const targetUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const bodyJson = await req.json();
    delete bodyJson.model;

    // 轉發 Google Gemini 官方端點
    const googleRes = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(bodyJson),
    });

    const data = await googleRes.text();

    return new Response(data, {
      status: googleRes.status,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json',
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: { message: err.message || '邊緣代理轉發異常' } }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
}
