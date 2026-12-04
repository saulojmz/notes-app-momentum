/**
 * The bookmarklet runs on whatever page the person is looking at, collects the large images it can see
 * (with the pin or post each one links to), and puts them on the clipboard as JSON. Stash recognises that
 * JSON on paste, so the import path and the everyday paste path are the same code.
 *
 * It is plain clipboard copy on purpose: no localhost server, no extension, nothing for a site's
 * content-security policy to block.
 */
const source = `(()=>{
const seen=new Set(),items=[];
const big=u=>u.replace(/\\/\\d+x(\\d+)?\\//,'/originals/').replace(/name=\\w+/,'name=large');
const pick=i=>{let u=i.currentSrc||i.src||'';if(i.srcset){const c=i.srcset.split(',').map(s=>s.trim().split(/\\s+/)).filter(p=>p[0]);if(c.length)u=c[c.length-1][0];}return u;};
document.querySelectorAll('img').forEach(i=>{
const w=i.naturalWidth||i.width,h=i.naturalHeight||i.height;if(w&&h&&(w<180||h<180))return;
let u=pick(i);if(!u||u.startsWith('data:'))return;u=big(u);if(seen.has(u))return;seen.add(u);
const a=i.closest('a[href]');let s=a?a.href:location.href;if(/\\/pin\\/|\\/status\\/|\\/p\\/|\\/block\\//.test(s)===false)s=location.href;
items.push({url:u,sourceUrl:s,title:(i.alt||'').trim().slice(0,200)});});
const t=JSON.stringify({stash:1,source:location.href,title:document.title,items});
const say=m=>{const d=document.createElement('div');d.textContent=m;d.style.cssText='position:fixed;left:16px;bottom:16px;z-index:2147483647;background:#19191b;color:#ededed;font:13px/20px -apple-system,system-ui,sans-serif;padding:10px 14px;border-radius:8px;border:1px solid rgba(237,237,237,.14);box-shadow:0 8px 24px rgba(0,0,0,.4)';document.body.appendChild(d);setTimeout(()=>d.remove(),4000);};
if(!items.length){say('Stash: no large images on this page yet. Scroll a bit and try again.');return;}
const ok=()=>say('Stash: copied '+items.length+' images. Switch to Stash and paste.');
const fb=()=>prompt('Copy this, then paste it into Stash',t);
if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(ok,fb);else fb();
})();`;

export const BOOKMARKLET_HREF = `javascript:${encodeURIComponent(source.replace(/\n/g, ''))}`;
