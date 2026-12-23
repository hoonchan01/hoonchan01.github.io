(function(root){
const KG=root.KG||(typeof require!=='undefined'?require('./engine.js'):null);
const N=19,A=361,KOMI=6.5,COLS='ABCDEFGHJKLMNOPQRST';
const coord=p=>p===A?'패스':COLS[p%N]+(N-Math.floor(p/N));
const parseCoord=s=>{if(!s||s==='패스'||s==='pass')return A;return COLS.indexOf(s[0])+(N-parseInt(s.slice(1)))*N};
const near=(a,b)=>a<A&&b<A&&Math.max(Math.abs(a%N-b%N),Math.abs(Math.floor(a/N)-Math.floor(b/N)))<=2;
const line=p=>{const x=p%N,y=Math.floor(p/N);return Math.min(x,y,N-1-x,N-1-y)+1};

// 급수 척도: 1단=0, 2단=1 ... / 1급=-1, 10급=-10
const ANCH=[[0.25,5],[0.35,4],[0.6,3],[0.8,2],[1.0,1],[1.3,0],[1.8,-3],[2.3,-5],[2.8,-7.5],[3.4,-10],[4.0,-12.5],[4.7,-15],[5.5,-16.5],[6.5,-18],[8,-20],[10,-25]];
function scaleOf(loss){if(loss<=ANCH[0][0])return ANCH[0][1];for(let i=1;i<ANCH.length;i++){const [l1,s1]=ANCH[i-1],[l2,s2]=ANCH[i];if(loss<=l2)return s1+(s2-s1)*(loss-l1)/(l2-l1)}return ANCH[ANCH.length-1][1]}
function lossOf(s){for(let i=1;i<ANCH.length;i++){const [l1,s1]=ANCH[i-1],[l2,s2]=ANCH[i];if(s<=s1&&s>=s2)return l1+(l2-l1)*(s1-s)/(s1-s2)}return s>ANCH[0][1]?ANCH[0][0]:ANCH[ANCH.length-1][0]}
function rankLabel(s){if(s>=-0.5)return Math.max(1,Math.round(s)+1)+'단';return Math.max(1,Math.round(-s))+'급'}
const LEVELS=[
 {id:'intro',name:'입문',range:'18~15급',mid:-16.5,midLabel:'16.5급'},
 {id:'basic',name:'초급',range:'15~10급',mid:-12.5,midLabel:'12.5급'},
 {id:'mid',name:'중급',range:'10~5급',mid:-7.5,midLabel:'7.5급'},
 {id:'adv',name:'상급',range:'5~1급',mid:-3,midLabel:'3급'},
 {id:'dan',name:'유단자',range:'1~3단',mid:1,midLabel:'2단'},
 {id:'pro',name:'프로',range:'3단 이상',mid:null,midLabel:'최강 설정'}];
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
function tagOf(loss,isBest){return isBest?'최선':loss<=0.3?'최선급':loss<=1?'좋은 수':loss<=2.5?'무난':loss<=6?'아쉬움':loss<=12?'실수':'큰 실수'}
function commentUser(e,before,after,lastW){const L=e.loss,bst=coord(e.best),parts=[],flags=[];
 const base={'최선':'AI 1순위와 같은 수입니다.','최선급':`최선(${bst})과 차이가 거의 없는 좋은 수입니다.`,'좋은 수':'최선과 거의 차이가 없습니다.','무난':'조금 손해지만 흐름은 괜찮습니다.','아쉬움':`${L.toFixed(1)}집 정도 손해를 봤습니다.`,'실수':`${L.toFixed(1)}집 손해, 형세가 크게 흔들렸습니다.`,'큰 실수':`${L.toFixed(1)}집 손해. 승부가 바뀔 수 있는 수였습니다.`}[e.tag];
 parts.push(base);if(e.captured)parts.unshift(`${e.captured}점을 따냈습니다.`);
 if(e.mv!==e.best&&L>1){const bb=before.b;let save=false;
  for(let p=0;p<A;p++)if(bb[p]===1){const gr=KG.group(bb,p);if(gr.libs.size===1&&gr.libs.has(e.best)){save=true;break}}
  let capt=0;if(e.best<A){const r=KG.playOn(bb,e.best,1);if(r)capt=r.caps.length}
  if(save){parts.push(`단수에 몰린 흑돌을 ${bst}로 살리는 게 급했습니다.`);flags.push('atari')}
  else if(capt){parts.push(`${bst}로 백 ${capt}점을 따낼 수 있었습니다.`);flags.push('missCapture')}
  else if(lastW!=null&&near(e.best,lastW)&&!near(e.mv,lastW)){parts.push(`백의 직전 수에 응수가 필요한 장면이었습니다. 추천: ${bst}.`);flags.push('mustReply')}
  else if(lastW!=null&&!near(e.best,lastW)&&near(e.mv,lastW)){parts.push(`꼭 받을 필요는 없었습니다. 손을 빼고 ${bst}에 두는 게 더 컸습니다.`);flags.push('follow')}
  else parts.push(`AI 추천은 ${bst}입니다.`);
  if(e.mv<A&&line(e.mv)<=2&&e.n<80){parts.push('초반의 1~2선 수는 대개 작습니다.');flags.push('lowLine')}}
 if(e.mv<A&&L>2){const ab=after.b;for(let p=0;p<A;p++)if(ab[p]===1&&KG.group(ab,p).libs.size===1){parts.push('단수 상태인 흑돌이 남아 있습니다.');flags.push('leftAtari');break}}
 return {text:parts.join(' '),flags}}
function commentAI(e,lvl){if(lvl.id==='pro'||e.loss<=0.3)return e.mv===e.best?'AI가 최선으로 본 수입니다.':'최선급 수입니다.';
 if(e.loss<=2)return `최선(${coord(e.best)})과 큰 차이 없는 수입니다.`;
 return `${lvl.name} 수준에 맞춰 ${e.loss.toFixed(1)}집 느슨하게 둔 수입니다. 최선은 ${coord(e.best)}.`}
// 레벨별 AI 착수 선택
const STYLES=[
 {id:'bal',name:'균형',desc:'AI가 판단한 최선 위주'},
 {id:'terr',name:'실리형',desc:'귀와 변, 3선 이하로 집부터 챙김'},
 {id:'infl',name:'세력형',desc:'4선 이상, 중앙과 벽을 중시'},
 {id:'fight',name:'전투형',desc:'붙이고 끊고 공격하는 수 선호'},
 {id:'thick',name:'두터움형',desc:'자기 돌을 이어 약점 없이 둠'},
 {id:'free',name:'자유분방형',desc:'판 전체를 넓게, 예상 밖의 수로 흔듦'},
 {id:'solidatk',name:'견고한 공격형',desc:'자기 돌을 단단히 하고 약한 돌을 공격'},
 {id:'calc',name:'계산형',desc:'정확한 형세 판단과 끝내기'}];
const styleById=id=>STYLES.find(x=>x.id===id)||STYLES[0];
// 가상의 상대 인물. tier는 LEVELS의 단계, mid는 그 인물의 기준 기력(1단=0, 10급=-10), bias는 성격(착수 선호)
const STY={
 free:{name:'자유분방형',ch:'自',dan:'정석에 얽매이지 않고 판 전체를 넓게 쓰는 기풍. 중앙과 세력을 즐기고, 예상 밖의 수와 과감한 손빼기로 판을 흔든다.',pro:'자유분방한 기풍을 완성한 스승. 누구도 예상하지 못한 곳에서 판을 뒤집는 상상력과, 그것을 뒷받침하는 수읽기를 함께 갖췄다.'},
 solidatk:{name:'견고한 공격형',ch:'攻',dan:'자기 돌을 먼저 단단히 한 뒤 상대의 약한 돌을 끈질기게 몰아붙이는 기풍. 무리하지 않으면서 공격으로 이득을 쌓는다.',pro:'견고한 공격의 정점에 선 스승. 빈틈없는 행마로 상대를 몰아붙여, 공격하는 동안 저절로 집과 세력이 따라온다.'},
 calc:{name:'계산형',ch:'計',dan:'화려하지는 않지만 형세 판단과 계산이 정확한 기풍. 앞서면 단단히 지키고, 끝내기에서 반집까지 챙긴다.',pro:'정확한 계산의 대명사인 스승. 큰 실수 없이 판을 정리하고, 끝내기에서 상대가 모르는 사이에 승부를 굳힌다.'},
 terr:{name:'실리형',ch:'實',dan:'귀와 변의 확실한 집을 먼저 챙기고, 상대의 세력은 나중에 깊이 들어가 삭감하는 실리파 기풍.',pro:'실리 바둑을 완성한 스승. 일찍 집을 앞서 놓고, 상대 세력 안에 들어가 사는 솜씨가 일품이다.'}};
const OPPONENTS=[
 {id:'eunwoo',name:'김은우',short:'은우',tier:'intro',range:'18~16급',mid:-17,bias:'atari',img:'p_kew.jpg',ava:'a_kew.jpg',
  desc:'이제 갓 바둑을 배운 초등학생 은우는 학교 숙제보다 바둑 두는 걸 더 좋아한다. 돌을 에워싸서 단수 치는 것을 좋아하는, 아직 어설프지만 잠재력이 풍부한 학생이다.'},
 {id:'hosik',name:'이호식',short:'호식',tier:'basic',range:'15~10급',mid:-12.5,bias:'book',img:'p_lhs.jpg',ava:'a_lhs.jpg',
  desc:'컴퓨터공학을 전공하는 대학생으로, 바둑 동아리에 가입한 지 얼마 되지 않았다. 기본적인 정석과 포석을 바탕으로 두는 걸 좋아하지만, 감각에 의존해 손이 너무 빠르고 수읽기의 깊이는 아직 많이 부족하다.'},
 {id:'chaeyeon',name:'김채연',short:'채연',tier:'mid',range:'10~5급',mid:-7.5,bias:'moyo',img:'p_kcy.jpg',ava:'a_kcy.jpg',
  desc:'디자이너 겸 프리랜서 모델. 취미로 바둑 두는 것을 좋아하며, 어느 정도 깊이가 있는 바둑을 둔다. 모양을 잘 만들어 가서, 자유로운 디자이너의 감각으로 중앙에 큰 집을 짓는 스타일이다. 전투도 제법 즐기지만 실수가 많고, 후반 끝내기가 약하다.'},
 {id:'gyunam',name:'김규남',short:'규남',tier:'adv',range:'5~1급',mid:-3,bias:'thick',img:'p_kgn.jpg',ava:'a_kgn.jpg',
  desc:'인테리어 사업가로, 고급 바둑판과 바둑돌을 만드는 일도 했다. 바둑은 취미지만 실력이 상당하다. 두터운 운영과 능숙한 수읽기로 전반적으로 균형 있는 바둑을 두는, 아마추어 바둑계의 실력자이다.'},
 {id:'dan_terr',name:'오정희',short:'정희',tier:'dan',style:'terr',bias:'terrinv',img:'p_ojh.jpg',ava:'a_ojh.jpg',
  desc:'실리에 밝은 바둑 고수. 끊임없는 수련으로 자신의 바둑을 만들어 가는 노력가이지만, 과감한 삭감의 승부수로 상대의 집을 폭파시키는 매서운 바둑이 일품이다. 부드러운 외모에 속지 말자.'},
 {id:'dan_free',name:'고신용',short:'신용',tier:'dan',style:'free',bias:'cosmic',img:'p_gsy.jpg',ava:'a_gsy.jpg',
  desc:'낙관파이자 매우 자유분방한 스타일, 일명 우주류 바둑의 고수이다. 그의 바둑에서 가장 무서운 점은, 의도를 파악하려고 따라 두다 보면 어느새 바둑이 져 있다는 것이다. 순수한 웃음과 호감형 얼굴에 속아 제 실력을 발휘하지 못하는 경우가 다반사다.'},
 {id:'dan_solidatk',name:'강진혁',short:'진혁',tier:'dan',style:'solidatk',img:'p_kjh2.jpg',ava:'a_kjh2.jpg',
  desc:'공격형 바둑의 고수. 견고함을 바탕으로 한 화려한 공격이 일품이다. 나비처럼 날아서 벌처럼 쏜다는 표현이 딱 맞다. 몇 번의 날카로운 공격으로 상대를 만신창이로 만드는 모습이 차가운 그의 인상과도 닮아 있다.'},
 {id:'dan_calc',name:'한성범',short:'성범',tier:'dan',style:'calc',img:'p_hsb.jpg',ava:'a_hsb.jpg',
  desc:'화려하지도 않고 느린 바둑이지만, 엄청난 수읽기와 형세 판단, 그리고 천재적인 계산으로 모든 것이 그의 계산 범위 안에 들어와 있다. 가장 AI다운 수를 고르는 게 그의 강점이며, 계산으로 그를 이기는 것은 불가능하다.'},
 ...[].map(k=>({id:'dan_'+k,tier:'dan',style:k,placeholder:true,styleSlot:true,name:STY[k].name+' 유단자',short:STY[k].ch,desc:STY[k].dan})),
 {id:'pro_terr',name:'남기현',short:'기현',tier:'pro',style:'terr',bias:'terrinv',img:'p_nkh.jpg',ava:'a_nkh.jpg',
  desc:'오정희의 스승으로, 프로 바둑기사이자 실리형 기사의 정점에 있다. 유순하고 온화해 보이는 모습과는 정반대로 집요하고 끈질긴 바둑이 인상적이며, 상대의 집을 폭파하듯 털어 버리는 \'빈집 폭격기\'라는 무시무시한 별명을 가지고 있다.'},
 {id:'pro_free',name:'장민환',short:'민환',tier:'pro',style:'free',bias:'cosmic',img:'p_jmh.jpg',ava:'a_jmh.jpg',
  desc:'고신용의 스승으로, 자유분방한 세력 바둑의 정점에 있다. 그의 우주류는 예측할 수 없고, 발 빠르면서도 수를 읽을 수 없는 자유로움이 특징이다. 미중년의 얼굴로 웃는 그를 마주하면, 한 수 한 수가 더욱 혼란스럽게 느껴진다.'},
 {id:'pro_solidatk',name:'정경훈',short:'경훈',tier:'pro',style:'solidatk',img:'p_jkh.jpg',ava:'a_jkh.jpg',
  desc:'강진혁의 스승으로, 그의 공격은 바둑의 정점에 있다. 일명 \'칼침 바둑\'으로, 상대의 급소를 찍어 눌러 벌집으로 만들어 버리는 것이 주특기다. 인자해 보이는 미중년이지만 눈빛과 손끝에는 한기가 서려 있어, 빈틈을 보이지 않는 것만이 살길이다.'},
 {id:'pro_calc',name:'성종준',short:'종준',tier:'pro',style:'calc',img:'p_sjj.jpg',ava:'a_sjj.jpg',
  desc:'한성범의 스승으로, 수읽기와 형세 판단의 정점에 있다. AI와 오차가 거의 없으며, 그의 천재적인 계산 실력은 누구도 이길 수 없다. 천천히 바둑판을 응시하는 모습은 명상에 잠긴 듯하지만, 그의 머릿속은 컴퓨터처럼 몇십 수 앞까지 내다보고 있다.'},
 ...[].map(k=>({id:'pro_'+k,tier:'pro',style:k,placeholder:true,styleSlot:true,name:STY[k].name+' 스승',short:STY[k].ch,desc:STY[k].pro}))];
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
 let name=thick&&fight?'두터운 전투형':thick?'두터움형':fight&&terr?'실리 기반 전투형':fight?'전투형':terr?'실리형':infl?'세력형':'균형형';
 out.push(`${name}입니다.`);
 out.push(`둔 수의 ${s.own}%가 자기 돌에 이어 붙인 수이고(${thick?'단단하게 연결하는 편':'연결보다 발 빠르게 벌리는 편'}), ${s.contact}%가 상대 돌에 접촉한 수입니다(${fight?'붙여서 싸우는 걸 즐깁니다':'접촉 전투를 비교적 피합니다'}).`);
 out.push(`초반 50수 중 1~3선 착수가 ${s.early}%로 ${terr?'귀와 변의 실리를 먼저 챙기는':infl?'중앙과 세력을 중시하는':'실리와 세력을 고르게 보는'} 성향이고, 5선 이상 중앙 수는 ${s.center}%입니다.`);
 return {name,text:out.join(' ')}}
function prosCons(s){const P=[],C=[],f=s.flags||{};
 if(s.p1&&s.p1.acc>=70)P.push([s.p1.acc,`초반 운영이 안정적입니다. 50수까지 적합률 ${s.p1.acc}%, 한 수당 손해 ${s.p1.loss}집입니다.`]);
 if(s.best>=30)P.push([s.best+40,`AI 1순위와 같은 수가 ${s.best}%입니다. 수를 보는 감각이 좋습니다.`]);
 if(s.good>=55)P.push([s.good,`둔 수의 ${s.good}%가 손해 1집 이내의 좋은 수입니다.`]);
 if(s.big10===0&&s.n>=30)P.push([80,'10집 이상의 큰 실수가 한 번도 없었습니다. 무너지지 않는 바둑입니다.']);
 if((f.mustReply||0)<=1&&s.n>=30)P.push([60,'받아야 할 곳은 거의 놓치지 않았습니다. 수비 감각이 좋습니다.']);
 if(s.p3&&s.p1&&s.p3.acc>=s.p1.acc)P.push([65,`후반에 오히려 정확도가 올라갑니다(후반 ${s.p3.acc}%). 끝내기와 마무리가 강점입니다.`]);
 if(s.own>=45)P.push([55,'돌을 잘 이어 가서 약점이 적은 두터운 모양을 만듭니다.']);
 if(s.contact>=65&&s.p2&&s.p2.acc>=55)P.push([58,'붙어서 싸우는 중반 전투에서 크게 밀리지 않습니다.']);
 if((f.follow||0)>=3)C.push([f.follow*10,`손을 빼야 할 때 상대를 따라 둔 실수가 ${f.follow}번입니다. "꼭 받아야 하나?"를 먼저 물어보세요.`]);
 if((f.mustReply||0)>=2)C.push([f.mustReply*12,`받아야 할 때 손을 뺀 실수가 ${f.mustReply}번입니다. 상대 수의 위협을 먼저 확인하세요.`]);
 if((f.atari||0)+(f.leftAtari||0)>=2)C.push([((f.atari||0)+(f.leftAtari||0))*12,`단수에 몰린 돌을 방치하거나 늦게 살린 장면이 ${(f.atari||0)+(f.leftAtari||0)}번입니다. 활로가 1~2개인 내 돌부터 확인하는 습관이 필요합니다.`]);
 if((f.missCapture||0)>=2)C.push([f.missCapture*10,`따낼 수 있는 백돌을 놓친 장면이 ${f.missCapture}번입니다.`]);
 if(s.big10>=2)C.push([s.big10*15,`10집 이상 큰 실수가 ${s.big10}번 나왔습니다. 승부를 가르는 건 대부분 이런 수입니다.`]);
 if(s.p1&&s.p3&&s.p3.acc<s.p1.acc-12)C.push([s.p1.acc-s.p3.acc+20,`후반 정확도가 크게 떨어집니다(초반 ${s.p1.acc}% → 후반 ${s.p3.acc}%). 수읽기 체력과 끝내기 연습이 필요합니다.`]);
 if(s.p1&&s.p2&&s.p2.acc<s.p1.acc-12)C.push([s.p1.acc-s.p2.acc+15,`중반 전투에서 정확도가 떨어집니다(초반 ${s.p1.acc}% → 중반 ${s.p2.acc}%). 사활·수상전 연습을 권합니다.`]);
 if(s.low12>=3||(f.lowLine||0)>=2)C.push([30+s.low12*3,`이른 시기에 1~2선에 둔 수가 ${s.low12}개 있습니다. 1선 수는 끝내기 때까지 미루세요.`]);
 if(s.own<30)C.push([35,'돌 사이 연결이 약해 끊기는 약점이 생기기 쉽습니다.']);
 if(!P.length)P.push([1,'큰 흐름을 크게 놓치지 않고 끝까지 둔 점이 좋습니다.']);
 if(!C.length)C.push([1,'뚜렷한 약점이 보이지 않습니다. 더 강한 레벨로 올려 보세요.']);
 return {pros:P.sort((a,b)=>b[0]-a[0]).slice(0,4).map(x=>x[1]),cons:C.sort((a,b)=>b[0]-a[0]).slice(0,4).map(x=>x[1])}}

// 자동 연습 계획: [{text, act:{type:'ts',level}|{type:'play',level}}]
function planOf(s,levelId,result){const out=[],f=s.flags||{};const lvl=levelById(levelId);const idx=LEVELS.indexOf(lvl);
 const tsLv=s.scale<=-12?'입문':s.scale<=-6?'초급':'중급';
 const won=/^B\+/.test(result||'');
 if(lvl.mid!=null&&s.n>=30){
  if(won&&s.scale>=lvl.mid+2&&idx<LEVELS.length-1)out.push({text:`이번 판은 AI ${lvl.name}보다 강하게 뒀습니다. 다음 대국은 한 단계 위인 ${LEVELS[idx+1].name}(${LEVELS[idx+1].range})로 두어 보세요.`,act:{type:'play',level:LEVELS[idx+1].id}});
  else if(!won&&s.scale<=lvl.mid-3&&idx>0)out.push({text:`AI ${lvl.name}가 아직 버겁습니다. ${LEVELS[idx-1].name}(${LEVELS[idx-1].range})에서 두세 판 이겨 본 뒤 올라오세요.`,act:{type:'play',level:LEVELS[idx-1].id}});
  else out.push({text:`같은 ${lvl.name} 레벨로 두 판 더 두면 예상 기력이 더 정확해집니다.`,act:{type:'play',level:lvl.id}})}
 const tactical=(f.atari||0)+(f.leftAtari||0)+(f.missCapture||0);
 if(tactical>=2||s.big10>=2)out.push({text:`단수·따내기 관련 실수가 ${tactical}번, 10집 이상 실수가 ${s.big10}번입니다. 사활 ${tsLv} 문제를 하루 10개씩 풀어 활로 세는 눈을 기르세요.`,act:{type:'ts',level:tsLv}});
 else out.push({text:`수읽기 유지를 위해 사활 ${tsLv} 문제를 하루 5~10개 풀어 보세요.`,act:{type:'ts',level:tsLv}});
 if(s.p1&&s.p3&&s.p3.acc<s.p1.acc-12)out.push({text:`후반 정확도가 ${s.p1.acc}%에서 ${s.p3.acc}%로 떨어집니다. 사활 중급처럼 긴 수순 문제로 끝까지 읽는 연습을 하세요.`,act:{type:'ts',level:'중급'}});
 else if(s.p1&&s.p2&&s.p2.acc<s.p1.acc-12)out.push({text:`중반 전투에서 정확도가 떨어집니다(${s.p1.acc}% → ${s.p2.acc}%). 사활 초급으로 두세 수 앞을 읽는 연습을 하세요.`,act:{type:'ts',level:'초급'}});
 if((f.follow||0)>=3)out.push({text:`상대를 따라 둔 실수가 ${f.follow}번입니다. 다음 대국에서는 두기 전에 "꼭 받아야 하나?"를 묻고, 따라 두기 실수 ${Math.max(1,f.follow-2)}번 이하를 목표로 하세요.`});
 if((f.mustReply||0)>=2)out.push({text:`받아야 할 때 손을 뺀 실수가 ${f.mustReply}번입니다. 상대 수가 내 돌의 활로를 줄였는지 먼저 확인하는 습관을 들이세요.`});
 if(s.low12>=3)out.push({text:'100수 전에는 1~2선에 두지 않는 규칙을 지켜 보세요. 끝내기는 판이 정리된 뒤에 합니다.'});
 if(s.p1&&s.p1.acc<60)out.push({text:`초반 50수 적합률이 ${s.p1.acc}%입니다. 귀 → 굳힘·걸침 → 변 순서로 두는 포석 기본을 익혀 70%를 목표로 하세요.`});
 return out.slice(0,5)}
function replay(moves){const g=new KG.Game();const boards=[g.b];for(const [c,p] of moves){g.play(p);boards.push(g.b)}return {g,boards}}
function sgfOf(rec){const lv=levelById(rec.level);let s=`(;GM[1]FF[4]SZ[19]KM[6.5]RU[Korean]PB[나]PW[${rec.opp&&oppById(rec.opp)&&(!oppById(rec.opp).placeholder||oppById(rec.opp).styleSlot)?oppById(rec.opp).name+' ('+(oppById(rec.opp).range||lv.range)+')':'AI '+lv.name+'('+lv.range+')'}${!rec.opp&&rec.style&&rec.style!=='bal'?' '+styleById(rec.style).name:''}]DT[${(rec.date||'').slice(0,10)}]`;
 if(rec.result)s+=`RE[${rec.result}]`;const em=new Map((rec.evals||[]).map(e=>[e.n,e])),am=new Map((rec.ai||[]).map(e=>[e.n,e]));
 rec.moves.forEach(([c,p],i)=>{s+=`;${c===1?'B':'W'}[${p===A?'':String.fromCharCode(97+p%N)+String.fromCharCode(97+Math.floor(p/N))}]`;const e=em.get(i+1)||am.get(i+1);
  if(e)s+=`C[${e.acc!=null?'적합률 '+e.acc+'% · ':''}손해 ${e.loss}집 · 추천 ${coord(e.best)} · ${(e.text||'').replace(/[\]\\]/g,'')}]`});return s+')'}
function parseSGF(s){const out=[];const re=/;([BW])\[([a-s]{0,2})\]/g;let m;while((m=re.exec(s))){const c=m[1]==='B'?1:2;const p=m[2].length===2?(m[2].charCodeAt(1)-97)*N+(m[2].charCodeAt(0)-97):A;out.push([c,p])}return out}
const api={N,A,KOMI,COLS,coord,parseCoord,near,line,LEVELS,levelById,scaleOf,lossOf,rankLabel,cloneG,analyse,accOf,tagOf,commentUser,commentAI,pickAI,STYLES,styleById,styleScore,OPPONENTS,oppById,oppLevel,computeStats,styleOf,prosCons,planOf,replay,sgfOf,parseSGF};
if(typeof module!=='undefined')module.exports=api;else root.CORE=api;
})(this);
