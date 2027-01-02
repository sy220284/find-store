/** Pure persisted-operation primitives, shared by local and connected views. */
export type ShelfEdit = { key: string; ids: string[]; remove: boolean };
export function applyShelf(ids: string[], edits: ShelfEdit[]): string[] {
  const values = new Map(ids.map(id => [id.toLowerCase(), id]));
  for (const edit of edits)
    for (const id of edit.ids)
      if (edit.remove) values.delete(id.toLowerCase());
      else values.set(id.toLowerCase(),id);
  return [...values.values()];
}
export function chunks<T>(ids:T[], size=5000): T[][] {
  const result:T[][]=[];
  for(let i=0;i<ids.length;i+=size)result.push(ids.slice(i,i+size));
  return result;
}
export type TaskInfo={id:string;tag:string;selfUpdate?:boolean};
export function taskIndex(legacy:Record<string,string>,index:Record<string,TaskInfo>, accepted?:{key:string,id:string,tag:string}) {
  const result={...index};
  for(const [id,key] of Object.entries(legacy))
    if(/^[a-f0-9]{64}$/.test(key)) result[key] ??= {id,tag:""};
  if(accepted && /^[a-f0-9]{64}$/.test(accepted.key))
    result[accepted.key]={id:accepted.id,tag:accepted.tag};
  return result;
}
