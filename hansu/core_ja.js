(function(root){
const KG=root.KG||(typeof require!=='undefined'?require('./engine.js'):null);
const N=19,A=361,KOMI=6.5,COLS='ABCDEFGHJKLMNOPQRST';
const coord=p=>p===A?'パス':COLS[p%N]+(N-Math.floor(p/N));
const parseCoord=s=>{if(!s||s==='パス'||s==='pass')return A;return COLS.indexOf(s[0])+(N-parseInt(s.slice(1)))*N};
const near=(a,b)=>a<A&&b<A&&Math.max(Math.abs(a%N-b%N),Math.abs(Math.floor(a/N)-Math.floor(b/N)))<=2;
const line=p=>{const x=p%N,y=Math.floor(p/N);return Math.min(x,y,N-1-x,N-1-y)+1};

// 급수 척도: 1단=0, 2단=1 ... / 1급=-1, 10급=-10
const ANCH=[[0.25,5],[0.35,4],[0.6,3],[0.8,2],[1.0,1],[1.3,0],[1.8,-3],[2.3,-5],[2.8,-7.5],[3.4,-10],[4.0,-12.5],[4.7,-15],[5.5,-16.5],[6.5,-18],[8,-20],[10,-25]];
function scaleOf(loss){if(loss<=ANCH[0][0])return ANCH[0][1];for(let i=1;i<ANCH.length;i++){const [l1,s1]=ANCH[i-1],[l2,s2]=ANCH[i];if(loss<=l2)return s1+(s2-s1)*(loss-l1)/(l2-l1)}return ANCH[ANCH.length-1][1]}
function lossOf(s){for(let i=1;i<ANCH.length;i++){const [l1,s1]=ANCH[i-1],[l2,s2]=ANCH[i];if(s<=s1&&s>=s2)return l1+(l2-l1)*(s1-s)/(s1-s2)}return s>ANCH[0][1]?ANCH[0][0]:ANCH[ANCH.length-1][0]}
function rankLabel(s){if(s>=-0.5)return Math.max(1,Math.round(s)+1)+'段';return Math.max(1,Math.round(-s))+'級'}
const LEVELS=[
 {id:'intro',name:'入門',range:'18~15級',mid:-16.5,midLabel:'16.5級'},
 {id:'basic',name:'初級',range:'15~10級',mid:-12.5,midLabel:'12.5級'},
 {id:'mid',name:'中級',range:'10~5級',mid:-7.5,midLabel:'7.5級'},
 {id:'adv',name:'上級',range:'5~1級',mid:-3,midLabel:'3級'},
 {id:'dan',name:'有段者',range:'1~3段',mid:1,midLabel:'2段'},
 {id:'pro',name:'プロ',range:'3段以上',mid:null,midLabel:'最強設定'}];
LEVELS.forEach(l=>{l.T=l.mid==null?0:lossOf(l.mid);l.tau=l.mid==null?0:l.mid<=-12?2.0:l.mid<=-6?1.6:l.mid<=-2?1.3:1.1;l.extra=l.mid==null?0:l.mid<=-12?6:l.mid<=-6?4:2});
const levelById=id=>LEVELS.find(l=>l.id===id)||LEVELS[2];

function cloneG(g){const n=Object.create(KG.Game.prototype);Object.assign(n,{b:g.b,moves:g.moves.slice(),boards:g.boards.slice(),kos:g.kos.slice(),caps:{1:g.caps[1],2:g.caps[2]},toPlay:g.toPlay});return n}
// 후보 수 평가: lead = 둔 쪽 기준 집 차이, loss = 최선 대비 손해
async function analyse(net,g,opt){opt=opt||{};const root=opt.rootRes||(await net.eval([KG.features(g,KOMI)]))[0];
 const order=[...root.policy.keys()].sort((a,b)=>root.policy[b]-root.policy[a]);const cand=[];const K=opt.K||8;
 for(const p of order){if(cand.length>=K)break;if(p===A||g.legal(p))cand.push(p)}
 if(opt.extra&&opt.tau){const w=[];let s=0;for(let p=0;p<A;p++){if(cand.includes(p)||!g.legal(p)){w.push(0);continue}const v=Math.pow(root.policy[p],1/opt.tau);w.push(v);s+=v}
  for(let k=0;k<opt.extra&&s>0;k++){let r=Math.random()*s;for(let p=0;p<A;p++){r-=w[p];if(r<=0&&w[p]>0){cand.push(p);s-=w[p];w[p]=0;break}}}}
 if(opt.must!=null&&!cand.includes(opt.must))cand.push(opt.must);
 const kids=cand.map(p=>{const c=cloneG(g);c.play(p);return c});const rs=await net.eval(kids.map(k=>KG.features(k,KOMI)));
 const cs=cand.map((p,i)=>({p,prior:root.policy[p],lead:-rs[i].lead,win:rs[i].loss,res:rs[i]}));
 const best=cs.reduce((a,b)=>b.lead>a.lead?b:a);cs.forEach(c=>c.loss=Math.max(0,best.lead-c.lead));
 return {root,cs,best}}
const accOf=loss=>Math.round(100*Math.exp(-loss/4));
function tagOf(loss,isBest){return isBest?'最善':loss<=0.3?'最善級':loss<=1?'好手':loss<=2.5?'無難':loss<=6?'惜しい':loss<=12?'ミス':'大きなミス'}
function commentUser(e,before,after,lastW){const L=e.loss,bst=coord(e.best),parts=[],flags=[];
 const base={'最善':'AI 1位と同じ手です。','最善級':`最善(${bst})とほとんど差のない好手です。`,'好手':'最善とほとんど差がありません。','無難':'少し損ですが流れは悪くありません。','惜しい':`${L.toFixed(1)}目ほど損をしました。`,'ミス':`${L.toFixed(1)}目の損、形勢が大きく揺らぎました。`,'大きなミス':`${L.toFixed(1)}目の損。勝負がひっくり返りかねない手でした。`}[e.tag];
 parts.push(base);if(e.captured)parts.unshift(`${e.captured}子を取りました。`);
 if(e.mv!==e.best&&L>1){const bb=before.b;let save=false;
  for(let p=0;p<A;p++)if(bb[p]===1){const gr=KG.group(bb,p);if(gr.libs.size===1&&gr.libs.has(e.best)){save=true;break}}
  let capt=0;if(e.best<A){const r=KG.playOn(bb,e.best,1);if(r)capt=r.caps.length}
  if(save){parts.push(`アタリの黒石を ${bst}で助けるのが急務でした。`);flags.push('atari')}
  else if(capt){parts.push(`${bst}で白 ${capt}子を取れました。`);flags.push('missCapture')}
  else if(lastW!=null&&near(e.best,lastW)&&!near(e.mv,lastW)){parts.push(`白の直前の手に応じる必要がある場面でした。推奨: ${bst}.`);flags.push('mustReply')}
  else if(lastW!=null&&!near(e.best,lastW)&&near(e.mv,lastW)){parts.push(`必ずしも受ける必要はありませんでした。手を抜いて ${bst}に打つ方が大きかったです。`);flags.push('follow')}
  else parts.push(`AI の推奨は ${bst}です。`);
  if(e.mv<A&&line(e.mv)<=2&&e.n<80){parts.push('序盤の1~2線の手はたいてい小さいです。');flags.push('lowLine')}}
 if(e.mv<A&&L>2){const ab=after.b;for(let p=0;p<A;p++)if(ab[p]===1&&KG.group(ab,p).libs.size===1){parts.push('アタリの黒石が残っています。');flags.push('leftAtari');break}}
 return {text:parts.join(' '),flags}}
function commentAI(e,lvl){if(lvl.id==='pro'||e.loss<=0.3)return e.mv===e.best?'AIが最善と見た手です。':'最善級の手です。';
 if(e.loss<=2)return `最善(${coord(e.best)})と大差ない手です。`;
 return `${lvl.name} のレベルに合わせて ${e.loss.toFixed(1)}目緩めて打った手です。最善は ${coord(e.best)}.`}
// 레벨별 AI 착수 선택
const STYLES=[
 {id:'bal',name:'バランス',desc:'AIが判断した最善中心'},
 {id:'terr',name:'実利型',desc:'隅と辺、3線以下でまず地を確保'},
 {id:'infl',name:'厚み型',desc:'4線以上、中央と壁を重視'},
 {id:'fight',name:'戦闘型',desc:'ツケ・キリ・攻めの手を好む'},
 {id:'thick',name:'手厚い型',desc:'自分の石をつないで弱点なく打つ'},
 {id:'free',name:'自由奔放型',desc:'盤全体を広く、意外な手で揺さぶる'},
 {id:'solidatk',name:'堅実な攻撃型',desc:'自分の石を固めて弱い石を攻める'},
 {id:'calc',name:'計算型',desc:'正確な形勢判断とヨセ'}];
const styleById=id=>STYLES.find(x=>x.id===id)||STYLES[0];
// 가상의 상대 인물. tier는 LEVELS의 단계, mid는 그 인물의 기준 기력(1단=0, 10급=-10), bias는 성격(착수 선호)
const STY={
 free:{name:'自由奔放型',ch:'自',dan:'定石にとらわれず盤全体を広く使う棋風。中央と厚みを好み、意外な手と大胆な手抜きで盤を揺さぶる。',pro:'自由奔放な棋風を完成させた師匠。誰も予想しない所から盤をひっくり返す想像力と、それを支える読みを兼ね備えている。'},
 solidatk:{name:'堅実な攻撃型',ch:'攻',dan:'まず自分の石を固めてから相手の弱い石をしつこく追い詰める棋風。無理をせず攻めで得を積み重ねる。',pro:'堅実な攻めの頂点に立つ師匠。隙のない石の運びで相手を追い詰め、攻めている間に自然と地と厚みがついてくる。'},
 calc:{name:'計算型',ch:'計',dan:'派手ではないが形勢判断と計算が正確な棋風。リードすれば堅く守り、ヨセで半目まで拾う。',pro:'正確な計算の代名詞である師匠。大きなミスなく盤をまとめ、ヨセで相手が気づかないうちに勝負を決める。'},
 terr:{name:'実利型',ch:'實',dan:'隅と辺の確かな地を先に確保し、相手の模様は後から深く入って削る実利派の棋風。',pro:'実利の碁を完成させた師匠。早くから地でリードし、相手の模様の中に入って生きる腕前が一品。'}};
const OPPONENTS=[
 {id:'eunwoo',name:'マキ',short:'マキ',tier:'intro',range:'18~16級',mid:-17,bias:'atari',img:'p_kew.jpg',ava:'a_kew.jpg',
  desc:'囲碁を覚えたばかりの小学生マキは、学校の宿題より碁を打つ方が好き。石を囲んでアタリをかけるのが好きな、まだぎこちないけれど潜在能力たっぷりの生徒だ。'},
 {id:'hosik',name:'蓮',short:'蓮',tier:'basic',range:'15~10級',mid:-12.5,bias:'book',img:'p_lhs.jpg',ava:'a_lhs.jpg',
  desc:'コンピューター工学を専攻する大学生で、囲碁サークルに入ってまだ日が浅い。基本的な定石と布石をもとに打つのが好きだが、感覚に頼って手が早すぎ、読みの深さはまだかなり足りない。'},
 {id:'chaeyeon',name:'陽菜',short:'陽菜',tier:'mid',range:'10~5級',mid:-7.5,bias:'moyo',img:'p_kcy.jpg',ava:'a_kcy.jpg',
  desc:'デザイナー兼フリーランスモデル。趣味で碁を打つのが好きで、それなりに深みのある碁を打つ。形づくりがうまく、自由なデザイナーの感覚で中央に大きな地を作るスタイル。戦いもそこそこ楽しむがミスが多く、終盤のヨセが弱い。'},
 {id:'gyunam',name:'五太郎',short:'五太郎',tier:'adv',range:'5~1級',mid:-3,bias:'thick',img:'p_kgn.jpg',ava:'a_kgn.jpg',
  desc:'インテリア事業家で、高級な碁盤と碁石を作る仕事もしていた。碁は趣味だが実力はかなりのもの。手厚い打ち回しと巧みな読みで全体にバランスの取れた碁を打つ、アマチュア囲碁界の実力者だ。'},
 {id:'dan_terr',name:'大輔',short:'大輔',tier:'dan',style:'terr',bias:'terrinv',img:'p_ojh.jpg',ava:'a_ojh.jpg',
  desc:'実利に明るい碁の高手。絶え間ない修練で自分の碁を作り上げていく努力家だが、大胆な削減の勝負手で相手の地を爆破する鋭い碁が一品。柔らかな外見にだまされてはいけない。'},
 {id:'dan_free',name:'竜平',short:'竜平',tier:'dan',style:'free',bias:'cosmic',img:'p_gsy.jpg',ava:'a_gsy.jpg',
  desc:'楽観派でとても自由奔放なスタイル、いわゆる宇宙流の高手。彼の碁で一番怖いのは、意図を探ろうとついて打っているうちにいつの間にか負けていることだ。無邪気な笑顔と好感の持てる顔にだまされて実力を出せないことも日常茶飯事。'},
 {id:'dan_solidatk',name:'広樹',short:'広樹',tier:'dan',style:'solidatk',img:'p_kjh2.jpg',ava:'a_kjh2.jpg',
  desc:'攻撃型の碁の高手。堅実さを土台にした華麗な攻めが一品。蝶のように舞い蜂のように刺すという表現がぴったりだ。数回の鋭い攻めで相手を満身創痍にする姿は、彼のクールな印象とも重なる。'},
 {id:'dan_calc',name:'基樹',short:'基樹',tier:'dan',style:'calc',img:'p_hsb.jpg',ava:'a_hsb.jpg',
  desc:'派手でもなく遅い碁だが、驚異的な読みと形勢判断、そして天才的な計算で、すべてが彼の計算の範囲内にある。最もAIらしい手を選ぶのが彼の強みで、計算で彼に勝つのは不可能だ。'},
 ...[].map(k=>({id:'dan_'+k,tier:'dan',style:k,placeholder:true,styleSlot:true,name:STY[k].name+' 有段者',short:STY[k].ch,desc:STY[k].dan})),
 {id:'pro_terr',name:'和彦',short:'和彦',tier:'pro',style:'terr',bias:'terrinv',img:'p_nkh.jpg',ava:'a_nkh.jpg',
  desc:'大輔の師匠で、プロ棋士にして実利型棋士の頂点に立つ。おとなしく穏やかに見える姿とは正反対に、執拗で粘り強い碁が印象的で、相手の地を爆破するように荒らしてしまう \'空き地の爆撃機\'という恐ろしい異名を持つ。'},
 {id:'pro_free',name:'真吾',short:'真吾',tier:'pro',style:'free',bias:'cosmic',img:'p_jmh.jpg',ava:'a_jmh.jpg',
  desc:'竜平の師匠で、自由奔放な模様の碁の頂点に立つ。彼の宇宙流は予測不能で、足が速いのに手が読めない自由さが特徴だ。イケオジの顔で笑う彼と向き合うと、一手一手がいっそう混乱して感じられる。'},
 {id:'pro_solidatk',name:'宗一郎',short:'宗一郎',tier:'pro',style:'solidatk',img:'p_jkh.jpg',ava:'a_jkh.jpg',
  desc:'広樹の師匠で、その攻めは囲碁の頂点にある。いわゆる \'刃の碁\'で、相手の急所を突いて蜂の巣にしてしまうのが得意技だ。優しそうなイケオジだが、眼差しと指先には冷気が漂い、隙を見せないことだけが生き残る道だ。'},
 {id:'pro_calc',name:'浩之',short:'浩之',tier:'pro',style:'calc',img:'p_sjj.jpg',ava:'a_sjj.jpg',
  desc:'基樹の師匠で、読みと形勢判断の頂点に立つ。AIとの誤差がほとんどなく、その天才的な計算力には誰も勝てない。ゆっくり碁盤を見つめる姿は瞑想しているようだが、頭の中はコンピューターのように数十手先まで見通している。'},
 ...[].map(k=>({id:'pro_'+k,tier:'pro',style:k,placeholder:true,styleSlot:true,name:STY[k].name+' 師匠',short:STY[k].ch,desc:STY[k].pro}))];
const oppById=id=>OPPONENTS.find(o=>o.id===id)||null;
function oppLevel(o){const base=levelById(o.tier);const mid=o.mid!=null?o.mid:base.mid;
 return {...base,mid,T:mid==null?0:lossOf(mid),range:o.range||base.range,midLabel:mid==null?base.midLabel:rankLabel(mid)}}
// 후보 수의 기풍 점수 (클수록 그 기풍다운 수)
function styleScore(style,p,b,color,moveNo){if(style==='bal'||p===A)return 0;const o=3-color,ln=line(p),x=p%N;
 const nb=[x>0?p-1:-1,x<N-1?p+1:-1,p-N,p+N].filter(q=>q>=0&&q<A);const dg=[x>0?p-N-1:-1,x<N-1?p-N+1:-1,x>0?p+N-1:-1,x<N-1?p+N+1:-1].filter(q=>q>=0&&q<A);
 const ownA=nb.filter(q=>b[q]===color).length,oppA=nb.filter(q=>b[q]===o).length,ownD=dg.filter(q=>b[q]===color).length;
 let near2=0;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const xx=x+dx,yy=Math.floor(p/N)+dy;if(xx>=0&&xx<N&&yy>=0&&yy<N&&b[yy*N+xx]===o)near2++}
 if(style==='terrinv'){let base=(ln<=3?1:0)+(ln===3?0.5:0)-(ln>=5?0.7:0)-(moveNo>150?0.5:0);let own5=0;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const xx=x+dx,yy=Math.floor(p/N)+dy;if(xx>=0&&xx<N&&yy>=0&&yy<N&&b[yy*N+xx]===color)own5++}
  if(moveNo>=40&&moveNo<=160&&ln>=3&&near2>=3&&near2>own5+1)base+=1.2;return base}
 if(style==='terr')return (ln<=3?1:0)+(ln===3?0.5:0)-(ln>=5?0.7:0)-(moveNo>150?0.5:0);
 if(style==='infl')return (ln>=4?1:0)+(ln>=5?0.4:0)-(ln<=2?1:0);
 if(style==='fight'){let press=0;for(const q of nb)if(b[q]===o){const g=KG.group(b,q);if(g.libs.size<=3)press+=0.6}return oppA*0.6+Math.min(near2,4)*0.15+press}
 if(style==='atari'){let v=0;const b2=b.slice();b2[p]=color;for(const q of nb)if(b2[q]===o){const g=KG.group(b2,q);v+=g.libs.size===1?1.5:g.libs.size===2?0.4:0}return v}
 if(style==='solidatk'){let v=0;const b2=b.slice();b2[p]=color;const me=KG.group(b2,p);if(me.libs.size<=2)v-=1.2;if(ownA||ownD)v+=0.5;
  const seen=new Set();for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const xx=x+dx,yy=Math.floor(p/N)+dy;if(xx<0||xx>=N||yy<0||yy>=N)continue;const q=yy*N+xx;if(b2[q]!==o||seen.has(q))continue;const g=KG.group(b2,q);g.g.forEach(z=>seen.add(z));if(g.libs.size<=3)v+=0.6}
  return v+oppA*0.25}
 if(style==='calc')return moveNo>150?0:ownA*0.3+ownD*0.2-(oppA>0&&ownA===0?0.4:0);
 if(style==='cosmic')return (ln>=4?0.8:0)+(ln>=5?0.6:0)+(ln>=6&&moveNo<80?0.4:0)-(ln<=2?0.8:0)-(ln===3&&moveNo<60?0.3:0);
 if(style==='moyo'){let own3=0;for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){if(Math.abs(dx)+Math.abs(dy)<2)continue;const xx=x+dx,yy=Math.floor(p/N)+dy;if(xx>=0&&xx<N&&yy>=0&&yy<N&&b[yy*N+xx]===color)own3++}
  return (ln>=4?0.6:0)+(ln>=5?0.4:0)+(own3>=1&&ownA===0?0.5:0)+oppA*0.15-(ln<=2?0.6:0)}
 if(style==='free')return (ln>=4?0.6:0)+(ln>=5?0.4:0)-(ln<=2?0.6:0);
 if(style==='thick')return ownA*0.5+ownD*0.3+(ownA>=2?0.4:0)-(oppA>0&&ownA===0?0.6:0);
 return 0}
// 레벨별 AI 착수 선택 (기풍 반영)
function pickAI(an,lvl,hist,style,b,color){const cs=an.cs;if(!cs.length)return an.best;style=style||'bal';
 const far=c=>hist.lastOpp!=null&&hist.lastOpp<A&&c.p<A&&!near(c.p,hist.lastOpp)?1:0;
 const sc=c=>{let v=b?styleScore(style,c.p,b,color||2,hist.moveNo||0):0;if(style==='book'&&c.p<A&&(hist.moveNo||0)<50)v+=Math.min(1.5,4*c.prior);if(style==='calc'&&c.p<A)v+=Math.min(1.5,3*c.prior);if((style==='free'||style==='cosmic')&&c.p<A)v+=Math.min(1.5,-0.25*Math.log(c.prior+1e-6))+0.5*far(c);return v};
 if(lvl.id==='pro'){if(style==='bal'||style==='calc')return an.best;const tol=style==='calc'?0.3:1.2;let bc=an.best,bv=-1e9;for(const c of cs){if(c.p===A||c.loss>tol)continue;const v=sc(c)-c.loss*0.7;if(v>bv){bv=v;bc=c}}return bc}
 const n=hist.n,sum=hist.sum;const T=style==='calc'?lvl.T*0.8:style==='moyo'&&(hist.moveNo||0)>150?lvl.T*1.6:lvl.T;const drift=n>=4?(T*n-sum)/Math.max(n,6):0;
 const phase=(hist.moveNo||60)<30?0.5:1.15;const mean=Math.min(T*2.5,Math.max(T*0.25,(T+drift)*phase));
 const t=-Math.log(1-Math.random()*0.999)*mean;
 let bestC=null,bs=1e9;for(const c of cs){if(c.p===A&&an.best.p!==A)continue;const s=Math.abs(c.loss-t)-0.5*Math.log(c.prior+1e-6)-1.2*sc(c);if(s<bs){bs=s;bestC=c}}
 return bestC||an.best}
// 통계와 리포트
function computeStats(rec){const ev=(rec.evals||[]).filter(e=>e&&e.mv!==A);const n=ev.length;if(!n)return null;
 const boards=replay(rec.moves).boards;const avg=f=>ev.reduce((a,e)=>a+f(e),0)/n;
 const ph=(a,b)=>{const s=ev.filter(e=>e.n>=a&&e.n<=b);return s.length?{acc:Math.round(s.reduce((x,e)=>x+e.acc,0)/s.length),loss:+(s.reduce((x,e)=>x+e.loss,0)/s.length).toFixed(2),n:s.length}:null};
 let own=0,contact=0,early=0,earlyN=0,center=0,low12=0;const fl={};
 ev.forEach(e=>{const bb=boards[e.n-1]||boards[0];const x=e.mv%N,nb=[x>0?e.mv-1:-1,x<N-1?e.mv+1:-1,e.mv-N,e.mv+N].filter(q=>q>=0&&q<A);
  if(nb.some(q=>bb[q]===1))own++;if(nb.some(q=>bb[q]===2))contact++;if(e.n<=50){earlyN++;if(line(e.mv)<=3)early++}if(line(e.mv)>=5)center++;if(line(e.mv)<=2&&e.n<=100)low12++;
  (e.flags||[]).forEach(f=>fl[f]=(fl[f]||0)+1)});
 const al=avg(e=>e.loss);const sc=scaleOf(al);
 // 표본이 적을수록 범위를 넓게
 const spread=n<40?4:n<80?3:2;
 return {n,acc:Math.round(avg(e=>e.acc)),loss:+al.toFixed(2),scale:sc,rank:rankLabel(sc),rankLo:rankLabel(sc-spread),rankHi:rankLabel(sc+spread),
  best:Math.round(ev.filter(e=>e.mv===e.best).length/n*100),good:Math.round(ev.filter(e=>e.loss<=1).length/n*100),
  big5:ev.filter(e=>e.loss>5).length,big10:ev.filter(e=>e.loss>10).length,p1:ph(1,50),p2:ph(51,150),p3:ph(151,999),
  own:Math.round(own/n*100),contact:Math.round(contact/n*100),early:earlyN?Math.round(early/earlyN*100):0,center:Math.round(center/n*100),low12,flags:fl,
  worst:ev.slice().sort((a,b)=>b.loss-a.loss).slice(0,5).map(e=>({n:e.n,mv:coord(e.mv),best:coord(e.best),loss:e.loss,text:e.text}))}}
function styleOf(s){const out=[];
 const thick=s.own>=45,fight=s.contact>=65,terr=s.early>=70,infl=s.early<=50||s.center>=30;
 let name=thick&&fight?'手厚い戦闘型':thick?'手厚い型':fight&&terr?'実利ベースの戦闘型':fight?'戦闘型':terr?'実利型':infl?'厚み型':'バランス型';
 out.push(`${name}です。`);
 out.push(`打った手の ${s.own}%が自分の石につなげた手で(${thick?'しっかりつなぐタイプ':'つなぐより足早に開くタイプ'}), ${s.contact}%が相手の石に接触した手です(${fight?'ツケて戦うのが好きです':'接触戦を比較的避けます'}).`);
 out.push(`序盤50手のうち1~3線への着手が ${s.early}%で ${terr?'隅と辺の実利を先に取る':infl?'中央と厚みを重視する':'実利と厚みをバランスよく見る'} 傾向で、5線以上の中央の手は ${s.center}%です。`);
 return {name,text:out.join(' ')}}
function prosCons(s){const P=[],C=[],f=s.flags||{};
 if(s.p1&&s.p1.acc>=70)P.push([s.p1.acc,`序盤の打ち回しが安定しています。50手までの一致率 ${s.p1.acc}%, 一手あたりの損 ${s.p1.loss}目です。`]);
 if(s.best>=30)P.push([s.best+40,`AI 1位と同じ手が ${s.best}%です。手を見る感覚が良いです。`]);
 if(s.good>=55)P.push([s.good,`打った手の ${s.good}%が損1目以内の好手です。`]);
 if(s.big10===0&&s.n>=30)P.push([80,'10目以上の大きなミスが一度もありませんでした。崩れない碁です。']);
 if((f.mustReply||0)<=1&&s.n>=30)P.push([60,'受けるべき所はほとんど逃しませんでした。守りの感覚が良いです。']);
 if(s.p3&&s.p1&&s.p3.acc>=s.p1.acc)P.push([65,`終盤にむしろ精度が上がります(終盤 ${s.p3.acc}%). ヨセと締めくくりが強みです。`]);
 if(s.own>=45)P.push([55,'石をうまくつないで弱点の少ない厚い形を作ります。']);
 if(s.contact>=65&&s.p2&&s.p2.acc>=55)P.push([58,'接近戦の中盤の戦いで大きく押されません。']);
 if((f.follow||0)>=3)C.push([f.follow*10,`手を抜くべき時に相手について打ったミスが ${f.follow}回です。 "本当に受ける必要がある?"とまず自問してみましょう。`]);
 if((f.mustReply||0)>=2)C.push([f.mustReply*12,`受けるべき時に手を抜いたミスが ${f.mustReply}回です。相手の手の狙いをまず確認しましょう。`]);
 if((f.atari||0)+(f.leftAtari||0)>=2)C.push([((f.atari||0)+(f.leftAtari||0))*12,`アタリの石を放置したり助けるのが遅れた場面が ${(f.atari||0)+(f.leftAtari||0)}回です。ダメが1~2つの自分の石から確認する習慣が必要です。`]);
 if((f.missCapture||0)>=2)C.push([f.missCapture*10,`取れる白石を逃した場面が ${f.missCapture}回です。`]);
 if(s.big10>=2)C.push([s.big10*15,`10目以上の大きなミスが ${s.big10}回ありました。勝負を分けるのはたいていこういう手です。`]);
 if(s.p1&&s.p3&&s.p3.acc<s.p1.acc-12)C.push([s.p1.acc-s.p3.acc+20,`終盤の精度が大きく落ちます(序盤 ${s.p1.acc}% → 終盤 ${s.p3.acc}%). 読みの体力とヨセの練習が必要です。`]);
 if(s.p1&&s.p2&&s.p2.acc<s.p1.acc-12)C.push([s.p1.acc-s.p2.acc+15,`中盤の戦いで精度が落ちます(序盤 ${s.p1.acc}% → 中盤 ${s.p2.acc}%). 死活・攻め合いの練習をおすすめします。`]);
 if(s.low12>=3||(f.lowLine||0)>=2)C.push([30+s.low12*3,`早い時期に1~2線に打った手が ${s.low12}手あります。1線の手はヨセまで後回しにしましょう。`]);
 if(s.own<30)C.push([35,'石と石のつながりが弱く、切られる弱点ができやすいです。']);
 if(!P.length)P.push([1,'大きな流れを大きく外さず最後まで打てたのが良い点です。']);
 if(!C.length)C.push([1,'はっきりした弱点は見当たりません。もっと強いレベルに上げてみましょう。']);
 return {pros:P.sort((a,b)=>b[0]-a[0]).slice(0,4).map(x=>x[1]),cons:C.sort((a,b)=>b[0]-a[0]).slice(0,4).map(x=>x[1])}}

// 自動練習プラン: [{text, act:{type:'ts',level}|{type:'play',level}}]
function planOf(s,levelId,result){const out=[],f=s.flags||{};const lvl=levelById(levelId);const idx=LEVELS.indexOf(lvl);
 const tsLv=s.scale<=-12?'入門':s.scale<=-6?'初級':'中級';
 const won=/^B\+/.test(result||'');
 if(lvl.mid!=null&&s.n>=30){
  if(won&&s.scale>=lvl.mid+2&&idx<LEVELS.length-1)out.push({text:`今回の対局はAI ${lvl.name}より強く打てました。次の対局は一段階上の ${LEVELS[idx+1].name}(${LEVELS[idx+1].range})で打ってみましょう。`,act:{type:'play',level:LEVELS[idx+1].id}});
  else if(!won&&s.scale<=lvl.mid-3&&idx>0)out.push({text:`AI ${lvl.name}はまだ手強いようです。 ${LEVELS[idx-1].name}(${LEVELS[idx-1].range})で2~3局勝ってから上がってきましょう。`,act:{type:'play',level:LEVELS[idx-1].id}});
  else out.push({text:`同じ ${lvl.name} レベルであと2局打つと推定棋力がより正確になります。`,act:{type:'play',level:lvl.id}})}
 const tactical=(f.atari||0)+(f.leftAtari||0)+(f.missCapture||0);
 if(tactical>=2||s.big10>=2)out.push({text:`アタリ・石取り関連のミスが ${tactical}回、10目以上のミスが ${s.big10}回です。詰碁 ${tsLv} の問題を1日10問ずつ解いて、ダメを数える目を養いましょう。`,act:{type:'ts',level:tsLv}});
 else out.push({text:`読みを保つために詰碁 ${tsLv} の問題を1日5~10問解いてみましょう。`,act:{type:'ts',level:tsLv}});
 if(s.p1&&s.p3&&s.p3.acc<s.p1.acc-12)out.push({text:`終盤の精度が ${s.p1.acc}%から ${s.p3.acc}%に落ちます。詰碁の中級のような長い手順の問題で最後まで読む練習をしましょう。`,act:{type:'ts',level:'中級'}});
 else if(s.p1&&s.p2&&s.p2.acc<s.p1.acc-12)out.push({text:`中盤の戦いで精度が落ちます(${s.p1.acc}% → ${s.p2.acc}%). 詰碁の初級で2~3手先を読む練習をしましょう。`,act:{type:'ts',level:'初級'}});
 if((f.follow||0)>=3)out.push({text:`相手について打ったミスが ${f.follow}回です。次の対局では打つ前に "本当に受ける必要がある?"と自問して、ついて打つミスを ${Math.max(1,f.follow-2)}回以下にするのを目標にしましょう。`});
 if((f.mustReply||0)>=2)out.push({text:`受けるべき時に手を抜いたミスが ${f.mustReply}回です。相手の手が自分の石のダメを減らしたかをまず確認する習慣をつけましょう。`});
 if(s.low12>=3)out.push({text:'100手までは1~2線に打たないルールを守ってみましょう。ヨセは盤面が落ち着いてから打ちます。'});
 if(s.p1&&s.p1.acc<60)out.push({text:`序盤50手の一致率が ${s.p1.acc}%です。隅 → シマリ・カカリ → 辺の順に打つ布石の基本を身につけ、70%を目指しましょう。`});
 return out.slice(0,5)}
function replay(moves){const g=new KG.Game();const boards=[g.b];for(const [c,p] of moves){g.play(p);boards.push(g.b)}return {g,boards}}
function sgfOf(rec){const lv=levelById(rec.level);let s=`(;GM[1]FF[4]SZ[19]KM[6.5]RU[Korean]PB[自分]PW[${rec.opp&&oppById(rec.opp)&&(!oppById(rec.opp).placeholder||oppById(rec.opp).styleSlot)?oppById(rec.opp).name+' ('+(oppById(rec.opp).range||lv.range)+')':'AI '+lv.name+'('+lv.range+')'}${!rec.opp&&rec.style&&rec.style!=='bal'?' '+styleById(rec.style).name:''}]DT[${(rec.date||'').slice(0,10)}]`;
 if(rec.result)s+=`RE[${rec.result}]`;const em=new Map((rec.evals||[]).map(e=>[e.n,e])),am=new Map((rec.ai||[]).map(e=>[e.n,e]));
 rec.moves.forEach(([c,p],i)=>{s+=`;${c===1?'B':'W'}[${p===A?'':String.fromCharCode(97+p%N)+String.fromCharCode(97+Math.floor(p/N))}]`;const e=em.get(i+1)||am.get(i+1);
  if(e)s+=`C[${e.acc!=null?'一致率 '+e.acc+'% · ':''}損 ${e.loss}目 · 推奨 ${coord(e.best)} · ${(e.text||'').replace(/[\]\\]/g,'')}]`});return s+')'}
function parseSGF(s){const out=[];const re=/;([BW])\[([a-s]{0,2})\]/g;let m;while((m=re.exec(s))){const c=m[1]==='B'?1:2;const p=m[2].length===2?(m[2].charCodeAt(1)-97)*N+(m[2].charCodeAt(0)-97):A;out.push([c,p])}return out}
const api={N,A,KOMI,COLS,coord,parseCoord,near,line,LEVELS,levelById,scaleOf,lossOf,rankLabel,cloneG,analyse,accOf,tagOf,commentUser,commentAI,pickAI,STYLES,styleById,styleScore,OPPONENTS,oppById,oppLevel,computeStats,styleOf,prosCons,planOf,replay,sgfOf,parseSGF};
if(typeof module!=='undefined')module.exports=api;else root.CORE=api;
})(this);
