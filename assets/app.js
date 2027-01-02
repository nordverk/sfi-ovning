'use strict';
const CFG=window.APP_CFG,$=s=>document.querySelector(s);
const LANG=CFG.kind==='tolk'?((new URLSearchParams(location.search).get('lang'))||localStorage.getItem('tolk:lang')||'zh'):((new URLSearchParams(location.search).get('lang'))||localStorage.getItem('sfi:lang')||'zh');
if(CFG.kind==='tolk'){localStorage.setItem('tolk:lang',LANG);CFG.catalog=LANG==='en'?'tolk-catalog.en.json':'tolk-catalog.json';CFG.key=LANG==='en'?'tolk:en:':'tolk:';CFG.waitText=LANG==='en'?'Interpret now':'请口译';CFG.sub1=LANG==='en'?'Original only':'只原文';CFG.sub2=LANG==='en'?'Original + translation':'原文+译文';CFG.groupLabel=LANG==='en'?'Department / topic':'科室/主题';document.documentElement.lang=LANG==='en'?'en':'zh-CN'}
const T=(zh,en,third)=>LANG==='en'?en:(LANG==='sv'&&CFG.kind==='sfi'&&third&&!/[\u0600-\u06ff]/.test(third)?third:(LANG==='sv'?en:(LANG==='ar'?third:zh)));const U=(zh,en,sv)=>LANG==='en'?en:LANG==='sv'?sv:zh;
/* L3: zh/en/sv for svenska-ovning, zh/en/ar for tolk (shared player code) */
const L3=(zh,en,sv,ar)=>CFG.kind==='sfi'?U(zh,en,sv):T(zh,en,ar);
let EPS=[],SYN=[],domain=CFG.defaultDomain||'all',group='all',query='',filter='all',cross=false,deptTag='';
let cur=null,tl=[],audio=new Audio();audio.preload='metadata';
/* Dictation (diktamen) uses ONE shared Audio element: previously each
   sentence render created a new Audio(), so prev/next/select left the
   old sentence playing and the new one overlapped it (Xi 2026-12-30).
   stopDikt() runs on every render() (any navigation) and before play. */
let diktAudio=null;
function stopDikt(){if(!diktAudio)return;try{diktAudio.pause()}catch(e){}diktAudio.onerror=null;try{diktAudio.removeAttribute('src');diktAudio.load()}catch(e){}}
let playerOpen=false,playerObserver=null,playerInView=true;
let view='home',expandedGroup=null,shownByGroup={};const PAGE=20;
let waitFactor=1,autoSkip=false,sentenceMode=false,subMode=2;
let sentencePausedAt=-1,extendTimer=null,extendUntil=0,rafId=null,lastTickTurn=-1,skipArmedFor=-1;
const store={get(k,d){try{const v=JSON.parse(localStorage.getItem(CFG.key+k));return v??d}catch(e){return d}},set(k,v){try{localStorage.setItem(CFG.key+k,JSON.stringify(v))}catch(e){}}};
let practiced=new Set(store.get('practiced',[]));
waitFactor=store.get('wait',1);autoSkip=store.get('autoskip',false);sentenceMode=store.get('sentence',false);subMode=store.get('sub',2);cross=store.get('cross',false);let sfiLevel=store.get('level','sfi-d');if(sfiLevel==='sfi-a'||sfiLevel==='sfi-b')sfiLevel='sfi-c';
/* ?level=c|d|sva deep link (Xi 2026-12-30): opening the URL selects
   that level and remembers it; full names sfi-c/sfi-d/sva-g2 also
   accepted, invalid values ignored. Changing level in the UI updates
   the URL param (replaceState, keeps ?lang) so links are shareable. */
const LEVEL_URL={'sfi-a':'a','sfi-b':'b','sfi-c':'c','sfi-d':'d','sva-g1':'sva-g1','sva-g2':'sva','sva-g3':'sva3','sva-g4':'sva4','sva-1':'sva1','sva-2':'sva2','sva-3':'sva-niva3'};
const syncLevelURL=()=>{if(CFG.kind!=='sfi')return;try{const u=new URL(location.href);u.searchParams.set('level',LEVEL_URL[sfiLevel]||'d');history.replaceState(null,'',u)}catch(e){}};
if(CFG.kind==='sfi'){const lp=(new URLSearchParams(location.search).get('level')||'').toLowerCase();const lm={a:'sfi-a','sfi-a':'sfi-a',b:'sfi-b','sfi-b':'sfi-b',c:'sfi-c','sfi-c':'sfi-c',d:'sfi-d','sfi-d':'sfi-d',g1:'sva-g1','sva-g1':'sva-g1','sva-grund-1':'sva-g1',sva:'sva-g2','sva-g2':'sva-g2',g2:'sva-g2','sva-grund-2':'sva-g2',sva3:'sva-g3','sva-g3':'sva-g3',g3:'sva-g3','sva-grund-3':'sva-g3',sva4:'sva-g4','sva-g4':'sva-g4',g4:'sva-g4','sva-grund-4':'sva-g4',sva1:'sva-1','sva-1':'sva-1',sva2:'sva-2','sva-2':'sva-2','sva-niva3':'sva-3','sva-3':'sva-3',niva3:'sva-3'};if(lm[lp]&&lm[lp]!=='sfi-a'&&lm[lp]!=='sfi-b'){sfiLevel=lm[lp];store.set('level',sfiLevel);syncLevelURL()}}
let autoNextMode=store.get('autonextmode',null);if(!['off','next','todo'].includes(autoNextMode))autoNextMode=store.get('autonext',false)===true?'next':'off';let autoMark=store.get('automark',false)===true,bgMode=store.get('bgmode','background');if(bgMode!=='autostop')bgMode='background';let bgAutoPaused=false;
let autoNextTimer=null,autoNextGen=0,chimeAudio=null;
let RW=null,rwView=null,rwItem=null,skill='tingli',dictSnap=null,examTimer=null;const LEVEL_LETTER={'sfi-a':'A','sfi-b':'B','sfi-c':'C','sfi-d':'D','sva-g1':'G1','sva-g2':'G2','sva-g3':'G3','sva-g4':'G4','sva-1':'SVA1','sva-2':'SVA2','sva-3':'SVA3'};
const levelLetter=()=>LEVEL_LETTER[sfiLevel]||'D';
const levelNameFor=l=>l&&l.startsWith('sva-g')?'SVA grund delkurs '+l.slice(-1):l.startsWith('sva-')?'SVA nivå '+l.slice(-1):'SFI '+(LEVEL_LETTER[l]||'D');
const levelName=()=>levelNameFor(sfiLevel);
const domainLabel=e=>LANG==='zh'?(e.domain_zh||levelNameFor(e.domain)):levelNameFor(e.domain);const KIND_LABEL={informal:'非正式信',formal:'正式信',insandare:'读者来信 insändare',argumenterande:'议论文',utredande:'说明文 utredande',sammanfattning:'摘要 sammanfattning',presentation:'正式演讲',referat:'摘要 referat'};
const KIND_LOC={en:{informal:'Informal letter',formal:'Formal letter',insandare:'Letter to the editor',argumenterande:'Argumentative text',utredande:'Expository text',sammanfattning:'Summary',debattinlagg:'Debate article',utredande_text:'Expository text',presentation:'Presentation',referat:'Summary of a source'},sv:{informal:'Informellt brev',formal:'Formellt brev',insandare:'Insändare',argumenterande:'Argumenterande text',utredande:'Utredande text',sammanfattning:'Sammanfattning',debattinlagg:'Debattinlägg',utredande_text:'Utredande text',presentation:'Presentation',referat:'Referat'}};
const kindLabel=k=>(KIND_LOC[LANG]&&KIND_LOC[LANG][k])||KIND_LABEL[k]||k;
const fmt=s=>{s=Math.max(0,Math.round(s||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/å|ä/g,'a').replace(/ö/g,'o').trim();
const SPEEDS=[1,1.1,1.25,1.5,0.75];let speedIdx=Math.max(0,SPEEDS.indexOf(store.get('speed',1)));const speed=()=>SPEEDS[speedIdx];
const syncSpeed=()=>{const wide=window.innerWidth>=560;['#speed','#minispeed'].forEach(sel=>{const b=$(sel);if(b){b.textContent=(sel==='#speed'&&wide?L3('播放速度 ','Playback speed ','Uppspelningshastighet ','سرعة التشغيل '):L3('速度 ','Speed ','Hastighet ','السرعة '))+speed()+'×';b.setAttribute('aria-label',L3('播放速度 ','Playback speed ','Uppspelningshastighet ','سرعة التشغيل ')+speed()+'×'+L3('，点击切换',', tap to change',', tryck för att byta','، انقر للتبديل'));b.title=L3('播放速度，点击切换','Playback speed, tap to change','Uppspelningshastighet, tryck för att byta','سرعة التشغيل، انقر للتبديل')}})};window.addEventListener('resize',()=>syncSpeed());
const TAG_LABELS=window.TAG_LABELS||{};
const tagLabel=t=>{if(LANG==='en')return /[\u4e00-\u9fff]/.test(t)?null:t;const l=TAG_LABELS[t];if(l)return l.split(' (')[0];return /[\u4e00-\u9fff]/.test(t)?t:null};
const displayTags=e=>{const seen=new Set(),out=[];for(const t of e.tags||[]){const l=tagLabel(t);if(l&&!seen.has(l)){seen.add(l);out.push([t,l])}}return out};
/* svenska-ovning en/sv: episode titles/groups come from catalog
   title_en / title_sv_full, never the Chinese title (Xi 2026-12-30) */
const GROUP_LOC={en:{'情景问答':'Dialogue Q&A','跟读':'Shadowing','复述':'Retelling','听写':'Dictation'},sv:{'情景问答':'Dialogfrågor','跟读':'Eftersägning','复述':'Återberätta','听写':'Diktamen'}};
const groupLoc=g=>(CFG.kind==='sfi'&&GROUP_LOC[LANG]&&GROUP_LOC[LANG][g])||tagLabel(g)||g;
const epTitle=e=>{if(CFG.kind!=='sfi'||LANG==='zh')return e.title;if(LANG==='en')return e.title_en||e.title_sv||e.title;if(LANG==='sv')return e.title_sv_full||e.title_sv||e.title;return e.title};

function termIn(hay,term){if(!term)return false;if(term.length<=3&&/^[a-z0-9]+$/.test(term))return new RegExp('(^|[^a-z0-9])'+term+'([^a-z0-9]|$)').test(hay);return hay.includes(term)}
function stemIn(hay,term){const st=term.replace(/(en|et|na|n)$/,'');return st.length>=6&&st!==term&&hay.includes(st)}
function applyStatic(){
  if(CFG.kind!=='tolk')return;
  const seg=$('#langseg');if(seg){seg.querySelectorAll('button').forEach(b=>{b.classList.toggle('on',b.dataset.lang===LANG);b.onclick=()=>{if(b.dataset.lang!==LANG){localStorage.setItem('tolk:lang',b.dataset.lang);location.search='?lang='+b.dataset.lang}}})}
  if(LANG!=='en')return;
  document.title='Swedish Interpreting Practice · Kontakttolk';
  const h=document.querySelector('header h1');if(h)h.textContent='Swedish Interpreting Practice · Kontakttolk';
  const hp=document.querySelector('header p');if(hp)hp.textContent='General / Social / Medical / Migration / Legal — listen, interpret, then hear the reference';
  const set=(id,t)=>{const e=$(id);if(e)e.textContent=t};
  set('#clear','✕ Clear');set('#backbtn','← Categories');set('#continue','▶ Continue');
  set('#play','▶ Play');set('#back','−10s');set('#fwd','+10s');set('#prev','◀ Previous');set('#next','Next ▶');
  set('#skip','Skip wait');set('#wminus','Wait −');set('#wplus','Wait +');set('#nextep','Next episode');
  const f=$('#filter');if(f)f.innerHTML='<option value="all">All</option><option value="todo">Not done</option><option value="done">Done</option>';
  const foot=document.querySelector('.foot');if(foot)foot.textContent='Simulated dialogues for practice only; medical/legal content is not professional advice.';
}
async function init(){applyStatic();bindPlayer();syncToggles();
  try{const d=await(await fetch(CFG.catalog,{cache:'no-cache'})).json();EPS=d.episodes||[];SYN=d.synonyms||[];}
  catch(e){$('#list').textContent=T('目录加载失败，请刷新。','Failed to load catalogue. Please refresh.');return}
  practiced=new Set([...practiced].filter(id=>EPS.some(e=>e.id===id)));store.set('practiced',[...practiced]);
  const MODE_ALIAS={dialogue:'情景问答 情景 对话 问答 dialogue',shadowing:'跟读 shadowing',retelling:'复述 retelling',dictation:'听写 dictation'};
  const synEntries=(SYN||[]).map(x=>({all:[x.tag,x.zh,...(x.zh||'').split(/[/、]/),...(x.aliases||[])].map(norm).filter(Boolean),zhParts:(x.zh||'').split(/[/、]/).map(norm).filter(Boolean)}));
  EPS.forEach((e,i)=>{e._idx=i;
    const base=norm([e.id,e.title,e.title_en||'',e.title_sv,e.title_sv_full||'',e.group,e.domain,e.domain_zh,e.mode,MODE_ALIAS[e.mode]||'',(e.tags||[]).join(' ')+' '+(e.tags||[]).map(t=>TAG_LABELS[t]||'').join(' ')].join(' '));
    const zhTokens=[e.group,e.domain_zh,...(e.tags||[])].filter(t=>t&&/[\u4e00-\u9fff]/.test(t)&&t.length>=2);
    const extra=[];
    for(const en of synEntries){
      const hit=en.all.some(a=>termIn(base,a)||stemIn(base,a))||en.zhParts.some(z=>zhTokens.some(t=>z.includes(t)||t.includes(z)));
      if(hit)extra.push(...en.all);
    }
    e._search=base+' '+extra.join(' ');
  });
  if(CFG.kind==='sfi'&&CFG.rw){try{RW=await(await fetch(CFG.rw,{cache:'no-cache'})).json()}catch(e){RW=null}}
  buildToolbar();syncSkillBar();renderAll();
  syncContinue();
  const searchEl=$('#search'),clearEl=$('#clear'),filterEl=$('#filter');
  if(searchEl){searchEl.addEventListener('focus',()=>{const b=document.getElementById('vocabbtn');if(b)b.style.display='none'});searchEl.addEventListener('blur',()=>{const b=document.getElementById('vocabbtn');if(b)b.style.display=''});searchEl.addEventListener('input',e=>{query=norm(e.target.value);if(clearEl)clearEl.style.display=query?'':'none';if(query){view='list';skill='kouyu';rwView=null;rwItem=null;syncSkillBar();expandedGroup=null;shownByGroup={}}render()})}
  if(clearEl)clearEl.onclick=()=>{if(searchEl)searchEl.value='';query='';deptTag='';clearEl.style.display='none';view='home';render();if(searchEl)searchEl.focus()};
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&query&&clearEl&&!document.getElementById('vocabpop'))clearEl.click()});
  if(filterEl)filterEl.onchange=e=>{filter=e.target.value;if(filter!=='all')view='list';render()};
  const bb=$('#backbtn');if(bb)bb.onclick=()=>{
    /* Back stays inside the current skill (Xi 2026-12-30): an open
       reading/writing/hora/dict item returns to its own list; the
       hora/dict list returns to the 听力 home cards; a speaking/
       listening episode list returns to that skill's home. Reading/
       writing/vocab lists are top-level (skill tabs above), so their
       back button is hidden there — it must never land on 口语. */
    if(rwItem){skill=(rwView==='hora'||rwView==='dict')?'tingli':rwView;rwItem=null;syncSkillBar();render();window.scrollTo({top:0});return}
    if(CFG.kind==='sfi'&&rwView){
      if(rwView==='hora'||rwView==='dict'){skill='tingli';rwView=null;view='home';syncSkillBar();render();window.scrollTo({top:0})}
      else{skill=rwView;syncSkillBar();render();window.scrollTo({top:0})}
      return}
    if(CFG.kind==='sfi'&&skill==='vocab'){render();window.scrollTo({top:0});return}
    if(CFG.kind==='sfi'&&skill!=='tingli')skill='kouyu';
    rwView=null;syncSkillBar();view='home';query='';deptTag='';const si2=$('#search');if(si2)si2.value='';const cl2=$('#clear');if(cl2)cl2.style.display='none';render();window.scrollTo({top:0})};
  const crossEl=$('#cross');if(crossEl)crossEl.onclick=()=>{cross=!cross;store.set('cross',cross);syncCross();render()};
  const deptEl=$('#deptbtn');if(deptEl)deptEl.onclick=()=>{const p=$('#deptpanel');if(p)p.style.display=p.style.display==='none'?'block':'none'};
  $('#topbtn').onclick=()=>window.scrollTo({top:0,behavior:'smooth'});
  // sticky hide on scroll down / show on up
  let lastY=0,acc=0;
  window.addEventListener('scroll',()=>{
    const y=window.scrollY,d=y-lastY;lastY=y;acc=(Math.sign(d)===Math.sign(acc))?acc+d:d;
    const bar=$('#toolbar');
    if(CFG.kind!=='sfi'&&y>160&&acc>60){bar.classList.add('hidden');acc=0}
    else if(acc<-40||y<80){bar.classList.remove('hidden');acc=0}
    $('#topbtn').style.display=y>600?'block':'none';
  },{passive:true});
  syncCross();syncToggles();
}
function syncCross(){const c=$('#cross');if(!c)return;c.textContent=T('跨类别','Cross-category');c.classList.toggle('on',cross);c.setAttribute('aria-pressed',cross)}
const SEARCH_PLACEHOLDERS={
  all:'搜索标题、部门、标签，如 糖尿病、asyl、polis',
  universal:'搜索通用，如 保密、第一人称、问候',
  social:'搜索社会服务，如 Arbetsförmedlingen、försörjningsstöd、经济援助',
  medical:'搜索医疗，如 mödravård、糖尿病、急诊',
  migration:'搜索移民，如 asyl、uppehållstillstånd、庇护',
  legal:'搜索法律，如 polis、domstol、警察'
};
function syncSearchPlaceholder(){
  if(CFG.kind!=='tolk')return;
  if(LANG==='en'){$('#search').placeholder=domain==='medical'?'Search medical, e.g. mödravård, diabetes, emergency':'Search title, department, tag, e.g. diabetes, asyl, polis';return}
  const key=(view==='home'||!SEARCH_PLACEHOLDERS[domain])?'all':domain;
  $('#search').placeholder=SEARCH_PLACEHOLDERS[key];
}
/* Logical list order (2026-12-27): pinned universal first, then domain
   (social before medical/migration/legal), then group in GROUP_ORDER
   (基础练习 core7 heads social), then episode by priority and catalogue
   order. Catalogue order inside a group is the authored numeric/title
   sequence (一..七, 01, 02, …) in zh/en/ar alike; title localeCompare
   scrambled Chinese numerals (一七三二五六四) and differed per language,
   so it is never a sort key. GROUP_ORDER rows are
   [domain, zh group, en group, ar group]; the same group name in
   different domains (住房/Housing, 儿童家庭…) ranks per domain.
   Unknown future groups fall to the end of their domain. */
const GROUP_ORDER=[["universal","通用开场","General opening","بداية عامة"],["universal","通用结尾","General closing","نهاية عامة"],
["social","基础练习","Basic practice","تدريب أساسي"],["social","住房","Housing","السكن"],["social","经济家庭","Finances & family","الاقتصاد والأسرة"],
["social","成瘾","Addiction","الإدمان"],["social","治疗康复","Treatment & rehabilitation","العلاج والتأهيل"],
["social","tvang","Compulsory measures","الإجراءات القسرية"],["social","安全退出团伙","Safe exit from gangs","الخروج الآمن من العصابات"],
["social","通用技能","General skills","مهارات عامة"],["social","儿童家庭","Children & family","الأطفال والأسرة"],
["social","养老","Elderly care","رعاية المسنين"],["social","残疾支持LSS","Disability support (LSS)","دعم ذوي الإعاقة LSS"],
["social","就业","Employment","العمل"],["social","心理健康","Mental health","الصحة النفسية"],["social","家庭暴力","Domestic violence","العنف الأسري"],
["social","aktenskap-skilsmassa","Marriage & divorce","الزواج والطلاق"],
["social","bouppteckning-arv","Estate inventory & inheritance","حصر الإرث والميراث"],["social","testamente","Wills","الوصية"],
["social","folkbokforing","Population registration","تسجيل السكان"],["social","personnummer","Personal identity number","الرقم الشخصي"],
["social","korkort","Driving licence","رخصة القيادة"],["social","hyreskontrakt","Rental contracts","عقد الإيجار"],
["social","konsumentklagomal","Consumer complaints","شكاوى المستهلك"],
["social","skuldsanering-kronofogden","Debt restructuring (Kronofogden)","تسوية الديون"],["social","deklaration","Tax returns","الإقرار الضريبي"],
["social","bank-id","BankID","الهوية البنكية"],["social","diskriminering-do","Discrimination (DO)","التمييز"],
["medical","医疗通用","General medical","طبي عام"],["medical","社区门诊","Health centre","المركز الصحي"],["medical","急诊","Emergency","الطوارئ"],
["medical","心脏科","Cardiology","أمراض القلب"],["medical","呼吸科","Respiratory","أمراض الجهاز التنفسي"],
["medical","消化科","Gastroenterology","أمراض الجهاز الهضمي"],["medical","内分泌","Endocrinology","الغدد الصماء"],
["medical","肾内科","Nephrology","أمراض الكلى"],["medical","神经科","Neurology","الأعصاب"],["medical","骨科","Orthopaedics","العظام"],
["medical","reumatologi","Rheumatology","الروماتيزم"],["medical","血液科","Haematology","أمراض الدم"],
["medical","感染科","Infectious diseases","الأمراض المعدية"],["medical","皮肤科","Dermatology","الأمراض الجلدية"],
["medical","眼科","Ophthalmology","طب العيون"],["medical","耳鼻喉","ENT","الأنف والأذن والحنجرة"],["medical","泌尿科","Urology","المسالك البولية"],
["medical","妇科","Gynaecology","أمراض النساء"],["medical","产科","Obstetrics","التوليد"],["medical","儿科","Paediatrics","طب الأطفال"],
["medical","精神科","Psychiatry","الطب النفسي"],["medical","肿瘤科","Oncology","الأورام"],["medical","老年科","Geriatrics","طب المسنين"],
["medical","康复科","Rehabilitation","التأهيل"],["medical","牙科","Dental","طب الأسنان"],["medical","麻醉","Anaesthesia","التخدير"],
["medical","影像","Imaging","التصوير الطبي"],["medical","检验","Laboratory","المختبر"],["medical","跨科室","Cross-department","بين الأقسام"],
["medical","补充","Additional","إضافي"],["migration","庇护","Asylum","اللجوء"],["migration","居留许可","Residence permits","تصريح الإقامة"],
["migration","anlaggningsboende","Reception accommodation","سكن الاستقبال"],
["migration","kommunplacering","Municipal placement","التوزيع على البلديات"],["migration","etableringsplan","Establishment plan","خطة الاستقرار"],
["migration","sfi","Swedish for Immigrants (SFI)","تعليم السويدية SFI"],["migration","samhallsorientering","Civic orientation","التوجيه المجتمعي"],
["migration","bosattning","Settlement","الاستيطان"],["migration","ensamkommande-boende","Unaccompanied minors' housing","سكن القاصرين غير المصحوبين"],
["migration","god-man","Legal guardian (god man)","الوصي"],["migration","学校教育","School & education","المدرسة والتعليم"],
["migration","halsoundersokning","Health examinations","الفحص الصحي"],["migration","flyktingsjukvard","Refugee healthcare","رعاية اللاجئين الصحية"],
["migration","ekonomi-etablering","Finances & establishment","الاقتصاد والاستقرار"],["migration","jobbmatchning","Job matching","مطابقة الوظائف"],
["migration","validering","Validation of qualifications","معادلة المؤهلات"],["migration","bostad","Housing","السكن"],
["migration","日常法律","Everyday law","القانون اليومي"],["migration","atervandring","Return migration","العودة"],
["migration","stodorganisationer","Support organisations","منظمات الدعم"],["migration","融入","Integration","الاندماج"],
["migration","medborgarskapsceremoni","Citizenship ceremony","حفل الجنسية"],["migration","儿童家庭","Children & family","الأطفال والأسرة"],
["legal","警察","Police","الشرطة"],["legal","检察官","Prosecutors","الادعاء العام"],["legal","法庭","Courts","المحكمة"],
["legal","儿童家庭","Children & family","الأطفال والأسرة"],["legal","日常法律","Everyday law","القانون اليومي"],["sfi-c","情景问答","情景问答","情景问答"],
["sfi-c","跟读","跟读","跟读"],["sfi-c","复述","复述","复述"],["sfi-c","听写","听写","听写"],["sfi-d","情景问答","情景问答","情景问答"],["sfi-d","跟读","跟读","跟读"],
["sfi-d","复述","复述","复述"],["sfi-d","听写","听写","听写"],["sva-g2","情景问答","情景问答","情景问答"],["sva-g2","跟读","跟读","跟读"],["sva-g2","复述","复述","复述"],["sva-g3","情景问答","情景问答","情景问答"],["sva-g3","跟读","跟读","跟读"],["sva-g3","复述","复述","复述"],["sva-g4","情景问答","情景问答","情景问答"],["sva-g4","跟读","跟读","跟读"],["sva-g4","复述","复述","复述"],["sva-1","情景问答","情景问答","情景问答"],["sva-1","跟读","跟读","跟读"],["sva-1","复述","复述","复述"],["sva-2","情景问答","情景问答","情景问答"],["sva-2","跟读","跟读","跟读"],["sva-2","复述","复述","复述"],["sva-g1","情景问答","情景问答","情景问答"],["sva-g1","跟读","跟读","跟读"],["sva-g1","复述","复述","复述"],["sva-3","情景问答","情景问答","情景问答"],["sva-3","跟读","跟读","跟读"],["sva-3","复述","复述","复述"]];
const GROUP_RANK=new Map(),GROUP_NAME_RANK=new Map();
GROUP_ORDER.forEach((r,i)=>{for(let k=1;k<4;k++){GROUP_RANK.set(r[0]+'|'+r[k],i);if(!GROUP_NAME_RANK.has(r[k]))GROUP_NAME_RANK.set(r[k],i)}});
const DOMAIN_ORDER=['universal','social','medical','migration','legal','sfi-c','sfi-d','sva-g1','sva-g2','sva-g3','sva-g4','sva-1','sva-2','sva-3'];
const domainRank=d=>{const i=DOMAIN_ORDER.indexOf(d);return i<0?DOMAIN_ORDER.length:i};
const groupRank=e=>GROUP_RANK.get(e.domain+'|'+e.group)??9999;
const epOrder=(a,b)=>(a.priority??999)-(b.priority??999)||(a._idx??0)-(b._idx??0);
function domains(){return [...new Map(EPS.map(e=>[e.domain,e.domain_zh])).entries()].sort((a,b)=>domainRank(a[0])-domainRank(b[0]))}
function inDomain(e){
  if(domain==='all')return true;
  if(e.domain===domain)return true;
  // universal episodes pinned at top of every tolk category
  if(CFG.universalTop&&e.domain==='universal')return true;
  return false;
}
function buildToolbar(){
  const tabs=[['all',T('全部','All')],...domains()];
  $('#tabs').innerHTML=tabs.map(([d,z])=>{
    const n=d==='all'?EPS:EPS.filter(e=>e.domain===d);
    return `<button data-d="${d}" class="${domain===d?'on':''}">${esc(z)} ${n.filter(e=>practiced.has(e.id)).length}/${n.length}</button>`}).join('');
  document.querySelectorAll('#tabs button').forEach(b=>b.onclick=()=>{domain=b.dataset.d;group='all';deptTag='';view='list';expandedGroup=null;shownByGroup={};buildToolbar();render()});
  // department / group grid panel (no horizontal scroll)
  const gs=[...new Map(EPS.filter(inDomain).map(e=>[e.group,EPS.filter(x=>inDomain(x)&&x.group===e.group).length])).entries()].sort((a,b)=>(GROUP_NAME_RANK.get(a[0])??9999)-(GROUP_NAME_RANK.get(b[0])??9999));
  const deptBtn=$('#deptbtn');if(deptBtn)deptBtn.textContent=(CFG.groupLabel||'类别')+' '+gs.length+' ▾';
  const deptPanel=$('#deptpanel');if(deptPanel)deptPanel.innerHTML=`<button class="chip ${group==='all'?'on':''}" data-g="all">${T('全部','All')}</button>`+
    gs.map(([g,n])=>`<button class="chip ${group===g?'on':''}" data-g="${esc(g)}">${esc(groupLoc(g))} ${n}</button>`).join('');
  document.querySelectorAll('#deptpanel .chip').forEach(b=>b.onclick=()=>{group=b.dataset.g;view='list';expandedGroup=null;shownByGroup={};const dp=$('#deptpanel');if(dp)dp.style.display='none';buildToolbar();render();window.scrollTo({top:0})});
}
function queryTerms(){
  if(!query)return null;
  const terms=new Set([query]);
  for(const s of SYN){
    const all=[s.tag,s.zh,...s.aliases].map(norm);
    if(all.some(a=>a===query||(/[一-鿿]/.test(query)&&a.includes(query))||(query.length>=4&&a.startsWith(query))||(a.length>=6&&query.includes(a)))){
      all.forEach(a=>terms.add(a));
    }
  }
  return [...terms].filter(t=>t.length>=2||/[\u4e00-\u9fff]/.test(t));
}
const STOD_GROUPS=['基础练习','住房','经济家庭','成瘾','治疗康复','tvang','安全退出团伙'];
const isStodQuery=()=>['stod och utredning','stod och utredningsenhet','stod- och utredningsenhet'].includes(query);
function matches(e,terms){
  if(!terms)return true;
  if(terms.some(t=>termIn(e._search,t)))return true;
  // synonym canonical tag may appear in episode tags/title via zh label
  return false;
}
function visible(ignorePracticedFilter){
  const terms=queryTerms();
  const searching=!!query||!!deptTag;
  return EPS.filter(e=>{
    if(searching&&(cross||isStodQuery())){/* all domains */}
    else if(!inDomain(e))return false;
    if(group!=='all'&&e.group!==group)return false;
    if(!ignorePracticedFilter&&filter!=='all'&&(filter==='done')!==practiced.has(e.id))return false;
    if(deptTag&&!norm((e.tags||[]).join(' ')+' '+(e.tags||[]).map(t=>TAG_LABELS[t]||'').join(' ')+' '+e.group).includes(norm(deptTag)))return false;
    if(isStodQuery())return e.domain==='social'&&STOD_GROUPS.includes(e.group);
    return matches(e,terms);
  }).sort((a,b)=>{
    if(isStodQuery()){const ga=STOD_GROUPS.indexOf(a.group),gb=STOD_GROUPS.indexOf(b.group);if(ga!==gb)return ga-gb;return epOrder(a,b)}
    return domainRank(a.domain)-domainRank(b.domain)||groupRank(a)-groupRank(b)||epOrder(a,b);
  });
}
/* The order episodes are actually seen in: render() regroups the flat
   visible() list into accordion sections (first-appearance group
   order), so next/prev/auto-next must walk this grouped order, not
   flat visible(), or they jump between sections out of sequence. */
function groupedOrder(list){
  const groups=[],byKey=new Map();
  for(const e of list){
    const label=groupLabelFor(e);
    if(!byKey.has(label)){const g={key:label,eps:[]};byKey.set(label,g);groups.push(g)}
    byKey.get(label).eps.push(e);
  }
  return groups;
}
function renderAll(){buildToolbar();render()}
const doneIn=eps=>eps.filter(e=>practiced.has(e.id)).length;
const pct=(a,b)=>b?Math.round(a/b*100):0;
function syncEpPlay(){
  document.querySelectorAll('.epplay[data-play]').forEach(b=>{
    const open=playerOpen&&cur&&cur.id===b.dataset.play;
    const ep=EPS.find(e=>e.id===b.dataset.play);
    const label=open?T('收起','Collapse','طيّ'):T('播放','Play','تشغيل');
    b.textContent=open?'✕':'▶';b.title=label;
    b.setAttribute('aria-label',label+(ep?' '+epTitle(ep):''));
  });
}
function epHTML(e){return `<div class="ep ${cur&&cur.id===e.id&&playerOpen?'playing':''}" data-ep="${e.id}">
    <input type="checkbox" data-id="${e.id}" ${practiced.has(e.id)?'checked':''} title="${T('标记完成','Mark done')}" aria-label="${T('标记完成','Mark done')}">
    <div class="t" data-open="${e.id}" role="button" tabindex="0">
    <div class="title">${esc(epTitle(e))} ${e.mode==='dictation'?'<span class="badge">'+T('听写 · 等待更长（约4倍，写完点下一句）','Dictation · longer wait (~4x)')+'</span>':''}</div>
    <div class="meta">${esc(domainLabel(e))} · ${esc(groupLoc(e.group))} · ${fmt(e.duration)}${CFG.kind==='sfi'&&LANG!=='zh'?'':(e.title_sv?' · '+esc(e.title_sv):'')}</div>
    ${CFG.kind==='sfi'&&LANG!=='zh'?'':`<div>${displayTags(e).slice(0,6).map(([t,l])=>`<span class="tag" data-tag="${esc(t)}">${esc(l)}</span>`).join('')}</div>`}</div>
    <button class="epplay" data-play="${e.id}" aria-label="${cur&&cur.id===e.id&&playerOpen?T('收起','Collapse','طيّ'):T('播放','Play','تشغيل')} ${esc(epTitle(e))}" title="${cur&&cur.id===e.id&&playerOpen?T('收起','Collapse','طيّ'):T('播放','Play','تشغيل')}">${cur&&cur.id===e.id&&playerOpen?'✕':'▶'}</button>
    ${cur&&cur.id===e.id&&playerOpen?'<div class="inlineplayer" id="inlineplayer"></div>':''}</div>`}
function cardHTML(title,desc,eps,attrs){
  const d=doneIn(eps);
  if(!eps.length)return `<button class="catcard" disabled aria-disabled="true"><span class="catname">${esc(title)}</span>
  <span class="catdesc">${esc(desc)}</span>
  <span class="catmeta">${T('即将推出','Coming soon')}</span></button>`;
  return `<button class="catcard" ${attrs}><span class="catname">${esc(title)}</span>
  <span class="catdesc">${esc(desc)}</span>
  <span class="catmeta">${eps.length} ${T('集 · 已练','episodes · Done')} ${d}/${eps.length}</span>
  <span class="barwrap"><span class="barfill" style="width:${pct(d,eps.length)}%"></span></span>
  <span class="catgo">${d&&d<eps.length?T('继续练 →','Continue →'):d===eps.length&&eps.length?T('已练完 ✓ 再练 →','Done ✓ Again →'):T('开始练 →','Start →')}</span></button>`;
}

/* Placement test (5 min, 22 questions, 2 per level band) + progress
   export/import code (localStorage sfi:* + vocab). Trilingual UI. */
const PLACEMENT=[
['sfi-a','Vad heter du?',['Jag heter Anna','Jag bor Anna','Jag är heter'],0],
['sfi-a','Hur många är två plus tre?',['Fem','Sex','Fyra'],0],
['sfi-b','I går ___ jag till skolan. (gå)',['gick','går','gå'],0],
['sfi-b','Varför studerar du svenska?',['För att jag vill arbeta','Eftersom i går','Till skolan'],0],
['sfi-c','Hon har bott här ___ två år.',['i','sedan i','för'],0],
['sfi-c','Boken ___ av många elever. (läsa, passiv)',['läses','läser','läst'],0],
['sfi-d','Om det regnar i morgon, ___ vi hemma.',['stannar','stannade','stanna'],0],
['sfi-d','Han frågade var stationen ___.',['låg','ligger i går','ligga'],0],
['sva-g1','Jag frågar eftersom jag ___ förstår.',['inte','förstår inte','inte förstår'],0],
['sva-g1','___ äter vi, sedan diskuterar vi texten.',['Först','Däremot','Därför att'],0],
['sva-g2','Trots att det var kallt ___ vi ut.',['gick','vi gick','går vi'],0],
['sva-g2','Ju mer man övar, ___ bättre blir man.',['desto','ju','så'],0],
['sva-g3','Texten präglas ___ en ironisk ton.',['av','med av','för'],0],
['sva-g3','Å ena sidan finns fördelar, ___ finns risker.',['å andra sidan','till exempel','först'],0],
['sva-g4','Hon betonade vikten ___ att lyssna på de berörda.',['av','för av','till'],0],
['sva-g4','Åtgärderna infördes ___ minska köerna.',['för att','eftersom att','trots att'],0],
['sva-1','Enligt rapporten har andelen ___ kraftigt.',['minskat','minska','minskade i går'],0],
['sva-1','Det är viktigt att skilja ___ fakta och värderingar.',['mellan','från mellan','åt'],0],
['sva-2','Beläggen är inte entydiga och bör tolkas med ___.',['försiktighet','säkerhet absolut','hastighet'],0],
['sva-2','Motståndarna ___ att förslaget saknar stöd.',['invänder','hävdar tes','sammanfattar'],0],
['sva-3','Berättarens opålitlighet ___ läsaren att granska texten.',['tvingar','tvinga','tvingade i går'],0],
['sva-3','Fördelningsfrågan är ___ i klimatpolitiken.',['central','centralt','centrala'],0]];
let placementTimer=null;
function toolsHTML(){
  return '<div class="catgrid" style="margin-top:14px">'
  +`<button class="catcard" data-tool="placement"><span class="catname">${U('5 分钟分级测试','5-minute placement test','Nivåtest på 5 minuter')}</span><span class="catdesc">${U('22 题，推荐适合你的级别','22 questions, recommends your level','22 frågor, rekommenderar din nivå')}</span><span class="catgo">${U('开始测试 →','Start test →','Starta testet →')}</span></button>`
  +`<button class="catcard" data-tool="progress"><span class="catname">${U('进度导出 / 导入','Export / import progress','Exportera / importera framsteg')}</span><span class="catdesc">${U('用一串代码在设备间迁移进度与生词','Move progress and words between devices with a code','Flytta framsteg och ord mellan enheter med en kod')}</span><span class="catgo">${U('打开 →','Open →','Öppna →')}</span></button>`
  +'</div><div id="toolpanel"></div>';
}
function bindTools(home){
  home.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>{
    const panel=home.querySelector('#toolpanel');if(!panel)return;
    if(b.dataset.tool==='placement')renderPlacement(panel);else renderProgress(panel);
    panel.scrollIntoView({behavior:'smooth',block:'start'});
  });
}
function renderPlacement(panel){
  let left=300;
  panel.innerHTML=`<article class="rwbox"><h2>${U('分级测试','Placement test','Nivåtest')} · <span id="pltime">5:00</span></h2>
  <p>${U('在 5 分钟内完成 22 题。不会的题可以跳过。结果只是建议，不是官方考试。','Answer 22 questions in 5 minutes. Skip what you do not know. The result is a recommendation, not an official exam.','Svara på 22 frågor på 5 minuter. Hoppa över det du inte kan. Resultatet är en rekommendation, inte ett officiellt prov.')}</p>`
  +PLACEMENT.map((q,i)=>`<fieldset class="rwq"><legend>${i+1}. ${esc(q[1])}</legend>${q[2].map((o,j)=>`<label style="display:block;margin:6px 0"><input type="radio" name="pl${i}" value="${j}"> ${esc(o)}</label>`).join('')}</fieldset>`).join('')
  +`<p class="btnrow"><button class="loadmore" id="plsubmit" style="width:auto">${U('交卷看推荐级别','Submit and see recommended level','Lämna in och se rekommenderad nivå')}</button></p><div id="plresult"></div></article>`;
  clearInterval(placementTimer);
  placementTimer=setInterval(()=>{left--;const el=panel.querySelector('#pltime');if(el)el.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');if(left<=0){clearInterval(placementTimer);submitPlacement(panel)}},1000);
  panel.querySelector('#plsubmit').onclick=()=>{clearInterval(placementTimer);submitPlacement(panel)};
}
function submitPlacement(panel){
  const bands=[...new Set(PLACEMENT.map(q=>q[0]))];let score=0;const per={};
  PLACEMENT.forEach((q,i)=>{const sel=panel.querySelector(`input[name="pl${i}"]:checked`);const ok=sel&&Number(sel.value)===q[3];if(ok)score++;per[q[0]]=(per[q[0]]||0)+(ok?1:0)});
  let rec='sfi-c';
  for(const b of bands){if((per[b]||0)>=1)rec=b;if((per[b]||0)===0)break}
  if(score>=20)rec='sva-3';
  store.set('placement',{score,rec,date:new Date().toISOString().slice(0,10)});if(!panel.dataset.nvStats){panel.dataset.nvStats='1';if(typeof nvStats!=='undefined'){nvStats.complete('placement');if(22-score>0)nvStats.error('placement',22-score)}}
  const el=panel.querySelector('#plresult');
  el.innerHTML=`<p><b>${U('得分','Score','Poäng')} ${score}/22 · ${U('推荐级别','Recommended level','Rekommenderad nivå')}: ${levelNameFor(rec)}</b></p>
  <p class="btnrow"><button class="loadmore" id="plgo" style="width:auto">${U('使用这个级别','Use this level','Använd denna nivå')}</button></p>`;
  el.querySelector('#plgo').onclick=()=>{sfiLevel=rec;store.set('level',rec);syncLevelURL();window.__levelOpen=false;syncSkillBar();buildToolbar();render();window.scrollTo({top:0})};
}
function progressCode(){
  const data={};
  for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&(k.startsWith('sfi:')||k==='vocab'||k==='vocabCache'))data[k]=localStorage.getItem(k)}
  return 'SVENSKA1.'+btoa(unescape(encodeURIComponent(JSON.stringify(data))));
}
function renderProgress(panel){
  panel.innerHTML=`<article class="rwbox"><h2>${U('进度导出 / 导入','Export / import progress','Exportera / importera framsteg')}</h2>
  <p>${U('导出：复制下面的代码，保存好。导入：在新设备粘贴代码并点导入，将覆盖本机进度与生词。','Export: copy the code below and keep it safe. Import: paste the code on a new device; it will overwrite progress and words on this device.','Exportera: kopiera koden nedan och spara den. Importera: klistra in koden på en ny enhet; den skriver över framsteg och ord på denna enhet.')}</p>
  <textarea id="progcode" rows="5" style="width:100%" aria-label="${U('进度代码','Progress code','Framstegskod')}"></textarea>
  <p class="btnrow"><button class="loadmore" id="progexport" style="width:auto">${U('生成导出代码','Generate export code','Skapa exportkod')}</button>
  <button class="loadmore" id="progcopy" style="width:auto">${U('复制代码','Copy code','Kopiera kod')}</button>
  <button class="loadmore" id="progimport" style="width:auto">${U('导入代码','Import code','Importera kod')}</button></p>
  <div id="progmsg" aria-live="polite"></div></article>`;
  const ta=panel.querySelector('#progcode'),msg=panel.querySelector('#progmsg');
  panel.querySelector('#progexport').onclick=()=>{ta.value=progressCode();msg.textContent=U('代码已生成，请复制保存。','Code generated. Copy and keep it safe.','Kod skapad. Kopiera och spara den.')};
  panel.querySelector('#progcopy').onclick=async()=>{if(!ta.value)ta.value=progressCode();try{await navigator.clipboard.writeText(ta.value);msg.textContent=U('已复制。','Copied.','Kopierad.')}catch(e){ta.select();msg.textContent=U('请手动复制选中的代码。','Please copy the selected code manually.','Kopiera den markerade koden manuellt.')}};
  panel.querySelector('#progimport').onclick=()=>{
    try{
      const raw=ta.value.trim();if(!raw.startsWith('SVENSKA1.'))throw new Error('prefix');
      const data=JSON.parse(decodeURIComponent(escape(atob(raw.slice(9)))));
      let n=0;for(const k of Object.keys(data)){if(k.startsWith('sfi:')||k==='vocab'||k==='vocabCache'){localStorage.setItem(k,data[k]);n++}}
      msg.textContent=U('导入成功，正在刷新…','Import successful, reloading…','Importen lyckades, laddar om…')+' ('+n+')';
      setTimeout(()=>location.reload(),600);
    }catch(e){msg.textContent=U('代码无效，请检查后重试。','Invalid code. Please check and try again.','Ogiltig kod. Kontrollera och försök igen.')}
  };
}

function renderHome(){
  const home=$('#home');if(!home)return false;
  let h='';
  if(CFG.kind==='sfi'){
    h+='';
    if(skill==='tingli'){
      const horaItems=RW?(RW.listening||[]).filter(x=>x.sfi_level===levelLetter()):[];
      const dictItems=RW?RW.dictation_samples.filter(x=>x.sfi_level===levelLetter()):[];
      const horaN=horaItems.length,dictN=dictItems.length;
      const diktEps=EPS.filter(e=>e.domain===sfiLevel&&e.group==='听写').length;
      h+='<h2 class="skillhead">听力</h2><div class="catgrid">'
        +`<button class="catcard" data-rwgo="hora"><span class="catname">听力理解</span><span class="catdesc">整段听录音，再答题（考试型 Höra）</span><span class="catmeta">${horaN} 篇 · 每篇 ${horaItems[0]?horaItems[0].questions.length:0} 题 · 已完成 ${rwDoneIn('hora',horaItems)}/${horaN}</span><span class="catgo">开始练 →</span></button>`
        +`<button class="catcard" data-rwgo="dict"><span class="catname">听写输入</span><span class="catdesc">听句子，把听到的打出来</span><span class="catmeta">${dictN} 句 · 已完成 ${rwDoneIn('dict',dictItems)}/${dictN}</span><span class="catgo">开始练 →</span></button>`
        +'</div>';
    }else{
      const modes=[['情景问答','听问题，自己回答，再听参考说法'],['跟读','听一句，跟读一句，练发音语调'],['复述','听一段，用自己的话复述']];
      h+='<h2 class="skillhead">口语</h2><div class="catgrid">'+modes.map(([m,desc])=>cardHTML(m,desc,EPS.filter(e=>e.domain===sfiLevel&&e.group===m),`data-mode="${m}"`)).join('')+'</div>';
    }
    /* Reading/writing/dictation live only under their own skill tabs
       above (Xi 2026-12-25/29) — dictation episodes merged into the
       听写输入 tab, so no 听写 card here (it showed 即将推出 for
       SVA grund, which has no dictation episodes). */
    const L=levelLetter();
    h+=`<p class="homehint">${U('先选级别（SFI C–D、SVA grund delkurs 1–4、SVA nivå 1–3），再用上方页签选听力、口语、阅读、写作；语法在「生词·语法」页签里。当前级别：','Choose your level first (SFI C–D, SVA grund delkurs 1–4, SVA nivå 1–3), then a skill tab; grammar is under Words · Grammar. Current level: ','Välj nivå först (SFI C–D, SVA grund delkurs 1–4, SVA nivå 1–3) och sedan en färdighet; grammatik finns under Ord · grammatik. Nuvarande nivå: ')}${levelName()}${U('，所有练习都只显示这一级。不确定级别时先做下面的 5 分钟分级测试。','. All exercises show this level only. Not sure of your level? Take the 5-minute placement test below.','. Alla övningar visar bara denna nivå. Osäker på nivå? Gör nivåtestet på 5 minuter nedan.')}</p>`+toolsHTML();
  }else{
    const cards=LANG==='en'?[['universal','General','Greetings, confidentiality, first person — openings and closings for every assignment'],
      ['social','Social services','Financial assistance, children and family, elderly care, LSS, work and insurance'],
      ['medical','Medical','Health centre, emergency, specialties, cross-department'],
      ['migration','Migration','Asylum, residence permits, reception and integration'],
      ['legal','Legal','Police, court, prosecutor, everyday law']]
    :[['universal','通用','问候、保密、第一人称等每场都用的开场结尾'],
      ['social','社会服务','经济援助、儿童家庭、养老、LSS、就业社保'],
      ['medical','医疗','社区门诊、急诊、各专科、跨科室'],
      ['migration','移民','庇护、居留许可、接收融入'],
      ['legal','法律','警察、法庭、检察官、日常法律']];
    h+='<div class="catgrid">'+cards.map(([d,z,desc])=>cardHTML(z,desc,EPS.filter(e=>e.domain===d),`data-domain="${d}"`)).join('')+'</div>';
    h+=`<p class="homehint">${T('选一个类别开始。通用集也会置顶出现在每个类别里。也可以直接在上方搜索部门或标签。','Choose a category to start. General episodes are also pinned at the top of each category. Or search above.')}</p>`;
  }
  home.innerHTML=h;home.style.display='block';
  home.querySelectorAll('[data-level]').forEach(b=>b.onclick=()=>{sfiLevel=b.dataset.level;store.set('level',sfiLevel);syncLevelURL();render()});
  home.querySelectorAll('[data-domain]').forEach(b=>b.onclick=()=>{domain=b.dataset.domain;group='all';deptTag='';view='list';expandedGroup=null;shownByGroup={};buildToolbar();render();window.scrollTo({top:0})});
  home.querySelectorAll('[data-rwgo]').forEach(b=>b.onclick=()=>{skill='tingli';rwView=b.dataset.rwgo;rwItem=null;view='rw';syncSkillBar();render();window.scrollTo({top:0})});
  home.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{skill='kouyu';syncSkillBar();domain=sfiLevel;group=b.dataset.mode;deptTag='';view='list';expandedGroup=null;shownByGroup={};buildToolbar();render();window.scrollTo({top:0})});bindTools(home);
  return true;
}

// Inline player (space-version UX): expands under the episode title like a
// dropdown; a floating mini player appears at the bottom only when the
// inline player is scrolled out of view, with a button back to the episode.
function ensurePlayerChrome(){
  if($('#miniplayer'))return;
  const holder=document.createElement('div');holder.id='playerholder';holder.style.display='none';document.body.appendChild(holder);
  const mini=document.createElement('div');mini.id='miniplayer';mini.style.display='none';
  mini.innerHTML=`<div class="minirow1"><div id="minititle"></div><button id="minispeed" aria-label="${T('播放速度，点击切换','Playback speed, tap to change','سرعة التشغيل، انقر للتبديل')}">${T('速度 1×','Speed 1×','السرعة 1×')}</button></div><div class="minirow2"><button id="miniprevep">${T('上一集','Prev ep.','الحلقة السابقة')}</button><button id="miniprev">${T('上一句','Prev','السابق')}</button><button id="mini2play" aria-label="${T('播放/暂停','Play/Pause','تشغيل/إيقاف مؤقت')}">▶</button><button id="mininext">${T('下一句','Next','التالي')}</button><button id="minineptep">${T('下一集','Next ep.','الحلقة التالية')}</button><button id="minireturn">${T('回原位','Back','العودة')}</button></div>`;
  document.body.appendChild(mini);
  $('#mini2play').onclick=()=>{if(!cur)return;cancelAutoNext();audio.paused?audio.play().catch(()=>{}):audio.pause()};
  $('#miniprev').onclick=()=>prevSentence();$('#mininext').onclick=()=>nextSentence();
  $('#minireturn').onclick=returnToEpisode;
  $('#miniprevep').onclick=()=>{const p=prevEpisode();if(p)openEp(p)};
  $('#minineptep').onclick=()=>{const p=nextEpisode();if(p)openEp(p)};
  syncSpeed();
}
function updateMini(){
  const mini=$('#miniplayer');if(!mini)return;
  const show=playerOpen&&!!cur&&!playerInView;
  mini.style.display=show?'flex':'none';
  document.documentElement.style.setProperty('--minih',(show?mini.offsetHeight:0)+'px');document.body.classList.toggle('mini-on',show);
  if(cur){syncEpisodeBounds();syncSentenceBounds()}
  if(show){$('#minititle').textContent=epTitle(cur);syncSpeed()}
}
function detachPlayer(){
  ensurePlayerChrome();
  const pl=$('#player');
  if(pl&&pl.parentNode!==$('#playerholder'))$('#playerholder').appendChild(pl);
  if(playerObserver){playerObserver.disconnect();playerObserver=null}
}
function attachPlayer(){
  ensurePlayerChrome();
  const pl=$('#player'),slot=$('#inlineplayer');
  if(slot&&playerOpen){
    slot.appendChild(pl);pl.style.display='block';pl.classList.remove('mini');
    playerInView=true;
    if('IntersectionObserver' in window){
      playerObserver=new IntersectionObserver(es=>{
        playerInView=es.some(e=>e.isIntersecting);updateMini();
      },{threshold:0});
      playerObserver.observe(slot);
    }
  }else{
    detachPlayer();pl.style.display='none';playerInView=false;
  }
  updateMini();
}
function groupLabelFor(e){
  return (domain==='all'||cross||query)?`${domainLabel(e)} · ${groupLoc(e.group)}`:groupLoc(e.group);
}
function ensureExpanded(ep){
  const list=visible();
  if(!list.some(e=>e.id===ep.id))return false;
  const label=groupLabelFor(ep);
  expandedGroup=label;
  const inGroup=list.filter(e=>groupLabelFor(e)===label);
  const idx=inGroup.findIndex(e=>e.id===ep.id);
  shownByGroup[label]=Math.max(shownByGroup[label]||PAGE,idx+1);
  return true;
}
function returnToEpisode(){
  if(!cur)return;
  // restore a view in which the current episode (and its inline player) exists
  query='';deptTag='';filter='all';group='all';view='list';
  const si=$('#search');if(si)si.value='';
  const cl=$('#clear');if(cl)cl.style.display='none';
  const fi=$('#filter');if(fi)fi.value='all';
  domain=cur.domain;buildToolbar();ensureExpanded(cur);render();
  requestAnimationFrame(()=>{
    const el=document.querySelector(`[data-ep="${cur.id}"]`);
    if(el)el.scrollIntoView({behavior:'smooth',block:'start'});
  });
}
function closePlayer(){
  restoreDictSnap();
  cancelAutoNext();audio.pause();playerOpen=false;cur=null;tl=[];clearExtend();syncMediaSession();
  detachPlayer();$('#player').style.display='none';playerInView=true;updateMini();
}
function dataUrl(ep){
  const u=ep.data||'';
  // R2 public URLs have no CORS headers, so an absolute data URL fails to
  // fetch in the browser (subtitles/timeline never load and the sentence
  // buttons look dead). The same JSON is shipped same-origin; use that.
  const m=u.match(/\/(data-en|data)\/([^/]+\.json)$/);
  if(CFG.kind==='tolk'&&/^https?:\/\//.test(u)&&m)
    return (m[1]==='data-en'?'data-en/':'data/tolk/')+m[2];
  return u;
}
/* Continue bar, per skill AND per level (Xi 2026-12-30): each of
   听力/口语/阅读/写作 at each of SFI C / SFI D / SVA grund 2 keeps its
   own last-opened item in store 'cont' ({'kouyu:sfi-d':{kind:'ep',id},
   'reading:sva-g2':{kind:'rw',view:'reading',id}, …}), so switching
   level or skill never jumps back to another level's/skill's item.
   听力 is one record remembering its sub-item （听力理解 or 听写输入）.
   生词本 has no continue (the due queue is the resume point).
   Tolk has no skill tabs/levels and keeps the single 'last' episode.
   Called from init and every render(), which every skill/level
   switch goes through. */
const CONT_LEVELS=['sfi-c','sfi-d','sva-g1','sva-g2','sva-g3','sva-g4','sva-1','sva-2','sva-3'];
function contMap(){const m=store.get('cont',{});return m&&typeof m==='object'&&!Array.isArray(m)?m:{}}
function setContinue(skillKey,level,rec){
  if(CFG.kind!=='sfi'||!CONT_LEVELS.includes(level))return;
  const m=contMap();m[skillKey+':'+level]=rec;store.set('cont',m);
}
function recordEpContinue(ep){
  if(!ep)return;
  setContinue(ep.group==='听写'?'tingli':'kouyu',ep.domain,{kind:'ep',id:ep.id});
}
function recordRWContinue(view,item){
  if(!item)return;
  const level={'A':'sfi-a','B':'sfi-b','C':'sfi-c','D':'sfi-d','G1':'sva-g1','G2':'sva-g2','G3':'sva-g3','G4':'sva-g4','SVA1':'sva-1','SVA2':'sva-2','SVA3':'sva-3'}[item.sfi_level]||'sfi-d';
  setContinue((view==='hora'||view==='dict')?'tingli':view,level,{kind:'rw',view,id:item.id});
}
function rwCollection(view){
  if(!RW)return[];
  return view==='reading'?RW.reading:view==='writing'?RW.writing
    :view==='hora'?(RW.listening||[]):RW.dictation_samples;
}
function rwContTitle(view,item){
  if(view==='dict'){
    const items=rwCollection('dict').filter(x=>x.sfi_level===item.sfi_level);
    const n=items.indexOf(item)+1;
    return U('听写输入 · 第 '+n+' 句','Dictation · Sentence '+n,'Diktamen · Mening '+n);
  }
  const sub=view==='hora'?U('听力理解','Listening comprehension','Hörförståelse')+' · ':'';
  return sub+(LANG==='zh'&&item.title_zh?item.title_zh+' · '+item.title_sv:item.title_sv);
}
function syncContinue(){
  const b=$('#continue');if(!b)return;
  const hide=()=>{b.style.display='none'};
  if(CFG.kind!=='sfi'){
    const last=store.get('last',null);
    const le=last?EPS.find(e=>e.id===last):null;
    if(!le){hide();return}
    b.style.display='block';
    b.innerHTML=L3('▶ 继续练习','▶ Continue','▶ Fortsätt','▶ متابعة')+'<span>'+esc(epTitle(le))+'</span>';
    b.onclick=()=>{view='list';domain=le.domain;group='all';expandedGroup=null;buildToolbar();openEp(le,true)};
    return;
  }
  if(skill==='vocab'||query){hide();return}
  const m=contMap();
  /* Migrate the pre-2026-12-30 single 'last' speaking episode into its
     own level's 口语 record (only if that slot is still empty). */
  const lastEp=EPS.find(e=>e.id===store.get('last',null));
  if(lastEp&&lastEp.group!=='听写'&&CONT_LEVELS.includes(lastEp.domain)&&!m['kouyu:'+lastEp.domain]){
    m['kouyu:'+lastEp.domain]={kind:'ep',id:lastEp.id};store.set('cont',m);
  }
  /* Seed reading/writing/hora/dict slots from progress made before
     per-skill continue existed (speaking already migrates 'last'
     above): a writing draft/checklist/rubric or a graded best score
     proves that item was opened, so Continue can resume it instead
     of the bar being missing in 阅读/写作 (Xi 2026-12-30). */
  if(RW&&!m[skill+':'+sfiLevel]&&['reading','writing','tingli'].includes(skill)){
    const views=skill==='tingli'?['hora','dict']:[skill];
    let seeded=null;
    for(const v of views){
      const items=rwCollection(v).filter(x=>x.sfi_level===levelLetter());
      const progressed=items.filter(x=>store.get('rwbest:'+x.id,null)!=null
        ||(v==='writing'&&((store.get('rwdraft:'+x.id,'')||'').trim()
          ||(store.get('rwcheck:'+x.id,[])||[]).some(Boolean)
          ||Object.keys(store.get('rwrubric:'+x.id,{})||{}).length)));
      if(progressed.length)seeded={kind:'rw',view:v,id:progressed[progressed.length-1].id};
    }
    if(seeded){m[skill+':'+sfiLevel]=seeded;store.set('cont',m)}
  }
  const rec=m[skill+':'+sfiLevel];
  if(!rec){hide();return}
  const skillLabel={tingli:U('听力','Listening','Höra'),kouyu:U('口语','Speaking','Tala'),
    reading:U('阅读','Reading','Läsa'),writing:U('写作','Writing','Skriva')}[skill]||'';
  const head=L3('▶ 继续练习','▶ Continue','▶ Fortsätt')+' · '+levelName()+' '+skillLabel;
  if(rec.kind==='ep'){
    const ep=EPS.find(e=>e.id===rec.id);
    if(!ep||ep.domain!==sfiLevel){hide();return}
    if(playerOpen&&cur&&cur.id===ep.id&&view==='list'){hide();return}
    b.style.display='block';
    b.innerHTML=head+'<span>'+esc(epTitle(ep))+'</span>';
    b.onclick=()=>{skill=ep.group==='听写'?'tingli':'kouyu';view='list';domain=ep.domain;group='all';expandedGroup=null;syncSkillBar();buildToolbar();openEp(ep,true)};
    return;
  }
  const item=rwCollection(rec.view).find(x=>x.id===rec.id);
  if(!item||item.sfi_level!==levelLetter()){hide();return}
  if(rwView===rec.view&&rwItem&&rwItem.id===item.id){hide();return}
  b.style.display='block';
  b.innerHTML=head+'<span>'+esc(rwContTitle(rec.view,item))+'</span>';
  b.onclick=()=>{
    skill=(rec.view==='hora'||rec.view==='dict')?'tingli':rec.view;
    rwView=rec.view;rwItem=item;view='rw';
    syncSkillBar();render();scrollRWTop();
  };
}
function render(){
  stopDikt();
  document.querySelectorAll('#list audio').forEach(a=>{try{a.pause()}catch(e){}});
  syncContinue();
  if(rwView!=='reading'&&examTimer){clearInterval(examTimer);examTimer=null}
  detachPlayer();
  if(skill==='vocab'){renderVocab();return}
  if(rwView){renderRW();return}
  syncSearchPlaceholder();
  const home=$('#home'),back=$('#backbtn');
  if(view==='home'&&!query&&!deptTag&&renderHome()){
    if(back)back.style.display='none';
    $('#list').innerHTML='';
    $('#count').textContent=T(`总进度：已练 ${doneIn(EPS)}/${EPS.length} 集（${pct(doneIn(EPS),EPS.length)}%）`,`Progress: ${doneIn(EPS)}/${EPS.length} episodes done (${pct(doneIn(EPS),EPS.length)}%)`);
    attachPlayer();
    return;
  }
  if(home)home.style.display='none';
  if(back)back.style.display='';
  const list=visible();
  if(query&&!list.length){const _q=query;clearTimeout(window._nvMissT);window._nvMissT=setTimeout(()=>{if(query===_q&&typeof nvStats!=='undefined')nvStats.searchMiss(_q)},900)}
  let hint='';
  if((query||deptTag)&&!cross&&domain!=='all'){
    const terms=queryTerms();
    const other=EPS.filter(e=>!inDomain(e)&&matches(e,terms)).length;
    if(other)hint=T(`（其他类别还有 ${other} 集，打开「跨类别」一起看）`,`(${other} more in other categories — turn on Cross-category)`);
  }
  const scope=visible(true);
  const domainEps=domain==='all'?EPS:EPS.filter(e=>e.domain===domain);
  const domainZh=domain==='all'?T('全部','All'):(domains().find(d=>d[0]===domain)||[])[1]||domain;
  const uniEps=EPS.filter(e=>e.domain==='universal');
  const narrowed=!!query||!!deptTag||group!=='all'||filter!=='all';
  let countText;
  if(narrowed){
    countText=T(`筛选结果 ${list.length} 集 · 本范围已练 ${doneIn(scope)}/${scope.length}`,`${list.length} results · Done in this view ${doneIn(scope)}/${scope.length}`);
  }else if(domain==='all'){
    countText=T(`共 ${EPS.length} 集 · 已练 ${doneIn(EPS)}/${EPS.length}`,`${EPS.length} episodes · Done ${doneIn(EPS)}/${EPS.length}`);
  }else if(CFG.universalTop&&domain!=='universal'&&uniEps.length){
    countText=T(`${domainZh} ${domainEps.length} 集 + 通用 ${uniEps.length} 集（置顶）· 本页已练 ${doneIn(scope)}/${scope.length}`,`${domainZh} ${domainEps.length} episodes + General ${uniEps.length} (pinned) · Done here ${doneIn(scope)}/${scope.length}`);
  }else{
    countText=T(`${domainZh} ${domainEps.length} 集 · 已练 ${doneIn(domainEps)}/${domainEps.length}`,`${domainZh} ${domainEps.length} episodes · Done ${doneIn(domainEps)}/${domainEps.length}`);
  }
  if(!(domain==='all'&&!narrowed))countText+=T(` · 总已练 ${doneIn(EPS)}/${EPS.length}`,` · Total done ${doneIn(EPS)}/${EPS.length}`);
  $('#count').textContent=countText+(hint?' '+hint:'');
  // group into accordion sections, only one expanded, paginated inside
  const groups=groupedOrder(list);
  if(expandedGroup!==null&&!groups.some(g=>g.key===expandedGroup))expandedGroup=null;
  const speakSub=(CFG.kind==='sfi'&&skill==='kouyu'&&domain===sfiLevel&&!query)
    ?'<div class="skillrow subrow speaksub" role="tablist" aria-label="'+U('口语子项','Speaking modes','Tala-lägen')+'">'
      +['情景问答','跟读','复述'].map(m=>{
        const eps=EPS.filter(e=>e.domain===sfiLevel&&e.group===m),d=doneIn(eps);
        return `<button role="tab" data-speakmode="${m}" class="${group===m?'on':''}" aria-label="${esc(groupLoc(m))} ${U('已完成','Done','Klara')} ${d}/${eps.length}">${esc(groupLoc(m))} · ${d}/${eps.length}</button>`}).join('')
      +'</div>':'';
  $('#list').innerHTML=speakSub+groups.map(g=>{
    const open=g.key===expandedGroup,d=doneIn(g.eps);
    const shown=Math.min(shownByGroup[g.key]||PAGE,g.eps.length);
    return `<section class="acc ${open?'open':''}">
    <button class="acchead" data-groupkey="${esc(g.key)}" aria-expanded="${open}">
      <span class="accname">${esc(g.key)}</span>
      <span class="accmeta">${g.eps.length} ${T('集 · 已练','episodes · Done')} ${d}/${g.eps.length}</span>
      <span class="barwrap small"><span class="barfill" style="width:${pct(d,g.eps.length)}%"></span></span>
      <span class="chev" aria-hidden="true">▼</span></button>
    ${open?`<div class="accbody">${g.eps.slice(0,shown).map(epHTML).join('')}
      ${shown<g.eps.length?`<button class="loadmore" data-more="${esc(g.key)}">${T('加载更多（已显示','Load more (showing')} ${shown}/${g.eps.length}${T('）',')')}</button>`:''}
    </div>`:''}</section>`;
  }).join('')||`<p>${T('没有符合的集，换个关键词试试。','No matching episodes. Try another keyword.')}</p>`;
  document.querySelectorAll('[data-speakmode]').forEach(b=>b.onclick=()=>{
    if(group===b.dataset.speakmode)return;
    group=b.dataset.speakmode;expandedGroup=null;shownByGroup={};buildToolbar();render();window.scrollTo({top:0})});
  document.querySelectorAll('[data-groupkey]').forEach(b=>b.onclick=()=>{
    const opening=expandedGroup!==b.dataset.groupkey;
    expandedGroup=opening?b.dataset.groupkey:null;render();
    if(opening)requestAnimationFrame(()=>{const el=document.querySelector(`[data-groupkey="${CSS.escape(b.dataset.groupkey)}"]`);if(el)el.scrollIntoView({behavior:'smooth',block:'start'})});
  });
  document.querySelectorAll('[data-more]').forEach(b=>b.onclick=()=>{
    shownByGroup[b.dataset.more]=(shownByGroup[b.dataset.more]||PAGE)+PAGE;render();
  });
  document.querySelectorAll('[data-open]').forEach(el=>{
    el.onclick=ev=>{if(ev.target.dataset.tag)return;openEp(EPS.find(e=>e.id===el.dataset.open))};
    el.onkeydown=ev=>{if(ev.key==='Enter')openEp(EPS.find(e=>e.id===el.dataset.open))};
  });
  document.querySelectorAll('[data-play]').forEach(el=>{
    el.onclick=ev=>{ev.stopPropagation();const ep=EPS.find(e=>e.id===el.dataset.play);if(!ep)return;
      // Big button (Xi 2026-12-29): ▶ opens/plays; on the open
      // episode it shows ✕ and collapses/stops. Pause lives in
      // the player bar, so no pause icon here.
      if(playerOpen&&cur&&cur.id===ep.id){closePlayer();render()}
      else openEp(ep)};
  });
  document.querySelectorAll('.tag[data-tag]').forEach(el=>el.onclick=ev=>{ev.stopPropagation();const si=$('#search');if(si)si.value=el.dataset.tag;query=norm(el.dataset.tag);view='list';expandedGroup=null;shownByGroup={};const cl=$('#clear');if(cl)cl.style.display='';render()});
  document.querySelectorAll('input[type=checkbox][data-id]').forEach(c=>c.onchange=()=>{
    c.checked?practiced.add(c.dataset.id):practiced.delete(c.dataset.id);if(c.checked&&typeof nvStats!=='undefined')nvStats.complete('episode-marked');
    store.set('practiced',[...practiced]);buildToolbar();render();
    if(cur&&cur.id===c.dataset.id)syncDone();
  });
  attachPlayer();
}
function origEnd(t){
  const ratio=cur&&cur.mode?({shadowing:1.1,dictation:1.4,dialogue:1.7,retelling:2.4}[cur.mode]||0.95):0.95;
  return t.start+Math.max(0.5,(t.answer_start-t.start-0.6)/(1+ratio));
}
async function openEp(ep,resume){
  if(!ep)return;
  // dropdown behaviour: clicking the open episode again collapses it
  if(playerOpen&&cur&&cur.id===ep.id&&!resume){closePlayer();render();return}
  cancelAutoNext();cur=ep;playerOpen=true;store.set('last',ep.id);recordEpContinue(ep);if(typeof nvStats!=='undefined')nvStats.startTask('episode:'+(ep.domain||sfiLevel));sentencePausedAt=-1;lastTickTurn=-1;skipArmedFor=-1;clearExtend();tl=[];syncSentenceBounds();
  if(view!=='list'||!ensureExpanded(ep)){
    query='';deptTag='';filter='all';group='all';view='list';domain=ep.domain;
    const si=$('#search');if(si)si.value='';
    const fi=$('#filter');if(fi)fi.value='all';
    buildToolbar();ensureExpanded(ep);
  }
  const _pt=$('#ptitle');if(_pt){_pt.textContent=shortTitle(epTitle(ep));_pt.title=epTitle(ep)}syncMediaSession();$('#sub').innerHTML=L3('加载字幕…','Loading subtitles…','Laddar text…','جارٍ تحميل الترجمة…');
  if(ep.mode==='dictation'){if(!dictSnap)dictSnap={waitFactor,sentenceMode,autoSkip};sentenceMode=true;autoSkip=false;if(waitFactor<4)waitFactor=4}
  else restoreDictSnap();
  syncToggles();syncDone();render();
  requestAnimationFrame(()=>{const el=document.querySelector(`[data-ep="${ep.id}"]`);if(el&&(resume||el.getBoundingClientRect().bottom>innerHeight))el.scrollIntoView({behavior:'smooth',block:'start'})});
  try{const du=new URL(dataUrl(ep),new URL(CFG.catalog,location.href));const r=await fetch(du);if(!r.ok)throw new Error(r.status);const d=await r.json();tl=(d.timeline||d.turns||[]).filter(x=>isFinite(x.start)&&isFinite(x.answer_start)&&isFinite(x.end))}catch(e){tl=[];$('#sub').textContent=L3('字幕加载失败，音频仍可播放。','Subtitles failed to load; audio still plays.','Texten kunde inte laddas; ljudet kan ändå spelas.','تعذّر تحميل الترجمة؛ يمكن تشغيل الصوت.')}
  fitSubHeight();syncSentenceBounds();
  audio.onerror=()=>{$('#sub').textContent=L3('音频加载失败，请检查网络后重试。','Audio failed to load. Check your connection and retry.','Ljudet kunde inte laddas. Kontrollera anslutningen och försök igen.','تعذّر تحميل الصوت. تحقق من الاتصال وحاول مجددًا.')};
  audio.src=ep.audio;audio.playbackRate=speed();
  const pos=resume?store.get('pos:'+ep.id,0):0;
  audio.onloadedmetadata=()=>{if(pos>3&&pos<audio.duration-5)audio.currentTime=pos;tick()};
  audio.play().catch(()=>{});
  startRaf();
}
/* Subtitle box: fixed height for the whole episode = tallest turn at the
   current width (Xi's idea), so buttons below never move and the font
   never shrinks. Recomputed on load, subtitle-mode change and resize. */
function fitSubHeight(){const sub=$('#sub');if(!sub)return;
  if(!tl.length){sub.style.height='';return}
  const savedMode=subMode;subMode=2;
  const cs=getComputedStyle(sub),probe=document.createElement('div');
  probe.style.cssText='position:absolute;visibility:hidden;left:-9999px;top:0;box-sizing:border-box;overflow:visible;width:'+sub.clientWidth+'px;font:'+cs.font+';line-height:'+cs.lineHeight+';padding:'+cs.padding;
  document.body.appendChild(probe);
  let max=0;for(const x of tl){probe.innerHTML=subtitle(x,'answer');if(probe.scrollHeight>max)max=probe.scrollHeight}
  probe.remove();subMode=savedMode;
  const cap=Math.max(140,Math.round(innerHeight*0.45));
  sub.style.height=Math.min(Math.max(max,64),cap)+'px'}
addEventListener('resize',()=>{if(playerOpen&&tl.length)fitSubHeight()});
function restoreDictSnap(){if(dictSnap){waitFactor=dictSnap.waitFactor;sentenceMode=dictSnap.sentenceMode;autoSkip=dictSnap.autoSkip;dictSnap=null;syncToggles()}}
function turnAt(t){return tl.findIndex(x=>t>=x.start&&t<x.end)}
function clearExtend(){if(extendTimer){clearInterval(extendTimer);extendTimer=null}extendUntil=0;syncSkipBtn(null)}
/* Player settings (2026-12-27 redesign): auto-next with chime, background
   mode (auto-stop vs background + Media Session), replay translation. */
function cancelAutoNext(){autoNextGen++;if(autoNextTimer){clearTimeout(autoNextTimer);autoNextTimer=null}if(chimeAudio){try{chimeAudio.pause()}catch(e){}}}
/* Next/prev (button, mini player, auto-next) follow the visible
   search/filter/group list order exactly. No catalogue-order fallback
   at the ends (stop instead of jumping outside the list) and no
   list[0] jump when cur is filtered out: scan the grouped order
   ignoring only the done/todo filter, so auto-mark under 未练 still
   advances to the next visible episode after cur. If cur is outside
   the current search/domain/group entirely there is no adjacent
   episode in this list (null; mini button disabled). */
function adjacentEpisode(dir){
  if(!cur)return null;
  const order=groupedOrder(visible(true)).flatMap(g=>g.eps);
  const inList=new Set(visible().map(e=>e.id));
  const i=order.indexOf(cur);if(i<0)return null;
  for(let j=i+dir;j>=0&&j<order.length;j+=dir)if(inList.has(order[j].id))return order[j];
  return null;
}
function nextEpisode(){return adjacentEpisode(1)}
function prevEpisode(){return adjacentEpisode(-1)}
/* Auto-jump to next unfinished (Xi 2026-12-28): scan the visible grouped
   order after cur, ignoring only the done/todo filter, for the first
   episode not marked done. No wrap-around. */
function nextUnfinishedEpisode(){
  if(!cur)return null;
  const order=groupedOrder(visible(true)).flatMap(g=>g.eps);
  const i=order.indexOf(cur);if(i<0)return null;
  for(let j=i+1;j<order.length;j++)if(!practiced.has(order[j].id))return order[j];
  return null;
}
function chimeFallback(){ // only if assets/chime.mp3 cannot load
  try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;const ctx=chimeFallback.ctx||(chimeFallback.ctx=new AC());if(ctx.resume)ctx.resume();
  [[1318.51,0],[1760,0.32]].forEach(([f,off])=>{const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+off;o.frequency.value=f;o.type='sine';g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(0.22,t+0.02);g.gain.exponentialRampToValueAtTime(0.0001,t+0.7);o.connect(g);g.connect(ctx.destination);o.start(t);o.stop(t+0.75)})}catch(e){}
}
function playChime(done){
  let finished=false;const finish=()=>{if(!finished){finished=true;if(done)done()}};
  const fail=()=>{chimeFallback();setTimeout(finish,1050)};
  try{
    if(!chimeAudio){chimeAudio=new Audio('assets/chime.mp3');chimeAudio.preload='auto'}
    chimeAudio.onended=finish;chimeAudio.onerror=fail;
    try{chimeAudio.currentTime=0}catch(e){}
    const p=chimeAudio.play();if(p&&p.catch)p.catch(fail);
    setTimeout(finish,1600); // never block auto-next on a stuck chime
  }catch(e){fail()}
}
function onEpisodeEnded(){
  if(!cur)return;if(typeof nvStats!=='undefined')nvStats.complete('episode:'+(cur.domain||sfiLevel));syncSkipBtn(null);syncSentenceBounds();
  if(autoMark){practiced.add(cur.id);store.set('practiced',[...practiced]);syncDone();buildToolbar();render()}
  if(autoNextMode==='off'||!playerOpen)return;
  const nxt=autoNextMode==='todo'?nextUnfinishedEpisode():nextEpisode(),endedId=cur.id,gen=autoNextGen; // nxt null: chime, then stop (no wrap)
  playChime(()=>{
    if(gen!==autoNextGen||autoNextMode==='off'||!playerOpen||!cur||cur.id!==endedId||!nxt)return;
    autoNextTimer=setTimeout(()=>{autoNextTimer=null;if(gen===autoNextGen&&autoNextMode!=='off'&&playerOpen&&cur&&cur.id===endedId)openEp(nxt)},2000);
  });
}
function replayAnswer(){ // seek to current turn's answer_start and play the translation
  if(!cur||!tl.length)return;
  cancelAutoNext();clearExtend();
  let i=sentencePausedAt>=0?sentencePausedAt:turnAt(audio.currentTime);
  if(i<0){i=0;for(let j=0;j<tl.length;j++)if(tl[j].answer_start<=audio.currentTime)i=j}
  sentencePausedAt=-1;skipArmedFor=-1;
  audio.currentTime=tl[i].answer_start;audio.playbackRate=speed();audio.play().catch(()=>{});tick(true);
}
function syncMediaSession(){
  if(!('mediaSession' in navigator))return;
  try{
    if(bgMode!=='background'||!cur){
      navigator.mediaSession.metadata=null;navigator.mediaSession.playbackState='none';
      ['play','pause','previoustrack','nexttrack','seekbackward','seekforward','stop'].forEach(a=>{try{navigator.mediaSession.setActionHandler(a,null)}catch(e){}});
      return;
    }
    navigator.mediaSession.metadata=new MediaMetadata({title:epTitle(cur),artist:CFG.kind==='sfi'?(LANG==='zh'?'Svenska övning · 瑞典语练习':'Svenska övning'):'瑞典语口译练习 · Kontakttolk',album:[cur.domain_zh,groupLoc(cur.group)].filter(Boolean).join(' · ')});
    const set=(a,fn)=>{try{navigator.mediaSession.setActionHandler(a,fn)}catch(e){}};
    set('play',()=>{cancelAutoNext();audio.play().catch(()=>{})});
    set('pause',()=>audio.pause());
    set('previoustrack',()=>prevSentence());
    set('nexttrack',()=>nextSentence());
    set('seekbackward',d=>seekTo(audio.currentTime-((d&&d.seekOffset)||10)));
    set('seekforward',d=>seekTo(audio.currentTime+((d&&d.seekOffset)||10)));
    set('stop',()=>{closePlayer();render()});
    navigator.mediaSession.playbackState=audio.paused?'paused':'playing';
  }catch(e){}
}
/* Replay button label (Xi 2026-12-28): before the current turn's answer
   has been shown it plays the answer (播参考); once shown it replays it
   (重播参考). Sentence-mode pause sits after the answer: replay. */
function syncReplayLabel(){
  const b=$('#replay');if(!b)return;
  let shown=false;
  if(cur&&tl.length){
    if(sentencePausedAt>=0)shown=true;
    else{const i=curTurnIdx();shown=i>=0&&audio.currentTime>=tl[i].answer_start}
  }
  const t=shown?L3('重播参考','Replay reference','Spela förslaget igen','إعادة الترجمة'):L3('播参考','Play reference','Spela förslaget','تشغيل الترجمة');
  if(b.textContent!==t)b.textContent=t;
}
function syncSettings(){
  const an=document.querySelectorAll('input[name="autonext"]'),am=$('#automark');
  an.forEach(r=>r.checked=r.value===autoNextMode);if(am)am.checked=autoMark;document.querySelectorAll('input[name="bgmode"]').forEach(r=>r.checked=r.value===bgMode);
  const set=(id,t)=>{const e=$(id);if(e)e.textContent=t};
  const _ps=$('#playersettings'),_open=!!(_ps&&_ps.open);
  set('#settingssummary',_open?T('⚙ 收起设置 ▲','⚙ Collapse settings ▲','⚙ طيّ الإعدادات ▲'):T('⚙ 设置 ▼','⚙ Settings ▼','⚙ الإعدادات ▼'));
  set('#automarklabel',T('播完自动标记完成','Mark episode done when it finishes','وضع علامة إنجاز عند انتهاء الحلقة'));
  set('#autonextlabel',T('每集播完后','When each episode ends','عند انتهاء كل حلقة'));
  set('#autonextofflabel',T('不自动跳转','Don’t advance automatically','لا تنتقل تلقائيًا'));
  set('#autonextnextlabel',T('自动跳转下一集','Automatically go to the next episode','الانتقال تلقائيًا إلى الحلقة التالية'));
  set('#autonexttodolabel',T('自动跳转下一集未完成','Automatically go to the next unfinished episode','الانتقال تلقائيًا إلى الحلقة التالية غير المنجزة'));
  set('#bgmodelabel',T('切到后台时','When app goes to background','عند الانتقال إلى الخلفية'));
  set('#bgmodebackgroundlabel',T('后台和锁屏时继续播放','Keep playing in background and on lock screen','الاستمرار في التشغيل في الخلفية وعلى شاشة القفل'));
  set('#bgmodeautostoplabel',T('切到后台时自动暂停（回来自动继续）','Pause automatically in background (resume on return)','إيقاف مؤقت تلقائيًا في الخلفية (استئناف عند العودة)'));
  syncReplayLabel();
  syncSkipBtn(null);
}
function bindPlayer(){
  ensurePlayerChrome();
  const play=$('#play');
  play.onclick=()=>{if(!cur)return;cancelAutoNext();if(audio.paused){clearExtend();audio.play().catch(()=>{})}else audio.pause()};
  audio.onplay=()=>{wlOn();syncEpPlay();play.textContent=T('⏸ 暂停','⏸ Pause');const m=$('#mini2play');if(m)m.textContent='⏸';syncMediaSession();startRaf()};
  audio.onpause=()=>{syncEpPlay();if(!extendTimer)wlOff();play.textContent=T('▶ 播放','▶ Play');const m=$('#mini2play');if(m)m.textContent='▶';syncMediaSession()};
  $('#back').onclick=()=>seekTo(audio.currentTime-10);
  $('#fwd').onclick=()=>seekTo(audio.currentTime+10);
  if(!document.documentElement.dataset.speedBound){document.documentElement.dataset.speedBound='1';document.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('#speed,#minispeed')){speedIdx=(speedIdx+1)%SPEEDS.length;store.set('speed',speed());syncSpeed();audio.playbackRate=speed()}})}syncSpeed();
  const seek=$('#seek');
  seek.addEventListener('input',()=>{const d=audio.duration||(cur&&cur.duration);if(d)seekTo(seek.value/1000*d)});
  $('#prev').onclick=prevSentence;
  $('#next').onclick=nextSentence;
  $('#skip').onclick=skipWait;
  $('#nextep').onclick=()=>{const nxt=nextEpisode();if(nxt)openEp(nxt)};
  const replayBtn=$('#replay');if(replayBtn)replayBtn.onclick=replayAnswer;
  try{bindHiss()}catch(e){console.error(e)}const roBtn=$('#replayorig');if(roBtn)roBtn.onclick=()=>{const x=tl[curTurnIdx()];if(x){cancelAutoNext();audio.currentTime=x.start;audio.play().catch(()=>{})}};
  document.querySelectorAll('input[name="autonext"]').forEach(r=>r.onchange=e=>{if(!e.target.checked)return;autoNextMode=['next','todo'].includes(e.target.value)?e.target.value:'off';store.set('autonextmode',autoNextMode);store.set('autonext',autoNextMode!=='off');if(autoNextMode==='off')cancelAutoNext()});
  const amEl=$('#automark');if(amEl)amEl.onchange=e=>{autoMark=e.target.checked;store.set('automark',autoMark)};
  document.querySelectorAll('input[name="bgmode"]').forEach(r=>r.onchange=e=>{if(!e.target.checked)return;bgMode=e.target.value==='autostop'?'autostop':'background';bgAutoPaused=false;store.set('bgmode',bgMode);syncMediaSession()});
  const _psEl=$('#playersettings');
  if(_psEl&&!_psEl.dataset.toggleBound){_psEl.dataset.toggleBound='1';_psEl.addEventListener('toggle',syncSettings);document.addEventListener('click',e=>{if(_psEl.open&&!_psEl.contains(e.target)){_psEl.open=false;syncSettings()}})}
  syncSettings();
  const updEl=$('#updated');if(updEl&&CFG.updated)updEl.textContent='最后更新：'+CFG.updated;
  $('#done').onclick=()=>{if(!cur)return;const _was=practiced.has(cur.id);_was?practiced.delete(cur.id):practiced.add(cur.id);if(!_was&&typeof nvStats!=='undefined')nvStats.complete('episode-marked');store.set('practiced',[...practiced]);syncDone();buildToolbar();render()};
  document.querySelectorAll('[data-sub]').forEach(b=>b.onclick=()=>{subMode=+b.dataset.sub;store.set('sub',subMode);syncToggles();fitSubHeight();tick(true)});const _sb=$('#subbtn');if(_sb)_sb.onclick=()=>{subMode=(subMode+1)%3;store.set('sub',subMode);syncToggles();fitSubHeight();tick(true)};
  $('#autoskip').onclick=()=>{autoSkip=!autoSkip;if(!(cur&&cur.mode==='dictation')){store.set('autoskip',autoSkip);store.set('sentence',sentenceMode)}syncToggles()};
  $('#sentence').onclick=()=>{sentenceMode=!sentenceMode;if(!(cur&&cur.mode==='dictation')){store.set('sentence',sentenceMode);store.set('autoskip',autoSkip)}syncToggles()};
  $('#wminus').onclick=()=>setWait(waitFactor/1.2);
  $('#wplus').onclick=()=>setWait(waitFactor*1.2);
  audio.addEventListener('timeupdate',()=>tick());
  audio.addEventListener('seeked',()=>tick(true));
  audio.onended=onEpisodeEnded;
}
function shortTitle(t){const m=String(t).match(/\d/);if(m)return String(t).slice(m.index).trim();let i=String(t).indexOf('：');if(i<0)i=String(t).indexOf(': ');return i>=0?String(t).slice(i+1).trim():t}

/* Anonymous sound report (Xi 2026-12-30): tap 上报音频问题 -> confirm
   dialog (episode/language/level/timepoint + optional note) -> POST
   anonymously to the shared report Worker (same backend as Tolkprov).
   Shared protocol (same as Tolkprov): REPORT_ENDPOINT is the full
   reports URL, i.e. 'https://nordverk-reports.<sub>.workers.dev/reports'
   (Xi sends back the base workers.dev URL; Muse appends /reports).
   POST {app,website:'',reports:[{type:'audio-hiss',...}]} returns
   {id,withdrawToken} generated by the server; withdraw is
   POST REPORT_ENDPOINT+'/'+id+'/withdraw' with {withdrawToken}.
   The server stores only a hash of the token. Until the endpoint is
   filled, reports stay local as 待发送 and are never claimed sent.
   Payload carries report data only -- no personal identifiers. */
const REPORT_ENDPOINT='https://nordverk-reports.nordverk-app.workers.dev/reports';
const hissKey=()=>CFG.kind==='sfi'?'sfi:hissreports':'tolk:hissreports';
const hissOldKey=()=>CFG.kind==='sfi'?'sfi:hissqueue':'tolk:hissqueue';
function hissAll(){
  try{const q=JSON.parse(localStorage.getItem(hissKey())||'null');if(q&&typeof q==='object')return q}catch(e){}
  /* Migrate the old local hiss queue to pending report states. */
  const out={};
  try{const old=JSON.parse(localStorage.getItem(hissOldKey())||'[]');
    if(Array.isArray(old))old.forEach(x=>{if(x&&x.id)out[x.id+'|'+(x.lang||'')]={
      itemId:x.id,title:x.title||'',language:x.lang||'',level:x.level||'',category:x.category||'',
      timepoint:(typeof x.time==='number'?x.time:null),note:'',timestamp:x.at||new Date().toISOString(),status:'pending'}});
    if(Object.keys(out).length)localStorage.setItem(hissKey(),JSON.stringify(out));
  }catch(e){}
  return out;
}
const hissSaveAll=q=>{try{localStorage.setItem(hissKey(),JSON.stringify(q))}catch(e){}syncHiss()};
const hissCurKey=()=>cur?cur.id+'|'+LANG:null;
const hissCur=()=>{const k=hissCurKey();return k?hissAll()[k]||null:null};
let hissBusy=false;
function hissStatus(msg){const s=$('#hissstatus');if(s)s.textContent=msg||''}
function syncHiss(){
  const mark=$('#hissmark');if(!mark)return;
  const e=hissCur();
  mark.disabled=hissBusy;mark.style.opacity=hissBusy?'.55':'';
  if(hissBusy){mark.textContent=L3('处理中…','Working…','Arbetar…','جارٍ المعالجة…');return}
  if(!e){mark.textContent=L3('⚠ 上报音频问题','⚠ Report audio problem','⚠ Rapportera ljudproblem','⚠ الإبلاغ عن مشكلة في الصوت');
    mark.title=L3('听到音频问题时点一下，确认后匿名发送报告','Tap when you hear an audio problem, then confirm to send an anonymous report','Tryck när du hör ett ljudproblem och bekräfta för att skicka en anonym rapport','انقر عند سماع مشكلة في الصوت ثم أكّد لإرسال تقرير مجهول');return}
  if(e.status==='sent'){mark.textContent=L3('已发送 ✓ 点击撤回','Sent ✓ tap to withdraw','Skickad ✓ tryck för att återkalla','تم الإرسال ✓ انقر للسحب');
    mark.title=L3('报告已匿名发送；点击撤回','Report sent anonymously; tap to withdraw','Rapporten är skickad anonymt; tryck för att återkalla','تم إرسال التقرير مجهولًا؛ انقر للسحب');return}
  mark.textContent=e.status==='failed'
    ?L3('发送失败，点击重试','Send failed, tap to retry','Inskickningen misslyckades, tryck för att försöka igen','فشل الإرسال، انقر للمحاولة مجددًا')
    :L3('待发送，点击重试','Pending, tap to retry','Väntar, tryck för att försöka igen','قيد الانتظار، انقر للمحاولة مجددًا');
  mark.title=L3('报告保存在本机，尚未发送成功','Report is saved on this device, not yet sent','Rapporten sparas på den här enheten och är inte skickad ännu','التقرير محفوظ على هذا الجهاز ولم يُرسل بعد');
}
function hissPayload(e){
  return {app:CFG.kind==='sfi'?'svenska-ovning':'tolk-ovning',website:'',
    reports:[{type:'audio-hiss',itemId:e.itemId,title:e.title,
      language:e.language,level:e.level||'',category:e.category||'',
      timepoint:(e.timepoint==null?'':String(e.timepoint)),note:e.note||'',
      timestamp:e.timestamp}]};
}
async function hissPost(url,body){
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!r.ok)throw new Error('HTTP '+r.status);
  return r.json().catch(()=>({}));
}
async function hissTrySend(key){
  const all=hissAll(),e=all[key];if(!e||hissBusy)return;
  if(!REPORT_ENDPOINT){
    e.status='pending';hissSaveAll(all);
    hissStatus(L3('匿名发送尚未启用：报告已保存在本机（待发送），尚未发送。',
      'Anonymous sending is not enabled yet: the report is saved on this device (pending) and has NOT been sent.',
      'Anonym inskickning är inte aktiverad ännu: rapporten sparas på den här enheten (väntar) och har INTE skickats.',
      'الإرسال المجهول غير مفعّل بعد: التقرير محفوظ على هذا الجهاز (قيد الانتظار) ولم يُرسل.'));
    return;
  }
  hissBusy=true;syncHiss();
  try{const data=await hissPost(REPORT_ENDPOINT,hissPayload(e));
    if(!data.id||!data.withdrawToken)throw new Error('bad response');
    const a2=hissAll();if(a2[key]){a2[key].status='sent';a2[key].reportId=data.id;
      a2[key].withdrawToken=data.withdrawToken;delete a2[key].clientToken;hissSaveAll(a2)}
    hissStatus(L3('已匿名发送 ✓ 谢谢反馈！','Sent anonymously ✓ Thank you!','Skickat anonymt ✓ Tack!','تم الإرسال المجهول ✓ شكرًا!'));
  }catch(err){
    const a2=hissAll();if(a2[key]){a2[key].status='failed';hissSaveAll(a2)}
    hissStatus(L3('发送失败，报告保存在本机，可点击重试。',
      'Sending failed. The report is saved on this device; tap to retry.',
      'Inskickningen misslyckades. Rapporten sparas på den här enheten; tryck för att försöka igen.',
      'فشل الإرسال. التقرير محفوظ على هذا الجهاز؛ انقر للمحاولة مجددًا.'));
  }finally{hissBusy=false;syncHiss()}
}
async function hissWithdraw(key){
  const all=hissAll(),e=all[key];if(!e||hissBusy)return;
  if(!REPORT_ENDPOINT||!e.reportId||!e.withdrawToken){hissStatus(L3('撤回通道尚未启用，报告仍为已发送状态。','Withdrawal is not enabled yet; the report remains sent.','Återkallelse är inte aktiverad ännu; rapporten är fortfarande skickad.','السحب غير مفعّل بعد؛ التقرير ما زال مُرسلًا.'));return}
  hissBusy=true;syncHiss();
  try{await hissPost(REPORT_ENDPOINT.replace(/\/$/,'')+'/'+encodeURIComponent(e.reportId)+'/withdraw',
      {withdrawToken:e.withdrawToken});
    const a2=hissAll();delete a2[key];hissSaveAll(a2);
    hissStatus(L3('已撤回报告。','Report withdrawn.','Rapporten har återkallats.','تم سحب التقرير.'));
  }catch(err){
    hissStatus(L3('撤回失败，报告仍为已发送状态，可稍后重试。',
      'Withdrawal failed; the report remains sent. Please retry later.',
      'Återkallelsen misslyckades; rapporten är fortfarande skickad. Försök igen senare.',
      'فشل السحب؛ التقرير ما زال مُرسلًا. حاول لاحقًا.'));
  }finally{hissBusy=false;syncHiss()}
}
function hissDialog(){
  let m=$('#hissmodal');
  if(m)return m;
  m=document.createElement('div');m.id='hissmodal';m.className='hissmodal';m.hidden=true;
  m.innerHTML='<div class="hissbox" role="dialog" aria-modal="true" aria-labelledby="hisstitle">'
    +'<h3 id="hisstitle"></h3><p id="hisssummary"></p>'
    +'<input id="hissnote" type="text" maxlength="200">'
    +'<div class="hissbtns"><button id="hisscancel" type="button"></button>'
    +'<button id="hissconfirm" type="button"></button></div></div>';
  document.body.appendChild(m);
  m.addEventListener('click',ev=>{if(ev.target===m)m.hidden=true});
  return m;
}
function openHissDialog(){
  if(!cur)return;
  const m=hissDialog(),t=Math.round(Math.max(0,audio.currentTime||0)*10)/10;
  const level=CFG.kind==='sfi'?(cur.domain||sfiLevel||''):'';
  const category=cur.group||cur.domain||'';
  $('#hisstitle').textContent=L3('发送声音问题报告？','Send a sound problem report?','Skicka en rapport om ljudproblem?','إرسال تقرير عن مشكلة في الصوت؟');
  const parts=[epTitle(cur),LANG,level||category,fmt(t)].filter(Boolean);
  $('#hisssummary').textContent=parts.join(' · ');
  const note=$('#hissnote');note.value='';
  note.placeholder=L3('可选备注（如：音频问题很明显）','Optional note (e.g. clear audio problem)','Valfri anteckning (t.ex. tydligt ljudproblem)','ملاحظة اختيارية (مثلًا: مشكلة صوت واضحة)');
  note.setAttribute('aria-label',note.placeholder);
  const cancel=$('#hisscancel'),confirmBtn=$('#hissconfirm');
  cancel.textContent=L3('取消','Cancel','Avbryt','إلغاء');
  confirmBtn.textContent=L3('发送报告','Send report','Skicka rapport','إرسال التقرير');
  cancel.onclick=()=>{m.hidden=true};
  confirmBtn.onclick=()=>{
    const key=hissCurKey(),all=hissAll();
    all[key]={itemId:cur.id,title:epTitle(cur),
      language:LANG,level:level,category:category,timepoint:t,
      note:note.value.trim().slice(0,200),timestamp:new Date().toISOString(),status:'pending'};
    m.hidden=true;hissSaveAll(all);hissTrySend(key);
  };
  m.hidden=false;
  try{confirmBtn.focus()}catch(e){}
}
function bindHiss(){
  const mark=$('#hissmark');if(!mark)return;if(mark.dataset.bound){syncHiss();return}mark.dataset.bound='1';
  mark.onclick=()=>{
    if(hissBusy||!cur)return;
    const e=hissCur(),key=hissCurKey();
    if(!e){openHissDialog();return}
    if(e.status==='sent'){hissWithdraw(key);return}
    hissTrySend(key);
  };
  syncHiss();
}
function syncDone(){$('#done').textContent=cur&&practiced.has(cur.id)?T('已完成 ✓','Done ✓ (tap to undo)','تم الإنجاز ✓'):T('标记完成','Mark done','وضع علامة إنجاز')}
let _wl=null;async function wlOn(){try{if('wakeLock' in navigator&&!_wl){_wl=await navigator.wakeLock.request('screen');_wl.addEventListener('release',()=>{_wl=null})}}catch(e){}}
function wlOff(){try{if(_wl)_wl.release()}catch(e){}_wl=null}
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='hidden'){if(bgMode==='autostop'&&cur){cancelAutoNext();clearExtend();bgAutoPaused=!audio.paused&&!audio.ended;if(bgAutoPaused)audio.pause()}}
  else{const resume=bgAutoPaused;bgAutoPaused=false;if(resume&&bgMode==='autostop'&&cur&&audio.paused&&!audio.ended)audio.play().catch(()=>{});if(typeof audio!=='undefined'&&audio&&!audio.paused)wlOn()}
});
function seekTo(t){cancelAutoNext();clearExtend();sentencePausedAt=-1;skipArmedFor=-1;audio.currentTime=Math.max(0,Math.min(t,(audio.duration||1e9)-0.1));tick(true)}
function setWait(f){waitFactor=Math.min(4,Math.max(0.4,Math.round(f*100)/100));if(!(cur&&cur.mode==='dictation'))store.set('wait',waitFactor);syncToggles();tick(true)}
function syncToggles(){
  $('#autoskip').classList.toggle('on',autoSkip);$('#autoskip').textContent=T('自动跳过等待','Auto-skip wait','تخطي الانتظار تلقائياً');$('#autoskip').setAttribute('aria-pressed',autoSkip);
  $('#sentence').classList.toggle('on',sentenceMode);$('#sentence').textContent=T('逐句模式','Sentence mode');$('#sentence').setAttribute('aria-pressed',sentenceMode);
  document.querySelectorAll('[data-sub]').forEach(b=>{const m=+b.dataset.sub;b.classList.toggle('on',m===subMode);b.setAttribute('aria-pressed',m===subMode);b.textContent=m===2?L3('双语','Both','Svenska','كلاهما'):m===1?L3('原文','Original','Original','الأصل'):L3('关','Off','Av','إيقاف')});const _sl=document.querySelector('.subseglabel');if(_sl)_sl.textContent=L3('字幕','Subtitles','Text','الترجمة');const _sg=document.querySelector('.subseg');if(_sg)_sg.setAttribute('aria-label',L3('字幕模式','Subtitle mode','Textläge','وضع الترجمة'));const _sb2=$('#subbtn');if(_sb2){_sb2.classList.toggle('on',subMode>0);_sb2.textContent=subMode?(CFG.kind==='sfi'?[U('只瑞典语','Swedish only','Bara svenska'),U('瑞典语+中文','Swedish + English','Svenska')][subMode-1]:[CFG.sub1,CFG.sub2][subMode-1]):L3('字幕关','Subs off','Text av','الترجمة متوقفة');_sb2.title=L3('字幕模式，点击切换','Subtitle mode, tap to change','Textläge, tryck för att byta','وضع الترجمة، انقر للتبديل');_sb2.setAttribute('aria-pressed',subMode>0)}
  $('#waitlabel').textContent=T('等待 ×','Wait ×','الانتظار ×')+waitFactor.toFixed(1)+(cur&&cur.mode==='dictation'?T('（听写）',' (dict.)',' (إملاء)'):'' );
  ['#wminus','#wplus'].forEach(sel=>{const b=$(sel);if(b){b.disabled=autoSkip;b.style.opacity=autoSkip?'.35':'';b.style.pointerEvents=autoSkip?'none':''}});const wl=$('#waitlabel');if(wl)wl.style.opacity=autoSkip?'.35':'';
}
function inWait(){const i=turnAt(audio.currentTime);return i>=0&&audio.currentTime>=origEnd(tl[i])&&audio.currentTime<tl[i].answer_start}
/* Skip-wait (Xi 2026-12-27): always visible; grey/disabled outside a
   wait, active during a wait with label 跳过等待Ns using the same
   ceil(left) as the subtitle countdown — including the waitFactor>1
   extended pause, where the extend interval drives both. */
function syncSkipBtn(left){
  const b=$('#skip');if(!b)return;
  const active=left!=null&&isFinite(left);
  const label=T('跳过等待','Skip wait ','تخطي الانتظار ')+(active?Math.max(0,Math.ceil(left))+'s':'');
  if(b.textContent!==label)b.textContent=label;
  b.disabled=!active;b.style.visibility='visible';
  b.classList.toggle('skip-on',active);
}
function skipWait(){
  const i=turnAt(audio.currentTime),wasExtend=!!extendTimer;
  cancelAutoNext();clearExtend();
  if(i>=0&&(audio.currentTime<tl[i].answer_start||wasExtend)){audio.currentTime=tl[i].answer_start;audio.playbackRate=speed();audio.play();tick(true)}
}
/* Sentence/episode bounds (Xi 2026-12-27): prev-sentence grey/disabled
   at the first sentence, next at the last, in the inline player and
   the floating mini player alike; mini prev/next-episode (and inline
   next-episode) grey at the ends of the visible list. A button is
   disabled exactly when pressing it would do nothing: the target
   helpers below drive both the disabled state and the handlers
   (incl. media-session prev/next). No timeline (subtitle load failed)
   keeps prev/next enabled as +-15s seek. */
function curTurnIdx(){
  if(sentencePausedAt>=0)return sentencePausedAt;
  const t=audio.currentTime,i=turnAt(t);
  if(i>=0)return i;
  let k=-1;for(let j=0;j<tl.length;j++)if(tl[j].start<=t)k=j;
  return k; // gap/ended: last started turn; -1 before the first
}
function prevTargetIdx(){
  if(!tl.length)return -1;
  if(audio.currentTime>=tl[tl.length-1].end)return tl.length-1; // ended: replay last, not jump to first
  return curTurnIdx()-1; // direct previous sentence, one tap (Xi 2026-12-27)
}
function nextTargetIdx(){
  if(!tl.length)return -1;
  const j=curTurnIdx()+1;return j<tl.length?j:-1;
}
function syncSentenceBounds(){
  const has=!!cur&&tl.length>0;
  const set=(sel,off)=>{const b=$(sel);if(b&&b.disabled!==off)b.disabled=off};
  set('#prev',has&&prevTargetIdx()<0);set('#miniprev',has&&prevTargetIdx()<0);
  set('#next',has&&nextTargetIdx()<0);set('#mininext',has&&nextTargetIdx()<0);
}
function syncEpisodeBounds(){
  if(!cur)return;
  const set=(sel,off)=>{const b=$(sel);if(b&&b.disabled!==off)b.disabled=off};
  const nxt=nextEpisode();
  set('#miniprevep',!prevEpisode());set('#minineptep',!nxt);set('#nextep',!nxt);
}
function prevSentence(){
  if(!tl.length){seekTo(audio.currentTime-15);return}
  const j=prevTargetIdx();if(j<0)return;
  cancelAutoNext();clearExtend();sentencePausedAt=-1;
  audio.currentTime=tl[j].start;audio.playbackRate=speed();audio.play();tick(true);
}
function nextSentence(){
  if(!tl.length){seekTo(audio.currentTime+15);return}
  const j=nextTargetIdx();if(j<0)return;
  cancelAutoNext();clearExtend();sentencePausedAt=-1;
  audio.currentTime=tl[j].start;audio.playbackRate=speed();audio.play();tick(true);
}
function startRaf(){if(rafId)return;const loop=()=>{tick();rafId=(!audio.paused||extendTimer)?requestAnimationFrame(loop):null};rafId=requestAnimationFrame(loop)}
function tick(force){
  if(!cur)return;
  syncSentenceBounds();syncReplayLabel();
  const t=audio.currentTime,d=audio.duration||cur.duration||1;
  if(document.activeElement!==$('#seek'))$('#seek').value=Math.round(t/d*1000);
  $('#time').textContent=fmt(t)+' / '+fmt(d);
  if(Math.floor(t)%5===0&&t>0)store.set('pos:'+cur.id,t);
  const i=turnAt(t),sub=$('#sub');
  if(i<0){syncSkipBtn(null);if(force||lastTickTurn!==-2){sub.innerHTML=subMode?'':L3('（字幕关）','(Subtitles off)','(Text av)','(الترجمة متوقفة)');lastTickTurn=-2}return}
  const x=tl[i],oe=origEnd(x),waitDur=Math.max(0.1,x.answer_start-oe);
  // auto-skip once per turn
  if(t>=oe&&t<x.answer_start&&autoSkip&&skipArmedFor!==i){skipArmedFor=i;skipWait();return}
  // wait factor <1: speed through silence so audio follows countdown
  if(t>=oe&&t<x.answer_start&&waitFactor<1&&!audio.paused)audio.playbackRate=speed()/waitFactor;
  else if(!audio.paused&&audio.playbackRate!==speed())audio.playbackRate=speed();
  // wait factor >1: pause just before answer, countdown, then resume
  if(t>=oe&&waitFactor>1&&!extendTimer&&t>=x.answer_start-0.35&&t<x.answer_start&&!audio.paused){
    const extra=(waitFactor-1)*waitDur;
    audio.pause();extendUntil=Date.now()+extra*1000;
    wlOn();extendTimer=setInterval(()=>{
      const left=(extendUntil-Date.now())/1000;
      if(left<=0){clearExtend();audio.currentTime=x.answer_start;audio.playbackRate=speed();audio.play()}
      else{syncSkipBtn(left);sub.innerHTML=subtitle(x,'wait',left)}
    },150);
    syncSkipBtn(extra);sub.innerHTML=subtitle(x,'wait',extra);return;
  }
  if(extendTimer)return;
  // sentence mode: pause at end of answer
  if(sentenceMode&&tl[i+1]&&t>=x.end-0.2&&sentencePausedAt!==i&&!audio.paused){
    syncSkipBtn(null);sentencePausedAt=i;audio.pause();
    sub.innerHTML=subtitle(x,'answer')+'<div class="wait">'+L3('逐句模式：点「下一句」继续','Sentence mode: tap Next to continue','Mening för mening: tryck på Nästa för att fortsätta','وضع الجملة: اضغط التالي للمتابعة')+'</div>';return;
  }
  if(sentencePausedAt===i&&audio.paused){syncSkipBtn(null);return}
  if(t<oe){syncSkipBtn(null);sub.innerHTML=subtitle(x,'orig')}
  else if(t<x.answer_start){
    const left=waitFactor<1?(x.answer_start-t)*waitFactor:(x.answer_start-t)+(waitFactor-1)*waitDur;
    syncSkipBtn(Math.max(0,left));sub.innerHTML=subtitle(x,'wait',Math.max(0,left));
  }else{syncSkipBtn(null);sub.innerHTML=subtitle(x,'answer')}
}
function subtitle(x,phase,left){
  if(!subMode)return L3('（字幕关）','(Subtitles off)','(Text av)','(الترجمة متوقفة)');
  const hideOrig=cur.mode==='retelling'||cur.mode==='dictation';
  const orig=(hideOrig&&phase!=='answer')?L3('🎧 先听，不要看原文','🎧 Listen first — no text yet','🎧 Lyssna först — ingen text ännu','🎧 استمع أولًا'):wrapW(esc(x.orig_text));
  const who=x.speaker?`<span class="who">${esc(x.speaker)}</span> `:'';
  let h=`<div>${who}${orig}</div>`;
  if(phase==='wait'){const wt=CFG.kind==='sfi'?U('请说 / 请写','Speak / write','Tala / skriv'):CFG.waitText;h+=`<div class="wait">${wt} · ${L3('还剩','left','kvar','متبقٍ')} ${Math.ceil(left)} ${L3('秒','s','s','ث')}</div>`}
  if(phase==='answer'){
    /* Translation line follows the UI language (Xi 2026-12-30): zh UI shows
       x.zh, en UI shows x.en, sv UI shows Swedish only (no translation).
       Missing x.en falls through to the reference line, never to Chinese. */
    const tr=CFG.kind==='sfi'?(LANG==='en'?x.en:LANG==='zh'?x.zh:null):x.zh;
    if(subMode===2&&tr&&cur.mode)h+=`<div class="ans">${wrapW(esc(x.answer_text))}<br>${esc(tr)}</div>`;
    else if(subMode===2)h+=`<div class="ans">${L3('参考译文：','Reference: ','Förslag: ','الترجمة المرجعية: ')}${wrapW(esc(x.answer_text))}</div>`;
    else h+=`<div class="ans">${wrapW(esc(x.answer_text))}</div>`;
  }
  return h;
}



/* Level buttons in the green header nav; skill tabs sticky in the
   toolbar below (Xi 2026-12-30). */
const SKILLS=[['tingli','听力'],['kouyu','口语'],['reading','阅读'],['writing','写作'],['vocab','生词·语法']];
const vocabAll=()=>JSON.parse(localStorage.getItem('vocab')||'[]');
const vocabSave=v=>{localStorage.setItem('vocab',JSON.stringify(v));updVocabBtn();syncSkillBar()};
const SRS_DAYS=[1,3,7,14,30,60];
const vocabDue=v=>v.filter(x=>(x.due||0)<=Date.now());
function syncSkillBar(){
  if(CFG.kind!=='sfi')return;
  let bar=$('#skillbar');
  if(!bar){
    bar=document.createElement('div');bar.id='skillbar';
    const tb=$('#toolbar .bar');tb.insertBefore(bar,tb.firstChild);
    const tabs=$('#tabs');if(tabs)tabs.style.display='none';
    ['#cross','#deptbtn'].forEach(id=>{const e=$(id);if(e)e.style.display='none'});
  }
  const due=vocabDue(vocabAll()).length;
  /* Level buttons live in the green header nav (#levelbar, Xi
     2026-12-30); skill tabs stay in the sticky toolbar below.
     Once a level is chosen the three buttons collapse into one
     "当前级别：X · 更改学习级别" bar (Xi 2026-12-30: a user stays on
     one level until graduating, so no daily switching; the words
     更改学习级别 must show so users know it can be changed). First
     visit (no stored level) starts expanded; tapping the bar
     expands, picking a level collapses again. */
  const levelChosen=store.get('level',null)!=null;
  const levelOpen=window.__levelOpen===true||!levelChosen;
  const levelLabel=sfiLevel.startsWith('sva-g')?'SVA grund '+sfiLevel.slice(-1):sfiLevel.startsWith('sva-')?'SVA nivå '+sfiLevel.slice(-1):'SFI '+sfiLevel.slice(-1).toUpperCase();
  /* Grouped selectors: SFI A/B/C/D, SVA grund delkurs 1-4 (one group
     button each, sub-choice row under it), SVA nivå 1/2/3 direct. */
  const isGrund=sfiLevel.startsWith('sva-g'),isSfi=sfiLevel.startsWith('sfi-');
  const grundOpen=window.__grundOpen===true||(window.__grundOpen===undefined&&isGrund);
  const sfiOpen=window.__sfiOpen===true||(window.__sfiOpen===undefined&&isSfi);
  const lvlBtn=(d,z)=>`<button data-skilllevel="${d}" class="${sfiLevel===d?'on':''}" aria-pressed="${sfiLevel===d}">${z}</button>`;
  const levelHTML='<button type="button" class="leveltoggle" data-leveltoggle aria-expanded="'+levelOpen+'">'
    +'<span>'+U('当前级别：','Current level: ','Nuvarande nivå: ')+'<b>'+levelLabel+'</b></span>'
    +'<span class="levelchange">'+U('更改学习级别','Change study level','Byt studienivå')+' '+(levelOpen?'▲':'▼')+'</span></button>'
    +(levelOpen?'<div class="levelrow" role="group" aria-label="'+U('级别','Level','Nivå')+'">'
    +`<button data-levelgroup="sfi" class="${isSfi?'on':''}" aria-expanded="${sfiOpen}" aria-pressed="${isSfi}">SFI ${sfiOpen?'▲':'▼'}</button>`
    +`<button data-levelgroup="grund" class="${isGrund?'on':''}" aria-expanded="${grundOpen}" aria-pressed="${isGrund}">SVA grund ${grundOpen?'▲':'▼'}</button>`
    +lvlBtn('sva-1','SVA nivå 1')+lvlBtn('sva-2','SVA nivå 2')+lvlBtn('sva-3','SVA nivå 3')
    +'</div>'
    +(sfiOpen?'<div class="levelrow grundrow" role="group" aria-label="SFI">'
      +['sfi-c','sfi-d'].map(d=>lvlBtn(d,'SFI '+d.slice(-1).toUpperCase())).join('')
      +'</div>':'')
    +(grundOpen?'<div class="levelrow grundrow" role="group" aria-label="SVA grund delkurs">'
      +['sva-g1','sva-g2','sva-g3','sva-g4'].map(d=>lvlBtn(d,'delkurs '+d.slice(-1))).join('')
      +'</div>':'')
    :'');
  const lb=$('#levelbar');
  if(lb)lb.innerHTML=levelHTML;
  bar.innerHTML=(lb?'':levelHTML)+'<div class="skillrow" role="tablist" aria-label="'+U('技能','Skills','Färdigheter')+'">'
    +SKILLS.map(([k,z])=>`<button role="tab" data-skill="${k}" class="${skill===k?'on':''}">${z}${k==='vocab'&&due?' ('+due+' 待复习)':''}</button>`).join('')
    +'</div>';
  document.querySelectorAll('[data-leveltoggle]').forEach(b=>b.onclick=()=>{
    window.__levelOpen=!(window.__levelOpen===true||store.get('level',null)==null);syncSkillBar()});
  document.querySelectorAll('[data-levelgroup]').forEach(b=>b.onclick=()=>{
    const g=b.dataset.levelgroup;
    if(g==='sfi'){
      if(isSfi){window.__sfiOpen=!sfiOpen;syncSkillBar();return}
      const last=store.get('sfiLast','sfi-d');
      sfiLevel=['sfi-c','sfi-d'].includes(last)?last:'sfi-d';
      window.__sfiOpen=true;window.__grundOpen=false;
    }else{
      if(isGrund){window.__grundOpen=!grundOpen;syncSkillBar();return}
      const last=store.get('grundLast','sva-g2');
      sfiLevel=['sva-g1','sva-g2','sva-g3','sva-g4'].includes(last)?last:'sva-g2';
      window.__grundOpen=true;window.__sfiOpen=false;
    }
    store.set('level',sfiLevel);syncLevelURL();
    if(rwItem&&rwItem.sfi_level!==levelLetter())rwItem=null;
    if(CONT_LEVELS.includes(domain))domain=sfiLevel;
    syncSkillBar();buildToolbar();render()});
  document.querySelectorAll('[data-skilllevel]').forEach(b=>b.onclick=()=>{
    sfiLevel=b.dataset.skilllevel;store.set('level',sfiLevel);
    if(sfiLevel.startsWith('sva-g'))store.set('grundLast',sfiLevel);if(sfiLevel.startsWith('sfi-'))store.set('sfiLast',sfiLevel);
    syncLevelURL();window.__levelOpen=false;window.__grundOpen=undefined;window.__sfiOpen=undefined;
    if(rwItem&&rwItem.sfi_level!==levelLetter())rwItem=null;
    if(CONT_LEVELS.includes(domain))domain=sfiLevel;
    syncSkillBar();buildToolbar();render()});
  bar.querySelectorAll('[data-skill]').forEach(b=>b.onclick=()=>{
    skill=b.dataset.skill;query='';deptTag='';const si=$('#search');if(si)si.value='';
    const cl=$('#clear');if(cl)cl.style.display='none';
    if(skill==='tingli'||skill==='kouyu'){rwView=null;rwItem=null;view='home'}
    else if(skill==='vocab'){rwView=null;rwItem=null}
    else{rwView=skill;rwItem=null;view='rw'}
    syncSkillBar();render();window.scrollTo({top:0})});
}
/* Grammar (语法 Grammatik) lives in the 5th tab beside the word list,
   keeping the five skill tabs. Topics are staged C -> D -> SVA grund
   2/3/4 (sats-/meningsbyggnad, tempus, textbindning/sambandsord,
   ordbildning per GRNSVAC/GRNSVAD); every topic is openable, the
   exam-style mixed test draws only from topics at/below the current
   level. Data: RW.grammar in read-write.json. */
let vocabSub='vocab',gramTopic=null,gramTest=null,gramTimer=null;
const GRAM_RANK={A:0,B:1,C:2,D:3,G1:4,G2:5,G3:6,G4:7,SVA1:8,SVA2:9,SVA3:10};
const gramTopics=()=>(RW&&RW.grammar)||[];
const gramEligible=()=>gramTopics().filter(t=>GRAM_RANK[t.level]<=GRAM_RANK[levelLetter()]);
const gramTitle=t=>LANG==='en'?t.title_en:LANG==='sv'?t.title_sv:t.title_zh;
const gramRule=t=>LANG==='en'?t.rule_en:LANG==='sv'?t.rule_sv:t.rule_zh;
const gramStageName=l=>['A','B','C','D'].includes(l)?'SFI '+l:l.startsWith('SVA')?'SVA nivå '+l.slice(3):'SVA grund delkurs '+l.slice(1);
function gramSubRow(){
  return '<div class="skillrow subrow" role="tablist" aria-label="'+U('生词与语法','Words and grammar','Ord och grammatik')+'">'
    +[['vocab',U('生词本','Word list','Ordlista')],['grammar',U('语法','Grammar','Grammatik')]].map(([k,z])=>
      `<button role="tab" data-vsub="${k}" class="${vocabSub===k?'on':''}">${z}</button>`).join('')+'</div>';
}
function bindGramSub(list){
  list.querySelectorAll('[data-vsub]').forEach(b=>b.onclick=()=>{
    vocabSub=b.dataset.vsub;gramTopic=null;gramTest=null;
    if(gramTimer){clearInterval(gramTimer);gramTimer=null}
    render();window.scrollTo({top:0})});
}
function gramReportBtn(qid){
  const done=store.get('gramreported:'+qid,false);
  return `<button data-gramreport="${esc(qid)}" ${done?'disabled':''} style="min-height:32px;border:1px solid #ccc;background:transparent;border-radius:8px;cursor:pointer;font-size:13px">${done?U('已上报 ✓','Reported ✓','Rapporterad ✓'):U('⚠ 上报此题','⚠ Report question','⚠ Rapportera frågan')}</button>`;
}
function bindGramReports(list){
  list.querySelectorAll('[data-gramreport]').forEach(b=>b.onclick=async()=>{
    const qid=b.dataset.gramreport;
    if(!confirm(U('匿名上报这道语法题可能有问题？','Report this grammar question anonymously?','Rapportera den här grammatikfrågan anonymt?')))return;
    b.disabled=true;b.textContent=U('发送中…','Sending…','Skickar…');
    try{
      const r=await fetch(REPORT_ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({app:'svenska-ovning',website:'',reports:[{type:'grammar-question',itemId:qid,title:qid,language:LANG,level:levelLetter(),category:'grammar'}]})});
      if(!r.ok)throw new Error(r.status);
      store.set('gramreported:'+qid,true);b.textContent=U('已上报 ✓','Reported ✓','Rapporterad ✓');
    }catch(e){b.disabled=false;b.textContent=U('⚠ 上报失败，再试一次','⚠ Report failed, try again','⚠ Rapporten misslyckades, försök igen')}
  });
}
function renderGrammar(list){
  const topics=gramTopics(),elig=gramEligible();
  const totalQ=elig.reduce((a,t)=>a+t.exercises.length,0);
  $('#count').textContent=U('语法','Grammar','Grammatik')+' · '+levelName()+' · '
    +U('本级及以下','up to this level','upp till denna nivå')+' '+elig.length+' '
    +U('个主题','topics','ämnen')+' · '+totalQ+' '+U('题','questions','frågor');
  if(gramTest){renderGramTest(list);return}
  if(gramTopic){renderGramTopic(list,gramTopic);return}
  let body='';
  for(const stage of ['A','B','C','D','G1','G2','G3','G4','SVA1','SVA2','SVA3']){
    const ts=topics.filter(t=>t.level===stage);
    if(!ts.length)continue;
    body+=`<h3 class="rwgroup">${gramStageName(stage)}${GRAM_RANK[stage]>GRAM_RANK[levelLetter()]?' · '+U('进阶预览','preview ahead','förhandsvisning'):''}</h3>`;
    body+=ts.map(t=>{
      const best=store.get('gram:'+t.id,null);
      return `<div class="ep"><div class="t" data-gramopen="${t.id}" role="button" tabindex="0">
        <div class="title">${esc(gramTitle(t))}</div>
        <div class="meta">${esc(t.title_sv)} · ${t.exercises.length} ${U('题','questions','frågor')}${best!=null?' · '+U('最佳','Best','Bäst')+' '+best+'/'+t.exercises.length:''}</div></div></div>`;
    }).join('');
  }
  const testBest=store.get('gramtest:'+levelLetter(),null);
  list.innerHTML=gramSubRow()+`<article class="rwbox"><h2>${U('语法','Grammar','Grammatik')} · ${levelName()}</h2>
  <p class="homehint">${U('先看规则和例句，再做题；点选项立即判分。综合测验从本级及以下主题抽 20 题，限时 15 分钟，交卷后看错题。原创练习，按 SFI 与 GRNSVA 大纲对齐，非官方考试。','Read the rule and examples, then answer; tapping an option grades it at once. The mixed test draws 20 questions from topics up to your level, 15 minutes, with wrong-answer review after submitting. Original practice aligned with the SFI and GRNSVA syllabuses, not an official exam.','Läs regeln och exemplen och svara sedan; tryck på ett alternativ för direkt rättning. Testet drar 20 frågor från ämnen upp till din nivå, 15 minuter, med genomgång av fel efter inlämning. Originalmaterial som följer SFI- och GRNSVA-kursplanerna, inte ett officiellt prov.')}</p>
  <p class="btnrow"><button class="loadmore" id="gramtestbtn" style="width:auto">▶ ${U('语法综合测验（20 题 · 15 分钟）','Grammar test (20 questions · 15 min)','Grammatiktest (20 frågor · 15 min)')}${testBest!=null?' · '+U('最佳','Best','Bäst')+' '+testBest+'/20':''}</button></p>
  ${body}</article>`;
  bindGramSub(list);
  list.querySelector('#gramtestbtn').onclick=()=>{startGramTest();render();window.scrollTo({top:0})};
  list.querySelectorAll('[data-gramopen]').forEach(el=>{
    el.onclick=()=>{gramTopic=topics.find(t=>t.id===el.dataset.gramopen);render();window.scrollTo({top:0})};
    el.onkeydown=e=>{if(e.key==='Enter')el.onclick()};
  });
}
function renderGramTopic(list,t){
  const answered={};let _nvGramDone=false;if(typeof nvStats!=='undefined')nvStats.startTask('grammar:'+(t.id||sfiLevel));
  list.innerHTML=gramSubRow()+`<article class="rwbox">
  <p class="btnrow"><button class="loadmore" id="gramback" style="width:auto">← ${U('返回语法列表','Back to grammar list','Tillbaka till grammatiklistan')}</button></p>
  <h2>${esc(gramTitle(t))}</h2><p class="meta">${esc(t.title_sv)} · ${gramStageName(t.level)}</p>
  <h3>${U('规则','Rule','Regel')}</h3><p>${esc(gramRule(t))}</p>
  <h3>${U('例句','Examples','Exempel')}</h3><ul>${t.examples.map(e=>`<li>${wrapW(esc(e))}</li>`).join('')}</ul>
  <h3>${U('练习','Practice','Övning')}</h3>
  ${t.exercises.map((q,i)=>`<fieldset class="rwq"><legend>${i+1}. ${wrapW(esc(q.q))}</legend>
    ${q.options.map((o,j)=>`<label class="rwopt"><input type="radio" name="gq${i}" value="${j}"> ${wrapW(esc(o))}</label>`).join('')}
    <div class="rwfb" id="gfb${i}"></div><p>${gramReportBtn(t.id+'-q'+(i+1))}</p></fieldset>`).join('')}
  <p id="gramscore" class="skillhead"></p>
  <p class="btnrow"><button class="loadmore" id="gramagain" style="width:auto">${U('再练一次','Practise again','Öva igen')}</button>
  <button class="loadmore" id="gramnext" style="width:auto">${U('下一个主题','Next topic','Nästa ämne')} ▶</button></p></article>`;
  bindGramSub(list);bindGramReports(list);
  list.querySelector('#gramback').onclick=()=>{gramTopic=null;render();window.scrollTo({top:0})};
  list.querySelector('#gramagain').onclick=()=>{render();window.scrollTo({top:0})};
  list.querySelector('#gramnext').onclick=()=>{
    const ts=gramTopics(),i=ts.findIndex(x=>x.id===t.id);
    gramTopic=ts[(i+1)%ts.length];render();window.scrollTo({top:0})};
  t.exercises.forEach((q,i)=>{
    list.querySelectorAll(`input[name=gq${i}]`).forEach(r=>r.onchange=()=>{
      const ok=+r.value===q.answer;if(!(i in answered)&&!ok&&typeof nvStats!=='undefined')nvStats.error('grammar:'+(t.id||sfiLevel));answered[i]=ok;
      const fb=list.querySelector('#gfb'+i);
      fb.className='rwfb '+(ok?'ok':'bad');
      fb.innerHTML=(ok?'✓ '+U('对','Correct','Rätt'):'✗ '+U('不对','Wrong','Fel')+' · '+U('正确答案','Correct answer','Rätt svar')+': <b>'+esc(q.options[q.answer])+'</b>')
        +(q.note?'<br>'+esc(LANG==='en'?q.note_en||q.note:LANG==='sv'?q.note_sv||q.note:q.note):'');
      if(Object.keys(answered).length===t.exercises.length){
        const score=Object.values(answered).filter(Boolean).length;
        list.querySelector('#gramscore').textContent=U('得分','Score','Poäng')+' '+score+'/'+t.exercises.length;
        const prev=store.get('gram:'+t.id,0);if(score>prev)store.set('gram:'+t.id,score);if(!_nvGramDone){_nvGramDone=true;if(typeof nvStats!=='undefined')nvStats.complete('grammar:'+(t.id||sfiLevel))}
      }
    });
  });
}
function startGramTest(){
  const pool=[];
  for(const t of gramEligible())t.exercises.forEach((q,i)=>pool.push({topic:t,q,qid:t.id+'-q'+(i+1)}));
  // round-robin by topic so the 20 questions cover the system, shuffled within
  const byTopic={};pool.forEach(x=>{(byTopic[x.topic.id]=byTopic[x.topic.id]||[]).push(x)});
  Object.values(byTopic).forEach(a=>a.sort(()=>Math.random()-0.5));
  const keys=Object.keys(byTopic).sort(()=>Math.random()-0.5),picked=[];
  while(picked.length<20&&keys.some(k=>byTopic[k].length))
    for(const k of keys){if(byTopic[k].length&&picked.length<20)picked.push(byTopic[k].pop())}
  gramTest={qs:picked.sort(()=>Math.random()-0.5),left:15*60,graded:false};if(typeof nvStats!=='undefined')nvStats.startTask('grammar-test:'+sfiLevel);
}
function renderGramTest(list){
  const gt=gramTest;
  list.innerHTML=gramSubRow()+`<article class="rwbox">
  <p class="btnrow"><button class="loadmore" id="gramtestback" style="width:auto">← ${U('退出测验','Exit test','Avsluta testet')}</button>
  <span id="gramtimer" class="rwtimer">⏱ ${fmt(gt.left)}</span></p>
  <h2>${U('语法综合测验','Grammar test','Grammatiktest')} · ${levelName()}</h2>
  <p class="homehint">${U('20 题，限时 15 分钟。交卷后显示得分和错题解析。','20 questions in 15 minutes. Score and wrong-answer review appear after submitting.','20 frågor på 15 minuter. Poäng och genomgång av fel visas efter inlämning.')}</p>
  ${gt.qs.map((x,i)=>`<fieldset class="rwq"><legend>${i+1}. ${wrapW(esc(x.q.q))} <small class="meta">(${esc(gramTitle(x.topic))})</small></legend>
    ${x.q.options.map((o,j)=>`<label class="rwopt"><input type="radio" name="gtq${i}" value="${j}"> ${wrapW(esc(o))}</label>`).join('')}
    <div class="rwfb" id="gtfb${i}"></div><p>${gramReportBtn(x.qid)}</p></fieldset>`).join('')}
  <p id="gramtestunans" class="rwfb bad"></p>
  <button class="loadmore" id="gramtestgrade">${U('交卷判分','Submit & grade','Lämna in och rätta')}</button>
  <p id="gramtestscore" class="skillhead"></p>
  <p class="btnrow"><button class="loadmore" id="gramtestagain" style="width:auto;display:none">${U('再测一次','Test again','Testa igen')}</button></p></article>`;
  bindGramSub(list);bindGramReports(list);
  list.querySelector('#gramtestback').onclick=()=>{
    if(gramTimer){clearInterval(gramTimer);gramTimer=null}
    gramTest=null;render();window.scrollTo({top:0})};
  const timerEl=list.querySelector('#gramtimer');
  if(gramTimer)clearInterval(gramTimer);
  gramTimer=setInterval(()=>{
    if(!gramTest||gt.graded){clearInterval(gramTimer);gramTimer=null;return}
    gt.left--;timerEl.textContent='⏱ '+fmt(Math.max(0,gt.left));
    if(gt.left<=0){clearInterval(gramTimer);gramTimer=null;grade(true)}
  },1000);
  let confirmGrade=false;
  const grade=force=>{
    if(gt.graded)return;
    const un=gt.qs.map((x,i)=>i).filter(i=>!list.querySelector(`input[name=gtq${i}]:checked`));
    if(un.length&&!confirmGrade&&!force){
      confirmGrade=true;
      list.querySelector('#gramtestunans').textContent='⚠ '+U('还有','Still','Fortfarande')+' '+un.length+' '
        +U('题没答：第','unanswered:','obesvarade:')+' '+un.map(i=>i+1).join(', ')+'. '
        +U('补答后交卷，或再点一次确认交卷。','Answer them, or submit again to confirm.','Svara på dem eller lämna in igen för att bekräfta.');
      list.querySelector('#gramtestgrade').textContent=U('确认交卷（有未答题）','Submit anyway (unanswered)','Lämna in ändå');
      return;
    }
    gt.graded=true;
    if(gramTimer){clearInterval(gramTimer);gramTimer=null}
    let score=0;
    gt.qs.forEach((x,i)=>{
      const sel=list.querySelector(`input[name=gtq${i}]:checked`);
      const ok=!!sel&&+sel.value===x.q.answer;if(ok)score++;
      const fb=list.querySelector('#gtfb'+i);
      fb.className='rwfb '+(ok?'ok':'bad');
      fb.innerHTML=(ok?'✓ '+U('对','Correct','Rätt'):'✗ '+U('不对','Wrong','Fel')+' · '+U('正确答案','Correct answer','Rätt svar')+': <b>'+esc(x.q.options[x.q.answer])+'</b>')
        +'<br>'+esc(gramRule(x.topic));
      list.querySelectorAll(`input[name=gtq${i}]`).forEach(r=>r.disabled=true);
    });
    if(typeof nvStats!=='undefined'){nvStats.complete('grammar-test:'+sfiLevel);if(gt.qs.length-score>0)nvStats.error('grammar-test:'+sfiLevel,gt.qs.length-score)}
    list.querySelector('#gramtestscore').textContent=U('得分','Score','Poäng')+' '+score+'/'+gt.qs.length;
    const prev=store.get('gramtest:'+levelLetter(),0);
    if(score>prev)store.set('gramtest:'+levelLetter(),score);
    list.querySelector('#gramtestgrade').disabled=true;
    list.querySelector('#gramtestagain').style.display='';
    list.querySelector('#gramtestscore').scrollIntoView({behavior:'smooth',block:'center'});
  };
  list.querySelector('#gramtestgrade').onclick=()=>grade(false);
  list.querySelector('#gramtestagain').onclick=()=>{startGramTest();render();window.scrollTo({top:0})};
}

function renderVocab(){
  ensureVocabDict(()=>{if(skill==='vocab')render()});
  const home=$('#home');if(home)home.style.display='none';
  $('#backbtn').style.display='none';
  if(vocabSub==='grammar'){renderGrammar($('#list'));return}
  const v=vocabAll(),due=vocabDue(v);
  $('#count').textContent=`生词本 · 共 ${v.length} 个 · 待复习 ${due.length} 个（间隔 1/3/7/14/30/60 天）`;
  const list=$('#list');
  const card=due[0];
  list.innerHTML=gramSubRow()+`<article class="rwbox"><h2>生词本 · 闪卡复习</h2>
  ${card?`<div class="flashcard" id="flashcard" role="button" tabindex="0" title="点翻面">
      <div class="fcword">${esc(card.w)}${card.f?` <span class="meta">(${esc(card.f)})</span>`:''}</div><div class="fcmean" id="fcmean" style="display:none">${esc(card.m||'（无释义）')}${vocabEntryForms(card)?`<div class="meta">变形：${esc(vocabEntryForms(card))}</div>`:''}</div>
      <div class="meta" id="fchint">点卡片看释义 · 第 ${Math.min((card.stage||0)+1,6)}/6 阶段</div></div>
    <p class="btnrow"><button class="loadmore" id="fcforgot" style="width:auto">忘记了</button>
    <button class="loadmore" id="fcknew" style="width:auto">记住了 ✓</button></p>`
    :`<p>${v.length?'今天没有待复习的词 🎉':'还没有生词。点字幕、阅读或写作里的瑞典语词添加，或在下面手动添加。'}</p>`}
  <h3>手动添加</h3>
  <p class="btnrow"><input class="rwinput" id="vneww" placeholder="瑞典语词" style="flex:1">
  <input class="rwinput" id="vnewm" placeholder="意思" style="flex:1">
  <button class="loadmore" id="vaddnew" style="width:auto">添加</button></p>
  <h3>全部生词 (${v.length})</h3>
  ${v.map((x,i)=>`<div class="vocabrow"><b>${esc(x.w)}</b>${x.f?`<span class="meta">(${esc(x.f)})</span>`:''}${vocabEntryForms(x)?`<span class="meta">${esc(vocabEntryForms(x))}</span>`:''}
    <input class="rwinput" data-vedit="${i}" value="${esc(x.m||'')}" aria-label="释义">
    <span class="meta">${(x.due||0)<=Date.now()?'待复习':'下次 '+new Date(x.due).toLocaleDateString()}</span>
    <button data-vsave="${i}">保存</button><button data-vdel="${i}">删除</button></div>`).join('')||'<p class="meta">暂无</p>'}
  </article>`;
  const grade=knew=>{
    const all=vocabAll(),x=all.find(y=>y.w===card.w);if(!x)return;
    if(knew){const st=Math.min(x.stage||0,SRS_DAYS.length-1);x.due=Date.now()+SRS_DAYS[st]*864e5;x.stage=Math.min(st+1,SRS_DAYS.length-1)}
    else{x.stage=0;x.due=Date.now()+10*60e3}
    vocabSave(all);render()};
  const fc=list.querySelector('#flashcard');
  if(fc){const flip=()=>{list.querySelector('#fcmean').style.display='block';list.querySelector('#fchint').textContent='记住了就点「记住了」，下次间隔更长'};
    fc.onclick=flip;fc.onkeydown=e=>{if(e.key==='Enter'||e.key===' ')flip()};
    list.querySelector('#fcknew').onclick=()=>grade(true);
    list.querySelector('#fcforgot').onclick=()=>grade(false)}
  list.querySelector('#vaddnew').onclick=()=>{
    const w=list.querySelector('#vneww').value.trim(),m=list.querySelector('#vnewm').value.trim();
    if(!w)return;const all=vocabAll();
    const lk=window.TOLK_DICT?dictLookup(w):null;const saveW=lk?lk.lemma:w;
    if(!all.find(y=>y.w.toLowerCase()===saveW.toLowerCase()))all.push({w:saveW,f:saveW!==w?w:'',forms:lk?vocabForms(lk.lemma,lk.entry):'',m:m||(lk?lk.entry[0]||lk.entry[1]||'':''),t:Date.now(),stage:0,due:Date.now()});
    vocabSave(all);render()};
  list.querySelectorAll('[data-vsave]').forEach(b=>b.onclick=()=>{
    const all=vocabAll(),i=+b.dataset.vsave;
    all[i].m=list.querySelector(`[data-vedit="${i}"]`).value.trim();vocabSave(all);render()});
  list.querySelectorAll('[data-vdel]').forEach(b=>b.onclick=()=>{
    const all=vocabAll();all.splice(+b.dataset.vdel,1);vocabSave(all);render()});
  bindGramSub(list);
}

/* SFI reading/writing/dictation-input, filtered by selected level (C/D) */
function rwLevelSeg(){return ''}
function bindRWLevel(root){root.querySelectorAll('[data-rwlevel]').forEach(b=>b.onclick=()=>{sfiLevel=b.dataset.rwlevel;store.set('level',sfiLevel);syncLevelURL();rwItem=null;render()})}
/* Opening a reading/writing/dictation item must land at the top of that
   item's content, not wherever the list was scrolled to (Xi 2026-12-25).
   Double rAF: wait for the new item to lay out (and for any focus/scroll
   anchoring from the clicked list row) before positioning. Offset clears
   the sticky toolbar. */
function scrollRWTop(){requestAnimationFrame(()=>requestAnimationFrame(()=>{
  const el=document.querySelector('#list .rwbox');
  if(el)window.scrollTo(0,Math.max(0,el.getBoundingClientRect().top+window.scrollY-84));
  else window.scrollTo(0,0)}))}
function rwItems(){if(!RW)return[];const L=levelLetter();
  return rwView==='reading'?RW.reading.filter(x=>x.sfi_level===L)
    :rwView==='writing'?RW.writing.filter(x=>x.sfi_level===L)
    :rwView==='hora'?(RW.listening||[]).filter(x=>x.sfi_level===L)
    :RW.dictation_samples.filter(x=>x.sfi_level===L)}
/* Done checkmarks, same left checkbox as speaking episodes (Xi
   2026-12-30): manual tick stored rwdone:<id> (true/false overrides),
   otherwise auto-done from a graded best score (reading/hora/dict)
   or, for writing, a draft reaching the word target / full rubric. */
function rwIsDone(view,x){
  const m=store.get('rwdone:'+x.id,null);if(m!=null)return !!m;
  if(store.get('rwbest:'+x.id,null)!=null)return true;
  if(view==='writing'){
    const d=(store.get('rwdraft:'+x.id,'')||'').trim();
    const n=d?(d.match(/\S+/g)||[]).length:0;
    if(x.word_target&&n>=x.word_target.min)return true;
    if(Object.keys(store.get('rwrubric:'+x.id,{})||{}).length>=4)return true;
  }
  return false;
}
const rwMarkDone=id=>store.set('rwdone:'+id,true);
const rwDoneIn=(view,items)=>items.filter(x=>rwIsDone(view,x)).length;

/* Next-item buttons at the foot of every listening/reading/writing
   item (Xi 2026-12-30): 「标记完成，下一题」 ticks the item done and
   moves on; 「直接下一题」 moves on WITHOUT the tick — it stores an
   explicit not-done, so even an auto-tick from grading / a finished
   writing draft is undone for an item the user wants to practise
   again later. "Next" is always the next UNFINISHED item (Xi
   2026-12-30): done items are skipped, following the list's visual
   order (grouped by genre/kind as rendered) and wrapping to the
   start; only when no other unfinished item remains do both
   buttons return to the list instead. */
function rwOrderedItems(view){
  const items=rwItems();
  if(view==='writing')
    return [...new Set(items.map(x=>x.kind))].flatMap(k=>items.filter(x=>x.kind===k));
  if(view==='reading'||view==='hora')
    return [...new Set(items.map(x=>x.genre_sv))].flatMap(g=>items.filter(x=>x.genre_sv===g));
  return items;
}
function rwNextTarget(view,x){
  const items=rwOrderedItems(view),idx=items.findIndex(y=>y.id===x.id);
  if(idx<0)return null;
  for(let k=1;k<items.length;k++){
    const y=items[(idx+k)%items.length];
    if(!rwIsDone(view,y))return y;
  }
  return null;
}
function rwNextHTML(view,x){
  const last=!rwNextTarget(view,x);
  const mark=last?U('标记完成，返回列表','Mark done, back to list','Markera klar, tillbaka till listan')
                 :U('标记完成，下一题','Mark done, next','Markera klar, nästa');
  const direct=last?U('直接返回列表','Back to list without marking','Tillbaka utan att markera')
                   :U('直接下一题','Next without marking','Nästa utan att markera');
  return `<p class="btnrow rwnextrow"><button class="loadmore rwnextmark" data-rwnext="mark">${mark} ▶</button>`
       + `<button class="loadmore rwnextdirect" data-rwnext="direct">${direct} ▶</button></p>`;
}
function bindRWNext(list,view,x,cleanup){
  list.querySelectorAll('[data-rwnext]').forEach(b=>b.onclick=()=>{
    store.set('rwdone:'+x.id,b.dataset.rwnext==='mark');if(b.dataset.rwnext==='mark'&&typeof nvStats!=='undefined')nvStats.complete(view+':'+sfiLevel);
    if(cleanup)cleanup();
    list.querySelectorAll('audio').forEach(a=>{try{a.pause()}catch(e){}});
    const next=rwNextTarget(view,x);
    if(next){rwItem=next;recordRWContinue(view,next);render();scrollRWTop()}
    else{rwItem=null;render();window.scrollTo({top:0})}
  });
}
function renderRW(){
  const home=$('#home');if(home)home.style.display='none';
  const bb2=$('#backbtn');
  bb2.style.display=(rwItem||rwView==='hora'||rwView==='dict')?'':'none';
  bb2.textContent=rwItem?'← 返回列表':'← 返回分类';
  const names={reading:U('阅读','Reading','Läsa'),writing:U('写作','Writing','Skriva'),dict:U('听写输入','Dictation','Diktamen'),hora:U('听力理解 Höra','Listening comprehension','Hörförståelse')};
  const items=rwItems(),L=levelLetter();
  const diktN=0;
  $('#count').textContent=`${levelName()} · ${names[rwView]} · ${U('共','Total','Totalt')} ${items.length} ${rwView==='reading'||rwView==='hora'?U('篇','texts','texter'):rwView==='writing'?U('题','tasks','uppgifter'):U('句','sentences','meningar')} · ${U('已完成','Done','Klara')} ${rwDoneIn(rwView,items)}/${items.length}`;
  const list=$('#list');
  if(!RW){list.innerHTML='<p>阅读/写作数据加载失败，请刷新。</p>';return}
  if(!rwItem){
    const row=x=>{
      const title=rwView==='dict'?('听写句 '+(items.indexOf(x)+1)):(LANG==='zh'?esc(x.title_zh)+' · ':'')+esc(x.title_sv);
      const meta=rwView==='hora'?`${esc(x.genre_sv)} · 听力 ${fmt(x.duration)} · ${x.questions.length} 题`
        :rwView==='reading'?`${esc(x.genre_sv)} · 约 ${x.estimated_minutes} 分钟 · ${x.questions.length} 题`
        :rwView==='writing'?`${kindLabel(x.kind)} · ${x.word_target.min}–${x.word_target.max} 词 · 约 ${x.time_minutes} 分钟`
        :'听音频，把句子打出来';
      const best=store.get('rwbest:'+x.id,null);
      const bestTxt=best!=null?(rwView==='dict'?' · 最佳 '+best+'%':' · 最佳 '+best+' 分'):'';
      return `<div class="ep"><input type="checkbox" data-rwdone="${x.id}" ${rwIsDone(rwView,x)?'checked':''} title="${U('标记完成','Mark done','Markera klar')}" aria-label="${U('标记完成','Mark done','Markera klar')}"><div class="t" data-rwopen="${x.id}" role="button" tabindex="0"><div class="title">${title}</div><div class="meta">${levelName()} · ${meta}${bestTxt}</div></div></div>`};
    let body='';
    if(rwView==='writing'){
      for(const kind of [...new Set(items.map(x=>x.kind))]){const label=kindLabel(kind);
        const g=items.filter(x=>x.kind===kind);
        if(g.length)body+=`<h3 class="rwgroup">${label} (${U('已完成','Done','Klara')} ${rwDoneIn(rwView,g)}/${g.length})</h3>`+g.map(row).join('');
      }
    }else if(rwView==='reading'||rwView==='hora'){
      const genres=[...new Set(items.map(x=>x.genre_sv))];
      for(const gn of genres){const g=items.filter(x=>x.genre_sv===gn);
        body+=`<h3 class="rwgroup">${esc(gn)} (${U('已完成','Done','Klara')} ${rwDoneIn(rwView,g)}/${g.length})</h3>`+g.map(row).join('')}
    }else{
      /* Dictation merged into one entry (Xi 2026-12-29): input
         sentences first, then the dictation episodes for this level
         (C 11 / D 14; SVA grund has none). All kept. */
      body=`<h3 class="rwgroup">听写输入 · 打句子 (${U('已完成','Done','Klara')} ${rwDoneIn(rwView,items)}/${items.length})</h3>`+items.map(row).join('');
    }
    const subrow=(rwView==='hora'||rwView==='dict')?`<div class="skillrow subrow" role="tablist" aria-label="听力子项">${[['hora','听力理解'],['dict','听写输入']].map(([k,z])=>{const its=rwCollection(k).filter(x=>x.sfi_level===L),d=rwDoneIn(k,its);return `<button role="tab" data-subrw="${k}" class="${rwView===k?'on':''}" aria-label="${z} ${U('已完成','Done','Klara')} ${d}/${its.length}">${z} · ${d}/${its.length}</button>`}).join('')}</div>`:'';
    list.innerHTML=rwLevelSeg()+subrow+`<h2 class="skillhead">${levelName()} ${names[rwView]}</h2>`+(sfiLevel.startsWith('sva-g')?'<p class="homehint">'+U('原创练习，按 GRNSVA2 大纲对齐，非官方考试（SVA grund 无 nationella prov）。','Original practice aligned with the GRNSVA2 syllabus, not an official exam (SVA grund has no national tests).','Originalmaterial som följer GRNSVA2, inte ett officiellt prov (SVA grund har inga nationella prov).')+'</p>':'')+body;
    bindRWLevel(list);
    list.querySelectorAll('[data-subrw]').forEach(b=>b.onclick=()=>{rwView=b.dataset.subrw;rwItem=null;render();window.scrollTo({top:0})});
    list.querySelectorAll('[data-rwopen]').forEach(el=>el.onclick=()=>{rwItem=items.find(x=>x.id===el.dataset.rwopen);recordRWContinue(rwView,rwItem);if(typeof nvStats!=='undefined')nvStats.startTask(rwView+':'+sfiLevel);render();scrollRWTop()});
    list.querySelectorAll('input[type=checkbox][data-rwdone]').forEach(c=>{c.onclick=ev=>ev.stopPropagation();c.onchange=()=>{store.set('rwdone:'+c.dataset.rwdone,c.checked);if(c.checked&&typeof nvStats!=='undefined')nvStats.complete(rwView+':'+sfiLevel);render()}});
    list.querySelectorAll('[data-diktep]').forEach(el=>el.onclick=()=>{
      const ep=EPS.find(x=>x.id===el.dataset.diktep);if(!ep)return;
      skill='tingli';rwView=null;rwItem=null;syncSkillBar();openEp(ep)});
    list.querySelectorAll('[data-diktplay]').forEach(el=>el.onclick=ev=>{ev.stopPropagation();
      const ep=EPS.find(x=>x.id===el.dataset.diktplay);if(!ep)return;
      if(playerOpen&&cur&&cur.id===ep.id){closePlayer();render();return}
      skill='tingli';rwView=null;rwItem=null;syncSkillBar();openEp(ep)});
    return;
  }
  if(rwView==='hora')renderHora(list,rwItem);
  else if(rwView==='reading')renderReading(list,rwItem);
  else if(rwView==='writing')renderWriting(list,rwItem);
  else renderDictInput(list,rwItem);
}
const TRIVIAL_GLOSS=new Set(['och','det','en','ett','är','i','på','av','till','för','med','som','har','inte','man','ska','kan','vill','jag','du','han','hon','vi','de','den','om','men','eller','när','så','också','mycket','bara','då','nu','här','där','var','hur','vad','vem','sig','sin','min','din','vår','era','deras','hand']);
function renderReading(list,x){
  if(examTimer){clearInterval(examTimer);examTimer=null}
  let exam=false,left=x.estimated_minutes*60,confirmGrade=false;
  const textHTML=()=>wrapW(esc(x.text_sv).replace(/\n/g,'<br>'));
  list.innerHTML=rwLevelSeg()+`<article class="rwbox"><h2>${esc(x.title_sv)}</h2><p class="meta">${LANG==='zh'?esc(x.title_zh)+' · ':''}${levelName()} · 约 ${x.estimated_minutes} 分钟</p>
  <p class="btnrow"><button class="loadmore" id="rwexam" style="width:auto">考试模式（计时 ${x.estimated_minutes} 分钟，隐藏生词提示）</button>
  <span id="rwtimer" class="rwtimer" style="display:none"></span></p>
  <p id="rwinstr">${LANG==='zh'?esc(x.instruction_zh):LANG==='sv'?'Läs texten och svara på frågorna.':'Read the text and answer the questions.'}</p><div class="rwtext" id="rwtext">${textHTML()}</div>
  <p id="rwgloss">${x.glossary.filter(g=>!TRIVIAL_GLOSS.has(g.sv.toLowerCase())).map((g,i)=>`<button class="tag" data-gloss="${i}" data-sv="${esc(g.sv)}" data-zh="${esc(g.zh)}" title="点加入/取消生词本" style="cursor:pointer;border:1px solid #c7d2fe;min-height:32px">${esc(g.sv)}${LANG==='zh'?' = '+esc(g.zh):''} ＋</button>`).join(' ')}</p>
  ${x.questions.map((q,i)=>`<fieldset class="rwq"><legend>${i+1}. ${wrapW(esc(q.question_sv))}${LANG==='zh'?'<br><small class="qzh">'+esc(q.question_zh)+'</small>':''}</legend>
    ${q.options_sv?q.options_sv.map((o,j)=>`<label class="rwopt"><input type="radio" name="q${i}" value="${j}"> ${wrapW(esc(o))}</label>`).join('')
      :`<input class="rwinput" id="q${i}" placeholder="用瑞典语短语回答">`}
    <div class="rwfb" id="fb${i}"></div></fieldset>`).join('')}
  <p id="rwunans" class="rwfb bad"></p>
  <button class="loadmore" id="rwgrade">交卷判分</button><p id="rwscore" class="skillhead"></p>${rwNextHTML('reading',x)}</article>`;
  bindRWLevel(list);bindRWNext(list,'reading',x,()=>{if(examTimer){clearInterval(examTimer);examTimer=null}});
  const timerEl=list.querySelector('#rwtimer');
  const showTimer=()=>{timerEl.textContent='⏱ 剩余 '+fmt(Math.max(0,left))};
  list.querySelector('#rwexam').onclick=e=>{
    exam=!exam;confirmGrade=false;
    list.querySelector('#rwgloss').style.display=exam?'none':'';
    list.querySelectorAll('.qzh').forEach(el=>el.style.display=exam?'none':'');
    timerEl.style.display=exam?'':'none';
    e.target.textContent=exam?'退出考试模式':'考试模式（计时 '+x.estimated_minutes+' 分钟，隐藏生词提示）';
    if(examTimer){clearInterval(examTimer);examTimer=null}
    if(exam){left=x.estimated_minutes*60;showTimer();
      examTimer=setInterval(()=>{left--;showTimer();
        if(left<=0){clearInterval(examTimer);examTimer=null;timerEl.textContent='⏱ 时间到，请交卷';grade()}},1000)}
  };
  list.querySelectorAll('[data-gloss]').forEach(b=>b.onclick=()=>{
    const g={sv:b.dataset.sv,zh:b.dataset.zh};
    const v=vocabAll();const ix=v.findIndex(y=>y.w.toLowerCase()===g.sv.toLowerCase());
    const gl=LANG==='zh'?g.sv+' = '+g.zh:g.sv;if(ix>=0){v.splice(ix,1);b.textContent=gl+' ＋'}else{v.push({w:g.sv,m:g.zh,t:Date.now(),stage:0,due:Date.now()});b.textContent=gl+' ✓ '+U('已加入（点取消）','Saved (tap to remove)','Sparat (tryck för att ta bort)')}
    vocabSave(v);
  });
  const answered=i=>{const q=x.questions[i];
    return q.options_sv?!!list.querySelector(`input[name=q${i}]:checked`)
      :list.querySelector('#q'+i).value.trim().length>0};
  const highlightEvidence=()=>{
    let h=esc(x.text_sv);
    for(const q of x.questions){
      const ev=esc(q.evidence_quote_sv||'');
      if(ev&&h.includes(ev))h=h.replace(ev,'<mark>'+ev+'</mark>');
    }
    list.querySelector('#rwtext').innerHTML=wrapW(h.replace(/\n/g,'<br>'));
  };
  const grade=()=>{
    const results=x.questions.map((q,i)=>{
      if(q.options_sv){const sel=list.querySelector(`input[name=q${i}]:checked`);return !!sel&&+sel.value===q.answer_index}
      const v=norm(list.querySelector('#q'+i).value).replace(/[.!?]+$/,'');
      return (q.accepted_answers_sv||[]).some(a=>norm(a).replace(/[.!?]+$/,'')===v);
    });
    if(!grade._nv){grade._nv=1;if(typeof nvStats!=='undefined'){nvStats.complete('reading:'+sfiLevel);const _w=results.filter(r=>!r).length;if(_w)nvStats.error('reading:'+sfiLevel,_w)}}
    const show=()=>{
      const score=results.filter(Boolean).length;
      list.querySelector('#rwscore').textContent=`得分 ${score}/${x.questions.length}`;
      const prev=store.get('rwbest:'+x.id,0);if(score>prev)store.set('rwbest:'+x.id,score);rwMarkDone(x.id);
    };
    x.questions.forEach((q,i)=>{
      const fb=list.querySelector('#fb'+i),ok=results[i];
      const expl=q['explanation_'+LANG]||'';
      fb.innerHTML=(ok?'✓ 对':'✗ 不对')+(expl?' · '+esc(expl):'')+'<br>原文依据（已在原文中高亮）：<i>'+esc(q.evidence_quote_sv)+'</i>'
        +(!q.options_sv?'<br>可接受答案：'+esc((q.accepted_answers_sv||[]).join(' / ')):'')
        +(!q.options_sv&&!ok?' <button data-override="'+i+'" style="min-height:36px;border:1px solid #14532d;background:#f0fdf4;color:#14532d;border-radius:8px;cursor:pointer;font-weight:600">我答对了（自评改判）</button>':'');
      fb.className='rwfb '+(ok?'ok':'bad');
      const ob=fb.querySelector('[data-override]');
      if(ob)ob.onclick=()=>{results[i]=true;fb.className='rwfb ok';fb.innerHTML='✓ 对（自评） · '+esc(q.explanation_zh)+'<br>原文依据：<i>'+esc(q.evidence_quote_sv)+'</i>';show()};
    });
    highlightEvidence();show();
  };
  list.querySelector('#rwgrade').onclick=()=>{
    const un=x.questions.map((q,i)=>i).filter(i=>!answered(i));
    if(un.length&&!confirmGrade){
      confirmGrade=true;
      list.querySelector('#rwunans').textContent='⚠ 还有 '+un.length+' 题没答：第 '+un.map(i=>i+1).join('、')+' 题。补答后交卷，或再点一次确认交卷。';
      list.querySelector('#rwgrade').textContent='确认交卷（有未答题）';
      return;
    }
    list.querySelector('#rwunans').textContent='';
    if(examTimer){clearInterval(examTimer);examTimer=null}
    grade();
  };
}
/* Listening comprehension (Höra): clean audio, questions like reading.
   Practice: unlimited plays + seek. Exam: max 2 plays, no seek, Chinese
   question hints hidden. Transcript + glossary revealed after grading. */
function renderHora(list,x){
  let exam=false,plays=0,confirmGrade=false,graded=false;
  list.innerHTML=rwLevelSeg()+`<article class="rwbox"><h2>${esc(x.title_sv)}</h2><p class="meta">${LANG==='zh'?esc(x.title_zh)+' · ':''}${levelName()} · ${esc(x.genre_sv)} · 听力 ${fmt(x.duration)} · ${x.questions.length} 题</p>
  <p class="btnrow"><button class="loadmore" id="horaexam" style="width:auto">考试模式（限听 2 遍，不能拖进度，隐藏中文题意）</button></p>
  <p id="horainstr">${U('先看题目，再听音频，然后答题。练习模式可不限遍重听；交卷后显示原文稿和生词。原创练习，非官方考试题。','Read the questions, listen, then answer. Practice mode: unlimited plays. Transcript and words appear after grading. Original practice, not an official exam.','Läs frågorna, lyssna och svara sedan. I övningsläge kan du lyssna hur många gånger som helst; utskrift och ord visas efter rättning. Originalmaterial, inte ett officiellt prov.')}</p>
  <div class="horaplayer"><button class="loadmore" id="horaplay" style="width:auto;min-width:120px">▶ 播放</button>
  <input type="range" id="horaseek" min="0" max="1000" value="0" aria-label="听力进度" style="flex:1">
  <span id="horatime" class="meta">0:00 / ${fmt(x.duration)}</span><span id="horaplays" class="meta"></span></div>
  <audio id="horaudio" preload="metadata" src="${esc(x.audio)}"></audio>
  ${x.questions.map((q,i)=>`<fieldset class="rwq"><legend>${i+1}. ${wrapW(esc(q.question_sv))}${LANG==='zh'?'<br><small class="qzh">'+esc(q.question_zh)+'</small>':''}</legend>
    ${q.options_sv?q.options_sv.map((o,j)=>`<label class="rwopt"><input type="radio" name="hq${i}" value="${j}"> ${wrapW(esc(o))}</label>`).join('')
      :`<input class="rwinput" id="hq${i}" placeholder="用瑞典语短语回答">`}
    <div class="rwfb" id="hfb${i}"></div></fieldset>`).join('')}
  <p id="horaunans" class="rwfb bad"></p>
  <button class="loadmore" id="horagrade">交卷判分</button><p id="horascore" class="skillhead"></p>
  <div id="horatranscript" style="display:none"><h3>原文稿</h3><div class="rwtext" id="horatext"></div>
  <p id="horagloss">${(x.glossary||[]).map(g=>`<button class="tag" data-hgloss data-sv="${esc(g.sv)}" data-zh="${esc(g.zh)}" title="点加入/取消生词本" style="cursor:pointer;border:1px solid #c7d2fe;min-height:32px">${esc(g.sv)}${LANG==='zh'?' = '+esc(g.zh):''} ＋</button>`).join(' ')}</p></div>${rwNextHTML('hora',x)}</article>`;
  bindRWLevel(list);bindRWNext(list,'hora',x);
  const au=list.querySelector('#horaudio'),playBtn=list.querySelector('#horaplay'),
        seek=list.querySelector('#horaseek'),timeEl=list.querySelector('#horatime'),
        playsEl=list.querySelector('#horaplays');
  const updPlays=()=>{playsEl.textContent=exam?('已听 '+plays+' / 2 遍'):''};
  const updTime=()=>{timeEl.textContent=fmt(au.currentTime||0)+' / '+fmt(au.duration||x.duration);
    if(au.duration)seek.value=Math.round(au.currentTime/au.duration*1000)};
  au.addEventListener('timeupdate',updTime);
  au.addEventListener('loadedmetadata',updTime);
  au.addEventListener('ended',()=>{playBtn.textContent=exam&&plays>=2?'已听满 2 遍':'▶ 再听一遍';updTime()});
  playBtn.onclick=()=>{
    if(!au.paused){au.pause();playBtn.textContent='▶ 继续播放';return}
    const fresh=au.ended||au.currentTime<0.5;
    if(fresh){
      if(exam&&plays>=2){playsEl.textContent='考试模式已听满 2 遍';return}
      plays++;updPlays();
      if(au.ended)au.currentTime=0;
    }
    au.play();playBtn.textContent='❚❚ 暂停';
  };
  seek.oninput=()=>{if(exam){updTime();return}if(au.duration)au.currentTime=seek.value/1000*au.duration};
  list.querySelector('#horaexam').onclick=e=>{
    exam=!exam;plays=0;confirmGrade=false;
    seek.disabled=exam;
    list.querySelectorAll('.qzh').forEach(el=>el.style.display=exam?'none':'');
    e.target.textContent=exam?'退出考试模式':'考试模式（限听 2 遍，不能拖进度，隐藏中文题意）';
    if(exam){au.pause();au.currentTime=0;playBtn.textContent='▶ 播放'}
    updPlays();updTime();
  };
  list.querySelectorAll('[data-hgloss]').forEach(b=>b.onclick=()=>{
    const g={sv:b.dataset.sv,zh:b.dataset.zh};
    const v=vocabAll();const ix=v.findIndex(y=>y.w.toLowerCase()===g.sv.toLowerCase());
    const gl=LANG==='zh'?g.sv+' = '+g.zh:g.sv;if(ix>=0){v.splice(ix,1);b.textContent=gl+' ＋'}else{v.push({w:g.sv,m:g.zh,t:Date.now(),stage:0,due:Date.now()});b.textContent=gl+' ✓ '+U('已加入（点取消）','Saved (tap to remove)','Sparat (tryck för att ta bort)')}
    vocabSave(v);
  });
  const answered=i=>{const q=x.questions[i];
    return q.options_sv?!!list.querySelector(`input[name=hq${i}]:checked`)
      :list.querySelector('#hq'+i).value.trim().length>0};
  const grade=()=>{
    graded=true;au.pause();playBtn.textContent='▶ 再听一遍';
    const results=x.questions.map((q,i)=>{
      if(q.options_sv){const sel=list.querySelector(`input[name=hq${i}]:checked`);return !!sel&&+sel.value===q.answer_index}
      const v=norm(list.querySelector('#hq'+i).value).replace(/[.!?]+$/,'');
      return (q.accepted_answers_sv||[]).some(a=>norm(a).replace(/[.!?]+$/,'')===v);
    });
    if(!grade._nv){grade._nv=1;if(typeof nvStats!=='undefined'){nvStats.complete('hora:'+sfiLevel);const _w=results.filter(r=>!r).length;if(_w)nvStats.error('hora:'+sfiLevel,_w)}}
    const show=()=>{const score=results.filter(Boolean).length;
      list.querySelector('#horascore').textContent=`得分 ${score}/${x.questions.length}`;
      const prev=store.get('rwbest:'+x.id,0);if(score>prev)store.set('rwbest:'+x.id,score);rwMarkDone(x.id)};
    x.questions.forEach((q,i)=>{
      const fb=list.querySelector('#hfb'+i),ok=results[i];
      fb.innerHTML=(ok?'✓ 对':'✗ 不对')+(LANG==='zh'?' · '+esc(q.explanation_zh):'')+'<br>原文依据（已在原文稿中高亮）：<i>'+esc(q.evidence_quote_sv)+'</i>'
        +(!q.options_sv?'<br>可接受答案：'+esc((q.accepted_answers_sv||[]).join(' / ')):'')
        +(!q.options_sv&&!ok?' <button data-hoverride="'+i+'" style="min-height:36px;border:1px solid #14532d;background:#f0fdf4;color:#14532d;border-radius:8px;cursor:pointer;font-weight:600">我答对了（自评改判）</button>':'');
      fb.className='rwfb '+(ok?'ok':'bad');
      const ob=fb.querySelector('[data-hoverride]');
      if(ob)ob.onclick=()=>{results[i]=true;fb.className='rwfb ok';fb.innerHTML='✓ 对（自评） · '+esc(q.explanation_zh)+'<br>原文依据：<i>'+esc(q.evidence_quote_sv)+'</i>';show()};
    });
    let h=esc(x.transcript_sv);
    for(const q of x.questions){const ev=esc(q.evidence_quote_sv||'');
      if(ev&&h.includes(ev))h=h.replace(ev,'<mark>'+ev+'</mark>')}
    list.querySelector('#horatext').innerHTML=wrapW(h.replace(/\n/g,'<br>'));
    list.querySelector('#horatranscript').style.display='block';
    show();
  };
  list.querySelector('#horagrade').onclick=()=>{
    const un=x.questions.map((q,i)=>i).filter(i=>!answered(i));
    if(un.length&&!confirmGrade){confirmGrade=true;
      list.querySelector('#horaunans').textContent='⚠ 还有 '+un.length+' 题没答：第 '+un.map(i=>i+1).join('、')+' 题。补答后交卷，或再点一次确认交卷。';
      list.querySelector('#horagrade').textContent='确认交卷（有未答题）';return}
    list.querySelector('#horaunans').textContent='';grade();
  };
}

function renderWriting(list,x){
  const draft=store.get('rwdraft:'+x.id,'');
  const rubricSrc=(LANG==='en'?RW.writing_rubric_en:LANG==='sv'?RW.writing_rubric_sv:RW.writing_rubric_zh)||RW.writing_rubric_zh;const rubricDims=rubricSrc?Object.entries(rubricSrc).filter(([k])=>k!=='sjalvbedomning').slice(0,4):[];
  list.innerHTML=rwLevelSeg()+`<article class="rwbox"><h2>${esc(x.title_sv)}</h2><p class="meta">${LANG==='zh'?esc(x.title_zh)+' · ':''}${levelName()} · ${kindLabel(x.kind)} · ${x.word_target.min}–${x.word_target.max} 词 · 约 ${x.time_minutes} 分钟</p>
  <p>${LANG==='zh'?esc(x.instruction_zh):LANG==='sv'?'Skriv enligt uppgiften nedan.':'Write according to the task below.'}</p><div class="rwtext">${wrapW(esc(x.prompt_sv))}</div>
  <ol>${x.bullet_points_sv.map((b,i)=>`<li>${wrapW(esc(b))}${LANG==='zh'?'<br><small>'+esc(x.bullet_points_zh[i]||'')+'</small>':''}</li>`).join('')}</ol>
  <p>${x.useful_phrases_sv.map((ph,i)=>`<button class="tag" data-phrase="${i}" title="点插入到作文" style="cursor:pointer;border:1px solid #c7d2fe;min-height:32px">${esc(ph)} ⤵</button>`).join(' ')}</p>
  <textarea id="rwdraft" class="rwtextarea" rows="12" placeholder="在这里写…（自动保存）">${esc(draft)}</textarea>
  <p class="meta" id="rwwords"></p>
  <button class="loadmore" id="rwmodelbtn">看范文对照</button>
  <div id="rwmodel" style="display:none"><div class="rwtext">${wrapW(esc(x.model_answer_sv).replace(/\n/g,'<br>'))}</div>${LANG==='zh'?'<p>'+esc(Array.isArray(x.model_answer_notes_zh)?x.model_answer_notes_zh.join(' '):x.model_answer_notes_zh)+'</p>':''}</div>
  <h3>自查清单 <span class="meta" id="rwcheckn"></span></h3>${(LANG==='zh'?x.self_check_zh:LANG==='sv'?['Har jag svarat på alla punkter?','Passar hälsning och avslutning texttypen?','Är tempus konsekvent?','Är ordföljden rätt (V2, bisats)?','Har jag kontrollerat en/ett och bestämd form?','Har jag använt sambandsord?','Har jag läst igenom texten?']:['Did I answer every bullet point?','Do greeting and closing fit the text type?','Is the tense consistent?','Is word order correct (V2, subordinate clauses)?','Did I check en/ett and definite forms?','Did I use linking words?','Did I proofread the text?']).map((c,i)=>`<label class="rwopt"><input type="checkbox" data-check="${i}"> ${esc(c)}</label>`).join('')}
  <h3>评分标准自评（4 项，每项 1–3 分）</h3>
  ${rubricDims.map(([k,v],di)=>`<div class="rubricrow"><div><b>${esc(k)}</b>：${esc(v)}</div>
    <div class="btnrow">${[1,2,3].map(n=>`<button data-rubric="${di}:${n}" aria-pressed="false">${n} 分</button>`).join('')}</div></div>`).join('')}
  <p class="skillhead" id="rwrubrictotal"></p>
  ${rwNextHTML('writing',x)}
  </article>`;
  bindRWLevel(list);bindRWNext(list,'writing',x);
  const ta=list.querySelector('#rwdraft'),wc=list.querySelector('#rwwords'),mb=list.querySelector('#rwmodelbtn');
  const words=()=>(ta.value.trim().match(/\S+/g)||[]).length;
  const upd=()=>{const n=words();
    wc.textContent=`${n} 词（目标 ${x.word_target.min}–${x.word_target.max}）`;
    const unlockAt=x.word_target.min>=200?120:80;const unlocked=n>=unlockAt;
    mb.disabled=!unlocked;
    if(!unlocked){list.querySelector('#rwmodel').style.display='none';
      mb.textContent=`🔒 范文锁定：写满 ${unlockAt} 词解锁（还差 ${unlockAt-n} 词）`}
    else if(list.querySelector('#rwmodel').style.display==='none')mb.textContent='看范文对照';
    store.set('rwdraft:'+x.id,ta.value)};
  ta.oninput=()=>{upd();if(words()>=x.word_target.min)rwMarkDone(x.id)};upd();
  list.querySelectorAll('[data-phrase]').forEach(b=>b.onclick=()=>{
    const ph=x.useful_phrases_sv[+b.dataset.phrase];
    const at=ta.selectionStart??ta.value.length;
    ta.value=ta.value.slice(0,at)+(at&&!/\s/.test(ta.value[at-1])?' ':'')+ph+' '+ta.value.slice(at);
    ta.focus();upd();
  });
  const checkN=()=>{const arr=store.get('rwcheck:'+x.id,[]);
    list.querySelector('#rwcheckn').textContent='已勾 '+x.self_check_zh.filter((c,i)=>arr[i]).length+'/'+x.self_check_zh.length};
  const checks=store.get('rwcheck:'+x.id,[]);
  list.querySelectorAll('[data-check]').forEach(c=>{
    c.checked=!!checks[+c.dataset.check];
    c.onchange=()=>{const arr=store.get('rwcheck:'+x.id,[]);arr[+c.dataset.check]=c.checked;store.set('rwcheck:'+x.id,arr);checkN()};
  });checkN();
  const rubricShow=()=>{
    const r=store.get('rwrubric:'+x.id,{});
    list.querySelectorAll('[data-rubric]').forEach(b=>{
      const [di,n]=b.dataset.rubric.split(':').map(Number);
      const on=r[di]===n;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
    const vals=rubricDims.map((d,di)=>r[di]).filter(Boolean);
    list.querySelector('#rwrubrictotal').textContent=vals.length===rubricDims.length&&rubricDims.length
      ?`自评总分 ${vals.reduce((a,b)=>a+b,0)}/${rubricDims.length*3}`+(vals.reduce((a,b)=>a+b,0)<8?' · 低于 8 分，建议对照范文重写一段':'')
      :`已评 ${vals.length}/${rubricDims.length} 项`;
  };
  list.querySelectorAll('[data-rubric]').forEach(b=>b.onclick=()=>{
    const [di,n]=b.dataset.rubric.split(':').map(Number);
    const r=store.get('rwrubric:'+x.id,{});r[di]=n;store.set('rwrubric:'+x.id,r);if(Object.keys(r).length>=rubricDims.length&&rubricDims.length)rwMarkDone(x.id);rubricShow()});
  rubricShow();
  mb.onclick=()=>{if(words()<(x.word_target.min>=200?120:80))return;const m=list.querySelector('#rwmodel');const open=m.style.display==='none';m.style.display=open?'block':'none';mb.textContent=open?'收起范文':'看范文对照'};
}
function renderDictInput(list,x){
  const items=rwItems(),idx=items.findIndex(y=>y.id===x.id);
  const best=store.get('rwbest:'+x.id,null);
  const showHint=LANG==='zh'&&x.hint_zh;
  list.innerHTML=rwLevelSeg()+`<article class="rwbox"><h2>${levelName()} ${U('听写输入','Dictation','Diktamen')} · ${U('第 ','Sentence ','Mening ')}${idx+1}/${items.length}${U(' 句','','')}</h2>
  <p>${U('点播放听句子，把听到的瑞典语打出来，再检查。','Press play, listen to the sentence, type the Swedish you hear, then check.','Tryck på spela, lyssna på meningen, skriv svenskan du hör och kontrollera sedan.')}${best!=null?' '+U('本句最佳','Best for this sentence','Bästa för meningen')+' <b>'+best+'%</b>':''}</p>
  <p class="btnrow"><label>${U('选句','Choose sentence','Välj mening')} <select id="diktselect" aria-label="${U('选择听写句','Choose dictation sentence','Välj diktamensmening')}">${items.map((y,i)=>`<option value="${y.id}" ${y.id===x.id?'selected':''}>${U('第 ','Sentence ','Mening ')}${i+1}${U(' 句','','')}</option>`).join('')}</select></label></p>
  <p class="btnrow"><button class="loadmore" id="diktprev" style="width:auto">◀ ${U('上一句','Previous','Föregående')}</button>
  <button class="loadmore" id="diktplay" style="width:auto">▶ ${U('播放','Play','Spela')}</button>
  <button class="loadmore" id="diktslow" style="width:auto">${U('慢速重播','Replay slowly','Spela långsamt')}</button>
  <button class="loadmore" id="diktnext" style="width:auto">${U('下一句','Next','Nästa')} ▶</button></p>
  <input class="rwinput" id="diktin" placeholder="${U('在这里输入听到的句子','Type the sentence you hear here','Skriv meningen du hör här')}" autocomplete="off" autocapitalize="off" spellcheck="false">
  <p class="btnrow"><button class="loadmore" id="diktcheck" style="width:auto">${U('检查','Check','Kontrollera')}</button>
  ${showHint?`<button class="loadmore" id="dikthintbtn" style="width:auto" aria-pressed="false">${U('提示','Hint','Ledtråd')}</button>`:''}
  <button class="loadmore" id="diktshow" style="width:auto" aria-pressed="false">${U('看答案','Show answer','Visa svar')}</button></p>
  <div id="diktfb"></div>${showHint?`<p class="meta" id="dikthint" style="display:none">${U('提示','Hint','Ledtråd')}：${esc(x.hint_zh||'')}</p>`:''}${rwNextHTML('dict',x)}</article>`;
  bindRWLevel(list);
  const go=y=>{rwItem=y;recordRWContinue('dict',y);render();scrollRWTop()};
  list.querySelector('#diktselect').onchange=e=>go(items.find(y=>y.id===e.target.value));
  list.querySelector('#diktprev').onclick=()=>go(items[(idx-1+items.length)%items.length]);
  list.querySelector('#diktnext').onclick=()=>go(items[(idx+1)%items.length]);
  if(!diktAudio){diktAudio=new Audio();diktAudio.preload='auto'}
  const au=diktAudio;bindRWNext(list,'dict',x,stopDikt);
  const playDikt=rate=>{
    try{au.pause();audio.pause()}catch(e){}
    const local=(CFG.dikt||'dictation/')+x.id+'.mp3';
    au.onerror=()=>{if(au.src.includes('r2.dev')){au.src=local;au.playbackRate=rate;au.play().catch(()=>{list.querySelector('#diktfb').textContent=U('音频播放失败，请检查网络。','Audio playback failed. Please check your connection.','Ljudet kunde inte spelas. Kontrollera uppkopplingen.')})}};
    au.src='https://pub-467c0daeed65426a8adfed85daf656e9.r2.dev/audio/dictation/'+x.id+'.mp3';
    au.playbackRate=rate;au.currentTime=0;
    au.play().catch(()=>{list.querySelector('#diktfb').textContent=U('音频播放失败，请再点一次。','Audio playback failed. Please tap again.','Ljudet kunde inte spelas. Tryck igen.')});
  };
  list.querySelector('#diktplay').onclick=()=>playDikt(1);
  list.querySelector('#diktslow').onclick=()=>playDikt(0.75);
  let hintOn=false,ansOn=false,_nvDiktChecked=false;
  const hintBtn=list.querySelector('#dikthintbtn');
  if(hintBtn)hintBtn.onclick=e=>{hintOn=!hintOn;
    list.querySelector('#dikthint').style.display=hintOn?'':'none';
    e.target.textContent=hintOn?U('隐藏提示','Hide hint','Dölj ledtråd'):U('提示','Hint','Ledtråd');e.target.setAttribute('aria-pressed',hintOn)};
  list.querySelector('#diktshow').onclick=e=>{ansOn=!ansOn;
    e.target.textContent=ansOn?U('隐藏答案','Hide answer','Dölj svar'):U('看答案','Show answer','Visa svar');e.target.setAttribute('aria-pressed',ansOn);
    list.querySelector('#diktfb').innerHTML=ansOn?'<p><b>'+wrapW(esc(x.text_sv))+'</b></p>':''};
  list.querySelector('#diktcheck').onclick=()=>{
    const clean=t=>t.toLowerCase().replace(/[.,!?;:\"]/g,'').trim().split(/\s+/).filter(Boolean);
    const target=clean(x.text_sv),got=clean(list.querySelector('#diktin').value);
    const m=target.length,n=got.length,dp=Array.from({length:m+1},()=>new Array(n+1).fill(0));
    for(let i=m-1;i>=0;i--)for(let j=n-1;j>=0;j--)
      dp[i][j]=target[i]===got[j]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);
    let i=0,j=0,ok=0;const parts=[];
    while(i<m&&j<n){
      if(target[i]===got[j]){parts.push(`<span class="dok">${esc(target[i])}</span>`);ok++;i++;j++}
      else if(dp[i+1][j]>=dp[i][j+1]){parts.push(`<span class="dbad">${esc(target[i])}</span>`);i++}
      else{parts.push(`<span class="dbad" style="text-decoration:line-through">${esc(got[j])}</span>`);j++}
    }
    while(i<m){parts.push(`<span class="dbad">${esc(target[i])}</span>`);i++}
    while(j<n){parts.push(`<span class="dbad" style="text-decoration:line-through">${esc(got[j])}</span>`);j++}
    const pctv=m?Math.round(ok/m*100):0;
    const prev=store.get('rwbest:'+x.id,0);if(pctv>prev)store.set('rwbest:'+x.id,pctv);rwMarkDone(x.id);if(!_nvDiktChecked){_nvDiktChecked=true;if(typeof nvStats!=='undefined'){nvStats.complete('dict:'+sfiLevel);if(m-ok>0)nvStats.error('dict:'+sfiLevel,m-ok)}}
    const fb=pctv===100?U('全对！','Perfect!','Allt rätt!'):pctv>=80?U('很好，接近了。','Very good, almost there.','Mycket bra, nästan där.'):pctv>=50?U('不错，再听一遍改改红色的词。','Good effort. Listen again and fix the red words.','Bra försök. Lyssna igen och rätta de röda orden.'):U('再听几遍，慢慢来。','Listen a few more times, take it slowly.','Lyssna några gånger till, ta det lugnt.');
    list.querySelector('#diktfb').innerHTML=`<p>${parts.join(' ')}</p><p>${U('正确','Correct','Rätt')} ${ok}/${m} ${U('词','words','ord')} · ${pctv}% · ${U('最佳','Best','Bästa')} ${Math.max(prev,pctv)}%</p><p>${fb}</p>`;
  };
}

/* Vocab dialog: ✕ button, click-outside and Esc all close it. */
function closeVocab(){const p=document.getElementById('vocabpop');if(p)p.remove()}
function vocabCloseBtn(){return `<button class="vocabx" aria-label="${L3('关闭','Close','Stäng','إغلاق')}" onclick="document.getElementById('vocabpop').remove()">✕</button>`}
document.addEventListener('click',e=>{
  const p=document.getElementById('vocabpop');if(!p)return;
  if(!document.contains(e.target))return; // internal action re-rendered the dialog
  if(p.contains(e.target))return;
  if(e.target.closest&&e.target.closest('#sub .w,.rwbox .w,#vocabbtn'))return;
  p.remove();
});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeVocab()});
/* vocab: click Swedish word -> auto meaning (local dict -> MyMemory free API, cached) -> confirm -> save */
/* wrapW input is esc()'d HTML: leave tags (<br>) and entities (&quot; &amp; &lt; &gt;) untouched — wrapping the word inside an entity breaks it, so it renders literally in subtitles. */
function wrapW(h){return h.split(/(<[^>]+>|&(?:#\d+|#x[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);)/g).map(part=>/^(?:<[^>]+>|&(?:#\d+|#x[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);)$/.test(part)?part:part.replace(/[A-Za-zÅÄÖåäöÉé]{3,}/g,m=>`<span class="w" data-w="${m}">${m}</span>`)).join('')}
/* Dictionary: assets/dict.js generated by tools/build_dict.py
   {sv:[zh,en,ar,lemma,src]} from terminology + SFI glossaries + tag labels
   + subtitle alignment mining (src='mine' = approximate, marked in UI).
   Lookup: exact -> reverse-morphology lemma candidates -> compound head.
   Fallback: Google Translate gtx (dt=t+dt=bd) -> dict-chrome-ex -> MyMemory,
   each with timeout and r.ok check (429 returns HTML, which used to break
   r.json() silently); plus an open-in-Google-Translate link as escape hatch. */
let dictLoading=null;
function loadDict(){if(window.TOLK_DICT)return Promise.resolve(true);if(dictLoading)return dictLoading;
 dictLoading=(async()=>{for(const src of ['assets/dict.js?v=20261227-dict3','../assets/dict.js?v=20261227-dict3']){
   const ok=await new Promise(r=>{const sc=document.createElement('script');sc.src=src;
     sc.onload=()=>r(!!window.TOLK_DICT);sc.onerror=()=>r(false);document.head.appendChild(sc)});
   if(ok)return true}
  dictLoading=null;return false})();
 return dictLoading}
const VOCAB_IRR={är:'vara',var:'vara',varit:'vara',har:'ha',hade:'ha',haft:'ha',går:'gå',gick:'gå',gått:'gå',
 gör:'göra',gjorde:'göra',gjort:'göra',ser:'se',såg:'se',sett:'se',får:'få',fick:'få',fått:'få',
 kan:'kunna',kunde:'kunna',kunnat:'kunna',vill:'vilja',ville:'vilja',velat:'vilja',kommer:'komma',kom:'komma',
 kommit:'komma',blir:'bli',blev:'bli',blivit:'bli',tar:'ta',tog:'ta',tagit:'ta',ger:'ge',gav:'ge',gett:'ge',
 säger:'säga',sade:'säga',sagt:'säga',vet:'veta',visste:'veta',män:'man',männen:'man',böcker:'bok',boken:'bok',
 fötter:'fot',städer:'stad',länder:'land',händer:'hand',tänder:'tand',nätter:'natt',döttrar:'dotter',
 söner:'son',bröder:'bror',fäder:'far',mödrar:'mor',bättre:'bra',bäst:'bra',bästa:'bra',mer:'mycket',
 mest:'mycket',större:'stor',störst:'stor',stora:'stor',mindre:'liten',minst:'liten',lilla:'liten',
 små:'liten',unga:'ung',gamla:'gammal',nya:'ny',andra:'annan',första:'först',röda:'röd',gula:'gul',
 vita:'vit',svarta:'svart'};
function lemmaCandidates(w){const out=[],seen=new Set();const add=c=>{if(c&&c!==w&&c.length>=2&&!seen.has(c)){seen.add(c);out.push(c)}};
 if(VOCAB_IRR[w])add(VOCAB_IRR[w]);
 const rules=[['arna',b=>[b+'e',b+'a',b]],['erna',b=>[b+'e',b,b+'a']],['orna',b=>[b+'a',b+'o']],
  ['ande',b=>[b+'a',w]],['ende',b=>[b,b+'a']],['aren',b=>[b+'e',b]],['heten',b=>[b+'het']],
  ['heter',b=>[b+'het']],['ade',b=>[b+'a']],['dde',b=>[b]],['de',b=>[b+'a']],['te',b=>[b+'a']],
  ['it',b=>[b+'a']],['at',b=>[b+'a']],['ar',b=>[b+'a',b]],['er',b=>[b+'a',b,b+'e']],
  ['or',b=>[b+'a']],['en',b=>[b,b+'e',b+'a']],['et',b=>[b,b+'e',b.slice(0,-1)+'e'+b.slice(-1)]],
  ['na',b=>[b,b+'a']],['ast',b=>[b]],['n',b=>[b]],['t',b=>[b,b+'a']],['s',b=>[b+'as',b,b+'a']]];
 for(const[suf,fn]of rules)if(w.endsWith(suf)&&w.length-suf.length>=2)fn(w.slice(0,-suf.length)).forEach(add);
 if(w.endsWith('a')&&/(sk|ig|lig|bar|sam|et)$/.test(w.slice(0,-1)))add(w.slice(0,-1));
 return out}
function dictLookup(w){const d=window.TOLK_DICT||{};w=w.toLowerCase();
 if(d[w])return{key:w,entry:d[w],lemma:d[w][3]||w,via:'exact'};
 for(const c of lemmaCandidates(w))if(d[c])return{key:c,entry:d[c],lemma:d[c][3]||c,via:'lemma'};
 if(w.length>=7)for(let i=3;i<w.length-3;i++){const head=w.slice(i);
   if(d[head]&&!head.includes(' '))return{key:head,entry:d[head],lemma:d[head][3]||head,via:'compound',prefix:w.slice(0,i)};
   for(const c of lemmaCandidates(head))if(d[c])return{key:c,entry:d[c],lemma:d[c][3]||c,via:'compound',prefix:w.slice(0,i)}}
 return null}
let formsIndex=null;
function attestedForms(lemma){const d=window.TOLK_DICT||{};
 if(!formsIndex){formsIndex={};for(const k in d){const l=d[k][3];if(l)(formsIndex[l]=formsIndex[l]||[]).push(k)}}
 return formsIndex[lemma]||[]}
const FORMS_IRR={vara:['är','var','varit'],ha:['har','hade','haft'],gå:['går','gick','gått'],
 göra:['gör','gjorde','gjort'],se:['ser','såg','sett'],få:['får','fick','fått'],kunna:['kan','kunde','kunnat'],
 vilja:['vill','ville','velat'],komma:['kommer','kom','kommit'],bli:['blir','blev','blivit'],ta:['tar','tog','tagit'],
 ge:['ger','gav','gett'],säga:['säger','sade','sagt'],veta:['vet','visste'],man:['mannen','män','männen'],
 bok:['boken','böcker','böckerna'],barn:['barnet','barn','barnen'],hand:['handen','händer','händerna'],
 stad:['staden','städer','städerna'],land:['landet','länder','länderna'],bra:['bättre','bäst'],
 liten:['lilla','små','mindre','minst'],stor:['stort','stora','större','störst'],ny:['nytt','nya'],
 gammal:['gammalt','gamla','äldre','äldst'],mycket:['mer','mest'],ung:['ungt','unga','yngre','yngst']};
function vocabForms(lemma,entry){if(!lemma||lemma.includes(' '))return'';
 const att=attestedForms(lemma);const out=[lemma];
 const push=f=>{if(f&&!out.includes(f))out.push(f)};
 (FORMS_IRR[lemma]||[]).forEach(push);att.forEach(push);
 const en=(entry&&entry[1])||'';const pos=(entry&&entry[5])||'';
 const stem=lemma.endsWith('a')?lemma.slice(0,-1):lemma;
 const hasPres=att.some(f=>f===stem+'ar'||f===stem+'er'||f===lemma+'r');
 const hasPast=att.some(f=>/(ade|dde|de|te)$/.test(f));
 const hasSup=att.some(f=>/(at|it|tt)$/.test(f)||f===stem+'t');
 if(!FORMS_IRR[lemma]&&(pos==='v'||en.startsWith('to '))){
   const group1=/(era|iera)$/.test(lemma)||att.includes(stem+'ar')||
     (!hasPres&&/(ta|da|ra|la|na|ma|ga)$/.test(lemma)&&!/(söka|försöka|röka|tycka|tänka|stänga|känna|använda|bestämma|glömma|börja)$/.test(lemma));
   if(group1){if(!hasPres)push(stem+'ar');if(!hasPast)push(stem+'ade');if(!hasSup)push(stem+'at')}
   else if(lemma.endsWith('a')){if(!hasPres)push(stem+'er');
     if(!hasPast)push(stem+(/[kpstx]$/.test(stem)?'te':'de'));if(!hasSup)push(stem+'t')}
   else{if(!hasPres)push(lemma+'r');if(!hasPast)push(lemma+'dde');if(!hasSup)push(lemma+'tt')}}
 else if(!FORMS_IRR[lemma]&&/(ing|else)$/.test(lemma)){push(lemma+'en');push(lemma+'ar');push(lemma+'arna')}
 else if(!FORMS_IRR[lemma]&&/(het|tion|sion|tet)$/.test(lemma)){push(lemma+'en');push(lemma+'er');push(lemma+'erna')}
 else if(!FORMS_IRR[lemma]&&pos==='n'&&lemma.endsWith('a')){
   push(lemma+'n');push(stem+'or');push(stem+'orna')}
 else if(!FORMS_IRR[lemma]&&/(ig|lig|isk|bar|sam|sk)$/.test(lemma)){push(lemma+'t');push(lemma+'a')}
 return out.slice(0,7).join(' · ')}
window.__vocabForms=(lemma,entry)=>vocabForms(lemma,entry);
async function fetchJSON(url,ms){const ctl=new AbortController();const t=setTimeout(()=>ctl.abort(),ms||6000);
 try{const r=await fetch(url,{signal:ctl.signal});if(!r.ok)throw new Error(r.status);return await r.json()}
 finally{clearTimeout(t)}}
async function googleMeaning(w,tl){
 for(const client of['gtx','dict-chrome-ex']){
  try{const j=await fetchJSON('https://translate.googleapis.com/translate_a/single?client='+client+
      '&sl=sv&tl='+tl+'&dt=t&dt=bd&q='+encodeURIComponent(w));
   const t=((j[0]||[]).map(x=>x[0]).join('')||'').trim();
   if(t&&t.toLowerCase()!==w.toLowerCase())return t;
   const alt=j[1]&&j[1][0]&&j[1][0][1]&&j[1][0][1][0]; /* dictionary alternatives */
   if(alt&&alt.toLowerCase()!==w.toLowerCase())return alt;
  }catch(e){/* 429/offline: try next client, then MyMemory */}}
 try{const j=await fetchJSON('https://api.mymemory.translated.net/get?q='+encodeURIComponent(w)+
    '&langpair=sv|'+tl);
  const t=((j.responseData&&j.responseData.translatedText)||'').trim();
  if(t&&t.toLowerCase()!==w.toLowerCase()&&!/INVALID|QUERY LENGTH|NO QUERY/i.test(t))return t;
 }catch(e){}
 return ''}
async function autoMeaning(w){
 const en=LANG==='en';const ar=LANG==='ar';
 const li=ar?2:en?1:0;const tl=ar?'ar':en?'en':'zh-CN';
 const local=dictLookup(w);
 const lemma=local?local.lemma:w.toLowerCase();
 const forms=vocabForms(lemma,(window.TOLK_DICT||{})[lemma]||(local&&local.entry));
 /* Swedish UI: no translation gloss at all (Xi 2026-12-30), lemma/forms only */
 if(CFG.kind==='sfi'&&LANG==='sv')return{mean:'',lemma,forms,src:'sv',prefix:''};
 if(local&&local.entry[li])return{mean:local.entry[li],lemma,forms,src:local.via==='compound'?'compound':(local.entry[4]||'term'),prefix:local.prefix||''};
 const cache=JSON.parse(localStorage.getItem('vocabCache')||'{}');
 const key=w.toLowerCase()+(ar?'|ar':en?'|en':'|zh');
 if(cache[key])return{mean:cache[key],lemma,forms,src:'google',prefix:''};
 const t=await googleMeaning(w,tl);
 if(t){cache[key]=t;try{localStorage.setItem('vocabCache',JSON.stringify(cache))}catch(e){}
  return{mean:t,lemma,forms,src:'google',prefix:''}}
 if(local){const fb=en?local.entry[1]:ar?(local.entry[2]||local.entry[1]||local.entry[0]):(local.entry[0]||local.entry[1]);
  if(fb)return{mean:fb,lemma,forms,src:local.entry[4]||'term',prefix:''}}
 return{mean:'',lemma,forms,src:'',prefix:''}}
document.addEventListener('click',async e=>{
 const el=e.target.closest&&e.target.closest('#sub .w,.rwbox .w');if(!el)return;e.preventDefault();
 const w=el.dataset.w;
 let pop=document.getElementById('vocabpop');if(pop)pop.remove();
 pop=document.createElement('div');pop.id='vocabpop';
 const en=LANG==='en';const ar=LANG==='ar';
 const tl=ar?'ar':en?'en':'zh-CN';
 const glink='https://translate.google.com/?sl=sv&tl='+tl+'&text='+encodeURIComponent(w)+'&op=translate';
 pop.innerHTML=vocabCloseBtn()+`<b style="font-size:19px">${esc(w)}</b><span id="vlemma" style="color:#14532d;margin-left:8px"></span><div id="vforms" style="color:#555;font-size:13px;margin-top:2px"></div><div id="vmean" style="color:#666;margin-top:4px">${L3('查询中…','Looking up…','Söker…','جارٍ البحث…')}</div><input id="vinput" placeholder="${L3('意思（自动填写，可修改）','Meaning (auto-filled, editable)','Betydelse (skriv själv)','المعنى (يُملأ تلقائيًا، قابل للتعديل)')}"><button class="add" id="vadd">${L3('加入生词本','Add to word list','Lägg till i ordlistan','أضف إلى قائمة الكلمات')}</button><button id="vclose">${L3('关闭','Close','Stäng','إغلاق')}</button>${CFG.kind==='sfi'&&LANG==='sv'?'':` <a href="${glink}" target="_blank" rel="noopener" style="font-size:13px">${L3('Google 翻译 ↗','Google Translate ↗','Google Översätt ↗','ترجمة Google ↗')}</a>`}`;
 document.body.appendChild(pop);
 pop.querySelector('#vclose').onclick=()=>pop.remove();
 await loadDict();const res=await autoMeaning(w);
 if(!document.body.contains(pop))return;
 const inp=pop.querySelector('#vinput');
 const srcNote={term:L3('术语表释义，确认后加入：','Terminology gloss, confirm to add:','Ordlista, bekräfta för att lägga till:','من المصطلحات، أكّد للإضافة:'),
  gloss:L3('教材词汇表释义，确认后加入：','Textbook glossary, confirm to add:','Ordlista, bekräfta för att lägga till:','من الكتاب، أكّد للإضافة:'),
  tag:L3('主题词表释义，确认后加入：','Topic glossary, confirm to add:','Ordlista, bekräfta för att lägga till:','من قائمة المواضيع، أكّد للإضافة:'),
  mine:L3('字幕对齐推测释义（可能不准），请确认后加入：','Guessed from subtitle alignment (may be off), please confirm:','Gissad betydelse, bekräfta:','مخمّن من الترجمة النصية، يرجى التأكد:'),
  compound:L3(`复合词 ${res.prefix}+${res.lemma}，释义为后半部分，请确认：`,`Compound ${res.prefix}+${res.lemma}; gloss is for the head, please confirm:`,`Sammansatt ord ${res.prefix}+${res.lemma}`,`كلمة مركبة ${res.prefix}+${res.lemma}`),
  google:L3('Google 翻译，确认后加入：','Google Translate, confirm to add:','Google Översätt, bekräfta:','ترجمة Google، أكّد للإضافة:')}[res.src];
 if(res.lemma&&res.lemma!==w.toLowerCase())
   pop.querySelector('#vlemma').textContent=L3('原型 ','Lemma ','Grundform ','الأصل ')+res.lemma;
 if(res.forms)pop.querySelector('#vforms').textContent=L3('变形：','Forms: ','Former: ','الصيغ: ')+res.forms;
 if(inp){inp.value=res.mean;
  pop.querySelector('#vmean').textContent=res.src==='sv'?'Skriv betydelsen själv, eller lämna tomt och lägg till ordet ändå.'
   :res.mean?(srcNote||L3('自动释义，确认后加入：','Auto meaning, confirm to add:','Betydelse, bekräfta:','معنى تلقائي، أكّد للإضافة:'))
   :L3('未查到，请手动填写，或点 Google 翻译 ↗','Not found — type it in, or open Google Translate ↗','Hittades inte — skriv själv.','غير موجود، اكتبه يدويًا أو افتح Google ↗')}
 pop.querySelector('#vadd').onclick=()=>{const v=JSON.parse(localStorage.getItem('vocab')||'[]');
  const saveW=res.lemma||w;
  if(!v.find(x=>x.w.toLowerCase()===saveW.toLowerCase()))
   v.push({w:saveW,f:saveW!==w?w:'',forms:res.forms||'',m:inp.value.trim(),t:Date.now(),stage:0,due:Date.now()});
  localStorage.setItem('vocab',JSON.stringify(v));
  pop.innerHTML=vocabCloseBtn()+`<b>${esc(saveW)}</b> ${L3('已加入生词本 ✓','Saved ✓','Sparat ✓','تم الحفظ ✓')} <button onclick="document.getElementById('vocabpop').remove()">${L3('关闭','Close','Stäng','إغلاق')}</button>`;updVocabBtn()};
});
function vocabEntryForms(x){return x.forms||(window.TOLK_DICT?vocabForms(x.w,(window.TOLK_DICT||{})[String(x.w).toLowerCase()]):'')}
let vocabDictTried=false;
function ensureVocabDict(rerender){if(window.TOLK_DICT||vocabDictTried)return;vocabDictTried=true;
 loadDict().then(ok=>{if(ok)rerender()})}
function updVocabBtn(){let b=document.getElementById('vocabbtn');const v=vocabAll(),due=vocabDue(v).length;
 if(!b){b=document.createElement('button');b.id='vocabbtn';document.body.appendChild(b);
  b.onclick=()=>{if(CFG.kind==='sfi'){skill='vocab';rwView=null;rwItem=null;syncSkillBar();render();window.scrollTo({top:0});return}const v=JSON.parse(localStorage.getItem('vocab')||'[]');
   let pop=document.getElementById('vocabpop');if(pop)pop.remove();pop=document.createElement('div');pop.id='vocabpop';
   pop.innerHTML=vocabCloseBtn()+'<b>生词本 ('+v.length+')</b><div style="max-height:40vh;overflow:auto;margin:8px 0">'+(v.map(x=>`<div>${esc(x.w)} — ${esc(x.m)}</div>`).join('')||'点字幕里的瑞典语词添加')+'</div><button onclick="document.getElementById(\'vocabpop\').remove()">关闭</button>';
   document.body.appendChild(pop)}}
 b.innerHTML=`生词本 <span class="vocabdue${due?'':' vocabdue0'}">${due}</span>/${v.length}`;
 b.setAttribute('aria-label',`生词本：${due} 待复习，共 ${v.length} 个`);b.title=b.getAttribute('aria-label')}
updVocabBtn();

init();

// Android shell download modal
(function(){const b=$('#apkbtn'),m=$('#apkmodal');if(!b||!m)return;if(!/android/i.test(navigator.userAgent)){b.style.display='none';return}
 b.innerHTML='<svg class="androidicon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.2 3.8 8.7 6.6M17.8 3.8 15.3 6.6" stroke="#1f9d55" stroke-width="1.8" stroke-linecap="round" fill="none"/><path d="M4.5 18.5v-5.2A7.5 7.5 0 0 1 12 5.8a7.5 7.5 0 0 1 7.5 7.5v5.2Z" fill="#2fbf71"/><circle cx="8.8" cy="12.2" r="1.15" fill="#fff"/><circle cx="15.2" cy="12.2" r="1.15" fill="#fff"/></svg>'+L3('安卓APP下载','Android app','Android-app','تطبيق أندرويد');
 $('#apktitle').textContent=T('安卓APP下载','Download the Android app','تنزيل تطبيق أندرويد');
 $('#apkbody').textContent=T('只适用于安卓手机。由于未上架谷歌商店，安装时可能提示风险，这是系统对商店外应用的统一提醒。可以安全安装：它只是打开本网站的外壳，不读通讯录、照片、位置，不发短信不打电话。网站更新后APP自动是新版，不用重装。','For Android phones only. Because it is not on Google Play, your phone may show a risk warning when you install it — that is the standard warning for apps from outside the store. It is safe to install: it is only a shell that opens this website. It does not read your contacts, photos or location, and it does not send texts or make calls. When the website updates, the app is automatically up to date — no need to reinstall.','للهواتف التي تعمل بنظام أندرويد فقط. لأنه غير منشور على متجر Google Play، قد يظهر تحذير عند التثبيت — وهذا تحذير عام للتطبيقات من خارج المتجر. التثبيت آمن: إنه مجرد غلاف يفتح هذا الموقع. لا يقرأ جهات الاتصال أو الصور أو الموقع، ولا يرسل رسائل ولا يجري مكالمات. عند تحديث الموقع يصبح التطبيق محدثًا تلقائيًا دون إعادة تثبيت.');
 $('#apkdl').textContent=T('下载安装包（16.5 KB）','Download APK (16.5 KB)','تنزيل ملف التثبيت (16.5 KB)');
 const close=()=>m.classList.remove('open');
 b.onclick=()=>m.classList.add('open');
 $('#apkclose').onclick=close;
 m.onclick=e=>{if(e.target===m)close()};
 document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
})();

// PWA install (add to home screen)
(function(){
 if('serviceWorker' in navigator){navigator.serviceWorker.register('sw.js').catch(()=>{})}
 const b=$('#pwabtn'),m=$('#pwamodal');if(!b||!m)return;
 if(matchMedia('(display-mode: standalone)').matches||navigator.standalone){b.style.display='none';return}
 b.textContent=L3('＋ 添加到主屏','＋ Add to home screen','＋ Lägg till på hemskärmen','＋ إضافة إلى الشاشة الرئيسية');
 $('#pwatitle').textContent=T('添加到主屏','Add to home screen','إضافة إلى الشاشة الرئيسية');
 const ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
 $('#pwabody').textContent=ios
  ?T('在 Safari 里点底部的分享按钮（方框加向上箭头），再选「添加到主屏幕」，桌面上就会出现图标，点开像APP一样用，还能在锁屏和下拉菜单里控制播放。','In Safari, tap the Share button at the bottom (square with an up arrow), then choose “Add to Home Screen”. An icon will appear on your home screen; it opens like an app, with lock-screen playback controls.','في Safari اضغط زر المشاركة في الأسفل (مربع مع سهم لأعلى)، ثم اختر «إضافة إلى الشاشة الرئيسية». ستظهر أيقونة على الشاشة الرئيسية، وتعمل مثل تطبيق مع عناصر تحكم في التشغيل على شاشة القفل.')
  :T('点浏览器右上角菜单（⋮），选「安装应用」或「添加到主屏幕」，桌面上就会出现图标，点开像APP一样用，还能在锁屏和下拉菜单里控制播放。没有风险提示，不用重装，网站更新后自动是新版。','Tap the browser menu (⋮) at the top right and choose “Install app” or “Add to Home screen”. An icon will appear on your home screen; it opens like an app, with lock-screen playback controls. No risk warning, no reinstalling — it stays up to date automatically.','اضغط قائمة المتصفح (⋮) في الأعلى واختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية». ستظهر أيقونة على الشاشة الرئيسية، وتعمل مثل تطبيق مع عناصر تحكم في التشغيل على شاشة القفل. بدون تحذير وبدون إعادة تثبيت — ويبقى محدثًا تلقائيًا.');
 let deferred=null;
 addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e});
 addEventListener('appinstalled',()=>{b.style.display='none';deferred=null});
 const close=()=>m.classList.remove('open');
 b.onclick=async()=>{if(deferred){deferred.prompt();const r=await deferred.userChoice;if(r.outcome==='accepted')b.style.display='none';deferred=null}else m.classList.add('open')};
 $('#pwaclose').onclick=close;
 m.onclick=e=>{if(e.target===m)close()};
 document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
})();
// SFI English/Swedish UI: translate UI text nodes (content stays Swedish)
(function(){if(CFG.kind!=='sfi'||LANG==='zh')return;
document.documentElement.lang=LANG==='sv'?'sv':'en';document.body.classList.add('lang-'+LANG);
const EN={'瑞典语练习':'Swedish Practice','先选级别 C / D / SVA grund 2，再选听说读写':'Choose level C / D / SVA grund 2, then listening, speaking, reading or writing','添加到主屏':'Add to home screen','安卓APP下载':'Android app','关闭':'Close','下载安装包':'Download app','搜索主题/模式，如 超市、看病、跟读、听写':'Search topic/mode','清除搜索':'Clear search','✕ 清除':'✕ Clear','全部':'All','未练':'Not done','已练':'Done','跨类别':'Cross-category','类别':'Category','继续练习':'Continue','返回分类':'Back','返回列表':'Back to list','加载中…':'Loading…','练习材料为原创模拟内容，仅供学习；SVA grund 按 GRNSVA2 大纲对齐、非官方考试。':'Original practice material for learning only; SVA grund follows the GRNSVA2 syllabus, not an official exam.','字幕':'Subtitles','双语':'Both','原文':'Original','关':'Off','播放速度':'Playback speed','速度':'Speed','上一句':'Previous','下一句':'Next','播放':'Play','暂停':'Pause','跳过等待':'Skip wait','自动跳过等待':'Auto-skip wait','等待':'Wait','逐句模式':'Sentence mode','重播原文':'Replay original','播参考':'Play reference','重播参考':'Replay reference','标记完成':'Mark done','已完成':'Done','下一集':'Next episode','上一集':'Prev episode','设置':'Settings','收起设置':'Collapse settings','播完自动标记完成':'Mark done when finished','每集播完后':'When each episode ends','不自动跳转':'Do not advance','自动跳转下一集未完成':'Go to next unfinished','自动跳转下一集':'Go to next episode','切到后台时自动暂停（回来自动继续）':'Pause in background (resume on return)','后台和锁屏时继续播放':'Keep playing in background','切到后台时':'When switching away','听力理解':'Listening comprehension','听写输入':'Dictation','听力':'Listening','口语':'Speaking','阅读':'Reading','写作':'Writing','生词本':'Word list','情景问答':'Dialogue Q&A','跟读':'Shadowing','复述':'Retelling','听写集':'Dictation set','听写':'Dictation','开始练':'Start','继续练':'Continue','已练完':'Finished','再练':'Again','集':'episodes','篇':'texts','题':'questions','句':'sentences','共':'Total','总进度':'Progress','筛选结果':'Results','本范围已练':'done here','总已练':'total done','加载更多（已显示':'Load more (showing','先选级别（SFI C / D / SVA grund delkurs 2），再用上方页签选听力、口语、阅读、写作。当前级别：':'Choose level first, then a skill tab. Current level: ','，所有练习都只显示这一级。SVA grund delkurs 2 是 SFI D 之后、SVA 1 之前的 Komvux 级别。':'. All exercises show this level only. SVA grund delkurs 2 is the Komvux level after SFI D, before SVA 1.','整段听录音，再答题（考试型 Höra）':'Listen to the whole recording, then answer (exam-style Höra)','听句子，把听到的打出来':'Listen and type what you hear','听问题，自己回答，再听参考说法':'Hear a question, answer, then hear a model','听一句，跟读一句，练发音语调':'Listen and repeat each sentence','听一段，用自己的话复述':'Listen and retell in your own words','每篇':'per text','最佳':'Best','分':'pts','考试模式':'Exam mode','退出考试模式':'Exit exam mode','交卷判分':'Submit & grade','确认交卷（有未答题）':'Submit anyway (unanswered)','得分':'Score','原文稿':'Transcript','原文依据':'Evidence','可接受答案':'Accepted answers','我答对了（自评改判）':'I was right (self-mark)','对':'Correct','不对':'Wrong','先看题目，再听音频，然后答题。练习模式可不限遍重听；交卷后显示原文稿和生词。原创练习，非官方考试题。':'Read the questions, listen, then answer. Practice mode: unlimited plays. Transcript and words appear after grading. Original practice, not an official exam.','限听 2 遍，不能拖进度，隐藏中文题意':'max 2 plays, no seeking','已听':'Played','遍':'times','再听一遍':'Play again','继续播放':'Resume','用瑞典语短语回答':'Answer in Swedish','看范文对照':'Show model answer','自查清单':'Self-check list','手动添加':'Add manually','瑞典语词':'Swedish word','意思':'Meaning','添加':'Add','全部生词':'All words','待复习':'due','闪卡复习':'Flashcards','点卡片看释义':'Tap card for meaning','忘记了':'Forgot','记住了':'Remembered','保存':'Save','删除':'Delete','加入生词本':'Add to word list','已加入生词本':'Saved','查询中…':'Looking up…','点加入/取消生词本':'Add/remove word','听音频，把句子打出来':'Listen and type the sentence','打句子':'type sentences','听句子写下来，等待更长':'longer waits','原创练习，按 GRNSVA2 大纲对齐，非官方考试（SVA grund 无 nationella prov）。':'Original practice aligned with GRNSVA2, not an official exam.','约':'about','分钟':'min','词':'words','目标':'target','还差':'need','范文锁定：写满':'Model locked: write','词解锁':'words to unlock','非正式信':'Informal letter','正式信':'Formal letter','读者来信':'Letter to editor','议论文':'Argumentative','说明文':'Expository','摘要':'Summary','回原位':'Back','请说 / 请写':'Speak / write','还剩':'left','秒':'s','参考说法':'Model','参考':'Reference','加载字幕…':'Loading subtitles…','目录加载失败，请刷新。':'Failed to load catalogue. Please refresh.','阅读/写作数据加载失败，请刷新。':'Failed to load data. Please refresh.','即将推出':'Coming soon','听力口语':'Listening & speaking'};
const SV={'瑞典语练习':'Svenska övning','先选级别 C / D / SVA grund 2，再选听说读写':'Välj nivå C / D / SVA grund 2, sedan hör, tala, läs eller skriv','添加到主屏':'Lägg till på hemskärmen','安卓APP下载':'Android-app','关闭':'Stäng','下载安装包':'Ladda ner appen','搜索主题/模式，如 超市、看病、跟读、听写':'Sök ämne/läge','清除搜索':'Rensa sök','✕ 清除':'✕ Rensa','全部':'Alla','未练':'Inte gjorda','已练':'Gjorda','跨类别':'Alla kategorier','类别':'Kategori','继续练习':'Fortsätt','返回分类':'Tillbaka','返回列表':'Tillbaka till listan','加载中…':'Laddar…','练习材料为原创模拟内容，仅供学习；SVA grund 按 GRNSVA2 大纲对齐、非官方考试。':'Originalmaterial för övning; SVA grund följer GRNSVA2, inte ett officiellt prov.','字幕':'Text','双语':'Båda','原文':'Original','关':'Av','播放速度':'Uppspelningshastighet','速度':'Hastighet','上一句':'Föregående','下一句':'Nästa','播放':'Spela','暂停':'Paus','跳过等待':'Hoppa över väntan','自动跳过等待':'Hoppa automatiskt','等待':'Väntan','逐句模式':'Mening för mening','重播原文':'Spela originalet igen','播参考':'Spela förslaget','重播参考':'Spela förslaget igen','标记完成':'Markera klar','已完成':'Klar','下一集':'Nästa avsnitt','上一集':'Föregående avsnitt','设置':'Inställningar','收起设置':'Dölj inställningar','播完自动标记完成':'Markera klar när den slutar','每集播完后':'Efter varje avsnitt','不自动跳转':'Gå inte vidare automatiskt','自动跳转下一集未完成':'Gå till nästa ogjorda','自动跳转下一集':'Gå till nästa avsnitt','切到后台时自动暂停（回来自动继续）':'Pausa i bakgrunden (fortsätt när du kommer tillbaka)','后台和锁屏时继续播放':'Fortsätt spela i bakgrunden','切到后台时':'När du byter app','听力理解':'Hörförståelse','听写输入':'Diktamen','听力':'Höra','口语':'Tala','阅读':'Läsa','写作':'Skriva','生词本':'Ordlista','情景问答':'Dialogfrågor','跟读':'Eftersägning','复述':'Återberätta','听写集':'Diktamensavsnitt','听写':'Diktamen','开始练':'Börja','继续练':'Fortsätt','已练完':'Klart','再练':'Igen','集':'avsnitt','篇':'texter','题':'frågor','句':'meningar','共':'Totalt','总进度':'Framsteg','筛选结果':'Resultat','本范围已练':'gjorda här','总已练':'totalt gjorda','加载更多（已显示':'Visa fler (visar','整段听录音，再答题（考试型 Höra）':'Lyssna på hela inspelningen och svara (Höra)','听句子，把听到的打出来':'Lyssna och skriv det du hör','听问题，自己回答，再听参考说法':'Hör frågan, svara, hör ett förslag','听一句，跟读一句，练发音语调':'Lyssna och säg efter varje mening','听一段，用自己的话复述':'Lyssna och återberätta med egna ord','每篇':'per text','最佳':'Bäst','分':'p','考试模式':'Provläge','退出考试模式':'Avsluta provläge','交卷判分':'Lämna in och rätta','确认交卷（有未答题）':'Lämna in ändå','得分':'Poäng','原文稿':'Utskrift','原文依据':'Belägg','可接受答案':'Godkända svar','我答对了（自评改判）':'Jag hade rätt','对':'Rätt','不对':'Fel','限听 2 遍，不能拖进度，隐藏中文题意':'max 2 gånger, ingen spolning','已听':'Lyssnat','遍':'gånger','再听一遍':'Lyssna igen','继续播放':'Fortsätt spela','用瑞典语短语回答':'Svara på svenska','看范文对照':'Visa exempelsvar','自查清单':'Checklista','手动添加':'Lägg till manuellt','瑞典语词':'Svenskt ord','意思':'Betydelse','添加':'Lägg till','全部生词':'Alla ord','待复习':'att repetera','闪卡复习':'Flashcards','点卡片看释义':'Tryck för betydelse','忘记了':'Glömde','记住了':'Kom ihåg','保存':'Spara','删除':'Ta bort','加入生词本':'Lägg till i ordlistan','已加入生词本':'Sparat','查询中…':'Söker…','点加入/取消生词本':'Lägg till/ta bort ord','听音频，把句子打出来':'Lyssna och skriv meningen','打句子':'skriv meningar','听句子写下来，等待更长':'längre väntan','约':'ca','分钟':'min','词':'ord','目标':'mål','还差':'behöver','非正式信':'Informellt brev','正式信':'Formellt brev','读者来信':'Insändare','议论文':'Argumenterande','说明文':'Utredande','摘要':'Sammanfattning','回原位':'Tillbaka','请说 / 请写':'Tala / skriv','还剩':'kvar','秒':'s','参考说法':'Förslag','参考':'Förslag','加载字幕…':'Laddar text…','即将推出':'Kommer snart'};

Object.assign(EN,{'选择界面语言':'Language','界面语言':'Language','听力 · 口语 · 阅读 · 写作 · 生词本':'Listening · Speaking · Reading · Writing · Word list','当前级别：':'Current level: ','更改学习级别':'Change study level','最后更新：':'Last updated: ','模式':'Mode','计时':'timed','隐藏生词提示':'word hints hidden','退出考试模式':'Exit exam mode','还有':'','题没答：第':'unanswered: ','补答后交卷，或再点一次确认交卷。':'Answer them, or submit again to confirm.','确认交卷（有未答题）':'Submit anyway','原文依据（已在原文中高亮）':'Evidence (highlighted)','原文依据（已在原文稿中高亮）':'Evidence (highlighted in transcript)','原文依据':'Evidence','可接受答案':'Accepted answers','我答对了（自评改判）':'I was right (self-mark)','自评':'self-marked','得分':'Score','听力':'Listening','已听满 2 遍':'2 plays used','考试模式已听满 2 遍':'Exam mode: 2 plays used','已听':'Played','遍':'plays','暂停':'Pause','继续播放':'Resume','再听一遍':'Play again','播放':'Play','评分标准自评（4 项，每项 1–3 分）':'Self-assessment rubric (4 items, 1–3 pts each)','分':'pts','已评':'Rated','项':'items','自评总分':'Total','低于 8 分，建议对照范文重写一段':'below 8 — rewrite a paragraph using the model','已勾':'checked','收起范文':'Hide model','看范文对照':'Show model answer','范文锁定：写满':'Model locked: write','词解锁（还差':'words to unlock (','词）':' more)','词（目标':'words (target ','在这里写…（自动保存）':'Write here… (auto-saved)','点插入到作文':'Insert into text','还没有生词。点字幕、阅读或写作里的瑞典语词添加，或在下面手动添加。':'No words yet. Tap a Swedish word in subtitles, reading or writing, or add one below.','暂无':'None yet','今天没有待复习的词 🎉':'No words due today 🎉','生词本 · 闪卡复习':'Word list · Flashcards','共':'Total','个 · 待复习':'words · due','间隔 1/3/7/14/30/60 天':'intervals 1/3/7/14/30/60 days','待复习':'due','下次':'next','变形：':'Forms: ','（无释义）':'(no meaning)','点卡片看释义':'Tap card for meaning','第':'Stage','阶段':'','记住了就点「记住了」，下次间隔更长':'Tap Remembered for a longer interval','忘记了':'Forgot','记住了':'Remembered','释义':'Meaning','听写句':'Dictation','听写输入 · 第':'Dictation · ','句':'','点播放听句子，把听到的瑞典语打出来，再检查。':'Play the sentence, type what you hear, then check.','本句最佳':'Best','选句':'Sentence','选择听写句':'Choose dictation sentence','慢速重播':'Slow replay','个':'','内容':'Content','结构':'Structure','语言':'Language','词汇':'Vocabulary','生词·语法':'Words · Grammar','生词本':'Word list','语法':'Grammar','语法综合测验':'Grammar test','开始测验':'Start test','交卷':'Submit','下一题':'Next question','上一题':'Previous question','正确答案':'Correct answer','规则':'Rule','例句':'Examples','练习':'Practice','已掌握':'Mastered','待复习':'due'});
Object.assign(SV,{'选择界面语言':'Språk','界面语言':'Språk','听力 · 口语 · 阅读 · 写作 · 生词本':'Höra · Tala · Läsa · Skriva · Ordlista','当前级别：':'Nuvarande nivå: ','更改学习级别':'Byt studienivå','原创练习，按 GRNSVA2 大纲对齐，非官方考试（SVA grund 无 nationella prov）。':'Originalmaterial som följer GRNSVA2, inte ett officiellt prov (SVA grund har inga nationella prov).','先看题目，再听音频，然后答题。练习模式可不限遍重听；交卷后显示原文稿和生词。原创练习，非官方考试题。':'Läs frågorna, lyssna och svara sedan. I övningsläge kan du lyssna hur många gånger som helst; utskrift och ord visas efter rättning. Originalmaterial, inte ett officiellt prov.','先选级别（SFI C / D / SVA grund delkurs 2），再用上方页签选听力、口语、阅读、写作。当前级别：':'Välj nivå först och sedan en färdighet. Nuvarande nivå: ','，所有练习都只显示这一级。SVA grund delkurs 2 是 SFI D 之后、SVA 1 之前的 Komvux 级别。':'. Alla övningar visar bara denna nivå. SVA grund delkurs 2 är Komvux-nivån efter SFI D, före SVA 1.','最后更新：':'Senast uppdaterad: ','模式':'Läge','计时':'tid','隐藏生词提示':'ordtips dolda','还有':'','题没答：第':'obesvarade: ','补答后交卷，或再点一次确认交卷。':'Svara på dem eller lämna in igen för att bekräfta.','确认交卷（有未答题）':'Lämna in ändå','原文依据（已在原文中高亮）':'Belägg (markerat)','原文依据（已在原文稿中高亮）':'Belägg (markerat i utskriften)','原文依据':'Belägg','可接受答案':'Godkända svar','我答对了（自评改判）':'Jag hade rätt','自评':'självbedömt','得分':'Poäng','已听满 2 遍':'2 gånger använda','考试模式已听满 2 遍':'Provläge: 2 gånger använda','已听':'Lyssnat','遍':'gånger','暂停':'Paus','继续播放':'Fortsätt','再听一遍':'Lyssna igen','播放':'Spela','评分标准自评（4 项，每项 1–3 分）':'Självbedömning (4 punkter, 1–3 p)','分':'p','已评':'Bedömt','项':'punkter','自评总分':'Totalt','低于 8 分，建议对照范文重写一段':'under 8 — skriv om ett stycke med exemplet','已勾':'ikryssade','收起范文':'Dölj exempel','看范文对照':'Visa exempelsvar','范文锁定：写满':'Exempel låst: skriv','词解锁（还差':'ord för att låsa upp (','词）':' kvar)','词（目标':'ord (mål ','在这里写…（自动保存）':'Skriv här… (sparas automatiskt)','点插入到作文':'Sätt in i texten','还没有生词。点字幕、阅读或写作里的瑞典语词添加，或在下面手动添加。':'Inga ord än. Tryck på ett svenskt ord i text, läsning eller skrivning, eller lägg till nedan.','暂无':'Inga än','今天没有待复习的词 🎉':'Inga ord att repetera i dag 🎉','生词本 · 闪卡复习':'Ordlista · Flashcards','共':'Totalt','个 · 待复习':'ord · att repetera','间隔 1/3/7/14/30/60 天':'intervall 1/3/7/14/30/60 dagar','待复习':'att repetera','下次':'nästa','变形：':'Former: ','（无释义）':'(ingen betydelse)','点卡片看释义':'Tryck för betydelse','第':'Steg','阶段':'','记住了就点「记住了」，下次间隔更长':'Tryck på Kom ihåg för längre intervall','忘记了':'Glömde','记住了':'Kom ihåg','释义':'Betydelse','听写句':'Diktamen','听写输入 · 第':'Diktamen · ','句':'','点播放听句子，把听到的瑞典语打出来，再检查。':'Spela meningen, skriv det du hör och kontrollera.','本句最佳':'Bäst','选句':'Mening','选择听写句':'Välj diktamensmening','慢速重播':'Långsam repris','个':'','内容':'Innehåll','结构':'Struktur','语言':'Språk','词汇':'Ordförråd','生词·语法':'Ord · grammatik','生词本':'Ordlista','语法':'Grammatik','语法综合测验':'Grammatiktest','开始测验':'Starta testet','交卷':'Lämna in','下一题':'Nästa fråga','上一题':'Föregående fråga','正确答案':'Rätt svar','规则':'Regel','例句':'Exempel','练习':'Övning','已掌握':'Kan','待复习':'att repetera'});
const MAP=LANG==='sv'?SV:EN,keys=Object.keys(MAP).sort((a,b)=>b.length-a.length);
const tr=t=>{let o=t;for(const k of keys)if(o.includes(k))o=o.split(k).join(MAP[k]);return o};
let busy=false;const walk=()=>{if(busy)return;busy=true;
 const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;const nodes=[];
 while(n=w.nextNode())if(/[\u4e00-\u9fff]/.test(n.nodeValue))nodes.push(n);
 nodes.forEach(n=>{const v=tr(n.nodeValue);if(v!==n.nodeValue)n.nodeValue=v});
 document.querySelectorAll('[placeholder],[title],[aria-label]').forEach(e=>{['placeholder','title','aria-label'].forEach(a=>{const v=e.getAttribute(a);if(v&&/[\u4e00-\u9fff]/.test(v))e.setAttribute(a,tr(v))})});
 document.title=LANG==='sv'?'Svenska övning (SFI C/D + SVA grund)':'Swedish Practice · Svenska övning (SFI C/D + SVA grund)';
 busy=false};
new MutationObserver(()=>requestAnimationFrame(walk)).observe(document.body,{childList:true,subtree:true,characterData:true});
walk();
})();
(function(){if(CFG.kind!=='sfi')return;const drop=document.getElementById('langdrop'),tog=document.getElementById('langtoggle'),menu=document.getElementById('langmenu');
 if(drop&&tog&&menu){const lbl=document.getElementById('langtogglelabel'),cur=document.getElementById('langtogglecur');
  const names={sv:'🇸🇪',zh:'🇨🇳',en:'🇬🇧'};
  if(lbl)lbl.textContent=U('界面语言','Language','Språk');
  tog.setAttribute('aria-label',U('选择界面语言','Choose interface language','Välj gränssnittsspråk'));
  tog.title=U('选择界面语言','Choose interface language','Välj gränssnittsspråk');
  if(cur)cur.textContent=names[LANG]||names.zh;
  const setOpen=o=>{menu.hidden=!o;tog.setAttribute('aria-expanded',String(o))};
  tog.onclick=e=>{e.stopPropagation();setOpen(menu.hidden)};
  document.addEventListener('click',e=>{if(!drop.contains(e.target))setOpen(false)});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')setOpen(false)});
  menu.querySelectorAll('button').forEach(b=>{const on=b.dataset.lang===LANG;b.classList.toggle('on',on);b.setAttribute('aria-checked',String(on));const c=b.querySelector('.langcheck');if(c)c.textContent=on?'✓':'';b.onclick=()=>{if(b.dataset.lang!==LANG){localStorage.setItem('sfi:lang',b.dataset.lang);location.search='?lang='+b.dataset.lang}else setOpen(false)}})}
 const mf=document.querySelector('link[rel="manifest"]');if(mf&&LANG!=='zh')mf.href='manifest-'+LANG+'.webmanifest';
 if(LANG==='sv'){const pb=document.getElementById('pwabody');if(pb)pb.textContent='Tryck på webbläsarens meny (⋮) uppe till höger och välj «Installera appen» eller «Lägg till på hemskärmen». En ikon visas på hemskärmen och öppnas som en app, med kontroller på låsskärmen. Ingen varning, ingen ominstallation — den uppdateras automatiskt.';const pt=document.getElementById('pwatitle');if(pt)pt.textContent='Lägg till på hemskärmen';const at=document.getElementById('apktitle');if(at)at.textContent='Android-app';const ab=document.getElementById('apkbody');if(ab&&/[\u4e00-\u9fff]/.test(ab.textContent))ab.textContent='Endast för Android. Eftersom appen inte finns i Google Play kan installationen visa en varning — det är systemets vanliga påminnelse för appar utanför butiken. Den är säker att installera: den öppnar bara den här webbplatsen och läser inte kontakter, bilder eller plats.'}
 const tip=document.getElementById('svtip'),tiplink=document.getElementById('svtiplink');if(tip){if(LANG==='sv')tip.style.display='none';else if(tiplink){tip.textContent='';tip.append(U('建议使用','Tip: use the ',''),tiplink,U('，以达到最好的学习效果。',' for the best learning results.',''));tiplink.textContent=U('瑞典语界面','Swedish interface','');tiplink.onclick=e=>{e.preventDefault();localStorage.setItem('sfi:lang','sv');location.search='?lang=sv'}}}
 const cp=document.getElementById('copyright');if(cp)cp.textContent=U('© 2026 nordverk. 保留所有权利。','© 2026 nordverk. All rights reserved.','© 2026 nordverk. Alla rättigheter förbehållna.');
 if(LANG!=='zh'){const ft=document.querySelector('.foot');if(ft)ft.textContent=LANG==='sv'?'Originalmaterial för övning; SVA grund följer GRNSVA2, inte ett officiellt prov.':'Original practice material for learning only; SVA grund follows the GRNSVA2 syllabus, not an official exam.';const h=document.querySelector('header h1');if(h)h.textContent=LANG==='sv'?'Svenska övning':'Swedish Practice · Svenska övning'}})();

// Share button (icon only, left of add-to-home): system share sheet with
// localized text + URL carrying current language (and level on svenska).
(function(){const b=document.getElementById('sharebtn');if(!b)return;
 const label=L3('分享给朋友','Share with a friend','Dela med en vän','مشاركة مع صديق');
 b.setAttribute('aria-label',label);b.title=label;
 const icon=b.innerHTML;
 b.onclick=async()=>{
  const u=new URL(location.origin+location.pathname);
  u.searchParams.set('lang',LANG);
  let title,text;
  if(CFG.kind==='sfi'){
   u.searchParams.set('level',LEVEL_URL[sfiLevel]||'d');
   const lv=levelName();
   title=L3('Svenska övning · 瑞典语练习','Swedish Practice · Svenska övning','Svenska övning');
   text=L3('我正在使用这个瑞典语练习的网站，可以练习不同级别的听说读写，非常有用，推荐给你：',
           "I'm using this Swedish practice website to practise listening, speaking, reading and writing at different levels. It's very useful, so I recommend it to you:",
           'Jag använder den här webbplatsen för svenskaövning, där man kan öva hörförståelse, tal, läsning och skrivning på olika nivåer. Den är mycket användbar, så jag rekommenderar den till dig:');
  }else{
   title=L3('瑞典语口译练习 · Kontakttolk','Swedish Interpreting Practice · Kontakttolk','Swedish Interpreting Practice','تدريب الترجمة الشفوية السويدية');
   text=L3('我正在使用这个练习中文-瑞典语口译的网站，可以练习不同类别和主题的口译对话，非常好用，推荐给你：',
           "I'm using this website to practise English–Swedish interpreting, with interpreting dialogues in different categories and on different topics. It's very useful, so I recommend it to you:",
           "I'm using this website to practise Swedish interpreting, with interpreting dialogues in different categories and on different topics. It's very useful, so I recommend it to you:",
           'أستخدم هذا الموقع للتدرب على الترجمة الشفوية بين العربية والسويدية، حيث يمكن التدرب على حوارات ترجمة شفوية في فئات وموضوعات مختلفة. إنه مفيد جدًا، لذا أوصيك به:');
  }
  const url=u.toString();
  if(navigator.share){try{await navigator.share({title,text,url});return}catch(e){if(e&&e.name==='AbortError')return}}
  try{await navigator.clipboard.writeText(text+' '+url);
   b.innerHTML='<span aria-hidden="true" style="font-size:15px;font-weight:800;line-height:1">✓</span>';
   b.title=L3('链接已复制','Link copied','Länken kopierad','تم نسخ الرابط');
   setTimeout(()=>{b.innerHTML=icon;b.title=label},1800);
  }catch(e){prompt(label,text+' '+url)}
 };
})();
