const $ = (id) => document.getElementById(id);
const fmtBp = (n, signed = false) => `${signed && n > 0 ? '+' : ''}${Math.round(n)}`;
const fmtPct = (n) => `${n.toFixed(2)}%`;
const dateText = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', {month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const TENORS = [{key:'3m', label:'3M', years:.25},{key:'6m',label:'6M',years:.5},{key:'1y',label:'1Y',years:1},{key:'2y',label:'2Y',years:2},{key:'3y',label:'3Y',years:3},{key:'5y',label:'5Y',years:5},{key:'7y',label:'7Y',years:7},{key:'10y',label:'10Y',years:10},{key:'20y',label:'20Y',years:20},{key:'30y',label:'30Y',years:30}];
let latest = null;

function svgElement(tag, attrs = {}, text = '') {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs).forEach(([key,value]) => el.setAttribute(key, String(value)));
  if (text) el.textContent = text;
  return el;
}
function put(svg, tag, attrs, text) { const el = svgElement(tag, attrs, text); svg.appendChild(el); return el; }
function linePath(points) { return points.map(([x,y],i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' '); }
function setText(id, value) { $(id).textContent = value; }

function drawCurve(now, then) {
  const svg = $('curve-chart'); svg.replaceChildren(); svg.setAttribute('viewBox','0 0 1000 260');
  const observed = [now, then].flatMap(row => TENORS.map(t => row?.[t.key]).filter(Number.isFinite));
  const lo = Math.floor((Math.min(...observed)-.15)*2)/2;
  const hi = Math.ceil((Math.max(...observed)+.15)*2)/2;
  const left=49,right=975,top=18,bottom=225;
  const x = year => left+(Math.log(1+year)/Math.log(31))*(right-left);
  const y = rate => bottom-(rate-lo)/(hi-lo || 1)*(bottom-top);
  for (let tick = Math.ceil(lo*2)/2; tick <= hi+.001; tick+=.5) {
    const yy=y(tick); put(svg,'line',{x1:left,y1:yy,x2:right,y2:yy,class:'chart-grid'});
    put(svg,'text',{x:0,y:yy+3,class:'chart-axis'},`${tick.toFixed(1)}%`);
  }
  [1,2,5,10,20,30].forEach(year => put(svg,'text',{x:x(year),y:252,class:'chart-axis','text-anchor':'middle'},`${year}Y`));
  const points = row => TENORS.filter(t => Number.isFinite(row?.[t.key])).map(t => [x(t.years),y(row[t.key])]);
  if (then) put(svg,'path',{d:linePath(points(then)),class:'chart-prior'});
  put(svg,'path',{d:linePath(points(now)),class:'chart-curve'});
  points(now).forEach(([cx,cy]) => put(svg,'circle',{cx,cy,r:4,class:'chart-point'}));
  setText('curve-date',`${dateText(now.date)}${then ? ` vs ${dateText(then.date)}` : ''}`);
  $('curve-table').replaceChildren(...TENORS.map(t => {
    const cell=document.createElement('div'); cell.className='curve-cell';
    const label=document.createElement('span'); label.textContent=t.label;
    const value=document.createElement('b'); value.textContent=Number.isFinite(now[t.key])?fmtPct(now[t.key]):'—';
    cell.append(label,value); return cell;
  }));
}

function drawHistory(rows) {
  const svg=$('history-chart'); svg.replaceChildren(); svg.setAttribute('viewBox','0 0 1000 215');
  const data=rows.filter(r => Number.isFinite(r['10y']) && Number.isFinite(r['2y']));
  const spreads=data.map(r => (r['10y']-r['2y'])*100);
  const lo=Math.floor((Math.min(0,...spreads)-10)/25)*25;
  const hi=Math.ceil((Math.max(0,...spreads)+10)/25)*25;
  const left=43,right=985,top=15,bottom=192;
  const x=i=>left+i/(data.length-1 || 1)*(right-left);
  const y=v=>bottom-(v-lo)/(hi-lo || 1)*(bottom-top);
  const step=(hi-lo)>200?100:50;
  for(let tick=Math.ceil(lo/step)*step;tick<=hi;tick+=step){const yy=y(tick);put(svg,'line',{x1:left,y1:yy,x2:right,y2:yy,class:tick===0?'chart-zero':'chart-grid dark'});put(svg,'text',{x:0,y:yy+3,class:'chart-axis dark'},`${tick}`);}
  const points=spreads.map((v,i)=>[x(i),y(v)]);
  const area=`${linePath(points)} L${right},${bottom} L${left},${bottom} Z`;
  put(svg,'path',{d:area,class:'chart-area'}); put(svg,'path',{d:linePath(points),class:'chart-history'});
  put(svg,'circle',{cx:right,cy:y(spreads.at(-1)),r:4,fill:'#a9cad3'});
  setText('history-range',`${dateText(data[0].date)} — ${dateText(data.at(-1).date)}`);
}

function bondPrice(yieldPercent, couponPercent, years=10) {
  // Semiannual coupons, semiannual compounding (U.S. Treasury street convention).
  const n=Math.round(years*2), r=yieldPercent/200;
  let price=0;
  for(let k=1;k<=n;k++) price+=(couponPercent/2+(k===n?100:0))/Math.pow(1+r,k);
  return price;
}
function parAt(row, years) {
  const pts=TENORS.filter(t=>Number.isFinite(row[t.key])).map(t=>[t.years,row[t.key]]);
  if(years<=pts[0][0]) return pts[0][1];
  for(let i=1;i<pts.length;i++) if(years<=pts[i][0]){const [a,ya]=pts[i-1],[b,yb]=pts[i];return ya+(yb-ya)*(years-a)/(b-a);}
  return pts.at(-1)[1];
}
function discountFactors(row) {
  // Bootstrap semiannual discount factors from par yields: d_k=(1-c*sum(d_1..d_{k-1}))/(1+c).
  const df=[1]; let sum=0;
  for(let k=1;k<=60;k++){const c=parAt(row,k/2)/200; const d=(1-c*sum)/(1+c); df.push(d); sum+=d;}
  return df;
}
function forwardPar(df, start, tenor) {
  const a=Math.round(start*2), b=Math.round((start+tenor)*2); let annuity=0;
  for(let k=a+1;k<=b;k++) annuity+=df[k];
  return 200*(df[a]-df[b])/annuity;
}
function normCdf(x) {
  const t=1/(1+.2316419*Math.abs(x)), d=.3989422804*Math.exp(-x*x/2);
  const p=d*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
  return x>0?1-p:p;
}
function recessionProb(rows, end) {
  // Estrella & Trubin (2006), NY Fed: P = Phi(-0.5333 - 0.6330 * (10Y - 3M)), spread averaged over ~1 month.
  const window=rows.slice(Math.max(0,end-20),end+1);
  const spread=window.reduce((sum,r)=>sum+(r['10y']-r['3m']),0)/window.length;
  return {prob:normCdf(-0.5333-0.6330*spread)*100, spread};
}
function realizedVol(rows, n=60) {
  const tail=rows.slice(-(n+1)); const chg=[];
  for(let i=1;i<tail.length;i++) chg.push((tail[i]['10y']-tail[i-1]['10y'])*100);
  const mean=chg.reduce((a,b)=>a+b,0)/chg.length;
  const variance=chg.reduce((a,b)=>a+(b-mean)**2,0)/(chg.length-1);
  return Math.sqrt(variance*252);
}
let annualVol = null;
function updateRisk() {
  const shock=Number($('shock').value), y=latest?.['10y'];
  setText('shock-value',`${shock>=0?'+':''}${shock}`);
  if (!Number.isFinite(y)) return;
  const price=bondPrice(y+shock/100,y);
  const up=bondPrice(y+.01,y),down=bondPrice(y-.01,y);
  const dv01=(down-up)/2*100; // dollars per 1 bp on $10,000 face
  const duration=(down-up)/(2*100*.0001);
  const convexity=(up+down-200)/(100*.0001*.0001);
  const pnl=(price-100)*100;
  const linear=-dv01*shock;
  const money=v=>`${v>=0?'+':'−'}$${Math.abs(v).toLocaleString('en-US',{maximumFractionDigits:0})}`;
  setText('risk-pnl',money(pnl));
  setText('risk-price',`Price per $100 face: $${price.toFixed(2)}`);
  setText('risk-dv01',`$${dv01.toFixed(2)} / bp`);
  setText('risk-duration',`${duration.toFixed(2)} years`);
  setText('risk-convexity',convexity.toFixed(1));
  setText('risk-approx',`${money(pnl-linear)}`);
  setText('risk-assumption',`Coupon ${fmtPct(y)} = latest 10Y par yield, paid semiannually. A hypothetical bond, not a market quote.`);
  if(annualVol) setText('risk-sigma',shock===0?`At the last 60 sessions’ realized volatility, one standard deviation of the 10Y over a year is about ±${Math.round(annualVol)} bp.`:`A ${Math.abs(shock)} bp move is ${(Math.abs(shock)/annualVol).toFixed(1)} standard deviations of a one-year change at current realized volatility (${Math.round(annualVol)} bp/yr).`);
}

function renderOutlook(rows) {
  const now=rows.at(-1), prior=rows.at(-21), df=discountFactors(now);
  // 1) Policy path: 1y rate, 1y forward
  const f1y1y=forwardPar(df,1,1), spot1=now['1y'], fwdChange=(f1y1y-spot1)*100;
  setText('fwd-change',fmtBp(fwdChange,true));
  setText('fwd-note',`1Y rate one year forward ${fmtPct(f1y1y)} vs ${fmtPct(spot1)} today.`);
  const quarters=Math.abs(fwdChange)/25;
  const direction=fwdChange>0?'tightening':'easing';
  setText('read-policy',Math.abs(fwdChange)<10
    ?`The 1-year rate one year forward (${fmtPct(f1y1y)}) is within 10 bp of today’s 1-year rate. The curve prices a Fed on hold through the next 12 months.`
    :`The 1-year rate one year forward is ${fmtPct(f1y1y)} against ${fmtPct(spot1)} today, so the curve prices about ${Math.round(Math.abs(fwdChange))} bp of ${direction}, roughly ${quarters.toFixed(1)} quarter-point ${fwdChange>0?'hikes':'cuts'}. The 3-month bill at ${fmtPct(now['3m'])} sits ${Math.round(Math.abs(now['2y']-now['3m'])*100)} bp ${now['3m']<now['2y']?'below':'above'} the 2-year, which says the same thing from the front end.`);
  // 2) Recession probit
  const end=rows.length-1, rec=recessionProb(rows,end), recOld=rows.length>273?recessionProb(rows,end-252):null;
  setText('rec-prob',`${rec.prob.toFixed(0)}%`);
  setText('rec-note',`10Y − 3M averaged ${fmtBp(rec.spread*100,true)} bp over 21 sessions${recOld?`; the model read ${recOld.prob.toFixed(0)}% a year ago`:''}.`);
  const band=rec.prob>=30?'elevated; readings above 30% have preceded every U.S. recession since the 1960s':rec.prob>=15?'moderate, near the model’s long-run average':'low by the model’s own history';
  setText('read-recession',`With 10Y − 3M averaging ${fmtBp(rec.spread*100,true)} bp, the New York Fed-style probit puts the chance of a recession within 12 months at ${rec.prob.toFixed(0)}%${recOld?`, ${rec.prob>recOld.prob+1?'up from':rec.prob<recOld.prob-1?'down from':'about the same as'} ${recOld.prob.toFixed(0)}% a year ago`:''}. That is ${band}. ${now['10y']-now['3m']>0?'A positively sloped curve says the bond market is not pricing a policy mistake.':'An inverted curve says the market expects policy to be eased as growth slows.'}`);
  // 3) Breakevens and real yields
  if(Number.isFinite(now.r10)&&Number.isFinite(now.r5)) {
    const be10=now['10y']-now.r10, be5=now['5y']-now.r5, fwdBe=2*be10-be5;
    setText('be-10',fmtPct(be10)); setText('real-10',fmtPct(now.r10));
    setText('be-note',`5Y breakeven ${fmtPct(be5)}; 5y5y forward ${fmtPct(fwdBe)}.`);
    const realHist=rows.slice(-252).filter(r=>Number.isFinite(r.r10));
    const realPct=Math.round(realHist.filter(r=>r.r10<=now.r10+1e-9).length/realHist.length*100);
    setText('real-note',`${realPct}th percentile of the last ${realHist.length} sessions.`);
    let decomposition='';
    if(Number.isFinite(prior?.r10)) {
      const dNom=(now['10y']-prior['10y'])*100, dReal=(now.r10-prior.r10)*100, dBe=dNom-dReal;
      const driver=Math.abs(dReal)>=Math.abs(dBe)?'real rates, the growth-and-policy channel,':'inflation compensation';
      decomposition=` Of the ${fmtBp(dNom,true)} bp move in the 10-year over 20 sessions, ${fmtBp(dReal,true)} bp came from the real yield and ${fmtBp(dBe,true)} bp from breakevens, so ${driver} did most of the work.`;
    }
    const anchor=fwdBe>2.6?'above the 2.0–2.6% band usually read as consistent with the Fed’s target, a sign investors want extra compensation for inflation risk':fwdBe<2.0?'below the 2.0–2.6% band usually read as consistent with the Fed’s target, pointing to disinflation worries':'inside the 2.0–2.6% band usually read as consistent with the Fed’s target, so long-run inflation expectations look anchored';
    setText('read-inflation',`The 10-year yield of ${fmtPct(now['10y'])} splits into a ${fmtPct(now.r10)} real yield and ${fmtPct(be10)} of inflation compensation. The 5y5y forward breakeven is ${fmtPct(fwdBe)}, ${anchor}.${decomposition}`);
  } else {
    setText('read-inflation','TIPS real yields were not published for the latest session, so the breakeven split is unavailable today.');
  }
  // 4) Volatility
  annualVol=realizedVol(rows);
  setText('read-vol',`The 10-year has moved ${(annualVol/Math.sqrt(252)).toFixed(1)} bp a day over the last 60 sessions, or ${Math.round(annualVol)} bp annualized. If that persists, a one-standard-deviation range for the 10-year a year from now is ${fmtPct(now['10y']-annualVol/100)} to ${fmtPct(now['10y']+annualVol/100)}. The forward curve’s central case for the 10-year is ${fmtPct(forwardPar(df,1,10))}.`);
  // 5) Carry / roll-down / scenarios
  const cell=(text,cls='')=>{const td=document.createElement('td'); td.textContent=text; if(cls) td.className=cls; return td;};
  const ret=v=>cell(`${v>=0?'+':'−'}${Math.abs(v).toFixed(1)}%`,v>=0?'pos':'neg');
  $('carry-body').replaceChildren(...[2,5,10,30].map(n=>{
    const c=parAt(now,n), aged=parAt(now,n-1), fwd=forwardPar(df,1,n-1);
    const hold=shift=>c+bondPrice(aged+shift,c,n-1)-100;
    const tr=document.createElement('tr');
    tr.append(cell(`${n}-year`),cell(fmtPct(c)),ret(hold(0)),cell(fmtPct(fwd)),cell(fmtBp((fwd-aged)*100,true)),ret(hold(1)),ret(hold(-1)));
    return tr;
  }));
}

function describeMove(d2,d10,slopeChange) {
  if (Math.abs(slopeChange)<1) return 'The 2s10s curve was broadly unchanged over 20 sessions.';
  const shape=slopeChange>0?'steepened':'flattened';
  let label='a twist';
  if(d2<0 && d10<0) label='a bull move (both yields fell)';
  if(d2>0 && d10>0) label='a bear move (both yields rose)';
  return `The 2s10s curve ${shape} ${Math.abs(Math.round(slopeChange))} bp over 20 sessions through ${label}.`;
}
function render(data) {
  const rows=data.rows.filter(r=>Number.isFinite(r['3m'])&&Number.isFinite(r['2y'])&&Number.isFinite(r['10y'])&&Number.isFinite(r['30y']));
  if(rows.length<40) throw Error('The data file contains too few complete observations.');
  latest=rows.at(-1); const prior=rows.at(-21);
  const slope=(latest['10y']-latest['2y'])*100;
  const billSlope=(latest['10y']-latest['3m'])*100;
  const oldSlope=(prior['10y']-prior['2y'])*100;
  const change=slope-oldSlope,d2=(latest['2y']-prior['2y'])*100,d10=(latest['10y']-prior['10y'])*100;
  const rank=rows.slice(-252).filter(r=>(r['10y']-r['2y'])*100<=slope+.00001).length;
  const base=Math.min(rows.length,252);
  const pct=Math.round(rank/base*100);
  const daysOld=Math.floor((Date.now()-Date.parse(`${latest.date}T00:00:00Z`))/86400000);
  const stale=daysOld>7;
  setText('asof-date',`AS OF ${dateText(latest.date).toUpperCase()}`);
  setText('data-status',stale?'STALE DATA':'LATEST PUBLISHED');
  setText('footer-freshness',`Observed ${dateText(latest.date)} · checked ${new Date(data.retrieved_at_utc).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})}`);
  [['3m','rate-3m'],['2y','rate-2y'],['10y','rate-10y'],['30y','rate-30y']].forEach(([key,id])=>setText(id,fmtPct(latest[key])));
  setText('slope-2s10s',fmtBp(slope,true)); setText('slope-3m10y',fmtBp(billSlope,true)); setText('slope-change',fmtBp(change,true));
  setText('slope-2s10s-note',slope<0?'Inverted: 10Y is below 2Y.':'Positive: 10Y is above 2Y.');
  setText('slope-3m10y-note',billSlope<0?'Inverted: 10Y is below 3M.':'Positive: 10Y is above 3M.');
  setText('slope-change-note',`${change>=0?'Steeper':'Flatter'} than ${dateText(prior.date)}.`);
  setText('delta-2y',fmtBp(d2,true)); setText('delta-10y',fmtBp(d10,true)); setText('slope-percentile',`${pct}%`);
  const move=describeMove(d2,d10,change);
  setText('hero-insight',move);
  const fwdHero=(forwardPar(discountFactors(latest),1,1)-latest['1y'])*100;
  setText('hero-insight',`${move} Forwards price ${Math.abs(fwdHero)<10?'a Fed on hold':`${Math.round(Math.abs(fwdHero))} bp of ${fwdHero>0?'tightening':'easing'}`} over the next year.`);
  const leader=Math.abs(d2)>Math.abs(d10)?'The 2Y move was larger in absolute terms, so the policy-sensitive end led the repricing.':'The 10Y move was larger in absolute terms, so long-duration pricing led the repricing.';
  setText('signal-deck',`${move} ${leader} The latest 2s10s spread is ${fmtBp(slope,true)} bp; its empirical rank is ${pct}% among the last ${base} observations.`);
  if(stale){$('data-error').hidden=false;$('data-error').textContent=`Treasury data is ${daysOld} days old. The scheduled refresh may need attention; figures are dated ${dateText(latest.date)}.`;}
  drawCurve(latest,prior);drawHistory(rows);renderOutlook(rows);updateRisk();
}

$('shock').addEventListener('input',updateRisk);
fetch('data/curve.json',{cache:'no-store'})
  .then(response=>{if(!response.ok)throw Error(`Data file unavailable (HTTP ${response.status})`);return response.json();})
  .then(render)
  .catch(error=>{$('data-error').hidden=false;$('data-error').textContent=`Unable to load Treasury observations: ${error.message}`;setText('data-status','DATA UNAVAILABLE');});
