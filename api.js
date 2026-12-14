import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
export const db=createClient('https://ybfuprezzfdgobqxqxnu.supabase.co','sb_publishable_96dWJ8TVpgPfs3OETSXxWg_r0BXbYyU');
export const money=p=>p==null?'Prix à confirmer':new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(p);
export const $=s=>document.querySelector(s);
export const make=(tag,cls,txt)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(txt!==undefined)x.textContent=txt;return x};
export function photo(p){const box=make('div','pic'),img=make('img');img.alt=p.name;img.loading='lazy';img.addEventListener('error',()=>{box.replaceChildren(make('span','muted','Photo à venir'))});if(/^(assets\/[\w.-]+|https:\/\/[^\s]+)$/.test(p.image)){img.src=p.image;box.append(img)}else box.append(make('span','muted','Photo à venir'));return box;}
// Cinq catégories stables. Les sous-catégories libres sont enregistrées avec les produits.
export const categories=['Ensembles','Hauts','Bas','Chaussures','Accessoires'];
export const defaultSubs={
'Ensembles':['Ensembles de sport','Ensembles décontractés','Survêtements','Ensembles habillés'],
'Hauts':['T-shirts','Polos','Sweats','Vestes'],
'Bas':['Pantalons','Jeans','Shorts','Joggings','Chaussettes'],
'Chaussures':['Baskets','Sabots','Claquettes','Sandales'],
'Accessoires':['Sacs à main','Sacoches','Casquettes','Ceintures','Lunettes']
};
export const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr').trim();
export function subcategories(rows,category,defaults=false){
 const all=[...(defaults?(defaultSubs[category]||[]):[]),...rows.filter(p=>!category||category==='Tout'||p.category===category).map(p=>p.subcategory).filter(Boolean)];
 const seen=new Set();return all.filter(s=>{const k=normalize(s);if(seen.has(k))return false;seen.add(k);return true}).sort((a,b)=>a.localeCompare(b,'fr'));
}
export function fillSelect(el,values,label='Toutes les sous-catégories'){
 const old=el.value;el.replaceChildren();if(label){const o=make('option','',label);o.value='';el.append(o)}
 for(const value of values){const o=make('option','',value);o.value=value;el.append(o)}
 if([...el.options].some(o=>o.value===old))el.value=old;
}
export async function fetchAll(table,columns='*',published=false){
 const out=[];for(let start=0;;start+=500){
 let query=db.from(table).select(columns).order(table==='products'?'id':'product_id').range(start,start+499);
 if(published)query=query.eq('published',true);
 const {data,error}=await query;if(error)throw error;out.push(...data);if(data.length<500)return out;
 }
}
export function matchesProduct(p,q){return normalize([p.name,p.id,p.category,p.subcategory,p.description,p.sizes].join(' ')).includes(normalize(q))}

// Masquer les données privées si une autre page ferme la session ou si une page est restaurée depuis le cache de navigation.
if(document.querySelector('link[rel="manifest"][href="/gestion.webmanifest"]')){
 const conceal=()=>{const main=document.querySelector('main');if(main)main.style.visibility='hidden';};
 db.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){conceal();location.replace('admin.html')}});
 addEventListener('pagehide',event=>{if(event.persisted)conceal()});
 addEventListener('pageshow',event=>{if(event.persisted){conceal();location.reload()}});
}
