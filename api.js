import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
export const db=createClient('https://ybfuprezzfdgobqxqxnu.supabase.co','sb_publishable_96dWJ8TVpgPfs3OETSXxWg_r0BXbYyU');
export const money=p=>p==null?'Prix à confirmer':new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(p);
export const $=s=>document.querySelector(s);
export const make=(tag,cls,txt)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(txt!==undefined)x.textContent=txt;return x};
export function photo(p){const box=make('div','pic'),img=make('img');img.alt=p.name;img.loading='lazy';img.addEventListener('error',()=>{box.replaceChildren(make('span','muted','Photo à venir'))});if(/^(assets\/[\w.-]+|https:\/\/[^\s]+)$/.test(p.image)){img.src=p.image;box.append(img)}else box.append(make('span','muted','Photo à venir'));return box;}