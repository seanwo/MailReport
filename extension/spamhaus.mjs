import {inspect,requestTimeout} from './core.mjs';

const api='https://submit.spamhaus.org/portal/api/v1/';
export const hausAccess={origins:[new URL(api).origin+'/*']};
export const hausReason='I received this unsolicited email and suspect it is spam.';

function requestOptions(key){
  return {credentials:'omit',redirect:'error',cache:'no-store',
    headers:{'Authorization':'Bearer '+key},signal:AbortSignal.timeout(requestTimeout)};
}
// Only an absent API status may inherit HTTP success. Never coerce a receipt.
function responseCode(response,data){
  if(!response.ok||data?.status===undefined)return response.status;
  return Number.isInteger(data.status)?data.status:undefined;
}

export async function checkHaus(key){
  if(!key)return {label:'Enter your API key first.'};
  let response, data;
  try{
    response=await fetch(api+'lookup/threats-types',requestOptions(key));
    data=await response.json().catch(()=>null);
  }catch{return {label:'Category lookup failed. Check your connection and browser site access.'}}
  return lookupResult(response,data);
}

// Resolve the two Spamhaus examples against the server's current list.
// Never try a second category by automatically resending a message.
function lookupResult(response,data){
  const code=responseCode(response,data);
  if(code===401||code===403)return {authorizationDenied:true,label:'Lookup denied ('+code+'). Check your key and account permissions.'};
  if(code===429)return {label:'Lookup rate limited (429). Wait before retrying.'};
  if(code!==200||!Array.isArray(data))return {label:'Unexpected category response (HTTP '+response.status+').'};
  for(const scope of ['email','*']){
    for(const category of ['spam','source-of-spam']){
      if(data.some(threat=>threat?.type===scope&&threat.code===category)){
        return {category};
      }
    }
  }
  return {label:'No compatible email spam category in the lookup. Use the Spamhaus portal.'};
}

// Avoid exposing arbitrary response text. It could echo the submitted message.
function rejection(data, status, code, category){
  const fields=[data?.message,data?.detail,data?.error?.message,data?.error,
    ...(Array.isArray(data?.detail)?data.detail.flatMap(detail=>[detail?.msg,...(Array.isArray(detail?.loc)?detail.loc:[])]):[]),
    ...Object.keys(data?.errors||{})];
  const text=fields.filter(value=>typeof value==='string').join(' ').toLowerCase();
  const tag='HTTP '+status+(status===code?'':' / API '+code)+' · '+category+' · ';
  // Message-specific errors need not pause unrelated reports.
  const sourceError=detail=>({label:tag+detail,outcome:'rejected'});
  let message='Request rejected. Field unknown. Check the report in the Spamhaus portal.';
  if(/threat[ _-]?type|category/.test(text)) message='Threat category rejected. Check the Spamhaus portal.';
  else if(/too old|older than|expired (email|message)/.test(text)) return sourceError('Message appears too old. Choose recent spam.');
  else if(/unauth|invalid token|api key|invalid key/.test(text))message='Credential error. Run Check API.';
  else if(/reason/.test(text))message='Reason rejected. Report this message through the Spamhaus portal.';
  else if(/too large|too long|size limit/.test(text))return sourceError('Size rejected. Do not truncate the original.');
  else if(/parse email|source|header|mime|mail content|raw email|message body/.test(text))
    return sourceError('Email source rejected. Use the original .eml file with intact headers and body.');
  else if(/json|encoding|utf-?8/.test(text))return sourceError('Request encoding rejected. Check the original .eml.');
  return {label:tag+message,outcome:'paused'};
}

export async function submitHaus(key,raw,category){
  if(!['spam','source-of-spam'].includes(category))throw Error('Check the email category before sending.');
  inspect(raw);
  const payload={threat_type:category,reason:hausReason,source:{object:raw}};
  let response,data;
  try{
    const request=requestOptions(key);
    request.headers['Content-Type']='application/json';
    response=await fetch(api+'submissions/add/email',{...request,method:'POST',body:JSON.stringify(payload)});
    const body=await response.text();
    try{data=JSON.parse(body)}catch{data={message:body.slice(0,500)}}
  }catch{return {outcome:'uncertain',label:'Delivery uncertain. Check the Spamhaus Dashboard before retrying.'}}
  return submissionResult(response,data,category);
}

function submissionResult(response,data,category){
  const code=responseCode(response,data);
  if(code===208)return {outcome:'submitted',label:'Already reported'};
  if(code===200 && response.ok && typeof data?.id==='string' && data.id.trim())return {outcome:'submitted',label:'Submitted'};
  if(code===400||code===422)return rejection(data,response.status,code,category);
  if(code===413)return {outcome:'rejected',label:'Too large for Spamhaus.'};
  if(code===401||code===403)return {outcome:'paused',authorizationDenied:true,label:'Access denied. Check your API key and account.'};
  if(code===429)return {outcome:'paused',label:'Rate limited. Wait before retrying.'};
  return {outcome:'uncertain',label:'Unconfirmed (HTTP '+response.status+'). Check the Spamhaus Dashboard before retrying.'};
}
