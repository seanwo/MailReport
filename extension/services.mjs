import {spamOrgMinBytes} from './limits.mjs';
import {checkHaus,hausAccess,hausReason,submitHaus} from './spamhaus.mjs';
import {checkOrg,orgAccess,orgReason,submitOrg} from './spamorg.mjs';
import {spamCopTab} from './spamcop.mjs';

// id identifies stored credentials. slot preserves the existing queue and DOM names.
// Only bundled integrations supply actions. Permissions and disclosures stay explicit.
export const primary={
  id:'spamhaus',slot:'haus',name:'Spamhaus',method:'api',
  dashboard:'https://submit.spamhaus.org/dashboard/',dashboardTitle:'Dashboard',
  account:'https://auth.spamhaus.org/',keyUrl:'https://auth.spamhaus.org/account',
  terms:'https://submit.spamhaus.org/terms-conditions/',
  title:'Improve spam detection',
  description:'Help identify spam campaigns and improve email filtering worldwide. Spamhaus is SpamBeacon’s primary reporting service.',
  access:hausAccess,reason:hausReason,
  async check(key){
    const result=await checkHaus(key);
    return result.category?{ok:true,label:'Connected to '+primary.name}:{ok:false,...result};
  },
  preparationLabel:'Checking Spamhaus categories…',
  async prepare(key){
    const result=await checkHaus(key);
    return result.category?{send:raw=>submitHaus(key,raw,result.category)}:result;
  }
};

export const complaint={
  id:'spamorg',slot:'org',name:'Spam.org',method:'api',requires:primary,
  dashboard:'https://www.spam.org/complaints?f=mine',dashboardTitle:'My Complaints',
  account:'https://spam.org/register',keyUrl:'https://www.spam.org/api',
  terms:'https://spam.org/tos',privacy:'https://www.spam.org/privacy',
  title:'File abuse complaints',
  description:'Use Spam.org to file trackable complaints about unsolicited email you never subscribed to.',
  caution:'Your email may be shared with the sender and the subject made public.',
  check:checkOrg,access:orgAccess,minimum:spamOrgMinBytes,reason:orgReason,
  prepare:key=>({send:raw=>submitOrg(key,raw)})
};

export const services=[primary,complaint,{
  id:'spamcop',slot:'cop',name:'SpamCop',method:'manual',createTab:spamCopTab,
  title:'Report unsolicited bulk email',
  description:'Help notify network administrators and contribute to SpamCop’s blocking list.',
  preparation:' copies the complete original email to SpamCop’s website. You review and submit the report there.'
}];
export const apiServices=services.filter(service=>service.method==='api');
export const optionalServices=apiServices.filter(service=>service.requires);
export const manualServices=services.filter(service=>service.method==='manual');
export const dashboardLabel=service=>service.name+' '+service.dashboardTitle;

export function dashboards(destinations){
  return destinations.map(service=>(service===primary?'the ':'')+dashboardLabel(service)).join(' and ');
}
