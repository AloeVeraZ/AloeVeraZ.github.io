<#
  Clicks through the site the way a visitor would and checks that each thing
  still works. Exits 1 if any check fails.

    powershell -NoProfile -ExecutionPolicy Bypass -File tools/perf/smoke.ps1

  Checks the content, navigation, project dialogs, collection rings, footer
  display settings, adaptive levels, and crack transitions. Use -Software
  for a black background with local Chrome's graphics acceleration disabled.
#>
param([int]$Port = 9345, [string]$Site = 'http://localhost:8862/', [switch]$Software)
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
Import-Module (Join-Path $here 'Cdp.psm1') -Force
$results = New-Object System.Collections.Generic.List[object]
function Check { param([string]$Name, [bool]$Ok, [string]$Detail = '')
    $results.Add([pscustomobject]@{ check = $Name; ok = $Ok; detail = $Detail })
    Write-Host ('{0}  {1}{2}' -f $(if ($Ok) { 'PASS' } else { 'FAIL' }), $Name, $(if ($Detail) { "  ($Detail)" } else { '' }))
}
$profileDir = Join-Path $env:TEMP "aloe-smoke-profile-$Port"
if (Test-Path $profileDir) { Remove-Item -Recurse -Force $profileDir -ErrorAction SilentlyContinue }
$flags = if ($Software) { @('--disable-gpu', '--disable-gpu-compositing') } else { @() }
$chrome = Start-BenchChrome -Port $Port -ProfileDir $profileDir -ExtraFlags $flags
try {
    $page = Open-BenchPage $chrome
    foreach ($d in 'Page', 'Runtime', 'Network', 'Log') { Invoke-Page $page "$d.enable" | Out-Null }
    Invoke-Page $page 'Page.addScriptToEvaluateOnNewDocument' @{ source = "document.addEventListener('DOMContentLoaded', () => { window.__initialEffects = document.documentElement.dataset.effects }, {once:true})" } | Out-Null
    Invoke-Page $page 'Emulation.setFocusEmulationEnabled' @{ enabled = $true } | Out-Null
    Set-BenchViewport $page 1470 860
    $js = { param($e) Invoke-PageJs $page $e }
    $click = { param($selector, $index = 0)
        $r = & $js "(() => { const e = document.querySelectorAll('$selector')[$index]; if (!e) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()"
        if ($null -eq $r) { throw "nothing to click: $selector" }
        Start-Sleep -Milliseconds 400
        $r = & $js "(() => { const b = document.querySelectorAll('$selector')[$index].getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()"
        Send-Click $page $r[0] $r[1]
        Start-Sleep -Milliseconds 700
    }
    Invoke-Page $page 'Page.navigate' @{ url = $Site } | Out-Null
    Wait-PageReady $page
    Start-Sleep -Seconds 3

    $data = & $js "fetch('portfolio-data.json').then(r => r.json()).then(d => JSON.stringify({ projects: d.projects.length, featured: d.projects.filter(p => p.featured).length, collections: d.collections.length }))" | ConvertFrom-Json
    $cards = & $js "document.querySelectorAll('.project-card:not(.carousel-clone)').length"
    Check 'every project is rendered' ($cards -ge $data.projects) "$cards cards for $($data.projects) projects"
    Check 'featured row' ((& $js "document.querySelectorAll('#featured-projects-container .project-card').length") -eq [Math]::Min(3, $data.featured))
    Check 'one row per collection' ((& $js "document.querySelectorAll('.project-collection').length") -eq $data.collections)
    $root = 'document.documentElement'
    $waitFor = { param([string]$condition, [int]$seconds = 12)
        $until = [DateTime]::UtcNow.AddSeconds($seconds)
        do {
            if (& $js $condition) { return $true }
            Start-Sleep -Milliseconds 100
        } while ([DateTime]::UtcNow -lt $until)
        return $false
    }
    $reload = {
        & $js 'window.__previousPage = true' | Out-Null
        Invoke-Page $page 'Page.reload' | Out-Null
        if (-not (& $waitFor '!window.__previousPage')) { throw 'reload did not complete' }
        Wait-PageReady $page
    }
    $moving = -not (& $js "matchMedia('(prefers-reduced-motion: reduce)').matches")
    $settings = "document.getElementById('display-settings')"
    $fxInput = "document.getElementById('fx-level')"
    $value = "document.getElementById('fx-value').textContent"
    $plain = "!document.querySelector('.background-grid, .sky-life, .cosmos, .iris-eye, .ego-scene, .switch-fx, .vapor-rift, .rift-light') && [$root, document.body].every(e => getComputedStyle(e).backgroundColor === 'rgb(0, 0, 0)' && getComputedStyle(e).backgroundImage === 'none')"
    Check 'Display settings starts collapsed in the footer' (& $js "!!document.querySelector('footer #display-settings:not([open]) summary') && ($fxInput.focus(), document.activeElement !== $fxInput)")
    if ($Software) {
        Check 'software mode permanently disables the backgrounds' (& $waitFor "$root.dataset.effectsRenderer === 'software' && $root.dataset.effects === 'none' && $root.hasAttribute('data-no-fx')")
        & $click '#display-settings summary'
        Check 'software settings explain why effects are unavailable' (& $js "$settings.open && $value === 'None' && !!document.querySelector('.fx-unavailable').getClientRects().length")
        Check 'software controls cannot change level or take focus' (& $js "$fxInput.disabled && !$fxInput.getClientRects().length && document.getElementById('fx-auto').disabled && ($fxInput.focus(), document.activeElement !== $fxInput)")
        Check 'the software backdrop is black and has no decorative layers' (& $js $plain)
        Check 'software mode never loads a decorative renderer' (& $js "!performance.getEntriesByType('resource').some(r => /\/(ego|iris|cosmos)\.(js|css)$/.test(new URL(r.name).pathname))")
    } else {
        Check 'a fresh accelerated visit starts at High' ((& $js 'window.__initialEffects') -eq 'high')
        $defaultEye = "!!(($root.dataset.effects === 'high' && document.querySelector('.ego-scene')) || ($root.dataset.effects === 'medium' && document.querySelector('.iris-eye')))"
        Check 'automatically selected tier shows its own eye' (& $waitFor "$root.dataset.effectsRenderer === 'hardware' && $defaultEye")
        if ($moving) {
            Check 'the default eye starts asleep' (& $js "$root.hasAttribute('data-eye-asleep')")
            $r = & $js '[innerWidth * .85, innerHeight * .65]'
            Send-Click $page $r[0] $r[1]
            Check 'a page press wakes its eye' (& $waitFor "!$root.hasAttribute('data-eye-asleep')")
        }
        & $js "$settings.querySelector('summary').scrollIntoView({block:'center',behavior:'instant'}); $settings.querySelector('summary').focus()" | Out-Null
        Send-Key $page 'Enter' 'Enter' 13
        Send-Key $page 'Tab' 'Tab' 9
        Check 'the disclosure opens by keyboard and tabs to the labeled slider' (& $js "$settings.open && document.activeElement === $fxInput && !!$fxInput.labels.length")
        foreach ($level in 'none', 'medium', 'high') {
            Set-EffectsLevel $page $level | Out-Null
            $sky = if ($level -eq 'none') { $plain } else { $defaultEye }
            Check "keyboard selects $level as the preferred maximum" (& $waitFor "$root.dataset.effects === '$level' && $root.dataset.effectsCeiling === '$level' && $value.toLowerCase() === '$level' && $fxInput.getAttribute('aria-valuetext').toLowerCase() === '$level' && ($sky)")
            if ($level -eq 'none') {
                Send-Key $page 'Enter' 'Enter' 13
                Check 'Enter cannot start a crack at None' (& $js $plain)
            }
        }
    }

    foreach ($target in 'about', 'skills', 'projects', 'contact') {
        # From the top of a fresh load, with a real click on the link.
        Invoke-Page $page 'Page.navigate' @{ url = $Site } | Out-Null
        Wait-PageReady $page
        Start-Sleep -Milliseconds 800
        $r = & $js "(() => { const b = document.querySelector('.nav-links a[href=""#$target""]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()"
        Send-Click $page $r[0] $r[1]
        # A smooth scroll down a long page takes its time; wait for it to stop.
        $last = -1; $still = 0
        for ($i = 0; $i -lt 40 -and ($still -lt 3 -or $i -lt 6); $i++) {
            Start-Sleep -Milliseconds 150
            $y = & $js 'Math.round(scrollY)'
            if ($y -eq $last) { $still++ } else { $still = 0 }
            $last = $y
        }
        $where = & $js "JSON.stringify({ top: Math.round(document.getElementById('$target').getBoundingClientRect().top), bottom: scrollY >= document.documentElement.scrollHeight - innerHeight - 2 })" | ConvertFrom-Json
        Check "nav link lands on #$target" ([Math]::Abs($where.top) -lt 140 -or $where.bottom) "section top at $($where.top) px$(if ($where.bottom) { ', page bottom reached' })"
    }
    Invoke-Page $page 'Page.navigate' @{ url = $Site } | Out-Null
    Wait-PageReady $page
    Start-Sleep -Seconds 1

    $explore = & $js @'
new Promise(resolve => {
    let steps = 0;
    const count = () => steps++;
    document.addEventListener('scroll', count, {passive:true});
    document.addEventListener('scrollend', () => {
        document.removeEventListener('scroll', count);
        const heading = document.querySelector('#projects h2').getBoundingClientRect();
        const nav = document.querySelector('.navbar').getBoundingClientRect();
        resolve({ landed: location.hash === '#projects' && heading.top >= nav.bottom && heading.bottom <= innerHeight, steps });
    }, {once:true});
    document.querySelector('#hero-actions a[href="#projects"]').click();
})
'@
    Check 'Explore Projects lands below the navbar' $explore.landed
    if ($moving) { Check 'Explore Projects scrolls through intermediate positions' ($explore.steps -gt 2) }

    & $click '#featured-projects-container .project-card' 0
    $open = & $js "JSON.stringify({ active: document.getElementById('project-modal').classList.contains('active'), title: document.getElementById('modal-title').textContent, aria: document.getElementById('project-modal').getAttribute('aria-hidden') })" | ConvertFrom-Json
    Check 'a project opens' ($open.active -and $open.title -ne 'Project Title' -and $open.aria -eq 'false') $open.title
    Send-Key $page 'Escape' 'Escape' 27
    Start-Sleep -Milliseconds 600
    Check 'Escape closes it' (-not (& $js "document.getElementById('project-modal').classList.contains('active')"))
    & $click '#featured-projects-container .project-card' 1
    & $click '#modal-close'
    Check 'the close button closes it' (-not (& $js "document.getElementById('project-modal').classList.contains('active')"))
    & $click '.collection-toggle' 0
    $opened = & $js "document.querySelector('.collection-toggle').getAttribute('aria-expanded') === 'true' && !document.querySelector('.collection-content').hidden"
    Check 'a collection opens' $opened
    $before = & $js "document.querySelector('.project-collection .project-carousel').scrollLeft"
    & $click '.project-collection .carousel-next' 0
    Start-Sleep -Milliseconds 500
    $after = & $js "document.querySelector('.project-collection .project-carousel').scrollLeft"
    Check 'its ring turns' ($after -ne $before) "scrollLeft $before -> $after"

    if (-not $Software) {
        # Slow only the test page's animation callbacks, then let the page
        # sample fast frames again to exercise promotion without a real slow GPU.
        $slowFrames = Invoke-Page $page 'Page.addScriptToEvaluateOnNewDocument' @{ source = 'window.__smokeFrameMs = 65; window.requestAnimationFrame = fn => setTimeout(() => fn(performance.now()), window.__smokeFrameMs); window.cancelAnimationFrame = clearTimeout;' }
        & $js 'sessionStorage.clear()' | Out-Null
        & $reload
        foreach ($tier in 'medium', 'none') {
            Check "automatic selection steps down to $tier" (& $waitFor "$root.dataset.effects === '$tier' && $root.dataset.effectsReason === 'lag'" 25)
        }
        & $click '#display-settings summary'
        Check 'automatic None retains usable hardware settings' (& $js "$settings.open && !$fxInput.disabled && $value === 'None' && ($plain)")
        Set-EffectsLevel $page 'medium' | Out-Null
        Check 'sustained lag lowers even a manual Medium maximum' (& $waitFor "$root.dataset.effects === 'none' && $root.dataset.effectsCeiling === 'medium' && $fxInput.value === '1' && $value === 'None'" 20)
        & $reload
        Check 'reload preserves the maximum and the measured lower level' (& $waitFor "$root.dataset.effectsRenderer === 'hardware' && $root.dataset.effects === 'none' && $root.dataset.effectsReason === 'lag' && $root.dataset.effectsCeiling === 'medium'")
        & $js 'window.__smokeFrameMs = 15' | Out-Null
        Check 'smooth frames restore Medium from None' (& $waitFor "$root.dataset.effects === 'medium' && $root.dataset.effectsReason === 'recovery' && $defaultEye" 45)
        Start-Sleep -Seconds 8
        Check 'automatic recovery respects the Medium maximum' (& $js "$root.dataset.effects === 'medium' && $root.dataset.effectsCeiling === 'medium' && $value === 'Medium'")
        & $click '#display-settings summary'
        & $click '#fx-auto'
        Check 'Return to automatic clears the manual maximum' (& $js "!$root.dataset.effectsCeiling && !sessionStorage.getItem('portfolio-effects-level') && document.getElementById('fx-auto').disabled")
        Check 'automatic selection can now recover to High' (& $waitFor "$root.dataset.effects === 'high' && $defaultEye" 45)
        Invoke-Page $page 'Page.removeScriptToEvaluateOnNewDocument' @{ identifier = $slowFrames.identifier } | Out-Null
        & $reload
        & $click '#display-settings summary'
        & $js "$fxInput.focus()" | Out-Null
        Send-Key $page 'Enter' 'Enter' 13
        $living = "window.portfolioCosmos?.stats().shown && window.portfolioCosmos.stats().ready && !document.querySelector('.rift-light')"
        Check 'Enter on the slider changes Eye to Space' (& $waitFor $living)
        $thumb = & $js "(() => { const i = $fxInput; i.scrollIntoView({block:'center',behavior:'instant'}); const b = i.getBoundingClientRect(); return [b.left + 8 + (b.width - 16) * Number(i.value) / Number(i.max), b.top + b.height / 2]; })()"
        Send-Click $page $thumb[0] $thumb[1]
        Send-Click $page $thumb[0] $thumb[1]
        Check 'double-click on the slider returns from Space to the current eye' (& $waitFor "$defaultEye && !document.querySelector('.rift-light')")
        if ($moving) {
            & $js "window.scrollTo({top:0,behavior:'instant'})" | Out-Null
            $r = & $js '[innerWidth * .85, innerHeight * .65]'
            Send-Click $page $r[0] $r[1]
            $rift = "document.querySelector('.vapor-rift:not(.is-opening):not(.is-fading)')"
            $clickRift = {
                if (-not (& $waitFor "!!$rift" 25)) { return $false }
                $pt = & $js "(() => { const r = $rift; return [parseFloat(r.style.left), parseFloat(r.style.top)] })()"
                Send-Click $page $pt[0] $pt[1]
                return (& $waitFor "document.querySelector('.rift-light') && getComputedStyle(document.querySelector('.rift-light')).backgroundColor === 'rgb(255, 255, 255)'" 2)
            }
            Check 'the crack opens Space' ((& $clickRift) -and (& $waitFor $living))
            if (& $js $living) {
                & $click '#featured-projects-container .project-card' 2
                $frames = 'window.portfolioCosmos.stats().frames'
                $a = & $js $frames; Start-Sleep -Milliseconds 500
                Check 'Space rests behind an open project' ($a -eq (& $js $frames))
                Send-Key $page 'Escape' 'Escape' 27
                Send-Mouse $page 'mouseMoved' 180 180
                Check 'Space moves again after close' (& $waitFor "$frames > $a")
                & $js "window.scrollTo({top:0,behavior:'instant'})" | Out-Null
                Check 'the return crack lands on the sleeping High eye' ((& $clickRift) -and (& $waitFor "!!document.querySelector('.ego-scene') && $root.hasAttribute('data-eye-asleep') && !document.querySelector('.rift-light')"))
                Send-Click $page $r[0] $r[1]
                if (& $waitFor "!!document.querySelector('.ego-scene[data-awake]')") {
                    $pupil = & $js "(() => { const {x,y,r} = window.portfolioEgo.irisAt(); const crack = $rift; for (const dx of [0,-r,r,-2*r,2*r]) { const px = x+dx, hit = document.elementFromPoint(px,y); if (hit && !hit.closest('a,button,input,label,.navbar,.project-card,.modal-overlay') && (!crack || Math.hypot(px-parseFloat(crack.style.left),y-parseFloat(crack.style.top)) > 72)) return [px,y]; } return [x,y] })()"
                    Check 'the eye starts with free gaze' (& $js "!document.querySelector('.ego-scene').hasAttribute('data-following')")
                    Send-Click $page $pupil[0] $pupil[1]
                    Send-Click $page $pupil[0] $pupil[1]
                    Check 'a double press on the eye starts tracking' (& $waitFor "!!document.querySelector('.ego-scene[data-following]')")
                } else { Check 'the High eye finishes waking' $false }
            }
        }
        & $js "localStorage.setItem('portfolio-effects-level', 'low'); sessionStorage.clear()" | Out-Null
        & $reload
        Check 'the previous cross-visit preference is cleared' (& $js "!localStorage.getItem('portfolio-effects-level') && $root.dataset.effectsReason !== 'manual'")
    }

    # Everything the page logged or failed to load along the way.
    Clear-CdpEvents $page.Session -Keep '*'
    $events = @($page.Session.Events | Where-Object { $_ -is [System.Collections.IDictionary] })
    $exceptions = @($events | Where-Object { $_['method'] -eq 'Runtime.exceptionThrown' } | ForEach-Object { [string]$_['params']['exceptionDetails']['text'] + ' ' + [string]$_['params']['exceptionDetails']['exception']['description'] })
    $consoleErrors = @($events | Where-Object { $_['method'] -eq 'Runtime.consoleAPICalled' -and $_['params']['type'] -eq 'error' } | ForEach-Object { (@($_['params']['args']) | ForEach-Object { "$($_['value'])$($_['description'])" }) -join ' ' })
    $failed = @($events | Where-Object { $_['method'] -eq 'Network.loadingFailed' -and -not $_['params']['canceled'] })
    $requests = @{}; foreach ($e in $events | Where-Object { $_['method'] -eq 'Network.requestWillBeSent' }) { $requests[$e['params']['requestId']] = $e['params']['request']['url'] }
    $failedUrls = @($failed | ForEach-Object { $requests[$_['params']['requestId']] } | Where-Object { $_ -and $_ -notmatch 'youtube|ytimg|googlevideo|doubleclick|google' })
    $badStatus = @($events | Where-Object { $_['method'] -eq 'Network.responseReceived' -and [int]$_['params']['response']['status'] -ge 400 } | ForEach-Object { "$($_['params']['response']['status']) $($_['params']['response']['url'])" } | Where-Object { $_ -notmatch 'youtube|ytimg|googlevideo|google' })
    $detail = (@($exceptions) | Select-Object -First 3) -join ' | '
    Check 'no script errors' ($exceptions.Count -eq 0) $detail
    $detail = (@($consoleErrors) | Select-Object -First 3) -join ' | '
    Check 'no console errors' ($consoleErrors.Count -eq 0) $detail
    $detail = ((@($failedUrls) + @($badStatus)) | Select-Object -First 4) -join ' | '
    Check 'no failed requests' ($failedUrls.Count -eq 0 -and $badStatus.Count -eq 0) $detail
} finally {
    Stop-BenchChrome $chrome
}
$failures = @($results | Where-Object { -not $_.ok }).Count
Write-Host "$($results.Count - $failures) of $($results.Count) checks passed."
if ($failures) { exit 1 }
