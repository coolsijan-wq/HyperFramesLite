/**
 * HyperFrames Lite - Renderer UI & Resolve Workflow Controller
 * Connects the preset cards, text box, color picker, font size slider, and
 * "Insert at Playhead" button to DaVinci Resolve Studio 21.0.4 via the
 * `WorkflowIntegration.node` IPC bridge (`window.resolveBridge`).
 */

const PRESETS = {
    hormozi: {
        id: 'hormozi',
        label: 'Hormozi Pop',
        settingFile: 'Hormozi Pop.setting',
        macroRootName: 'HormoziPop',
        titleCandidates: ['Hormozi Pop', 'HyperFramesLite/Hormozi Pop'],
        previewClass: 'preview-hormozi',
        defaultColor: '#ffffff',
        defaultSize: 88,
        sampleText: 'STOP SCROLLING'
    },
    minimal: {
        id: 'minimal',
        label: 'Clean Minimal',
        settingFile: 'Clean Minimal.setting',
        macroRootName: 'CleanMinimal',
        titleCandidates: ['Clean Minimal', 'HyperFramesLite/Clean Minimal'],
        previewClass: 'preview-minimal',
        defaultColor: '#f5f5f7',
        defaultSize: 64,
        sampleText: 'Here is the 3-step framework'
    },
    neon: {
        id: 'neon',
        label: 'Neon Glow',
        settingFile: 'Neon Glow.setting',
        macroRootName: 'NeonGlow',
        titleCandidates: ['Neon Glow', 'HyperFramesLite/Neon Glow'],
        previewClass: 'preview-neon',
        defaultColor: '#00f0ff',
        defaultSize: 84,
        sampleText: 'WATCH UNTIL THE END'
    }
};

// Active UI state
let selectedPresetKey = 'hormozi';
let isInserting = false;

// DOM references
const connDot = document.getElementById('connDot');
const connText = document.getElementById('connText');
const refreshBtn = document.getElementById('refreshBtn');
const timelineLabel = document.getElementById('timelineLabel');
const timecodeLabel = document.getElementById('timecodeLabel');
const previewText = document.getElementById('previewText');
const activeMacroBadge = document.getElementById('activeMacroBadge');
const presetCards = document.querySelectorAll('.preset-card');
const captionInput = document.getElementById('captionInput');
const colorPicker = document.getElementById('colorPicker');
const hexReadout = document.getElementById('hexReadout');
const swatchButtons = document.querySelectorAll('.swatch-btn');
const fontSizeSlider = document.getElementById('fontSizeSlider');
const fontSizeValue = document.getElementById('fontSizeValue');
const insertBtn = document.getElementById('insertBtn');
const statusBox = document.getElementById('statusBox');

/**
 * Convert #RRGGBB hex color into normalized 0.0-1.0 RGB floats expected by Fusion Text+.
 */
function hexToNormalizedRgb(hex) {
    const clean = String(hex || '#ffffff').replace('#', '').trim();
    const full =
        clean.length === 3
            ? clean
                  .split('')
                  .map((c) => c + c)
                  .join('')
            : clean.padEnd(6, 'f');

    const num = parseInt(full.slice(0, 6), 16);
    return {
        r: Number((((num >> 16) & 255) / 255).toFixed(4)),
        g: Number((((num >> 8) & 255) / 255).toFixed(4)),
        b: Number(((num & 255) / 255).toFixed(4))
    };
}

/**
 * Convert UI slider integer (35..160) to Fusion Text+ normalized Size (0.035..0.160).
 */
function sliderToFusionSize(sliderVal) {
    const numeric = Number(sliderVal) || 85;
    return Number((numeric / 1000).toFixed(4));
}

/**
 * Update bottom status bar message and visual tone.
 */
function setStatus(message, tone = 'neutral') {
    statusBox.textContent = message;
    statusBox.className = 'status-box';
    if (tone === 'success' || tone === 'warn' || tone === 'error') {
        statusBox.classList.add(tone);
    }
}

/**
 * Refresh the Live Style Preview stage to reflect current preset, text, color, and size.
 */
function updateLivePreview() {
    const preset = PRESETS[selectedPresetKey];
    const rawText = captionInput.value.trim() || preset.sampleText;
    const firstLine = rawText.split('\n')[0];
    const hex = colorPicker.value.toUpperCase();
    const sliderVal = Number(fontSizeSlider.value) || 85;
    const fusionSize = sliderToFusionSize(sliderVal);

    hexReadout.textContent = hex;
    fontSizeValue.textContent = `${sliderVal} (${fusionSize.toFixed(3)})`;
    activeMacroBadge.textContent = preset.settingFile;

    previewText.textContent = firstLine;
    previewText.className = preset.previewClass;
    previewText.style.color = hex;

    // Scale preview typography proportionally within the 98px preview stage
    const previewPx = Math.max(14, Math.min(34, Math.round(sliderVal * 0.28)));
    previewText.style.fontSize = `${previewPx}px`;

    if (preset.id === 'neon') {
        previewText.style.textShadow = `0 0 8px ${hex}, 0 0 20px ${hex}, 0 0 34px ${hex}`;
    } else {
        previewText.style.textShadow = '';
    }
}

/**
 * Poll DaVinci Resolve for the active project, timeline, and current playhead timecode.
 */
async function refreshResolveContext() {
    if (!window.resolveBridge) {
        connDot.className = 'conn-dot offline';
        connText.textContent = 'Preview Mode';
        setStatus('resolveBridge not detected (launch inside DaVinci Resolve > Workspace > Workflow Integrations).', 'warn');
        return null;
    }

    const ctx = await window.resolveBridge.getContext();
    if (!ctx || !ctx.ok) {
        connDot.className = 'conn-dot offline';
        connText.textContent = 'No Timeline';
        timelineLabel.textContent = '—';
        timecodeLabel.textContent = '--:--:--:--';
        if (ctx && ctx.error) {
            setStatus(ctx.error, 'warn');
        }
        return null;
    }

    connDot.className = 'conn-dot online';
    connText.textContent = ctx.projectName || 'Connected';
    timelineLabel.textContent = `${ctx.timelineName} (${ctx.videoTrackCount}V)`;
    timecodeLabel.textContent = ctx.playheadTimecode || '01:00:00:00';
    return ctx;
}

/**
 * Select one of the 3 preset cards and update defaults + preview.
 */
function selectPreset(presetKey) {
    if (!PRESETS[presetKey]) return;
    const prevPreset = PRESETS[selectedPresetKey];
    selectedPresetKey = presetKey;
    const nextPreset = PRESETS[presetKey];

    presetCards.forEach((card) => {
        card.classList.toggle('active', card.dataset.preset === presetKey);
    });

    // Update sample text only if user hasn't typed custom copy yet
    if (!captionInput.value.trim() || captionInput.value.trim() === prevPreset.sampleText) {
        captionInput.value = nextPreset.sampleText;
    }

    colorPicker.value = nextPreset.defaultColor;
    fontSizeSlider.value = String(nextPreset.defaultSize);
    updateLivePreview();
}

/**
 * Wire "Insert at Playhead" workflow:
 *  1. Get active project & timeline in DaVinci Resolve.
 *  2. Ensure Video Track 2 exists (creating V2 if needed) and is enabled/unlocked.
 *  3. Insert selected Fusion Title macro at playhead timecode.
 *  4. Inject user's text, font size, and RGB highlight color into the Fusion Text+ node.
 */
async function handleInsertAtPlayhead() {
    if (isInserting) return;

    if (!window.resolveBridge) {
        setStatus('Launch this panel from DaVinci Resolve > Workspace > Workflow Integrations.', 'error');
        return;
    }

    const preset = PRESETS[selectedPresetKey];
    const userText = captionInput.value.trim();
    if (!userText) {
        setStatus('Please enter caption or title text before inserting.', 'warn');
        captionInput.focus();
        return;
    }

    isInserting = true;
    insertBtn.disabled = true;

    try {
        // Step 1: Verify active Resolve project and timeline
        setStatus('Checking active project & timeline in DaVinci Resolve...');
        const ctx = await refreshResolveContext();
        if (!ctx) {
            return;
        }

        // Step 2: Ensure Video Track 2 exists (creates V2 automatically if timeline only has V1)
        setStatus('Ensuring Video Track 2 is ready...');
        const trackRes = await window.resolveBridge.ensureVideoTrack2();
        if (!trackRes || !trackRes.ok) {
            setStatus(trackRes?.error || 'Could not prepare Video Track 2.', 'error');
            return;
        }

        // Step 3 & 4: Insert Fusion Title macro at playhead and inject Text+, Size, and RGB Color
        const normalizedSize = sliderToFusionSize(fontSizeSlider.value);
        const rgb = hexToNormalizedRgb(colorPicker.value);

        setStatus(`Inserting "${preset.label}" at ${ctx.playheadTimecode}...`);
        const insertRes = await window.resolveBridge.insertFusionTitleAndInject({
            presetId: preset.id,
            titleCandidates: preset.titleCandidates,
            macroRootName: preset.macroRootName,
            text: userText,
            normalizedSize,
            rgb
        });

        if (!insertRes || !insertRes.ok) {
            setStatus(insertRes?.error || 'Failed to insert Fusion Title.', 'error');
            return;
        }

        // Refresh timeline status readout after insertion
        await refreshResolveContext();

        const trackNumber = insertRes.landedTrackIndex || 2;
        if (insertRes.landedTrackIndex === 1) {
            setStatus(
                `Inserted "${preset.label}" @ ${insertRes.playheadTimecode} on V1. Tip: Patch orange [V1] to V2 on the Edit Page track header to target Track 2.`,
                'warn'
            );
        } else {
            setStatus(
                `Inserted "${preset.label}" on V${trackNumber} @ ${insertRes.playheadTimecode} — fully editable in Inspector.`,
                'success'
            );
        }
    } catch (err) {
        setStatus(`Error: ${err.message || String(err)}`, 'error');
    } finally {
        isInserting = false;
        insertBtn.disabled = false;
    }
}

// Event Listeners
presetCards.forEach((card) => {
    card.addEventListener('click', () => selectPreset(card.dataset.preset));
});

captionInput.addEventListener('input', updateLivePreview);
colorPicker.addEventListener('input', updateLivePreview);
fontSizeSlider.addEventListener('input', updateLivePreview);

swatchButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
        colorPicker.value = btn.dataset.color;
        updateLivePreview();
    });
});

refreshBtn.addEventListener('click', () => {
    refreshResolveContext();
});

insertBtn.addEventListener('click', handleInsertAtPlayhead);

// Cmd+Enter / Ctrl+Enter keyboard shortcut for rapid caption insertion
document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        handleInsertAtPlayhead();
    }
});

// Keep timecode readout fresh when window regains focus
window.addEventListener('focus', () => {
    refreshResolveContext();
});

// Initial boot
updateLivePreview();
refreshResolveContext();
