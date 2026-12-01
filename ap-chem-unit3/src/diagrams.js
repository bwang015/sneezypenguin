window.TOPICS=[];
/* Q(question, [correct, wrong1, wrong2, ...], explanation, [hint1, hint2, hint3]) — correct answer is ALWAYS listed first; the app shuffles. */
function Q(q,c,e,h){return {q:q,c:c,e:e,h:h||[]}}
function TOPIC(o){window.TOPICS.push(o)}
window.DIAGRAMS={};
(function(D){
function svg(w,h,body,title){return '<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+title+'" width="'+w+'">'+'<title>'+title+'</title>'+body+'</svg>'}
function water(cx,cy,ang,towardIon){ // ion is at distance along -(cos,sin); returns O + 2 H
  var rot=function(a){return [Math.cos(a),Math.sin(a)]};
  var s=towardIon?-1:1, out='';
  var hs=[ang+0.91,ang-0.91];
  hs.forEach(function(a){var d=rot(a);out+='<line x1="'+cx+'" y1="'+cy+'" x2="'+(cx+s*17*d[0])+'" y2="'+(cy+s*17*d[1])+'" stroke="#333"/>';});
  hs.forEach(function(a){var d=rot(a);out+='<circle cx="'+(cx+s*17*d[0])+'" cy="'+(cy+s*17*d[1])+'" r="5" fill="#fff" stroke="#333" stroke-width="1.5"/>';});
  out+='<circle cx="'+cx+'" cy="'+cy+'" r="9" fill="#444"/><text x="'+cx+'" y="'+(cy+4)+'" font-size="10" fill="#fff" text-anchor="middle">O</text>';
  return out;
}
D.imf=function(){
  var b=[['London dispersion (LDF)','all particles; grows with size/electrons'],['Dipole–dipole','polar molecules'],['Hydrogen bond','H on N, O, or F'],['Ion–dipole','ion + polar molecule']];
  var o='<defs><marker id="ar" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#16202e"/></marker></defs>';
  b.forEach(function(x,i){var X=10+i*165;o+='<rect x="'+X+'" y="40" width="155" height="86" rx="8" fill="#fff" stroke="#16202e" stroke-width="'+(1.5+i*1.2)+'"/><text x="'+(X+77)+'" y="68" font-size="13" font-weight="700" text-anchor="middle">'+(i+1)+'. '+x[0]+'</text><text x="'+(X+77)+'" y="92" font-size="11" text-anchor="middle">'+x[1]+'</text>'});
  o+='<line x1="10" y1="150" x2="650" y2="150" stroke="#16202e" stroke-width="2" marker-end="url(#ar)"/><text x="10" y="20" font-size="13" font-weight="700">Typical strength ladder (between particles of similar size)</text><text x="330" y="172" font-size="12" text-anchor="middle">weaker  →  stronger   (box border gets thicker, too)</text>';
  return '<h3 style="margin-top:0">IMF strength ladder</h3>'+svg(660,185,o,'Ladder of intermolecular force strength from London dispersion to ion-dipole')+'<p class="meta">Ionic and covalent bonds (not IMFs) are generally far stronger than any of these. Large molecules can make LDF the strongest net force.</p>';
};
D.phases=function(){
  var o='',pos={s:[],l:[],g:[]},i,j;
  for(i=0;i<4;i++)for(j=0;j<4;j++)pos.s.push([25+i*20,45+j*20]);
  var lp=[[25,50],[44,46],[63,52],[82,47],[30,70],[50,68],[70,72],[88,68],[27,90],[48,88],[66,92],[84,88],[40,105],[60,108]];
  var gp=[[20,55],[75,50],[50,80],[88,95],[30,108],[65,108],[55,55]];
  function box(x,lab,pts,arrows){o+='<g transform="translate('+x+',0)"><rect x="5" y="30" width="110" height="95" fill="#fff" stroke="#16202e" stroke-width="2"/><text x="60" y="20" font-size="13" font-weight="700" text-anchor="middle">'+lab+'</text>';pts.forEach(function(p){o+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r="7" fill="#9bb4f0" stroke="#16202e"/>';if(arrows)o+='<line x1="'+p[0]+'" y1="'+p[1]+'" x2="'+(p[0]+10)+'" y2="'+(p[1]-8)+'" stroke="#16202e" stroke-width="1.5"/>'});o+='</g>'}
  box(0,'Solid',pos.s,false);box(130,'Liquid',lp,false);box(260,'Gas',gp,true);
  o+='<text x="60" y="145" font-size="11" text-anchor="middle">fixed positions, vibrate</text><text x="190" y="145" font-size="11" text-anchor="middle">touching, slide past</text><text x="320" y="145" font-size="11" text-anchor="middle">far apart, fast, random</text>';
  return '<h3 style="margin-top:0">Particle pictures</h3>'+svg(380,155,o,'Particle diagrams for solid, liquid and gas')+'<p class="meta">Same number of particles in each box (conservation of matter). Solid ≈ liquid in spacing; gas is far more spread out.</p>';
};
D.gas=function(){
  var p1='',p2='',x,y,N=60;
  for(x=1;x<=N;x++){var V=0.5+x*0.05;p1+=(x>1?'L':'M')+(30+(V-0.5)/3.5*160)+','+(130-(2/V)/4*110)+' '}
  p2='M30,130 L190,25';
  var o='<text x="110" y="15" font-size="12" font-weight="700" text-anchor="middle">P vs V (T, n fixed)</text><line x1="30" y1="130" x2="195" y2="130" stroke="#000" stroke-width="2"/><line x1="30" y1="130" x2="30" y2="20" stroke="#000" stroke-width="2"/><path d="'+p1+'" fill="none" stroke="#1f4fd8" stroke-width="3"/><text x="110" y="148" font-size="11" text-anchor="middle">V →</text><text x="12" y="80" font-size="11" transform="rotate(-90 12,80)" text-anchor="middle">P</text><text x="110" y="70" font-size="11">curve: inverse</text>';
  o+='<g transform="translate(240,0)"><text x="110" y="15" font-size="12" font-weight="700" text-anchor="middle">V vs T in kelvin (P, n fixed)</text><line x1="30" y1="130" x2="195" y2="130" stroke="#000" stroke-width="2"/><line x1="30" y1="130" x2="30" y2="20" stroke="#000" stroke-width="2"/><path d="'+p2+'" fill="none" stroke="#1f4fd8" stroke-width="3" stroke-dasharray="1 0"/><text x="110" y="148" font-size="11" text-anchor="middle">T (K) →</text><text x="12" y="80" font-size="11" transform="rotate(-90 12,80)" text-anchor="middle">V</text><text x="95" y="110" font-size="11">straight line through origin</text></g>';
  return '<h3 style="margin-top:0">Two graphs to know</h3>'+svg(480,155,o,'Graph of pressure versus volume as an inverse curve, and volume versus kelvin temperature as a line through the origin')+'<p class="meta">P vs 1/V is also a straight line. On a V vs °C graph the line does not pass through the origin — that is why we use kelvin.</p>';
};
function mb(s,col,dash,H){var d='',i,fm=0,f;for(i=0;i<=300;i+=2){f=i*i*Math.exp(-i*i/(2*s*s));if(f>fm)fm=f}
  for(i=0;i<=300;i+=2){f=i*i*Math.exp(-i*i/(2*s*s))/fm*H;d+=(i?'L':'M')+(30+i*1.2)+','+(125-f)+' '}
  return '<path d="'+d+'" fill="none" stroke="'+col+'" stroke-width="3" '+(dash?'stroke-dasharray="7 5"':'')+'/>';}
D.mb=function(){
  var o='<line x1="30" y1="125" x2="400" y2="125" stroke="#000" stroke-width="2"/><line x1="30" y1="125" x2="30" y2="8" stroke="#000" stroke-width="2"/><text x="215" y="148" font-size="11" text-anchor="middle">particle speed (or kinetic energy) →</text><text x="12" y="70" font-size="11" transform="rotate(-90 12,70)" text-anchor="middle">fraction of particles</text>';
  o+=mb(40,'#1f4fd8',true,105)+mb(75,'#16202e',false,60);
  o+='<text x="95" y="14" font-size="12" font-weight="700">- - -  lower T: taller, narrower, peak further left</text><text x="205" y="62" font-size="12" font-weight="700">——  higher T: lower, broader,</text><text x="219" y="77" font-size="12" font-weight="700">peak shifted right</text>';
  return '<h3 style="margin-top:0">Maxwell–Boltzmann distribution</h3>'+svg(420,158,o,'Two Maxwell-Boltzmann curves; the higher temperature curve is lower, broader, and shifted right')+'<p class="meta">Both curves enclose the same area (same number of particles). The curve starts at zero and has a long tail on the right.</p>';
};
D.hydr=function(){
  var o='<circle cx="95" cy="105" r="17" fill="#fff" stroke="#000" stroke-width="2.5"/><text x="95" y="110" font-size="13" font-weight="700" text-anchor="middle">Na⁺</text>';
  [0,1.05,2.1,3.14,4.19,5.24].forEach(function(a){o+=water(95+Math.cos(a)*55,105+Math.sin(a)*55,a,false)});
  o+='<circle cx="305" cy="105" r="22" fill="#e8e8e8" stroke="#000" stroke-width="2.5" stroke-dasharray="5 3"/><text x="305" y="110" font-size="13" font-weight="700" text-anchor="middle">Cl⁻</text>';
  [0,1.05,2.1,3.14,4.19,5.24].forEach(function(a){o+=water(305+Math.cos(a)*58,105+Math.sin(a)*58,a,true)});
  o+='<text x="95" y="20" font-size="12" text-anchor="middle" font-weight="700">cation: O end (δ−) points in</text><text x="305" y="20" font-size="12" text-anchor="middle" font-weight="700">anion: H end (δ+) points in</text>';
  return '<h3 style="margin-top:0">NaCl dissolving: ion–dipole attractions</h3>'+svg(400,185,o,'Water molecules around a sodium ion with oxygen pointing toward it and around a chloride ion with hydrogen pointing toward it')+'<p class="meta">Dark circle with “O” = oxygen; small open circles = hydrogen. Notice the larger anion is drawn bigger and with a dashed outline.</p>';
};
D.chroma=function(){
  var o='<rect x="40" y="20" width="140" height="170" fill="#fff" stroke="#000" stroke-width="2"/><line x1="40" y1="175" x2="180" y2="175" stroke="#000" stroke-width="1.5"/><text x="190" y="179" font-size="11">origin line (pencil)</text><line x1="40" y1="35" x2="180" y2="35" stroke="#000" stroke-dasharray="6 4"/><text x="190" y="39" font-size="11">solvent front (8.0 cm)</text>';
  var sp=[[2.0,'A',65],[4.8,'B',110],[6.4,'C',155]];
  sp.forEach(function(s){var y=175-s[0]*17.5;o+='<ellipse cx="'+s[2]+'" cy="'+y+'" rx="11" ry="7" fill="#777" stroke="#000"/><text x="'+s[2]+'" y="'+(y+3)+'" font-size="10" fill="#fff" text-anchor="middle" font-weight="700">'+s[1]+'</text>'});
  o+='<text x="190" y="140" font-size="11">A: 2.0 cm → R<tspan baseline-shift="sub" font-size="8">f</tspan> = 0.25</text><text x="190" y="105" font-size="11">B: 4.8 cm → R<tspan baseline-shift="sub" font-size="8">f</tspan> = 0.60</text><text x="190" y="80" font-size="11">C: 6.4 cm → R<tspan baseline-shift="sub" font-size="8">f</tspan> = 0.80</text><text x="190" y="195" font-size="11">Rf = spot distance ÷ front distance</text>';
  return '<h3 style="margin-top:0">Paper chromatogram</h3>'+svg(500,205,o,'Paper chromatogram with three labeled spots A B C with Rf values 0.25 0.60 0.80')+'<p class="meta">C travelled farthest: it is attracted most (relatively) to the mobile phase and least to the stationary phase.</p>';
};
D.em=function(){
  var seg=[['Radio','> 1 m',''],['Microwave','1 mm–1 m','rotation'],['Infrared','700 nm–1 mm','vibration'],['Visible','400–700 nm','electronic'],['Ultraviolet','10–400 nm','electronic'],['X-ray','0.01–10 nm',''],['Gamma','< 0.01 nm','']];
  var o='<defs><marker id="ar2" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#16202e"/></marker></defs>';
  seg.forEach(function(s,i){var X=10+i*92;o+='<rect x="'+X+'" y="30" width="90" height="60" fill="'+(i%2?'#dfe6f7':'#fff')+'" stroke="#16202e" stroke-width="2"'+(i===3?' stroke-dasharray="0"':'')+'/><text x="'+(X+45)+'" y="55" font-size="12" font-weight="700" text-anchor="middle">'+s[0]+'</text><text x="'+(X+45)+'" y="75" font-size="10" text-anchor="middle">'+s[1]+'</text>';if(s[2])o+='<text x="'+(X+45)+'" y="108" font-size="11" text-anchor="middle" font-style="italic">'+s[2]+'</text>'});
  o+='<text x="10" y="20" font-size="12" font-weight="700">LONG wavelength · LOW frequency · LOW energy</text><text x="654" y="20" font-size="12" font-weight="700" text-anchor="end">SHORT wavelength · HIGH frequency · HIGH energy</text><line x1="10" y1="130" x2="654" y2="130" stroke="#16202e" stroke-width="2" marker-end="url(#ar2)"/><text x="332" y="150" font-size="11" text-anchor="middle">italic = type of transition (CED 3.11): microwave → rotation, IR → vibration, UV/visible → electronic</text>';
  return '<h3 style="margin-top:0">The electromagnetic spectrum</h3>'+svg(664,160,o,'Electromagnetic spectrum from radio waves to gamma rays with energy increasing left to right')+'<p class="meta">Wavelength ranges are approximate.</p>';
};
D.beer=function(){
  var o='<line x1="50" y1="140" x2="290" y2="140" stroke="#000" stroke-width="2"/><line x1="50" y1="140" x2="50" y2="15" stroke="#000" stroke-width="2"/><text x="170" y="165" font-size="11" text-anchor="middle">concentration c (mol/L) →</text><text x="14" y="80" font-size="11" transform="rotate(-90 14,80)" text-anchor="middle">absorbance A</text>';
  var pts=[[0.01,0.15],[0.02,0.31],[0.03,0.44],[0.04,0.61],[0.05,0.75]];
  o+='<line x1="50" y1="140" x2="260" y2="20" stroke="#1f4fd8" stroke-width="2.5"/>';
  pts.forEach(function(p){o+='<circle cx="'+(50+p[0]*4000)+'" cy="'+(140-p[1]*160)+'" r="4.5" fill="#000"/>'});
  o+='<line x1="50" y1="'+(140-0.54*160)+'" x2="'+(50+0.036*4000)+'" y2="'+(140-0.54*160)+'" stroke="#a1122b" stroke-dasharray="5 4" stroke-width="2"/><line x1="'+(50+0.036*4000)+'" y1="'+(140-0.54*160)+'" x2="'+(50+0.036*4000)+'" y2="140" stroke="#a1122b" stroke-dasharray="5 4" stroke-width="2"/><text x="56" y="'+(140-0.54*160-5)+'" font-size="11">unknown: A = 0.54</text><text x="'+(50+0.036*4000-30)+'" y="155" font-size="11">c ≈ 0.036</text>';
  return '<h3 style="margin-top:0">Calibration (standard) curve</h3>'+svg(320,175,o,'Straight line calibration curve of absorbance versus concentration with unknown read from the line')+'<p class="meta">Slope = εb. Read an unknown’s concentration from its absorbance — in this example A = 0.54 gives c ≈ 0.036 mol/L.</p>';
};
})(window.DIAGRAMS);
