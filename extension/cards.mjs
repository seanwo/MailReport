import {cardHighlight} from './feedback.mjs';
import {symbol} from './views.mjs';
import {primary,optionalServices,manualServices} from './services.mjs';
import {status as messageStatus} from './queue.mjs';

export function createCard(row,{ui,configure,onChoose,onRemove}){
  const card = document.createElement('article');
  card.tabIndex=-1;
  const highlight=cardHighlight(card);
  const {reports}=row;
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
  ui.info(destination,primary.slot,'About '+primary.name);
  const details=part('details','',sourceLine);
  const summary=part('summary','Review original source',details);
  summary.prepend(symbol('chevron'));
  const pre = part('pre','',details);
  details.ontoggle = () => { pre.textContent = details.open ? row.raw : ''; };
  const error = part('small','',card,'errorText');
  const options=optionalServices.map(optionalControl);
  const tabs=manualServices.map(manualControl);

  function statusLabel(slot){
    if(reports.inFlight===slot)return 'Sending…';
    if(reports[slot]==='failed')return 'Failed';
    return reports.results[slot]?.label||'Pending';
  }

  function showError(field,slot,enabled=true){
    const result=reports.results[slot];
    field.textContent=reports[slot]==='failed'&&result?result.label:'';
    field.hidden=!enabled||!field.textContent;
  }

  function draw(context){
    remove.disabled=context.busy;
    card.className=reports[primary.slot];
    card.setAttribute('aria-label',row.subject+', '+messageStatus(row));
    badge.textContent=primary.name+' · '+statusLabel(primary.slot);
    showError(error,primary.slot);
    for(const update of options)update(context);
  }

  function optionalControl({slot,name,minimum,requires}){
    const line=part('div','',card,'optionalRow');
    const option=part('div','',line,'option');
    const choice=part('label','',option,'choice');
    const select=part('input','',choice);
    select.type='checkbox';
    part('span','Also submit to '+name,choice);
    const outcome=part('span','',option);
    outcome.setAttribute('role','status');
    ui.info(option,slot,'Why use '+name+'?');
    const hint=part('span','',line,'optionalHint');
    const config=part('button','Configure API key',line,'link');
    config.onclick=configure;
    const optionError=part('small','',card,'errorText');
    select.onchange=()=>onChoose(row,slot,select.checked);
    return ({busy,availability})=>{
      const {ready,hasKeys}=availability[slot];
      const tooSmall=row.bytes<minimum;
      const locked=reports[requires.slot]==='submitted';
      const enabled=ready&&!tooSmall;
      choice.hidden=locked;
      select.disabled=busy||locked||!enabled;
      select.checked=!!reports[slot];
      outcome.hidden=!locked;
      if(locked){
        const paused=reports[slot]&&reports[slot]!=='submitted'&&!enabled;
        const label=!reports[slot]?'Not selected':paused?'Paused':statusLabel(slot);
        outcome.className='badge '+(paused||!reports[slot]?'waiting':reports[slot]);
        outcome.textContent=name+' · '+label;
      }
      config.hidden=locked||tooSmall||enabled;
      config.disabled=busy;
      config.textContent=hasKeys?'Review Settings':'Configure API key';
      hint.hidden=locked||!config.hidden;
      hint.className='optionalHint';
      hint.textContent=tooSmall?'Minimum '+minimum+' bytes':'Optional';
      if(!locked&&reports[slot]){
        const waiting=reports[requires.slot]==='failed'||reports.inFlight===requires.slot;
        hint.className=waiting?'badge waiting':'badge pending';
        hint.textContent=waiting?'Waiting for '+requires.name:name+' · Pending';
      }
      showError(optionError,slot,enabled);
    };
  }

  function manualControl({slot,name,createTab}){
    const line = part('div','',card,'manualRow');
    const action=part('div','',line,'option');
    const prepare = part('button','',action,'manualButton');
    const label = part('span','',prepare);
    prepare.append(symbol('openSite'));
    ui.info(action,slot,'Why use '+name+'?');
    const status = part('span','',line,'manualStatus');
    status.setAttribute('role','status');
    const controller = createTab(row.raw, state => {
      label.textContent = state.label;
      prepare.disabled = state.disabled;
      prepare.className = 'manualButton'+(state.hasTab&&!state.retry?' open':'');
      status.className = 'manualStatus '+state.phase;
      status.textContent = state.message;
    });
    prepare.onclick = controller.open;
    return controller;
  }
  function dispose(){
    highlight.clear();
    for(const tab of tabs)tab.dispose();
    details.ontoggle=null;
    pre.textContent='';
    card.remove();
  }
  return {card,draw,highlight:highlight.show,dispose};
}
