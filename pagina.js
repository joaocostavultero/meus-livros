/* Desenha o livro e a página dobrando (WebGL). Para cada ponto da tela calcula se ali está
   a página plana, a folha enrolada, o verso dela ou a página de baixo. */
const VS=`attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;
const FS=`precision highp float;
uniform float uAlt,uDpr,uZ,uR,uRmax,uCurl,uTom,uStackE,uStackD,uSpread;
uniform vec2 uT,uO,uTam,uPt,uN;
uniform vec4 uTem,uEsc;               /* frente, verso, baixo, esquerda */
uniform sampler2D sA,sB,sC,sL;
uniform sampler2D sM; uniform vec2 uMesa; uniform float uTemM;
float px;
vec3 papel(){return uTom>1.5?vec3(.085,.09,.088):uTom>.5?vec3(.955,.900,.790):vec3(.985,.985,.975);}
vec3 tom(vec3 c,float esc){
  if(uTom>1.5){ if(esc>.5)return c*.72; float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b));
    c=clamp(c+1.-(mx+mn),0.,1.); return .085+c*.74; }
  if(uTom>.5)return esc>.5?c*vec3(1.,.96,.88):c*vec3(.97,.913,.80);
  return c;
}
float dentro(vec2 m){vec2 q=min(m,uTam-m)/px+.5;return clamp(q.x,0.,1.)*clamp(q.y,0.,1.);}
float fora(vec2 m){vec2 q=max(max(-m,m-uTam),0.);return length(q);}
vec4 pega(sampler2D s,vec2 uv,float tem,float esc){
  if(tem<.5)return vec4(0.); if(tem>1.5)return vec4(papel(),1.);
  return vec4(tom(texture2D(s,clamp(uv,0.,1.)).rgb,esc),1.);
}
void main(){
  vec2 s=vec2(gl_FragCoord.x,uAlt-gl_FragCoord.y)/uDpr;
  vec2 p=(s-uT)/uZ-uO; px=1./(uDpr*uZ);
  float W=uTam.x,H=uTam.y;
  vec2 pe=p+vec2(W,0.);
  float temD=uCurl>.5?max(uTem.x,uTem.z):uTem.x, temE=uTem.w;
  /* mesa e sombra do livro */
  vec2 um=(s*uDpr-uMesa*.5)/max(uMesa.x/900.,uMesa.y/1500.)/vec2(900.,1500.)+.5;
  vec3 c=uTemM>.5?texture2D(sM,um).rgb:vec3(.30,.16,.09);
  vec2 lz=(s*uDpr-uMesa*vec2(.5,.10))/(uMesa*vec2(.9,.62));float lu=exp(-dot(lz,lz)*1.1);
  c=c*(.45+1.25*lu)+vec3(.16,.065,.015)*lu*lu; if(uTom>1.5)c*=.42;
  float x0=temE>.5?-W-uStackE:0., x1=temD>.5?W+uStackD:0.;
  vec2 fq=max(vec2(max(x0-p.x,p.x-x1),max(-p.y,p.y-H-3.)),0.);
  c*=1.-.45*exp(-length(fq)/9.);
  /* bordas das folhas que faltam e das que já passaram */
  if(p.y>1.&&p.y<H-1.){
    float e=temD>.5&&p.x>=W&&p.x<W+uStackD?p.x-W:(temE>.5&&p.x<=-W&&p.x>-W-uStackE?-W-p.x:-1.);
    if(e>=0.)c=papel()*(.62+.2*step(.5,fract(e*.8)));
  }
  float d=uCurl>.5?dot(p-uPt,uN):-1e5;
  /* página esquerda */
  float ce=dentro(pe);
  if(ce>0.&&temE>.5){vec4 t=pega(sL,pe/uTam,uTem.w,uEsc.w);t.rgb*=1.-.30*exp(-(W-pe.x)/(W*.045));c=mix(c,t.rgb,ce*t.a);}
  /* página direita: a que está sendo lida ou a de baixo */
  float cd=dentro(p),gut=1.-(uSpread>.5?.30:.16)*exp(-max(p.x,0.)/(W*.04));
  if(cd>0.){
    vec4 t=d>0.?pega(sC,p/uTam,uTem.z,uEsc.z):pega(sA,p/uTam,uTem.x,uEsc.x);
    t.rgb*=gut; c=mix(c,t.rgb,cd*t.a);
  }
  if(uCurl>.5){
    float R=max(uR,.01),f=clamp(uR/uRmax,0.,1.);
    if(d>=R){
      float no=1.-smoothstep(0.,R*1.5+4.,fora(p+uN*(1.5708*R-d)));
      c*=1.-.42*f*no*exp(-(d-R)/(R*.75+1.));
    }else{
      float dm=d>0.?3.14159*R-R*asin(d/R):3.14159*R-d;
      vec2 m=p+uN*(dm-d);
      if(d>0.){ /* parte da folha que começa a subir */
        float th=asin(d/R);vec2 k=p+uN*(R*th-d);float q=dentro(k);
        vec4 t=pega(sA,k/uTam,uTem.x,uEsc.x);
        c=mix(c,t.rgb*(.62+.38*cos(th)),q*t.a);
      }
      float sf=fora(m),kk=R*.7+2.;
      c*=1.-.38*f*exp(-(sf*sf)/(kk*kk));
      float q=dentro(m);
      if(q>0.){
        vec3 v;
        if(uTem.y>2.5){ v=papel(); if(uTem.x>.5&&uTem.x<1.5)v=mix(v,tom(texture2D(sA,clamp(m/uTam,0.,1.)).rgb,uEsc.x),.13); }
        else v=pega(sB,vec2(1.-m.x/W,m.y/H),max(uTem.y,1.),uEsc.y).rgb;
        float l=d>0.?.66+.34*sqrt(max(0.,1.-(d/R)*(d/R))):1.;
        float br=exp(-pow((d+R*.55)/(R*.5),2.))*.05*f;
        v=v*mix(1.,l,min(1.,f*3.))*mix(1.,.965,f)+br;
        if(uTem.y<2.5)v*=1.-.30*(1.-f)*exp(-m.x/(W*.045));
        c=mix(c,v,q);
      }
    }
  }
  gl_FragColor=vec4(c,1.);
}`;
const NOMES=["uAlt","uDpr","uZ","uR","uRmax","uCurl","uTom","uStackE","uStackD","uSpread","uT","uO","uTam","uPt","uN","uTem","uEsc","uMesa","sM","uTemM","sA","sB","sC","sL"];

export class Tela{
  constructor(cv,aoVoltar){
    this.cv=cv;this.tx=new Map();
    cv.addEventListener("webglcontextlost",e=>{e.preventDefault();this.gl=null});
    cv.addEventListener("webglcontextrestored",()=>{this.inicia();aoVoltar()});
    this.inicia();
  }
  inicia(){
    const gl=this.cv.getContext("webgl",{alpha:false,antialias:false,preserveDrawingBuffer:false});
    if(!gl)throw new Error("sem WebGL");
    this.gl=gl;this.tx.clear();this.mTex=null;
    const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS)&&!gl.isContextLost())throw new Error(gl.getShaderInfoLog(o));return o};
    const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,VS));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(p);gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    const a=gl.getAttribLocation(p,"a");gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
    this.u={};for(const n of NOMES)this.u[n]=gl.getUniformLocation(p,n);
    ["sA","sB","sC","sL","sM"].forEach((n,i)=>gl.uniform1i(this.u[n],i));
    if(this.mImg)this.poeMadeira();
    this.max=Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),4096);
  }
  async madeira(url){if(this.mImg)return;const i=new Image();i.src=url;try{await i.decode();this.mImg=i;this.poeMadeira()}catch{}}
  poeMadeira(){if(!this.gl)return;this.mTex=this.gl.createTexture();this.param(this.mTex,this.mImg)}
  param(id,img){const gl=this.gl;gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,id);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,img);
    for(const[k,v]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v)}
  poe(n,canvas,escura){
    const gl=this.gl;if(!gl)return;
    let t=this.tx.get(n);if(!t){t={id:gl.createTexture()};this.tx.set(n,t)}
    t.escura=escura;this.param(t.id,canvas);
  }
  tira(n){const t=this.tx.get(n);if(t){this.gl?.deleteTexture(t.id);this.tx.delete(n)}}
  limpa(){for(const n of[...this.tx.keys()])this.tira(n)}
  /* q: {W,H,ox,oy,z,tx,ty,tom,dupla,pilhaE,pilhaD,A,B,C,L,dobra:{pt,n,R}|null,Rmax,total} */
  desenha(q){
    const gl=this.gl,u=this.u;if(!gl)return;
    gl.viewport(0,0,this.cv.width,this.cv.height);
    const f=[q.A,q.B,q.C,q.L],tem=[],esc=[];
    f.forEach((n,i)=>{const ok=n>=1&&n<=q.total,t=ok&&this.tx.get(n);gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t?t.id:null);
      tem.push(t?1:ok?2:0);esc.push(t&&t.escura?1:0)});
    if(!q.dupla)tem[1]=3;
    gl.uniform4fv(u.uTem,tem);gl.uniform4fv(u.uEsc,esc);
    gl.uniform1f(u.uAlt,this.cv.height);gl.uniform1f(u.uDpr,q.dpr);gl.uniform1f(u.uZ,q.z);
    gl.uniform2f(u.uT,q.tx,q.ty);gl.uniform2f(u.uO,q.ox,q.oy);gl.uniform2f(u.uTam,q.W,q.H);
    gl.uniform1f(u.uTom,q.tom);gl.uniform2f(u.uMesa,this.cv.width,this.cv.height);gl.uniform1f(u.uTemM,this.mTex?1:0);if(this.mTex){gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,this.mTex)}gl.uniform1f(u.uSpread,q.dupla?1:0);
    gl.uniform1f(u.uStackE,q.pilhaE);gl.uniform1f(u.uStackD,q.pilhaD);gl.uniform1f(u.uRmax,q.Rmax);
    gl.uniform1f(u.uCurl,q.dobra?1:0);
    if(q.dobra){gl.uniform2fv(u.uPt,q.dobra.pt);gl.uniform2fv(u.uN,q.dobra.n);gl.uniform1f(u.uR,q.dobra.R)}
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
}
