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

function buildNavigation(entry,words) {
    const select = byId('variants');
    const options = words.models.filter(item=>item.family===entry.family);
    if (options.length>1) {
        for (const item of options) select.add(new Option(item.label,item.id,false,item.id===model));
        byId('variants-label').hidden=false;
        select.onchange=()=>{ const url=new URL(location.href);url.searchParams.set('model',select.value);url.searchParams.delete('part');location.assign(url); };
    }
    const details = byId('references');
    details.hidden=false;
    details.addEventListener('toggle',()=>{
        const gallery=byId('gallery');
        if (!details.open || gallery.childElementCount) return;
        for (const {url,caption} of words.figures.filter(item=>item.family===entry.family)) {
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
    poster.src=entry.poster;poster.alt=title;poster.hidden=false;
    const source=project.links.find(link=>link.type==='cad');
    if (source) {byId('source').href=source.url;byId('source').hidden=false;}
    buildNavigation(entry,words);
    byId('kinematic').hidden=!entry.drive;
    byId('tools').hidden=entry.imported && !entry.drive;
    byId('explode').closest('label').hidden=!!entry.single;
    try {
        const {inspect}=await import('./inspection.js');
        await inspect(model,words,entry,revision);
        poster.hidden=byId('status').hidden=true;byId('tools').disabled=false;
    } catch (error) {
        console.error(error);byId('stage').querySelector('canvas')?.remove();
        byId('status').textContent=words.failed;
    }
}
start().catch(error=>{console.error(error);byId('status').textContent='Unable to load the portfolio. Please reload this page.';});
