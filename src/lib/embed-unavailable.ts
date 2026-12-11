export function buildUnavailableEmbedHtml(message: string): string {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Source indisponible</title>
<style>html,body{height:100%;margin:0}body{background:#09090b;color:#e4e4e7;display:flex;align-items:center;justify-content:center;font:14px/1.5 system-ui,sans-serif}div{text-align:center;padding:24px}p{margin:8px 0 0;color:#a1a1aa}</style>
<script>(function(){function signal(){try{if(window.parent!==window)window.parent.postMessage({action:"videoError"},"*");}catch(e){}}signal();setTimeout(signal,100);setTimeout(signal,500);setTimeout(signal,1500);})();</script>
</head><body><div><strong>Source indisponible</strong><p>${message}</p></div></body></html>`;
}

export function createUnavailableEmbedResponse(message: string): Response {
  return new Response(buildUnavailableEmbedHtml(message), {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}