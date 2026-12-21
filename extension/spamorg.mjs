import {inspect} from './core.mjs';

const endpoint = 'https://api.spam.org/v1/report';
export const orgAccess = {origins:['https://api.spam.org/*']};
export const orgReason = 'Not Subscribed';
const emptyBody = 'Empty request body. Post the raw message with Content-Type: message/rfc822.';

async function post(key, body){
  const headers = {'Content-Type':'message/rfc822',Authorization:'Bearer '+key};
  if(body)headers['X-Report-Reason'] = orgReason;
  const response = await fetch(endpoint,{
    method:'POST',headers,body,credentials:'omit',redirect:'error',cache:'no-store',
    referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000)
  });
  return {status:response.status,data:await response.json().catch(()=>null)};
}

function accessError(status){
  if(status===401)return 'Invalid Spam.org key (401). Check Settings.';
  if(status===403)return 'Spam.org account inactive or access denied (403).';
  if(status===429)return 'Spam.org rate limit reached (429). Try again later.';
}

// The public ping is anonymous. Only the specific observed empty-body rejection
// suggests the key passed authentication. Never submit a sample to check access.
export async function checkOrg(key){
  if(!key || !/^[!-~]+$/.test(key))return {label:'Enter a Spam.org key.'};
  try{
    const {status,data}=await post(key,'');
    if(status===400 && data?.success===false && data.message===emptyBody)
      return {ok:true,label:'Spam.org key appears valid. No email sent.'};
    return {label:accessError(status) || 'Unable to verify the key (HTTP '+status+'). No email sent.'};
  }catch{return {label:'Unable to verify the key. Check your connection and site access.'}}
}

export async function submitOrg(key,raw){
  if(!key || !/^[!-~]+$/.test(key))return {stop:true,label:'Check your Spam.org API key.'};
  if(inspect(raw).bytes<100)return {label:'Spam.org requires at least 100 bytes.'};
  try{
    const {status,data}=await post(key,raw);
    const result=data?.results;
    if(status===200 && data?.success===true && typeof result?.hash==='string' && result.hash.trim()){
      if(result.duplicate===true)return {done:true,label:'Already reported'};
      if(result.duplicate===false && typeof result.report_id==='string' && result.report_id.trim())
        return {done:true,label:'Submitted'};
    }
    const error=accessError(status);
    if(error)return {stop:true,label:error};
    if(status===400 || status===413)return {label:'Spam.org rejected this message (HTTP '+status+'). Check the original.'};
  }catch{
    // Do not display raw server responses, exceptions or credentials.
  }
  return {stop:true,label:'Delivery uncertain. Check Spam.org My Complaints before retrying.'};
}
