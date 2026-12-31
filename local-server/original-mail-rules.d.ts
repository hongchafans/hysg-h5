export function createOriginalMailRules(postgres:any,getCurrentDateTime:()=>number,getFriendIds:(uid:number)=>Promise<Set<number>>,mailboxErr:()=>Error,permissionErr:()=>Error):any;
