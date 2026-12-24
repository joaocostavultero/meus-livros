import {Tela} from "./pagina.js";
const $=s=>document.querySelector(s);
const el=(t,p={},...f)=>{const e=document.createElement(t);for(const k in p){if(k==="class")e.className=p[k];else if(k.startsWith("on"))e[k]=p[k];else if(p[k]!=null&&p[k]!==false)e.setAttribute(k,p[k]===true?"":p[k])}e.append(...f.filter(x=>x!=null&&x!==false));return e};
const svg=h=>{const s=document.createElement("span");s.innerHTML=h;return s.firstChild};
const VISTO='<svg viewBox="0 0 24 24"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>';
const PONTOS='<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.900"/><circle cx="12" cy="12" r="1.900"/><circle cx="12" cy="19" r="1.900"/></svg>';

/* ---------- livros guardados no aparelho ---------- */
const abre=new Promise((ok,no)=>{const r=indexedDB.open("meus-livros",1);
  r.onupgradeneeded=()=>{const n=r.result.objectStoreNames;if(!n.contains("livros"))r.result.createObjectStore("livros",{keyPath:"id"});if(!n.contains("arquivos"))r.result.createObjectStore("arquivos")};
  r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();ok(r.result)};r.onerror=()=>no(r.error)});
async function banco(lojas,modo,fn){const db=await abre;return new Promise((ok,no)=>{const t=db.transaction(lojas,modo);let r;
  t.oncomplete=()=>ok(r?.result);t.onabort=()=>no(t.error||r?.error||new Error("gravação interrompida"));r=fn(...lojas.map(l=>t.objectStore(l)))})}
/* grava primeiro e só depois muda a tela; uma gravação espera a outra. Devolve false, com aviso, se falhar */
let vez=Promise.resolve();
function muda(ls,campos){
  const f=async()=>{ls=[].concat(ls);const novos=ls.map(l=>({...l,...campos(l)}));
    try{await banco(["livros"],"readwrite",s=>{for(const n of novos)s.put(n)})}
    catch(e){console.error(e);avisa("Não consegui salvar a mudança. O telefone pode estar sem espaço.",null,9000);return false}
    ls.forEach((l,i)=>Object.assign(l,novos[i]));return true};
  return vez=vez.then(f,f)}
let livros=[],filtro="todos";
const urls=new Map();
const capaUrl=l=>{if(!l.capa)return null;if(!urls.has(l.id))urls.set(l.id,URL.createObjectURL(l.capa));return urls.get(l.id)};

/* ---------- PDF ---------- */
let pdfjs;
async function pdf(){if(!pdfjs){pdfjs=await import("./lib/pdf.js");pdfjs.GlobalWorkerOptions.workerSrc=new URL("lib/pdf.worker.js",location.href).href}return pdfjs}
async function abrePdf(buf){const p=await pdf();return p.getDocument({data:new Uint8Array(buf),standardFontDataUrl:new URL("lib/fontes-pdf/",location.href).href,isEvalSupported:false}).promise}
async function pinta(doc,n,W,H){ /* desenha a página inteira dentro de W x H */
  const pg=await doc.getPage(n),v1=pg.getViewport({scale:1}),e=Math.min(W/v1.width,H/v1.height),v=pg.getViewport({scale:e});
  const c=document.createElement("canvas");c.width=Math.round(W);c.height=Math.round(H);
  const x=c.getContext("2d",{alpha:false});x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);
  await pg.render({canvasContext:x,viewport:v,transform:[1,0,0,1,(W-v.width)/2,(H-v.height)/2]}).promise;
  return c;
}
const generico=t=>!t||t.length<2||/^(untitled|cover( ?page)?|capa|title page|p[aá]gina \d+|sem t[ií]tulo|document\d*|doc[-_ ]\d.*|microsoft word.*|about:blank|.*\.(pdf|docx?|html?|indd|md))$/i.test(t.trim());
function nomeArquivo(arquivo){ /* vazio quando o nome não diz nada, como os do WhatsApp */
  const nome=arquivo.replace(/\.+pdf$/i,"").replace(/[_]+/g," ").trim();
  return/^(doc|img|scan|file|arquivo)?[-_ ]*\d[\d\- ]*(wa\d+)?\.*$/i.test(nome)?"":nome}
async function titulo(doc,arquivo){
  let t="";try{t=(await doc.getMetadata()).info?.Title?.trim()||""}catch{}
  if(!generico(t))return t;
  const nome=nomeArquivo(arquivo);if(nome)return nome;
  try{ /* nome sem sentido (WhatsApp): usa o maior texto da capa */
    const it=(await(await doc.getPage(1)).getTextContent()).items.filter(i=>i.str?.trim());
    const h=i=>Math.hypot(i.transform[2],i.transform[3]),m=Math.max(...it.map(h));
    const g=it.filter(i=>h(i)>m*.9).map(i=>i.str.trim()).join(" ").replace(/\s+/g," ");
    if(g.length>1&&g.length<90)return g;
  }catch{}
  return arquivo.replace(/\.+pdf$/i,"");
}
let importando=false;
async function adiciona(arqs){
  if(importando){avisa("Espere terminar de guardar os livros de antes.");return}
  importando=true;try{await importa([...arqs])}finally{importando=false}}
async function importa(arqs){
  let novos=0,rep=0,volta=0,cheio=false;const ruins=[],chegou=[];
  const repetido=async(l,blob)=>{if(!await banco(["arquivos"],"readonly",s=>s.count(l.id))){await banco(["arquivos"],"readwrite",s=>s.put(blob,l.id));novos++}else rep++};
  navigator.storage?.persist?.().catch(()=>{});
  for(let i=0;i<arqs.length;i++){
    const a=arqs[i];avisa(arqs.length>1?`Guardando ${i+1} de ${arqs.length}`:"Guardando o livro",null,0);
    let doc;
    try{
      const ja=livros.find(l=>l.arquivo===a.name&&l.tamanho===a.size);if(ja){await repetido(ja,new Blob([await a.arrayBuffer()],{type:"application/pdf"}));continue}
      const buf=await a.arrayBuffer(),blob=new Blob([buf],{type:"application/pdf"});
      doc=await abrePdf(buf);
      const igual=livros.find(l=>l.tamanho===a.size&&l.paginas===doc.numPages);if(igual){await repetido(igual,blob);continue}
      const v=(await doc.getPage(1)).getViewport({scale:1}),c=await pinta(doc,1,420,420*v.height/v.width);
      const l={id:crypto.randomUUID(),titulo:await titulo(doc,a.name),arquivo:a.name,tamanho:a.size,paginas:doc.numPages,prop:v.width/v.height,
        capa:await new Promise(r=>c.toBlob(r,"image/jpeg",.86)),estado:"novo",cat:"",marca:0,desde:Date.now()+i};
      const k=(cfg.pend||[]).findIndex(x=>mesmo(x,l)),dela=k>=0?cfg.pend[k]:null;if(dela)Object.assign(l,daCopia(dela));
      await banco(["livros","arquivos"],"readwrite",(s,f)=>{s.put(l);f.put(blob,l.id)});
      livros.push(l);if(dela){cfg.pend.splice(k,1);guardaCfg();volta++}if(!l.cat)chegou.push(l);novos++;mostra();
    }catch(e){console.error(e);
      if(e?.name==="QuotaExceededError"){cheio=true;break}
      ruins.push(e?.name==="PasswordException"?`${a.name} (tem senha)`:a.name)}
    finally{doc?.destroy()}
  }
  const p=[];
  if(novos)p.push(novos===1?"1 livro guardado":`${novos} livros guardados`);
  if(rep)p.push(rep===1?"1 já estava na biblioteca":`${rep} já estavam na biblioteca`);
  if(volta)p.push(volta===1?"o marcador e a categoria voltaram da cópia":`${volta} voltaram com marcador e categoria`);
  if(cheio)p.push("o telefone ficou sem espaço para o resto");
  if(ruins.length)p.push("não consegui abrir: "+ruins.join(", "));
  if(novos)aba("biblioteca");
  if(p.length)avisa(p.join("; ")+".",null,ruins.length||cheio?9000:3500);
  const q=chegou.length;if(q)escolheCat(chegou,{titulo:q===1?"Em qual categoria ele fica?":"Em qual categoria eles ficam?",texto:q===1?`${chegou[0].titulo} já está guardado.`:`${q} livros já estão guardados.`});
}

/* ---------- avisos e folha de opções ---------- */
let tAviso;
function avisa(t,acao,ms=4500){const a=$("#aviso");clearTimeout(tAviso);a.replaceChildren(el("span",{},t));
  if(acao)a.append(el("button",{onclick:()=>{a.hidden=true;acao[1]()}},acao[0]));
  a.hidden=false;if(ms)tAviso=setTimeout(()=>a.hidden=true,acao?Math.max(ms,7000):ms)}
const folha=$("#folha");
folha.onclick=e=>{if(e.target===folha)folha.close()};
/* o foco vai para o título, para o teclado não abrir sozinho */
function abreFolha(...f){folha.replaceChildren(...f.filter(Boolean));const h=folha.querySelector("h2");h.tabIndex=-1;h.autofocus=true;
  if(folha.open)h.focus();else folha.showModal();folha.scrollTop=0}

function opcoes(l){
  const it=(t,f,c="")=>el("button",{class:"item "+c,onclick:()=>{folha.close();f()}},el("span",{},t));
  abreFolha(el("h2",{},l.titulo),
    l.estado!=="lendo"&&it("Marcar como lendo",()=>estado(l,"lendo")),
    l.estado!=="lido"&&it("Marcar como lido",()=>estado(l,"lido")),
    l.estado!=="novo"&&it("Marcar como não lido",()=>estado(l,"novo")),
    l.marca>0&&it(`Tirar o marcador da página ${l.marca}`,async()=>{const m=l.marca;if(!await muda(l,()=>({marca:0})))return;mostra();avisa("Marcador retirado.",["Desfazer",async()=>{if(await muda(l,()=>({marca:m})))mostra()}])}),
    it(l.cat?"Mover para outra categoria":"Colocar em uma categoria",()=>escolheCat([l])),
    it("Salvar o PDF no telefone",()=>salvaPdf(l)),
    it("Mudar o título",()=>renomeia(l)),
    it("Apagar do aplicativo",()=>apaga(l),"perigo"));
}
function renomeia(l){
  const i=el("input",{type:"text",value:l.titulo,"aria-label":"Título"});
  const f=el("form",{onsubmit:async e=>{e.preventDefault();const t=i.value.trim();folha.close();if(t&&await muda(l,()=>({titulo:t})))mostra()}},el("h2",{},"Mudar o título"),i,
    el("div",{class:"botoes"},el("button",{type:"button",class:"leve",onclick:()=>folha.close()},"Cancelar"),el("button",{class:"ouro"},"Salvar título")));
  abreFolha(f);i.focus();i.select();
}
function apaga(l){abreFolha(el("h2",{},`Apagar ${l.titulo}?`),el("p",{},"O livro e o marcador saem do aplicativo. Se você já apagou o PDF do telefone, salve antes, porque esta pode ser a única cópia."),
  el("button",{class:"item",onclick:()=>{folha.close();salvaPdf(l)}},el("span",{},"Salvar o PDF no telefone")),
  el("div",{class:"botoes"},el("button",{class:"leve",onclick:()=>folha.close()},"Cancelar"),
  el("button",{class:"ouro",onclick:async()=>{folha.close();try{await banco(["livros","arquivos"],"readwrite",(s,f)=>{s.delete(l.id);f.delete(l.id)})}catch(e){console.error(e);avisa("Não consegui apagar o livro.");return}
    if(urls.has(l.id)){URL.revokeObjectURL(urls.get(l.id));urls.delete(l.id)}livros=livros.filter(x=>x!==l);mostra();avisa("Livro apagado.")}},"Apagar")))}
async function estado(l,e){
  const antes={estado:l.estado,marca:l.marca,mexido:l.mexido,fim:l.fim};
  if(!await muda(l,()=>({estado:e,mexido:Date.now(),...(e==="lido"?{fim:Date.now()}:{}),...(e==="lendo"?{}:{marca:0})})))return;
  mostra();if(leitura?.l===l)leitura.marcaMudou(antes.marca);
  avisa({lido:"Marcado como lido.",lendo:"Marcado como lendo.",novo:"Marcado como não lido."}[e],["Desfazer",async()=>{const m=l.marca;if(!await muda(l,()=>antes))return;mostra();if(leitura?.l===l)leitura.marcaMudou(m)}]);
}

/* ---------- categorias: cada uma é uma estante ---------- */
const chave=t=>(t||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const SEM="Sem categoria";
/* ordem escolhida pelo leitor; categoria sem livros deixa de existir */
function categorias(){const u=[...new Set(livros.map(l=>l.cat).filter(Boolean))],o=(cfg.cats||[]).filter(c=>u.includes(c));
  return[...o,...u.filter(c=>!o.includes(c)).sort((a,b)=>a.localeCompare(b,"pt-BR"))]}
const VOLUMES=[/guerra dos tronos/,/furia dos reis/,/tormenta de espadas/,/festim dos corvos/,/danca dos dragoes/];
function volume(l){const k=chave(l.titulo+" "+l.arquivo),i=VOLUMES.findIndex(r=>r.test(k));if(i>=0)return i+1;
  const m=chave(l.titulo).match(/\b(?:livro|volume|vol|tomo) (\d{1,2})\b/);return m?+m[1]:99}
/* primeira separação dos livros que já estavam no aplicativo */
const GELO="Crônicas de Gelo e Fogo",JOGOS="Jogos";
function palpite(t){const k=chave(t);
  if(/gelo e fogo|george r r martin|guerra dos tronos|furia dos reis|tormenta de espadas|festim dos corvos|danca dos dragoes|cavaleiro dos sete reinos/.test(k))return GELO;
  if(/bloodborne|dark souls|demon s souls|demons souls|elden ring|sekiro|lies of p\b|god of war/.test(k))return JOGOS;
  return""}
async function separa(){
  const falta=livros.filter(l=>l.cat===undefined);if(!falta.length)return;
  const duvida=[];
  for(const l of falta){
    const n=generico(l.titulo)&&nomeArquivo(l.arquivo)||l.titulo,c=palpite(n+" "+l.arquivo);
    if(c)await muda(l,()=>({titulo:n,cat:c}));else duvida.push([l,n])}
  mostra();
  for(const[l,n]of duvida){let doc,achou=""; /* o título não diz: procura nas primeiras páginas */
    try{const b=await banco(["arquivos"],"readonly",s=>s.get(l.id));doc=await abrePdf(await b.arrayBuffer());let t="";
      for(let k=1;k<=Math.min(8,doc.numPages);k++)t+=" "+(await(await doc.getPage(k)).getTextContent()).items.map(i=>i.str).join(" ");
      if(/gelo e fogo|george r r martin/.test(chave(t)))achou=GELO;
    }catch(e){console.error(e)}finally{doc?.destroy()}
    await muda(l,()=>({titulo:n,cat:l.cat||achou}))}
  mostra();
}
async function guardaEm(ls,c){
  c=c.replace(/\s+/g," ").trim().slice(0,60);
  const igual=categorias().find(x=>chave(x)===chave(c));if(igual)c=igual; /* "jogos" e "Jogos" são a mesma */
  const antes=new Map(ls.map(l=>[l,l.cat||""])),cs=categorias();
  if(!await muda(ls,()=>({cat:c})))return;
  if(c&&!cs.includes(c))cs.push(c);cfg.cats=cs;guardaCfg();mostra();
  avisa(ls.length===1?`${partes(ls[0])[0]} foi para ${c||SEM}.`:`${ls.length} livros foram para ${c||SEM}.`,["Desfazer",async()=>{if(await muda(ls,l=>({cat:antes.get(l)})))mostra()}]);
}
/* folha usada nos três pontos e logo depois de adicionar */
function escolheCat(ls,{titulo,texto,um}={}){
  const atual=ls.length===1&&!um?ls[0].cat:null,cs=categorias();
  const vai=c=>{folha.close();guardaEm(ls,c).then(()=>um?.())};
  const i=el("input",{type:"text",maxlength:60,placeholder:"Nome da categoria nova","aria-label":"Nome da categoria nova",enterkeyhint:"done"});
  abreFolha(el("h2",{},titulo||"Mover para qual categoria?"),texto&&el("p",{},texto),
    ...cs.map(c=>el("button",{class:"item","aria-current":c===atual?"true":null,onclick:()=>vai(c)},el("span",{},c),el("span",{},c===atual?"Está aqui":String(livros.filter(l=>l.cat===c).length)))),
    atual&&el("button",{class:"item",onclick:()=>vai("")},el("span",{},"Tirar da categoria")),
    el("form",{class:"nova",onsubmit:e=>{e.preventDefault();if(i.value.trim())vai(i.value);else i.focus()}},el("h3",{},"Criar uma categoria"),el("div",{},i,el("button",{class:"ouro"},"Criar"))),
    ls.length>1&&el("button",{class:"item",onclick:()=>{folha.close();umPorUm(ls)}},el("span",{},"Escolher separado para cada livro")),
    um&&el("button",{class:"item",onclick:()=>{folha.close();um()}},el("span",{},"Deixar este sem categoria")));
}
function umPorUm(ls,k=0){if(k>=ls.length)return;escolheCat([ls[k]],{titulo:partes(ls[k])[0],texto:`Livro ${k+1} de ${ls.length}. Em qual categoria ele fica?`,um:()=>umPorUm(ls,k+1)})}
function opcoesCat(c){
  const cs=categorias(),k=cs.indexOf(c);
  const move=d=>{folha.close();cs.splice(k,1);cs.splice(k+d,0,c);cfg.cats=cs;guardaCfg();mostra()};
  const i=el("input",{type:"text",maxlength:60,value:c,"aria-label":"Nome da categoria"});
  abreFolha(el("form",{class:"nova",onsubmit:async e=>{e.preventDefault();const n=i.value.replace(/\s+/g," ").trim();folha.close();if(!n||n===c)return;
      const alvo=cs.find(x=>x!==c&&chave(x)===chave(n))||n;
      if(!await muda(livros.filter(l=>l.cat===c),()=>({cat:alvo})))return;
      cfg.cats=[...new Set(cs.map(x=>x===c?alvo:x))];guardaCfg();mostra()}},el("h2",{},"Nome da categoria"),el("div",{},i,el("button",{class:"ouro"},"Salvar"))),
    k>0&&el("button",{class:"item",onclick:()=>move(-1)},el("span",{},"Subir esta estante")),
    k<cs.length-1&&el("button",{class:"item",onclick:()=>move(1)},el("span",{},"Descer esta estante")));
}
/* tábua grossa com o nome talhado */
const letreiro=c=>{const n=c||SEM,t=n.length>13?"longo":"";
  return el(c?"button":"div",{class:"letreiro",...(c?{"aria-label":`Opções da categoria ${n}`,onclick:()=>opcoesCat(c)}:{})},el("span",{class:"talho "+t},n))};

/* ---------- cópia de segurança ---------- */
const CAMPOS=["titulo","arquivo","tamanho","paginas","estado","cat","marca","mexido","fim","desde"];
/* o mesmo PDF pode voltar com outro nome: tamanho e páginas identificam */
const mesmo=(a,b)=>a.paginas===b.paginas&&(a.tamanho===b.tamanho||a.arquivo===b.arquivo);
const nomeLimpo=t=>t.replace(/[\\/:*?"<>|#&%]+/g," ").replace(/\s+/g," ").trim().slice(0,90)||"Livro";
function baixa(blob,nome){const u=URL.createObjectURL(blob),a=el("a",{href:u,download:nome});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}
async function salvaPdf(l){
  try{const b=await banco(["arquivos"],"readonly",s=>s.get(l.id));if(!b)throw new Error("arquivo ausente");
    baixa(b,nomeLimpo(l.titulo)+".pdf");avisa("O PDF foi enviado para os downloads do telefone.")}
  catch(e){console.error(e);avisa("Não consegui salvar o PDF deste livro.")}}
function guardaCopia(){
  const d=new Date(),dia=[d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,"0")).join("-");
  const ls=[...livros,...(cfg.pend||[])].map(l=>Object.fromEntries(CAMPOS.map(c=>[c,l[c]])));
  baixa(new Blob([JSON.stringify({app:"meus-livros",versao:1,quando:d.toISOString(),cats:categorias(),livros:ls},null,1)],{type:"application/json"}),`Meus Livros copia ${dia}.json`);
  cfg.copia=Date.now();guardaCfg();avisa("Cópia criada nos downloads do telefone. Mande para o Drive para ficar segura.",null,8000);
}
/* o arquivo vem de fora: só entra o que tem a forma certa */
function leCopia(t){
  const j=JSON.parse(t);if(j?.app!=="meus-livros"||!Array.isArray(j.livros))throw new Error("não é uma cópia");
  const n=(v,m=1e15)=>Number.isFinite(v)?Math.min(m,Math.max(0,Math.floor(v))):0,tx=(v,m)=>typeof v==="string"?v.replace(/\s+/g," ").trim().slice(0,m):"";
  const ls=j.livros.slice(0,5000).filter(l=>l&&tx(l.titulo,300)&&n(l.paginas)).map(l=>({titulo:tx(l.titulo,300),arquivo:typeof l.arquivo==="string"?l.arquivo.slice(0,300):"",tamanho:n(l.tamanho),paginas:n(l.paginas),
    estado:["novo","lendo","lido"].includes(l.estado)?l.estado:"novo",cat:tx(l.cat,60),marca:n(l.marca,n(l.paginas)),mexido:n(l.mexido),fim:n(l.fim),desde:n(l.desde)}));
  return{quando:new Date(j.quando),cats:(Array.isArray(j.cats)?j.cats:[]).map(c=>tx(c,60)).filter(Boolean),livros:ls}}
const daCopia=c=>({titulo:c.titulo,estado:c.estado,cat:c.cat,marca:c.marca,mexido:c.mexido,fim:c.fim});
async function restaura(arq){
  let c;try{if(arq.size>5e6)throw new Error("grande demais");c=leCopia(await arq.text())}
  catch(e){console.error(e);avisa("Este arquivo não é uma cópia do Meus Livros. O nome dela começa com Meus Livros copia.",null,8000);return}
  const resto=[...c.livros],pares=[];
  for(const l of livros){const k=resto.findIndex(x=>mesmo(x,l));if(k>=0)pares.push([l,resto.splice(k,1)[0]])}
  const quando=isNaN(c.quando)?"":` de ${c.quando.toLocaleDateString("pt-BR")}`;
  abreFolha(el("h2",{},"Restaurar esta cópia?"),
    el("p",{},pares.length?`Marcadores, categorias e títulos de ${pares.length===1?"1 livro":pares.length+" livros"} voltam a ser os da cópia${quando}.`:`Nenhum livro da cópia${quando} está no aplicativo agora.`),
    resto.length&&el("p",{},`${resto.length===1?"1 livro da cópia não está":resto.length+" livros da cópia não estão"} aqui. Quando você adicionar o PDF, o marcador e a categoria voltam junto.`),
    el("div",{class:"botoes"},el("button",{class:"leve",onclick:()=>folha.close()},"Cancelar"),el("button",{class:"ouro",onclick:async()=>{
      folha.close();const antes=new Map(pares.map(([l])=>[l,{...l}])),cats=cfg.cats,pend=cfg.pend,de=new Map(pares);
      if(!await muda(pares.map(p=>p[0]),l=>daCopia(de.get(l))))return;
      cfg.cats=[...new Set([...c.cats,...(cats||[])])];cfg.pend=resto;const ok=guardaCfg();mostra();
      avisa(ok?"Cópia restaurada.":"Os livros daqui foram restaurados, mas faltou espaço para lembrar dos que não estão aqui.",["Desfazer",async()=>{if(await muda([...antes.keys()],l=>antes.get(l))){cfg.cats=cats;cfg.pend=pend;guardaCfg();mostra()}}],9000);
    }},"Restaurar")));
}
async function abreCopia(){
  const firme=await navigator.storage?.persisted?.().catch(()=>false);
  const it=(t,f)=>el("button",{class:"item",onclick:()=>{folha.close();f()}},el("span",{},t));
  abreFolha(el("h2",{},"Cópia de segurança"),
    el("p",{},"A cópia guarda marcadores, categorias, títulos e quais livros você leu. Os PDFs não vão nela: salve cada um pelos três pontinhos do livro."),
    el("p",{},cfg.copia?`Última cópia: ${new Date(cfg.copia).toLocaleDateString("pt-BR")}.`:"Você ainda não fez nenhuma cópia."),
    !firme&&el("p",{},"O navegador ainda não garantiu este espaço. Se o telefone ficar cheio, ele pode apagar os livros, então vale manter a cópia em dia."),
    it("Guardar uma cópia agora",guardaCopia),it("Restaurar uma cópia",()=>$("#copia").click()));
}

/* ---------- início e biblioteca ---------- */
const MAIS='<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
const botaoAdd=()=>el("button",{class:"ouro",onclick:()=>$("#arquivos").click()},svg(MAIS),"Adicionar livros");
const partes=l=>{const m=l.titulo.match(/^(.{2,40}?)(?::\s+|\s+[-–]\s+)(.+)$/);return m?[m[1],m[2][0].toUpperCase()+m[2].slice(1)]:[l.titulo,""]};
/* quando o título começa com o nome da coleção, a etiqueta mostra o do volume */
const curto=l=>{const[a,b]=partes(l),k=chave(a),c=chave(l.cat);return b&&c&&(k.includes(c)||c.includes(k))?b.replace(/^(livro|volume|vol\.?)\s*\w+\s*[-–:.]\s*/i,"")||a:a};
const situacao=l=>l.estado==="lido"?"Lido":l.estado==="lendo"?(l.marca?`Lendo, pág. ${l.marca}`:"Lendo"):`${l.paginas} páginas`;
function capa(l){const u=capaUrl(l);
  return el("button",{class:"capa "+l.estado,style:`--prop:${Math.min(1,Math.max(.6,l.prop||.707))}`,"aria-label":`Abrir ${l.titulo}`,onclick:()=>le(l)},u?el("img",{src:u,alt:""}):null,l.estado==="lido"?el("span",{class:"selo"},svg(VISTO)):null)}
/* o livro fica em pé na estante; a etiqueta fica na madeira e abre as opções */
const cartao=l=>el("div",{class:"livro"},el("div",{class:"vao"},capa(l)),
  el("button",{class:"etiqueta "+l.estado,"aria-label":`Opções de ${l.titulo}`,onclick:()=>opcoes(l)},el("span",{class:"nome"},curto(l)),el("span",{class:"info"},situacao(l)),svg(PONTOS)));
const porTitulo=(a,b)=>partes(a)[0].localeCompare(partes(b)[0],"pt-BR",{numeric:true})||a.titulo.localeCompare(b.titulo,"pt-BR",{numeric:true});
/* a ordem das estantes, depois a dos volumes, depois o título */
const porEstante=()=>{const cs=categorias(),p=l=>{const i=cs.indexOf(l.cat);return i<0?cs.length:i};return(a,b)=>p(a)-p(b)||volume(a)-volume(b)||porTitulo(a,b)};
const colunas=()=>Math.max(2,Math.min(7,Math.floor((Math.min(innerWidth,960)-8)/112)));
const prateleira=(ls,n)=>el("div",{class:"prateleira",style:`--n:${n}`},...ls.map(cartao));
const secao=(t,q,cor)=>el("h2",{class:"secao",style:`--cor:${cor}`},t,el("span",{},String(q)));
const corrida=ls=>el("div",{class:"corrida"},el("div",{class:"prateleira solta"},...ls.map(cartao)));

function mostra(){
  const lendo=livros.filter(l=>l.estado==="lendo").sort((a,b)=>(b.mexido||0)-(a.mexido||0)),
        lidos=livros.filter(l=>l.estado==="lido").sort((a,b)=>(b.fim||0)-(a.fim||0)),
        novos=livros.filter(l=>l.estado==="novo").sort(porEstante());
  const i=$("#inicio"),b=$("#biblioteca");
  /* início */
  const f=[el("div",{class:"cena"},el("h1",{},"Meus Livros"))];
  if(!livros.length)f.push(el("div",{class:"vazio"},el("p",{},"Escolha os PDFs que estão no seu telefone. Eles ficam guardados aqui e abrem sem internet."),botaoAdd()));
  else{
    if(lendo.length){const l=lendo[0],[n,sub]=partes(l),pc=Math.round(l.marca/l.paginas*100)||0,u=capaUrl(l);
      f.push(el("section",{class:"agora"},u&&el("img",{class:"clima",src:u,alt:""}),capa(l),el("div",{},el("p",{class:"rotulo"},"Lendo agora"),el("h2",{},n),sub&&el("p",{class:"sub"},sub),
        el("div",{class:"trilho"},el("i",{style:`width:${pc}%`})),el("p",{class:"conta"},l.marca?`Página ${l.marca} de ${l.paginas}`:"Sem marcador ainda"),
        el("button",{class:"ouro",onclick:()=>le(l)},l.marca?"Continuar":"Começar"))));
      if(lendo.length>1)f.push(secao("Também lendo",lendo.length-1,"#ff7a5c"),corrida(lendo.slice(1)));
    }else f.push(el("div",{class:"vazio"},el("p",{},"Nenhum livro em leitura. Abra um deles e toque em Marcar página para ele aparecer aqui em destaque.")));
    f.push(secao("Lidos",lidos.length,"#4fd08d"),lidos.length?corrida(lidos):el("p",{class:"nota"},"Quando você terminar um livro, ele vem para esta estante."));
    if(novos.length)f.push(secao("Para ler",novos.length,"#6cb6ff"),corrida(novos));
  }
  const rol=[...i.querySelectorAll(".corrida")].map(x=>x.scrollLeft);
  i.replaceChildren(...f);i.querySelectorAll(".corrida").forEach((x,k)=>x.scrollLeft=rol[k]||0);
  /* biblioteca */
  const fs={todos:["Todos",livros],lendo:["Lendo",lendo],lidos:["Lidos",lidos],novos:["Para ler",novos]};
  const lista=[...fs[filtro][1]].sort(porEstante()),rolou=b.querySelector(".filtros")?.scrollLeft||0,n=colunas(),estantes=[];
  for(const c of[...categorias(),""]){const ls=lista.filter(l=>(l.cat||"")===c),filas=[];if(!ls.length)continue;
    for(let k=0;k<ls.length;k+=n)filas.push(prateleira(ls.slice(k,k+n),n));
    estantes.push(el("section",{class:"estante"},letreiro(c),...filas))}
  b.replaceChildren(el("div",{class:"cena baixa"},el("h1",{},"Biblioteca"),el("button",{class:"maisTopo","aria-label":"Adicionar livros",onclick:()=>$("#arquivos").click()},svg(MAIS))),
    el("div",{class:"filtros"},...Object.entries(fs).map(([k,[t,x]])=>el("button",{class:"f-"+k,"aria-pressed":String(k===filtro),onclick:()=>{filtro=k;mostra()}},t,el("b",{},String(x.length))))),
    ...estantes.length?estantes:[el("div",{class:"vazio"},el("p",{},livros.length?"Nenhum livro aqui por enquanto.":"Sua estante está vazia. Escolha os PDFs que estão no telefone."))],
    el("div",{class:"mais"},botaoAdd(),el("button",{class:"leve",onclick:abreCopia},"Cópia de segurança")));
  b.querySelector(".filtros").scrollLeft=rolou;
}
let nCol=colunas();addEventListener("resize",()=>{if(colunas()!==nCol){nCol=colunas();mostra()}});
function aba(a){for(const m of["inicio","biblioteca"])$("#"+m).hidden=m!==a;
  document.querySelectorAll("#abas button").forEach(x=>x.dataset.aba===a?x.setAttribute("aria-current","page"):x.removeAttribute("aria-current"));scrollTo(0,0)}
document.querySelectorAll("#abas button").forEach(x=>x.onclick=()=>aba(x.dataset.aba));
$("#arquivos").onchange=e=>{const f=[...e.target.files];e.target.value="";if(f.length)adiciona(f)};
$("#copia").onchange=e=>{const f=e.target.files[0];e.target.value="";if(f)restaura(f)};

/* ---------- leitura ---------- */
const cv=$("#livro"),leitor=$("#leitor"),regua=$("#regua");
let tela,leitura=null,abrindo=false;
const cfg=(()=>{try{return JSON.parse(localStorage.getItem("meus-livros"))||{}}catch{return{}}})();
const guardaCfg=()=>{try{localStorage.setItem("meus-livros",JSON.stringify(cfg));return true}catch(e){console.error(e);return false}};
const calmo=matchMedia("(prefers-reduced-motion:reduce)");
const pinca=(v,a,b)=>Math.min(b,Math.max(a,v));

class Leitura{
  constructor(l,doc,prop){
    this.l=l;this.doc=doc;this.N=doc.numPages;this.prop=prop;this.cur=pinca(l.marca||1,1,this.N);
    this.folhas=new Map();this.z=1;this.tx=this.ty=0;this.dobra=null;this.vivo=true;this.fitas=new Map();
    if(l.marca)this.fitas.set(l.marca,1);
    this.mede();
  }
  mede(){
    const w=leitor.clientWidth,h=leitor.clientHeight,d=Math.min(devicePixelRatio||1,3);this.vw=w;this.vh=h;this.dpr=d;
    cv.width=Math.round(w*d);cv.height=Math.round(h*d);
    this.dupla=w>h*1.15&&this.N>1;
    const mx=this.dupla?14:7,my=8,larg=(w-mx*2)/(this.dupla?2:1),alt=h-my*2;
    const W=Math.min(larg,alt*this.prop),H=W/this.prop;
    this.W=W;this.H=H;this.ox=this.dupla?w/2:(w-W)/2;this.oy=(h-H)/2;
    const pw=Math.round(Math.min(W*d,1500));
    if(pw!==this.pw){this.pw=pw;this.ph=Math.round(pw/this.prop);this.esquece()}
    if((h<480)!==this.baixo){this.baixo=h<480;leitor.classList.toggle("limpo",this.baixo)}this.z=1;this.tx=this.ty=0;this.dobra=null;this.carrega();
  }
  esquece(){this.folhas.clear();tela.limpa()}
  /* páginas à vista para uma posição */
  vis(n){if(!this.dupla)return{L:0,R:n};const s=n>>1;return{L:2*s,R:2*s+1}}
  passo(n,d){if(!this.dupla){const m=n+d;return m>=1&&m<=this.N?m:0}
    const s=(n>>1)+d;return s<0||2*s>this.N?0:Math.max(1,2*s)}
  carrega(){
    const quer=[],v=n=>{if(!n)return;const{L,R}=this.vis(n);for(const p of[R,L])if(p>=1&&p<=this.N&&!quer.includes(p))quer.push(p)};
    v(this.cur);const a=this.passo(this.cur,1),b=this.passo(this.cur,-1);v(a);v(b);if(a)v(this.passo(a,1));
    for(const n of[...this.folhas.keys()])if(!quer.includes(n)){this.folhas.delete(n);tela.tira(n);this.doc.getPage(n).then(p=>p.cleanup()).catch(()=>{})}
    this.quer=quer;this.fila();
  }
  async fila(){
    if(this.ocupado)return;this.ocupado=true;
    try{while(this.vivo){
      const n=this.quer.find(n=>!this.folhas.has(n));if(!n)break;
      const pw=this.pw;let c;
      try{c=await pinta(this.doc,n,this.pw,this.ph)}catch(e){if(!this.vivo)break;console.error(e);c=document.createElement("canvas");c.width=c.height=8;const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,8,8)}
      if(!this.vivo)break;if(pw!==this.pw||!this.quer.includes(n))continue;
      this.folhas.set(n,{c,escura:Leitura.escura(c)});this.sobe(n);
    }}finally{this.ocupado=false}
  }
  /* capas e páginas ilustradas escuras não são invertidas no modo noite */
  static escura(c){const p=document.createElement("canvas");p.width=p.height=16;const x=p.getContext("2d",{willReadFrequently:true});x.drawImage(c,0,0,16,16);
    const d=x.getImageData(0,0,16,16).data;let s=0;for(let i=0;i<d.length;i+=4)s+=d[i]*.3+d[i+1]*.59+d[i+2]*.11;return s/256<150}
  sobe(n){
    const f=this.folhas.get(n);if(!f)return;let c=f.fino||f.c;const k=this.fitas.get(n);
    if(k){const o=c;c=document.createElement("canvas");c.width=o.width;c.height=o.height;const x=c.getContext("2d",{alpha:false});x.drawImage(o,0,0);
      const w=c.width*.056,X=c.width*.905,h=c.width*.19*k,g=x.createLinearGradient(X,0,X+w,0);
      g.addColorStop(0,"#9f1c32");g.addColorStop(.35,"#c42a41");g.addColorStop(.7,"#d63d53");g.addColorStop(1,"#a82036");
      x.shadowColor="#0006";x.shadowBlur=w*.3;x.shadowOffsetX=w*.08;x.shadowOffsetY=w*.1;x.fillStyle=g;
      x.beginPath();x.moveTo(X,-w);x.lineTo(X+w,-w);x.lineTo(X+w,h);x.lineTo(X+w/2,h-w*.45);x.lineTo(X,h);x.fill()}
    tela.poe(n,c,f.escura);this.suja();
  }
  suja(){if(this.raf)return;this.raf=requestAnimationFrame(()=>{this.raf=0;if(this.vivo)this.desenha()})}
  desenha(){
    const{L,R}=this.vis(this.cur),d=this.dobra;let A=R,B=0,C=0,E=L;
    if(d){
      const de=d.sentido>0?this.vis(this.cur):this.vis(d.alvo),pa=d.sentido>0?this.vis(d.alvo):this.vis(this.cur);
      A=de.R;C=pa.R;B=this.dupla?pa.L:0;E=de.L;
    }
    const resto=1-(this.cur-1)/Math.max(1,this.N-1),pm=Math.min(this.dupla?9:5,1+this.N/14);
    tela.desenha({W:this.W,H:this.H,ox:this.ox,oy:this.oy,z:this.z,tx:this.tx,ty:this.ty,dpr:this.dpr,tom:cfg.tom||0,dupla:this.dupla,
      pilhaE:this.dupla?pm*(1-resto):0,pilhaD:pm*resto,A,B,C,L:E,total:this.N,Rmax:this.Rm(),dobra:d&&this.geo(d)});
  }
  Rm(){return this.W*.13}
  /* do ponto puxado à linha da dobra */
  geo(d){
    const W=this.W,H=this.H,gx=W,gy=d.gy;let x=d.x,y=d.y;
    if(this.dupla)for(let i=0;i<3;i++)for(const sy of[0,H]){const r=Math.hypot(gx,gy-sy),q=Math.hypot(x,y-sy);if(q>r){x*=r/q;y=sy+(y-sy)*r/q}}
    let vx=gx-x,vy=gy-y;const ax=Math.abs(vx),lim=ax*Math.min(.55,ax*2.2/H); /* a inclinação some junto com a dobra, para o canto fechar aos poucos */vy=pinca(vy,-lim,lim);
    const D=Math.hypot(vx,vy);if(D<1)return null; /* folha de volta ao lugar: sem dobra, a página é desenhada plana */
    const n=[vx/D,vy/D];
    let R=Math.min(this.Rm(),D/Math.PI*.8);if(this.dupla)R=Math.min(R,Math.max(0,2*W-D)*.35);
    const dg=Math.min(D,(D+Math.PI*R)/2);
    return{n,R:Math.max(R,.05),pt:[gx-n[0]*dg,gy-n[1]*dg]};
  }
  fimX(){return this.dupla?-this.W:-this.W-2*this.ox-this.Rm()*Math.PI-20}
  comeca(sentido,gy){
    if(this.dobra?.anima)this.termina();
    const alvo=this.passo(this.cur,sentido);if(!alvo)return false;
    this.unzoom();
    this.dobra={sentido,alvo,gy,y:gy,x:sentido>0?this.W:this.fimX()};return true;
  }
  puxa(dx,y){const d=this.dobra;if(!d||d.anima)return;const f=this.fimX(),T=this.W-f;
    d.x=d.sentido>0?pinca(this.W+dx*T/d.curso,f,this.W):pinca(f+dx*T/d.curso,f,this.W);d.y=y;this.suja()}
  solta(vai,ms=620,arco=0){
    const d=this.dobra;if(!d)return;const f=this.fimX(),x0=d.x,y0=d.y,x1=(d.sentido>0)===vai?f:this.W;
    if(calmo.matches)ms=1;else ms*=Math.max(.35,Math.min(1,Math.abs(x1-x0)/(this.W-f)*1.1));
    const t0=performance.now();d.anima=true;d.vai=vai;
    const q=t=>{if(this.dobra!==d||!this.vivo)return;const k=Math.min(1,Math.max(0,(t-t0)/ms)),e=arco?(k<.5?2*k*k:1-(2-2*k)**2/2):1-(1-k)**2.2;
      d.x=x0+(x1-x0)*e;d.y=y0+(d.gy-y0)*e-arco*Math.sin(Math.PI*e);
      if(k<1){this.desenha();requestAnimationFrame(q)}else this.termina()};
    requestAnimationFrame(q);
  }
  termina(){const d=this.dobra;this.dobra=null;if(d&&d.vai)this.vai(d.alvo);else this.suja()}
  vira(s){if(!this.comeca(s,this.H*.86)){if(s>0)this.fim();return}this.solta(true,680,this.H*.13)}
  vai(n,pulo){this.cur=pinca(n,1,this.N);this.unzoom();this.carrega();this.suja();this.barras();if(!pulo&&this.ultima())this.fim()}
  /* ir longe de uma vez: sempre dá para voltar */
  salta(n){
    this.termina();const de=this.cur;this.vai(n,true);const v=this.vis(this.cur);
    if(v.R===de||v.L===de||Math.abs(this.cur-de)<2)return;
    avisa(`Você foi para a página ${this.cur}.`,[`Voltar para a ${de}`,()=>{if(this.vivo){this.termina();this.vai(de,true)}}],12000)}
  ultima(){return !this.passo(this.cur,1)}
  fim(){if(this.l.estado!=="lido")avisa("Você chegou ao fim do livro.",["Marcar como lido",()=>estado(this.l,"lido")],12000)}
  /* zoom */
  unzoom(){if(this.z===1&&!this.finos)return;this.z=1;this.tx=this.ty=0;this.finos=false;for(const[n,f]of this.folhas)if(f.fino){f.fino=null;this.sobe(n)}this.suja()}
  amplia(z,x,y){z=pinca(z,1,5);this.tx=x-(x-this.tx)*z/this.z;this.ty=y-(y-this.ty)*z/this.z;this.z=z;this.prende();this.suja()}
  prende(){const z=this.z,x0=(this.dupla?this.ox-this.W:this.ox)*z,w=this.W*(this.dupla?2:1)*z,y0=this.oy*z,h=this.H*z;
    const p=(t,a,t0,v)=>t0<=v?(v-t0)/2-a:pinca(t,v-a-t0,-a);
    this.tx=p(this.tx,x0,w,this.vw);this.ty=p(this.ty,y0,h,this.vh)}
  async nitido(){
    if(this.z<1.05){this.unzoom();return}
    const z=this.z,{L,R}=this.vis(this.cur),e=Math.min(z,Math.sqrt(11e6/(this.pw*this.ph)),tela.max/this.pw,tela.max/this.ph);
    this.finos=true;
    for(const n of[R,L]){const f=this.folhas.get(n);if(!f||n<1)continue;
      const c=await pinta(this.doc,n,this.pw*e,this.ph*e).catch(()=>null);
      if(!c||!this.vivo||this.z!==z||this.folhas.get(n)!==f)return;f.fino=c;this.sobe(n)}
  }
  /* marcador */
  async marca(){
    this.termina(); /* a folha ainda virando conta como virada */
    const l=this.l,antes={marca:l.marca,estado:l.estado,mexido:l.mexido},v=this.vis(this.cur),n=this.dupla?Math.max(1,v.L):this.cur,tira=this.marcada();
    if(!await muda(l,()=>tira?{marca:0}:{marca:n,estado:"lendo",mexido:Date.now()}))return;
    if(this.vivo)this.marcaMudou(antes.marca);mostra();
    if(tira)avisa("Marcador retirado.",["Desfazer",()=>this.volta(antes)]);
    else if(antes.marca)avisa(`Marcador passou da página ${antes.marca} para a ${n}.`,["Desfazer",()=>this.volta(antes)]);else avisa(`Página ${n} marcada.`,null,2500);
  }
  async volta(a){const m=this.l.marca;if(!await muda(this.l,()=>a))return;mostra();if(this.vivo)this.marcaMudou(m)}
  marcada(){const m=this.l.marca;if(!m)return false;const{L,R}=this.vis(this.cur);return m===R||m===L}
  marcaMudou(velha){
    const m=this.l.marca;if(velha&&velha!==m){this.fitas.delete(velha);this.sobe(velha)}
    if(m&&!this.fitas.has(m)){const t0=performance.now(),ms=calmo.matches?1:380;
      const q=t=>{if(!this.vivo||this.l.marca!==m)return;const k=Math.min(1,Math.max(.01,(t-t0)/ms));this.fitas.set(m,1-(1-k)**3);this.sobe(m);if(k<1)requestAnimationFrame(q)};q(t0)}
    this.barras();
  }
  barras(){
    const{L,R}=this.vis(this.cur),l=this.l;regua.max=this.N;regua.value=this.cur;regua.style.setProperty("--p",(this.cur-1)/Math.max(1,this.N-1)*100+"%");
    $("#lPag").textContent=this.dupla&&L>0&&R<=this.N?`${L} e ${R} de ${this.N}`:`${this.dupla&&L>0?L:this.cur} de ${this.N}`;
    const m=this.marcada(),b=$("#marcar");b.classList.toggle("posta",m);b.lastElementChild.textContent=m?"Marcada":l.marca?"Marcar":"Marcar página";b.setAttribute("aria-pressed",m);
    const i=$("#irMarca");i.hidden=!l.marca||m;i.textContent=`Ir para a ${l.marca}`;i.setAttribute("aria-label",`Ir para o marcador, página ${l.marca}`);
  }
  fecha(){this.vivo=false;tela?.limpa();this.doc.destroy()}
}

let trava;
async function acesa(){try{if(leitura&&document.visibilityState==="visible")trava=await navigator.wakeLock?.request("screen")}catch{}}
document.addEventListener("visibilitychange",acesa);

async function le(l){
  if(abrindo||leitura)return;abrindo=true;let doc;$("#aviso").hidden=true;
  try{
    const blob=await banco(["arquivos"],"readonly",s=>s.get(l.id));if(!blob)throw new Error("arquivo ausente");
    doc=await abrePdf(await blob.arrayBuffer());
    /* a proporção vem de uma página do miolo: capas às vezes têm outro tamanho */
    const v=(await doc.getPage(Math.min(3,doc.numPages))).getViewport({scale:1});
    leitor.hidden=false;leitor.classList.toggle("limpo",innerHeight<480);document.body.classList.add("lendoAgora");$("#app").inert=true;
    tela??=new Tela(cv,()=>{for(const n of leitura?.folhas.keys()||[])leitura.sobe(n);leitura?.suja()});
    $("#lTitulo").textContent=partes(l)[0];leitura=new Leitura(l,doc,v.width/v.height);tela.madeira("arte/mesa.webp").then(()=>leitura?.suja());leitura.barras();leitura.suja();
    history.pushState({leitor:1},"");acesa();cv.focus({preventScroll:true});$("#gestos").hidden=!!cfg.dica;
  }catch(e){console.error(e);doc?.destroy();leitor.hidden=true;$("#app").inert=false;document.body.classList.remove("lendoAgora");avisa(e?.message==="arquivo ausente"||e?.name==="InvalidPDFException"?"O PDF deste livro não está mais guardado aqui. Adicione o mesmo PDF de novo: o marcador continua.":"Não consegui abrir agora. Feche o aplicativo e abra de novo. Seu livro continua guardado, não precisa apagar.",null,12000)}
  abrindo=false;
}
function fechaLeitura(){
  if(!leitura)return;if(leitura.dobra?.anima)leitura.termina();const r=leitura,n=r.cur,l=r.l,solta=!r.marcada()&&n>1&&l.estado!=="lido";
  r.fecha();leitura=null;leitor.hidden=true;$("#app").inert=false;document.body.classList.remove("lendoAgora");trava?.release?.().catch(()=>{});trava=null;if(folha.open)folha.close();$("#aviso").hidden=true;mostra();
  /* nada é salvo sozinho: só lembra que dá para marcar */
  if(solta)avisa(`Você saiu na página ${n} sem marcar.`,["Marcar",async()=>{if(!await muda(l,()=>({marca:n,estado:"lendo",mexido:Date.now()})))return;mostra();avisa(`Página ${n} marcada.`,null,2500)}],9000);
}
addEventListener("popstate",fechaLeitura);
$("#sair").onclick=()=>history.back();
$("#marcar").onclick=()=>leitura?.marca();
$("#irMarca").onclick=()=>leitura?.salta(leitura.l.marca);
$("#entendi").onclick=()=>{$("#gestos").hidden=true;cfg.dica=1;guardaCfg()};
regua.oninput=()=>{const n=+regua.value;$("#lPag").textContent=`${n} de ${regua.max}`;regua.style.setProperty("--p",(n-1)/Math.max(1,regua.max-1)*100+"%")};
regua.onchange=()=>leitura?.salta(+regua.value);
$("#bTom").onclick=()=>{cfg.tom=((cfg.tom||0)+1)%3;guardaCfg();leitura?.suja();avisa(["Página branca","Página sépia","Página escura"][cfg.tom],null,1400)};
$("#lPag").onclick=$("#bSumario").onclick=async()=>{
  const r=leitura;if(!r)return;const itens=[];
  try{const anda=async(o,nv)=>{for(const i of o||[]){if(itens.length>=3000)return;let d=i.dest;try{if(typeof d==="string")d=await r.doc.getDestination(d);
      if(d){const p=typeof d[0]==="number"?d[0]:await r.doc.getPageIndex(d[0]);itens.push([i.title,p+1,nv])}}catch{}await anda(i.items,nv+1)}};
    await anda(await r.doc.getOutline(),0)}catch{}
  if(leitura!==r)return;
  const i=el("input",{type:"text",inputmode:"numeric",enterkeyhint:"go","aria-label":"Número da página",placeholder:`Página, de 1 a ${r.N}`});
  const topo=el("form",{class:"irPara",onsubmit:e=>{e.preventDefault();const n=parseInt(i.value);if(!n){i.focus();return}folha.close();r.salta(n)}},el("h2",{},"Ir para"),el("div",{},i,el("button",{class:"ouro"},"Ir")));
  if(!itens.length){abreFolha(topo,el("p",{class:"semSumario"},"Este PDF não traz sumário."));return}
  let at=-1;itens.forEach((x,k)=>{if(x[1]<=r.cur)at=k});
  abreFolha(topo,...itens.map(([t,p,nv],k)=>el("button",{class:"item",style:nv?`padding-left:${nv*18+(k===at?14:0)}px`:null,"aria-current":k===at?"true":null,onclick:()=>{folha.close();r.salta(p)}},el("span",{},t),el("span",{},String(p)))));
  folha.querySelector("[aria-current]")?.scrollIntoView({block:"center"});
};

/* toques: arrastar vira a folha, lados viram, centro mostra ou esconde as barras, pinça e toque duplo ampliam */
const dedos=new Map();let g=null,tToque=0,ultToque=0;
cv.onpointerdown=e=>{const r=leitura;if(!r)return;cv.setPointerCapture(e.pointerId);dedos.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(dedos.size===2){if(r.dobra&&!r.dobra.anima)r.solta(false);const[a,b]=[...dedos.values()];g={tipo:"pinca",d:Math.hypot(a.x-b.x,a.y-b.y),z:r.z,mx:(a.x+b.x)/2,my:(a.y+b.y)/2};return}
  if(dedos.size===1)g={tipo:"?",x:e.clientX,y:e.clientY,t:e.timeStamp,ux:e.clientX,ut:e.timeStamp,v:0}};
cv.onpointermove=e=>{const r=leitura,p=dedos.get(e.pointerId);if(!r||!p||!g)return;const ax=p.x,ay=p.y;p.x=e.clientX;p.y=e.clientY;
  if(g.tipo==="pinca"){if(dedos.size<2)return;const[a,b]=[...dedos.values()],mx=(a.x+b.x)/2,my=(a.y+b.y)/2;r.tx+=mx-g.mx;r.ty+=my-g.my;g.mx=mx;g.my=my;r.amplia(g.z*Math.hypot(a.x-b.x,a.y-b.y)/Math.max(20,g.d),mx,my);return}
  const dx=e.clientX-g.x,dy=e.clientY-g.y;
  if(g.tipo==="?"){if(Math.hypot(dx,dy)<9)return;
    if(r.z>1.02)g.tipo="mover";
    else if(Math.abs(dx)>Math.abs(dy)*.7){const s=dx<0?1:-1;if(r.dobra?.anima)r.termina();
      if(r.comeca(s,pinca(g.y-r.oy,r.H*.1,r.H*.95))){g.tipo="virar";r.dobra.curso=s>0?Math.max(r.vw*.45,g.x-10):Math.max(r.vw*.45,r.vw-g.x-10)}else{g.tipo="nada";if(s>0)r.fim()}}
    else g.tipo="nada"}
  if(g.tipo==="mover"){r.tx+=p.x-ax;r.ty+=p.y-ay;r.prende();r.suja()}
  if(g.tipo==="virar"){const dt=e.timeStamp-g.ut;if(dt>0){g.v=.6*g.v+.4*(e.clientX-g.ux)/dt;g.ux=e.clientX;g.ut=e.timeStamp}r.puxa(dx,r.dobra?r.dobra.gy+dy*.8:0)}};
const larga=e=>{const r=leitura;if(!dedos.delete(e.pointerId)||!r||!g)return;
  if(g.tipo==="pinca"){if(!dedos.size)g=null;else g={tipo:"nada"};r.nitido();return}
  const t=g;if(dedos.size)return;g=null;
  if(t.tipo==="mover")return;
  if(t.tipo==="virar"){const d=r.dobra;if(!d||d.anima)return;const s=d.sentido,feito=Math.abs(e.clientX-t.x)/d.curso,v=-t.v*s;
    r.solta(e.type!=="pointercancel"&&(v>.35||(feito>.36&&v>-.25)),480);return}
  if(t.tipo!=="?"||e.type==="pointercancel"||e.timeStamp-t.t>600)return;
  const f=e.clientX/r.vw;
  if(r.z<=1.02&&(f<.27||f>.73)){r.vira(f>.5?1:-1);return}
  if(e.timeStamp-ultToque<300){clearTimeout(tToque);ultToque=0;if(r.z>1.02)r.unzoom();else{r.amplia(2.2,e.clientX,e.clientY);r.nitido()}return}
  ultToque=e.timeStamp;tToque=setTimeout(()=>leitor.classList.toggle("limpo"),300)};
cv.onpointerup=cv.onpointercancel=larga;
cv.addEventListener("wheel",e=>{if(!leitura)return;if(e.ctrlKey){e.preventDefault();leitura.amplia(leitura.z*Math.exp(-e.deltaY/200),e.clientX,e.clientY);clearTimeout(tToque);tToque=setTimeout(()=>leitura?.nitido(),250)}},{passive:false});
addEventListener("keydown",e=>{if(!leitura||folha.open||e.target===regua)return;
  if(e.key==="ArrowRight"||e.key==="PageDown")leitura.vira(1);else if(e.key==="ArrowLeft"||e.key==="PageUp")leitura.vira(-1);else if(e.key==="Escape")history.back()});
let tMed;new ResizeObserver(()=>{clearTimeout(tMed);tMed=setTimeout(()=>{if(leitura&&!leitor.hidden&&(leitura.vw!==leitor.clientWidth||leitura.vh!==leitor.clientHeight)){leitura.mede();leitura.barras();leitura.suja()}},80)}).observe(leitor);

/* ---------- partida ---------- */
if(history.state?.leitor)history.replaceState(null,"");
banco(["livros"],"readonly",s=>s.getAll()).then(r=>{livros=r;mostra();separa().catch(console.error)},()=>{mostra();avisa("O navegador não deixou guardar livros aqui. Saia da aba anônima e abra de novo.",null,0)});
if("serviceWorker"in navigator){const tinha=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js",{updateViaCache:"none"}).catch(()=>{});
  navigator.serviceWorker.addEventListener("controllerchange",()=>{if(tinha)avisa("O aplicativo foi atualizado.",["Recarregar",()=>location.reload()],15000)})}
if(location.hostname==="127.0.0.1")window.__leitura=()=>leitura;
