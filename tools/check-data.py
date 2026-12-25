"""Check portfolio-data.json against the site's set format.

Every object of a kind is written the same way: the same fields, in the same
order, each holding the same kind of value, with "" or [] where it has nothing.
portfolio-template.json shows one of each. This script says what in the data
does not match, and what it would show wrong on the page:

    python tools/check-data.py          # report
    python tools/check-data.py --fix    # also put fields in order, add any
                                        # missing ones empty, and copy the
                                        # data's words into index.html

index.html carries a copy of the words the page shows before the data has
loaded (its data-content elements). --fix keeps that copy the same as the
data, so the first paint never shows old words.

Exits 1 if anything is wrong, so it can sit in a hook.
"""
import collections, html, io, json, os, re, sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(REPO)
FIX = '--fix' in sys.argv[1:]

# Every link is { type, label, url }; the type picks its icon (LINK_ICONS in portfolio.js).
LINK_TYPES = ['github', 'linkedin', 'instagram', 'cad', 'viewer', 'video', 'resume', 'email', 'link', 'projects', 'contact', 'section']
SECTION_IDS = ['about', 'skills', 'projects', 'archive', 'contact']

# The format: for each kind of object, its fields in order and what each holds.
# A kind is 'str', 'int', 'bool', ['str'] (a list of strings), another format's
# name, or a list holding one name (a list of those).
FORMATS = {
    'data': [('profile', 'profile'), ('cadViewer', 'cadViewer'), ('graphicsHint', 'graphicsHint'), ('view3d', 'view3d'), ('page', 'page'), ('sections', 'sections'), ('about', ['about']), ('skills', ['skill']),
             ('collections', ['collection']), ('projects', ['project'])],
    'link': [('type', 'str'), ('label', 'str'), ('url', 'str')],
    'cadViewer': [(key, 'str') for key in (
        'portfolio workspace hint playbackHint keyboard original loading failed missing bounds run stop orient drive spin '
        'strafe steer park openArm closeArm slideOut slideIn explode assemble swerve mecanum swechanum '
        'inspect section off offset component allParts reset unscrew withdrawScrews dropWheel seatWheel insertScrews tighten pivotHint '
        'forward sideways turn mecanumPower swervePower swerveSteering podDriveSteer podWhole directSteer machined v3Steer v3Drive podResults omniPower kiwiV1Power kiwiPower kiwiSteering '
        'kiwiOdometry alignPods returnHome diffDrive diffSteer diffBoth diffPod kinematic inspectHint roomHint deskHint deskTitle deskBrief deskWhole productCompanion cots printed cnc close viewCube viewFront viewBack viewTop viewBottom viewLeft viewRight viewHome '
        'turnLeft turnRight turnUp turnDown garageDoor garageBack hoverLook hoverRun hoverField hoverUse hoverTouch hoverPlug hoverUnplug garageTitle apartmentTitle garageBrief garageHint previousSlide nextSlide '
        'driveTitle driveHint driveMove driveTurn drivePanHint drivePanLeft drivePanRight driveLaptop driveField driveFlip '
        'driveForward driveReverse driveStrafeLeft driveStrafeRight driveTurnLeft driveTurnRight flipHint modeMecanum modeSwerve '
        'caseSummary caseConstraints caseProblem caseRole caseBrief caseTeamRole caseIterations caseBuilt caseFixed caseProblems caseRisks caseNext caseResults caseLessons '
        'hoverBench benchImu benchHeading benchPitch benchRoll benchRate benchAccel benchGyro benchMotors benchServos benchAddMotor benchAddServo benchFull benchMotor benchServo benchPower benchAngle benchPercent benchRpm benchDegrees benchStop benchEmpty benchRemove '
        'sheetOverview sheetOverviewCourse sheetVideo sheetTechnologies sheetDetails sheetQuickLink sheetMoreHeading sheetMoreBody').split()] +
        [('sheetOverviewHeadings', ['str']), ('sheetOverviewHeadingsCourse', ['str'])] +
        [('models', ['viewerModel']), ('caseStudies', ['viewerStudy']), ('debriefs', ['debrief'])],
    # Several field models can draw from the same project's photos and links.
    'viewerStudy': [('model', 'str'), ('project', 'str'), ('title', 'str'), ('summary', 'str'),
                    ('tags', ['str']), ('overview', 'overview'), ('caseStudy', 'caseStudy')],
    # The model can also be a room object without its own standalone viewer.
    'debrief': [('model', 'str'), ('phase', 'str'), ('quote', 'str')],
    'viewerModel': [(k,'str') for k in 'id project family label brief poster'.split()] + [(k,'bool') for k in 'imported drive single'.split()] + [('display','str'), ('companions',['str'])],
    'profile': [('name', 'str'), ('title', 'str'), ('badge', 'str'), ('tagline', 'str'),
                ('actions', ['link']), ('links', ['link'])],
    'graphicsHint': [('message', 'str'), ('dismiss', 'str')],
    'view3d': [('open', 'str'), ('loading', 'str'), ('slow', ['str']), ('close', 'str')],
    # Words of the page's own furniture: the skip link, the footer, an archive folder's cue.
    'page': [('skipLink', 'str'), ('footerLine', 'str'), ('folderCue', 'str'), ('footerLinks', ['link'])],
    'sections': [(name, 'section') for name in SECTION_IDS],
    'section': [('menu', 'str'), ('title', 'str'), ('summary', 'str')],
    'about': [('label', 'str'), ('title', 'str'), ('summary', 'str'), ('roles', ['role']),
              ('subline', 'str'), ('link', 'link')],
    'role': [('title', 'str'), ('position', 'str'), ('period', 'str'), ('project', 'str')],
    'skill': [('title', 'str'), ('items', ['skillItem'])],
    'skillItem': [('title', 'str'), ('project', 'str'), ('mention', 'str')],
    'collection': [('id', 'str'), ('title', 'str'), ('summary', 'str'), ('itemNoun', 'str'),
                   ('itemNounPlural', 'str'), ('carousel', 'bool'), ('categories', ['str'])],
    'project': [('id', 'str'), ('title', 'str'), ('category', 'str'), ('additionalCategories', ['str']),
                ('period', 'str'), ('collectionOrder', 'int'), ('featured', 'bool'), ('featuredOrder', 'int'),
                ('summary', 'str'), ('cardSummary', 'str'), ('programSummary', 'str'),
                ('image', 'str'), ('imageAlt', 'str'), ('imageSrcset', 'str'), ('imagePresentation', 'str'),
                ('motionImage', 'str'), ('motionImageAlt', 'str'), ('leadWidth', 'int'), ('leadHeight', 'int'), ('tags', ['str']),
                ('quickLink', 'link'), ('featureVideo', 'video'), ('overview', 'overview'), ('detailsHeading', 'str'),
                ('sections', ['part']), ('media', ['media']), ('links', ['link']), ('related', ['str']), ('caseStudy', 'caseStudy')],
    # Shared by the project sheet and the 3D room. Only the sheet displays the captioned pictures.
    'caseStudy': [(k, 'str') for k in 'title summary constraints problem role'.split()] + [('iterations', ['iteration'])] +
                 [(k, 'str') for k in 'nextSteps results lessons'.split()] + [('captions', ['caption'])],
    'iteration': [(k, 'str') for k in 'version built fixed problems risks'.split()] + [('figures', ['str'])],
    'caption': [('src', 'str'), ('caption', 'str')],
    'video': [('src', 'str'), ('label', 'str')],
    'overview': [('headings', ['str']), ('problem', 'str'), ('method', 'str'), ('result', 'str')],
    'part': [('heading', 'str'), ('body', 'str'), ('figures', ['articleFigure'])],
    'articleFigure': [('src', 'str'), ('caption', 'str'), ('alt', 'str'), ('width', 'int'), ('height', 'int')],
    'media': [('type', 'str'), ('src', 'str'), ('label', 'str'), ('alt', 'str'), ('fit', 'str')],
}

problems = []
def problem(where, text):
    problems.append('%s: %s' % (re.sub(r'^data\.?', '', where) or 'the file', text))

def blank(kind):
    if isinstance(kind, list):
        return []
    if kind in ('str',):
        return ''
    if kind == 'int':
        return 0
    if kind == 'bool':
        return False
    return collections.OrderedDict((key, blank(sub)) for key, sub in FORMATS[kind])

def check(value, kind, where):
    """Check one value against its kind; return it, put in order when fixing."""
    if isinstance(kind, list):
        if not isinstance(value, list):
            problem(where, 'should be a list')
            return value
        return [check(item, kind[0], '%s[%d]' % (where, i)) for i, item in enumerate(value)]
    if kind == 'str':
        if not isinstance(value, str):
            problem(where, 'should be text in quotes')
        return value
    if kind == 'int':
        if not isinstance(value, int) or isinstance(value, bool):
            problem(where, 'should be a whole number')
        return value
    if kind == 'bool':
        if not isinstance(value, bool):
            problem(where, 'should be true or false')
        return value
    if not isinstance(value, dict):
        problem(where, 'should be { ... }')
        return value
    fields = FORMATS[kind]
    names = [key for key, _ in fields]
    out = collections.OrderedDict()
    for key, sub in fields:
        if key in value:
            out[key] = check(value[key], sub, '%s.%s' % (where, key))
        else:
            problem(where, 'is missing "%s"' % key)
            out[key] = blank(sub)
    extra = [key for key in value if key not in names]
    for key in extra:
        problem(where, 'has "%s", which is not in the format (left as it is)' % key)
        out[key] = value[key]
    present = [key for key in value if key in names]
    if present != [key for key in names if key in value]:
        problem(where, 'has its fields out of order')
    return out

def name_of(item, fallback):
    return item.get('id') or item.get('title') or fallback if isinstance(item, dict) else fallback

def exists(path):
    # As GitHub Pages finds it: a leading / is the site's root, and the case of
    # every name has to match, though Windows would find the file either way.
    here = '.'
    for part in path.split('?')[0].split('#')[0].strip('/').split('/'):
        if part not in os.listdir(here):
            return False
        here = os.path.join(here, part)
    return os.path.isfile(here)

def local(url):
    return url and not re.match(r'^(https?:|mailto:|#)', url)

repeated = []
def keep_order(pairs):
    seen = collections.OrderedDict()
    for key, value in pairs:
        if key in seen:
            repeated.append(key)
        seen[key] = value
    return seen

raw = io.open('portfolio-data.json', encoding='utf-8').read()
try:
    data = json.loads(raw, object_pairs_hook=keep_order)
except ValueError as error:
    print('portfolio-data.json is not valid JSON: %s' % error)
    print('(a missing or extra comma, or a quote left open, is the usual cause)')
    sys.exit(1)
for key in repeated:
    problem('the file', '"%s" is written twice in one object; the page only sees the second' % key)
if repeated and FIX:
    print('Not fixing anything while a field is written twice: --fix would drop one of them.')
    FIX = False

data = check(data, 'data', 'data')

# What the format alone cannot say.
def check_link(link, where):
    if not isinstance(link, dict) or not isinstance(link.get('url', ''), str):
        return
    url = link.get('url', '').strip()
    # A link with no url is left off the page: the way to keep a place for one.
    if not url:
        return
    if link.get('type') not in LINK_TYPES:
        problem(where, 'type "%s" is not one of %s' % (link.get('type'), ', '.join(LINK_TYPES)))
    if local(url) and not exists(url):
        problem(where, 'points at %s, which is not in the repository' % url)

def listed(value):
    return value if isinstance(value, list) else []

profile = data.get('profile') if isinstance(data.get('profile'), dict) else {}
for i, link in enumerate(listed(profile.get('actions'))):
    check_link(link, 'profile.actions[%d]' % i)
page_words = data.get('page') if isinstance(data.get('page'), dict) else {}
for i, link in enumerate(listed(page_words.get('footerLinks'))):
    check_link(link, 'page.footerLinks[%d]' % i)
for i, link in enumerate(listed(profile.get('links'))):
    check_link(link, 'profile.links[%d]' % i)
    if isinstance(link, dict) and link.get('type') == 'email' and isinstance(link.get('url'), str) \
            and link['url'] and not link['url'].startswith('mailto:'):
        problem('profile.links[%d]' % i, 'an email link\'s url starts with mailto:')

collection_ids = []
categories = set()
for i, folder in enumerate(listed(data.get('collections'))):
    if not isinstance(folder, dict):
        continue
    where = 'collections[%d] (%s)' % (i, name_of(folder, i))
    folder_id = folder.get('id') if isinstance(folder.get('id'), str) else ''
    if folder_id in collection_ids:
        problem(where, 'has the same id as another folder')
    if not re.match(r'^[a-z0-9]+(-[a-z0-9]+)*$', folder_id):
        problem(where, 'id should be lower-case words joined by hyphens')
    collection_ids.append(folder_id)
    categories.update(c for c in listed(folder.get('categories')) if isinstance(c, str))

anchors = set(collection_ids) | {'about', 'skills', 'projects', 'contact', 'hero', 'main-content'}
for i, card in enumerate(listed(data.get('about'))):
    link = card.get('link') if isinstance(card, dict) else None
    if not isinstance(link, dict):
        continue
    check_link(link, 'about[%d].link' % i)
    url = link.get('url', '') if isinstance(link.get('url'), str) else ''
    if url.startswith('#') and url[1:] not in anchors:
        problem('about[%d].link' % i, '%s is not a folder or section on the page' % url)

project_ids = set()
featured_orders = collections.Counter()
collection_orders = collections.Counter()
for i, project in enumerate(listed(data.get('projects'))):
    if not isinstance(project, dict):
        continue
    where = 'projects[%d] (%s)' % (i, name_of(project, i))
    pid = project.get('id') if isinstance(project.get('id'), str) else ''
    if pid in project_ids:
        problem(where, 'has the same id as another project')
    project_ids.add(pid)
    if not re.match(r'^[a-z0-9]+(-[a-z0-9]+)*$', pid):
        problem(where, 'id should be lower-case words joined by hyphens')
    # (A project with no category is a desk model's own card, kept off the 2D site: the Coaxial Swerve Pod's.)
    for category in [project.get('category')] + listed(project.get('additionalCategories')):
        if category not in categories and category != '':
            problem(where, 'category "%s" is in no folder, so the project shows nowhere in the archive' % category)
    for section in listed(project.get('sections')):
        for figure in listed(section.get('figures')) if isinstance(section, dict) else []:
            if not isinstance(figure, dict):
                continue
            src = figure.get('src')
            if isinstance(src, str) and local(src) and not exists(src):
                problem(where, 'missing project figure %s' % src)
    if project.get('featured'):
        order = project.get('featuredOrder', 0)
        if not isinstance(order, int) or isinstance(order, bool) or order < 1:
            problem(where, 'is featured, so its featuredOrder should be 1 or more')
        featured_orders[project.get('featuredOrder')] += 1
    elif project.get('featuredOrder'):
        problem(where, 'is not featured, so its featuredOrder should be 0')
    collection_orders[(project.get('category'), project.get('collectionOrder'))] += 1
    if project.get('imagePresentation') not in ('photo', 'certificate'):
        problem(where, 'imagePresentation should be "photo" or "certificate"')
    for key in ('image', 'motionImage'):
        if isinstance(project.get(key), str) and project[key] and not exists(project[key]):
            problem(where, '%s %s is not in the repository' % (key, project[key]))
    if project.get('image') and not project.get('imageAlt'):
        problem(where, 'has an image but no imageAlt')
    if project.get('motionImage') and not (project.get('motionImageAlt') or project.get('imageAlt')):
        problem(where, 'has a motionImage but no motionImageAlt (or imageAlt) to describe it')
    srcset = project.get('imageSrcset') if isinstance(project.get('imageSrcset'), str) else ''
    for part in srcset.split(','):
        path = part.strip().split(' ')[0]
        if path and not exists(path):
            problem(where, 'imageSrcset names %s, which is not in the repository' % path)
    overview = project.get('overview') if isinstance(project.get('overview'), dict) else {}
    headings = listed(overview.get('headings'))
    if len(headings) not in (0, 3):
        problem(where, 'overview.headings should have three headings, or none for the usual ones')
    check_link(project.get('quickLink'), where + '.quickLink')
    for j, link in enumerate(listed(project.get('links'))):
        check_link(link, '%s.links[%d]' % (where, j))
    study = project.get('caseStudy') if isinstance(project.get('caseStudy'), dict) else {}
    pictures = {c.get('src') for c in listed(study.get('captions')) if isinstance(c, dict)}
    for j, step in enumerate(listed(study.get('iterations'))):
        for src in listed(step.get('figures') if isinstance(step, dict) else None):
            if src not in pictures:
                problem('%s.caseStudy.iterations[%d].figures' % (where, j), '%r is not one of the case study\'s captions' % src)
    for other in listed(project.get('related')):
        if other not in [p.get('id') for p in listed(data.get('projects')) if isinstance(p, dict)] or other == project.get('id'):
            problem(where + '.related', '%r is not the id of another project' % other)
    video = project.get('featureVideo') if isinstance(project.get('featureVideo'), dict) else {}
    if isinstance(video.get('src'), str) and video['src'] and not re.match(r'^https://(www\.)?(youtube(-nocookie)?\.com|youtu\.be)/', video['src']):
        problem(where + '.featureVideo', 'src should be a YouTube link')
    for j, item in enumerate(listed(project.get('media'))):
        if not isinstance(item, dict):
            continue
        at = '%s.media[%d]' % (where, j)
        kind = item.get('type')
        if kind not in ('image', 'gif', 'video'):
            problem(at, 'type should be "image", "gif" or "video"')
        elif kind == 'video':
            if item.get('alt') or item.get('fit'):
                problem(at, 'a video leaves alt and fit empty')
        else:
            if item.get('fit') not in ('cover', 'contain'):
                problem(at, 'fit should be "cover" or "contain"')
            if item.get('src') and not item.get('alt'):
                problem(at, 'has a picture but no alt')
            if isinstance(item.get('src'), str) and local(item['src']) and not exists(item['src']):
                problem(at, '%s is not in the repository' % item['src'])
for order, count in featured_orders.items():
    if count > 1:
        problem('projects', '%d featured projects share featuredOrder %s' % (count, order))
for (category, order), count in collection_orders.items():
    if count > 1:
        problem('projects', '%d projects in "%s" share collectionOrder %s' % (count, category, order))

viewer = data.get('cadViewer') if isinstance(data.get('cadViewer'), dict) else {}
# The words a project's sheet shows (openModal in portfolio.js); a skill's mention has to be in one of them.
def sheet_words(project):
    study = project.get('caseStudy') or {}
    told = study if study.get('title') else project.get('sections')
    shown = [project.get('summary'), project.get('programSummary'), project.get('tags'), project.get('overview'), told]
    while shown:
        value = shown.pop()
        if isinstance(value, str):
            yield value
        else:
            shown.extend(value.values() if isinstance(value, dict) else value if isinstance(value, list) else [])
by_id = {project.get('id'): project for project in listed(data.get('projects')) if isinstance(project, dict)}
for i, group in enumerate(listed(data.get('skills'))):
    for item in listed(group.get('items')) if isinstance(group, dict) else []:
        if not isinstance(item, dict):
            continue
        where, pid, mention = 'skills[%d] (%s)' % (i, item.get('title')), item.get('project'), item.get('mention')
        if pid and pid not in by_id:
            problem(where, 'project %r does not identify a project' % pid)
        elif bool(pid) != bool(mention):
            problem(where, 'needs both a project and a mention, or neither')
        elif pid and not any(mention in words for words in sheet_words(by_id[pid])):
            problem(where, 'mention %r is not in the sheet of %s' % (mention, pid))
for i, card in enumerate(listed(data.get('about'))):
    for j, role in enumerate(listed(card.get('roles')) if isinstance(card, dict) else []):
        pid = role.get('project') if isinstance(role, dict) else ''
        if pid and pid not in project_ids:
            problem('about[%d].roles[%d]' % (i, j), 'project %r does not identify a project' % pid)

study_ids = set()
for i, entry in enumerate(listed(viewer.get('caseStudies'))):
    if not isinstance(entry, dict) or not isinstance(entry.get('project'), str):
        continue
    pid = entry['project']
    where = 'cadViewer.caseStudies[%d]' % i
    model = entry.get('model')
    if not isinstance(model, str) or not model:
        problem(where, 'the 3D card needs a model id')
        continue
    if model in study_ids:
        problem(where, 'another 3D card already uses model %r' % model)
    study_ids.add(model)
    if pid not in project_ids:
        problem(where, '%r does not identify a project' % pid)
    if isinstance(entry.get('caseStudy'), dict) and not entry['caseStudy'].get('title'):
        problem(where, 'the 3D case study needs a title to display its iterations')

# index.html's copy of the words, for the first paint.
page = io.open('index.html', encoding='utf-8', newline='').read()
ELEMENT = re.compile(r'<(\w+)([^>]*?\sdata-content="([^"]+)"[^>]*)>((?:\s*<i\b[^>]*></i>)*)(.*?)</\1>', re.S)
def field(path):
    value = data
    for key in path.split('.'):
        if isinstance(value, list) and key.isdigit():  # profile.actions.1.label
            value = value[int(key)] if int(key) < len(value) else None
        else:
            value = value.get(key) if isinstance(value, dict) else None
    return value
def copy(match):
    tag, attributes, path, icons, inner = match.groups()
    value = field(path)
    if not isinstance(value, str):
        problem('index.html', 'data-content="%s" names nothing in the data' % path)
        return match.group(0)
    spaced = lambda text: re.sub(r'[ \t\n\r\f]+', ' ', text).strip()
    shown = spaced(html.unescape(inner))
    hidden = re.search(r'\shidden(\s|$|=)', attributes) is not None
    if shown == spaced(value) and hidden == (not value):
        return match.group(0)
    problem('index.html', 'its first-paint copy of %s is not the data\'s' % path)
    attributes = re.sub(r'\shidden(?=\s|$)', '', attributes) + ('' if value else ' hidden')
    words = html.escape(value, quote=False)
    return '<%s%s>%s%s</%s>' % (tag, attributes, icons, (' ' + words) if icons and words else words, tag)
page_fixed = ELEMENT.sub(copy, page)

if FIX:
    io.open('portfolio-data.json', 'w', encoding='utf-8', newline='\n').write(
        json.dumps(data, indent=4, ensure_ascii=False) + '\n')
    if page_fixed != page:
        io.open('index.html', 'w', encoding='utf-8', newline='').write(page_fixed)

if problems:
    print('%d thing%s to look at:' % (len(problems), '' if len(problems) == 1 else 's'))
    for line in problems:
        print('  ' + line)
    if FIX:
        print('\nFixed what could be: fields put in order, missing ones added empty, index.html copied from the data.')
        print('Run it again to see what is left.')
    sys.exit(1)
print('portfolio-data.json matches the format (%d projects, %d folders).' % (len(data.get('projects', [])), len(data.get('collections', []))))
