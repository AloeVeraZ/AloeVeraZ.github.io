const revision = '2026-12-04';

const byId = id => document.getElementById(id);
const route = new URL(location.href);
const requested = route.searchParams.get('model');
let model = !requested || ['kiwi','kiwi-plate'].includes(requested) ? 'kiwi-v2' : requested;
if (requested && requested!==model) {
    route.searchParams.set('model',model);
    if (requested==='kiwi-plate') route.searchParams.set('part','plate');
    history.replaceState(null,'',route);
}
// Every CAD is seen in the room now (the desk, the garage, the field): no model has a page of its own.
// A link to one opens the desk (at it, where it stands under the desk); a swerve opens on the desk where
// it lies. Only a pod lifted over the room (`inRoom`) is drawn by itself, in front of the room.
if (!route.searchParams.has('inRoom') && !['trainui-xl','motion-module'].includes(model)) {
    if (!['swerve','kiwi-pod','gobilda-swerve'].includes(model)) {
        route.searchParams.set('floor',model); model='trainui-xl';
        route.searchParams.set('model',model); route.searchParams.set('at','desk');
    }
    route.searchParams.delete('from'); route.searchParams.delete('part');
    history.replaceState(null,'',route);
}

// The room's code, Jolt (its robots' cables settle in it before the room shows) and the floor robots' files
// asked for at once, not each only once the one before is in (the garage's are left to the room, which
// builds it behind its first view). Only fetched (and Jolt started): the room takes them up when it asks.
function prefetchRoom() {
    import('./trainui-room.js').catch(() => {});
    import('./wire-physics.js').then(m => m.loadJolt()).catch(() => {});
    const low = file => new Promise(done => document.head.append(Object.assign(document.createElement('link'),
        {rel: 'preload', as: 'fetch', crossOrigin: 'anonymous', fetchPriority: 'low', href: file.replace('$', revision), onload: done, onerror: done})));
    import('./floor-robots.js').then(async ({FLOOR}) => {
        await Promise.all(FLOOR.flatMap(entry => [entry.file, entry.plate].filter(Boolean)).map(low));
    }).catch(() => {});
}
async function start() {
    // A phone's light room (`lite`) fetches as it goes: everything asked for at once peaked past what iOS allows a tab.
    if (!document.documentElement.hasAttribute('data-in-room') && !route.searchParams.has('lite')) prefetchRoom();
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
    poster.src=entry.poster;
    poster.alt=title;
    const source=project.links.find(link=>link.type==='cad');
    if (source) {byId('source').href=source.url;byId('source').hidden=false;}
    // What the sidebar is about: a project on the desk (its id) or the desk itself (null). The desk's
    // viewers call it as the view closes in on a project or steps back out, so nothing stays picked once left.
    let own=null, lastAbout=null, fadeTimer=0;
    // The room became another of its viewers in place (`switchTo` in trainui-room.js): its own words.
    window.cadEntry=next=>{
        const mine=data.projects.find(p=>p.id===next.project);
        model=next.id;
        own={title:next.imported ? next.label : mine.title,brief:next.brief || words[next.id],hint:next.id==='trainui-xl' ? words.roomHint : words.deskHint};
        poster.src=next.poster;
    };
    // A Mini is a project of its own (TrainUI Mini) or, with none, its model's project and "Mini".
    const named=id=>{
        const item=id && words.models.find(m=>m.id===id), twin=id && !item && words.models.find(m=>m.id===id.replace(/-mini$/,''));
        const about=data.projects.find(p=>p.id===(item || twin)?.project) || (id && data.projects.find(p=>p.id===id));
        const name=id==='garage' ? words.garageTitle : id===model ? (own?.title ?? title) : item ? (item.imported ? item.label : about.title) : twin ? about.title+' '+words.productCompanion : about ? about.title : words.deskTitle;
        return {item,twin,about,name};
    };
    // What the room's pointer label calls a project it is over (trainui-room.js `showTip`).
    window.cadName=id=>named(id).name;
    window.cadProject=id=>{
        own??={hint:byId('gesture-hint').textContent,brief:byId('brief').textContent,title};
        const {item,twin,about,name}=named(id);
        byId('title').textContent=name; document.title=name+' · '+words.workspace;
        // Gone into the garage or back out to the apartment, its name stands for 2 s and fades.
        const home=!id && lastAbout==='garage', passing=id==='garage' || home, label=byId('desk-title');
        lastAbout=id;
        label.textContent=home ? words.apartmentTitle : name;
        // (While a card is up, debrief.js, the name is on the card and this one stands aside: `.stage[data-card]`.)
        label.hidden=!id && !home;
        clearTimeout(fadeTimer); label.classList.remove('is-gone');
        // (Counted from when the white the door is gone through has cleared, about 0.8 s after the name is set.)
        if (passing) fadeTimer=setTimeout(()=>label.classList.add('is-gone'),2800);
        byId('brief').textContent=id==='garage' ? words.garageBrief : id===model ? own.brief : item ? item.brief || words[id] || '' : twin ? twin.brief : about ? about.cardSummary : words.deskBrief;
        byId('gesture-hint').textContent=id===model ? own.hint : id==='garage' ? words.garageHint : words.deskWhole;
        const cad=about?.links.find(link=>link.type==='cad');
        byId('source').hidden=!cad; if (cad) byId('source').href=cad.url;
        // The envelope is measured by this page's own project only.
        byId('dimensions').closest('.readout').hidden=id!==model || onDesk;
    };
    byId('kinematic').hidden=!entry.drive;
    byId('tools').hidden=entry.imported && !entry.drive;
    byId('explode').closest('label').hidden=!!entry.single;
    // Everything is seen in TrainUI's room (the desk, the garage, the field), the whole window to it (no
    // panel). A swerve sent here opens on the desk where it lies, the view closed in on it (`peekAt` in
    // trainui-room.js); a second click lifts it over the room into this page again (`inRoom`).
    const inRoom=document.documentElement.hasAttribute('data-in-room');
    const onDesk=!inRoom && ['swerve','kiwi-pod','gobilda-swerve'].includes(model);
    if (!inRoom) {
        document.documentElement.setAttribute('data-desk','');
        byId('tools').hidden=true;
        byId('gesture-hint').textContent=entry.id==='motion-module' ? words.deskHint : onDesk ? words.deskWhole : words.roomHint;
        try {
            const {room3d}=await import('./trainui-room.js');
            await room3d(onDesk ? words.models.find(item=>item.id==='trainui-xl') : entry,revision,words,onDesk && model);
            byId('status').hidden=poster.hidden=true;
        } catch (error) {
            console.error(error);byId('stage').querySelector('canvas')?.remove();
            byId('status').textContent=words.failed;poster.hidden=false;
        }
        return;
    }
    // Lifted over the room it opened from: the X (or Escape) sets it back down there. Ready, it says
    // where its camera starts (`cadPose`), and starts its simulation when told.
    const tell=said=>window.parent.postMessage({cad:said,pose:window.cadPose},location.origin);
    byId('desk-title').textContent=title; byId('desk-title').hidden=false;
    addEventListener('message',event=>{ if (event.source===window.parent && event.data?.cad==='start') window.cadStart?.(); });
    window.cadBack=()=>{ tell('close'); return true; };
    // Escape steps the room back as its X does (out to its first view), or just sets it down.
    addEventListener('keydown',event=>{ if (event.key==='Escape' && !event.defaultPrevented) { try { if (window.parent.cadBack?.()) return; } catch {} tell('close'); } });
    try {
        const {inspect}=await import('./inspection.js');
        await inspect(model,words,entry,revision);
        poster.hidden=byId('status').hidden=true;byId('tools').disabled=false;
        tell('ready');
    } catch (error) {
        tell('failed');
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
