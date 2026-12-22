import {symbol} from './views.mjs';
import {spamCopTab} from './spamcop.mjs';
import {orgMinimum} from './spamorg.mjs';
import {status as messageStatus} from './queue.mjs';

export function createCard(row,{ui,configure,onChoose,onRemove}){
  const card = document.createElement('article');
  card.tabIndex=-1;
  function part(tag,text,parent=card,style=''){
    const el = document.createElement(tag);
    el.className = style;
    el.textContent = text;
    parent.append(el);
    return el;
  }
  const top = part('div','',card,'row space top');
  part('strong',row.subject,top);
  const remove = part('button','Remove',top);
  remove.onclick=()=>onRemove(row);
  part('small',row.from+' · '+(row.bytes/1000).toFixed(1)+' KB'+(row.attachment?' · Possible attachment':''));
  const sourceLine=part('div','',card,'sourceLine');
  const destination=part('div','',sourceLine,'destination');
  const badge=part('span','',destination,'badge');
  ui.info(destination,'haus','About Spamhaus');
  const details=part('details','',sourceLine);
  const summary=part('summary','Review original source',details);
  summary.prepend(symbol('chevron'));
  const pre = part('pre','',details);
  details.ontoggle = () => { pre.textContent = details.open ? row.raw : ''; };
  const error = part('small','',card,'errorText');
  const line=part('div','',card,'orgrow');
  const option=part('div','',line,'option');
  const choice=part('label','',option,'choice');
  const select=part('input','',choice);
  select.type='checkbox';
  part('span','Also submit to Spam.org',choice);
  const outcome=part('span','',option);
  outcome.setAttribute('role','status');
  ui.info(option,'org','Why use Spam.org?');
  const hint=part('span','',line,'orghint');
  const config=part('button','Configure API key',line,'link');
  config.onclick=configure;
  const orgError=part('small','',card,'errorText');
  select.onchange=()=>onChoose(row,select.checked);
  function draw({busy,orgReady,hasKeys}){
    const tooSmall=row.bytes<orgMinimum;
    remove.disabled=busy;
    card.className=row.haus;
    card.setAttribute('aria-label',row.subject+', '+messageStatus(row));
    badge.textContent='Spamhaus · '+row.hausLabel;
    error.textContent=row.hausError||'';
    error.hidden=!row.hausError;
    const locked=row.haus==='submitted';
    const enabled=orgReady&&!tooSmall;
    choice.hidden=locked;
    select.disabled=busy||locked||!enabled;
    select.checked=!!row.org;
    outcome.hidden=!locked;
    if(locked){
      const paused=row.org&&row.org!=='submitted'&&!enabled;
      const label=!row.org?'Not selected':paused?'Paused':row.orgLabel||'Pending';
      outcome.className='badge '+(paused||!row.org?'waiting':row.org);
      outcome.textContent='Spam.org · '+label;
    }
    config.hidden=locked||tooSmall||enabled;
    config.disabled=busy;
    config.textContent=hasKeys?'Review Settings':'Configure API key';
    hint.hidden=locked||!config.hidden;
    hint.className='orghint';
    hint.textContent=tooSmall?'Minimum '+orgMinimum+' bytes':'Optional';
    if(!locked&&row.org){
      const waiting=row.haus==='failed'||row.hausLabel==='Sending…';
      hint.className=waiting?'badge waiting':'badge pending';
      hint.textContent=waiting?'Waiting for Spamhaus':'Spam.org · Pending';
    }
    orgError.textContent=row.orgError||'';
    orgError.hidden=!row.orgError||!enabled;
  }

  const sc = part('div','',card,'scrow');
  const action=part('div','',sc,'option');
  const prepare = part('button','',action,'scbutton');
  const label = part('span','',prepare);
  prepare.append(symbol('openSite'));
  ui.info(action,'cop','Why use SpamCop?');
  const status = part('span','',sc,'scstatus');
  status.setAttribute('role','status');
  const spamCop = spamCopTab(row.raw, state => {
    label.textContent = state.label;
    prepare.disabled = state.disabled;
    prepare.className = 'scbutton'+(state.hasTab&&!state.retry?' open':'');
    status.className = 'scstatus '+state.phase;
    status.textContent = state.message;
  });
  prepare.onclick = spamCop.open;
  return {card,draw,spamCop};
}
