/* SFI dictation input: pre-generated mp3 (not speechSynthesis, which is silent
   in many in-app browsers / devices without a Swedish voice). */
(function(){
const ITEMS=[
{id:'dikt-01',text:'Jag ska boka en tid hos tandläkaren nästa vecka.',hint:'注意 ska + 动词原形。'},
{id:'dikt-02',text:'Bussen till centrum går var tionde minut på vardagar.',hint:'var tionde = 每第十（每 10 分钟）。'},
{id:'dikt-03',text:'Hon har arbetat på sjukhuset i fem år.',hint:'har arbetat 现在完成时。'},
{id:'dikt-04',text:'Om det regnar i morgon stannar vi hemma.',hint:'om 从句语序。'},
{id:'dikt-05',text:'Kan du hjälpa mig att fylla i den här blanketten?',hint:'fylla i = 填写。'},
{id:'dikt-06',text:'Mötet börjar klockan nio och slutar klockan elva.',hint:'时间表达。'},
{id:'dikt-07',text:'Jag tycker att svenska är svårt men roligt.',hint:'tycker att …'},
{id:'dikt-08',text:'Glöm inte att ta med legitimation till vårdcentralen.',hint:'Glöm inte att … 祈使句。'},
{id:'dikt-09',text:'Vi flyttade till en större lägenhet förra månaden.',hint:'större 比较级。'},
{id:'dikt-10',text:'Han frågade om jag ville följa med på bio.',hint:'间接疑问句 om …'}];
const R2='https://pub-467c0daeed65426a8adfed85daf656e9.r2.dev/audio/dictation/';
let idx=0;const audio=new Audio();audio.preload='auto';
const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function mount(){
 const main=document.querySelector('main');if(!main||document.getElementById('dictbox'))return;
 const box=document.createElement('section');box.id='dictbox';
 box.style.cssText='border:1px solid var(--border,#ddd);border-radius:12px;padding:14px;margin:14px 0;background:var(--surface,#fff)';
 box.innerHTML=`<h2 style="margin:0 0 8px;font-size:18px">✍️ 听写输入 <span id="dictpos" style="font-size:14px;color:#666"></span></h2>
 <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
 <button id="dictplay" style="min-width:120px;min-height:44px">▶ 播放句子</button>
 <button id="dictslow" style="min-width:96px;min-height:44px">慢速重播</button>
 <span id="dictstatus" style="color:#666;font-size:14px"></span></div>
 <input id="dictinput" lang="sv" autocomplete="off" autocapitalize="off" spellcheck="false"
  placeholder="听完在这里输入瑞典语句子…" style="width:100%;box-sizing:border-box;margin:10px 0;padding:12px;font-size:17px">
 <div style="display:flex;gap:8px;flex-wrap:wrap">
 <button id="dictcheck" style="min-width:96px;min-height:44px">检查</button>
 <button id="dictshow" style="min-width:96px;min-height:44px">看答案</button>
 <button id="dictnext" style="min-width:96px;min-height:44px">下一句 ▶</button></div>
 <div id="dictresult" style="margin-top:10px;line-height:1.7"></div>`;
 main.insertBefore(box,main.firstChild);
 const $=id=>box.querySelector('#'+id);
 function render(){$('dictpos').textContent=(idx+1)+' / '+ITEMS.length;
  $('dictinput').value='';$('dictresult').innerHTML='';$('dictstatus').textContent='';audio.pause()}
 function play(rate){const it=ITEMS[idx];
  /* R2 mp3 primary (pre-generated), same-origin fallback */
  audio.onerror=()=>{if(audio.src.includes('r2.dev')){audio.src='dictation/'+it.id+'.mp3';audio.playbackRate=rate;audio.play().catch(()=>{$('dictstatus').textContent='播放失败，请再点一次'})}};
  audio.src=R2+it.id+'.mp3';audio.playbackRate=rate;audio.currentTime=0;
  $('dictstatus').textContent='播放中…';
  audio.onended=()=>{$('dictstatus').textContent=''};
  audio.play().catch(()=>{$('dictstatus').textContent='播放失败，请再点一次'})}
 $('dictplay').onclick=()=>play(1);
 $('dictslow').onclick=()=>play(0.75);
 $('dictnext').onclick=()=>{idx=(idx+1)%ITEMS.length;render();play(1)};
 $('dictshow').onclick=()=>{const it=ITEMS[idx];
  $('dictresult').innerHTML='<b>'+esc(it.text)+'</b><br><span style="color:#666">'+esc(it.hint)+'</span>'};
 $('dictcheck').onclick=()=>{const it=ITEMS[idx];
  const norm=s=>s.toLowerCase().replace(/[.!?]+$/,'').split(/\s+/).filter(Boolean);
  const want=norm(it.text),got=norm($('dictinput').value);
  let ok=0;const html=want.map((w,i)=>{const good=got[i]===w;if(good)ok++;
   return '<span style="color:'+(good?'#137333':'#c5221f')+';font-weight:600">'+esc(w)+'</span>'}).join(' ');
  const extra=got.slice(want.length).map(w=>'<span style="color:#c5221f;text-decoration:line-through">'+esc(w)+'</span>').join(' ');
  $('dictresult').innerHTML=html+(extra?' '+extra:'')+
   '<br>准确率 '+Math.round(ok/want.length*100)+'%（'+ok+'/'+want.length+' 词）<br><span style="color:#666">'+esc(it.hint)+'</span>'};
 render();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();
