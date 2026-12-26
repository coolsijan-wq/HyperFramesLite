/**
 * HyperFrames Lite - Electron Main Process
 * DaVinci Resolve Studio 21.0.4 Workflow Integration Plugin (macOS / Apple Silicon)
 *
 * Loads Blackmagic Design's native `WorkflowIntegration.node` bridge in the
 * Electron main process (required by Resolve 19.0.2+ / 21.x contextIsolation &
 * renderer sandboxing) and exposes safe IPC handlers to `renderer.js`.
 */

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const PLUGIN_ID = 'com.hyperframes.lite';

let mainWindow = null;
let WorkflowIntegration = null;
let resolveObj = null;

/**
 * Locate and load `WorkflowIntegration.node`.
 * Searches the plugin folder first, then auto-copies/loads from DaVinci Resolve
 * Studio's official macOS Developer Examples directory if not yet copied.
 */
function loadWorkflowIntegrationBridge() {
    const localNodePath = path.join(__dirname, 'WorkflowIntegration.node');

    const sdkCandidates = [
        // macOS standard DaVinci Resolve Studio SDK paths
        '/Library/Application Support/Blackmagic Design/DaVinci Resolve/Developer/Workflow Integrations/Examples/SamplePromisePlugin/WorkflowIntegration.node',
        '/Library/Application Support/Blackmagic Design/DaVinci Resolve/Developer/Workflow Integrations/Examples/SamplePlugin/WorkflowIntegration.node',
        '/Library/Application Support/Blackmagic Design/DaVinci Resolve/Developer/Workflow Integrations/Examples/ScriptTestPlugin/WorkflowIntegration.node'
    ];

    if (process.env.PROGRAMDATA) {
        sdkCandidates.push(
            path.join(
                process.env.PROGRAMDATA,
                'Blackmagic Design',
                'DaVinci Resolve',
                'Support',
                'Developer',
                'Workflow Integrations',
                'Examples',
                'SamplePromisePlugin',
                'WorkflowIntegration.node'
            )
        );
    }

    if (!fs.existsSync(localNodePath)) {
        for (const candidate of sdkCandidates) {
            if (fs.existsSync(candidate)) {
                try {
                    fs.copyFileSync(candidate, localNodePath);
                    console.log(`[HyperFramesLite] Copied WorkflowIntegration.node from: ${candidate}`);
                    break;
                } catch (copyErr) {
                    // Fallback: load directly from the read-only SDK directory if plugin dir isn't writable
                    console.warn(`[HyperFramesLite] Could not copy to plugin folder (${copyErr.message}); loading from SDK path.`);
                    try {
                        WorkflowIntegration = require(candidate);
                        return WorkflowIntegration;
                    } catch (reqErr) {
                        console.error(`[HyperFramesLite] Failed requiring ${candidate}:`, reqErr);
                    }
                }
            }
        }
    }

    try {
        if (fs.existsSync(localNodePath)) {
            WorkflowIntegration = require(localNodePath);
        } else {
            WorkflowIntegration = require('WorkflowIntegration.node');
        }
    } catch (err) {
        console.error('[HyperFramesLite] Unable to load WorkflowIntegration.node:', err.message);
        WorkflowIntegration = null;
    }

    return WorkflowIntegration;
}

/**
 * Initialize connection to DaVinci Resolve Studio and cache the root Resolve object.
 * Note: In Resolve 19.0.2+ / 21.0.4, WorkflowIntegration methods return Promises;
 * using `await` handles both Promise and synchronous implementations safely.
 */
async function getResolveConnection() {
    if (resolveObj) {
        return resolveObj;
    }

    if (!WorkflowIntegration) {
        loadWorkflowIntegrationBridge();
    }
    if (!WorkflowIntegration) {
        throw new Error(
            'WorkflowIntegration.node not found. Copy it from DaVinci Resolve Developer/Workflow Integrations/Examples/SamplePromisePlugin/.'
        );
    }

    const initialized = await WorkflowIntegration.Initialize(PLUGIN_ID);
    if (!initialized) {
        throw new Error(
            `WorkflowIntegration.Initialize("${PLUGIN_ID}") returned false. Confirm manifest.xml Id matches and Resolve Studio is running.`
        );
    }

    if (typeof WorkflowIntegration.SetAPITimeout === 'function') {
        await WorkflowIntegration.SetAPITimeout(10);
    }

    resolveObj = await WorkflowIntegration.GetResolve();
    if (!resolveObj) {
        throw new Error('WorkflowIntegration.GetResolve() returned null.');
    }

    return resolveObj;
}

/**
 * Helper to obtain the currently active Project and Timeline in DaVinci Resolve.
 */
async function getActiveProjectAndTimeline() {
    const resolve = await getResolveConnection();
    const projectManager = await resolve.GetProjectManager();
    if (!projectManager) {
        throw new Error('Could not access DaVinci Resolve Project Manager.');
    }

    const project = await projectManager.GetCurrentProject();
    if (!project) {
        throw new Error('No active project open in DaVinci Resolve.');
    }

    const timeline = await project.GetCurrentTimeline();
    if (!timeline) {
        throw new Error('No active timeline selected. Open or create a timeline first.');
    }

    return { resolve, project, timeline };
}

/**
 * Helper to convert Fusion's tool list (1-indexed object or array) into a flat JS array.
 */
function normalizeToolList(toolMapOrArray) {
    if (!toolMapOrArray) return [];
    if (Array.isArray(toolMapOrArray)) return toolMapOrArray.filter(Boolean);
    if (typeof toolMapOrArray === 'object') {
        return Object.values(toolMapOrArray).filter(Boolean);
    }
    return [];
}

/**
 * Register Electron IPC handlers consumed by `renderer.js` via `preload.js`.
 */
function registerIpcHandlers() {
    // 1. Inspect current Resolve project, timeline, playhead timecode, and track count
    ipcMain.handle('resolve:getContext', async () => {
        try {
            const { resolve, project, timeline } = await getActiveProjectAndTimeline();
            const [projectName, timelineName, playheadTimecode, videoTrackCount, currentPage] =
                await Promise.all([
                    project.GetName(),
                    timeline.GetName(),
                    timeline.GetCurrentTimecode(),
                    timeline.GetTrackCount('video'),
                    resolve.GetCurrentPage()
                ]);

            return {
                ok: true,
                projectName,
                timelineName,
                playheadTimecode,
                videoTrackCount: Number(videoTrackCount) || 0,
                currentPage: currentPage || 'edit'
            };
        } catch (err) {
            return {
                ok: false,
                error: err.message || String(err)
            };
        }
    });

    // 2. Ensure Video Track 2 (V2) exists, is enabled, and is unlocked
    ipcMain.handle('resolve:ensureVideoTrack2', async () => {
        try {
            const { resolve, timeline } = await getActiveProjectAndTimeline();

            // Switch to Edit page if currently on Media/Deliver/Color so timeline edits apply cleanly
            const page = await resolve.GetCurrentPage();
            if (page !== 'edit' && page !== 'cut') {
                await resolve.OpenPage('edit');
            }

            let trackCount = Number(await timeline.GetTrackCount('video')) || 0;
            let createdTrack = false;

            while (trackCount < 2) {
                const added = await timeline.AddTrack('video');
                if (!added) {
                    throw new Error('Failed to create Video Track 2 via timeline.AddTrack("video").');
                }
                createdTrack = true;
                trackCount = Number(await timeline.GetTrackCount('video')) || trackCount + 1;
            }

            // Make sure V2 is enabled and unlocked so titles can be placed on it
            await timeline.SetTrackEnable('video', 2, true);
            await timeline.SetTrackLock('video', 2, false);

            return {
                ok: true,
                videoTrackCount: trackCount,
                createdTrack
            };
        } catch (err) {
            return {
                ok: false,
                error: err.message || String(err)
            };
        }
    });

    // 3. Insert selected Fusion Title macro at playhead and inject Text+, Size, and RGB Color
    ipcMain.handle('resolve:insertFusionTitleAndInject', async (_event, payload) => {
        try {
            const {
                titleCandidates = [],
                macroRootName = '',
                text = '',
                normalizedSize = 0.085,
                rgb = { r: 1, g: 1, b: 1 }
            } = payload || {};

            const { timeline } = await getActiveProjectAndTimeline();
            const playheadBefore = await timeline.GetCurrentTimecode();

            // Try each candidate macro title name registered in Effects Library > Titles
            let timelineItem = null;
            let usedTitleName = null;

            for (const candidateName of titleCandidates) {
                if (!candidateName) continue;
                const inserted = await timeline.InsertFusionTitleIntoTimeline(candidateName);
                if (inserted) {
                    timelineItem = inserted;
                    usedTitleName = candidateName;
                    break;
                }
            }

            if (!timelineItem) {
                throw new Error(
                    `Could not insert Fusion Title (${titleCandidates.join(' / ')}). ` +
                        'Make sure the .setting files are installed in Fusion/Templates/Edit/Titles/HyperFramesLite and restart DaVinci Resolve.'
                );
            }

            // Check which video track Resolve placed the title on (controlled by Edit Page [V1]->V2 destination patch)
            let landedTrackIndex = null;
            if (typeof timelineItem.GetTrackTypeAndIndex === 'function') {
                const trackInfo = await timelineItem.GetTrackTypeAndIndex();
                if (Array.isArray(trackInfo) && trackInfo.length >= 2) {
                    landedTrackIndex = Number(trackInfo[1]);
                }
            }

            // Access the newly inserted clip's Fusion composition
            const compCount = Number(await timelineItem.GetFusionCompCount()) || 0;
            if (compCount < 1) {
                throw new Error('Inserted title clip does not contain a Fusion composition.');
            }

            const comp = await timelineItem.GetFusionCompByIndex(1);
            if (!comp) {
                throw new Error('TimelineItem.GetFusionCompByIndex(1) returned null.');
            }

            // Discover both inner TextPlus nodes and the outer MacroOperator (if wrapped in a macro).
            // IMPORTANT (Resolve 21.0.4): Do NOT wrap value writes in comp.Lock()/comp.Unlock(),
            // because locked SetInput calls suppress Fusion render-cache invalidation in Resolve 21.0.4.
            const textPlusTools = normalizeToolList(await comp.GetToolList(false, 'TextPlus'));
            const macroTools = normalizeToolList(await comp.GetToolList(false, 'MacroOperator'));

            const targetTools = [];
            if (macroRootName && typeof comp.FindTool === 'function') {
                const namedMacro = await comp.FindTool(macroRootName);
                if (namedMacro) targetTools.push(namedMacro);
            }
            for (const m of macroTools) {
                if (!targetTools.includes(m)) targetTools.push(m);
            }
            for (const t of textPlusTools) {
                if (!targetTools.includes(t)) targetTools.push(t);
            }

            if (targetTools.length === 0 && typeof comp.FindTool === 'function') {
                for (const fallbackName of ['CaptionText', 'Template', 'Text1']) {
                    const found = await comp.FindTool(fallbackName);
                    if (found) targetTools.push(found);
                }
            }

            if (targetTools.length === 0) {
                throw new Error('Title inserted, but no TextPlus or MacroOperator node was found in its Fusion comp.');
            }

            // Inject StyledText, Size, and RGB fill/highlight color across discovered Text+/Macro inputs
            let updatedCount = 0;
            for (const tool of targetTools) {
                if (typeof tool.SetInput !== 'function') continue;
                await tool.SetInput('StyledText', String(text));
                await tool.SetInput('Size', Number(normalizedSize));
                await tool.SetInput('Red1', Number(rgb.r));
                await tool.SetInput('Green1', Number(rgb.g));
                await tool.SetInput('Blue1', Number(rgb.b));
                updatedCount += 1;
            }

            return {
                ok: true,
                usedTitleName,
                playheadTimecode: playheadBefore,
                landedTrackIndex,
                updatedTools: updatedCount
            };
        } catch (err) {
            return {
                ok: false,
                error: err.message || String(err)
            };
        }
    });
}

/**
 * Create the floating DaVinci Resolve dark-mode panel window.
 */
function createWindow() {
    mainWindow = new BrowserWindow({
        width: 420,
        height: 700,
        minWidth: 360,
        minHeight: 580,
        title: 'HyperFrames Lite',
        backgroundColor: '#18181c',
        alwaysOnTop: true,
        autoHideMenuBar: true,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        }
    });

    if (typeof mainWindow.setMenu === 'function') {
        mainWindow.setMenu(null);
    }

    mainWindow.loadFile(path.join(__dirname, 'index.html'));

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

app.whenReady().then(() => {
    loadWorkflowIntegrationBridge();
    registerIpcHandlers();
    createWindow();
});

app.on('window-all-closed', () => {
    if (WorkflowIntegration && typeof WorkflowIntegration.CleanUp === 'function') {
        try {
            WorkflowIntegration.CleanUp();
        } catch (err) {
            console.error('[HyperFramesLite] CleanUp error:', err);
        }
    }
    resolveObj = null;
    app.quit();
});

app.on('activate', () => {
    if (mainWindow === null) {
        createWindow();
    }
});
