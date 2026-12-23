/* Guarda o app inteiro no aparelho. Os livros ficam em outro lugar (IndexedDB) e não são tocados aqui.
   Ao publicar uma mudança, troque o número da versão. */
const CACHE="meus-livros-v2";
const FILES=["./","estilo.css","app.js","pagina.js","manifest.webmanifest","icones/icone-192.png","icones/icone-512.png","lib/pdf.js","lib/pdf.worker.js",
"arte/cena.webp","arte/mesa.webp","arte/tabua.webp","arte/fundo.webp",
"lib/cinzel-latin-700-normal.woff2","lib/albert-sans-latin-400-normal.woff2","lib/albert-sans-latin-600-normal.woff2","lib/albert-sans-latin-700-normal.woff2",
"lib/fontes-pdf/FoxitDingbats.pfb","lib/fontes-pdf/FoxitFixed.pfb","lib/fontes-pdf/FoxitFixedBold.pfb","lib/fontes-pdf/FoxitFixedBoldItalic.pfb","lib/fontes-pdf/FoxitFixedItalic.pfb","lib/fontes-pdf/FoxitSerif.pfb","lib/fontes-pdf/FoxitSerifBold.pfb","lib/fontes-pdf/FoxitSerifBoldItalic.pfb","lib/fontes-pdf/FoxitSerifItalic.pfb","lib/fontes-pdf/FoxitSymbol.pfb","lib/fontes-pdf/LiberationSans-Bold.ttf","lib/fontes-pdf/LiberationSans-BoldItalic.ttf","lib/fontes-pdf/LiberationSans-Italic.ttf","lib/fontes-pdf/LiberationSans-Regular.ttf"];
addEventListener("install",e=>{skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:"reload"})))))});
/* o endereço github.io é dividido com o guia de platinas: só apaga o que é deste app */
addEventListener("activate",e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith("meus-livros-")&&n!==CACHE).map(n=>caches.delete(n)))).then(()=>clients.claim())));
addEventListener("fetch",e=>{
 const r=e.request;if(r.method!=="GET"||!r.url.startsWith(registration.scope))return;
 e.respondWith(caches.open(CACHE).then(c=>c.match(r.mode==="navigate"?"./":r,{ignoreSearch:true})).then(h=>h||fetch(r)));
});
