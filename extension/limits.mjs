// Original messages use UTF-8 bytes. SpamCop measures UTF-16 units after newline normalization.
export const messageMaxBytes=150000;
export const messageSizeLabel=messageMaxBytes/1000+' KB';
export const spamOrgMinBytes=100;
export const spamCopMaxUnits=50000;
