(function(){
'use strict';
var TOPICS=window.TOPICS, FRQS=window.FRQS||[], FORMULAS=window.FORMULAS||[], RESOURCES=window.RESOURCES||[];
var KEY='apchem.unit3.quest.v1';
var S;
function fresh(){return {lv:{},gd:{},mixed:{best:0,runs:0,last:0,total:15}}}
function load(){try{var x=JSON.parse(localStorage.getItem(KEY));if(x&&x.lv)return x}catch(e){}return fresh()}
function save(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}
S=load();

/* ---------- helpers ---------- */
function h(tag,attrs){
  var e=document.createElement(tag),k,v,i,c;
  if(attrs)for(k in attrs){v=attrs[k];
    if(k==='class')e.className=v;else if(k==='html')e.innerHTML=v;
    else if(k.slice(0,2)==='on')e.addEventListener(k.slice(2),v);
    else if(v===true)e.setAttribute(k,'');else if(v!==false&&v!=null)e.setAttribute(k,v);}
  function add(c){if(c==null||c===false)return;if(Array.isArray(c))c.forEach(add);else e.appendChild(typeof c==='object'?c:document.createTextNode(String(c)));}
  for(i=2;i<arguments.length;i++)add(arguments[i]);
  return e;
}
function shuffle(a){a=a.slice();for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=a[i];a[i]=a[j];a[j]=t}return a}
function $(id){return document.getElementById(id)}
var LETTERS='ABCDEFG';
var LEVELS=[null,{name:'Level 1 · Recall',badge:'🥉 Bronze',blurb:'Concept recall: vocabulary, definitions, and the big ideas.'},
  {name:'Level 2 · Apply',badge:'🥈 Silver',blurb:'Apply the ideas: predict, compare, and do short calculations.'},
  {name:'Level 3 · AP Style',badge:'🥇 Gold',blurb:'Exam-style: multi-step reasoning, data, and particle-level arguments.'}];

/* ---------- progress ---------- */
function lvState(tid,l){return (S.lv[tid]&&S.lv[tid][l])||{best:0,xp:0,cleared:false,perfect:false,tries:0}}
function setLv(tid,l,o){S.lv[tid]=S.lv[tid]||{};S.lv[tid][l]=o;save()}
function thr(n){return n>=4?n-1:n}
function unlocked(tid,l){return l===1||lvState(tid,l-1).cleared}
function gdState(id){return S.gd[id]||{done:false,xp:0}}
function guidedMax(t){var m=0;(t.guided||[]).forEach(function(g){m+=g.steps.length*5});return m}
function topicXP(t){var x=0;[1,2,3].forEach(function(l){x+=lvState(t.id,l).xp});(t.guided||[]).forEach(function(g){x+=gdState(g.id).xp});return x}
function topicMax(t){var m=guidedMax(t);t.levels.forEach(function(L){m+=L.length*10});return m}
function totalXP(){return TOPICS.reduce(function(a,t){return a+topicXP(t)},0)}
function maxXP(){return TOPICS.reduce(function(a,t){return a+topicMax(t)},0)}
var RANKS=[[0,'Lab Rookie'],[10,'Beaker Buddy'],[25,'Bunsen Burner'],[45,'Mole Master'],[65,'Titration Titan'],[85,'Chem Champion']];
function rank(){var p=totalXP()/maxXP()*100,r=RANKS[0][1];RANKS.forEach(function(x){if(p>=x[0])r=x[1]});return r}
function nextRank(){var p=totalXP()/maxXP()*100;for(var i=0;i<RANKS.length;i++)if(RANKS[i][0]>p)return RANKS[i];return null}
function badgeSpans(t){
  var out=[];
  [1,2,3].forEach(function(l){var s=lvState(t.id,l),n=t.levels[l-1].length;
    if(s.cleared)out.push(h('span',{class:'badge got'},LEVELS[l].badge.split(' ')[0]+' L'+l+' ✓ cleared'+(s.perfect?' ★ perfect':'')));
    else if(unlocked(t.id,l))out.push(h('span',{class:'badge'},'○ L'+l+' open ('+s.best+'/'+n+' best)'));
    else out.push(h('span',{class:'badge lock'},'🔒 L'+l+' locked'));});
  if(t.guided&&t.guided.length){var d=t.guided.filter(function(g){return gdState(g.id).done}).length;
    out.push(h('span',{class:'badge'+(d===t.guided.length?' got':'')},(d===t.guided.length?'🧪 ✓':'🧪')+' Guided '+d+'/'+t.guided.length));}
  return out;
}
function progressBar(p,label){return h('div',null,h('div',{class:'bar',role:'progressbar','aria-valuemin':0,'aria-valuemax':100,'aria-valuenow':Math.round(p),'aria-label':label},h('i',{style:'width:'+p+'%'})))}

/* ---------- quiz engine ---------- */
function quiz(root,qs,done){
  var i=0,res=[];
  function show(){
    root.innerHTML='';
    var q=qs[i],used=0,answered=false;
    var order=shuffle(q.c.map(function(_,k){return k}));
    root.appendChild(h('div',{class:'meta'},'Question '+(i+1)+' of '+qs.length+(q._t?' · Topic '+q._t:'')));
    root.appendChild(progressBar(i/qs.length*100,'Quiz progress'));
    root.appendChild(h('p',{class:'q',html:q.q}));
    var hintBox=h('div',{'aria-live':'polite'});
    var fb=h('div',{'aria-live':'polite'});
    var box=h('div',{class:'choices',role:'group','aria-label':'Answer choices'});
    var btns=[];
    order.forEach(function(k,pos){
      var b=h('button',{type:'button',class:'choice',onclick:function(){pick(k)}},h('span',{class:'mk'},LETTERS[pos]+'.'),h('span',{html:q.c[k]}));
      b._k=k;btns.push(b);box.appendChild(b);});
    root.appendChild(box);
    var hb=null,nh=q.h.length;
    if(nh){
      hb=h('button',{type:'button',class:'btn sec',onclick:function(){
        if(answered||used>=nh)return;
        hintBox.appendChild(h('div',{class:'hint'},h('b',null,'💡 Hint '+(used+1)+' of '+nh+': '),h('span',{html:q.h[used]})));
        used++;upd();}});
      upd();
      root.appendChild(h('div',{style:'margin-top:.7rem'},hb));
    }
    function upd(){if(!hb)return;hb.textContent=used>=nh?'💡 No more hints':'💡 Need a hint? ('+used+' of '+nh+' used)';hb.disabled=used>=nh}
    root.appendChild(hintBox);root.appendChild(fb);
    function pick(k){
      if(answered)return;answered=true;
      var ok=(k===0),pts=ok?Math.max(4,10-2*used):0;
      btns.forEach(function(b){b.disabled=true;
        if(b._k===0){b.classList.add('right');b.appendChild(h('span',{class:'tag'},'✓ Correct answer'))}
        else if(b._k===k){b.classList.add('wrong');b.appendChild(h('span',{class:'tag'},'✗ Your answer'))}});
      if(hb)hb.remove();
      res.push({q:q,ok:ok,used:used,pts:pts});
      var last=i===qs.length-1;
      var nb=h('button',{type:'button',class:'btn',onclick:function(){if(last)done(res);else{i++;show();scrollTop()}}},last?'See results →':'Next question →');
      fb.appendChild(h('div',{class:'fb '+(ok?'ok':'no'),tabindex:'-1'},
        h('strong',{class:'s'},ok?'✓ Correct!'+(used?' (with '+used+' hint'+(used>1?'s':'')+')':' No hints needed.'):'✗ Not quite.'),
        h('div',{html:q.e}),
        h('div',{class:'meta',style:'margin-top:.4rem'},'+'+pts+' XP'),
        h('div',{style:'margin-top:.6rem'},nb)));
      nb.focus();
    }
  }
  show();
}
function scrollTop(){var a=$('app');if(a&&a.scrollIntoView)a.scrollIntoView({block:'start'})}

/* ---------- guided problems ---------- */
function parseNum(s){
  s=String(s).trim().replace(/[−–]/g,'-').replace(/,/g,'');
  var m=s.match(/^([+-]?[\d.]+)\s*(?:[x×*]|e)\s*10\^?\s*([+-]?\d+)$/i);
  if(m)return parseFloat(m[1])*Math.pow(10,parseInt(m[2],10));
  if(s===''||isNaN(Number(s)))return NaN;
  return Number(s);
}
function guided(root,g,onDone){
  var i=0,doneSteps=[],xp=0;
  function render(){
    root.innerHTML='';
    root.appendChild(h('h2',null,'🧪 '+g.title));
    root.appendChild(h('div',{class:'card',html:g.intro}));
    doneSteps.forEach(function(d){root.appendChild(h('div',{class:'donestep'},h('b',null,'✓ Step '+d.n+': '),h('span',{html:d.p}),h('div',null,h('b',null,'Answer: '),h('span',{html:d.ans})),h('div',{class:'meta',html:d.fb})))});
    if(i>=g.steps.length){
      root.appendChild(h('div',{class:'fb ok'},h('strong',{class:'s'},'✓ Problem solved!'),h('div',{html:g.final||''}),h('div',{class:'meta'},'+'+xp+' XP (max '+g.steps.length*5+')')));
      var prev=gdState(g.id);S.gd[g.id]={done:true,xp:Math.max(prev.xp,xp)};save();
      root.appendChild(h('div',{style:'margin-top:.8rem'},h('button',{class:'btn',type:'button',onclick:onDone},'Back to guided problems')));
      return;
    }
    var st=g.steps[i],tries=0,fin=false;
    var card=h('div',{class:'card'});
    card.appendChild(h('div',{class:'meta'},'Step '+(i+1)+' of '+g.steps.length));
    card.appendChild(progressBar(i/g.steps.length*100,'Guided progress'));
    card.appendChild(h('p',{class:'q',html:st.p}));
    var msg=h('div',{'aria-live':'polite'});
    function advance(pts,ansHtml){
      fin=true;xp+=pts;
      doneSteps.push({n:i+1,p:st.p,ans:ansHtml,fb:st.fb});i++;render();
      var f=root.querySelector('.donestep:last-of-type');
    }
    function wrong(){
      tries++;
      var m=h('div',{class:'fb no'},h('strong',{class:'s'},'✗ Not quite — try again.'),h('div',{html:st.miss||'Check your units and the previous step.'}));
      if(st.hint&&tries>=1)m.appendChild(h('div',{class:'hint'},h('b',null,'💡 Hint: '),h('span',{html:st.hint})));
      msg.innerHTML='';msg.appendChild(m);
      if(tries>=2){
        msg.appendChild(h('div',{style:'margin-top:.5rem'},h('button',{type:'button',class:'btn sec',onclick:function(){advance(1,st.type==='num'?st.show:st.c[0])}},'Show me this step')));
      }
    }
    function right(){advance(tries===0?5:tries===1?3:2,st.type==='num'?st.show:st.c[0])}
    if(st.type==='mc'){
      var order=shuffle(st.c.map(function(_,k){return k}));
      var box=h('div',{class:'choices',role:'group','aria-label':'Step choices'});
      order.forEach(function(k,pos){
        var b=h('button',{type:'button',class:'choice',onclick:function(){
          if(k===0)right();else{b.disabled=true;b.classList.add('wrong');b.appendChild(h('span',{class:'tag'},'✗ Not this one'));wrong();}}},
          h('span',{class:'mk'},LETTERS[pos]+'.'),h('span',{html:st.c[k]}));
        box.appendChild(b);});
      card.appendChild(box);
    }else{
      var inp=h('input',{class:'num',type:'text',inputmode:'decimal',autocomplete:'off','aria-label':'Your answer'+(st.unit?' in '+st.unit.replace(/<[^>]+>/g,''):''),placeholder:'e.g. 0.25 or 1.5e22'});
      function check(){
        var v=parseNum(inp.value);
        if(isNaN(v)){msg.innerHTML='';msg.appendChild(h('div',{class:'fb no'},h('strong',{class:'s'},'✗ Enter a number'),h('div',null,'Plain numbers or scientific notation like 1.5e22 or 1.5x10^22 work.')));return}
        var tol=st.tol||0.02;
        if(Math.abs(v-st.ans)<=tol*Math.abs(st.ans))right();else wrong();
      }
      inp.addEventListener('keydown',function(e){if(e.key==='Enter')check()});
      card.appendChild(h('div',{style:'display:flex;gap:.5rem;align-items:center;flex-wrap:wrap'},inp,st.unit?h('span',{html:st.unit}):null,h('button',{type:'button',class:'btn',onclick:check},'Check')));
      card.appendChild(h('div',{class:'meta'},'Within about '+Math.round((st.tol||0.02)*100)+'% counts as correct.'));
      setTimeout(function(){inp.focus()},0);
    }
    card.appendChild(msg);
    root.appendChild(card);
  }
  render();
}

/* ---------- views ---------- */
var app=$('app');
function setNav(route){
  var nav=$('topnav');nav.innerHTML='';
  nav.appendChild(h('a',{class:'brand',href:'#/'},'⚗️ AP Chem Unit 3 Quest'));
  [['#/','Home','home'],['#/formulas','Formula sheet','formulas'],['#/mixed','Mixed quiz','mixed'],['#/frq','FRQs','frq'],['#/resources','Resources','resources']].forEach(function(x){
    var a=h('a',{class:'nav',href:x[0]},x[1]);if(route[0]===x[2]||(route[0]===''&&x[2]==='home'))a.setAttribute('aria-current','page');nav.appendChild(a)});
  var chips=$('chips');chips.innerHTML='';
  TOPICS.forEach(function(t){var a=h('a',{href:'#/t/'+t.id+'/learn',title:t.title},t.id);if(route[0]==='t'&&route[1]===t.id)a.setAttribute('aria-current','page');chips.appendChild(a)});
}
function viewHome(){
  var xp=totalXP(),mx=maxXP(),nr=nextRank();
  app.innerHTML='';
  app.appendChild(h('h1',null,'AP Chemistry Unit 3 Quest'));
  app.appendChild(h('p',null,'Properties of Substances and Mixtures — worth about 18–22% of the AP exam. Pick a topic, learn it, then level up through three quiz levels. Stuck? Use stepped hints. Math-heavy topics also have guided problems that check every step.'));
  var c=h('div',{class:'card'},h('div',{class:'big'},'🏅 '+rank()),h('div',null,'XP: '+xp+' / '+mx),progressBar(xp/mx*100,'Overall XP'),
    h('div',{class:'meta'},nr?'Next rank: '+nr[1]+' at '+nr[0]+'% of all XP.':'Top rank reached!'));
  var cleared=0,total=TOPICS.length*3;TOPICS.forEach(function(t){[1,2,3].forEach(function(l){if(lvState(t.id,l).cleared)cleared++})});
  c.appendChild(h('div',null,'Levels cleared: '+cleared+' / '+total));
  c.appendChild(h('div',{class:'meta'},'Mixed quiz best: '+(S.mixed.runs?S.mixed.best+' / '+S.mixed.total:'not tried yet')));
  app.appendChild(c);
  app.appendChild(h('h2',null,'Topics'));
  var g=h('div',{class:'grid'});
  TOPICS.forEach(function(t){
    var p=topicXP(t)/topicMax(t)*100;
    g.appendChild(h('div',{class:'card'},h('h3',{style:'margin-top:0'},h('a',{href:'#/t/'+t.id+'/learn'},t.id+' '+t.title)),
      h('div',null,badgeSpans(t)),progressBar(p,t.title+' progress'),h('div',{class:'meta'},Math.round(p)+'% of this topic’s XP')));});
  app.appendChild(g);
  app.appendChild(h('div',{class:'card'},h('b',null,'How it works. '),'Each topic has 3 levels. Clear a level by getting all but one question right (for example 3 of 4). Hints cost a little XP but never block you. Badges are shown with words as well as symbols. Progress is saved in this browser only.'));
  app.appendChild(h('p',null,h('button',{class:'btn sec',type:'button',onclick:function(){if(confirm('Reset all progress on this device? This cannot be undone.')){S=fresh();save();route()}}},'Reset progress')));
}
function tabsFor(t,cur){
  var d=h('nav',{class:'tabs','aria-label':'Topic sections'});
  function tab(k,label,locked){var a=h('a',{href:'#/t/'+t.id+'/'+k,class:locked?'locked':''},label);if(cur===k)a.setAttribute('aria-current','page');d.appendChild(a)}
  tab('learn','📖 Learn');
  [1,2,3].forEach(function(l){var s=lvState(t.id,l);tab(String(l),'L'+l+' '+(s.cleared?'✓':unlocked(t.id,l)?'○':'🔒 locked'),!unlocked(t.id,l))});
  if(t.guided&&t.guided.length)tab('guided','🧪 Guided');
  return d;
}
function topicShell(t,cur){
  app.innerHTML='';
  app.appendChild(h('h1',null,t.id+' '+t.title));
  app.appendChild(tabsFor(t,cur));
}
function viewLearn(t){
  topicShell(t,'learn');
  app.appendChild(h('div',{class:'note'},h('b',null,'You should be able to: '),h('span',{html:t.obj})));
  app.appendChild(h('div',{class:'card',html:t.summary}));
  if(t.diagram&&window.DIAGRAMS[t.diagram])app.appendChild(h('div',{class:'card',html:window.DIAGRAMS[t.diagram]()}));
  if(t.eqs&&t.eqs.length){app.appendChild(h('h2',null,'Key equations'));t.eqs.forEach(function(e){app.appendChild(h('div',{class:'eq'},h('span',{html:e.f}),h('small',{html:e.n})))})}
  app.appendChild(h('h2',null,'Common exam traps'));
  t.traps.forEach(function(x){app.appendChild(h('div',{class:'trap',html:x}))});
  var nxt=h('p',null,h('a',{class:'btn',href:'#/t/'+t.id+'/1'},'Start Level 1 →'));
  app.appendChild(nxt);
  navPrevNext(t);
}
function navPrevNext(t){
  var i=TOPICS.indexOf(t),p=TOPICS[i-1],n=TOPICS[i+1];
  app.appendChild(h('p',{class:'meta'},p?h('a',{href:'#/t/'+p.id+'/learn'},'← '+p.id+' '+p.title):'',p&&n?'   |   ':'',n?h('a',{href:'#/t/'+n.id+'/learn'},n.id+' '+n.title+' →'):''));
}
function viewLevel(t,l){
  topicShell(t,String(l));
  var qs=t.levels[l-1],s=lvState(t.id,l);
  if(!unlocked(t.id,l)){
    app.appendChild(h('div',{class:'card'},h('h2',{style:'margin-top:0'},'🔒 '+LEVELS[l].name+' is locked'),
      h('p',null,'Clear Level '+(l-1)+' first: get '+thr(t.levels[l-2].length)+' of '+t.levels[l-2].length+' right.'),
      h('a',{class:'btn',href:'#/t/'+t.id+'/'+(l-1)},'Go to Level '+(l-1)),' ',
      h('a',{class:'btn sec',href:'#/t/'+t.id+'/learn'},'Review the notes')));
    return;
  }
  var area=h('div',{class:'card'});app.appendChild(area);
  function intro(){
    area.innerHTML='';
    area.appendChild(h('h2',{style:'margin-top:0'},LEVELS[l].name+' — '+LEVELS[l].badge));
    area.appendChild(h('p',null,LEVELS[l].blurb));
    area.appendChild(h('p',null,qs.length+' questions · clear with '+thr(qs.length)+' correct · up to 3 stepped hints per question.'));
    area.appendChild(h('p',{class:'meta'},s.tries?'Best so far: '+s.best+'/'+qs.length+(s.cleared?' ✓ cleared':'')+' · Level XP: '+s.xp+'/'+qs.length*10:'Not attempted yet.'));
    area.appendChild(h('button',{class:'btn',type:'button',onclick:start},s.tries?'Play again':'Start level'));
  }
  function start(){
    var run=shuffle(qs).map(function(q){q._t=t.id;return q});
    area.innerHTML='';
    quiz(area,run,finish);scrollTop();
  }
  function finish(res){
    var sc=res.filter(function(r){return r.ok}).length,xp=res.reduce(function(a,r){return a+r.pts},0);
    var hints=res.reduce(function(a,r){return a+r.used},0);
    var pass=sc>=thr(qs.length),perfect=sc===qs.length&&hints===0;
    var old=lvState(t.id,l);
    var wasNew=pass&&!old.cleared;
    setLv(t.id,l,{best:Math.max(old.best,sc),xp:Math.max(old.xp,xp),cleared:old.cleared||pass,perfect:old.perfect||perfect,tries:old.tries+1});
    area.innerHTML='';
    area.appendChild(h('h2',{style:'margin-top:0'},pass?'✓ Level cleared! '+LEVELS[l].badge:'✗ Not cleared yet'));
    area.appendChild(h('p',{class:'big'},sc+' / '+qs.length));
    area.appendChild(h('p',null,'XP this run: '+xp+' · Hints used: '+hints+(perfect?' · ★ Perfect run — no hints, no misses!':'')));
    if(!pass)area.appendChild(h('p',null,'You need '+thr(qs.length)+' correct to clear this level. Re-read the Learn page, then try again — your hints are fresh each run.'));
    var ul=h('ul');res.forEach(function(r){ul.appendChild(h('li',null,(r.ok?'✓ ':'✗ ')+(r.ok?'Correct':'Missed')+(r.used?' (hints: '+r.used+')':'')+' — ',h('span',{html:r.q.q.replace(/<[^>]+>/g,'').slice(0,90)+'…'})))});
    area.appendChild(ul);
    var row=h('div',{style:'display:flex;gap:.5rem;flex-wrap:wrap'});
    row.appendChild(h('button',{class:'btn'+(pass?' sec':''),type:'button',onclick:start},'Play again'));
    if(pass&&l<3)row.appendChild(h('a',{class:'btn',href:'#/t/'+t.id+'/'+(l+1)},(wasNew?'🔓 Level '+(l+1)+' unlocked — ':'')+'Go to Level '+(l+1)+' →'));
    if(pass&&l===3){var ti=TOPICS.indexOf(t);if(TOPICS[ti+1])row.appendChild(h('a',{class:'btn',href:'#/t/'+TOPICS[ti+1].id+'/learn'},'Next topic →'))}
    row.appendChild(h('a',{class:'btn sec',href:'#/t/'+t.id+'/learn'},'Review notes'));
    area.appendChild(row);
    setNav(['t',t.id]);
    var tb=document.querySelector('.tabs');if(tb)tb.replaceWith(tabsFor(t,String(l)));
  }
  intro();
}
function viewGuided(t){
  topicShell(t,'guided');
  var area=h('div');app.appendChild(area);
  function list(){
    area.innerHTML='';
    area.appendChild(h('p',null,'Guided problems break a calculation into steps. At each step you type or pick the intermediate result and get feedback right away. Close counts: numeric steps accept answers within a small tolerance.'));
    t.guided.forEach(function(g){var s=gdState(g.id);
      area.appendChild(h('div',{class:'card'},h('h3',{style:'margin-top:0'},'🧪 '+g.title),h('p',{class:'meta'},g.steps.length+' steps · '+(s.done?'✓ solved · best XP '+s.xp+'/'+g.steps.length*5:'not solved yet')),
        h('button',{class:'btn',type:'button',onclick:function(){area.innerHTML='';var box=h('div');area.appendChild(box);guided(box,g,function(){setNav(['t',t.id]);viewGuided(t)});scrollTop()}},s.done?'Practice again':'Start problem')));});
  }
  list();
}
function viewMixed(){
  app.innerHTML='';
  app.appendChild(h('h1',null,'Mixed-topic quiz'));
  var area=h('div',{class:'card'});app.appendChild(area);
  var pool=[];TOPICS.forEach(function(t){t.levels.forEach(function(L){L.forEach(function(q){q._t=t.id;pool.push(q)})})});
  function intro(){
    area.innerHTML='';
    area.appendChild(h('p',null,'15 random questions from all 13 topics and all levels, no locks. Hints are available. Your score is shown at the end with a topic breakdown.'));
    area.appendChild(h('p',{class:'meta'},'Question bank: '+pool.length+' questions · Best score: '+(S.mixed.runs?S.mixed.best+' / '+S.mixed.total+' ('+S.mixed.runs+' run'+(S.mixed.runs>1?'s':'')+')':'none yet')));
    area.appendChild(h('button',{class:'btn',type:'button',onclick:go},'Start 15-question quiz'));
  }
  function go(){
    var run=shuffle(pool).slice(0,15);area.innerHTML='';quiz(area,run,fin);scrollTop();
  }
  function fin(res){
    var sc=res.filter(function(r){return r.ok}).length;
    S.mixed.runs++;S.mixed.last=sc;S.mixed.total=res.length;if(sc>S.mixed.best||S.mixed.runs===1)S.mixed.best=Math.max(sc,S.mixed.best);save();
    area.innerHTML='';
    var pct=Math.round(sc/res.length*100);
    area.appendChild(h('h2',{style:'margin-top:0'},'Quiz complete'));
    area.appendChild(h('p',{class:'big'},sc+' / '+res.length+' ('+pct+'%)'));
    area.appendChild(h('p',null,pct>=80?'✓ Strong — you’re exam-ready on these.':pct>=60?'Solid start — review the topics listed below as “missed”.':'Keep going — re-read the Learn pages for the missed topics, then retry.'));
    var by={};res.forEach(function(r){var k=r.q._t;by[k]=by[k]||{n:0,c:0};by[k].n++;if(r.ok)by[k].c++});
    var tb=h('table',null,h('tr',null,h('th',null,'Topic'),h('th',null,'Correct'),h('th',null,'Status')));
    Object.keys(by).sort(function(a,b){return parseFloat(a.split('.')[1])-parseFloat(b.split('.')[1])}).forEach(function(k){var x=by[k];
      tb.appendChild(h('tr',null,h('td',null,h('a',{href:'#/t/'+k+'/learn'},k+' '+TOPICS.filter(function(t){return t.id===k})[0].title)),h('td',null,x.c+' / '+x.n),h('td',null,x.c===x.n?'✓ all correct':'✗ review')))});
    area.appendChild(tb);
    var miss=res.filter(function(r){return !r.ok});
    if(miss.length){area.appendChild(h('h3',null,'Questions you missed'));miss.forEach(function(r){area.appendChild(h('details',{class:'frq'},h('summary',null,'✗ Topic '+r.q._t+' — show question & answer'),h('div',{html:r.q.q}),h('div',{class:'note'},h('b',null,'Correct answer: '),h('span',{html:r.q.c[0]})),h('div',{html:r.q.e})))})}
    area.appendChild(h('p',null,h('button',{class:'btn',type:'button',onclick:go},'New random quiz')));
  }
  intro();
}
function viewFormulas(){
  app.innerHTML='';
  app.appendChild(h('h1',null,'Formula sheet & constants'));
  app.appendChild(h('div',{class:'note',html:'<b>On the AP equation sheet?</b> “Given” means College Board prints it for you in the exam. “Memorize” means it is <b>not</b> given — know it cold. Values below follow the 2025 AP Chemistry Equations and Constants sheet.'}));
  FORMULAS.forEach(function(sec){
    app.appendChild(h('h2',null,sec.h));
    var tb=h('table',null,h('tr',null,h('th',null,'Name'),h('th',null,'Equation / value'),h('th',null,'Notes'),h('th',null,'Exam')));
    sec.rows.forEach(function(r){tb.appendChild(h('tr',null,h('td',{html:r[0]}),h('td',{html:r[1]}),h('td',{html:r[2]}),h('td',null,r[3]==='g'?'Given':'Memorize')))});
    app.appendChild(tb);});
  app.appendChild(h('p',{class:'meta'},'Tip: always convert temperature to kelvin, volume to liters, and check that R’s units match your pressure units.'));
}
function viewFrq(){
  app.innerHTML='';
  app.appendChild(h('h1',null,'FRQ-style practice'));
  app.appendChild(h('p',null,'Write your own answer first (on paper), then open the model response. On the real exam you earn points for specific, complete reasoning — name the forces, compare strengths, and show units.'));
  FRQS.forEach(function(f,i){
    app.appendChild(h('div',{class:'card'},h('h3',{style:'margin-top:0'},'FRQ '+(i+1)+' · '+f.title+' ('+f.topics+')'),h('div',{html:f.stem}),
      f.parts.map(function(p,j){return h('details',{class:'frq'},h('summary',null,'('+'abcdef'[j]+') '+p.q.replace(/<[^>]+>/g,'').slice(0,100)+(p.q.length>100?'…':'')+' — show model answer'),h('div',{html:p.q}),h('div',{class:'note',html:'<b>Model answer:</b> '+p.a}))})));
  });
}
function viewResources(){
  app.innerHTML='';
  app.appendChild(h('h1',null,'Sources & more practice'));
  RESOURCES.forEach(function(r){app.appendChild(h('div',{class:'card'},h('a',{href:r[0],target:'_blank',rel:'noopener'},r[1]),h('div',{class:'meta',html:r[2]})))});
  app.appendChild(h('div',{class:'note',html:'All explanations and practice questions in this guide were written fresh for this site. Gordon Watson’s notes are licensed CC BY-NC-SA 4.0 — this guide is free, non-commercial, and uses them only as a reference. “AP” is a trademark of College Board, which is not affiliated with this site.'}));
}

/* ---------- router ---------- */
function route(){
  var r=(location.hash||'#/').replace(/^#\/?/,'').split('/');
  if(r[0]==='')r=[''];
  setNav(r);
  var t,l;
  if(r[0]==='t'){
    t=TOPICS.filter(function(x){return x.id===r[1]})[0];
    if(!t){viewHome();return}
    if(r[2]==='1'||r[2]==='2'||r[2]==='3')viewLevel(t,+r[2]);
    else if(r[2]==='guided'&&t.guided)viewGuided(t);
    else viewLearn(t);
  }else if(r[0]==='formulas')viewFormulas();
  else if(r[0]==='mixed')viewMixed();
  else if(r[0]==='frq')viewFrq();
  else if(r[0]==='resources')viewResources();
  else viewHome();
  document.title='AP Chem Unit 3 Quest'+(t?' — '+t.id+' '+t.title:'');
  window.scrollTo(0,0);
}
$('foot').innerHTML='Study aid for AP® Chemistry Unit 3 (CED topics 3.1–3.13). Progress is stored only in this browser (localStorage). Built 2026-11-28.';
window.addEventListener('hashchange',route);
route();
window.__apchem={S:function(){return S},route:route,parseNum:parseNum};
})();
