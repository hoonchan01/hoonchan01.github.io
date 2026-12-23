(function(root){
const N=19,A=361;
function nbrs(p){const x=p%N,y=(p/N)|0,r=[];if(x>0)r.push(p-1);if(x<N-1)r.push(p+1);if(y>0)r.push(p-N);if(y<N-1)r.push(p+N);return r}
const NB=[];for(let p=0;p<A;p++)NB.push(nbrs(p));
function group(b,p){const c=b[p],st=[p],g=new Set([p]),libs=new Set();
  while(st.length){const z=st.pop();for(const q of NB[z]){if(b[q]===0)libs.add(q);else if(b[q]===c&&!g.has(q)){g.add(q);st.push(q)}}}
  return {g,libs}}
function playOn(b,p,c){const nb=b.slice();nb[p]=c;const o=3-c;let caps=[];
  for(const q of NB[p])if(nb[q]===o){const {g,libs}=group(nb,q);if(libs.size===0)for(const z of g){nb[z]=0;caps.push(z)}}
  const {libs}=group(nb,p);if(libs.size===0)return null;
  let ko=-1;if(caps.length===1){const {g,libs:l2}=group(nb,p);if(g.size===1&&l2.size===1)ko=caps[0]}
  return {b:nb,caps,ko}}
class Game{
  constructor(){this.b=new Int8Array(A);this.moves=[];this.boards=[this.b];this.kos=[-1];this.caps={1:0,2:0};this.toPlay=1}
  get ko(){return this.kos[this.kos.length-1]}
  legal(p){if(p===A)return true;if(this.b[p]!==0||p===this.ko)return false;return playOn(this.b,p,this.toPlay)!==null}
  play(p){const c=this.toPlay;let r;
    if(p===A){r={b:this.b.slice(),caps:[],ko:-1}}else{if(!this.legal(p))return false;r=playOn(this.b,p,c)}
    this.b=r.b;this.caps[c]+=r.caps.length;this.moves.push([c,p]);this.boards.push(this.b);this.kos.push(r.ko);this.toPlay=3-c;return r}
  undo(){if(!this.moves.length)return;const [c,p]=this.moves.pop();this.boards.pop();this.kos.pop();this.b=this.boards[this.boards.length-1];this.toPlay=c;
    let cap=0;this.caps={1:0,2:0};for(let i=0;i<this.moves.length;i++){const [cc,pp]=this.moves[i];if(pp<A){const prev=this.boards[i],next=this.boards[i+1];let n=0;for(let k=0;k<A;k++)if(prev[k]===3-cc&&next[k]===0)n++;this.caps[cc]+=n}}}
}
function ladderCaptured(b,p,defFirst,depth,budget){
  if(budget.n++>3000||depth>60)return false;
  const c=b[p],o=3-c;const {g,libs}=group(b,p);const L=[...libs];
  if(defFirst){
    if(L.length>=2)return false;
    if(L.length===0)return true;
    const cands=new Set([L[0]]);
    for(const z of g)for(const q of NB[z])if(b[q]===o){const r=group(b,q);if(r.libs.size===1)cands.add([...r.libs][0])}
    for(const m of cands){const r=playOn(b,m,c);if(!r)continue;const nl=group(r.b,p).libs.size;
      if(nl>=3)return false;if(nl===2&&!ladderCaptured(r.b,p,false,depth+1,budget))return false}
    return true}
  else{
    if(L.length<=1)return true;if(L.length>=3)return false;
    for(const m of L){const r=playOn(b,m,o);if(!r)continue;const nl=group(r.b,p).libs.size;
      if(nl<=1&&ladderCaptured(r.b,p,true,depth+1,budget))return true}
    return false}
}
function ladders(b,cb){const done=new Map();
  for(let p=0;p<A;p++){if(!b[p])continue;const {g,libs}=group(b,p);if(libs.size!==1&&libs.size!==2)continue;
    let key=Math.min(...g);if(done.has(key)){const v=done.get(key);if(v.l)cb(p,[]);continue}
    let l=false,work=[];
    if(libs.size===1)l=ladderCaptured(b,p,true,0,{n:0});
    else{for(const m of libs){const r=playOn(b,m,3-b[p]);if(r&&group(r.b,p).libs.size===1&&ladderCaptured(r.b,p,true,0,{n:0})){work.push(m)}}l=work.length>0}
    done.set(key,{l});if(l)cb(p,work)}}
function features(game,komi){
  const pla=game.toPlay,opp=3-pla,b=game.b,S=new Float32Array(A*22),G=new Float32Array(19);
  const set=(p,f)=>{S[p*22+f]=1};
  const libCache=new Map();
  for(let p=0;p<A;p++){set(p,0);if(b[p]===pla)set(p,1);else if(b[p]===opp)set(p,2);
    if(b[p]){const {libs}=group(b,p);const n=libs.size;if(n===1)set(p,3);else if(n===2)set(p,4);else if(n===3)set(p,5)}}
  if(game.ko>=0)set(game.ko,6);
  const mv=game.moves,n=mv.length;let inc=0;
  for(let k=1;k<=5&&k<=n;k++){const [c,p]=mv[n-k];if(c!==(k%2===1?opp:pla))break;inc=k;if(p===A)G[k-1]=1;else set(p,8+k)}
  ladders(b,(p,work)=>{set(p,14);if(b[p]===opp&&group(b,p).libs.size>1)for(const w of work)set(w,17)});
  const pb=inc<1?b:game.boards[n-1];ladders(pb,(p)=>set(p,15));
  const ppb=inc<2?pb:game.boards[n-2];ladders(ppb,(p)=>set(p,16));
  let nb=0,nw=0;for(const [c,p] of mv)if(p!==A){if(c===1)nb++;else nw++}const wk=komi+nb-nw;const selfKomi=pla===2?wk:-wk;G[5]=selfKomi/20;G[9]=1;G[10]=1;
  if(n>0&&mv[n-1][1]===A)G[14]=1;
  return {S,G}}
class Net{
  constructor(tf,meta,w){this.tf=tf;this.m=meta;this.W=w;this.cache=new Map()}
  t(r,shape){const k=r[0]+':'+shape.join(',');if(!this.cache.has(k))this.cache.set(k,this.tf.keep(this.tf.tensor(this.W.subarray(r[0],r[0]+r[1]),shape)));return this.cache.get(k)}
  conv(x,c){return this.tf.conv2d(x,this.t(c.w,[c.k,c.k,c.ic,c.oc]),1,'same')}
  bnr(x,b){return this.tf.relu(this.tf.add(this.tf.mul(x,this.t(b.sc,[b.c])),this.t(b.sh,[b.c])))}
  mm(x,m){return this.tf.matMul(x,this.t(m.w,[m.ic,m.oc]))}
  gpool(x){const tf=this.tf;const mean=tf.mean(x,[1,2]);const sq=Math.sqrt(A);return tf.concat([mean,tf.mul(mean,(sq-14)*0.1),tf.max(x,[1,2])],1)}
  vpool(x){const tf=this.tf;const mean=tf.mean(x,[1,2]);const sq=Math.sqrt(A);return tf.concat([mean,tf.mul(mean,(sq-14)*0.1),tf.mul(mean,(sq-14)*(sq-14)*0.01-0.1)],1)}
  async eval(feats){const tf=this.tf,M=this.m,B=feats.length;
    const out=tf.tidy(()=>{
      const S=new Float32Array(B*A*22),G=new Float32Array(B*19);feats.forEach((f,i)=>{S.set(f.S,i*A*22);G.set(f.G,i*19)});
      let x=tf.tensor4d(S,[B,N,N,22]);const g=tf.tensor2d(G,[B,19]);const T=M.trunk;
      x=tf.add(this.conv(x,T.conv1),tf.reshape(this.mm(g,T.mm1),[B,1,1,-1]));
      for(const bl of T.blocks){let y=this.bnr(x,bl.pre);
        if(bl.kind==='o'){y=this.conv(y,bl.c1);y=this.bnr(y,bl.mid);y=this.conv(y,bl.c2)}
        else{let r=this.conv(y,bl.c1);let gp=this.bnr(this.conv(y,bl.gc),bl.gbn);const bias=this.mm(this.gpool(gp),bl.gm);
          r=tf.add(r,tf.reshape(bias,[B,1,1,-1]));r=this.bnr(r,bl.mid);y=this.conv(r,bl.c2)}
        x=tf.add(x,y)}
      x=this.bnr(x,T.tip);
      const P=M.pol;let p1=this.conv(x,P.p1);const g1=this.bnr(this.conv(x,P.g1),P.g1bn);const gc=this.gpool(g1);
      p1=tf.add(p1,tf.reshape(this.mm(gc,P.gm),[B,1,1,-1]));p1=this.bnr(p1,P.p1bn);
      const pol=tf.concat([tf.reshape(this.conv(p1,P.p2),[B,A]),this.mm(gc,P.pass)],1);
      const V=M.val;const v1=this.bnr(this.conv(x,V.v1),V.v1bn);const vp=this.vpool(v1);
      const v2=tf.relu(tf.add(this.mm(vp,V.v2),this.t(V.v2b.w,[V.v2b.c])));
      const v3=tf.add(this.mm(v2,V.v3),this.t(V.v3b.w,[3]));const sv=tf.add(this.mm(v2,V.sv3),this.t(V.sv3b.w,[V.sv3b.c]));
      return [pol,v3,sv]});
    const [pol,v3,sv]=await Promise.all(out.map(t=>t.data()));out.forEach(t=>t.dispose());
    const res=[];const nsv=sv.length/B;
    for(let i=0;i<B;i++){const lg=pol.subarray(i*(A+1),(i+1)*(A+1));let mx=-1e9;for(const v of lg)mx=Math.max(mx,v);
      const pr=new Float32Array(A+1);let s=0;for(let k=0;k<=A;k++){pr[k]=Math.exp(lg[k]-mx);s+=pr[k]}for(let k=0;k<=A;k++)pr[k]/=s;
      const w=v3.subarray(i*3,i*3+3);const m2=Math.max(w[0],w[1],w[2]);const e=[...w].map(z=>Math.exp(z-m2));const es=e[0]+e[1]+e[2];
      const win=e[0]/es,loss=e[1]/es,nr=e[2]/es;
      res.push({policy:pr,win,loss,noResult:nr,scoreMean:sv[i*nsv]*20*(1-nr),lead:sv[i*nsv+2]*20*(1-nr)})}
    return res}
}
const api={Game,Net,features,N,A,group,playOn};
if(typeof module!=='undefined')module.exports=api;else root.KG=api;
})(this);
