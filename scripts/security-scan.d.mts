export type Finding={path:string;line:number;kind:string;fingerprint:string};
export function scanText(path:string,text:string):Finding[];
export function scanRepository(staged?:boolean):Finding[];
