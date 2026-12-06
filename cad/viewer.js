const revision = '2026-12-04';

const byId = id => document.getElementById(id);
const route = new URL(location.href);
const requested = route.searchParams.get('model');
const model = !requested || ['kiwi','kiwi-plate'].includes(requested) ? 'kiwi-v2' : requested;
if (requested && requested!==model) {
    route.searchParams.set('model',model);
    if (requested==='kiwi-plate') route.searchParams.set('part','plate');
    history.replaceState(null,'',route);
}

// Every CAD on the site in one menu that drops under its button, grouped as
// the portfolio's archive groups their projects (Internship, Personal, ...).
let family=null;
function buildNavigation(entry,data) {
    family=entry.family;
    const words = data.cadViewer;
    const projectOf = item => data.projects.find(p=>p.id===item.project);
    const groups = data.collections.map(c=>[c.title,words.models.filter(item=>c.categories.includes(projectOf(item)?.category))])
        .filter(([,items])=>items.length);
    const button = byId('variants'), menu = byId('variants-menu');
    if (words.models.length>1) {
        byId('variants-current').textContent=entry.label;
        for (const [title,items] of groups) {
            const heading=document.createElement('p');
            heading.className='picker-group'; heading.textContent=title;
            menu.append(heading);
            for (const item of items) {
                const url=new URL(location.href), link=document.createElement('a'), name=document.createElement('span'), from=document.createElement('small');
                url.searchParams.set('model',item.id); url.searchParams.delete('part');
                link.href=url; link.className='picker-item';
                name.textContent=item.label; from.textContent=projectOf(item)?.title || '';
                link.append(name,from);
                if (item.id===model) link.setAttribute('aria-current','page');
                menu.append(link);
            }
        }
        byId('variants-label').hidden=false;
        const links=[...menu.querySelectorAll('a')];
        const toggle=open=>{
            menu.hidden=!open; button.setAttribute('aria-expanded',open);
            if (!open) return;
            const box=button.getBoundingClientRect(), width=Math.max(box.width,272);
            Object.assign(menu.style,{left:Math.max(12,Math.min(box.left,innerWidth-width-12))+'px',top:box.bottom+6+'px',width:width+'px',maxHeight:Math.max(160,innerHeight-box.bottom-18)+'px'});
            menu.querySelector('[aria-current]')?.scrollIntoView({block:'nearest'});
        };
        button.onclick=()=>{ toggle(menu.hidden); if (!menu.hidden) (menu.querySelector('[aria-current]') || links[0]).focus(); };
        addEventListener('pointerdown',event=>{ if (!menu.hidden && !event.target.closest('.picker')) toggle(false); });
        addEventListener('resize',()=>toggle(false));
        byId('variants-label').addEventListener('keydown',event=>{
            if (menu.hidden) return;
            const at=links.indexOf(document.activeElement);
            // Escape shuts the menu only; the portfolio's CAD layer closes on an Escape nobody took.
            if (event.key==='Escape') { event.preventDefault(); toggle(false); button.focus(); }
            else if (event.key==='ArrowDown' || event.key==='ArrowUp') {
                event.preventDefault();
                links[(at+(event.key==='ArrowDown' ? 1 : -1)+links.length)%links.length].focus();
            }
        });
    }
    const details = byId('references');
    details.hidden=false;
    details.addEventListener('toggle',()=>{
        const gallery=byId('gallery');
        if (!details.open || gallery.childElementCount) return;
        for (const {url,caption} of words.figures.filter(item=>item.family===family)) {
            const figure=document.createElement('figure'), link=document.createElement('a');
            const img=new Image(), label=document.createElement('figcaption');
            img.loading='lazy'; img.src=url; img.alt=caption;
            link.href=url; link.target='_blank'; link.rel='noopener';
            label.textContent=caption;
            link.append(img);figure.append(link,label);gallery.append(figure);
        }
    });
}
async function start() {
    const response = await fetch('../portfolio-data.json');
    if (!response.ok) throw new Error('Portfolio data unavailable');
    const data = await response.json();
    const words = data.cadViewer;
    document.querySelectorAll('[data-word]').forEach(node => {node.textContent = words[node.dataset.word];});
    byId('owner').textContent = data.profile.name;
    byId('exit').setAttribute('aria-label', words.portfolio);
    // The X asks the viewer first (`cadBack`): from a project's environment it goes back to the whole desk.
    byId('exit').addEventListener('click',event=>{ if (window.cadBack?.()) event.preventDefault(); });
    const entry = words.models.find(item=>item.id===model);
    const project = data.projects.find(item=>item.id===entry?.project);
    if (!project) {
        byId('title').textContent=words.missing; byId('status').hidden=true;return;
    }
    const title=entry.imported ? entry.label : project.title;
    document.title=title+' · '+words.workspace;
    byId('title').textContent=title;
    byId('brief').textContent=entry.brief || words[model];
    if (['mecanum','swechanum'].includes(model)) byId('gesture-hint').append(' '+words.pivotHint);
    if (entry.imported && !entry.drive) byId('gesture-hint').textContent=words.inspectHint;
    const poster=byId('poster');
    // The still waits as the fallback only: shown while loading it flashed a different picture before the model.
    poster.src=entry.poster;poster.alt=title;
    const source=project.links.find(link=>link.type==='cad');
    if (source) {byId('source').href=source.url;byId('source').hidden=false;}
    buildNavigation(entry,data);
    // What the sidebar is about: a project on the desk (its id) or the desk itself (null). The desk's
    // viewers call it as the view closes in on a project or steps back out, so nothing stays picked once left.
    let own=null;
    window.cadProject=id=>{
        own??={hint:byId('gesture-hint').textContent,brief:byId('brief').textContent,title};
        // A Mini is a project of its own (TrainUI Mini) or, with none, its model's project and "Mini".
        const item=id && words.models.find(m=>m.id===id), twin=id && !item && words.models.find(m=>m.id===id.replace(/-mini$/,''));
        const about=data.projects.find(p=>p.id===(item || twin)?.project) || (id && data.projects.find(p=>p.id===id));
        const name=id===model ? own.title : item ? (item.imported ? item.label : about.title) : twin ? about.title+' '+words.productCompanion : about ? about.title : words.deskTitle;
        byId('title').textContent=name; document.title=name+' · '+words.workspace;
        byId('desk-title').textContent=name; byId('desk-title').hidden=!id;
        byId('brief').textContent=id===model ? own.brief : item ? item.brief || words[id] || '' : twin ? twin.brief : about ? about.cardSummary : words.deskBrief;
        byId('gesture-hint').textContent=id===model ? own.hint : words.deskWhole;
        byId('variants-current').textContent=item ? item.label : words.deskTitle;
        for (const link of byId('variants-menu').querySelectorAll('a')) {
            if (new URL(link.href).searchParams.get('model')===id) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
        }
        const cad=about?.links.find(link=>link.type==='cad');
        byId('source').hidden=!cad; if (cad) byId('source').href=cad.url;
        // The envelope is measured by this page's own project only.
        byId('dimensions').closest('.readout').hidden=id!==model || onDesk;
        const details=byId('references');
        details.hidden=!item; details.open=false; byId('gallery').replaceChildren(); family=item?.family;
    };
    byId('kinematic').hidden=!entry.drive;
    byId('tools').hidden=entry.imported && !entry.drive;
    byId('explode').closest('label').hidden=!!entry.single;
    // A swerve opened from the site (no `from`) opens on the desk where it lies, the view closed in
    // on it (`peekAt` in trainui-room.js); a second click on it lifts it into its own viewer.
    const onDesk=['swerve','kiwi-pod','gobilda-swerve'].includes(model) && !route.searchParams.has('from') && !document.documentElement.hasAttribute('data-in-room');
    // Products are shown as products: a turntable on a plinth, without the engineering tools.
    if (entry.display==='product' || onDesk) {
        // Everything on the desk is seen in its room, the whole window to it (no panel).
        document.documentElement.setAttribute('data-desk','');
        byId('tools').hidden=true;
        byId('gesture-hint').textContent=entry.id==='trainui-xl' ? words.roomHint : entry.id==='motion-module' ? words.deskHint : onDesk ? words.deskWhole : words.productHint;
        try {
            // TrainUI XL and the MotionModules are seen on the desk in TrainUI's room; the camera and
            // Star there too, in their own viewer; the other products float as adverts.
            // Come from another project on the desk: the frame that viewer left on stays up until
            // this one draws, and this one carries on from the same place.
            let handoff=null;
            try { handoff=JSON.parse(sessionStorage.getItem('desk-handoff')); sessionStorage.removeItem('desk-handoff'); } catch {}
            if (handoff?.id!==entry.id) handoff=null;
            if (handoff) { poster.src=handoff.image; poster.style.objectFit='fill'; poster.hidden=false; byId('status').hidden=true; }
            const show=onDesk || ['trainui-xl','motion-module'].includes(entry.id) ? (await import('./trainui-room.js')).room3d : (await import('./showcase.js')).showcase;
            await show(onDesk ? words.models.find(item=>item.id==='trainui-xl') : entry,revision,words,onDesk ? null : handoff,onDesk && model);
            byId('status').hidden=true;
            // The room fades in over it (`fadeIn` in trainui-room.js) before the still goes.
            setTimeout(()=>{ poster.hidden=true; poster.style.objectFit=''; },handoff ? 600 : 0);
        } catch (error) {
            console.error(error);byId('stage').querySelector('canvas')?.remove();
            byId('status').textContent=words.failed;poster.hidden=false;
        }
        return;
    }
    // The swerves lie on the desk too (SWERVES in trainui-room.js): their X goes to it, not the site.
    // Over the room it opened from, the X (or Escape) sets the pod back down there.
    const inRoom=document.documentElement.hasAttribute('data-in-room');
    // Ready, it says where its camera starts (`cadPose`), and starts its simulation when told.
    const tell=said=>window.parent.postMessage({cad:said,pose:window.cadPose},location.origin);
    if (inRoom) {
        byId('desk-title').textContent=title; byId('desk-title').hidden=false;
        addEventListener('message',event=>{ if (event.source===window.parent && event.data?.cad==='start') window.cadStart?.(); });
        window.cadBack=()=>{ tell('close'); return true; };
        addEventListener('keydown',event=>{ if (event.key==='Escape' && !event.defaultPrevented) tell('close'); });
    } else if (['swerve','kiwi-pod','gobilda-swerve'].includes(model)) window.cadBack=()=>{
        const url=new URL(location.href);
        url.searchParams.set('model',url.searchParams.get('from') || 'trainui-xl'); url.searchParams.set('at','desk');
        url.searchParams.delete('from'); url.searchParams.delete('part');
        location.href=url; return true;
    };
    try {
        const {inspect}=await import('./inspection.js');
        await inspect(model,words,entry,revision);
        poster.hidden=byId('status').hidden=true;byId('tools').disabled=false;
        if (inRoom) tell('ready');
    } catch (error) {
        if (inRoom) tell('failed');
        console.error(error);byId('stage').querySelector('canvas')?.remove();
        byId('status').textContent=words.failed;poster.hidden=false;
    }
}
// A sideways trackpad swipe never leaves the page: Safari ignores overscroll-behavior for its
// back gesture, so an unclaimed sideways wheel is cancelled. A row that can still scroll that way keeps it.
window.addEventListener('wheel', event => {
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    for (let node = event.target instanceof Element ? event.target : null; node; node = node.parentElement) {
        const room = event.deltaX < 0 ? node.scrollLeft > 0 : node.scrollLeft + node.clientWidth < node.scrollWidth - 1;
        if (room && /(auto|scroll)/.test(getComputedStyle(node).overflowX)) return;
    }
    event.preventDefault();
}, { passive: false });
start().catch(error=>{console.error(error);byId('status').textContent='Unable to load the portfolio. Please reload this page.';});
