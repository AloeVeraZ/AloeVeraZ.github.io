// Browser implementation of the simulator file bridge. The UI receives opaque
// tokens for picked files, never local paths. Nothing here uploads a file.
(() => {
  'use strict';
  const MB = 1024 * 1024;
  const maxProject = 400 * MB, maxModel = 200 * MB, maxStored = 150 * MB, maxExport = 4 * MB;
  const meshTypes = ['glb','gltf','stl','obj'];
  const descriptions = ['urdf','sdf','world','xml','mjcf','usda','usd','usdc','usdz'];
  const imports = {
    'config-open': ['xml', MB],
    'robot-open': ['json', maxProject],
    'project-open': ['json', maxProject],
    'pp-open': ['pp json', 8 * MB],
    'robot-log-open': ['wpilog csv txt', 64 * MB],
    'java-open': ['java', 200 * 1024],
    'model-pick': [['step','stp',...descriptions,...meshTypes].join(' '), maxModel]
  };
  const nameOf = path => String(path).split(/[\\/]/).pop();
  const ext = name => name.split('.').pop().toLowerCase();
  const safeName = (name, fallback) => nameOf(name || fallback).replace(/[\x00-\x1f:*?"<>|]/g,' ').trim().slice(0,120) || fallback;
  const bytesOf = async file => new Uint8Array(await file.arrayBuffer());
  const checkSize = (file, limit) => {
    if (file.size > limit) throw Error(`${file.name} is larger than ${Math.round(limit / MB)} MB.`);
  };

  // Keep heavy CAD and user-granted handles outside the setup's localStorage
  // record. Await transaction completion so a quota error reaches the caller.
  let database;
  async function storage(method, ...args) {
    database ??= new Promise((resolve, reject) => {
      const request = indexedDB.open('torque-files', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    const db = await database;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('files', method.startsWith('get') ? 'readonly' : 'readwrite');
      const request = tx.objectStore('files')[method](...args);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error || Error('Could not store the file in this browser.'));
    });
  }
  const get = key => storage('get', key);
  const put = (key, value) => storage('put', value, key);
  const remove = key => storage('delete', key);

  // Queue background writes so an older checkpoint cannot finish after a
  // newer one. Open pickers before entering this queue to keep user activation.
  let pending = Promise.resolve();
  function enqueue(task) {
    const result = pending.then(task);
    pending = result.catch(() => {});
    return result;
  }

  // A cancelled dialog is an ordinary outcome. An aborted disk write, database
  // transaction or conversion must still reach the UI as an error.
  async function choose(promise) {
    try { return await promise; }
    catch (error) {
      if (error.name === 'AbortError') return null;
      throw error;
    }
  }
  async function pick(extensions, multiple) {
    const accept = extensions.split(' ').map(s => '.' + s);
    if (window.showOpenFilePicker) {
      const handles = await choose(window.showOpenFilePicker({multiple, types:[{accept:{'application/octet-stream':accept}}]}));
      if (!handles) return [];
      return Promise.all(handles.map(async handle => ({handle, file:await handle.getFile()})));
    }
    return new Promise(resolve => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept.join(',');
      input.multiple = multiple;
      input.oncancel = () => resolve([]);
      input.onchange = () => resolve(Array.from(input.files, file => ({file})));
      input.click();
    });
  }

  function download(name, contents) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([contents], {type:'application/octet-stream'}));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return {name, message:'Downloading ' + name + '.'};
  }

  async function write(handle, contents, beforeClose) {
    const stream = await handle.createWritable();
    try {
      await stream.write(contents);
      await beforeClose?.();
      await stream.close();
    } catch (error) {
      await stream.abort().catch(() => {});
      throw error;
    }
  }
  const canPick = () => navigator.userActivation?.isActive !== false;
  async function save(name, contents, afterSave) {
    // Encoders and large CAD exports can finish long after the button click.
    if (!window.showSaveFilePicker || !canPick()) {
      const result = download(name, contents);
      if (afterSave) await enqueue(() => afterSave(null));
      return result;
    }
    const handle = await choose(window.showSaveFilePicker({suggestedName:name}));
    if (!handle) return null;
    return enqueue(async () => {
      await write(handle, contents);
      await afterSave?.(handle);
      return {name:handle.name, message:'Saved ' + handle.name + '.'};
    });
  }

  const opened = new Map(), picked = new Map();
  function remember(map, value, suffix = '') {
    if (map.size >= 8) map.delete(map.keys().next().value);
    const token = crypto.randomUUID() + suffix;
    map.set(token, value);
    return token;
  }
  function simDropPath(file, files = [file]) {
    const selection = Array.from(files);
    const model = selection.find(f => descriptions.includes(ext(f.name))) || file;
    return remember(picked, {file:model, selection}, '/' + model.name);
  }

  const stamp = file => ({size:file.size, modified:file.lastModified});
  async function unchanged(entry) {
    const file = await entry.handle.getFile();
    if (file.size !== entry.size || file.lastModified !== entry.modified)
      throw Error('The robot file changed outside Torque. Open it again or save a separate copy.');
    return file;
  }

  async function open(action) {
    const [extensions, limit] = imports[action];
    const selection = await pick(extensions, action === 'model-pick');
    if (!selection.length) return null;
    const {file, handle} = selection[0], {name} = file;
    checkSize(file, limit);
    if (action === 'model-pick') {
      const token = simDropPath(file, selection.map(s => s.file));
      return {file:token, name:picked.get(token).file.name};
    }
    if (action === 'robot-log-open') return {name, bytes:await bytesOf(file)};
    if (action === 'java-open') return {name, source:await file.text()};
    const result = {name, text:await file.text()};
    if (action === 'project-open' && handle)
      result.openToken = remember(opened, {handle, ...stamp(file)});
    return result;
  }
  async function bind(setupId, handle, expected) {
    if (!/^[\w:-]{1,80}$/.test(setupId || '')) return;
    const key = 'project:' + setupId;
    if (!handle) return remove(key);
    const file = expected ? await unchanged(expected) : await handle.getFile();
    // Opening the same file creates a new setup. Only that setup should be
    // allowed to save checkpoints back to the original file.
    for (const other of await storage('getAllKeys')) {
      if (other === key || !other.startsWith('project:')) continue;
      const entry = await get(other);
      if (entry && await handle.isSameEntry(entry.handle)) await remove(other);
    }
    await put(key, {handle, ...stamp(file)});
  }
  async function checkpoint({setupId, calibration, robot}) {
    const entry = await get('project:' + setupId);
    if (!entry) return null;
    if (!calibration || typeof calibration !== 'object' || !robot || typeof robot !== 'object')
      throw Error('Missing robot checkpoint.');
    const {handle} = entry;
    const permission = {mode:'readwrite'};
    if (await handle.queryPermission(permission) !== 'granted' &&
        (!canPick() || await handle.requestPermission(permission) !== 'granted'))
      throw Error('Torque needs permission to update the selected file.');
    const file = await unchanged(entry);
    checkSize(file, maxProject);
    const setup = JSON.parse(await file.text());
    if (![1,2].includes(setup.deckSimulation)) throw Error('Choose a Torque setup file.');
    const text = JSON.stringify({...setup, calibration, robot});
    if (text.length > maxProject) throw Error('The project is too large to save.');
    await write(handle, text, () => unchanged(entry));
    await put('project:' + setupId, {handle, ...stamp(await handle.getFile())});
    return {name:handle.name};
  }

  async function readModel(token) {
    const selected = picked.get(token);
    picked.delete(token);
    if (!selected) throw Error('Choose the robot file again.');
    const {file, selection} = selected, name = file.name, format = ext(name);
    checkSize(file, maxModel);
    if (format === 'step' || format === 'stp')
      return {kind:'step', name, ...await window.TorqueModel.convertStep(file)};
    if (meshTypes.includes(format)) return {kind:'mesh', name, format, bytes:await bytesOf(file)};
    if (!descriptions.includes(format)) throw Error('Choose a robot description, STEP, GLB, glTF, STL or OBJ file.');
    const xml = await file.text(), formats = window.DeckRobotFormats;
    const kind = format === 'urdf' ? 'urdf' : formats.kindOf(name, xml);
    if (!kind) throw Error('This XML file does not describe a robot.');
    if (kind === 'usd-binary') throw Error('Save the USD stage as text (.usda) and import it again.');
    const refs = kind === 'urdf'
      ? window.DeckUrdf.meshFiles(window.DeckUrdf.parse(xml))
      : formats.meshFiles(formats.parse(kind, xml));
    // Only resolve references to files the student explicitly selected.
    const files = [], missing = [];
    let total = file.size;
    for (const ref of refs) {
      const matches = selection.filter(f => f.name === nameOf(ref));
      if (matches.length !== 1) {
        missing.push(ref + ' (select the robot description and its mesh files together)');
        continue;
      }
      const mesh = matches[0], type = ext(mesh.name);
      if (!meshTypes.includes(type)) { missing.push(ref + ' (unsupported mesh format)'); continue; }
      if (total + mesh.size > maxModel) { missing.push(ref + ' (over 200 MB in all)'); continue; }
      total += mesh.size;
      files.push({ref, format:type, bytes:await bytesOf(mesh)});
    }
    return {kind, name, xml, files, missing};
  }
  async function storeModel({bytes, name}) {
    if (!(bytes instanceof Uint8Array) || bytes.length > maxStored || typeof name !== 'string')
      throw Error('Invalid model data.');
    const id = (await fingerprint(bytes)).slice(0,32) + '.glb';
    await put('model:' + id, bytes);
    return {id, name:nameOf(name).slice(0,120)};
  }
  async function cacheKit({id, bytes, meta}) {
    if (id !== 'strafer' || !(bytes instanceof Uint8Array) || bytes.length < 12 ||
        bytes.length > maxStored || String.fromCharCode(...bytes.slice(0,4)) !== 'glTF')
      throw Error('The robot CAD in that file could not be read.');
    const fields = Object.entries(meta || {}).filter(([k,v]) => k.length < 40 &&
      ['string','number','boolean'].includes(typeof v) && String(v).length < 2000);
    await put('kit:' + id, {bytes, meta:Object.fromEntries(fields)});
    return {id};
  }

  async function archive(name, entries) {
    const {zipSync, strToU8} = await import(new URL('vendor/fflate.module.js', document.baseURI));
    return download(name, zipSync(Object.fromEntries(entries.map(([path,text]) => [path,strToU8(text)]))));
  }
  async function existing(dir, name) {
    try { return await dir.getFileHandle(name); }
    catch (e) { if (e.name !== 'NotFoundError') throw e; return null; }
  }
  const create = {create:true};
  async function teamCode({files, keep = [], retire = {}}) {
    const entries = Object.entries(files || {});
    if (!entries.length || entries.length > 12 ||
        entries.some(([path,text]) => typeof text !== 'string' || !/^[\w]+(\/[\w]+)*\.java$/.test(path)) ||
        entries.reduce((sum,[,text]) => sum + text.length, 0) > maxExport)
      throw Error('Invalid TeamCode export.');
    if (!window.showDirectoryPicker || !canPick()) {
      const {name} = await archive('TeamCode.zip', entries);
      return {name, count:entries.length};
    }
    const folder = await choose(window.showDirectoryPicker({mode:'readwrite'}));
    if (!folder) return null;
    const kept = [], retired = [], preserve = new Set(keep);
    for (const [path, text] of entries) {
      const segments = path.split('/'), name = segments.pop();
      let dir = folder;
      for (const segment of segments) dir = await dir.getDirectoryHandle(segment, create);
      const handle = preserve.has(path) && await existing(dir,name);
      if (handle) {
        kept.push(name);
        if (Array.isArray(retire[path]) && retire[path].length) {
          const file = await handle.getFile();
          const result = window.DeckSimFtc.retireStubs(await file.text(), retire[path]);
          if (result.removed.length) {
            await write(await dir.getFileHandle(name + '.bak',create), file);
            await write(handle, result.text, () => unchanged({handle, ...stamp(file)}));
            retired.push(...result.removed);
          }
        }
      } else await write(await dir.getFileHandle(name,create), text);
    }
    return {name:folder.name, count:entries.length - kept.length, kept, retired};
  }

  // Grant background updates only to the originally selected files. A later
  // change to a Java class name cannot silently create another file in a folder.
  const formats = {java:'java', onbot:'java', pp:'pp', timed:'json', motionmodule:'py', config:'xml'};
  // Compare bytes with the last generated output. An editor can preserve both
  // the size and timestamp, and two routes may have picked the same file.
  async function fingerprint(bytes) {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return Array.from(hash, n => n.toString(16).padStart(2,'0')).join('');
  }
  async function keptOutput(handle, text) {
    const bytes = new TextEncoder().encode(text);
    return {handle, size:bytes.length, hash:await fingerprint(bytes)};
  }
  async function checkOutput({handle, size, hash}) {
    const file = await handle.getFile();
    if (file.size !== size || await fingerprint(await file.arrayBuffer()) !== hash)
      throw Error(handle.name + ' changed outside this route. Check your edits and export again.');
  }
  async function exportFiles(action, data) {
    if (typeof data?.key !== 'string' || !/^[\w-]{1,64}$/.test(data.key)) throw Error('Invalid export target.');
    const {format, text, companion, beside, keep} = data, key = 'export:' + data.key;
    if (action === 'export-forget') return enqueue(async () => { await remove(key); return null; });
    if (action === 'export-status') {
      const target = await get(key);
      return target ? {name:target.name, format:target.format} : null;
    }
    if (!Object.hasOwn(formats,format) || typeof text !== 'string' || text.length > maxExport)
      throw Error('Invalid export.');
    const extras = format === 'onbot' && Array.isArray(beside) ? beside : [];
    if (extras.some(f => !/^\w+\.java$/.test(f.name) || typeof f.text !== 'string' || f.text.length > maxExport) ||
        (companion && (format !== 'motionmodule' || !/^\w+\.py$/.test(companion.name) ||
          typeof companion.text !== 'string' || companion.text.length > maxExport))) throw Error('Invalid companion file.');
    const name = safeName(data.name, 'PlannedRoute.' + formats[format]);
    if (action === 'export-update') return enqueue(async () => {
      const target = await get(key);
      if (!target || target.format !== format) return null;
      if (!target.outputs) throw Error('Export this route again to enable automatic updates.');
      if (formats[format] === 'java' && target.suggested !== name)
        throw Error('The Java class name changed. Export this route again.');
      const others = target.outputs.slice(1);
      if (others.length !== extras.length || others.some((o,i) => o.handle.name !== extras[i].name))
        throw Error('The companion file name changed. Export this route again.');
      // Check all companions before changing any file, then check again
      // before each stream replaces its original.
      await Promise.all(target.outputs.map(checkOutput));
      for (const [i,output] of target.outputs.entries()) {
        const contents = i ? extras[i-1].text : text;
        await write(output.handle, contents, () => checkOutput(output));
        target.outputs[i] = await keptOutput(output.handle, contents);
      }
      await put(key, target);
      return {name:target.name, beside:others.map(o => o.handle.name)};
    });
    if (name === '.' || name === '..' || extras.some(f => f.name === name) || companion?.name === name)
      throw Error('Choose a different export name.');
    if (!extras.length && !companion) {
      let updating = false;
      const result = await save(name, text, keep ? async handle => {
        if (handle) {
          await put(key, {format, suggested:name, name:handle.name, outputs:[await keptOutput(handle,text)]});
          updating = true;
        } else await remove(key);
      } : null);
      return result && {...result, keep:updating};
    }
    const besideNames = extras.map(f => f.name);
    if (!window.showDirectoryPicker || !canPick()) {
      const entries = [[name,text], ...extras.map(f => [f.name,f.text])];
      if (companion) entries.push([companion.name, companion.text]);
      const result = await archive(name + '.zip', entries);
      if (keep) await enqueue(() => remove(key));
      return {...result, keep:false, beside:besideNames, created:companion?.name};
    }
    const dir = await choose(window.showDirectoryPicker({mode:'readwrite'}));
    if (!dir) return null;
    return enqueue(async () => {
      const handle = await dir.getFileHandle(name, create), outputs = [];
      await write(handle, text);
      if (keep) outputs.push(await keptOutput(handle,text));
      for (const extra of extras) {
        const h = await dir.getFileHandle(extra.name, create);
        await write(h, extra.text);
        if (keep) outputs.push(await keptOutput(h,extra.text));
      }
      let created;
      if (companion && !await existing(dir, companion.name)) {
        await write(await dir.getFileHandle(companion.name, create), companion.text);
        created = companion.name;
      }
      if (keep) await put(key, {format, suggested:name, name, outputs});
      return {name, created, beside:besideNames, keep:!!keep};
    });
  }

  async function simFile(action, data) {
    if (Object.hasOwn(imports, action)) return open(action);
    switch (action) {
      case 'project-save': {
        const text = data?.text ?? data;
        if (typeof text !== 'string' || text.length > maxProject) throw Error('Project is too large to save.');
        return save('deck-simulation.json', text, handle => bind(data.setupId, handle));
      }
      case 'project-bind': return enqueue(async () => {
        const entry = opened.get(data.openToken);
        opened.delete(data.openToken);
        if (!entry) throw Error('Choose the robot file again.');
        await bind(data.setupId, entry.handle, entry);
      });
      case 'project-checkpoint': return enqueue(() => checkpoint(data));
      case 'robot-save':
        if (typeof data !== 'string' || data.length > maxStored) throw Error('Robot is too large to save.');
        return save('robot.deckrobot.json',data);
      case 'config-save':
        if (typeof data?.xml !== 'string' || data.xml.length > MB || !/<Robot\b/.test(data.xml))
          throw Error('That is not a robot configuration.');
        return save(safeName(data.name,'robot') + '.xml', data.xml);
      case 'code-save':
        if (typeof data?.text !== 'string' || data.text.length > 2000000) throw Error('There is nothing to save.');
        return (await save(safeName(data.name,'Torque.java'),data.text))?.name ?? null;
      case 'log-save':
        if (!(data?.bytes instanceof Uint8Array) || data.bytes.length > 64 * MB) throw Error('Invalid run log.');
        return save(safeName(data.name,'deck-run') + '.wpilog', data.bytes);
      case 'video-save':
        if (!(data?.bytes instanceof Uint8Array) || !data.bytes.length || data.bytes.length > 2048 * MB ||
            !['mp4','webm'].includes(data.ext)) throw Error('Invalid run video.');
        return save(safeName(data.name,'Torque run') + '.' + data.ext, data.bytes);
      case 'teamcode-save': return teamCode(data);
      case 'export-save': case 'export-status': case 'export-update': case 'export-forget':
        return exportFiles(action, data);
      case 'model-drop': return readModel(data?.file ?? data);
      case 'model-save': return storeModel(data);
      case 'model-read': {
        if (!/^[0-9a-f]{32}\.glb$/.test(data)) throw Error('Invalid model id.');
        const bytes = await get('model:' + data);
        return bytes ? {id:data,bytes} : null;
      }
      case 'assets': return {robots:await storage('getKey','kit:strafer') ? ['strafer'] : [],
        fields:{decode:false, biobuzz:false}};
      case 'kit-cache': return cacheKit(data);
      case 'builtin-model': {
        const kit = data === 'strafer' && await get('kit:strafer');
        if (!kit) throw Error('Open a setup saved with this robot’s CAD.');
        return kit;
      }
      case 'motionmodule-model': {
        const response = await fetch('assets/robots/components/motionmodule.glb.gz');
        if (!response.ok) throw Error('Could not load the MotionModule model.');
        const bytes = await bytesOf(response);
        if (bytes[0] !== 31 || bytes[1] !== 139) return bytes;
        return bytesOf(new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))));
      }
      case 'test-robot': return window.DeckTestRobot.result(window.TorqueModel);
      case 'preset-robot': {
        const id = data?.id ?? data;
        if (!window.DeckPresetRobots.has(id)) throw Error('Unknown preset robot.');
        return window.DeckPresetRobots.result(id,window.TorqueModel);
      }
      default: throw Error('Unknown simulator file action.');
    }
  }
  window.TorqueFiles = {simFile, simDropPath};
})();
