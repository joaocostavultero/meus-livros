"""Testes do Meus Livros em tela de celular. Precisa de Python com playwright e chromium.
Rodar: python3 testes/testa.py [pasta para as capturas]"""
from playwright.sync_api import sync_playwright
import functools, http.server, json, os, sys, tempfile, threading

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAIDA = sys.argv[1] if len(sys.argv) > 1 else None
T = tempfile.mkdtemp()
falhas = []


class Servidor(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def confere(nome, ok, visto=""):
    print("ok   " if ok else "FALHA", nome, visto if not ok else "")
    if not ok:
        falhas.append(nome)


def pdf(b, nome, titulo, n, extra=""):
    p = b.new_page()
    p.set_content(f'<title>{titulo}</title><style>@page{{size:148mm 210mm;margin:18mm}}p{{break-after:page}}</style>' + "".join(f"<p>{titulo} {i}{extra}</p>" for i in range(1, n + 1)))
    c = os.path.join(T, nome)
    p.pdf(path=c, prefer_css_page_size=True)
    p.close()
    return c


srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Servidor, directory=RAIZ))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_port}/"
DICA = "try{if(!localStorage.getItem('meus-livros'))localStorage.setItem('meus-livros','{\"dica\":1}')}catch{}"
FALHA_GRAVAR = "(()=>{const o=window._put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...a){const r=o.apply(this,a);this.transaction.abort();return r}})()"

with sync_playwright() as pw:
    b = pw.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    longo = pdf(b, "longo.pdf", "Livro Longo", 1152)
    guerra = pdf(b, "guerra.pdf", "A Guerra dos Tronos", 12)
    danca = pdf(b, "danca.pdf", "A Dança dos Dragões", 9, " x")
    erros = []

    def tela(dica=True, largura=384):
        cx = b.new_context(viewport=dict(width=largura, height=832), device_scale_factor=2, has_touch=True, is_mobile=True, accept_downloads=True)
        if dica:
            cx.add_init_script(DICA)
        p = cx.new_page()
        p.on("pageerror", lambda e: erros.append(str(e)))
        p.goto(URL)
        p.wait_for_timeout(600)
        return p

    def foto(p, n):
        if SAIDA:
            os.makedirs(SAIDA, exist_ok=True)
            p.screenshot(path=os.path.join(SAIDA, n + ".png"))

    def poe(p, *arqs, cat=None):
        p.set_input_files("#arquivos", list(arqs))
        p.wait_for_selector("dialog[open]", timeout=60000)
        if cat:
            p.fill("dialog input", cat)
            p.click("dialog .nova .ouro")
        else:
            p.keyboard.press("Escape")
        p.wait_for_timeout(500)

    def abre(p, nome):
        p.click("#abas >> text=Biblioteca")
        p.click(f'#biblioteca .capa[aria-label="Abrir {nome}"]')
        p.wait_for_function("__leitura()")
        p.wait_for_timeout(1500)

    pag = lambda p: p.inner_text("#lPag")
    vai = lambda p, n: (p.evaluate(f"__leitura().vai({n})"), p.wait_for_timeout(500))
    marca = lambda p: p.evaluate("__leitura().l.marca")
    nomes = lambda p, s: p.evaluate(f"[...document.querySelectorAll('{s} .nome')].map(e=>e.textContent)")

    # gestos na primeira leitura
    p = tela(dica=False)
    poe(p, guerra, danca, cat="Crônicas de Gelo e Fogo")
    abre(p, "A Guerra dos Tronos")
    confere("explicação aparece na primeira leitura", p.is_visible("#gestos"))
    foto(p, "gestos")
    p.click("#entendi")
    p.click("#sair")
    p.wait_for_timeout(400)
    abre(p, "A Guerra dos Tronos")
    confere("explicação não volta depois", not p.is_visible("#gestos"))
    # marcar com a folha virando
    vai(p, 5)
    p.evaluate("(()=>{__leitura().vira(1);setTimeout(()=>document.querySelector('#marcar').click(),300)})()")
    p.wait_for_timeout(1500)
    confere("marcar durante a virada marca a página nova", marca(p) == 6 and pag(p).startswith("6 "), (marca(p), pag(p)))
    # gravação que falha
    vai(p, 9)
    p.evaluate(FALHA_GRAVAR)
    p.click("#marcar")
    p.wait_for_timeout(700)
    confere("falha ao gravar avisa e não finge", "Não consegui salvar" in p.inner_text("#aviso") and marca(p) == 6, (p.inner_text("#aviso"), marca(p)))
    p.evaluate("(()=>{IDBObjectStore.prototype.put=window._put})()")
    p.click("#marcar")
    p.wait_for_timeout(700)
    confere("volta a gravar depois da falha", marca(p) == 9, marca(p))
    p.click("#sair")
    p.wait_for_timeout(400)
    # repetidos ao mesmo tempo
    p2 = tela()
    p2.set_input_files("#arquivos", [longo])
    p2.set_input_files("#arquivos", [longo])
    p2.wait_for_selector("dialog[open]", timeout=60000)
    p2.keyboard.press("Escape")
    p2.wait_for_timeout(500)
    confere("mesmo livro duas vezes não duplica", len(nomes(p2, "#biblioteca")) == 1, nomes(p2, "#biblioteca"))
    # livro longo: botões, saltos e número
    for larg in (384, 360):
        q = p2 if larg == 384 else tela(largura=360)
        if larg == 360:
            poe(q, longo)
        abre(q, "Livro Longo")
        vai(q, 1000)
        q.click("#marcar")
        q.wait_for_timeout(700)
        vai(q, 1050)
        d = q.evaluate("document.querySelector('#marcar').getBoundingClientRect().right")
        sobre = q.evaluate("(()=>{const r=s=>document.querySelector(s).getBoundingClientRect();return r('#lPag').right<=r('#irMarca').left+1&&r('#irMarca').right<=r('#marcar').left+1&&document.querySelector('#lPag').scrollWidth<=document.querySelector('#lPag').clientWidth+1})()")
        confere(f"botões cabem na tela de {larg}", d <= larg - 8 and sobre, (d, sobre))
        q.evaluate("document.querySelector('#aviso').hidden=true")
        foto(q, f"longo{larg}")
    p2.click("#lPag")
    p2.wait_for_selector("dialog[open]")
    p2.wait_for_timeout(200)
    foto(p2, "irpara")
    p2.fill("dialog input", "300")
    p2.click("dialog .ouro")
    p2.wait_for_timeout(700)
    confere("ir pelo número", pag(p2).startswith("300 "), pag(p2))
    foto(p2, "voltar")
    p2.click("#aviso button")
    p2.wait_for_timeout(700)
    confere("voltar depois do salto", pag(p2).startswith("1050 "), pag(p2))
    p2.evaluate("(()=>{__leitura().vira(1);setTimeout(()=>document.querySelector('#irMarca').click(),200)})()")
    p2.wait_for_timeout(1500)
    confere("ir ao marcador durante a virada", pag(p2).startswith("1000 "), pag(p2))
    # ordem no início
    p.click("#abas >> text=Biblioteca")
    p.click('#biblioteca [aria-label="Opções de A Guerra dos Tronos"]')
    p.click("text=Marcar como não lido")
    p.wait_for_timeout(400)
    confere("Crônicas em ordem no Início", nomes(p, "#inicio") == ["A Guerra dos Tronos", "A Dança dos Dragões"], nomes(p, "#inicio"))
    abre(p, "A Guerra dos Tronos")
    vai(p, 7)
    p.click("#marcar")
    p.wait_for_timeout(700)
    p.click("#sair")
    p.wait_for_timeout(400)
    foto(p, "biblioteca")
    # só fica em leitura quem tem marcador
    lendo = lambda: p.inner_text("#biblioteca .f-lendo b")
    p.click('#biblioteca [aria-label="Opções de A Guerra dos Tronos"]')
    p.click("text=Tirar o marcador")
    p.wait_for_timeout(400)
    confere("sem marcador sai de Lendo", lendo() == "0" and p.locator("#inicio .agora").count() == 0, lendo())
    p.click("#aviso button")
    p.wait_for_timeout(400)
    confere("desfazer devolve para Lendo", lendo() == "1" and p.locator("#inicio .agora").count() == 1, lendo())
    p.evaluate("(async()=>{const d=await new Promise(r=>{const o=indexedDB.open('meus-livros');o.onsuccess=()=>r(o.result)});const s=d.transaction('livros','readwrite').objectStore('livros');s.getAll().onsuccess=e=>{const l=e.target.result.find(x=>!x.marca);l.estado='lendo';s.put(l)};await new Promise(r=>setTimeout(r,200));d.close()})()")
    p.reload()
    p.wait_for_timeout(800)
    p.click("#abas >> text=Biblioteca")
    confere("livro antigo em Lendo sem marcador vai para Para ler", lendo() == "1" and p.locator("#inicio .corrida").count() == 1, lendo())
    # cópia de segurança
    p.click("text=Cópia de segurança")
    p.wait_for_selector("dialog[open]")
    p.wait_for_timeout(200)
    foto(p, "copia")
    with p.expect_download() as dl:
        p.click("text=Guardar uma cópia agora")
    copia = os.path.join(T, dl.value.suggested_filename)
    dl.value.save_as(copia)
    j = json.load(open(copia))
    confere("cópia tem os livros e o marcador", sorted(l["marca"] for l in j["livros"]) == [0, 7] and copia.endswith(".json"), j)
    p.click('#biblioteca [aria-label="Opções de A Dança dos Dragões"]')
    with p.expect_download() as dl:
        p.click("text=Salvar o PDF no telefone")
    salvo = os.path.join(T, "salvo_" + dl.value.suggested_filename)
    dl.value.save_as(salvo)
    confere("PDF salvo é idêntico", open(salvo, "rb").read() == open(danca, "rb").read())
    p.set_input_files("#arquivos", salvo)
    p.wait_for_timeout(1500)
    confere("PDF salvo não entra de novo como outro livro", len(nomes(p, "#biblioteca")) == 2)
    # muda tudo, restaura e desfaz
    p.click('#biblioteca [aria-label="Opções de A Guerra dos Tronos"]')
    p.click("text=Marcar como lido")
    p.wait_for_timeout(400)
    estado = lambda q: q.evaluate("(async()=>{const d=await new Promise(r=>{const o=indexedDB.open('meus-livros');o.onsuccess=()=>r(o.result)});const l=await new Promise(r=>{const g=d.transaction('livros').objectStore('livros').getAll();g.onsuccess=()=>r(g.result)});d.close();return l.map(x=>[x.titulo,x.estado,x.marca,x.cat]).sort()})()")
    p.set_input_files("#copia", copia)
    p.wait_for_selector("dialog[open]")
    p.wait_for_timeout(200)
    foto(p, "restaura")
    p.click("dialog .ouro")
    p.wait_for_timeout(600)
    certo = [["A Dança dos Dragões", "novo", 0, "Crônicas de Gelo e Fogo"], ["A Guerra dos Tronos", "lendo", 7, "Crônicas de Gelo e Fogo"]]
    confere("restaurar traz tudo de volta", estado(p) == certo, estado(p))
    p.click("#aviso button")
    p.wait_for_timeout(500)
    confere("desfazer a restauração", ["A Guerra dos Tronos", "lido", 0, "Crônicas de Gelo e Fogo"] in estado(p), estado(p))
    # celular novo: cópia primeiro, PDFs depois, com outro nome de arquivo
    n = tela()
    n.set_input_files("#copia", copia)
    n.wait_for_selector("dialog[open]")
    n.click("dialog .ouro")
    n.wait_for_timeout(500)
    n.reload()
    n.wait_for_timeout(600)
    outro = os.path.join(T, "DOC-2027-WA0001.pdf")
    open(outro, "wb").write(open(guerra, "rb").read())
    n.set_input_files("#arquivos", [outro, danca])
    n.wait_for_function("document.querySelectorAll('#biblioteca .livro').length===2", timeout=30000)
    n.wait_for_timeout(500)
    confere("celular novo recupera marcador e categoria", estado(n) == certo and not n.is_visible("dialog"), estado(n))
    # arquivos errados
    ruim = os.path.join(T, "ruim.json")
    for conteudo in ("oi", "{}", '{"app":"meus-livros","livros":[null,{"titulo":5}]}'):
        open(ruim, "w").write(conteudo)
        antes = estado(n)
        n.set_input_files("#copia", ruim)
        n.wait_for_timeout(300)
        if n.is_visible("dialog"):
            n.click("dialog .leve")
        confere("cópia inválida não estraga nada", estado(n) == antes, conteudo)
    # arquivo sumiu: o aviso ajuda e o marcador continua
    n.evaluate("(async()=>{const d=await new Promise(r=>{const o=indexedDB.open('meus-livros');o.onsuccess=()=>r(o.result)});d.transaction('arquivos','readwrite').objectStore('arquivos').clear();d.close()})()")
    n.click('#biblioteca .capa[aria-label="Abrir A Guerra dos Tronos"]')
    n.wait_for_timeout(500)
    confere("aviso certo quando o PDF sumiu", "o marcador continua" in n.inner_text("#aviso"), n.inner_text("#aviso"))
    n.set_input_files("#arquivos", [guerra])
    n.wait_for_timeout(1500)
    confere("adicionar o PDF de novo conserta o livro", estado(n) == certo, estado(n))
    abre(n, "A Guerra dos Tronos")
    confere("e abre no marcador", pag(n).startswith("7 "), pag(n))
    confere("sem erros de programação", not erros, erros)
    b.close()
print("\nTudo certo." if not falhas else f"\n{len(falhas)} falha(s): " + "; ".join(falhas))
sys.exit(bool(falhas))
