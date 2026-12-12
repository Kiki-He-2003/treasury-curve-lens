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
  const data=rows.slice(-252).filter(r => Number.isFinite(r['10y']) && Number.isFinite(r['2y']));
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

function bondPrice(yieldPercent, annualCouponPercent, years=10) {
  const rate=yieldPercent/100, coupon=annualCouponPercent;
  let price=0;
  for(let t=1;t<=years;t++) price+=(coupon+(t===years?100:0))/Math.pow(1+rate,t);
  return price;
}
function updateRisk() {
  const shock=Number($('shock').value), y=latest?.['10y'];
  setText('shock-value',`${shock>=0?'+':''}${shock}`);
  if (!Number.isFinite(y)) return;
  const price=bondPrice(y+shock/100,y);
  const up=bondPrice(y+.01,y),down=bondPrice(y-.01,y);
  const dv01=(down-up)/2*100; // dollars per 1 bp on $10,000 face
  const duration=(down-up)/(2*100*.0001);
  const pnl=(price-100)*100;
  setText('risk-pnl',`${pnl>=0?'+':'−'}$${Math.abs(pnl).toLocaleString('en-US',{maximumFractionDigits:0})}`);
  setText('risk-price',`Price per $100 face: $${price.toFixed(2)}`);
  setText('risk-dv01',`$${dv01.toFixed(2)} / bp`);
  setText('risk-duration',`${duration.toFixed(2)} years`);
  setText('risk-assumption',`Coupon ${fmtPct(y)} = latest 10Y par yield; annual payments and annual compounding. A hypothetical bond, not a market quote.`);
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
  const leader=Math.abs(d2)>Math.abs(d10)?'The 2Y move was larger in absolute terms, so the policy-sensitive end led the repricing.':'The 10Y move was larger in absolute terms, so long-duration pricing led the repricing.';
  setText('signal-deck',`${move} ${leader} The latest 2s10s spread is ${fmtBp(slope,true)} bp; its empirical rank is ${pct}% among the last ${base} observations.`);
  if(stale){$('data-error').hidden=false;$('data-error').textContent=`Treasury data is ${daysOld} days old. The scheduled refresh may need attention; figures are dated ${dateText(latest.date)}.`;}
  drawCurve(latest,prior);drawHistory(rows);updateRisk();
}

$('shock').addEventListener('input',updateRisk);
fetch('data/curve.json',{cache:'no-store'})
  .then(response=>{if(!response.ok)throw Error(`Data file unavailable (HTTP ${response.status})`);return response.json();})
  .then(render)
  .catch(error=>{$('data-error').hidden=false;$('data-error').textContent=`Unable to load Treasury observations: ${error.message}`;setText('data-status','DATA UNAVAILABLE');});
