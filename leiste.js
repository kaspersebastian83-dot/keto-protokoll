// Untere Leiste, auf jeder Seite gleich: Heute, Essen, Training, Verlauf, Mehr.
// Die Seite setzt <nav class="bar" data-here="essen" data-root="../" aria-label="Bereiche"></nav>
// und bindet diese Datei danach ein. index.html wechselt seine eigenen Ansichten über data-tab selbst.
(function(){
 const nav=document.querySelector('nav.bar');if(!nav)return;
 const root=nav.dataset.root||'';
 const svg=d=>`<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${d}</svg>`;
 const ICON={
  heute:'<rect x="3" y="4.5" width="18" height="16" rx="4"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/><circle cx="12" cy="14.7" r="1.4" fill="currentColor"/>',
  essen:'<path d="M4 11h16v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM2 11h20M9 7.5c-1-1.3 1-2.2 0-3.5M14 7.5c-1-1.3 1-2.2 0-3.5"/>',
  training:'<path d="M6.5 7.5v9M3.5 10v4M17.5 7.5v9M20.5 10v4M6.5 12h11"/>',
  verlauf:'<path d="M3 17l5.5-5.5 4 4L21 7M15.5 7H21v5.5"/>',
  mehr:'<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  drucken:'<path d="M7 8V3.5h10V8M7 17H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M7 14h10v6.5H7z"/>',
  einstellungen:'<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  mahlzeit:'<path d="M5 10.5a7 7 0 0 1 14 0zM4 14.5h16M5.5 18.5h13"/>'
 };
 // Bereich, Adresse, Beschriftung, Ansicht in index.html
 const MAIN=[['heute','index.html#heute','Heute','day'],['essen','essen/index.html','Essen'],['training','gym/index.html','Training'],['verlauf','index.html#verlauf','Verlauf','trend']];
 const MORE=[['drucken','index.html#drucken','Drucken','print'],['einstellungen','index.html#einstellungen','Einstellungen','set'],['mahlzeit','mahlzeit/index.html','Mahlzeit']];
 const link=([id,href,label,tab])=>`<a href="${root}${href}" data-part="${id}"${tab?` data-tab="${tab}"`:''}>${svg(ICON[id])}<span>${label}</span></a>`;
 nav.innerHTML=MAIN.map(link).join('')+
  `<button type="button" id="moreBtn" aria-expanded="false" aria-controls="moreMenu">${svg(ICON.mehr)}<span>Mehr</span></button>`+
  `<div class="bar-menu" id="moreMenu" hidden>${MORE.map(link).join('')}</div>`;
 const btn=nav.querySelector('#moreBtn'),box=nav.querySelector('#moreMenu');
 function menu(open){box.hidden=!open;btn.setAttribute('aria-expanded',String(open))}
 function set(part){
  nav.querySelectorAll('[data-part]').forEach(a=>{if(a.dataset.part===part)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
  btn.classList.toggle('on',MORE.some(m=>m[0]===part));
 }
 btn.addEventListener('click',()=>menu(box.hidden));
 document.addEventListener('click',e=>{if(!e.target.closest('nav.bar'))menu(false)});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!box.hidden){menu(false);btn.focus()}});
 addEventListener('pageshow',()=>menu(false)); // back from another area: the menu is closed again
 set(nav.dataset.here);
 window.Leiste={set,menu};
})();
